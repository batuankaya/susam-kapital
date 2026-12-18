/**
 * Service-flow visuals (102 P0.1-P0.3): chef stations, chef walk, progress rings, dish drop,
 * stable shelf slots and the waiter pickup lead. Pure, deterministic, worklet-safe helpers.
 *
 * VISUAL LAYER ONLY. Nothing here reads or writes cash, delivery times, tips or priority; the engine
 * timestamps (`cookStart/End`, `deliverStart/End`) are inputs and are never changed.
 */

import { vectorToDir, type FacingDir } from './atlasContract';
import {
  CENTER_AISLE_X,
  machinePoint,
  CHEF_STATION_SIDE_DX,
  RECIPE_SLOTS_V3,
  SHELF_SLOTS_V3,
  STATION_RING_RADIUS,
  STATION_SURFACE_DY,
  WAITER_HOMES_V3,
  buildWaiterDeliveryPath,
  samplePolyline,
  type SeatLayoutV3,
  type PtV3,
} from './roomLayout';
import type { SeatIndex } from './v3Contract';

// ---------------------------------------------------------------------------
// Constants (trial values, 102 P0.1 / P0.3)
// ---------------------------------------------------------------------------

/** Walk may use at most this fraction of the dish's cook time ... */
export const CHEF_WALK_MAX_FRACTION = 0.4;
/** ... and never more than this many seconds. */
export const CHEF_WALK_MAX_SEC = 1.1;
/** Short hops take proportionally less than the cap (units / sec). */
export const CHEF_WALK_NOMINAL_SPEED = 115;
export const CHEF_MAX_PORTIONS = 4;

/** Dish leaves the station and lands in its shelf slot (never longer than 60% of the visible gap). */
export const PLATE_DROP_SEC = 0.3;
export const PLATE_DROP_GAP_FRACTION = 0.6;
export const PLATE_DROP_ARC = 16;
/** Waiter approach/pickup: at most 25% of the carry trip and 0.35 s. */
export const WAITER_PICKUP_MAX_FRACTION = 0.25;
export const WAITER_PICKUP_MAX_SEC = 0.35;

const SHELF_STEP_X = SHELF_SLOTS_V3[1].x - SHELF_SLOTS_V3[0].x;

function clamp01(v: number): number {
  'worklet';
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampInt(v: number, lo: number, hi: number): number {
  'worklet';
  const n = Number.isFinite(v) ? Math.trunc(v) : lo;
  return Math.max(lo, Math.min(hi, n));
}

// ---------------------------------------------------------------------------
// Station spots
// ---------------------------------------------------------------------------

export interface ChefSpot {
  readonly x: number;
  readonly y: number;
  /** Direction that faces the station (NE for left-side spots, NW for right-side spots). */
  readonly dir: FacingDir;
}

export const CHEF_SPOT_COUNT = 4;

function stationOf(slotIndex: number) {
  'worklet';
  return RECIPE_SLOTS_V3[clampInt(slotIndex, 0, RECIPE_SLOTS_V3.length - 1)];
}

export function stationSpot(slotIndex: number, spotIndex: number): ChefSpot {
  'worklet';
  const machine = machinePoint(stationOf(slotIndex).slotIndex, spotIndex);
  const dx = slotIndex % 2 === 0 ? -CHEF_STATION_SIDE_DX : CHEF_STATION_SIDE_DX;
  return { x: machine.x + dx, y: machine.y + (spotIndex === 3 ? 42 : 22),
    dir: vectorToDir(-dx, -32, 'NE', '4') };
}

export interface ChefSpotRequest {
  readonly chefIndex: number;
  readonly slotIndex: number;
  /** Placement the chef already holds for this very job (kept for the whole job). */
  readonly prior?: { readonly spotIndex: number; readonly ringIndex: number } | null;
}

export interface ChefSpotAssignment {
  readonly spotIndex: number;
  readonly ringIndex: number;
  readonly spot: ChefSpot;
}

/** A running order owns one machine until it finishes. Assign newcomers only after
 * reserving ongoing jobs, so a departure cannot move a neighbouring chef. */
export function assignChefSpots(requests: readonly ChefSpotRequest[]): Map<number, ChefSpotAssignment> {
  const out = new Map<number, ChefSpotAssignment>();
  const used = new Map<number, Set<number>>();
  const ordered = [...requests].sort((a, b) =>
    Number(!!b.prior) - Number(!!a.prior) || a.chefIndex - b.chefIndex);
  for (const req of ordered) {
    const occupied = used.get(req.slotIndex) ?? new Set<number>();
    let index = req.prior?.spotIndex ?? 0;
    if (index < 0 || index >= CHEF_SPOT_COUNT || occupied.has(index)) index = 0;
    while (occupied.has(index)) index++;
    occupied.add(index);
    used.set(req.slotIndex, occupied);
    out.set(req.chefIndex, { spotIndex: index, ringIndex: index, spot: stationSpot(req.slotIndex, index) });
  }
  return out;
}

export function polylineLength(pts: readonly PtV3[]): number {
  'worklet';
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return len;
}

/** Change rows only in the centre aisle. */
export function buildChefWalkPath(from: PtV3, to: PtV3): PtV3[] {
  'worklet';
  if (Math.abs(from.y - to.y) < 45) return [from, to];
  return [from, { x: CENTER_AISLE_X, y: from.y }, { x: CENTER_AISLE_X, y: to.y }, to];
}

export interface ChefWalkPlan {
  /** Full path including the previous workstation. */
  readonly path: readonly PtV3[];
  /** Seconds spent walking; 0 when no walk is needed or motion is reduced. */
  readonly walkSec: number;
  readonly fullLength: number;
}

export function planChefWalk(
  from: PtV3,
  to: PtV3,
  cookSec: number,
  reducedMotion = false,
): ChefWalkPlan {
  'worklet';
  const full = buildChefWalkPath(from, to);
  const fullLength = polylineLength(full);
  if (reducedMotion || fullLength < 1 || !(cookSec > 0)) {
    return { path: [to], walkSec: 0, fullLength };
  }
  const walkSec = Math.min(
    CHEF_WALK_MAX_FRACTION * cookSec,
    CHEF_WALK_MAX_SEC,
    fullLength / CHEF_WALK_NOMINAL_SPEED,
  );
  if (!(walkSec > 1e-3)) return { path: [to], walkSec: 0, fullLength };
  const path = full;
  return { path, walkSec, fullLength };
}

/** Ring fill 0..1: empty while walking, then linear from arrival to the real finish. Monotonic. */
export function ringFill(nowSec: number, arriveSec: number, endSec: number): number {
  'worklet';
  if (!(nowSec > arriveSec)) return 0;
  return clamp01((nowSec - arriveSec) / Math.max(0.05, endSec - arriveSec));
}

// ---------------------------------------------------------------------------
// Rings and surface dish positions
// ---------------------------------------------------------------------------

export interface RingLayout {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export function stationRingLayout(slotIndex: number, ringIndex: number): RingLayout {
  'worklet';
  const m = machinePoint(slotIndex, ringIndex);
  return { x: m.x, y: m.y - 46, r: STATION_RING_RADIUS };
}

export function stationDishPos(slotIndex: number, portionIndex: number): PtV3 {
  'worklet';
  const m = machinePoint(slotIndex, portionIndex);
  return { x: m.x, y: m.y + STATION_SURFACE_DY };
}

// ---------------------------------------------------------------------------
// Plate timeline: station -> shelf slot -> waiter tray
// ---------------------------------------------------------------------------

export type PlateStage = 'cooking' | 'drop' | 'shelf' | 'tray';

export interface PlateTimeline {
  readonly stage: PlateStage;
  /** 0..1 inside the drop flight (only meaningful when `stage === 'drop'`). */
  readonly dropProgress: number;
  readonly dropSec: number;
}

/** Seconds of the carry trip that the waiter spends walking empty-handed to the shelf slot. */
export function waiterPickupLeadSec(carrySec: number): number {
  'worklet';
  const dur = Number.isFinite(carrySec) ? Math.max(0.05, carrySec) : 0.05;
  return Math.min(WAITER_PICKUP_MAX_FRACTION * dur, WAITER_PICKUP_MAX_SEC);
}

/**
 * Exactly one stage per instant, derived only from engine timestamps:
 *  now < readyAt            -> 'cooking' (dish on the station)
 *  readyAt .. +dropSec      -> 'drop' (flight, never replayed once its window has passed)
 *  .. pickupAt              -> 'shelf'
 *  >= pickupAt              -> 'tray' (shelf slot is free again in the same frame)
 * `readyAt = null` means the plate was already on the shelf when first seen (no flight).
 */
export function plateTimelineAt(
  nowSec: number,
  readyAtSec: number | null,
  pickupAtSec: number | null,
  reducedMotion = false,
): PlateTimeline {
  'worklet';
  const ready = readyAtSec === null ? -Infinity : readyAtSec;
  const pickup = pickupAtSec === null ? Infinity : pickupAtSec;
  let dropSec = reducedMotion || readyAtSec === null ? 0 : PLATE_DROP_SEC;
  if (dropSec > 0 && Number.isFinite(pickup)) {
    dropSec = Math.min(dropSec, Math.max(0, (pickup - ready) * PLATE_DROP_GAP_FRACTION));
  }
  if (nowSec >= pickup) return { stage: 'tray', dropProgress: 1, dropSec };
  if (nowSec < ready) return { stage: 'cooking', dropProgress: 0, dropSec };
  if (dropSec > 0 && nowSec < ready + dropSec) {
    return { stage: 'drop', dropProgress: clamp01((nowSec - ready) / dropSec), dropSec };
  }
  return { stage: 'shelf', dropProgress: 1, dropSec };
}

/** Flight pose from the station surface to the shelf slot (eased, with a small arc). */
export function plateFlightPos(from: PtV3, to: PtV3, progress: number): PtV3 {
  'worklet';
  const p = clamp01(progress);
  const e = p * p * (3 - 2 * p);
  return {
    x: from.x + (to.x - from.x) * e,
    y: from.y + (to.y - from.y) * e - PLATE_DROP_ARC * Math.sin(Math.PI * p),
  };
}

// ---------------------------------------------------------------------------
// Shelf slots (stable per orderId)
// ---------------------------------------------------------------------------

export interface ShelfSlotRequest {
  readonly orderId: string;
  readonly recipeSlot: number;
  /** Previously assigned slot (adapter memory / snapshot), if any. */
  readonly given?: number | null;
  /** False once the waiter has picked the plate up: the slot is free for others, the id keeps it. */
  readonly holds: boolean;
  /** Ordering for simultaneous arrivals (ready time, else cook end, else sequence). */
  readonly sortKey: number;
}

export function desiredShelfSlot(recipeSlot: number): number {
  'worklet';
  const st = stationOf(recipeSlot);
  return clampInt(Math.round((st.x - SHELF_SLOTS_V3[0].x) / SHELF_STEP_X), 0, SHELF_SLOTS_V3.length - 1);
}

/**
 * orderId -> shelf slot. Existing assignments are kept (and never renumbered when the ready list
 * compacts); newcomers, ordered by `sortKey`, take the free slot nearest to their station.
 */
export function assignShelfSlots(requests: readonly ShelfSlotRequest[]): Map<string, number> {
  const out = new Map<string, number>();
  const used = new Set<number>();
  const ordered = requests
    .slice()
    .sort((a, b) =>
      a.sortKey !== b.sortKey ? a.sortKey - b.sortKey : a.orderId < b.orderId ? -1 : a.orderId > b.orderId ? 1 : 0,
    );
  const validGiven = (g: number | null | undefined): g is number =>
    typeof g === 'number' && Number.isInteger(g) && g >= 0 && g < SHELF_SLOTS_V3.length;

  const pending: ShelfSlotRequest[] = [];
  for (const req of ordered) {
    if (!validGiven(req.given)) {
      pending.push(req);
    } else if (!req.holds) {
      out.set(req.orderId, req.given);
    } else if (!used.has(req.given)) {
      used.add(req.given);
      out.set(req.orderId, req.given);
    } else {
      pending.push(req);
    }
  }
  for (const req of pending) {
    const want = desiredShelfSlot(req.recipeSlot);
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < SHELF_SLOTS_V3.length; i++) {
      if (used.has(i)) continue;
      const d = Math.abs(i - want);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    if (best < 0) best = want;
    if (req.holds) used.add(best);
    out.set(req.orderId, best);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Waiter trip: empty approach to the shelf slot, then the carry path to the seat
// ---------------------------------------------------------------------------

export interface WaiterTripPlan {
  readonly startSec: number;
  /** Moment the plate leaves the shelf and sits on the tray. */
  readonly pickupSec: number;
  readonly endSec: number;
  readonly approach: readonly PtV3[];
  readonly carry: readonly PtV3[];
}

export function planWaiterTrip(
  waiterIndex: number,
  shelfSlot: number,
  seatId: SeatIndex,
  startSec: number,
  endSec: number,
  seats?: readonly SeatLayoutV3[],
): WaiterTripPlan {
  'worklet';
  const dur = Math.max(0.05, endSec - startSec);
  const carry = buildWaiterDeliveryPath(shelfSlot, seatId, seats);
  const home = WAITER_HOMES_V3[clampInt(waiterIndex, 0, WAITER_HOMES_V3.length - 1)];
  return {
    startSec,
    pickupSec: startSec + waiterPickupLeadSec(dur),
    endSec: startSec + dur,
    approach: [{ x: home.x, y: home.y }, carry[0]],
    carry,
  };
}

export interface WaiterTripPose {
  readonly x: number;
  readonly y: number;
  readonly dir: FacingDir;
  /** True from the pickup instant on (plate is on the tray). */
  readonly carrying: boolean;
}

export function sampleWaiterTrip(
  plan: WaiterTripPlan,
  nowSec: number,
  dirMode: '8' | '4',
): WaiterTripPose {
  'worklet';
  if (nowSec < plan.pickupSec) {
    const span = Math.max(1e-3, plan.pickupSec - plan.startSec);
    const s = samplePolyline(plan.approach, (nowSec - plan.startSec) / span, 'SE', dirMode);
    return { x: s.x, y: s.y, dir: s.dir, carrying: false };
  }
  const span = Math.max(1e-3, plan.endSec - plan.pickupSec);
  const s = samplePolyline(plan.carry, (nowSec - plan.pickupSec) / span, 'SE', dirMode);
  return { x: s.x, y: s.y, dir: s.dir, carrying: true };
}
