import { SELF_PICKUP_SEC } from '../config/restaurants';
import {
  COPPER_KEY_REPEAT_INTERVAL,
  RUSH_TURNOVER_FACTOR,
  MAX_CHEFS,
  MAX_TABLES,
  MAX_WAITERS,
  OFFER_BOOST_MIN_INTERVAL_SEC,
  OFFER_COOLDOWN_SEC,
  OFFER_FIRST_MIN_DELIVERIES,
  OFFER_FIRST_MIN_PLAY_SEC,
  OFFER_MAX_PER_DAY,
  OFFER_MAX_PER_SESSION,
  OFFER_REWARD_SECONDS_OF_R,
  OFFER_TAPPABLE_SEC,
  OFFER_WAIT_DURATION_SEC,
  PERFECT_SALE_MULTIPLIER,
  PRIORITY_COOLDOWN_SEC,
  SEATS_PER_TABLE,
  installedMachines,
  TIP_BASE_VALUE_RATIO,
  TIP_DELIVERY_INTERVAL,
  TIP_DURATION_SEC,
} from '../config/world';
import { AD_BOOST_ADD_SEC, AD_BOOST_MAX_SEC } from '../config/shop';
import type {
  ChefState,
  CollectTipsResult,
  GameState,
  OfferActionResult,
  PendingAnalyticsEvent,
  PrioritizeOrderResult,
  SeatState,
  ServiceOrder,
  ServiceState,
  SlotIndex,
  TipEntity,
  WaiterState,
} from '../store/types';
import {
  creditCashLedger,
  getAggregateBonuses,
  getEffectiveDurations,
  getRecipeEffectiveValue,
  getRevenueEstimate,
} from './economy';
import { nextRandom } from './rng';

const EPS = 1e-9;

/** One real plate delivery (visual/log only: never pays and is never read for payouts). */
export interface DeliveryRecord {
  seq: number;
  deliveryId: string;
  orderId: string;
  seatId: string;
  tableIndex: number;
  seatIndex: number;
  recipeId: ServiceOrder['recipeId'];
  slotIndex: SlotIndex;
  stage: 'delivered';
  /** Real delivery amount incl. temporary x2 (exact, fractional, before the cash ledger). */
  amount: number;
  /** Whole cash the ledger actually credited in this delivery. */
  creditedCash: number;
  isPerfect: boolean;
  tempBoostActive: boolean;
  atSec: number;
  cityIndex: GameState['cityIndex'];
}

declare module '../store/types' {
  interface ServiceState {
    /** Last <= 16 deliveries, oldest dropped. Consumers keep their own `lastSeenSeq`. */
    deliveryLog?: DeliveryRecord[];
    /** Next delivery sequence (default 1). Never reset by travel. */
    nextDeliverySeq?: number;
  }
}

const MAX_DELIVERY_LOG = 16;

/** Per-step inputs supplied by the store (never persisted). */
export interface StepOptions {
  /**
   * True only while the Courtyard is visible, drawn and able to receive taps. When not `true`,
   * no new Offer Man is produced (no quota, no counters, no events).
   */
  offerVisible?: boolean;
}
const MAX_STEP_EVENTS = 2_000;
const MAX_CLAIMED_TIP_HISTORY = 100;
const MAX_CLAIMED_OFFER_HISTORY = 50;

/** Formats an epoch timestamp (ms) into UTC `YYYY-MM-DD` calendar date for daily offer caps. */
export function toCalendarDate(ms: number): string {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : Date.now();
  const d = new Date(safe);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Creates the 8 dining seats for a fresh or migrated city run. */
export function createSeats(
  tablesOwned: number,
  serviceStarted: boolean,
): SeatState[] {
  const seats: SeatState[] = [];
  for (let t = 0; t < MAX_TABLES; t++) {
    const unlocked = t < tablesOwned;
    for (let s = 0; s < SEATS_PER_TABLE; s++) {
      seats.push({
        seatId: `t${t}_s${s}`,
        tableIndex: t,
        seatIndex: s,
        unlocked,
        status: !unlocked
          ? 'locked'
          : serviceStarted
            ? 'waiting_food'
            : 'waiting_start',
        orderId: null,
        customerSeed: t * SEATS_PER_TABLE + s + 1,
        eatingStartedAtSec: null,
        eatingEndsAtSec: null,
      });
    }
  }
  return seats;
}

/** Creates the initial chef pool (`1..4` chefs). */
export function createChefs(chefsOwned: number): ChefState[] {
  const count = Math.max(1, Math.min(MAX_CHEFS, Math.floor(chefsOwned)));
  const chefs: ChefState[] = [];
  for (let i = 0; i < count; i++) {
    chefs.push({
      id: `chef_${i}`,
      index: i,
      hireOrder: i + 1,
      status: 'idle',
      orderId: null,
      slotIndex: null,
      stageStartedAtSec: null,
      stageEndsAtSec: null,
    });
  }
  return chefs;
}

/** Creates the initial waiter pool (`1..4` waiters). */
export function createWaiters(waitersOwned: number): WaiterState[] {
  const count = Math.max(1, Math.min(MAX_WAITERS, Math.floor(waitersOwned)));
  const waiters: WaiterState[] = [];
  for (let i = 0; i < count; i++) {
    waiters.push({
      id: `waiter_${i}`,
      index: i,
      hireOrder: i + 1,
      status: 'idle',
      orderId: null,
      tableIndex: null,
      seatIndex: null,
      slotIndex: null,
      stageStartedAtSec: null,
      stageEndsAtSec: null,
    });
  }
  return waiters;
}

/** Creates a clean `ServiceState` for a fresh city run (or migration). */
export function createInitialServiceState(options?: {
  tablesOwned?: number;
  chefsOwned?: number;
  waitersOwned?: number;
  serviceStarted?: boolean;
  activeTimeSec?: number;
  dailyDate?: string;
  offerPacing?: ServiceState['offerPacing'];
  nextOfferSeq?: number;
}): ServiceState {
  const tablesOwned = Math.max(
    1,
    Math.min(MAX_TABLES, Math.floor(options?.tablesOwned ?? 1)),
  );
  const chefsOwned = Math.max(
    1,
    Math.min(MAX_CHEFS, Math.floor(options?.chefsOwned ?? 1)),
  );
  const waitersOwned = Math.max(
    1,
    Math.min(MAX_WAITERS, Math.floor(options?.waitersOwned ?? 1)),
  );
  const serviceStarted = options?.serviceStarted ?? false;

  return {
    activeTimeSec: options?.activeTimeSec ?? 0,
    serviceStarted,
    tablesOwned,
    chefsOwned,
    waitersOwned,
    nextRecipeCursor: 0,
    nextOrderSeq: 1,
    nextTipSeq: 1,
    nextOfferSeq: Math.max(1, Math.floor(options?.nextOfferSeq ?? 1)),
    prioritizedOrderId: null,
    priorityCooldownEndsAtSec: 0,
    seats: createSeats(tablesOwned, serviceStarted),
    chefs: createChefs(chefsOwned),
    waiters: createWaiters(waitersOwned),
    orders: [],
    activeTips: [],
    claimedTipIds: [],
    activeOffer: null,
    offerPacing: options?.offerPacing ?? {
      lastShownAtSec: null,
      lastBoostShownAtSec: null,
      sessionShows: 0,
      dailyDate: options?.dailyDate ?? toCalendarDate(Date.now()),
      dailyShows: 0,
      claimedOfferIds: [],
    },
  };
}

function appendStringCapped(
  list: string[],
  item: string,
  maxLen: number,
): string[] {
  if (list.includes(item)) return list;
  const next = [...list, item];
  return next.length > maxLen ? next.slice(next.length - maxLen) : next;
}

/** Outbox capacity (M1 v4): the oldest event is never evicted; extra events are refused and counted. */
export const OUTBOX_CAP = 200;

/** Appends without eviction. Duplicates by id are ignored; past the cap the event is refused (`refused: 1`). */
export function appendEventNoEvict(
  list: PendingAnalyticsEvent[],
  event: PendingAnalyticsEvent,
): { list: PendingAnalyticsEvent[]; refused: number } {
  if (list.some((e) => e.id === event.id)) return { list, refused: 0 };
  if (list.length >= OUTBOX_CAP) return { list, refused: 1 };
  return { list: [...list, event], refused: 0 };
}

function defaultM1(): NonNullable<GameState['m1']> {
  return { txLog: [], lastCrate: null, offerQueue: [], offerQueueSeq: 1, analyticsDropped: 0 };
}

/** Pure-state variant: appends the event and counts a refusal in `m1.analyticsDropped`. */
export function withOutboxEvent(
  state: Pick<GameState, 'pendingAnalytics' | 'm1'>,
  event: PendingAnalyticsEvent,
): Pick<GameState, 'pendingAnalytics' | 'm1'> {
  const r = appendEventNoEvict(state.pendingAnalytics, event);
  if (r.refused === 0) {
    return { pendingAnalytics: r.list, m1: state.m1 };
  }
  const m1 = state.m1 ?? defaultM1();
  return {
    pendingAnalytics: r.list,
    m1: { ...m1, analyticsDropped: m1.analyticsDropped + r.refused },
  };
}

/** Helper returning ordered unlocked slot indices for round-robin order assignment. */
function getUnlockedSlotIndices(state: GameState): SlotIndex[] {
  const slots: SlotIndex[] = [];
  for (const r of state.recipes) {
    if (r.level > 0) {
      slots.push(r.slotIndex);
    }
  }
  return slots.length > 0 ? slots : [0];
}

/**
 * Mutable-working-copy internal stepper used inside `stepService` so we allocate
 * cleanly once per `tick()` call while keeping the public function 100% pure!
 */
interface WorkingCtx {
  state: GameState;
  seats: SeatState[];
  chefs: ChefState[];
  waiters: WaiterState[];
  orders: ServiceOrder[];
  activeTips: TipEntity[];
  activeOffer: ServiceState['activeOffer'];
  offerPacing: ServiceState['offerPacing'];
  nextRecipeCursor: number;
  nextOrderSeq: number;
  nextTipSeq: number;
  nextOfferSeq: number;
  prioritizedOrderId: string | null;
  cash: number;
  cashLedgerRemainder: number;
  runLifetimeCash: number;
  lifetimeCash: number;
  totalDeliveries: number;
  cityDeliveries: number;
  copperKeys: number;
  nextCopperKeyAtDelivery: number;
  rngState: number;
  pendingAnalytics: PendingAnalyticsEvent[];
  offerVisible: boolean;
  deliveryLog: DeliveryRecord[];
  nextDeliverySeq: number;
  refusedEvents: number;
}

function spawnOrderForSeat(ctx: WorkingCtx, seat: SeatState, t: number): void {
  const unlockedSlots = getUnlockedSlotIndices(ctx.state);
  const slotIndex =
    unlockedSlots[ctx.nextRecipeCursor % unlockedSlots.length];
  ctx.nextRecipeCursor += 1;

  const recipeSlot = ctx.state.recipes[slotIndex];
  const plateV = getRecipeEffectiveValue(recipeSlot);
  const bonuses = getAggregateBonuses(ctx.state);

  const baseValue =
    plateV *
    (1 + bonuses.salesBonus) *
    bonuses.permanentX2Mult *
    bonuses.legacyFameMult;

  // Single perfect roll fixed onto the order at creation (73 §8).
  const roll = nextRandom(ctx.rngState);
  ctx.rngState = roll.nextState;
  const isPerfect =
    bonuses.perfectChance > 0 && roll.value < bonuses.perfectChance;
  const deliveryValueBeforeTempBoost =
    baseValue * (isPerfect ? PERFECT_SALE_MULTIPLIER : 1);

  const seq = ctx.nextOrderSeq;
  ctx.nextOrderSeq += 1;
  const orderId = `ord_${seq}`;

  const order: ServiceOrder = {
    id: orderId,
    seq,
    tableIndex: seat.tableIndex,
    seatIndex: seat.seatIndex,
    seatId: seat.seatId,
    slotIndex,
    recipeId: `${ctx.state.cityIndex}:${slotIndex}`,
    status: 'queued',
    createdAtSec: t,
    stageStartedAtSec: t,
    stageEndsAtSec: 0,
    readyAtSec: null,
    chefId: null,
    waiterId: null,
    baseValue,
    isPerfect,
    deliveryValueBeforeTempBoost,
    isPrioritized: false,
  };

  ctx.orders.push(order);
  seat.status = 'waiting_food';
  seat.orderId = orderId;
  seat.eatenRecipeId = null;
  seat.eatenIsPerfect = false;
  seat.eatingStartedAtSec = null;
  seat.eatingEndsAtSec = null;
}

function assignIdleChefs(
  ctx: WorkingCtx,
  t: number,
  cookSec: number,
): void {
  const shelfCap = ctx.state.service.tablesOwned * SEATS_PER_TABLE;

  // Count in-flight portions too, including jobs restored from older saves.
  const free = ctx.state.recipes.map(installedMachines);
  // Rotate first choice even when there is just one free machine. Created
  // orders minus unassigned ones gives a stable cursor across ticks and saves.
  let assigned = ctx.nextOrderSeq - 1;
  for (const order of ctx.orders) {
    if (order.status === 'cooking') free[order.slotIndex]--;
    if (order.status === 'queued') assigned--;
  }
  const first = Math.max(0, assigned) % ctx.chefs.length;
  for (let offset = 0; offset < ctx.chefs.length; offset++) {
    const chef = ctx.chefs[(first + offset) % ctx.chefs.length];
    if (chef.status !== 'idle') continue;

    // Ready + cooking orders must stay within shelf capacity (= seat count).
    const shelfReserved = ctx.orders.filter(
      (o) => o.status === 'ready' || o.status === 'cooking',
    ).length;
    if (shelfReserved >= shelfCap) break;

    const queued = ctx.orders
      .filter((o) => o.status === 'queued' && free[o.slotIndex] > 0)
      .sort((a, b) => a.seq - b.seq);
    if (queued.length === 0) break;

    let chosen: ServiceOrder | undefined;
    if (ctx.prioritizedOrderId !== null) {
      chosen = queued.find((o) => o.id === ctx.prioritizedOrderId);
      if (chosen) {
        ctx.prioritizedOrderId = null;
        chosen.isPrioritized = false;
      }
    }
    if (!chosen) {
      chosen = queued[0];
    }

    free[chosen.slotIndex]--;
    chosen.status = 'cooking';
    chosen.chefId = chef.id;
    chosen.stageStartedAtSec = t;
    chosen.stageEndsAtSec = t + cookSec;

    chef.status = 'cooking';
    chef.orderId = chosen.id;
    chef.slotIndex = chosen.slotIndex;
    chef.stageStartedAtSec = t;
    chef.stageEndsAtSec = t + cookSec;
  }
}

function assignIdleWaiters(
  ctx: WorkingCtx,
  t: number,
  carrySec: number,
): void {
  if (ctx.state.restaurantSize === 2) return;
  for (const waiter of ctx.waiters) {
    if (waiter.status !== 'idle') continue;

    const ready = ctx.orders
      .filter((o) => o.status === 'ready')
      .sort((a, b) => {
        const ra = a.readyAtSec ?? a.createdAtSec;
        const rb = b.readyAtSec ?? b.createdAtSec;
        if (Math.abs(ra - rb) > EPS) return ra - rb;
        return a.seq - b.seq;
      });
    if (ready.length === 0) break;

    const chosen = ready[0];
    chosen.status = 'carrying';
    chosen.waiterId = waiter.id;
    chosen.stageStartedAtSec = t;
    chosen.stageEndsAtSec = t + carrySec;

    waiter.status = 'carrying';
    waiter.orderId = chosen.id;
    waiter.tableIndex = chosen.tableIndex;
    waiter.seatIndex = chosen.seatIndex;
    waiter.slotIndex = chosen.slotIndex;
    waiter.stageStartedAtSec = t;
    waiter.stageEndsAtSec = t + carrySec;
  }
}

function maybeSpawnOfferMan(
  ctx: WorkingCtx,
  t: number,
  playTimeAtT: number,
  wallMsAtT: number,
): void {
  if (ctx.activeOffer !== null) return;
  if (!ctx.offerVisible) return;
  if (!ctx.state.offerAdReady && !ctx.state.removeAds) return;

  // Daily counter rolls over only when the calendar date moves FORWARD; a clock that moved
  // backwards never resets the cap (ISO dates compare lexicographically).
  const today = toCalendarDate(wallMsAtT);
  if (today > ctx.offerPacing.dailyDate) {
    ctx.offerPacing = {
      ...ctx.offerPacing,
      dailyDate: today,
      dailyShows: 0,
    };
  }

  if (playTimeAtT < OFFER_FIRST_MIN_PLAY_SEC) return;
  if (ctx.totalDeliveries < OFFER_FIRST_MIN_DELIVERIES) return;
  if (ctx.offerPacing.sessionShows >= OFFER_MAX_PER_SESSION) return;
  if (ctx.offerPacing.dailyShows >= OFFER_MAX_PER_DAY) return;
  if (
    ctx.offerPacing.lastShownAtSec !== null &&
    t - ctx.offerPacing.lastShownAtSec < OFFER_COOLDOWN_SEC - EPS
  ) {
    return;
  }

  // x2 boost visitor takes priority on the first eligible display and when the last x2 display
  // is at least 600 active seconds old, unless a timed boost is already running.
  const boostActive = ctx.state.adBoostEndsAt > wallMsAtT;
  const boostIntervalOk =
    ctx.offerPacing.lastBoostShownAtSec === null ||
    t - ctx.offerPacing.lastBoostShownAtSec >= OFFER_BOOST_MIN_INTERVAL_SEC - EPS;
  const asBoost = !boostActive && boostIntervalOk;

  // Skip any id already in the claimed history (ids carry across cities and tours).
  let seq = ctx.nextOfferSeq;
  while (ctx.offerPacing.claimedOfferIds.includes(`offer_${seq}`)) seq += 1;
  const offerId = `offer_${seq}`;
  let rewardCash = 0;
  if (!asBoost) {
    const permanentR = getRevenueEstimate(ctx.state, wallMsAtT).permanentR;
    rewardCash = Math.floor(OFFER_REWARD_SECONDS_OF_R * permanentR);
    if (rewardCash <= 0) return;
  }
  ctx.nextOfferSeq = seq + 1;

  ctx.activeOffer = asBoost
    ? {
        offerId,
        rewardKind: 'income_boost_x2',
        boostSec: AD_BOOST_ADD_SEC,
        rewardCash: 0,
        spawnedAtSec: t,
        expiresAtSec: t + OFFER_WAIT_DURATION_SEC,
        watching: false,
      }
    : {
        offerId,
        rewardKind: 'cash',
        rewardCash,
        spawnedAtSec: t,
        expiresAtSec: t + OFFER_WAIT_DURATION_SEC,
        watching: false,
      };
  ctx.offerPacing = {
    ...ctx.offerPacing,
    lastShownAtSec: t,
    lastBoostShownAtSec: asBoost ? t : ctx.offerPacing.lastBoostShownAtSec,
    sessionShows: ctx.offerPacing.sessionShows + 1,
    dailyShows: ctx.offerPacing.dailyShows + 1,
  };
  {
    const r = appendEventNoEvict(ctx.pendingAnalytics, {
    id: `ev_offer_shown_${offerId}`,
    name: 'offer_man_shown',
    props: {
      offerId,
      rewardKind: asBoost ? 'income_boost_x2' : 'cash',
      rewardCash,
      boostSec: asBoost ? AD_BOOST_ADD_SEC : 0,
      sessionShows: ctx.offerPacing.sessionShows,
      dailyShows: ctx.offerPacing.dailyShows,
    },
    });
    ctx.pendingAnalytics = r.list;
    ctx.refusedEvents += r.refused;
  }
}

function findNextEventTime(
  ctx: WorkingCtx,
  t: number,
  targetSec: number,
  playTimeStart: number,
  activeStart: number,
): number {
  let nextT = targetSec;
  if (ctx.state.restaurantSize === 2) {
    for (const order of ctx.orders) {
      if (order.status !== 'ready') continue;
      const pickup = (order.readyAtSec ?? order.stageStartedAtSec) + SELF_PICKUP_SEC;
      if (pickup > t + EPS) nextT = Math.min(nextT, pickup);
    }
  }

  for (const tip of ctx.activeTips) {
    if (tip.expiresAtSec > t + EPS && tip.expiresAtSec < nextT) {
      nextT = tip.expiresAtSec;
    }
  }
  if (
    ctx.activeOffer &&
    !ctx.activeOffer.watching &&
    ctx.activeOffer.expiresAtSec > t + EPS &&
    ctx.activeOffer.expiresAtSec < nextT
  ) {
    nextT = ctx.activeOffer.expiresAtSec;
  }
  for (const seat of ctx.seats) {
    if (
      seat.status === 'eating' &&
      seat.eatingEndsAtSec !== null &&
      seat.eatingEndsAtSec > t + EPS &&
      seat.eatingEndsAtSec < nextT
    ) {
      nextT = seat.eatingEndsAtSec;
    }
  }
  for (const chef of ctx.chefs) {
    if (
      chef.status === 'cooking' &&
      chef.stageEndsAtSec !== null &&
      chef.stageEndsAtSec > t + EPS &&
      chef.stageEndsAtSec < nextT
    ) {
      nextT = chef.stageEndsAtSec;
    }
  }
  for (const waiter of ctx.waiters) {
    if (
      (waiter.status === 'carrying' || waiter.status === 'returning') &&
      waiter.stageEndsAtSec !== null &&
      waiter.stageEndsAtSec > t + EPS &&
      waiter.stageEndsAtSec < nextT
    ) {
      nextT = waiter.stageEndsAtSec;
    }
  }

  // Also wake up at exact Offer Man eligibility timestamp if within [t, targetSec]
  if (
    ctx.activeOffer === null &&
    ctx.offerVisible &&
    (ctx.state.offerAdReady || ctx.state.removeAds) &&
    ctx.totalDeliveries >= OFFER_FIRST_MIN_DELIVERIES &&
    ctx.offerPacing.sessionShows < OFFER_MAX_PER_SESSION &&
    ctx.offerPacing.dailyShows < OFFER_MAX_PER_DAY
  ) {
    const playTimeNeededSec = Math.max(
      0,
      OFFER_FIRST_MIN_PLAY_SEC - playTimeStart,
    );
    const earliestByPlay = activeStart + playTimeNeededSec;
    const earliestByCooldown =
      ctx.offerPacing.lastShownAtSec !== null
        ? ctx.offerPacing.lastShownAtSec + OFFER_COOLDOWN_SEC
        : activeStart;
    const offerWakeT = Math.max(earliestByPlay, earliestByCooldown);
    if (offerWakeT > t + EPS && offerWakeT < nextT) {
      nextT = offerWakeT;
    }
  }

  return nextT;
}

/**
 * Pure discrete event-driven advancement of the active service simulation by `dtSec`.
 * Frame-rate independent: stepping 100×0.1s yields the exact same deliveries and
 * cash as stepping 2×5.0s!
 */
export function stepService(
  state: GameState,
  dtSec: number,
  startWallMs: number,
  endWallMs: number,
  options?: StepOptions,
): GameState {
  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return state;
  }
  if (!state.service.serviceStarted) {
    return state;
  }

  const bonuses = getAggregateBonuses(state);
  const durations = getEffectiveDurations(state.tour, bonuses);

  const activeStart = state.service.activeTimeSec;
  const targetSec = activeStart + dtSec;
  const rush = state.service.rush;
  let rushDeliveries = 0;
  const playTimeStart = state.totalPlayTimeSec;

  const ctx: WorkingCtx = {
    state,
    seats: state.service.seats.map((s) => ({ ...s })),
    chefs: state.service.chefs.map((c) => ({ ...c })),
    waiters: state.service.waiters.map((w) => ({ ...w })),
    orders: state.service.orders.map((o) => ({ ...o })),
    activeTips: state.service.activeTips.map((tip) => ({ ...tip })),
    activeOffer: state.service.activeOffer
      ? { ...state.service.activeOffer }
      : null,
    offerPacing: { ...state.service.offerPacing },
    nextRecipeCursor: state.service.nextRecipeCursor,
    nextOrderSeq: state.service.nextOrderSeq,
    nextTipSeq: state.service.nextTipSeq,
    nextOfferSeq: state.service.nextOfferSeq,
    prioritizedOrderId: state.service.prioritizedOrderId,
    cash: state.cash,
    cashLedgerRemainder: state.cashLedgerRemainder,
    runLifetimeCash: state.runLifetimeCash,
    lifetimeCash: state.lifetimeCash,
    totalDeliveries: state.totalDeliveries,
    cityDeliveries: state.cityDeliveries,
    copperKeys: state.collection.copperKeys,
    nextCopperKeyAtDelivery: state.collection.nextCopperKeyAtDelivery,
    rngState: state.rngState,
    pendingAnalytics: state.pendingAnalytics,
    offerVisible: options?.offerVisible === true,
    deliveryLog: state.service.deliveryLog ?? [],
    nextDeliverySeq: state.service.nextDeliverySeq ?? 1,
    refusedEvents: 0,
  };

  let t = activeStart;
  let iter = 0;

  // Helper to process all events at current timestamp `t`
  const processAt = (nowT: number): void => {
    const elapsedSinceStart = nowT - activeStart;
    const playTimeAtT = playTimeStart + elapsedSinceStart;
    const wallMsAtT = Math.min(
      endWallMs,
      startWallMs + elapsedSinceStart * 1_000,
    );

    // 1. Expire tips
    if (ctx.activeTips.length > 0) {
      ctx.activeTips = ctx.activeTips.filter(
        (tip) => tip.expiresAtSec > nowT + EPS,
      );
    }

    // 2. Expire offer man (unless ad playback has started)
    if (
      ctx.activeOffer &&
      !ctx.activeOffer.watching &&
      ctx.activeOffer.expiresAtSec <= nowT + EPS
    ) {
      ctx.activeOffer = null;
    }

    // 3. Finish eating seats & spawn orders for unlocked idle seats
    for (const seat of ctx.seats) {
      if (!seat.unlocked) continue;
      if (
        seat.status === 'eating' &&
        seat.eatingEndsAtSec !== null &&
        seat.eatingEndsAtSec <= nowT + EPS
      ) {
        seat.customerSeed = (seat.customerSeed + 1) % 10_000;
        spawnOrderForSeat(ctx, seat, nowT);
      } else if (seat.status === 'waiting_food' && seat.orderId === null) {
        spawnOrderForSeat(ctx, seat, nowT);
      }
    }

    // 4. Finish returning waiters
    for (const waiter of ctx.waiters) {
      if (
        waiter.status === 'returning' &&
        waiter.stageEndsAtSec !== null &&
        waiter.stageEndsAtSec <= nowT + EPS
      ) {
        waiter.status = 'idle';
        waiter.tableIndex = null;
        waiter.seatIndex = null;
        waiter.slotIndex = null;
        waiter.stageStartedAtSec = null;
        waiter.stageEndsAtSec = null;
      }
    }

    // 5. Finish carrying waiters -> real plate delivery!
    const deliveringWaiters = ctx.waiters
      .filter(
        (w) =>
          w.status === 'carrying' &&
          w.stageEndsAtSec !== null &&
          w.stageEndsAtSec <= nowT + EPS,
      )
      .sort((a, b) => {
        const oa = ctx.orders.find((o) => o.id === a.orderId);
        const ob = ctx.orders.find((o) => o.id === b.orderId);
        return (oa?.seq ?? 0) - (ob?.seq ?? 0);
      });

    // Customers collect independently. A carrying waiter from an older save
    // still completes that delivery through the same single payment path.
    const delivered = deliveringWaiters.map(w => w.orderId);
    if (state.restaurantSize === 2) {
      for (const o of ctx.orders) {
        if (o.status === 'ready' && (o.readyAtSec ?? o.stageStartedAtSec) + SELF_PICKUP_SEC <= nowT + EPS) {
          delivered.push(o.id);
        }
      }
    }
    for (const id of delivered) {
      const orderIdx = ctx.orders.findIndex((o) => o.id === id);
      if (orderIdx !== -1) {
        const order = ctx.orders[orderIdx];
        ctx.orders.splice(orderIdx, 1);

        const tempBoostMult = ctx.state.adBoostEndsAt > wallMsAtT ? 2 : 1;
        const deliveryCash = order.deliveryValueBeforeTempBoost * tempBoostMult;
        const credited = creditCashLedger(
          ctx.cash,
          ctx.cashLedgerRemainder,
          deliveryCash,
        );
        ctx.cash = credited.cash;
        ctx.cashLedgerRemainder = credited.remainder;
        ctx.runLifetimeCash += credited.wholeAdded;
        ctx.lifetimeCash += credited.wholeAdded;

        ctx.totalDeliveries += 1;
        const duringRush = rush != null && nowT < rush.endsAtSec;
        if (duringRush) rushDeliveries++;
        ctx.cityDeliveries += 1;

        const dSeq = ctx.nextDeliverySeq;
        ctx.nextDeliverySeq += 1;
        const dLog = [
          ...ctx.deliveryLog,
          {
            seq: dSeq,
            deliveryId: `dlv_${dSeq}`,
            orderId: order.id,
            seatId: order.seatId,
            tableIndex: order.tableIndex,
            seatIndex: order.seatIndex,
            recipeId: order.recipeId,
            slotIndex: order.slotIndex,
            stage: 'delivered' as const,
            amount: deliveryCash,
            creditedCash: credited.wholeAdded,
            isPerfect: order.isPerfect,
            tempBoostActive: tempBoostMult === 2,
            atSec: nowT,
            cityIndex: ctx.state.cityIndex,
          },
        ];
        ctx.deliveryLog =
          dLog.length > MAX_DELIVERY_LOG
            ? dLog.slice(dLog.length - MAX_DELIVERY_LOG)
            : dLog;

        if (ctx.totalDeliveries === 1) {
          {
            const r = appendEventNoEvict(ctx.pendingAnalytics, {
            id: 'ev_first_service_completed',
            name: 'first_service_completed',
            props: {
              cityIndex: ctx.state.cityIndex,
              activeTimeSec: Math.round(nowT * 100) / 100,
            },
            });
            ctx.pendingAnalytics = r.list;
            ctx.refusedEvents += r.refused;
          }
        }

        // Copper key milestone: 20th real delivery, then every +100
        while (ctx.totalDeliveries >= ctx.nextCopperKeyAtDelivery) {
          ctx.copperKeys += 1;
          ctx.nextCopperKeyAtDelivery += COPPER_KEY_REPEAT_INTERVAL;
        }

        // Tip spawn: every 5th real delivery across cities
        if (ctx.totalDeliveries % TIP_DELIVERY_INTERVAL === 0) {
          const tipId = `tip_${ctx.nextTipSeq}`;
          ctx.nextTipSeq += 1;
          ctx.activeTips.push({
            id: tipId,
            tableIndex: order.tableIndex,
            seatIndex: order.seatIndex,
            amount: order.baseValue * TIP_BASE_VALUE_RATIO,
            spawnedAtSec: nowT,
            expiresAtSec: nowT + TIP_DURATION_SEC,
          });
        }

        // Seat begins eating / customer turnover
        const seat = ctx.seats.find((s) => s.seatId === order.seatId);
        if (seat) {
          seat.status = 'eating';
          seat.orderId = null;
          seat.eatenRecipeId = order.recipeId;
          seat.eatenIsPerfect = order.isPerfect;
          seat.eatingStartedAtSec = nowT;
          seat.eatingEndsAtSec = nowT + durations.turnoverSec * (duringRush ? RUSH_TURNOVER_FACTOR : 1);
        }
      }

    }
    for (const waiter of deliveringWaiters) {
      // Waiter starts empty-handed return
      waiter.status = 'returning';
      waiter.orderId = null;
      waiter.slotIndex = null;
      waiter.stageStartedAtSec = nowT;
      waiter.stageEndsAtSec = nowT + durations.returnSec;
    }

    // 6. Finish cooking chefs -> place on ready shelf
    const finishedChefs = ctx.chefs
      .filter(
        (c) =>
          c.status === 'cooking' &&
          c.stageEndsAtSec !== null &&
          c.stageEndsAtSec <= nowT + EPS,
      )
      .sort((a, b) => {
        const oa = ctx.orders.find((o) => o.id === a.orderId);
        const ob = ctx.orders.find((o) => o.id === b.orderId);
        return (oa?.seq ?? 0) - (ob?.seq ?? 0);
      });

    for (const chef of finishedChefs) {
      const order = ctx.orders.find((o) => o.id === chef.orderId);
      if (order) {
        order.status = 'ready';
        order.chefId = null;
        order.readyAtSec = nowT;
        order.stageStartedAtSec = nowT;
        order.stageEndsAtSec = 0;
      }
      chef.status = 'idle';
      chef.orderId = null;
      chef.slotIndex = null;
      chef.stageStartedAtSec = null;
      chef.stageEndsAtSec = null;
    }

    // 7. Assign idle chefs & waiters
    assignIdleChefs(ctx, nowT, durations.cookSec);
    assignIdleWaiters(ctx, nowT, durations.carrySec);

    // 8. Check Offer Man spawn
    maybeSpawnOfferMan(ctx, nowT, playTimeAtT, wallMsAtT);
  };

  // Process immediate assignments at start of tick
  processAt(t);

  while (t < targetSec - EPS && iter < MAX_STEP_EVENTS) {
    iter += 1;
    const nextT = findNextEventTime(ctx, t, targetSec, playTimeStart, activeStart);
    t = nextT;
    processAt(t);
  }

  return {
    ...state,
    cash: ctx.cash,
    cashLedgerRemainder: ctx.cashLedgerRemainder,
    runLifetimeCash: ctx.runLifetimeCash,
    lifetimeCash: ctx.lifetimeCash,
    totalDeliveries: ctx.totalDeliveries,
    cityDeliveries: ctx.cityDeliveries,
    rngState: ctx.rngState,
    pendingAnalytics: ctx.pendingAnalytics,
    ...(ctx.refusedEvents > 0
      ? {
          m1: {
            ...(state.m1 ?? defaultM1()),
            analyticsDropped:
              (state.m1?.analyticsDropped ?? 0) + ctx.refusedEvents,
          },
        }
      : {}),
    collection:
      ctx.copperKeys !== state.collection.copperKeys ||
      ctx.nextCopperKeyAtDelivery !== state.collection.nextCopperKeyAtDelivery
        ? {
            ...state.collection,
            copperKeys: ctx.copperKeys,
            nextCopperKeyAtDelivery: ctx.nextCopperKeyAtDelivery,
          }
        : state.collection,
    service: {
      ...state.service,
      activeTimeSec: targetSec,
      ...(rush && rushDeliveries ? { rush: { ...rush, deliveries: rush.deliveries + rushDeliveries } } : {}),
      nextRecipeCursor: ctx.nextRecipeCursor,
      nextOrderSeq: ctx.nextOrderSeq,
      nextTipSeq: ctx.nextTipSeq,
      nextOfferSeq: ctx.nextOfferSeq,
      prioritizedOrderId: ctx.prioritizedOrderId,
      seats: ctx.seats,
      chefs: ctx.chefs,
      waiters: ctx.waiters,
      orders: ctx.orders,
      activeTips: ctx.activeTips,
      activeOffer: ctx.activeOffer,
      offerPacing: ctx.offerPacing,
      deliveryLog: ctx.deliveryLog,
      nextDeliverySeq: ctx.nextDeliverySeq,
    },
  };
}

/**
 * Starts service on a fresh save ("Servisi başlat"), immediately placing initial orders
 * for the two seated customers and assigning Chef 0 so first delivery arrives at 4.5s.
 */
export function startServicePure(state: GameState): GameState {
  if (state.service.serviceStarted) {
    return state;
  }

  const seats = state.service.seats.map((s) =>
    s.unlocked ? { ...s, status: 'waiting_food' as const } : s,
  );
  const started: GameState = {
    ...state,
    service: {
      ...state.service,
      serviceStarted: true,
      seats,
    },
  };

  // Zero-dt bootstrap spawns orders & starts chef 0 immediately at activeTimeSec.
  return bootstrapServiceAssignments(started);
}

/** Spawns orders for any unlocked `waiting_food` seat without an order and assigns idle staff. */
export function bootstrapServiceAssignments(state: GameState): GameState {
  if (!state.service.serviceStarted) return state;

  const bonuses = getAggregateBonuses(state);
  const durations = getEffectiveDurations(state.tour, bonuses);
  const t = state.service.activeTimeSec;

  const ctx: WorkingCtx = {
    state,
    seats: state.service.seats.map((s) => ({ ...s })),
    chefs: state.service.chefs.map((c) => ({ ...c })),
    waiters: state.service.waiters.map((w) => ({ ...w })),
    orders: state.service.orders.map((o) => ({ ...o })),
    activeTips: state.service.activeTips.map((tip) => ({ ...tip })),
    activeOffer: state.service.activeOffer
      ? { ...state.service.activeOffer }
      : null,
    offerPacing: { ...state.service.offerPacing },
    nextRecipeCursor: state.service.nextRecipeCursor,
    nextOrderSeq: state.service.nextOrderSeq,
    nextTipSeq: state.service.nextTipSeq,
    nextOfferSeq: state.service.nextOfferSeq,
    prioritizedOrderId: state.service.prioritizedOrderId,
    cash: state.cash,
    cashLedgerRemainder: state.cashLedgerRemainder,
    runLifetimeCash: state.runLifetimeCash,
    lifetimeCash: state.lifetimeCash,
    totalDeliveries: state.totalDeliveries,
    cityDeliveries: state.cityDeliveries,
    copperKeys: state.collection.copperKeys,
    nextCopperKeyAtDelivery: state.collection.nextCopperKeyAtDelivery,
    rngState: state.rngState,
    pendingAnalytics: state.pendingAnalytics,
    offerVisible: false,
    deliveryLog: state.service.deliveryLog ?? [],
    nextDeliverySeq: state.service.nextDeliverySeq ?? 1,
    refusedEvents: 0,
  };

  for (const seat of ctx.seats) {
    if (seat.unlocked && seat.status === 'waiting_food' && seat.orderId === null) {
      spawnOrderForSeat(ctx, seat, t);
    }
  }
  assignIdleChefs(ctx, t, durations.cookSec);
  assignIdleWaiters(ctx, t, durations.carrySec);

  return {
    ...state,
    rngState: ctx.rngState,
    service: {
      ...state.service,
      nextRecipeCursor: ctx.nextRecipeCursor,
      nextOrderSeq: ctx.nextOrderSeq,
      prioritizedOrderId: ctx.prioritizedOrderId,
      seats: ctx.seats,
      chefs: ctx.chefs,
      waiters: ctx.waiters,
      orders: ctx.orders,
    },
  };
}

/** Unlocks the next 2-seat table inside live service state. */
export function addTableToService(state: GameState): GameState {
  const newTableIdx = state.service.tablesOwned;
  if (newTableIdx >= MAX_TABLES) return state;

  const seats = state.service.seats.map((s) =>
    s.tableIndex === newTableIdx
      ? {
          ...s,
          unlocked: true,
          status: state.service.serviceStarted
            ? ('waiting_food' as const)
            : ('waiting_start' as const),
          orderId: null,
          eatingStartedAtSec: null,
          eatingEndsAtSec: null,
        }
      : s,
  );

  const next: GameState = {
    ...state,
    timeWarpUnlocked: state.timeWarpUnlocked || newTableIdx + 1 >= 2,
    service: {
      ...state.service,
      tablesOwned: newTableIdx + 1,
      seats,
    },
  };
  return bootstrapServiceAssignments(next);
}

/** Adds the next shared-kitchen chef into live service state and immediately assigns queued work. */
export function addChefToService(state: GameState): GameState {
  const idx = state.service.chefsOwned;
  if (idx >= MAX_CHEFS) return state;

  const newChef: ChefState = {
    id: `chef_${idx}`,
    index: idx,
    hireOrder: idx + 1,
    status: 'idle',
    orderId: null,
    slotIndex: null,
    stageStartedAtSec: null,
    stageEndsAtSec: null,
  };

  const next: GameState = {
    ...state,
    service: {
      ...state.service,
      chefsOwned: idx + 1,
      chefs: [...state.service.chefs, newChef],
    },
  };
  return bootstrapServiceAssignments(next);
}

/** Adds the next hall waiter into live service state and immediately picks up ready plates. */
export function addWaiterToService(state: GameState): GameState {
  const idx = state.service.waitersOwned;
  if (idx >= MAX_WAITERS) return state;

  const newWaiter: WaiterState = {
    id: `waiter_${idx}`,
    index: idx,
    hireOrder: idx + 1,
    status: 'idle',
    orderId: null,
    tableIndex: null,
    seatIndex: null,
    slotIndex: null,
    stageStartedAtSec: null,
    stageEndsAtSec: null,
  };

  const next: GameState = {
    ...state,
    service: {
      ...state.service,
      waitersOwned: idx + 1,
      waiters: [...state.service.waiters, newWaiter],
    },
  };
  return bootstrapServiceAssignments(next);
}

/** Returns IDs of queued orders currently eligible for "Öne al" (at least 2 queued, excluding head). */
export function getEligiblePriorityOrderIds(state: GameState): string[] {
  const svc = state.service;
  if (svc.prioritizedOrderId !== null) return [];
  if (svc.priorityCooldownEndsAtSec > svc.activeTimeSec + EPS) return [];

  const queued = svc.orders
    .filter((o) => o.status === 'queued')
    .sort((a, b) => a.seq - b.seq);
  if (queued.length < 2) return [];
  return queued.slice(1).map((o) => o.id);
}

/**
 * Marks a queued (non-head) order as the single prioritized order (75).
 * Starts a 15 active-second cooldown and never interrupts cooking orders.
 */
export function prioritizeOrderPure(
  state: GameState,
  orderId: string,
): { nextState: GameState; result: PrioritizeOrderResult } {
  const svc = state.service;
  if (svc.priorityCooldownEndsAtSec > svc.activeTimeSec + EPS) {
    return {
      nextState: state,
      result: {
        ok: false,
        reason: 'cooldown_active',
        cooldownEndsAtSec: svc.priorityCooldownEndsAtSec,
      },
    };
  }
  if (svc.prioritizedOrderId !== null) {
    return {
      nextState: state,
      result: { ok: false, reason: 'already_prioritized' },
    };
  }

  const queued = svc.orders
    .filter((o) => o.status === 'queued')
    .sort((a, b) => a.seq - b.seq);

  if (queued.length < 2) {
    return {
      nextState: state,
      result: { ok: false, reason: 'insufficient_queue' },
    };
  }

  const target = queued.find((o) => o.id === orderId);
  if (!target) {
    return {
      nextState: state,
      result: { ok: false, reason: 'order_not_queued' },
    };
  }
  if (queued[0].id === orderId) {
    return {
      nextState: state,
      result: { ok: false, reason: 'already_head_of_queue' },
    };
  }

  const cooldownEndsAtSec = svc.activeTimeSec + PRIORITY_COOLDOWN_SEC;
  const nextOrders = svc.orders.map((o) =>
    o.id === orderId ? { ...o, isPrioritized: true } : o,
  );
  const event: PendingAnalyticsEvent = {
    id: `ev_priority_${orderId}_${Math.floor(svc.activeTimeSec * 10)}`,
    name: 'order_prioritized',
    props: { orderId, slotIndex: target.slotIndex },
  };

  return {
    nextState: {
      ...state,
      service: {
        ...svc,
        prioritizedOrderId: orderId,
        priorityCooldownEndsAtSec: cooldownEndsAtSec,
        orders: nextOrders,
      },
      ...withOutboxEvent(state, event),
    },
    result: { ok: true, orderId, cooldownEndsAtSec },
  };
}

/**
 * Collects valid, unexpired tips on `tableIndex` matching `tipIds` (75):
 * - Idempotent per tip ID (double-tap / stale callback yields 0).
 * - Credits exact fractional amounts via the cash ledger.
 * - Never increments `totalDeliveries` or affects `R`.
 */
export function collectTipsPure(
  state: GameState,
  tableIndex: number,
  tipIds: string[],
): { nextState: GameState; result: CollectTipsResult } {
  if (tipIds.length === 0) {
    return {
      nextState: state,
      result: {
        collectedCount: 0,
        cashAwarded: 0,
        exactAmount: 0,
        claimedIds: [],
        reason: 'no_valid_tips',
      },
    };
  }

  const svc = state.service;
  const requestedSet = new Set(tipIds);
  const claimedSet = new Set(svc.claimedTipIds);
  const nowT = svc.activeTimeSec;

  const validTips: TipEntity[] = [];
  const remainingTips: TipEntity[] = [];

  for (const tip of svc.activeTips) {
    const expired = tip.expiresAtSec <= nowT + EPS;
    if (expired) {
      continue;
    }
    if (
      tip.tableIndex === tableIndex &&
      requestedSet.has(tip.id) &&
      !claimedSet.has(tip.id)
    ) {
      validTips.push(tip);
    } else {
      remainingTips.push(tip);
    }
  }

  if (validTips.length === 0) {
    return {
      nextState: state,
      result: {
        collectedCount: 0,
        cashAwarded: 0,
        exactAmount: 0,
        claimedIds: [],
        reason: 'no_valid_tips',
      },
    };
  }

  let exactAmount = 0;
  let nextClaimedIds = svc.claimedTipIds;
  const claimedIds: string[] = [];

  for (const tip of validTips) {
    exactAmount += tip.amount;
    claimedIds.push(tip.id);
    nextClaimedIds = appendStringCapped(
      nextClaimedIds,
      tip.id,
      MAX_CLAIMED_TIP_HISTORY,
    );
  }

  const credited = creditCashLedger(
    state.cash,
    state.cashLedgerRemainder,
    exactAmount,
  );
  const event: PendingAnalyticsEvent = {
    id: `ev_tip_${claimedIds.join('_')}`,
    name: 'tip_collected',
    props: {
      tableIndex,
      tipCount: validTips.length,
      cashAwarded: credited.wholeAdded,
    },
  };

  return {
    nextState: {
      ...state,
      cash: credited.cash,
      cashLedgerRemainder: credited.remainder,
      runLifetimeCash: state.runLifetimeCash + credited.wholeAdded,
      lifetimeCash: state.lifetimeCash + credited.wholeAdded,
      service: {
        ...svc,
        activeTips: remainingTips,
        claimedTipIds: nextClaimedIds,
      },
      ...withOutboxEvent(state, event),
    },
    result: {
      collectedCount: validTips.length,
      cashAwarded: credited.wholeAdded,
      exactAmount,
      claimedIds,
    },
  };
}

/**
 * Marks the active Offer Man ad as started (`watching: true`) so expiry during playback won't cancel payout.
 * Allowed only during the first 23 active seconds of the visit, while an ad is ready (or Remove Ads is owned),
 * and (for x2 visitors) while no timed boost is running.
 */
export function beginOfferAdPure(
  state: GameState,
  offerId: string,
  nowMs: number = state.lastActiveAt,
): { nextState: GameState; result: OfferActionResult } {
  const offer = state.service.activeOffer;
  if (!offer) {
    return { nextState: state, result: { ok: false, reason: 'no_active_offer' } };
  }
  if (offer.offerId !== offerId) {
    return { nextState: state, result: { ok: false, reason: 'offer_mismatch' } };
  }
  if (offer.watching) {
    // Idempotent double-tap: already started, no second event or mutation.
    return { nextState: state, result: { ok: true, offerId } };
  }
  if (offer.spawnedAtSec + OFFER_TAPPABLE_SEC <= state.service.activeTimeSec + EPS) {
    return { nextState: state, result: { ok: false, reason: 'offer_expired' } };
  }
  if (!state.offerAdReady && !state.removeAds) {
    return { nextState: state, result: { ok: false, reason: 'ad_not_ready' } };
  }
  const safeNow = Math.max(Number.isFinite(nowMs) ? nowMs : 0, state.lastActiveAt);
  if (offer.rewardKind === 'income_boost_x2' && state.adBoostEndsAt > safeNow) {
    return { nextState: state, result: { ok: false, reason: 'boost_active' } };
  }

  const event: PendingAnalyticsEvent = {
    id: `ev_offer_accept_${offerId}`,
    name: 'offer_man_accepted',
    props: {
      offerId,
      rewardKind: offer.rewardKind ?? 'cash',
      rewardCash: offer.rewardCash,
    },
  };
  return {
    nextState: {
      ...state,
      service: {
        ...state.service,
        activeOffer: { ...offer, watching: true },
      },
      ...withOutboxEvent(state, event),
    },
    result: { ok: true, offerId },
  };
}

/** Cancels an in-progress Offer Man ad without paying (retriable while still within visit window). */
export function cancelOfferAdPure(
  state: GameState,
  offerId: string,
): { nextState: GameState; result: OfferActionResult } {
  const offer = state.service.activeOffer;
  if (!offer || offer.offerId !== offerId) {
    return { nextState: state, result: { ok: false, reason: 'no_active_offer' } };
  }
  const expired = offer.expiresAtSec <= state.service.activeTimeSec + EPS;
  return {
    nextState: {
      ...state,
      service: {
        ...state.service,
        activeOffer: expired ? null : { ...offer, watching: false },
      },
    },
    result: { ok: true, offerId },
  };
}

/** Dismisses the Offer Man ("Geç") without paying. */
export function dismissOfferPure(
  state: GameState,
  offerId: string,
): { nextState: GameState; result: OfferActionResult } {
  const offer = state.service.activeOffer;
  if (!offer || offer.offerId !== offerId) {
    return { nextState: state, result: { ok: false, reason: 'no_active_offer' } };
  }
  const event: PendingAnalyticsEvent = {
    id: `ev_offer_dismiss_${offerId}`,
    name: 'offer_man_dismissed',
    props: { offerId },
  };
  return {
    nextState: {
      ...state,
      service: {
        ...state.service,
        activeOffer: null,
      },
      ...withOutboxEvent(state, event),
    },
    result: { ok: true, offerId },
  };
}

/**
 * Pays the Offer Man reward once per `offerId`, in ONE mutation (reward + claimed id + event).
 * Requires a prior `beginOfferAdPure` (`watching: true`). Legacy offers without `rewardKind` pay cash.
 * `income_boost_x2` offers pay no cash and grant `boostSec` real seconds of x2 income from the safe
 * wall clock `max(nowMs, lastActiveAt)`; they never stack onto, shorten or replace an active boost.
 */
export function claimOfferPure(
  state: GameState,
  offerId: string,
  nowMs: number = state.lastActiveAt,
): { nextState: GameState; result: OfferActionResult } {
  const offer = state.service.activeOffer;
  if (state.service.offerPacing.claimedOfferIds.includes(offerId)) {
    return {
      nextState: state,
      result: { ok: false, reason: 'already_claimed' },
    };
  }
  if (!offer) {
    return { nextState: state, result: { ok: false, reason: 'no_active_offer' } };
  }
  if (offer.offerId !== offerId) {
    return { nextState: state, result: { ok: false, reason: 'offer_mismatch' } };
  }
  if (!offer.watching) {
    return {
      nextState: state,
      result: {
        ok: false,
        reason:
          offer.expiresAtSec <= state.service.activeTimeSec + EPS
            ? 'offer_expired'
            : 'offer_not_started',
      },
    };
  }

  const isBoost = offer.rewardKind === 'income_boost_x2';
  const safeNow = Math.max(Number.isFinite(nowMs) ? nowMs : 0, state.lastActiveAt);
  let boostEndsAt = state.adBoostEndsAt;
  let addedBoostSec = 0;
  if (isBoost) {
    if (state.adBoostEndsAt > safeNow) {
      return { nextState: state, result: { ok: false, reason: 'boost_active' } };
    }
    const requestedSec = Math.min(
      AD_BOOST_ADD_SEC,
      Math.max(0, Math.floor(offer.boostSec ?? AD_BOOST_ADD_SEC)),
    );
    boostEndsAt = Math.min(
      safeNow + requestedSec * 1_000,
      safeNow + AD_BOOST_MAX_SEC * 1_000,
    );
    addedBoostSec = (boostEndsAt - safeNow) / 1_000;
  }

  const cashAwarded = isBoost ? 0 : Math.max(0, Math.floor(offer.rewardCash));
  const nextClaimed = appendStringCapped(
    state.service.offerPacing.claimedOfferIds,
    offerId,
    MAX_CLAIMED_OFFER_HISTORY,
  );
  const event: PendingAnalyticsEvent = {
    id: `ev_offer_claim_${offerId}`,
    name: 'offer_man_claimed',
    props: {
      offerId,
      rewardKind: isBoost ? 'income_boost_x2' : 'cash',
      cashAwarded,
      addedBoostSec,
      bypassedByRemoveAds: state.removeAds,
    },
  };

  return {
    nextState: {
      ...state,
      cash: state.cash + cashAwarded,
      runLifetimeCash: state.runLifetimeCash + cashAwarded,
      lifetimeCash: state.lifetimeCash + cashAwarded,
      adBoostEndsAt: boostEndsAt,
      service: {
        ...state.service,
        activeOffer: null,
        offerPacing: {
          ...state.service.offerPacing,
          claimedOfferIds: nextClaimed,
        },
      },
      ...withOutboxEvent(state, event),
    },
    result: isBoost
      ? { ok: true, offerId, addedBoostSec, boostEndsAt }
      : { ok: true, offerId, cashAwarded },
  };
}
