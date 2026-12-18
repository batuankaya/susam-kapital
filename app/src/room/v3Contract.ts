/**
 * TEMP_CONTRACT: Local v3 room view snapshot, commands, and deterministic mock
 * scenarios matching 73_astra_tur3_tasarim.md, 75_astra_tur3_nihai.md, and
 * 79_astra_3d_karar.md.
 *
 * When Neon-1 publishes v3 types in `app/src/engine/API.md` and `app/src/store/types.ts`,
 * this file becomes a thin re-export / adapter and temporary types are removed.
 */

import type { ClothingSetId, FacingDir, PetId } from './atlasContract';
import type { StandAnchorGeometry } from './roomLayout';
import { getCountryTheme } from './themes';

export type RecipeSlotIndex = 0 | 1 | 2 | 3 | 4 | 5;
export type TableIndex = 0 | 1 | 2 | 3;
export type SeatIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type ChefIndex = 0 | 1 | 2 | 3;
export type WaiterIndex = 0 | 1 | 2 | 3;

export const RECIPE_SLOT_INDICES: readonly RecipeSlotIndex[] = [0, 1, 2, 3, 4, 5];
export const TABLE_INDICES: readonly TableIndex[] = [0, 1, 2, 3];
export const SEAT_INDICES: readonly SeatIndex[] = [0, 1, 2, 3, 4, 5, 6, 7];

export const PRIORITY_COOLDOWN_SEC = 15;
export const TIP_LIFETIME_SEC = 12;
export const OFFERER_STAY_SEC = 25;
export const MAX_RECIPE_LEVEL = 25;

export interface RoomRecipeSlotView {
  machines?: number;
  slotIndex: RecipeSlotIndex;
  /** Canonical v3 recipe ID (city + slot, e.g. 'tr_0'). */
  recipeId: string;
  name: string;
  level: number;
  unlocked: boolean;
  canUpgrade?: boolean;
  unlockTile?: 'saving' | 'ready';
  maxed: boolean;
  /** Cost to unlock when locked and eligible, else 0. */
  unlockCost: number;
  /** True for the next sequential locked recipe slot. */
  isNextLocked: boolean;
}

export type RoomOrderPhase = 'queued' | 'cooking' | 'ready' | 'delivering' | 'eating';

export interface RoomOrderView {
  orderId: string;
  seatId: SeatIndex;
  tableIndex: TableIndex;
  recipeSlot: RecipeSlotIndex;
  recipeId: string;
  phase: RoomOrderPhase;
  /** Active play seconds when the order entered the queue. */
  createdAtSec: number;
  /** Cooking interval (active seconds) while assigned to a chef. */
  cookStartAtSec?: number;
  cookEndAtSec?: number;
  chefIndex?: ChefIndex;
  /** Active seconds when the dish landed on the delivery shelf. */
  readyAtSec?: number;
  /**
   * Stable shelf slot (0..7) for this order. The adapter keeps it fixed from the first cooking frame
   * until delivery; the room falls back deterministically if omitted (mock scenarios).
   */
  shelfSlot?: number;
  /** Which small portion position (0..3) the dish occupied on its station surface (visual only). */
  portionIndex?: number;
  /** Delivery interval (active seconds) while carried by a waiter. */
  deliverStartAtSec?: number;
  deliverEndAtSec?: number;
  waiterIndex?: WaiterIndex;
  /** Eating + customer turnover interval (active seconds, 6s base). */
  eatStartAtSec?: number;
  eatEndAtSec?: number;
  /** Fixed per-order perfect roll from engine. */
  isPerfect?: boolean;
  /** Monotonic customer cycle per seat for deterministic outfit variation. */
  customerSeed?: number;
}

/** Visual-only placement of one cooking job (kept stable by the adapter for the job's lifetime). */
export interface RoomChefMotionView {
  /** Foot position where this job's walk begins (previous station front, or the wait point). */
  fromX: number;
  fromY: number;
  /** Candidate index inside the station's spot list (stable, see `serviceFlow.stationSpotCandidates`). */
  spotIndex: number;
  /** Portion lane at the station (0..3): ring and dish position. */
  ringIndex: number;
}

export interface RoomChefView {
  chefIndex: ChefIndex;
  hireOrder: number;
  busy: boolean;
  orderId: string | null;
  recipeSlot: RecipeSlotIndex | null;
  cookStartAtSec: number | null;
  cookEndAtSec: number | null;
  /** Optional adapter memory for the running job. Omitted => the room derives it statelessly. */
  motion?: RoomChefMotionView;
  /** Where an idle chef stands (last station front). Omitted => wait point. */
  rest?: { x: number; y: number; dir: FacingDir };
}

export type WaiterTripState = 'idle' | 'delivering' | 'returning';

export interface RoomWaiterView {
  waiterIndex: WaiterIndex;
  hireOrder: number;
  state: WaiterTripState;
  orderId: string | null;
  recipeSlot: RecipeSlotIndex | null;
  /** Seat/table being delivered to (for 'delivering') or returned from (for 'returning'). */
  seatId: SeatIndex | null;
  tableIndex: TableIndex | null;
  /** Shelf slot picked up from (for 'delivering'). */
  shelfSlot: number | null;
  startAtSec: number | null;
  endAtSec: number | null;
  isPerfect?: boolean;
}

export interface RoomDeliveryEvent {
  readonly seq: number;
  readonly deliveryId: string;
  readonly orderId: string;
  readonly seatId: SeatIndex;
  readonly tableIndex: TableIndex;
  readonly seatIndex: 0 | 1;
  readonly recipeSlot: RecipeSlotIndex;
  readonly recipeId: string;
  readonly amount: number;
  readonly creditedCash: number;
  readonly isPerfect: boolean;
  readonly tempBoostActive: boolean;
  readonly atSec: number;
  readonly cityIndex: number;
}

export interface RoomTipView {
  tipId: string;
  tableIndex: TableIndex;
  amount: number;
  createdAtSec: number;
  expiresAtSec: number;
}

export type OffererPhase = 'hidden' | 'arriving' | 'waiting' | 'leaving';
export type OfferRewardKind = 'cash' | 'income_boost_x2';

export interface RoomOffererView {
  active: boolean;
  offerId: string | null;
  rewardKind?: OfferRewardKind;
  boostSec?: number;
  rewardCash: number;
  appearedAtSec: number;
  expiresAtSec: number;
  /** Optional explicit phase from engine; derived from appearedAtSec/expiresAtSec when omitted. */
  phase?: OffererPhase;
  /** True while the player is actively watching the rewarded ad so the offerer waits to leave. */
  watchingAd?: boolean;
  /** Authoritative tappable flag from engine (first 23 active seconds and not watching). */
  tappable?: boolean;
}

export interface RoomPriorityView {
  /** Currently prioritized queued orderId, or null if none. */
  activeOrderId: string | null;
  /** Active play seconds when the 15s priority cooldown expires. */
  cooldownEndsAtSec: number;
  /**
   * Engine-authoritative eligible (non-head) queued orderIds. When present the room trusts it
   * instead of recomputing, so the selection can never disagree with `prioritizeOrder`.
   */
  eligibleOrderIds?: readonly string[];
}

export interface RoomEquippedView {
  hat: ClothingSetId | null;
  apron: ClothingSetId | null;
  shoes: ClothingSetId | null;
  pet: PetId | null;
}

export interface RoomViewSnapshot {
  /** Authoritative monotonic active play time in seconds from the engine. */
  activeTimeSec: number;
  cityIndex: number;
  tour: 1 | 2;
  /** False on fresh launch until the player taps "Servisi başlat" (73 §6). */
  serviceStarted: boolean;
  /** Number of unlocked tables (1..4). */
  openTables: 1 | 2 | 3 | 4;
  /** Next locked table index + cost (for floor plaque), or null when all 4 open. */
  nextLockedTable: { tableIndex: TableIndex; cost: number } | null;
  recipes: readonly RoomRecipeSlotView[];
  chefs: readonly RoomChefView[];
  waiters: readonly RoomWaiterView[];
  orders: readonly RoomOrderView[];
  tips: readonly RoomTipView[];
  offerer: RoomOffererView;
  priority: RoomPriorityView;
  equipped: RoomEquippedView;
  recentDeliveries?: readonly RoomDeliveryEvent[];
  nextDeliverySeq?: number;
  totalDeliveries?: number;
}

export interface RoomStandSelectEvent {
  readonly slotIndex: RecipeSlotIndex;
  readonly anchor: StandAnchorGeometry;
  readonly recipeId?: string;
}

/** Room -> host/store command callbacks. Room NEVER mutates cash or engine state directly. */
export interface RoomCallbacks {
  onStartService?: () => void;
  onInstallMachine?: (slot: RecipeSlotIndex, index: number) => void;
  onRecipeSlotTap?: (slotIndex: RecipeSlotIndex, anchor?: StandAnchorGeometry) => void;
  onRecipeSlotSelect?: (event: RoomStandSelectEvent) => void;
  /** Emit a single eligible queued (non-head) orderId to prioritize. */
  onPrioritizeOrder?: (orderId: string) => void;
  /** Emit tableIndex + all currently valid non-expired tipIds for that table. */
  onCollectTips?: (tableIndex: TableIndex, tipIds: string[]) => void;
  /** Emit offerId when player taps the waiting offerer at the courtyard door. */
  onOffererTap?: (offerId: string) => void;
}

// ---------------------------------------------------------------------------
// Deterministic Sample Scenarios (79 §NEON-1 / NEON-4: başlangıç, yoğun salon, 6/6)
// ---------------------------------------------------------------------------

function makeRecipes(
  cityIndex: number,
  levels: readonly [number, number, number, number, number, number],
): RoomRecipeSlotView[] {
  const theme = getCountryTheme(cityIndex);
  const baseUnlockCosts = [0, 300, 1200, 4800, 19200, 76800];
  const mult = Math.pow(1.25, cityIndex);
  let foundNextLocked = false;
  return RECIPE_SLOT_INDICES.map((slotIndex) => {
    const level = levels[slotIndex];
    const unlocked = level > 0;
    const isNextLocked = !unlocked && !foundNextLocked;
    if (isNextLocked) foundNextLocked = true;
    return {
      slotIndex,
      recipeId: `${theme.countryCode}_${slotIndex}`,
      name: theme.recipes[slotIndex],
      level,
      unlocked,
      maxed: level >= MAX_RECIPE_LEVEL,
      unlockCost: unlocked ? 0 : Math.ceil(baseUnlockCosts[slotIndex] * mult),
      isNextLocked,
    };
  });
}

/** Scenario 1: Fresh Kadıköy start (free simit lv1, 1 table, 1 chef, 1 waiter, 2 seated guests). */
export function createStartScenario(activeTimeSec = 0): RoomViewSnapshot {
  return {
    activeTimeSec,
    cityIndex: 0,
    tour: 1,
    serviceStarted: false,
    openTables: 1,
    nextLockedTable: { tableIndex: 1, cost: 40 },
    recipes: makeRecipes(0, [1, 0, 0, 0, 0, 0]),
    chefs: [
      {
        chefIndex: 0,
        hireOrder: 0,
        busy: false,
        orderId: null,
        recipeSlot: null,
        cookStartAtSec: null,
        cookEndAtSec: null,
      },
    ],
    waiters: [
      {
        waiterIndex: 0,
        hireOrder: 0,
        state: 'idle',
        orderId: null,
        recipeSlot: null,
        seatId: null,
        tableIndex: null,
        shelfSlot: null,
        startAtSec: null,
        endAtSec: null,
      },
    ],
    orders: [
      {
        orderId: 'ord_start_0',
        seatId: 0,
        tableIndex: 0,
        recipeSlot: 0,
        recipeId: 'tr_0',
        phase: 'queued',
        createdAtSec: 0,
        customerSeed: 1,
      },
      {
        orderId: 'ord_start_1',
        seatId: 1,
        tableIndex: 0,
        recipeSlot: 0,
        recipeId: 'tr_0',
        phase: 'queued',
        createdAtSec: 0.1,
        customerSeed: 2,
      },
    ],
    tips: [],
    offerer: {
      active: false,
      offerId: null,
      rewardCash: 0,
      appearedAtSec: 0,
      expiresAtSec: 0,
    },
    priority: {
      activeOrderId: null,
      cooldownEndsAtSec: 0,
    },
    equipped: {
      hat: null,
      apron: null,
      shoes: null,
      pet: null,
    },
  };
}

/** Scenario 2: Busy hall (4 tables / 8 seats, 3 chefs cooking in parallel, 3 waiters, tips, offerer, gear + pet). */
export function createBusyHallScenario(activeTimeSec = 120): RoomViewSnapshot {
  const t = activeTimeSec;
  return {
    activeTimeSec: t,
    cityIndex: 0,
    tour: 1,
    serviceStarted: true,
    openTables: 4,
    nextLockedTable: null,
    recipes: makeRecipes(0, [18, 14, 11, 6, 0, 0]),
    chefs: [
      {
        chefIndex: 0,
        hireOrder: 0,
        busy: true,
        orderId: 'ord_cook_0',
        recipeSlot: 0,
        cookStartAtSec: t - 1.4,
        cookEndAtSec: t + 1.6,
      },
      {
        chefIndex: 1,
        hireOrder: 1,
        busy: true,
        orderId: 'ord_cook_1',
        recipeSlot: 0, // Same recipe in parallel (73 §7)
        cookStartAtSec: t - 0.8,
        cookEndAtSec: t + 2.2,
      },
      {
        chefIndex: 2,
        hireOrder: 2,
        busy: true,
        orderId: 'ord_cook_2',
        recipeSlot: 2,
        cookStartAtSec: t - 2.1,
        cookEndAtSec: t + 0.9,
      },
    ],
    waiters: [
      {
        waiterIndex: 0,
        hireOrder: 0,
        state: 'delivering',
        orderId: 'ord_deliv_0',
        recipeSlot: 1,
        seatId: 4,
        tableIndex: 2,
        shelfSlot: 0,
        startAtSec: t - 0.7,
        endAtSec: t + 0.8,
      },
      {
        waiterIndex: 1,
        hireOrder: 1,
        state: 'returning',
        orderId: null,
        recipeSlot: null,
        seatId: 3,
        tableIndex: 1,
        shelfSlot: null,
        startAtSec: t - 0.6,
        endAtSec: t + 0.9,
      },
      {
        waiterIndex: 2,
        hireOrder: 2,
        state: 'delivering',
        orderId: 'ord_deliv_1',
        recipeSlot: 3,
        seatId: 7,
        tableIndex: 3,
        shelfSlot: 2,
        startAtSec: t - 0.3,
        endAtSec: t + 1.2,
      },
    ],
    orders: [
      // Seat 0: queued head (not prioritizable)
      {
        orderId: 'ord_q_0',
        seatId: 0,
        tableIndex: 0,
        recipeSlot: 1,
        recipeId: 'tr_1',
        phase: 'queued',
        createdAtSec: t - 5.0,
        customerSeed: 10,
      },
      // Seat 1: queued #2 (prioritizable!)
      {
        orderId: 'ord_q_1',
        seatId: 1,
        tableIndex: 0,
        recipeSlot: 3,
        recipeId: 'tr_3',
        phase: 'queued',
        createdAtSec: t - 3.5,
        customerSeed: 11,
      },
      // Seat 2: cooking by chef 0
      {
        orderId: 'ord_cook_0',
        seatId: 2,
        tableIndex: 1,
        recipeSlot: 0,
        recipeId: 'tr_0',
        phase: 'cooking',
        createdAtSec: t - 6.0,
        cookStartAtSec: t - 1.4,
        cookEndAtSec: t + 1.6,
        chefIndex: 0,
        customerSeed: 12,
      },
      // Seat 3: eating
      {
        orderId: 'ord_eat_0',
        seatId: 3,
        tableIndex: 1,
        recipeSlot: 2,
        recipeId: 'tr_2',
        phase: 'eating',
        createdAtSec: t - 11.0,
        eatStartAtSec: t - 2.0,
        eatEndAtSec: t + 4.0,
        customerSeed: 13,
      },
      // Seat 4: delivering by waiter 0
      {
        orderId: 'ord_deliv_0',
        seatId: 4,
        tableIndex: 2,
        recipeSlot: 1,
        recipeId: 'tr_1',
        phase: 'delivering',
        createdAtSec: t - 8.0,
        deliverStartAtSec: t - 0.7,
        deliverEndAtSec: t + 0.8,
        waiterIndex: 0,
        customerSeed: 14,
      },
      // Seat 5: ready on shelf
      {
        orderId: 'ord_ready_0',
        seatId: 5,
        tableIndex: 2,
        recipeSlot: 2,
        recipeId: 'tr_2',
        phase: 'ready',
        createdAtSec: t - 7.0,
        readyAtSec: t - 0.5,
        shelfSlot: 1,
        customerSeed: 15,
      },
      // Seat 6: queued #3 (prioritizable!)
      {
        orderId: 'ord_q_2',
        seatId: 6,
        tableIndex: 3,
        recipeSlot: 0,
        recipeId: 'tr_0',
        phase: 'queued',
        createdAtSec: t - 2.0,
        customerSeed: 16,
      },
      // Seat 7: delivering by waiter 2
      {
        orderId: 'ord_deliv_1',
        seatId: 7,
        tableIndex: 3,
        recipeSlot: 3,
        recipeId: 'tr_3',
        phase: 'delivering',
        createdAtSec: t - 6.5,
        deliverStartAtSec: t - 0.3,
        deliverEndAtSec: t + 1.2,
        waiterIndex: 2,
        isPerfect: true,
        customerSeed: 17,
      },
    ],
    tips: [
      { tipId: 'tip_1', tableIndex: 1, amount: 45, createdAtSec: t - 4, expiresAtSec: t + 8 },
      { tipId: 'tip_2', tableIndex: 1, amount: 60, createdAtSec: t - 2, expiresAtSec: t + 10 },
      { tipId: 'tip_3', tableIndex: 2, amount: 85, createdAtSec: t - 1, expiresAtSec: t + 11 },
    ],
    offerer: {
      active: true,
      offerId: 'offer_120',
      rewardCash: 4200,
      appearedAtSec: t - 6,
      expiresAtSec: t + 19,
      phase: 'waiting',
    },
    priority: {
      activeOrderId: null,
      cooldownEndsAtSec: 0,
    },
    equipped: {
      hat: 'lale',
      apron: 'susam',
      shoes: 'bogaz',
      pet: 'tekir',
    },
  };
}

/** Scenario 3: 6/6 maxed Kadıköy kitchen (all 6 recipes lv 25, 4 chefs, 4 waiters, full gear). */
export function createSixOfSixScenario(activeTimeSec = 900): RoomViewSnapshot {
  const base = createBusyHallScenario(activeTimeSec);
  return {
    ...base,
    recipes: makeRecipes(0, [25, 25, 25, 25, 25, 25]),
    chefs: [
      ...base.chefs,
      {
        chefIndex: 3,
        hireOrder: 3,
        busy: true,
        orderId: 'ord_cook_3',
        recipeSlot: 5,
        cookStartAtSec: activeTimeSec - 1.0,
        cookEndAtSec: activeTimeSec + 1.4,
      },
    ],
    waiters: [
      ...base.waiters,
      {
        waiterIndex: 3,
        hireOrder: 3,
        state: 'idle',
        orderId: null,
        recipeSlot: null,
        seatId: null,
        tableIndex: null,
        shelfSlot: null,
        startAtSec: null,
        endAtSec: null,
      },
    ],
    equipped: {
      hat: 'bogaz',
      apron: 'bogaz',
      shoes: 'bogaz',
      pet: 'marti',
    },
  };
}
