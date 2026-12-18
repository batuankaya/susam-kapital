/** Kitchen, dining room, and scrollable viewport share a single world coordinate system. */
import type { FacingDir } from './atlasContract';
import { vectorToDir } from './atlasContract';
import type { RecipeSlotIndex, SeatIndex, TableIndex } from './v3Contract';

export const WORLD_W_V3 = 375;
export const KITCHEN_EXTENSION = 240;
export const WORLD_H_V3 = 460 + KITCHEN_EXTENSION;
export const MIN_TARGET_PT_V3 = 44;

/** Ground contact oval under mobile actors (79 §Görüntü ve ölçek: 25x10 world units, 16% opacity). */
export const SHADOW_OVAL_W = 25;
export const SHADOW_OVAL_H = 10;

export interface PtV3 {
  readonly x: number;
  readonly y: number;
}

export interface RoomViewportOptions {
  readonly allowVerticalScroll?: boolean;
  readonly scrollY?: number;
}

export interface RoomViewport {
  readonly viewW: number;
  readonly viewH: number;
  /** Uniform scale = min(viewW / 375, viewH / WORLD_H_V3) in aspect-fit mode, or viewW / 375 when vertically scrollable. */
  readonly scale: number;
  /** Centered left margin in screen pt (0 when scrollable). */
  readonly offsetX: number;
  /** Centered top margin in screen pt, or -scrollY when scrollable. */
  readonly offsetY: number;
  /** Rendered world width in screen pt. */
  readonly worldScreenW: number;
  /** Rendered world height in screen pt. */
  readonly worldScreenH: number;
  /** Active vertical scroll offset in screen pt (0 when !canScroll). */
  readonly scrollY: number;
  /** Maximum vertical scroll offset in screen pt (0 when !canScroll). */
  readonly maxScrollY: number;
  /** True when allowVerticalScroll is enabled and worldHAtWidth exceeds viewH + 0.5. */
  readonly canScroll: boolean;
  /** Total scrollable content height in screen pt. */
  readonly contentHeight: number;
}

export function makeViewport(
  viewW: number,
  viewH: number,
  options?: RoomViewportOptions,
): RoomViewport {
  'worklet';
  const safeW = Number.isFinite(viewW) ? Math.max(0, viewW) : 0;
  const safeH = Number.isFinite(viewH) ? Math.max(0, viewH) : 0;

  if (options?.allowVerticalScroll === true && safeW > 0 && safeH > 0) {
    const worldHAtWidth = (safeW * WORLD_H_V3) / WORLD_W_V3;
    if (worldHAtWidth > safeH + 0.5) {
      const scale = safeW / WORLD_W_V3;
      const maxScrollY = worldHAtWidth - safeH;
      const rawScrollY = options.scrollY;
      const finiteScrollY =
        typeof rawScrollY === 'number' && Number.isFinite(rawScrollY) ? rawScrollY : 0;
      const scrollY = Math.min(maxScrollY, Math.max(0, finiteScrollY));
      return {
        viewW: safeW,
        viewH: safeH,
        scale,
        offsetX: 0,
        offsetY: -scrollY,
        worldScreenW: safeW,
        worldScreenH: worldHAtWidth,
        scrollY,
        maxScrollY,
        canScroll: true,
        contentHeight: worldHAtWidth,
      };
    }
  }

  const scale = safeW > 0 && safeH > 0 ? Math.min(safeW / WORLD_W_V3, safeH / WORLD_H_V3) : 1;
  const worldScreenW = WORLD_W_V3 * scale;
  const worldScreenH = WORLD_H_V3 * scale;
  return {
    viewW: safeW,
    viewH: safeH,
    scale,
    offsetX: (safeW - worldScreenW) / 2,
    offsetY: (safeH - worldScreenH) / 2,
    worldScreenW,
    worldScreenH,
    scrollY: 0,
    maxScrollY: 0,
    canScroll: false,
    contentHeight: safeH,
  };
}

export function makeScrollableViewport(
  viewW: number,
  viewH: number,
  scrollY = 0,
): RoomViewport {
  'worklet';
  return makeViewport(viewW, viewH, { allowVerticalScroll: true, scrollY });
}

export function worldToScreenV3(vp: RoomViewport, pt: PtV3): PtV3 {
  'worklet';
  return {
    x: vp.offsetX + pt.x * vp.scale,
    y: vp.offsetY + pt.y * vp.scale,
  };
}

export function screenToWorldV3(vp: RoomViewport, pt: PtV3): PtV3 {
  'worklet';
  if (!Number.isFinite(vp.scale) || vp.scale <= 0) {
    return { x: 0, y: 0 };
  }
  return {
    x: (pt.x - vp.offsetX) / vp.scale,
    y: (pt.y - vp.offsetY) / vp.scale,
  };
}

export interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Centered screen-space touch target (>= 44x44 pt) clamped horizontally inside [0, viewW]
 * and vertically inside the scrolled world bounds when `vp.canScroll` is true, or [0, viewH] otherwise.
 */
export function screenTargetRect(
  vp: RoomViewport,
  worldCenter: PtV3,
  worldW: number,
  worldH: number,
): ScreenRect {
  const width = Math.max(MIN_TARGET_PT_V3, worldW * vp.scale);
  const height = Math.max(MIN_TARGET_PT_V3, worldH * vp.scale);
  const center = worldToScreenV3(vp, worldCenter);
  const maxLeft = Math.max(0, vp.viewW - width);
  const left = Math.min(maxLeft, Math.max(0, center.x - width / 2));

  const rawTop = center.y - height / 2;
  let top: number;
  if (vp.canScroll) {
    const minTop = vp.offsetY;
    const maxTop = Math.max(vp.offsetY, vp.offsetY + vp.worldScreenH - height);
    top = Math.min(maxTop, Math.max(minTop, rawTop));
  } else {
    const maxTop = Math.max(0, vp.viewH - height);
    top = Math.min(maxTop, Math.max(0, rawTop));
  }

  return { left, top, width, height };
}

/** Check whether two screen rectangles strictly overlap (area > epsilon). */
export function rectsOverlap(a: ScreenRect, b: ScreenRect, eps = 0.25): boolean {
  const ox = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const oy = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return ox > eps && oy > eps;
}

// ---------------------------------------------------------------------------
// Back Kitchen: 6 Recipe Slots, 4 Chef Work Points, Counter & 8-Slot Delivery Shelf
// ---------------------------------------------------------------------------

export interface RecipeSlotLayout {
  readonly slotIndex: RecipeSlotIndex;
  readonly labelCenter: PtV3;
  readonly x: number;
  readonly y: number;
  readonly touchW: number;
  readonly touchH: number;
  /** Dokunma alanı: etiketin üstünden tezgâhın/yemeğin altına kadar (kullanıcı: yemeğe basınca yükselt). */
  readonly standTouchCenter: PtV3;
  readonly standTouchH: number;
}

/** Three pairs of workbenches flank a continuous service aisle. */
export const RECIPE_SLOTS_V3: readonly RecipeSlotLayout[] = ([0, 1, 2, 3, 4, 5] as const).map(
  (slotIndex) => {
    const x = slotIndex % 2 === 0 ? 86 : 289;
    const y = 461 + Math.floor(slotIndex / 2) * 103;
    return {
      slotIndex, x, y,
      labelCenter: { x, y: y - 69 },
      touchW: 154, touchH: 44,
      standTouchCenter: { x, y: y - 36 },
      standTouchH: 100,
    };
  },
);

/** First machine stays in the middle. New machines expand outward, then inward. */
export function machinePoint(slot: number, index: number): PtV3 {
  'worklet';
  const station = RECIPE_SLOTS_V3[slot];
  const side = slot % 2 === 0 ? -1 : 1;
  const dx = index === 1 ? side * 49 : index === 2 ? -side * 49 : 0;
  return { x: station.x + dx, y: station.y };
}

export interface StandAnchorGeometry {
  readonly slotIndex: RecipeSlotIndex;
  readonly worldPt: PtV3;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rect: ScreenRect;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly containerW: number;
  readonly containerH: number;
  readonly scrollY: number;
}

export function getStandAnchorWorld(slotIndex: RecipeSlotIndex): PtV3 {
  'worklet';
  const idx = Math.max(0, Math.min(RECIPE_SLOTS_V3.length - 1, Math.trunc(slotIndex)));
  const slot = RECIPE_SLOTS_V3[idx] ?? RECIPE_SLOTS_V3[0];
  return { x: slot.labelCenter.x, y: slot.labelCenter.y };
}

export function getStandAnchorScreen(
  vp: RoomViewport,
  slotIndex: RecipeSlotIndex,
): StandAnchorGeometry {
  const idx = Math.max(0, Math.min(RECIPE_SLOTS_V3.length - 1, Math.trunc(slotIndex)));
  const slot = RECIPE_SLOTS_V3[idx] ?? RECIPE_SLOTS_V3[0];
  const worldPt = getStandAnchorWorld(slot.slotIndex);
  const rect = screenTargetRect(vp, worldPt, slot.touchW, slot.touchH);
  return {
    slotIndex: slot.slotIndex,
    worldPt,
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
    rect,
    viewportWidth: vp.viewW,
    viewportHeight: vp.viewH,
    containerW: vp.viewW,
    containerH: vp.viewH,
    scrollY: vp.scrollY,
  };
}

/** 4 chef work points behind the kitchen counter (feet just behind the counter lip). */
export const CHEF_SCALE = 1.26;
export const WAITER_SCALE = 1.16;
export const CHEF_WORK_POINTS: readonly PtV3[] = [
  { x: 75, y: 366 },
  { x: 150, y: 366 },
  { x: 225, y: 366 },
  { x: 300, y: 366 },
];

export const CHEF_STATION_SIDE_DX = 12;
export const STATION_SURFACE_DY = -16;
export const STATION_RING_RADIUS = 8;

/** Kitchen counter & pass-through delivery shelf contact lines. */
export const COUNTER_CENTER_X = 187.5;
export const COUNTER_WIDTH = 330;
/** Counter front face base Y (> CHEF_WORK_POINTS.y so it occludes chef legs). */
export const COUNTER_FRONT_Y = 329;
/** Cooking dish hand-anchor sort Y (> COUNTER_FRONT_Y so hands & active plate stay in front). */
export const COOKING_DISH_SORT_Y = COUNTER_FRONT_Y + 1;
/** Delivery shelf surface base Y (> COUNTER_FRONT_Y). */
export const SHELF_BASE_Y = COUNTER_FRONT_Y + 4;
export const SHELF_PLATE_VISUAL_Y = SHELF_BASE_Y - 10;

/** 8 individual ready-plate slots along the delivery shelf (matching max 8 seats). */
export const SHELF_SLOTS_V3: readonly PtV3[] = Array.from({ length: 8 }, (_, i) => ({
  x: 65 + i * 35,
  y: SHELF_PLATE_VISUAL_Y,
}));

export function chefDropPoint(slot: number) {
  'worklet';
  const shelf = SHELF_SLOTS_V3[slot];
  return { x: shelf.x, y: CHEF_WORK_POINTS[0].y, dir: 'NE' as const };
}

// ---------------------------------------------------------------------------
// Service Corridor & Waiter Homes
// ---------------------------------------------------------------------------

export const CENTER_AISLE_X = 187.5;
export const WAITER_PICKUP_Y = 298;
export const MID_CORRIDOR_Y = 160;

/** 4 waiter idle spots in the service corridor (clear of shelf, tables, and door). */
export const WAITER_HOMES_V3: readonly PtV3[] = [
  { x: 108, y: 280 },
  { x: 267, y: 280 },
  { x: 156, y: 280 },
  { x: 219, y: 280 },
];

// ---------------------------------------------------------------------------
// Dining Hall: 2x2 Two-Seat Tables (8 Distinct Seats) + Per-Table Tip Anchors
// ---------------------------------------------------------------------------

export interface TableLayoutV3 {
  readonly tableIndex: TableIndex;
  readonly col: 0 | 1;
  readonly row: 0 | 1;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Back table contact line Y (waiters delivering to back seat stop behind tableBaseY). */
  readonly backContactY: number;
  /** Front table contact line Y (waiters delivering to front seat stop in front of tableBaseY). */
  readonly frontContactY: number;
  /** Waiter inner aisle delivery X beside this table. */
  readonly deliveryX: number;
  /** Aggregated tip touch target center (non-overlapping with all 8 seats on SE & large phones). */
  readonly tipPoint: PtV3;
}

export const TABLES_V3: readonly TableLayoutV3[] = [
  {
    tableIndex: 0,
    col: 0,
    row: 0,
    x: 82,
    y: 104,
    width: 76,
    height: 36,
    backContactY: 90,
    frontContactY: 118,
    deliveryX: 136,
    tipPoint: { x: 154, y: 104 },
  },
  {
    tableIndex: 1,
    col: 1,
    row: 0,
    x: 293,
    y: 104,
    width: 76,
    height: 36,
    backContactY: 90,
    frontContactY: 118,
    deliveryX: 239,
    tipPoint: { x: 221, y: 104 },
  },
  {
    tableIndex: 2,
    col: 0,
    row: 1,
    x: 82,
    y: 217,
    width: 76,
    height: 36,
    backContactY: 203,
    frontContactY: 231,
    deliveryX: 136,
    tipPoint: { x: 154, y: 185 },
  },
  {
    tableIndex: 3,
    col: 1,
    row: 1,
    x: 293,
    y: 217,
    width: 76,
    height: 36,
    backContactY: 203,
    frontContactY: 231,
    deliveryX: 239,
    tipPoint: { x: 221, y: 185 },
  },
];

export interface SeatLayoutV3 {
  readonly seatId: SeatIndex;
  readonly tableIndex: TableIndex;
  readonly isFront: boolean;
  /** Chair draw position & depth Y. */
  readonly chairPt: PtV3;
  readonly chairSortY: number;
  /** Seated customer foot position & depth Y. */
  readonly guestPt: PtV3;
  readonly guestSortY: number;
  /** True 4-dir facing while seated (NO mirroring). */
  readonly facing: FacingDir;
  /** Served plate position on the tabletop (drawn after table, before front guest). */
  readonly platePt: PtV3;
  readonly plateSortY: number;
  /** Waiter delivery stop point for this seat (respects back vs front table contact lines). */
  readonly waiterDeliverPt: PtV3;
  /** Touch target center in world units (>= 44x44 pt, guaranteed non-overlapping). */
  readonly touchCenter: PtV3;
  readonly touchW: number;
  readonly touchH: number;
}

/**
 * 8 seats: seatId = tableIndex * 2 + (0 = back seat, 1 = front seat).
 * Strict Y-sort per seating group:
 *   backChair (ty - 33) < backGuest (ty - 29) < waiterBackDeliver (ty - 12)
 *   < table (ty) < plate (ty + 2) < waiterFrontDeliver (ty + 16)
 *   < frontGuest (ty + 26) < frontChair (ty + 32)
 */
export const SEATS_V3: readonly SeatLayoutV3[] = TABLES_V3.flatMap((t) => {
  const isLeft = t.col === 0;
  // Stagger back & front seat X slightly so both faces & order bubbles separate cleanly
  const backX = isLeft ? t.x - 25 : t.x + 25;
  const frontX = isLeft ? t.x + 12 : t.x - 12;

  const backSeat: SeatLayoutV3 = {
    seatId: (t.tableIndex * 2) as SeatIndex,
    tableIndex: t.tableIndex,
    isFront: false,
    chairPt: { x: backX, y: t.y - 33 },
    chairSortY: t.y - 33,
    guestPt: { x: backX, y: t.y - 29 },
    guestSortY: t.y - 29,
    facing: isLeft ? 'SE' : 'SW',
    platePt: { x: isLeft ? t.x - 22 : t.x + 22, y: t.y - 9 }, // müşterinin önü, masa üstü
    plateSortY: t.y + 2,
    waiterDeliverPt: { x: t.deliveryX, y: t.y - 12 },
    touchCenter: { x: t.x + (isLeft ? 8 : -8), y: t.y - 40 },
    touchW: 48,
    touchH: 44,
  };

  const frontSeat: SeatLayoutV3 = {
    seatId: (t.tableIndex * 2 + 1) as SeatIndex,
    tableIndex: t.tableIndex,
    isFront: true,
    chairPt: { x: frontX, y: t.y + 32 },
    chairSortY: t.y + 32,
    guestPt: { x: frontX, y: t.y + 26 },
    guestSortY: t.y + 26,
    facing: isLeft ? 'NW' : 'NE',
    platePt: { x: isLeft ? t.x - 3 : t.x + 3, y: t.y - 13 }, // ön müşterinin başının ilerisi, gövdesinin arkasında kalmasın
    plateSortY: t.y + 2,
    waiterDeliverPt: { x: t.deliveryX, y: t.y + 16 },
    touchCenter: { x: t.x + (isLeft ? -23 : 23), y: t.y + 24 },
    touchW: 48,
    touchH: 44,
  };

  return [backSeat, frontSeat];
});

export const TIP_TOUCH_W = 48;
export const TIP_TOUCH_H = 44;

// ---------------------------------------------------------------------------
// Courtyard Door & Offerer Path (never blocks aisle or Row 1 seating)
// ---------------------------------------------------------------------------

export const OFFERER_DOOR_PT: PtV3 = { x: CENTER_AISLE_X, y: 4 };
export const OFFERER_WAIT_PT: PtV3 = { x: CENTER_AISLE_X, y: 49 };
export const OFFERER_TOUCH_W = 48;
export const OFFERER_TOUCH_H = 44;

export const CUSTOMER_DOOR_PT: PtV3 = { x: WORLD_W_V3 / 2, y: 6 };
export const DEFAULT_CASH_TARGET_WORLD_PT: PtV3 = { x: WORLD_W_V3 / 2, y: 14 };

// ---------------------------------------------------------------------------
// Deterministic Waypoint Routes & Polyline Sampling (worklet-safe)
// ---------------------------------------------------------------------------

function pushPt(out: PtV3[], p: PtV3): void {
  'worklet';
  const last = out.length > 0 ? out[out.length - 1] : null;
  if (last && Math.abs(last.x - p.x) < 0.25 && Math.abs(last.y - p.y) < 0.25) return;
  out.push(p);
}

/**
 * Waiter delivery path from delivery shelf pickup -> center aisle -> seat delivery edge.
 * Strictly avoids walking through tables or blocking guests.
 */
export function buildWaiterDeliveryPath(shelfSlot: number, seatId: SeatIndex, seats = SEATS_V3): PtV3[] {
  'worklet';
  const clampedShelf = Math.max(0, Math.min(SHELF_SLOTS_V3.length - 1, shelfSlot));
  const pickupX = SHELF_SLOTS_V3[clampedShelf].x;
  const seat = seats[seatId];
  const out: PtV3[] = [];
  pushPt(out, { x: pickupX, y: WAITER_PICKUP_Y });
  pushPt(out, { x: CENTER_AISLE_X, y: WAITER_PICKUP_Y });
  pushPt(out, { x: CENTER_AISLE_X, y: seat.waiterDeliverPt.y });
  pushPt(out, seat.waiterDeliverPt);
  return out;
}

/**
 * Waiter empty return path from seat delivery edge -> center aisle -> waiter corridor home.
 */
export function buildWaiterReturnPath(seatId: SeatIndex, waiterIndex: number, seats = SEATS_V3): PtV3[] {
  'worklet';
  const seat = seats[seatId];
  const home = WAITER_HOMES_V3[Math.max(0, Math.min(WAITER_HOMES_V3.length - 1, waiterIndex))];
  const out: PtV3[] = [];
  pushPt(out, seat.waiterDeliverPt);
  pushPt(out, { x: CENTER_AISLE_X, y: seat.waiterDeliverPt.y });
  pushPt(out, { x: CENTER_AISLE_X, y: home.y });
  pushPt(out, home);
  return out;
}

/**
 * Customer walk-in path from courtyard door (187.5, 6) via center aisle to seat.guestPt.
 * Stays in the dining hall corridors without intersecting tables or kitchen counter.
 */
export function buildCustomerWalkInPath(seatId: SeatIndex, seats = SEATS_V3): PtV3[] {
  'worklet';
  const idx = Math.max(0, Math.min(seats.length - 1, Math.trunc(seatId)));
  const seat = seats[idx] ?? seats[0];
  const out: PtV3[] = [];
  pushPt(out, CUSTOMER_DOOR_PT);
  pushPt(out, { x: CENTER_AISLE_X, y: seat.guestPt.y });
  pushPt(out, seat.guestPt);
  return out;
}

/**
 * Customer walk-out path from seat.guestPt back to courtyard door (187.5, 6).
 * Exact reverse of `buildCustomerWalkInPath(seatId)`.
 */
export function buildCustomerWalkOutPath(seatId: SeatIndex, seats = SEATS_V3): PtV3[] {
  'worklet';
  return buildCustomerWalkInPath(seatId, seats).slice().reverse();
}

export interface SampledPose {
  readonly x: number;
  readonly y: number;
  readonly dir: FacingDir;
}

/**
 * Sample a polyline at normalized progress t in [0, 1], returning exact position
 * and true directional heading (no mirroring). Skips zero-length segments.
 */
export function samplePolyline(
  pts: readonly PtV3[],
  rawT: number,
  fallbackDir: FacingDir = 'SE',
  dirMode: '8' | '4' = '8',
): SampledPose {
  'worklet';
  if (pts.length === 0) return { x: CENTER_AISLE_X, y: WAITER_PICKUP_Y, dir: fallbackDir };
  if (pts.length === 1) return { x: pts[0].x, y: pts[0].y, dir: fallbackDir };

  const t = Math.max(0, Math.min(1, Number.isFinite(rawT) ? rawT : 0));
  let totalLen = 0;
  const segLens: number[] = [];
  let lastNonZeroIdx = -1;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const len = Math.hypot(dx, dy);
    segLens.push(len);
    totalLen += len;
    if (len > 1e-4) {
      lastNonZeroIdx = i;
    }
  }

  if (totalLen <= 1e-4 || lastNonZeroIdx < 0) {
    return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, dir: fallbackDir };
  }

  const targetDist = t * totalLen;
  let acc = 0;
  let lastValidDir: FacingDir = fallbackDir;
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i];
    if (len <= 1e-4) continue;
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    lastValidDir = vectorToDir(dx, dy, lastValidDir, dirMode);
    if (acc + len >= targetDist || i === lastNonZeroIdx) {
      const localT = Math.max(0, Math.min(1, (targetDist - acc) / len));
      return {
        x: a.x + dx * localT,
        y: a.y + dy * localT,
        dir: lastValidDir,
      };
    }
    acc += len;
  }

  const lastA = pts[lastNonZeroIdx];
  const lastB = pts[lastNonZeroIdx + 1];
  return {
    x: lastB.x,
    y: lastB.y,
    dir: vectorToDir(lastB.x - lastA.x, lastB.y - lastA.y, lastValidDir, dirMode),
  };
}
