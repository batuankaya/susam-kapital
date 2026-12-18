import { SELF_PICKUP_SEC } from '../config/restaurants';
import { diningLayout } from './diningLayout';
/**
 * Pure Deterministic Tur 3 Room Scene Evaluator (79_astra_3d_karar.md & 75_astra_tur3_nihai.md).
 *
 * Computes the complete Y-sorted draw list, ground shadows, priority eligibility,
 * per-table aggregated tips, offerer animation, and pet follower pose purely from
 * authoritative motor timestamps (`RoomViewSnapshot` + `displayActiveSec`).
 *
 * Guarantees:
 * - Zero Date.now() / Math.random() / timers / store writes.
 * - Zero income ever generated from animations or frame steps.
 * - Frame drops immediately re-sync to motor timestamps without drift.
 */

import { installedMachines } from '../config/world';
import {
  anchorPxToWorld,
  fallbackTrayOffsetWorld,
  hasEightDirAtlas,
  resolveAtlasAnchorPx,
  resolveAtlasFrame,
  resolveCustomerAtlasEntry,
  selectCustomerVariant,
  type AtlasManifestV1,
  type CustomerVariantId,
  type FacingDir,
  type PetId,
  type ResolvedAtlasFrame,
} from './atlasContract';
import {
  CENTER_AISLE_X,
  CHEF_WORK_POINTS,
  chefDropPoint,
  COUNTER_CENTER_X,
  COUNTER_FRONT_Y,
  DEFAULT_CASH_TARGET_WORLD_PT,
  OFFERER_DOOR_PT,
  OFFERER_WAIT_PT,
  RECIPE_SLOTS_V3,
  SHELF_BASE_Y,
  SHELF_SLOTS_V3,
  WAITER_HOMES_V3,
  WAITER_PICKUP_Y,
  WAITER_SCALE,
  buildCustomerWalkInPath,
  buildCustomerWalkOutPath,
  buildWaiterReturnPath,
  samplePolyline,
  type PtV3,
  type SeatLayoutV3,
} from './roomLayout';
import {
  assignChefSpots,
  assignShelfSlots,
  planChefWalk,
  planWaiterTrip,
  plateFlightPos,
  plateTimelineAt,
  ringFill,
  sampleWaiterTrip,
  stationDishPos,
  stationRingLayout,
  waiterPickupLeadSec,
  type ChefSpot,
  type ChefWalkPlan,
  type ShelfSlotRequest,
  type WaiterTripPlan,
} from './serviceFlow';
import {
  type ChefIndex,
  type OfferRewardKind,
  type OffererPhase,
  type RecipeSlotIndex,
  type RoomChefView,
  type RoomDeliveryEvent,
  type RoomEquippedView,
  type RoomOrderView,
  type RoomViewSnapshot,
  type RoomWaiterView,
  type SeatIndex,
  type TableIndex,
  type WaiterIndex,
} from './v3Contract';
import { LayerOrder, sortDrawItems, type SortableDrawItem } from './ysort';

/** Offerer arrive/leave walk duration in active seconds. */
export const OFFERER_WALK_SEC = 2;
/** Pet trails waiter #0 by this many active seconds along waiter #0's polyline. */
export const PET_LAG_SEC = 0.28;
/** Max client-side interpolation lead over the latest motor snapshot (prevents drift). */
export const MAX_INTERPOLATION_LEAD_SEC = 0.25;
/** Customer door-to-seat walk-in duration in active seconds. */
export const CUSTOMER_WALK_IN_SEC = 0.875;
/** Customer seat-to-door walk-out duration in active seconds. */
export const CUSTOMER_WALK_OUT_SEC = 0.875;
/** Standard delivery income popup duration in active seconds. */
export const DELIVERY_POPUP_DURATION_SEC = 1.05;
/** First-delivery cash-target flight popup duration in active seconds. */
export const DELIVERY_FIRST_FLIGHT_SEC = 1.15;
/** Reduced-motion delivery popup duration in active seconds. */
export const DELIVERY_REDUCED_MOTION_SEC = 0.95;
/** Stand level 10/25 milestone popup duration in active seconds. */
export const STAND_MILESTONE_DURATION_SEC = 1.4;
/** Maximum concurrent delivery popups shown in the scene. */
export const MAX_DELIVERY_POPUPS = 4;
/** Maximum concurrent stand milestone popups shown in the scene. */
export const MAX_STAND_MILESTONES = 3;

export interface GroundShadow {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** Scale multiplier (1 for adults, 0.7 for pet). */
  readonly scale: number;
}

export type RoomDrawItem =
  | RecipeSlotDrawItem
  | ChefDrawItem
  | CounterFrontDrawItem
  | CookingDishDrawItem
  | ShelfBaseDrawItem
  | ShelfPlateDrawItem
  | PlateFlightDrawItem
  | ChairDrawItem
  | SeatedGuestDrawItem
  | WalkingGuestDrawItem
  | TableDrawItem
  | TablePlateDrawItem
  | WaiterDrawItem
  | PetDrawItem
  | OffererDrawItem;

export interface RecipeSlotDrawItem extends SortableDrawItem {
  readonly kind: 'recipeSlot';
  readonly slotIndex: RecipeSlotIndex;
  readonly x: number;
  readonly y: number;
  readonly unlocked: boolean;
  readonly maxed: boolean;
  readonly level: number;
  readonly machines: number;
  readonly tier: 0 | 1 | 2;
  readonly activeCooking: boolean;
}

export interface ChefDrawItem extends SortableDrawItem {
  readonly kind: 'chef';
  readonly chefIndex: ChefIndex;
  readonly hireOrder: number;
  readonly x: number;
  readonly y: number;
  readonly dir: FacingDir;
  readonly clip: 'idle' | 'walk' | 'cook';
  readonly elapsedSec: number;
  /** Ring fill of the running job (0 while walking / idle) - the same ratio the ring and badge show. */
  readonly cookProgress: number;
  /** True while the chef is on the way to the station. */
  readonly walking: boolean;
  readonly orderId: string | null;
  readonly frame: ResolvedAtlasFrame | null;
}

export interface CounterFrontDrawItem extends SortableDrawItem {
  readonly kind: 'counterFront';
  readonly x: number;
  readonly y: number;
}

export interface CookingDishDrawItem extends SortableDrawItem {
  readonly kind: 'cookingDish';
  readonly chefIndex: ChefIndex;
  readonly orderId: string | null;
  readonly recipeSlot: RecipeSlotIndex;
  /** Position on the station's work surface. */
  readonly x: number;
  readonly y: number;
  readonly portionIndex: number;
  /** Icon size in world units (smaller when several portions share the surface). */
  readonly size: number;
  readonly progress: number;
  readonly isPerfect: boolean;
}

/** The finished dish travelling from its station surface to its shelf slot. */
export interface PlateFlightDrawItem extends SortableDrawItem {
  readonly kind: 'plateFlight';
  readonly orderId: string;
  readonly shelfSlot: number;
  readonly recipeSlot: RecipeSlotIndex;
  readonly x: number;
  readonly y: number;
  readonly progress: number;
  readonly isPerfect: boolean;
}

/** Progress ring above a station (drawn over the scene, never a touch target). */
export interface StationRingItem {
  readonly id: string;
  readonly orderId: string | null;
  readonly chefIndex: ChefIndex;
  readonly slotIndex: RecipeSlotIndex;
  readonly ringIndex: number;
  /** Number of portions currently running on this station. */
  readonly portionCount: number;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  /** 0 while the chef walks, then linear to the real finish. */
  readonly progress: number;
  readonly walking: boolean;
}

export interface ShelfBaseDrawItem extends SortableDrawItem {
  readonly kind: 'shelfBase';
  readonly x: number;
  readonly y: number;
}

export interface ShelfPlateDrawItem extends SortableDrawItem {
  readonly kind: 'shelfPlate';
  readonly orderId: string;
  readonly shelfSlot: number;
  readonly recipeSlot: RecipeSlotIndex;
  readonly x: number;
  readonly y: number;
  readonly isPerfect: boolean;
}

export interface ChairDrawItem extends SortableDrawItem {
  readonly kind: 'chair';
  readonly tableIndex: TableIndex;
  readonly seatId: SeatIndex;
  readonly isFront: boolean;
  readonly x: number;
  readonly y: number;
}

export interface SeatedGuestDrawItem extends SortableDrawItem {
  readonly kind: 'seatedGuest';
  readonly tableIndex: TableIndex;
  readonly seatId: SeatIndex;
  readonly isFront: boolean;
  readonly x: number;
  readonly y: number;
  readonly dir: FacingDir;
  readonly variant: CustomerVariantId;
  readonly outfitVariant: number;
  readonly orderId: string | null;
  readonly orderPhase: RoomOrderView['phase'] | null;
  readonly recipeSlot: RecipeSlotIndex | null;
  readonly isPrioritized: boolean;
  readonly canPrioritize: boolean;
  readonly cookProgress: number;
  readonly eatProgress: number;
  readonly frame: ResolvedAtlasFrame | null;
}

export interface WalkingGuestDrawItem extends SortableDrawItem {
  readonly kind: 'walking_guest';
  readonly orderId: string;
  readonly seatId: SeatIndex;
  readonly tableIndex: TableIndex;
  readonly seatIndex: 0 | 1;
  readonly variant: CustomerVariantId;
  readonly atlasKey: string;
  readonly clipName: 'walk' | 'sit';
  readonly usedWalkFallback: boolean;
  readonly walkPhase: 'in' | 'out' | 'pickup';
  readonly progress: number;
  readonly dir: FacingDir;
  readonly x: number;
  readonly y: number;
  readonly animSec: number;
  readonly customerSeed: number;
}

export interface TableDrawItem extends SortableDrawItem {
  readonly kind: 'table';
  readonly tableIndex: TableIndex;
  readonly x: number;
  readonly y: number;
}

export interface TablePlateDrawItem extends SortableDrawItem {
  readonly kind: 'tablePlate';
  readonly tableIndex: TableIndex;
  readonly seatId: SeatIndex;
  readonly orderId: string;
  readonly eatStartAtSec: number | null;
  readonly recipeSlot: RecipeSlotIndex;
  readonly x: number;
  readonly y: number;
  readonly isPerfect: boolean;
}

export interface WaiterDrawItem extends SortableDrawItem {
  readonly kind: 'waiter';
  readonly waiterIndex: WaiterIndex;
  readonly hireOrder: number;
  readonly x: number;
  readonly y: number;
  readonly dir: FacingDir;
  readonly clip: 'idle' | 'walk' | 'carry';
  readonly elapsedSec: number;
  readonly carryingRecipeSlot: RecipeSlotIndex | null;
  readonly carryingOrderId: string | null;
  readonly carryingIsPerfect: boolean;
  readonly trayPt: PtV3 | null;
  readonly frame: ResolvedAtlasFrame | null;
}

export interface PetDrawItem extends SortableDrawItem {
  readonly kind: 'pet';
  readonly petId: PetId;
  readonly x: number;
  readonly y: number;
  readonly dir: FacingDir;
  readonly clip: 'idle' | 'follow';
  readonly elapsedSec: number;
  readonly frame: ResolvedAtlasFrame | null;
}

export interface OffererDrawItem extends SortableDrawItem {
  readonly kind: 'offerer';
  readonly offerId: string;
  readonly x: number;
  readonly y: number;
  readonly dir: FacingDir;
  readonly clip: 'walk' | 'wave';
  readonly phase: OffererPhase;
  readonly remainingSec: number;
  readonly rewardKind?: OfferRewardKind;
  readonly boostSec?: number;
  readonly rewardCash: number;
  readonly tappable: boolean;
  readonly elapsedSec: number;
  readonly frame: ResolvedAtlasFrame | null;
}

export interface SeatInteractionState {
  readonly seatId: SeatIndex;
  readonly tableIndex: TableIndex;
  readonly orderId: string | null;
  readonly phase: RoomOrderView['phase'] | null;
  readonly recipeSlot: RecipeSlotIndex | null;
  readonly queuePosition: number | null;
  readonly isHeadOfQueue: boolean;
  readonly isPrioritized: boolean;
  readonly canPrioritize: boolean;
  readonly cookProgress: number;
}

export interface TableTipGroup {
  readonly tableIndex: TableIndex;
  readonly tipIds: readonly string[];
  readonly count: number;
  readonly totalAmount: number;
  /** Shortest remaining active seconds among tips on this table (for urgency ring). */
  readonly minRemainingSec: number;
  readonly maxRemainingSec: number;
}

export interface PriorityHudState {
  readonly waitingCount: number;
  readonly activePriorityOrderId: string | null;
  readonly cooldownRemainingSec: number;
  readonly hasAnyEligible: boolean;
}

export interface OffererUiState {
  readonly active: boolean;
  readonly visible: boolean;
  readonly offerId: string | null;
  readonly phase: OffererPhase;
  readonly tappable: boolean;
  readonly watchingAd: boolean;
  readonly rewardKind?: OfferRewardKind;
  readonly boostSec?: number;
  readonly rewardCash: number;
  readonly remainingSec: number;
  readonly worldPt: PtV3;
  readonly x: number;
  readonly y: number;
}

export interface DeliveryPopupItem {
  readonly seq: number;
  readonly deliveryId: string;
  readonly orderId: string;
  readonly seatId: SeatIndex;
  readonly tableIndex: TableIndex;
  readonly amount: number;
  readonly creditedCash: number;
  readonly isPerfect: boolean;
  readonly tempBoostActive: boolean;
  readonly fliesToCash: boolean;
  readonly progress: number;
  readonly opacity: number;
  readonly startPt: PtV3;
  readonly targetPt: PtV3;
  readonly x: number;
  readonly y: number;
  readonly stackSlot: number;
  readonly reducedMotion: boolean;
}

export interface StandMilestoneFeedback {
  readonly id: string;
  readonly slotIndex: RecipeSlotIndex;
  readonly threshold: 10 | 25;
  readonly level: number;
  readonly progress: number;
  readonly opacity: number;
  readonly x: number;
  readonly y: number;
  readonly stackSlot: number;
  readonly reducedMotion: boolean;
}

export interface RoomSceneModel {
  readonly restaurantSize: number;
  readonly activeTimeSec: number;
  readonly cityIndex: number;
  readonly equipped: RoomEquippedView;
  readonly shadows: readonly GroundShadow[];
  readonly drawList: readonly RoomDrawItem[];
  /** Station progress rings, drawn above the Y-sorted list. */
  readonly stationRings: readonly StationRingItem[];
  readonly seatStates: readonly SeatInteractionState[];
  readonly tipGroups: readonly TableTipGroup[];
  readonly priorityHud: PriorityHudState;
  readonly offererUi: OffererUiState;
  readonly deliveryPopups: readonly DeliveryPopupItem[];
  readonly standMilestones: readonly StandMilestoneFeedback[];
  readonly reducedMotion: boolean;
}

export interface EvaluateRoomSceneOptions {
  readonly visualState?: RoomVisualState;
  readonly reducedMotion?: boolean;
  readonly resetVisualState?: boolean;
  readonly cashTargetWorldPt?: PtV3;
}

export interface TrackedSeatGuest {
  readonly orderId: string;
  readonly variant: CustomerVariantId;
  readonly customerSeed: number;
  readonly phase: RoomOrderView['phase'];
}

export interface ActiveGuestWalk {
  readonly key: string;
  readonly orderId: string;
  readonly seatId: SeatIndex;
  readonly tableIndex: TableIndex;
  readonly seatIndex: 0 | 1;
  readonly variant: CustomerVariantId;
  readonly walkPhase: 'in' | 'out';
  readonly startSec: number;
  readonly durationSec: number;
  readonly customerSeed: number;
}

export interface ActiveDeliveryPopupRecord {
  readonly event: RoomDeliveryEvent;
  readonly isFirstDelivery: boolean;
}

export interface ActiveStandMilestoneRecord {
  readonly id: string;
  readonly slotIndex: RecipeSlotIndex;
  readonly threshold: 10 | 25;
  readonly level: number;
  readonly startSec: number;
}

export interface RoomVisualState {
  initialized: boolean;
  lastSec: number;
  lastCityIndex: number;
  lastSeenDeliverySeq: number;
  milestoneCounter: number;
  readonly seenDeliveryIds: Set<string>;
  readonly seatOrders: Map<SeatIndex, TrackedSeatGuest>;
  readonly activeWalks: Map<string, ActiveGuestWalk>;
  activeDeliveryPopups: ActiveDeliveryPopupRecord[];
  activeMilestones: ActiveStandMilestoneRecord[];
  readonly recipeLevels: Map<RecipeSlotIndex, number>;
}

/** Create an isolated, pure per-room-mount visual state container (no module globals). */
export function createRoomVisualState(): RoomVisualState {
  return {
    initialized: false,
    lastSec: 0,
    lastCityIndex: -1,
    lastSeenDeliverySeq: 0,
    milestoneCounter: 0,
    seenDeliveryIds: new Set(),
    seatOrders: new Map(),
    activeWalks: new Map(),
    activeDeliveryPopups: [],
    activeMilestones: [],
    recipeLevels: new Map(),
  };
}

/**
 * Synchronize visual state to an authoritative snapshot without triggering synthetic
 * walk-ins/walk-outs, replay delivery popups, or historical 10/25 stand milestones.
 */
export function syncRoomVisualState(
  state: RoomVisualState,
  snapshot: RoomViewSnapshot,
  nowSec: number,
): RoomVisualState {
  const safeNow = Number.isFinite(nowSec) ? Math.max(0, nowSec) : snapshot.activeTimeSec;
  state.initialized = true;
  state.lastSec = safeNow;
  state.lastCityIndex = snapshot.cityIndex;

  state.seatOrders.clear();
  for (const ord of snapshot.orders) {
    if (ord.tableIndex >= snapshot.openTables) continue;
    state.seatOrders.set(ord.seatId, {
      orderId: ord.orderId,
      variant: selectCustomerVariant(ord.customerSeed, ord.orderId, ord.seatId),
      customerSeed: ord.customerSeed ?? ord.seatId,
      phase: ord.phase,
    });
  }

  state.activeWalks.clear();
  state.activeDeliveryPopups = [];
  state.activeMilestones = [];

  let maxRecentSeq = 0;
  if (snapshot.recentDeliveries) {
    for (const ev of snapshot.recentDeliveries) {
      if (ev.seq > maxRecentSeq) maxRecentSeq = ev.seq;
      state.seenDeliveryIds.add(ev.deliveryId);
    }
  }
  state.lastSeenDeliverySeq = Math.max(
    state.lastSeenDeliverySeq,
    (snapshot.nextDeliverySeq ?? 1) - 1,
    maxRecentSeq,
  );

  state.recipeLevels.clear();
  for (const rec of snapshot.recipes) {
    state.recipeLevels.set(rec.slotIndex, rec.level);
  }

  return state;
}

interface ChefJob {
  readonly chef: RoomChefView;
  readonly recipeSlot: RecipeSlotIndex;
  readonly startSec: number;
  readonly endSec: number;
  readonly spot: ChefSpot;
  readonly ringIndex: number;
  readonly plan: ChefWalkPlan;
  readonly carry: ChefWalkPlan;
  /** Moment the chef reaches the station; the ring is empty before it. */
  readonly arriveSec: number;
}

/** Initial standing place of a chef (also where a chef without memory starts walking from). */
function chefWaitPoint(chefIndex: number): PtV3 {
  const pt = CHEF_WORK_POINTS[Math.max(0, Math.min(CHEF_WORK_POINTS.length - 1, chefIndex))];
  return { x: pt.x, y: pt.y };
}

function clamp01(v: number): number {
  'worklet';
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Clamp display active seconds to a safe window near the motor snapshot so
 * animations interpolate smoothly yet NEVER drift past motor truth.
 */
export function clampDisplayActiveSec(
  snapshotActiveSec: number,
  elapsedSinceSnapshotSec: number,
): number {
  'worklet';
  const safeBase = Number.isFinite(snapshotActiveSec) ? Math.max(0, snapshotActiveSec) : 0;
  const lead = Math.max(0, Math.min(MAX_INTERPOLATION_LEAD_SEC, elapsedSinceSnapshotSec));
  return safeBase + lead;
}

/**
 * Filter and aggregate valid tips per table (75 & 79: 12s active lifetime,
 * one touch target per table, only non-expired tipIds emitted on tap).
 */
export function aggregateTableTips(
  snapshot: RoomViewSnapshot,
  nowActiveSec: number,
): TableTipGroup[] {
  const byTable = new Map<TableIndex, { tipIds: string[]; total: number; minRem: number; maxRem: number }>();

  for (const tip of snapshot.tips) {
    if (tip.tableIndex < 0 || tip.tableIndex >= snapshot.openTables) continue;
    const rem = tip.expiresAtSec - nowActiveSec;
    if (rem <= 0) continue;
    const existing = byTable.get(tip.tableIndex);
    if (!existing) {
      byTable.set(tip.tableIndex, {
        tipIds: [tip.tipId],
        total: tip.amount,
        minRem: rem,
        maxRem: rem,
      });
    } else {
      if (!existing.tipIds.includes(tip.tipId)) {
        existing.tipIds.push(tip.tipId);
        existing.total += tip.amount;
        if (rem < existing.minRem) existing.minRem = rem;
        if (rem > existing.maxRem) existing.maxRem = rem;
      }
    }
  }

  const groups: TableTipGroup[] = [];
  for (const ti of [0, 1, 2, 3] as const) {
    const entry = byTable.get(ti);
    if (entry && entry.tipIds.length > 0) {
      groups.push({
        tableIndex: ti,
        tipIds: entry.tipIds,
        count: entry.tipIds.length,
        totalAmount: entry.total,
        minRemainingSec: entry.minRem,
        maxRemainingSec: entry.maxRem,
      });
    }
  }
  return groups;
}

/**
 * Extract valid non-expired tipIds for a specific table at tap time.
 * Always called right before invoking `onCollectTips`.
 */
export function getValidTipIdsForTable(
  snapshot: RoomViewSnapshot,
  tableIndex: TableIndex,
  nowActiveSec: number,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tip of snapshot.tips) {
    if (tip.tableIndex !== tableIndex) continue;
    if (tip.expiresAtSec <= nowActiveSec) continue;
    if (seen.has(tip.tipId)) continue;
    seen.add(tip.tipId);
    out.push(tip.tipId);
  }
  return out;
}

/**
 * Determine queued order priority eligibility (75 & 79):
 * - Only orders in `phase === 'queued'` (not started cooking).
 * - At least 2 waiting orders required.
 * - Head of queue (index 0) is NEVER eligible.
 * - Only one active priority at a time; 15 active-second cooldown after selection.
 */
export function computePriorityMap(
  snapshot: RoomViewSnapshot,
  nowActiveSec: number,
): {
  queuePosByOrderId: Map<string, number>;
  eligibleOrderIds: Set<string>;
  hud: PriorityHudState;
} {
  const queued = snapshot.orders
    .filter((o) => o.phase === 'queued')
    .slice()
    .sort((a, b) => {
      if (a.createdAtSec !== b.createdAtSec) return a.createdAtSec - b.createdAtSec;
      return a.orderId < b.orderId ? -1 : a.orderId > b.orderId ? 1 : 0;
    });

  const queuePosByOrderId = new Map<string, number>();
  queued.forEach((o, idx) => queuePosByOrderId.set(o.orderId, idx));

  const cooldownRemainingSec = Math.max(0, snapshot.priority.cooldownEndsAtSec - nowActiveSec);
  const activePriorityOrderId =
    snapshot.priority.activeOrderId !== null &&
    queuePosByOrderId.has(snapshot.priority.activeOrderId)
      ? snapshot.priority.activeOrderId
      : null;

  const eligibleOrderIds = new Set<string>();
  const canSelectAny =
    snapshot.serviceStarted &&
    queued.length >= 2 &&
    activePriorityOrderId === null &&
    cooldownRemainingSec <= 0;

  const engineEligible = snapshot.priority.eligibleOrderIds;
  if (engineEligible) {
    // Engine is authoritative (it already excludes the head and enforces cooldown/single priority);
    // the room only requires that the id still maps to a queued order so stale ids never render.
    for (const id of engineEligible) {
      if (queuePosByOrderId.has(id) && snapshot.serviceStarted) eligibleOrderIds.add(id);
    }
  } else if (canSelectAny) {
    for (let i = 1; i < queued.length; i++) {
      eligibleOrderIds.add(queued[i].orderId);
    }
  }

  return {
    queuePosByOrderId,
    eligibleOrderIds,
    hud: {
      waitingCount: queued.length,
      activePriorityOrderId,
      cooldownRemainingSec,
      hasAnyEligible: eligibleOrderIds.size > 0,
    },
  };
}

function buildDeliveryPopupItem(
  ev: RoomDeliveryEvent,
  isFirstDelivery: boolean,
  nowSec: number,
  stackSlot: number,
  reducedMotion: boolean,
  seats: readonly SeatLayoutV3[],
  cashTargetWorldPt?: PtV3,
): DeliveryPopupItem {
  const fliesToCash = !reducedMotion && isFirstDelivery;
  const durationSec = reducedMotion
    ? DELIVERY_REDUCED_MOTION_SEC
    : fliesToCash
      ? DELIVERY_FIRST_FLIGHT_SEC
      : DELIVERY_POPUP_DURATION_SEC;
  const progress = clamp01((nowSec - ev.atSec) / durationSec);
  const opacity = progress > 0.7 ? clamp01((1 - progress) / 0.3) : 1;

  const seatIdx = Math.max(0, Math.min(seats.length - 1, Math.trunc(ev.seatId)));
  const seat = seats[seatIdx] ?? seats[0];
  const startPt: PtV3 = { x: seat.platePt.x, y: seat.platePt.y - 14 };
  const baseStartY = startPt.y - 16 * stackSlot;
  const targetPt: PtV3 = fliesToCash
    ? (cashTargetWorldPt ?? DEFAULT_CASH_TARGET_WORLD_PT)
    : reducedMotion
      ? { x: startPt.x, y: baseStartY }
      : { x: startPt.x, y: baseStartY - 24 };

  let x = startPt.x;
  let y = baseStartY;
  if (!reducedMotion) {
    if (fliesToCash) {
      const cx = (startPt.x + targetPt.x) * 0.5 + (startPt.x <= CENTER_AISLE_X ? -24 : 24);
      const cy = Math.min(baseStartY, targetPt.y) + Math.abs(baseStartY - targetPt.y) * 0.22;
      const t =
        progress < 0.5
          ? 2 * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      const u = 1 - t;
      x = u * u * startPt.x + 2 * u * t * cx + t * t * targetPt.x;
      y = u * u * baseStartY + 2 * u * t * cy + t * t * targetPt.y;
    } else {
      const eased = 1 - (1 - progress) * (1 - progress);
      y = baseStartY - 24 * eased;
    }
  }

  return {
    seq: ev.seq,
    deliveryId: ev.deliveryId,
    orderId: ev.orderId,
    seatId: ev.seatId,
    tableIndex: ev.tableIndex,
    amount: ev.amount,
    creditedCash: ev.creditedCash,
    isPerfect: ev.isPerfect,
    tempBoostActive: ev.tempBoostActive,
    fliesToCash,
    progress,
    opacity,
    startPt,
    targetPt,
    x,
    y,
    stackSlot,
    reducedMotion,
  };
}

function finalizeDeliveryPopups(
  records: readonly ActiveDeliveryPopupRecord[],
  nowSec: number,
  reducedMotion: boolean,
  seats: readonly SeatLayoutV3[],
  cashTargetWorldPt?: PtV3,
): DeliveryPopupItem[] {
  const tableCounts = new Map<TableIndex, number>();
  const out: DeliveryPopupItem[] = [];
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const stackSlot = tableCounts.get(rec.event.tableIndex) ?? 0;
    tableCounts.set(rec.event.tableIndex, stackSlot + 1);
    out.push(
      buildDeliveryPopupItem(
        rec.event,
        rec.isFirstDelivery,
        nowSec,
        stackSlot,
        reducedMotion,
        seats,
        cashTargetWorldPt,
      ),
    );
  }
  return out;
}

function evaluateStatelessDeliveryPopups(
  snapshot: RoomViewSnapshot,
  nowSec: number,
  reducedMotion: boolean,
  seats: readonly SeatLayoutV3[],
  cashTargetWorldPt?: PtV3,
): DeliveryPopupItem[] {
  const events = snapshot.recentDeliveries;
  if (!events || events.length === 0) return [];

  const seenIds = new Set<string>();
  const active: ActiveDeliveryPopupRecord[] = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (seenIds.has(ev.deliveryId)) continue;
    seenIds.add(ev.deliveryId);
    const isFirstDelivery = ev.seq === 1 || snapshot.totalDeliveries === 1;
    const fliesToCash = !reducedMotion && isFirstDelivery;
    const dur = reducedMotion
      ? DELIVERY_REDUCED_MOTION_SEC
      : fliesToCash
        ? DELIVERY_FIRST_FLIGHT_SEC
        : DELIVERY_POPUP_DURATION_SEC;
    const age = nowSec - ev.atSec;
    if (age >= 0 && age < dur) {
      active.push({ event: ev, isFirstDelivery });
    }
  }
  if (active.length === 0) return [];
  active.sort((a, b) => {
    if (a.event.atSec !== b.event.atSec) return a.event.atSec - b.event.atSec;
    return a.event.seq - b.event.seq;
  });
  const capped =
    active.length > MAX_DELIVERY_POPUPS
      ? active.slice(active.length - MAX_DELIVERY_POPUPS)
      : active;
  return finalizeDeliveryPopups(capped, nowSec, reducedMotion, seats, cashTargetWorldPt);
}

/** Evaluate offerer arrive / wave / leave pose purely from motor timestamps. */
export function evaluateOfferer(
  snapshot: RoomViewSnapshot,
  nowActiveSec: number,
  manifest: AtlasManifestV1,
): { drawItem: OffererDrawItem | null; ui: OffererUiState; shadow: GroundShadow | null } {
  const off = snapshot.offerer;
  if (!off.active || !off.offerId || off.phase === 'hidden') {
    return {
      drawItem: null,
      shadow: null,
      ui: {
        active: false,
        visible: false,
        offerId: null,
        phase: 'hidden',
        tappable: false,
        watchingAd: Boolean(off.watchingAd),
        rewardKind: undefined,
        boostSec: undefined,
        rewardCash: 0,
        remainingSec: 0,
        worldPt: { x: OFFERER_WAIT_PT.x, y: OFFERER_WAIT_PT.y },
        x: OFFERER_WAIT_PT.x,
        y: OFFERER_WAIT_PT.y,
      },
    };
  }

  const rewardKind: OfferRewardKind = off.rewardKind === 'income_boost_x2' ? 'income_boost_x2' : 'cash';
  const boostSec =
    rewardKind === 'income_boost_x2' &&
    typeof off.boostSec === 'number' &&
    Number.isFinite(off.boostSec) &&
    off.boostSec > 0
      ? off.boostSec
      : undefined;

  const totalDur = Math.max(0.1, off.expiresAtSec - off.appearedAtSec);
  const elapsed = Math.max(0, nowActiveSec - off.appearedAtSec);
  const remaining = Math.max(0, off.expiresAtSec - nowActiveSec);

  if (remaining <= 0 && !off.watchingAd && off.phase !== 'leaving') {
    return {
      drawItem: null,
      shadow: null,
      ui: {
        active: false,
        visible: false,
        offerId: null,
        phase: 'hidden',
        tappable: false,
        watchingAd: false,
        rewardKind: undefined,
        boostSec: undefined,
        rewardCash: 0,
        remainingSec: 0,
        worldPt: { x: OFFERER_WAIT_PT.x, y: OFFERER_WAIT_PT.y },
        x: OFFERER_WAIT_PT.x,
        y: OFFERER_WAIT_PT.y,
      },
    };
  }

  let phase: OffererPhase;
  if (off.phase === 'leaving') {
    phase = 'leaving';
  } else if (off.phase === 'arriving') {
    phase = 'arriving';
  } else if (off.phase === 'waiting') {
    phase = 'waiting';
  } else if (!off.watchingAd && totalDur > OFFERER_WALK_SEC * 2 && remaining <= OFFERER_WALK_SEC) {
    phase = 'leaving';
  } else if (elapsed < OFFERER_WALK_SEC) {
    phase = 'arriving';
  } else {
    phase = 'waiting';
  }

  const atlas = manifest.atlases.offerer;
  const offererDirMode: '8' | '4' = !atlas || hasEightDirAtlas(atlas) ? '8' : '4';

  let x = OFFERER_WAIT_PT.x;
  let y = OFFERER_WAIT_PT.y;
  let dir: FacingDir = offererDirMode === '8' ? 'S' : 'SE';
  let clip: 'walk' | 'wave' = 'wave';

  if (phase === 'arriving') {
    const t = clamp01(elapsed / OFFERER_WALK_SEC);
    const pose = samplePolyline(
      [OFFERER_DOOR_PT, OFFERER_WAIT_PT],
      t,
      offererDirMode === '8' ? 'N' : 'NE',
      offererDirMode,
    );
    x = pose.x;
    y = pose.y;
    dir = pose.dir;
    clip = 'walk';
  } else if (phase === 'leaving') {
    const t = clamp01(1 - remaining / OFFERER_WALK_SEC);
    const pose = samplePolyline(
      [OFFERER_WAIT_PT, OFFERER_DOOR_PT],
      t,
      offererDirMode === '8' ? 'S' : 'SE',
      offererDirMode,
    );
    x = pose.x;
    y = pose.y;
    dir = pose.dir;
    clip = 'walk';
  } else {
    x = OFFERER_WAIT_PT.x;
    y = OFFERER_WAIT_PT.y;
    dir = offererDirMode === '8' ? 'S' : 'SE';
    clip = 'wave';
  }

  let tappable: boolean;
  if (off.watchingAd || phase === 'leaving') {
    tappable = false;
  } else if (off.tappable !== undefined) {
    tappable = Boolean(off.tappable);
  } else {
    tappable = totalDur > OFFERER_WALK_SEC * 2 ? remaining > OFFERER_WALK_SEC : true;
  }

  const frame = atlas ? resolveAtlasFrame(atlas, clip, dir, elapsed) : null;

  const drawItem: OffererDrawItem = {
    kind: 'offerer',
    stableId: `offerer_${off.offerId}`,
    sortY: y,
    layerOrder: LayerOrder.OFFERER,
    offerId: off.offerId,
    x,
    y,
    dir,
    clip,
    phase,
    remainingSec: remaining,
    rewardKind,
    boostSec,
    rewardCash: off.rewardCash,
    tappable,
    elapsedSec: elapsed,
    frame,
  };

  return {
    drawItem,
    shadow: { id: `shadow_offerer`, x, y, scale: 1 },
    ui: {
      active: true,
      visible: true,
      offerId: off.offerId,
      phase,
      tappable,
      watchingAd: Boolean(off.watchingAd),
      rewardKind,
      boostSec,
      rewardCash: off.rewardCash,
      remainingSec: remaining,
      worldPt: { x, y },
      x,
      y,
    },
  };
}

/**
 * Evaluate the complete Tur 3 room scene at `displayActiveSec`.
 */
export function evaluateRoomScene(
  snapshot: RoomViewSnapshot,
  displayActiveSec: number,
  manifest: AtlasManifestV1,
  options?: EvaluateRoomSceneOptions,
): RoomSceneModel {
  const nowSec = Number.isFinite(displayActiveSec) ? Math.max(0, displayActiveSec) : snapshot.activeTimeSec;
  const reducedMotion = Boolean(options?.reducedMotion);
  const visualState = options?.visualState;
  const hall = diningLayout(snapshot.cityIndex, snapshot.recipes.length);
  const drawItems: RoomDrawItem[] = [];
  const shadows: GroundShadow[] = [];

  const { queuePosByOrderId, eligibleOrderIds, hud: priorityHud } = computePriorityMap(snapshot, nowSec);

  // Single-pass order indexing (seat, id, chef, cooking recipes, ready shelf)
  const orderBySeat = new Map<SeatIndex, RoomOrderView>();
  const orderById = new Map<string, RoomOrderView>();
  const cookingOrderByChef = new Map<ChefIndex, RoomOrderView>();
  const activeCookingRecipes = new Set<RecipeSlotIndex>();
  for (let i = 0; i < snapshot.orders.length; i++) {
    const ord = snapshot.orders[i];
    orderById.set(ord.orderId, ord);
    if (ord.tableIndex < snapshot.openTables) {
      orderBySeat.set(ord.seatId, ord);
    }
    if (ord.phase === 'cooking') {
      activeCookingRecipes.add(ord.recipeSlot);
      if (ord.chefIndex !== undefined) {
        cookingOrderByChef.set(ord.chefIndex, ord);
      }
    }
  }

  // ---- 0. Pure Visual State (Walk-in / Walk-out, Delivery Popups, Stand Milestones) ----
  const walkingInSeatIds = new Set<SeatIndex>();
  let deliveryPopups: DeliveryPopupItem[] = [];
  const standMilestones: StandMilestoneFeedback[] = [];

  if (visualState) {
    const needsSync =
      !visualState.initialized ||
      options?.resetVisualState === true ||
      visualState.lastCityIndex !== snapshot.cityIndex ||
      nowSec < visualState.lastSec - 0.05 ||
      nowSec - visualState.lastSec > 1.5;

    if (needsSync) {
      syncRoomVisualState(visualState, snapshot, nowSec);
    } else {
      if (reducedMotion) {
        visualState.activeWalks.clear();
      } else {
        // Prune completed walks & interrupt walk-ins if order progressed past 'queued' or disappeared
        const interruptedWalkInOrderIds = new Set<string>();
        for (const [key, walk] of visualState.activeWalks) {
          if (walk.walkPhase === 'in') {
            const cur = orderBySeat.get(walk.seatId);
            if (!cur || cur.orderId !== walk.orderId || (cur.phase !== 'queued' && cur.phase !== 'cooking')) {
              visualState.activeWalks.delete(key);
              if (!cur || cur.orderId !== walk.orderId) {
                interruptedWalkInOrderIds.add(walk.orderId);
              }
            } else if (nowSec - walk.startSec >= walk.durationSec) {
              visualState.activeWalks.delete(key);
            }
          } else if (nowSec - walk.startSec >= walk.durationSec) {
            visualState.activeWalks.delete(key);
          }
        }

        // Departing guests: orderId previously seated is no longer at that seat
        for (const [seatId, prev] of visualState.seatOrders) {
          const cur = orderBySeat.get(seatId);
          if (cur?.phase === 'eating') continue;
          if ((!cur || cur.orderId !== prev.orderId) && !interruptedWalkInOrderIds.has(prev.orderId)) {
            const outKey = `out:${seatId}:${prev.orderId}`;
            if (!visualState.activeWalks.has(outKey)) {
              visualState.activeWalks.set(outKey, {
                key: outKey,
                orderId: prev.orderId,
                seatId,
                tableIndex: Math.floor(seatId / 2) as TableIndex,
                seatIndex: (seatId % 2 === 1 ? 1 : 0) as 0 | 1,
                variant: prev.variant,
                walkPhase: 'out',
                startSec: nowSec,
                durationSec: CUSTOMER_WALK_OUT_SEC,
                customerSeed: prev.customerSeed,
              });
            }
          }
        }

        // Arriving guests: new queued orderId at seat
        for (const [seatId, cur] of orderBySeat) {
          const prev = visualState.seatOrders.get(seatId);
          if ((!prev || prev.orderId !== cur.orderId) && (cur.phase === 'queued' || cur.phase === 'cooking')) {
            const inKey = `in:${seatId}:${cur.orderId}`;
            visualState.activeWalks.set(inKey, {
              key: inKey,
              orderId: cur.orderId,
              seatId,
              tableIndex: cur.tableIndex,
              seatIndex: (seatId % 2 === 1 ? 1 : 0) as 0 | 1,
              variant: selectCustomerVariant(cur.customerSeed, cur.orderId, seatId),
              walkPhase: 'in',
              startSec: nowSec,
              durationSec: CUSTOMER_WALK_IN_SEC,
              customerSeed: cur.customerSeed ?? seatId,
            });
          }
        }
      }

      visualState.seatOrders.clear();
      for (const [seatId, ord] of orderBySeat) {
        visualState.seatOrders.set(seatId, {
          orderId: ord.orderId,
          variant: selectCustomerVariant(ord.customerSeed, ord.orderId, seatId),
          customerSeed: ord.customerSeed ?? seatId,
          phase: ord.phase,
        });
      }

      // Single-emit delivery popups from authoritative recentDeliveries
      if (snapshot.recentDeliveries && snapshot.recentDeliveries.length > 0) {
        const ordered = snapshot.recentDeliveries.slice().sort((a, b) => a.seq - b.seq);
        for (let i = 0; i < ordered.length; i++) {
          const ev = ordered[i];
          if (ev.seq <= visualState.lastSeenDeliverySeq || visualState.seenDeliveryIds.has(ev.deliveryId)) {
            continue;
          }
          const age = nowSec - ev.atSec;
          if (age < 0) continue;
          visualState.seenDeliveryIds.add(ev.deliveryId);
          visualState.lastSeenDeliverySeq = Math.max(visualState.lastSeenDeliverySeq, ev.seq);

          const isFirstDelivery = ev.seq === 1 || snapshot.totalDeliveries === 1;
          const fliesToCash = !reducedMotion && isFirstDelivery;
          const dur = reducedMotion
            ? DELIVERY_REDUCED_MOTION_SEC
            : fliesToCash
              ? DELIVERY_FIRST_FLIGHT_SEC
              : DELIVERY_POPUP_DURATION_SEC;
          if (age < dur) {
            visualState.activeDeliveryPopups.push({ event: ev, isFirstDelivery });
          }
        }
        if (visualState.seenDeliveryIds.size > 256) {
          const keep = Array.from(visualState.seenDeliveryIds).slice(-128);
          visualState.seenDeliveryIds.clear();
          for (let i = 0; i < keep.length; i++) visualState.seenDeliveryIds.add(keep[i]);
        }
      }

      if (visualState.activeDeliveryPopups.length > 0) {
        visualState.activeDeliveryPopups = visualState.activeDeliveryPopups.filter((rec) => {
          const fliesToCash = !reducedMotion && rec.isFirstDelivery;
          const dur = reducedMotion
            ? DELIVERY_REDUCED_MOTION_SEC
            : fliesToCash
              ? DELIVERY_FIRST_FLIGHT_SEC
              : DELIVERY_POPUP_DURATION_SEC;
          const age = nowSec - rec.event.atSec;
          return age >= 0 && age < dur;
        });
        if (visualState.activeDeliveryPopups.length > MAX_DELIVERY_POPUPS) {
          visualState.activeDeliveryPopups = visualState.activeDeliveryPopups.slice(
            visualState.activeDeliveryPopups.length - MAX_DELIVERY_POPUPS,
          );
        }
        deliveryPopups = finalizeDeliveryPopups(
          visualState.activeDeliveryPopups,
          nowSec,
          reducedMotion,
          hall.seats,
          options?.cashTargetWorldPt,
        );
      }

      // Stand level 10 & 25 milestone crossings
      for (let i = 0; i < snapshot.recipes.length; i++) {
        const rec = snapshot.recipes[i];
        const prevLevel = visualState.recipeLevels.get(rec.slotIndex);
        if (prevLevel !== undefined) {
          const threshold: (10 | 25) | null =
            prevLevel < 25 && rec.level >= 25
              ? 25
              : prevLevel < 10 && rec.level >= 10
                ? 10
                : null;
          if (threshold !== null) {
            visualState.milestoneCounter += 1;
            visualState.activeMilestones.push({
              id: `stand_milestone_${rec.slotIndex}_${threshold}_${visualState.milestoneCounter}`,
              slotIndex: rec.slotIndex,
              threshold,
              level: rec.level,
              startSec: nowSec,
            });
          }
        }
        visualState.recipeLevels.set(rec.slotIndex, rec.level);
      }

      if (visualState.activeMilestones.length > 0) {
        visualState.activeMilestones = visualState.activeMilestones.filter((m) => {
          const age = nowSec - m.startSec;
          return age >= 0 && age < STAND_MILESTONE_DURATION_SEC;
        });
        if (visualState.activeMilestones.length > MAX_STAND_MILESTONES) {
          visualState.activeMilestones = visualState.activeMilestones.slice(
            visualState.activeMilestones.length - MAX_STAND_MILESTONES,
          );
        }
        const placed: { slotIndex: RecipeSlotIndex; stackSlot: number }[] = [];
        for (let i = 0; i < visualState.activeMilestones.length; i++) {
          const m = visualState.activeMilestones[i];
          const usedNear = new Set<number>();
          for (let j = 0; j < placed.length; j++) {
            if (Math.abs(placed[j].slotIndex - m.slotIndex) <= 1) {
              usedNear.add(placed[j].stackSlot);
            }
          }
          let stackSlot = 0;
          while (usedNear.has(stackSlot)) stackSlot += 1;
          placed.push({ slotIndex: m.slotIndex, stackSlot });

          const slotLayout = RECIPE_SLOTS_V3[m.slotIndex] ?? RECIPE_SLOTS_V3[0];
          const progress = clamp01((nowSec - m.startSec) / STAND_MILESTONE_DURATION_SEC);
          const opacity = progress > 0.72 ? clamp01((1 - progress) / 0.28) : 1;
          const baseX = slotLayout.labelCenter.x;
          const baseY = slotLayout.y - 54;
          const eased = reducedMotion ? 0 : 1 - (1 - progress) * (1 - progress);
          standMilestones.push({
            id: m.id,
            slotIndex: m.slotIndex,
            threshold: m.threshold,
            level: m.level,
            progress,
            opacity,
            x: baseX,
            y: baseY - stackSlot * 14 - 12 * eased,
            stackSlot,
            reducedMotion,
          });
        }
      }

      // Active walking guests
      for (const walk of visualState.activeWalks.values()) {
        if (walk.walkPhase === 'in') {
          walkingInSeatIds.add(walk.seatId);
        }
        const path =
          walk.walkPhase === 'in'
            ? buildCustomerWalkInPath(walk.seatId, hall.seats)
            : buildCustomerWalkOutPath(walk.seatId, hall.seats);
        const progress = clamp01((nowSec - walk.startSec) / walk.durationSec);
        const sampled = samplePolyline(
          path,
          progress,
          walk.walkPhase === 'in' ? 'SE' : 'NE',
          '4',
        );
        const resolved = resolveCustomerAtlasEntry(manifest, walk.variant, true);
        const animSec = Math.max(0, nowSec - walk.startSec);
        drawItems.push({
          kind: 'walking_guest',
          stableId: `walking_guest_${walk.walkPhase}_${walk.seatId}_${walk.orderId}`,
          sortY: sampled.y,
          layerOrder: LayerOrder.ACTOR,
          orderId: walk.orderId,
          seatId: walk.seatId,
          tableIndex: walk.tableIndex,
          seatIndex: walk.seatIndex,
          variant: walk.variant,
          atlasKey: resolved?.atlasKey ?? walk.variant,
          clipName: resolved?.clipName ?? 'sit',
          usedWalkFallback: resolved?.usedWalkFallback ?? true,
          walkPhase: walk.walkPhase,
          progress,
          dir: sampled.dir,
          x: sampled.x,
          y: sampled.y,
          animSec,
          customerSeed: walk.customerSeed,
        });
        shadows.push({
          id: `shadow_walking_guest_${walk.walkPhase}_${walk.seatId}_${walk.orderId}`,
          x: sampled.x,
          y: sampled.y,
          scale: 1,
        });
      }

      visualState.lastSec = nowSec;
      visualState.lastCityIndex = snapshot.cityIndex;
    }
  } else {
    deliveryPopups = evaluateStatelessDeliveryPopups(
      snapshot,
      nowSec,
      reducedMotion,
      hall.seats,
      options?.cashTargetWorldPt,
    );
  }

  // ---- 1. 6 Back Kitchen Recipe Slots ----
  for (let i = 0; i < Math.min(snapshot.recipes.length, RECIPE_SLOTS_V3.length); i++) {
    const slotLayout = RECIPE_SLOTS_V3[i];
    const rawRec = snapshot.recipes[slotLayout.slotIndex];
    const rec =
      rawRec?.slotIndex === slotLayout.slotIndex
        ? rawRec
        : snapshot.recipes.find((r) => r.slotIndex === slotLayout.slotIndex);
    if (!rec?.unlocked) continue;
    const level = rec.level;
    const tier: 0 | 1 | 2 = level >= 25 ? 2 : level >= 10 ? 1 : 0;
    drawItems.push({
      kind: 'recipeSlot',
      stableId: `recipe_slot_${slotLayout.slotIndex}`,
      sortY: slotLayout.y,
      layerOrder: LayerOrder.BACK_EQUIPMENT,
      slotIndex: slotLayout.slotIndex,
      x: slotLayout.x,
      y: slotLayout.y,
      unlocked: rec?.unlocked ?? false,
      maxed: rec?.maxed ?? false,
      level,
      machines: rec ? installedMachines(rec) : 0,
      tier,
      activeCooking: activeCookingRecipes.has(slotLayout.slotIndex),
    });
  }

  // ---- 2. Shared Chef Pool: walk to the station front, cook facing it (102 P0.1) ----
  const chefAtlas = manifest.atlases.chef;
  const chefJobs = new Map<ChefIndex, ChefJob>();
  const jobByOrderId = new Map<string, ChefJob>();
  const portionsByStation = new Map<RecipeSlotIndex, number>();
  {
    const busyChefs = snapshot.chefs.filter((c) => c.busy && c.recipeSlot !== null);
    const assigned = assignChefSpots(
      busyChefs.map((c) => ({
        chefIndex: c.chefIndex,
        slotIndex: c.recipeSlot as number,
        prior: c.motion
          ? { spotIndex: c.motion.spotIndex, ringIndex: c.motion.ringIndex }
          : null,
      })),
    );
    for (const chef of busyChefs) {
      const place = assigned.get(chef.chefIndex);
      if (!place) continue;
      const recipeSlot = chef.recipeSlot as RecipeSlotIndex;
      const startSec = chef.cookStartAtSec ?? nowSec;
      const endSec = chef.cookEndAtSec ?? startSec + 3;
      const from: PtV3 = chef.motion
        ? { x: chef.motion.fromX, y: chef.motion.fromY }
        : chefWaitPoint(chef.chefIndex);
      const plan = planChefWalk(from, place.spot, Math.max(0.05, endSec - startSec), reducedMotion);
      const shelf = chef.orderId ? orderById.get(chef.orderId)?.shelfSlot : undefined;
      const carry = planChefWalk(place.spot, shelf == null ? place.spot : chefDropPoint(shelf),
        endSec - startSec, reducedMotion);
      const job: ChefJob = {
        carry,
        chef,
        recipeSlot,
        startSec,
        endSec,
        spot: place.spot,
        ringIndex: place.ringIndex,
        plan,
        arriveSec: startSec + plan.walkSec,
      };
      chefJobs.set(chef.chefIndex, job);
      if (chef.orderId) jobByOrderId.set(chef.orderId, job);
      portionsByStation.set(recipeSlot, (portionsByStation.get(recipeSlot) ?? 0) + 1);
    }
  }

  const stationRings: StationRingItem[] = [];
  for (const chef of snapshot.chefs) {
    const job = chefJobs.get(chef.chefIndex);
    let x: number;
    let y: number;
    let dir: FacingDir;
    let clip: 'idle' | 'walk' | 'cook';
    let elapsedSec: number;
    let cookProgress = 0;
    let walking = false;

    if (job) {
      const sinceStart = nowSec - job.startSec;
      const leaveSec = job.endSec - job.carry.walkSec;
      const carrying = job.carry.walkSec > 0 && nowSec >= leaveSec;
      cookProgress = ringFill(nowSec, job.arriveSec, leaveSec);
      if (job.plan.walkSec > 0 && sinceStart < job.plan.walkSec) {
        const sampled = samplePolyline(
          job.plan.path,
          Math.max(0, sinceStart) / job.plan.walkSec,
          job.spot.dir,
          '4',
        );
        x = sampled.x;
        y = sampled.y;
        dir = sampled.dir;
        clip = 'walk';
        walking = true;
        elapsedSec = Math.max(0, sinceStart);
      } else if (carrying) {
        elapsedSec = nowSec - leaveSec;
        const pose = samplePolyline(job.carry.path, Math.min(1, elapsedSec / job.carry.walkSec), 'SE', '4');
        x = pose.x;
        y = pose.y;
        dir = pose.dir;
        walking = true;
        clip = 'walk';
      } else {
        x = job.spot.x;
        y = job.spot.y;
        dir = job.spot.dir;
        clip = 'cook';
        elapsedSec = Math.max(0, nowSec - job.arriveSec);
      }

      const portions = portionsByStation.get(job.recipeSlot) ?? 1;
      if (nowSec < leaveSec) {
        const ringPos = stationRingLayout(job.recipeSlot, job.ringIndex);
        stationRings.push({
          id: `station_ring_${chef.chefIndex}`,
          orderId: chef.orderId,
          chefIndex: chef.chefIndex,
          slotIndex: job.recipeSlot,
          ringIndex: job.ringIndex,
          portionCount: portions,
          x: ringPos.x,
          y: ringPos.y,
          r: ringPos.r,
          progress: cookProgress,
          walking,
        });
      }
      if (nowSec < job.endSec && (carrying || !walking)) {
        const dishPos = carrying
          ? { x: x + (dir === 'SW' || dir === 'NW' ? -13 : 13), y: y - 17 }
          : stationDishPos(job.recipeSlot, job.ringIndex);
        const chefOrd =
          (chef.orderId ? orderById.get(chef.orderId) : undefined) ??
          cookingOrderByChef.get(chef.chefIndex);
        drawItems.push({
          kind: 'cookingDish',
          stableId: `cooking_dish_${chef.chefIndex}`,
          sortY: y + 1,
          layerOrder: LayerOrder.COOKING_DISH,
          chefIndex: chef.chefIndex,
          orderId: chef.orderId,
          recipeSlot: job.recipeSlot,
          x: dishPos.x,
          y: dishPos.y,
          portionIndex: job.ringIndex,
          size: portions > 1 ? 15 : 18,
          progress: cookProgress,
          isPerfect: Boolean(chefOrd?.isPerfect),
        });
      }
    } else {
      const rest = chef.rest ?? null;
      const wait = chefWaitPoint(chef.chefIndex);
      x = rest ? rest.x : wait.x;
      y = rest ? rest.y : wait.y;
      dir = rest ? rest.dir : chef.chefIndex < 2 ? 'SE' : 'SW';
      clip = 'idle';
      elapsedSec = nowSec + chef.chefIndex * 0.4;
    }

    const frame = chefAtlas ? resolveAtlasFrame(chefAtlas, clip, dir, elapsedSec) : null;
    drawItems.push({
      kind: 'chef',
      stableId: `chef_${chef.chefIndex}`,
      sortY: y,
      layerOrder: LayerOrder.CHEF,
      chefIndex: chef.chefIndex,
      hireOrder: chef.hireOrder,
      x,
      y,
      dir,
      clip,
      elapsedSec,
      cookProgress,
      walking,
      orderId: job ? chef.orderId : null,
      frame,
    });
    shadows.push({ id: `shadow_chef_${chef.chefIndex}`, x, y, scale: 1 });
  }

  // ---- 3. Kitchen Counter Front Face & Delivery Shelf ----
  drawItems.push({
    kind: 'counterFront',
    stableId: 'counter_front',
    sortY: COUNTER_FRONT_Y,
    layerOrder: LayerOrder.COUNTER_FRONT,
    x: COUNTER_CENTER_X,
    y: COUNTER_FRONT_Y,
  });

  drawItems.push({
    kind: 'shelfBase',
    stableId: 'shelf_base',
    sortY: SHELF_BASE_Y,
    layerOrder: LayerOrder.SHELF_BASE,
    x: COUNTER_CENTER_X,
    y: SHELF_BASE_Y,
  });

  // Every dish has exactly one visual owner per instant: station -> flight -> shelf slot -> tray -> table.
  // The slot is fixed per orderId (adapter memory / snapshot) and read by the shelf, the flight and the waiter.
  const waiterByOrderId = new Map<string, RoomWaiterView>();
  for (const w of snapshot.waiters) {
    if (w.state === 'delivering' && w.orderId) waiterByOrderId.set(w.orderId, w);
  }
  interface PlateInfo {
    readonly ord: RoomOrderView;
    readonly readyAt: number | null;
    readonly pickupAt: number | null;
  }
  const plates: PlateInfo[] = [];
  const slotRequests: ShelfSlotRequest[] = [];
  for (let i = 0; i < snapshot.orders.length; i++) {
    const ord = snapshot.orders[i];
    if (ord.tableIndex >= snapshot.openTables) continue;
    if (ord.phase !== 'cooking' && ord.phase !== 'ready' && ord.phase !== 'delivering') continue;
    let readyAt: number | null = null;
    let pickupAt: number | null = null;
    if (ord.phase === 'cooking') {
      readyAt = ord.cookEndAtSec ?? jobByOrderId.get(ord.orderId)?.endSec ?? null;
    } else if (ord.phase === 'ready') {
      readyAt = ord.readyAtSec ?? null;
    } else {
      const w = waiterByOrderId.get(ord.orderId);
      const start = w?.startAtSec ?? ord.deliverStartAtSec ?? null;
      const end = w?.endAtSec ?? ord.deliverEndAtSec ?? null;
      readyAt = ord.readyAtSec ?? start;
      pickupAt =
        start === null
          ? -Infinity
          : start + waiterPickupLeadSec((end ?? start + 1.5) - start);
    }
    // With a reserved shelf the chef has already carried the dish there.
    if (ord.shelfSlot != null && readyAt !== null && nowSec >= readyAt) readyAt = null;
    const timeline = plateTimelineAt(nowSec, readyAt, pickupAt, reducedMotion);
    plates.push({ ord, readyAt, pickupAt });
    slotRequests.push({
      orderId: ord.orderId,
      recipeSlot: ord.recipeSlot,
      given: ord.shelfSlot ?? waiterByOrderId.get(ord.orderId)?.shelfSlot ?? null,
      holds: timeline.stage !== 'tray',
      sortKey: readyAt ?? ord.createdAtSec,
    });
  }
  const slotByOrder = assignShelfSlots(slotRequests);

  for (const info of plates) {
    const { ord } = info;
    const timeline = plateTimelineAt(nowSec, info.readyAt, info.pickupAt, reducedMotion);
    const slot = slotByOrder.get(ord.orderId);
    if (slot === undefined) continue;
    const pt = SHELF_SLOTS_V3[slot];
    if (snapshot.recipes.length === 2 && ord.phase === 'ready' && ord.readyAtSec != null && !reducedMotion) {
      const seat = hall.seats[ord.seatId];
      const progress = clamp01((nowSec - ord.readyAtSec) / SELF_PICKUP_SEC);
      const carrying = progress >= 0.5;
      const path = [seat.guestPt, { x: CENTER_AISLE_X, y: seat.guestPt.y },
        { x: CENTER_AISLE_X, y: WAITER_PICKUP_Y }, { x: pt.x, y: WAITER_PICKUP_Y }];
      const pose = samplePolyline(carrying ? path.reverse() : path, carrying ? 2 * progress - 1 : 2 * progress, 'SE', '4');
      const variant = selectCustomerVariant(ord.customerSeed, ord.orderId, ord.seatId);
      const resolved = resolveCustomerAtlasEntry(manifest, variant, true);
      walkingInSeatIds.add(ord.seatId);
      drawItems.push({
        kind: 'walking_guest', stableId: 'pickup_' + ord.orderId, sortY: pose.y, layerOrder: LayerOrder.ACTOR,
        orderId: ord.orderId, seatId: ord.seatId, tableIndex: ord.tableIndex, seatIndex: ord.seatId % 2 ? 1 : 0,
        variant, atlasKey: resolved?.atlasKey ?? variant, clipName: resolved?.clipName ?? 'sit',
        usedWalkFallback: resolved?.usedWalkFallback ?? true, walkPhase: 'pickup', progress,
        dir: pose.dir, x: pose.x, y: pose.y, animSec: progress * SELF_PICKUP_SEC,
        customerSeed: ord.customerSeed ?? ord.seatId,
      });
      shadows.push({ id: 'pickup_shadow_' + ord.orderId, x: pose.x, y: pose.y, scale: 1 });
      if (carrying) {
        drawItems.push({
          kind: 'shelfPlate', stableId: 'pickup_plate_' + ord.orderId, sortY: pose.y + 1,
          layerOrder: LayerOrder.SHELF_PLATE, orderId: ord.orderId, shelfSlot: slot,
          recipeSlot: ord.recipeSlot, x: pose.x + (pose.dir.endsWith('W') ? -12 : 12),
          y: pose.y - 15, isPerfect: Boolean(ord.isPerfect),
        });
        continue;
      }
    }
    if (timeline.stage === 'drop') {
      const from = stationDishPos(ord.recipeSlot, ord.portionIndex ?? jobByOrderId.get(ord.orderId)?.ringIndex ?? 0);
      const pos = plateFlightPos(from, pt, timeline.dropProgress);
      drawItems.push({
        kind: 'plateFlight',
        stableId: `plate_flight_${ord.orderId}`,
        sortY: SHELF_BASE_Y + 2,
        layerOrder: LayerOrder.PLATE_FLIGHT,
        orderId: ord.orderId,
        shelfSlot: slot,
        recipeSlot: ord.recipeSlot,
        x: pos.x,
        y: pos.y,
        progress: timeline.dropProgress,
        isPerfect: Boolean(ord.isPerfect),
      });
    } else if (timeline.stage === 'shelf') {
      drawItems.push({
        kind: 'shelfPlate',
        stableId: `shelf_plate_${slot}_${ord.orderId}`,
        sortY: SHELF_BASE_Y,
        layerOrder: LayerOrder.SHELF_PLATE,
        orderId: ord.orderId,
        shelfSlot: slot,
        recipeSlot: ord.recipeSlot,
        x: pt.x,
        y: pt.y,
        isPerfect: Boolean(ord.isPerfect),
      });
    }
  }

  // ---- 4. Waiters (empty approach -> pickup -> carry) & Pet Follower ----
  const waiterAtlas = manifest.atlases.waiter;
  const waiterDirMode: '8' | '4' = !waiterAtlas || hasEightDirAtlas(waiterAtlas) ? '8' : '4';
  let primaryWaiterPath: PtV3[] | null = null;
  let primaryWaiterTripStart = 0;
  let primaryWaiterTripDur = 1;
  let primaryWaiterTrip: WaiterTripPlan | null = null;
  let primaryWaiterPos: PtV3 | null = null;
  let primaryWaiterDir: FacingDir = 'SE';
  let primaryWaiterMoving = false;

  for (const w of snapshot.waiters) {
    const home = WAITER_HOMES_V3[Math.max(0, Math.min(WAITER_HOMES_V3.length - 1, w.waiterIndex))];
    let x = home.x;
    let y = home.y;
    let dir: FacingDir = w.waiterIndex % 2 === 0 ? 'SE' : 'SW';
    let clip: 'idle' | 'walk' | 'carry' = 'idle';
    let elapsedSec = nowSec + w.waiterIndex * 0.35;
    let carryingRecipeSlot: RecipeSlotIndex | null = null;
    let carryingOrderId: string | null = null;
    let carryingIsPerfect = false;

    if (w.state === 'delivering' && w.seatId !== null) {
      const slot = (w.orderId ? slotByOrder.get(w.orderId) : undefined) ?? w.shelfSlot ?? w.waiterIndex;
      const startSec = w.startAtSec ?? nowSec;
      const endSec = w.endAtSec ?? startSec + 1.5;
      const trip = planWaiterTrip(w.waiterIndex, slot, w.seatId, startSec, endSec, hall.seats);
      const pose = sampleWaiterTrip(trip, nowSec, waiterDirMode);
      x = pose.x;
      y = pose.y;
      dir = pose.dir;
      if (pose.carrying) {
        clip = 'carry';
        elapsedSec = Math.max(0, nowSec - trip.pickupSec);
        carryingRecipeSlot = w.recipeSlot;
        carryingOrderId = w.orderId;
        carryingIsPerfect = Boolean(
          w.isPerfect ?? (w.orderId ? orderById.get(w.orderId)?.isPerfect : undefined) ?? false,
        );
      } else {
        clip = 'walk';
        elapsedSec = Math.max(0, nowSec - trip.startSec);
      }

      if (w.waiterIndex === 0) {
        primaryWaiterTrip = trip;
        primaryWaiterMoving = true;
      }
    } else if (w.state === 'returning' && w.seatId !== null) {
      const path = buildWaiterReturnPath(w.seatId, w.waiterIndex, hall.seats);
      const startSec = w.startAtSec ?? nowSec;
      const endSec = w.endAtSec ?? startSec + 1.5;
      const dur = Math.max(0.05, endSec - startSec);
      const t = clamp01((nowSec - startSec) / dur);
      const sampled = samplePolyline(path, t, waiterDirMode === '8' ? 'N' : 'NE', waiterDirMode);
      x = sampled.x;
      y = sampled.y;
      dir = sampled.dir;
      clip = 'walk';
      elapsedSec = Math.max(0, nowSec - startSec);

      if (w.waiterIndex === 0) {
        primaryWaiterPath = path;
        primaryWaiterTripStart = startSec;
        primaryWaiterTripDur = dur;
        primaryWaiterMoving = true;
      }
    }

    if (w.waiterIndex === 0) {
      primaryWaiterPos = { x, y };
      primaryWaiterDir = dir;
    }

    const frame = waiterAtlas ? resolveAtlasFrame(waiterAtlas, clip, dir, elapsedSec) : null;
    let trayPt: PtV3 | null = null;
    if (carryingRecipeSlot !== null) {
      if (waiterAtlas && frame) {
        const anchorPx = resolveAtlasAnchorPx(waiterAtlas, 'tray', frame);
        if (anchorPx) {
          trayPt = anchorPxToWorld(x, y, waiterAtlas, anchorPx);
        }
      }
      if (!trayPt) {
        const fb = fallbackTrayOffsetWorld(dir);
        trayPt = { x: x + fb.dx, y: y + fb.dy };
      }
    }

    drawItems.push({
      kind: 'waiter',
      stableId: `waiter_${w.waiterIndex}`,
      sortY: y,
      layerOrder: LayerOrder.ACTOR,
      waiterIndex: w.waiterIndex,
      hireOrder: w.hireOrder,
      x,
      y,
      dir,
      clip,
      elapsedSec,
      carryingRecipeSlot,
      carryingOrderId,
      carryingIsPerfect,
      trayPt: trayPt && frame ? { x: x + (trayPt.x - x) * WAITER_SCALE, y: y + (trayPt.y - y) * WAITER_SCALE } : trayPt,
      frame,
    });
    shadows.push({ id: `shadow_waiter_${w.waiterIndex}`, x, y, scale: 1 });
  }

  // Equipped pet trails waiter #0 deterministically, sorted by its own foot Y
  if (snapshot.equipped.pet && primaryWaiterPos) {
    const petId = snapshot.equipped.pet;
    const petAtlas = manifest.atlases[`pet.${petId}`];
    const petDirMode: '8' | '4' = !petAtlas || hasEightDirAtlas(petAtlas) ? '8' : '4';
    let petX = primaryWaiterPos.x - 18;
    let petY = primaryWaiterPos.y - 6;
    let petDir: FacingDir = primaryWaiterDir;
    let petClip: 'idle' | 'follow' = 'idle';

    if (primaryWaiterMoving && primaryWaiterTrip) {
      const sampled = sampleWaiterTrip(primaryWaiterTrip, nowSec - PET_LAG_SEC, petDirMode);
      petX = sampled.x;
      petY = sampled.y;
      petDir = sampled.dir;
      petClip = 'follow';
    } else if (primaryWaiterMoving && primaryWaiterPath) {
      const laggedT = clamp01((nowSec - PET_LAG_SEC - primaryWaiterTripStart) / primaryWaiterTripDur);
      const sampled = samplePolyline(primaryWaiterPath, laggedT, primaryWaiterDir, petDirMode);
      petX = sampled.x;
      petY = sampled.y;
      petDir = sampled.dir;
      petClip = 'follow';
    }

    const petFrame = petAtlas ? resolveAtlasFrame(petAtlas, petClip, petDir, nowSec) : null;

    drawItems.push({
      kind: 'pet',
      stableId: `pet_${petId}`,
      sortY: petY,
      layerOrder: LayerOrder.ACTOR,
      petId,
      x: petX,
      y: petY,
      dir: petDir,
      clip: petClip,
      elapsedSec: nowSec,
      frame: petFrame,
    });
    shadows.push({ id: `shadow_pet`, x: petX, y: petY, scale: 0.72 });
  }

  // ---- 5. 4 Tables & 8 Seats (strict backChair -> backGuest -> table -> plate -> frontGuest -> frontChair) ----
  const seatStates: SeatInteractionState[] = [];

  for (let ti = 0; ti < hall.tables.length; ti++) {
    const tbl = hall.tables[ti];
    if (tbl.tableIndex >= snapshot.openTables) continue;
    drawItems.push({
      kind: 'table',
      stableId: `table_${tbl.tableIndex}`,
      sortY: tbl.y,
      layerOrder: LayerOrder.TABLE,
      tableIndex: tbl.tableIndex,
      x: tbl.x,
      y: tbl.y,
    });

    const tableSeats = hall.byTable[tbl.tableIndex];
    for (let si = 0; si < tableSeats.length; si++) {
      const seat = tableSeats[si];
      drawItems.push({
        kind: 'chair',
        stableId: seat.isFront ? `chair_front_${tbl.tableIndex}` : `chair_back_${tbl.tableIndex}`,
        sortY: seat.chairSortY,
        layerOrder: seat.isFront ? LayerOrder.FRONT_CHAIR : LayerOrder.BACK_CHAIR,
        tableIndex: tbl.tableIndex,
        seatId: seat.seatId,
        isFront: seat.isFront,
        x: seat.chairPt.x,
        y: seat.chairPt.y,
      });

      const ord = orderBySeat.get(seat.seatId);
      const qPos = ord ? (queuePosByOrderId.get(ord.orderId) ?? null) : null;
      const isHeadOfQueue = qPos === 0;
      const isPrioritized = ord !== undefined && priorityHud.activePriorityOrderId === ord.orderId;
      const canPrioritize = ord !== undefined && eligibleOrderIds.has(ord.orderId);

      let cookProgress = 0;
      let eatProgress = 0;
      if (ord?.phase === 'cooking') {
        // Same ratio as the station ring: empty while the chef walks, then linear to the real finish.
        const job = jobByOrderId.get(ord.orderId);
        if (job) {
          cookProgress = ringFill(nowSec, job.arriveSec, job.endSec);
        } else if (ord.cookStartAtSec !== undefined && ord.cookEndAtSec !== undefined) {
          cookProgress = clamp01((nowSec - ord.cookStartAtSec) / Math.max(0.05, ord.cookEndAtSec - ord.cookStartAtSec));
        }
      }
      if (ord?.phase === 'eating' && ord.eatStartAtSec !== undefined && ord.eatEndAtSec !== undefined) {
        eatProgress = clamp01((nowSec - ord.eatStartAtSec) / Math.max(0.05, ord.eatEndAtSec - ord.eatStartAtSec));
      }

      seatStates.push({
        seatId: seat.seatId,
        tableIndex: tbl.tableIndex,
        orderId: ord?.orderId ?? null,
        phase: ord?.phase ?? null,
        recipeSlot: ord?.recipeSlot ?? null,
        queuePosition: qPos,
        isHeadOfQueue,
        isPrioritized,
        canPrioritize,
        cookProgress,
      });

      // Render seated guest on unlocked tables (seated guests use chair shadow — NO extra oval shadow!)
      if (ord) {
        if (!walkingInSeatIds.has(seat.seatId)) {
          const variant = selectCustomerVariant(ord.customerSeed, ord.orderId, ord.seatId);
          const resolvedSeated = resolveCustomerAtlasEntry(manifest, variant, false);
          const frame = resolvedSeated
            ? resolveAtlasFrame(resolvedSeated.entry, resolvedSeated.clipName, seat.facing, nowSec + seat.seatId * 0.7)
            : null;
          drawItems.push({
            kind: 'seatedGuest',
            stableId: seat.isFront
              ? `guest_front_${tbl.tableIndex}`
              : `guest_back_${tbl.tableIndex}`,
            sortY: seat.guestSortY,
            layerOrder: seat.isFront ? LayerOrder.FRONT_GUEST : LayerOrder.BACK_GUEST,
            tableIndex: tbl.tableIndex,
            seatId: seat.seatId,
            isFront: seat.isFront,
            x: seat.guestPt.x,
            y: seat.guestPt.y,
            dir: seat.facing,
            variant,
            outfitVariant: Math.abs((ord.customerSeed ?? seat.seatId) % 6),
            orderId: ord.orderId,
            orderPhase: ord.phase,
            recipeSlot: ord.recipeSlot,
            isPrioritized,
            canPrioritize,
            cookProgress,
            eatProgress,
            frame,
          });
        }

        // Served plate on tabletop while guest is eating (between table and front guest)
        if (ord.phase === 'eating') {
          drawItems.push({
            kind: 'tablePlate',
            stableId: seat.isFront
              ? `plate_front_${tbl.tableIndex}`
              : `plate_back_${tbl.tableIndex}`,
            sortY: seat.plateSortY,
            layerOrder: LayerOrder.TABLE_PLATE,
            tableIndex: tbl.tableIndex,
            seatId: seat.seatId,
            orderId: ord.orderId,
            eatStartAtSec: ord.eatStartAtSec ?? null,
            recipeSlot: ord.recipeSlot,
            x: seat.platePt.x,
            y: seat.platePt.y,
            isPerfect: Boolean(ord.isPerfect),
          });
        }
      }
    }
  }

  // ---- 6. Offerer at Courtyard Door ----
  const offererRes = evaluateOfferer(snapshot, nowSec, manifest);
  if (offererRes.drawItem) {
    drawItems.push(offererRes.drawItem);
  }
  if (offererRes.shadow) {
    shadows.push(offererRes.shadow);
  }

  // ---- 7. Per-table Aggregated Tips ----
  const tipGroups = aggregateTableTips(snapshot, snapshot.activeTimeSec);

  return {
    activeTimeSec: nowSec,
    cityIndex: snapshot.cityIndex,
    restaurantSize: snapshot.recipes.length,
    equipped: snapshot.equipped,
    shadows,
    drawList: sortDrawItems(drawItems),
    stationRings,
    seatStates,
    tipGroups,
    priorityHud,
    offererUi: offererRes.ui,
    deliveryPopups,
    standMilestones,
    reducedMotion,
  };
}
