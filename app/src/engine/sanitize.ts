import { restaurantStage } from '../config/restaurants';
import {
  COLLECTION_ITEM_MAP,
  COLLECTION_SLOTS,
  COPPER_PITY_GUARANTEE_AT,
  MAX_ITEM_COPIES,
} from '../config/collection';
import { DEFAULT_REGION_DECISION } from '../config/content';
import { MASTERY_NODE_ORDER, MAX_MASTERY_POINTS } from '../config/mastery';
import {
  AD_BOOST_ADD_SEC,
  BASE_OFFLINE_CAP_SEC,
  MAX_DIAMOND_OFFLINE_CAP_UPGRADES,
  MAX_OFFLINE_CAP_SEC,
} from '../config/shop';
import {
  COPPER_KEY_FIRST_DELIVERY,
  RUSH_DURATION_SEC,
  installedMachines,
  MAX_CHEFS,
  MAX_RECIPE_LEVEL,
  MAX_TABLES,
  MAX_WAITERS,
  SLOT_INDICES,
} from '../config/world';
import type {
  BuyMode,
  ChefState,
  CityIndex,
  CollectionItemId,
  CrateTxRecord,
  GameState,
  IAPProductId,
  MasteryNodeId,
  OfflineSummary,
  PendingAnalyticsEvent,
  RecipeSlotState,
  RecipeId,
  SeatState,
  ServiceOrder,
  SlotIndex,
  TipEntity,
  TourNumber,
  WaiterState,
} from '../store/types';
import { createInitialGameState, GAME_STATE_VERSION } from './initialState';
import {
  ANALYTICS_HARD_CAP,
  isLegacySavePayload,
  migrateV2RawToV3,
  sanitizeM1State,
} from './migrate';
import { getEffectiveOfflineCapSec } from './offline';
import { DEFAULT_RNG_SEED, normalizeRngSeed } from './rng';
import { createChefs, createSeats, createWaiters, toCalendarDate } from './service';

const VALID_BUY_MODES = new Set<BuyMode>(['x1', 'x10', 'max']);
const VALID_IAP_IDS = new Set<IAPProductId>([
  'starter_pack',
  'diamonds_small',
  'diamonds_medium',
  'diamonds_large',
  'remove_ads',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toSafeNonNegNumber(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

function toSafeNonNegInt(value: unknown, fallback: number, max?: number): number {
  const num = Math.floor(toSafeNonNegNumber(value, fallback));
  return max !== undefined ? Math.min(num, max) : num;
}

function toSafeTimestamp(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return value;
}

function toSafeStringArray(value: unknown, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out.length > maxLen ? out.slice(out.length - maxLen) : out;
}

function toSafeTrueMap(raw: unknown): Record<string, true> {
  const out: Record<string, true> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (v === true && k.length > 0) {
      out[k] = true;
    }
  }
  return out;
}

function sanitizePendingAnalytics(raw: unknown): PendingAnalyticsEvent[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PendingAnalyticsEvent[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || item.id.length === 0 || seen.has(item.id)) {
      continue;
    }
    if (typeof item.name !== 'string' || item.name.length === 0) continue;
    const cleanProps: PendingAnalyticsEvent['props'] = {};
    if (isRecord(item.props)) {
      for (const [k, v] of Object.entries(item.props)) {
        if (
          typeof v === 'string' ||
          typeof v === 'boolean' ||
          v === null ||
          v === undefined ||
          (typeof v === 'number' && Number.isFinite(v))
        ) {
          cleanProps[k] = v;
        }
      }
    }
    seen.add(item.id);
    out.push({ id: item.id, name: item.name, props: cleanProps });
  }
  return out.length > ANALYTICS_HARD_CAP ? out.slice(0, ANALYTICS_HARD_CAP) : out;
}

function sanitizeOfflineSummary(
  raw: unknown,
  effectiveCapSec: number,
  fallbackNowMs: number,
): OfflineSummary | null {
  if (!isRecord(raw)) return null;
  const baseEarned = toSafeNonNegNumber(raw.baseEarned, 0);
  if (baseEarned <= 0) return null;
  const adBonusCash = toSafeNonNegNumber(raw.adBonusCash, baseEarned);
  const capSec = Math.min(
    MAX_OFFLINE_CAP_SEC,
    Math.max(BASE_OFFLINE_CAP_SEC, toSafeNonNegNumber(raw.capSec, effectiveCapSec)),
  );
  const elapsedSec = toSafeNonNegNumber(raw.elapsedSec, 0);
  const creditedSec = Math.min(
    capSec,
    toSafeNonNegNumber(raw.creditedSec, Math.min(elapsedSec, capSec)),
  );
  const calculatedAt = toSafeTimestamp(raw.calculatedAt, fallbackNowMs);
  const claimId =
    typeof raw.claimId === 'string' && raw.claimId.length > 0
      ? raw.claimId
      : `offline_migrated_${Math.floor(calculatedAt)}`;

  return {
    claimId,
    elapsedSec,
    creditedSec,
    capSec,
    wasCapped: Boolean(raw.wasCapped) || elapsedSec >= capSec,
    baseEarned,
    adBonusCash,
    calculatedAt,
    adDoubledAvailable:
      typeof raw.adDoubledAvailable === 'boolean' ? raw.adDoubledAvailable : true,
  };
}

function sanitizeOrders(raw: unknown, cityIndex: CityIndex): ServiceOrder[] {
  if (!Array.isArray(raw)) return [];
  const out: ServiceOrder[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || item.id.length === 0) continue;
    const slotIndex = toSafeNonNegInt(item.slotIndex, 0, 5) as SlotIndex;
    const status =
      item.status === 'queued' ||
      item.status === 'cooking' ||
      item.status === 'ready' ||
      item.status === 'carrying'
        ? item.status
        : 'queued';
    const baseValue = toSafeNonNegNumber(item.baseValue, 5);
    const isPerfect = Boolean(item.isPerfect);
    const deliveryValueBeforeTempBoost = toSafeNonNegNumber(
      item.deliveryValueBeforeTempBoost,
      baseValue * (isPerfect ? 3 : 1),
    );
    out.push({
      id: item.id,
      seq: toSafeNonNegInt(item.seq, 1),
      tableIndex: toSafeNonNegInt(item.tableIndex, 0, MAX_TABLES - 1),
      seatIndex: toSafeNonNegInt(item.seatIndex, 0, 1),
      seatId:
        typeof item.seatId === 'string' && item.seatId.length > 0
          ? item.seatId
          : `t${toSafeNonNegInt(item.tableIndex, 0, MAX_TABLES - 1)}_s${toSafeNonNegInt(item.seatIndex, 0, 1)}`,
      slotIndex,
      recipeId: `${cityIndex}:${slotIndex}`,
      status,
      createdAtSec: toSafeNonNegNumber(item.createdAtSec, 0),
      stageStartedAtSec: toSafeNonNegNumber(item.stageStartedAtSec, 0),
      stageEndsAtSec: toSafeNonNegNumber(item.stageEndsAtSec, 0),
      readyAtSec:
        typeof item.readyAtSec === 'number' && Number.isFinite(item.readyAtSec)
          ? item.readyAtSec
          : null,
      chefId: typeof item.chefId === 'string' ? item.chefId : null,
      waiterId: typeof item.waiterId === 'string' ? item.waiterId : null,
      baseValue,
      isPerfect,
      deliveryValueBeforeTempBoost,
      isPrioritized: Boolean(item.isPrioritized),
    });
  }
  return out;
}

function sanitizeTips(raw: unknown): TipEntity[] {
  if (!Array.isArray(raw)) return [];
  const out: TipEntity[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || item.id.length === 0) continue;
    const amount = toSafeNonNegNumber(item.amount, 0);
    if (amount <= 0) continue;
    out.push({
      id: item.id,
      tableIndex: toSafeNonNegInt(item.tableIndex, 0, MAX_TABLES - 1),
      seatIndex: toSafeNonNegInt(item.seatIndex, 0, 1),
      amount,
      spawnedAtSec: toSafeNonNegNumber(item.spawnedAtSec, 0),
      expiresAtSec: toSafeNonNegNumber(item.expiresAtSec, 0),
    });
  }
  return out;
}

function sanitizeCrateTxs(raw: unknown): CrateTxRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: CrateTxRecord[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.transactionId !== 'string' || item.transactionId.length === 0) {
      continue;
    }
    const itemId = item.itemId as CollectionItemId;
    if (!COLLECTION_ITEM_MAP[itemId]) continue;
    out.push({
      transactionId: item.transactionId,
      crateType: item.crateType === 'cini' ? 'cini' : 'copper',
      payment: item.payment === 'diamonds' ? 'diamonds' : 'key',
      price: toSafeNonNegInt(item.price, 1),
      pityBefore: toSafeNonNegInt(item.pityBefore, 0, COPPER_PITY_GUARANTEE_AT),
      pityAfter: toSafeNonNegInt(item.pityAfter, 0, COPPER_PITY_GUARANTEE_AT),
      guaranteed: Boolean(item.guaranteed),
      itemId,
      rarity:
        item.rarity === 'epic' || item.rarity === 'rare' ? item.rarity : 'common',
      duplicateOutcome:
        item.duplicateOutcome === 'upgraded' ||
        item.duplicateOutcome === 'converted_diamond'
          ? item.duplicateOutcome
          : 'unlocked',
      diamondsAwarded: toSafeNonNegInt(item.diamondsAwarded, 0),
      copiesAfter: toSafeNonNegInt(item.copiesAfter, 1, MAX_ITEM_COPIES),
    });
  }
  return out.length > 50 ? out.slice(out.length - 50) : out;
}

function sanitizeDeliveryLog(rawSvc: Record<string, unknown>): {
  deliveryLog?: NonNullable<GameState['service']['deliveryLog']>;
  nextDeliverySeq?: number;
} {
  type Log = NonNullable<GameState['service']['deliveryLog']>;
  const out: { deliveryLog?: Log; nextDeliverySeq?: number } = {};
  if (Array.isArray(rawSvc.deliveryLog)) {
    const log: Log = [];
    for (const d of rawSvc.deliveryLog) {
      if (
        isRecord(d) &&
        typeof d.deliveryId === 'string' &&
        typeof d.orderId === 'string' &&
        typeof d.seatId === 'string' &&
        typeof d.recipeId === 'string' &&
        typeof d.seq === 'number' &&
        Number.isFinite(d.seq) &&
        typeof d.amount === 'number' &&
        Number.isFinite(d.amount)
      ) {
        log.push({
          seq: Math.max(0, Math.floor(d.seq)),
          deliveryId: d.deliveryId,
          orderId: d.orderId,
          seatId: d.seatId,
          tableIndex: toSafeNonNegInt(d.tableIndex, 0, 3),
          seatIndex: toSafeNonNegInt(d.seatIndex, 0, 1),
          recipeId: d.recipeId as Log[number]['recipeId'],
          slotIndex: toSafeNonNegInt(d.slotIndex, 0, 5) as Log[number]['slotIndex'],
          stage: 'delivered',
          amount: d.amount,
          creditedCash: toSafeNonNegNumber(d.creditedCash, 0),
          isPerfect: d.isPerfect === true,
          tempBoostActive: d.tempBoostActive === true,
          atSec: toSafeNonNegNumber(d.atSec, 0),
          cityIndex: toSafeNonNegInt(d.cityIndex, 0, 5) as CityIndex,
        });
      }
    }
    out.deliveryLog = log.slice(-16);
  }
  if (rawSvc.nextDeliverySeq !== undefined) {
    const maxSeq = (out.deliveryLog ?? []).reduce((m, d) => Math.max(m, d.seq), 0);
    out.nextDeliverySeq = Math.max(1, maxSeq + 1, toSafeNonNegInt(rawSvc.nextDeliverySeq, 1));
  }
  return out;
}

/**
 * Unified save sanitizer & migration entry point:
 * - Legacy v1/v2 payloads are deterministically migrated via `migrateV2RawToV3`.
 * - v3 payloads are sanitized in-place (NaN/Infinity/negatives/bounds cleaned) and
 *   strictly idempotent when re-invoked.
 */
export function sanitizeGameState(
  raw: unknown,
  nowMs: number = Date.now(),
): GameState {
  const safeNow = toSafeTimestamp(nowMs, Date.now());
  const base = createInitialGameState(safeNow);

  if (!isRecord(raw)) {
    return base;
  }

  if (isLegacySavePayload(raw)) {
    return migrateV2RawToV3(raw, safeNow);
  }

  const tour: TourNumber = raw.tour === 2 ? 2 : 1;
  const cityIndex = toSafeNonNegInt(raw.cityIndex, 0, 5) as CityIndex;
  const totalTravels = toSafeNonNegInt(raw.totalTravels, 0);

  const cash = Math.floor(toSafeNonNegNumber(raw.cash, 0));
  const rawRem = toSafeNonNegNumber(raw.cashLedgerRemainder, 0);
  const cashLedgerRemainder = rawRem >= 1 ? rawRem - Math.floor(rawRem) : rawRem;
  const runLifetimeCash = Math.max(
    cash,
    Math.floor(toSafeNonNegNumber(raw.runLifetimeCash, cash)),
  );
  const lifetimeCash = Math.max(
    runLifetimeCash,
    Math.floor(toSafeNonNegNumber(raw.lifetimeCash, runLifetimeCash)),
  );
  const diamonds = toSafeNonNegInt(raw.diamonds, 0);
  const claimedFame = toSafeNonNegInt(raw.claimedFame, 0);

  // Recipes (6 slots)
  const rawRecipes = Array.isArray(raw.recipes) ? raw.recipes : [];
  const recipes = SLOT_INDICES.map((slotIndex): RecipeSlotState => {
    const rr = isRecord(rawRecipes[slotIndex]) ? rawRecipes[slotIndex] : {};
    const defaultLevel = slotIndex === 0 ? 1 : 0;
    const level = Math.max(
      defaultLevel,
      toSafeNonNegInt(rr.level, defaultLevel, MAX_RECIPE_LEVEL),
    );
    const valueFloor =
      slotIndex === 0 ? 0 : toSafeNonNegNumber(rr.valueFloor, 0);
    const machines = typeof rr.machines === 'number' ? installedMachines({level, machines: rr.machines}) : undefined;
    return { slotIndex, level, valueFloor, ...(machines !== undefined ? { machines } : {}) };
  }) as unknown as GameState['recipes'];

  // Service state
  const rawSvc = isRecord(raw.service) ? raw.service : {};
  const tablesOwned = Math.max(
    1,
    toSafeNonNegInt(rawSvc.tablesOwned, 1, MAX_TABLES),
  );
  const chefsOwned = Math.max(
    1,
    toSafeNonNegInt(rawSvc.chefsOwned, 1, MAX_CHEFS),
  );
  const waitersOwned = Math.max(
    1,
    toSafeNonNegInt(rawSvc.waitersOwned, 1, MAX_WAITERS),
  );
  const serviceStarted = Boolean(rawSvc.serviceStarted);
  const activeTimeSec = toSafeNonNegNumber(rawSvc.activeTimeSec, 0);

  const rawRush = isRecord(rawSvc.rush) ? rawSvc.rush : null;
  const rushEnd = toSafeNonNegNumber(rawRush?.endsAtSec, 0);
  const rush = serviceStarted && rushEnd > 0 && rushEnd <= activeTimeSec + RUSH_DURATION_SEC
    ? { endsAtSec: rushEnd, deliveries: toSafeNonNegInt(rawRush?.deliveries, 0) }
    : undefined;
  const defaultSeats = createSeats(tablesOwned, serviceStarted);
  const rawSeats = Array.isArray(rawSvc.seats) ? rawSvc.seats : [];
  const seats: SeatState[] = defaultSeats.map((def, idx) => {
    const rs = isRecord(rawSeats[idx]) ? rawSeats[idx] : null;
    if (!rs) return def;
    const status =
      !def.unlocked
        ? 'locked'
        : rs.status === 'waiting_start' ||
            rs.status === 'waiting_food' ||
            rs.status === 'eating'
          ? rs.status
          : def.status;
    return {
      seatId: def.seatId,
      tableIndex: def.tableIndex,
      seatIndex: def.seatIndex,
      unlocked: def.unlocked,
      status,
      orderId: typeof rs.orderId === 'string' ? rs.orderId : null,
      customerSeed: toSafeNonNegInt(rs.customerSeed, def.customerSeed),
      eatingStartedAtSec:
        typeof rs.eatingStartedAtSec === 'number' &&
        Number.isFinite(rs.eatingStartedAtSec)
          ? rs.eatingStartedAtSec
          : null,
      eatingEndsAtSec:
        typeof rs.eatingEndsAtSec === 'number' &&
        Number.isFinite(rs.eatingEndsAtSec)
          ? rs.eatingEndsAtSec
          : null,
      eatenRecipeId:
        typeof rs.eatenRecipeId === 'string' &&
        /^[0-5]:[0-5]$/.test(rs.eatenRecipeId)
          ? (rs.eatenRecipeId as RecipeId)
          : null,
      eatenIsPerfect: rs.eatenIsPerfect === true,
    };
  });

  const defaultChefs = createChefs(chefsOwned);
  const rawChefs = Array.isArray(rawSvc.chefs) ? rawSvc.chefs : [];
  const chefs: ChefState[] = defaultChefs.map((def, idx) => {
    const rc = isRecord(rawChefs[idx]) ? rawChefs[idx] : null;
    if (!rc) return def;
    return {
      id: def.id,
      index: def.index,
      hireOrder: def.hireOrder,
      status: rc.status === 'cooking' ? 'cooking' : 'idle',
      orderId: typeof rc.orderId === 'string' ? rc.orderId : null,
      slotIndex:
        typeof rc.slotIndex === 'number' &&
        Number.isInteger(rc.slotIndex) &&
        rc.slotIndex >= 0 &&
        rc.slotIndex <= 5
          ? (rc.slotIndex as SlotIndex)
          : null,
      stageStartedAtSec:
        typeof rc.stageStartedAtSec === 'number' &&
        Number.isFinite(rc.stageStartedAtSec)
          ? rc.stageStartedAtSec
          : null,
      stageEndsAtSec:
        typeof rc.stageEndsAtSec === 'number' &&
        Number.isFinite(rc.stageEndsAtSec)
          ? rc.stageEndsAtSec
          : null,
    };
  });

  const defaultWaiters = createWaiters(waitersOwned);
  const rawWaiters = Array.isArray(rawSvc.waiters) ? rawSvc.waiters : [];
  const waiters: WaiterState[] = defaultWaiters.map((def, idx) => {
    const rw = isRecord(rawWaiters[idx]) ? rawWaiters[idx] : null;
    if (!rw) return def;
    return {
      id: def.id,
      index: def.index,
      hireOrder: def.hireOrder,
      status:
        rw.status === 'carrying' || rw.status === 'returning'
          ? rw.status
          : 'idle',
      orderId: typeof rw.orderId === 'string' ? rw.orderId : null,
      tableIndex:
        typeof rw.tableIndex === 'number' &&
        Number.isInteger(rw.tableIndex) &&
        rw.tableIndex >= 0 &&
        rw.tableIndex < MAX_TABLES
          ? rw.tableIndex
          : null,
      seatIndex:
        typeof rw.seatIndex === 'number' &&
        (rw.seatIndex === 0 || rw.seatIndex === 1)
          ? rw.seatIndex
          : null,
      slotIndex:
        typeof rw.slotIndex === 'number' &&
        Number.isInteger(rw.slotIndex) &&
        rw.slotIndex >= 0 &&
        rw.slotIndex <= 5
          ? (rw.slotIndex as SlotIndex)
          : null,
      stageStartedAtSec:
        typeof rw.stageStartedAtSec === 'number' &&
        Number.isFinite(rw.stageStartedAtSec)
          ? rw.stageStartedAtSec
          : null,
      stageEndsAtSec:
        typeof rw.stageEndsAtSec === 'number' &&
        Number.isFinite(rw.stageEndsAtSec)
          ? rw.stageEndsAtSec
          : null,
    };
  });

  const orders = sanitizeOrders(rawSvc.orders, cityIndex);
  const activeTips = sanitizeTips(rawSvc.activeTips);
  const claimedTipIds = toSafeStringArray(rawSvc.claimedTipIds, 100);

  const rawOffer = isRecord(rawSvc.activeOffer) ? rawSvc.activeOffer : null;
  const rawOfferIsBoost = rawOffer?.rewardKind === 'income_boost_x2';
  const rawOfferCash = rawOffer ? toSafeNonNegInt(rawOffer.rewardCash, 0) : 0;
  const activeOffer =
    rawOffer &&
    typeof rawOffer.offerId === 'string' &&
    rawOffer.offerId.length > 0 &&
    (rawOfferIsBoost || rawOfferCash > 0)
      ? rawOfferIsBoost
        ? {
            offerId: rawOffer.offerId,
            rewardKind: 'income_boost_x2' as const,
            boostSec: AD_BOOST_ADD_SEC,
            rewardCash: 0,
            spawnedAtSec: toSafeNonNegNumber(rawOffer.spawnedAtSec, 0),
            expiresAtSec: toSafeNonNegNumber(rawOffer.expiresAtSec, 0),
            watching: false, // transient playback flag resets safely on hydrate
          }
        : {
            offerId: rawOffer.offerId,
            rewardKind: 'cash' as const,
            rewardCash: rawOfferCash,
            spawnedAtSec: toSafeNonNegNumber(rawOffer.spawnedAtSec, 0),
            expiresAtSec: toSafeNonNegNumber(rawOffer.expiresAtSec, 0),
            watching: false, // transient playback flag resets safely on hydrate
          }
      : null;

  const firstLaunchAt = toSafeTimestamp(raw.firstLaunchAt, safeNow);
  const lastActiveAt = toSafeTimestamp(raw.lastActiveAt, safeNow);
  const lastWallClockAt = toSafeTimestamp(raw.lastWallClockAt, lastActiveAt);

  const rawPacing = isRecord(rawSvc.offerPacing) ? rawSvc.offerPacing : {};
  const offerPacing = {
    lastShownAtSec:
      typeof rawPacing.lastShownAtSec === 'number' &&
      Number.isFinite(rawPacing.lastShownAtSec) &&
      rawPacing.lastShownAtSec >= 0
        ? rawPacing.lastShownAtSec
        : null,
    lastBoostShownAtSec:
      typeof rawPacing.lastBoostShownAtSec === 'number' &&
      Number.isFinite(rawPacing.lastBoostShownAtSec) &&
      rawPacing.lastBoostShownAtSec >= 0
        ? rawPacing.lastBoostShownAtSec
        : null,
    sessionShows: toSafeNonNegInt(rawPacing.sessionShows, 0, 3),
    dailyDate:
      typeof rawPacing.dailyDate === 'string' && rawPacing.dailyDate.length === 10
        ? rawPacing.dailyDate
        : toCalendarDate(lastActiveAt),
    dailyShows: toSafeNonNegInt(rawPacing.dailyShows, 0, 6),
    claimedOfferIds: toSafeStringArray(rawPacing.claimedOfferIds, 50),
  };

  // Mastery
  const rawMastery = isRecord(raw.mastery) ? raw.mastery : {};
  const rawNodes = isRecord(rawMastery.nodes) ? rawMastery.nodes : {};
  const nodes = {} as Record<MasteryNodeId, number>;
  for (const id of MASTERY_NODE_ORDER) {
    nodes[id] = toSafeNonNegInt(rawNodes[id], 0, 3);
  }
  const mastery = {
    availablePoints: toSafeNonNegInt(
      rawMastery.availablePoints,
      0,
      MAX_MASTERY_POINTS,
    ),
    totalPointsEarned: toSafeNonNegInt(
      rawMastery.totalPointsEarned,
      0,
      MAX_MASTERY_POINTS,
    ),
    nodes,
    awardedRecipeKeys: toSafeTrueMap(rawMastery.awardedRecipeKeys),
    resetUsedKeys: toSafeTrueMap(rawMastery.resetUsedKeys),
  };

  // Collection
  const rawCol = isRecord(raw.collection) ? raw.collection : {};
  const ownedItems: GameState['collection']['ownedItems'] = {};
  if (isRecord(rawCol.ownedItems)) {
    for (const [id, val] of Object.entries(rawCol.ownedItems)) {
      if (COLLECTION_ITEM_MAP[id as CollectionItemId] && isRecord(val)) {
        const copies = toSafeNonNegInt(val.copies, 0, MAX_ITEM_COPIES);
        if (copies > 0) {
          ownedItems[id as CollectionItemId] = { copies };
        }
      }
    }
  }
  const rawEq = isRecord(rawCol.equipped) ? rawCol.equipped : {};
  const equipped: GameState['collection']['equipped'] = {
    hat: null,
    apron: null,
    shoes: null,
    pet: null,
  };
  for (const slot of COLLECTION_SLOTS) {
    const candidate = rawEq[slot];
    if (
      typeof candidate === 'string' &&
      COLLECTION_ITEM_MAP[candidate as CollectionItemId]?.slot === slot &&
      (ownedItems[candidate as CollectionItemId]?.copies ?? 0) > 0
    ) {
      equipped[slot] = candidate as CollectionItemId;
    }
  }
  const collection = {
    copperKeys: toSafeNonNegInt(rawCol.copperKeys, 0),
    ciniKeys: toSafeNonNegInt(rawCol.ciniKeys, 0),
    copperPityCount: toSafeNonNegInt(
      rawCol.copperPityCount,
      0,
      COPPER_PITY_GUARANTEE_AT,
    ),
    nextCopperKeyAtDelivery: Math.max(
      COPPER_KEY_FIRST_DELIVERY,
      toSafeNonNegInt(rawCol.nextCopperKeyAtDelivery, COPPER_KEY_FIRST_DELIVERY),
    ),
    ciniKeyAwardedKeys: toSafeTrueMap(rawCol.ciniKeyAwardedKeys),
    ownedItems,
    equipped,
    recentCrateTxs: sanitizeCrateTxs(rawCol.recentCrateTxs),
  };

  const diamondOfflineCapUpgrades = toSafeNonNegInt(
    raw.diamondOfflineCapUpgrades,
    0,
    MAX_DIAMOND_OFFLINE_CAP_UPGRADES,
  );
  const firstTravelCapGranted = Boolean(
    raw.firstTravelCapGranted ?? raw.fameOfflineCapUnlocked,
  );

  const rawQuests = isRecord(raw.quests) ? raw.quests : {};
  const quests = {
    currentQuestIndex: toSafeNonNegInt(rawQuests.currentQuestIndex, 0),
    completedQuestIds: toSafeStringArray(rawQuests.completedQuestIds, 500),
    reachedQuestIds: toSafeStringArray(rawQuests.reachedQuestIds, 500),
    repeatablePrestigeRewardsClaimed: toSafeNonNegInt(
      rawQuests.repeatablePrestigeRewardsClaimed,
      0,
    ),
    totalTaps: toSafeNonNegInt(rawQuests.totalTaps, 0),
  };

  const rawStarter = isRecord(raw.starterPack) ? raw.starterPack : {};
  const starterOffered = Boolean(rawStarter.offered);
  const starterPack = {
    offered: starterOffered,
    offeredAt:
      starterOffered &&
      typeof rawStarter.offeredAt === 'number' &&
      Number.isFinite(rawStarter.offeredAt) &&
      rawStarter.offeredAt > 0
        ? rawStarter.offeredAt
        : null,
    expiresAt:
      starterOffered &&
      typeof rawStarter.expiresAt === 'number' &&
      Number.isFinite(rawStarter.expiresAt) &&
      rawStarter.expiresAt > 0
        ? rawStarter.expiresAt
        : null,
    purchased: Boolean(rawStarter.purchased),
    modalVisible: false,
  };

  const purchasedProducts: Partial<Record<IAPProductId, number>> = {};
  if (isRecord(raw.purchasedProducts)) {
    for (const [k, v] of Object.entries(raw.purchasedProducts)) {
      if (VALID_IAP_IDS.has(k as IAPProductId)) {
        const count = toSafeNonNegInt(v, 0);
        if (count > 0) purchasedProducts[k as IAPProductId] = count;
      }
    }
  }

  const buyMode: BuyMode =
    typeof raw.buyMode === 'string' && VALID_BUY_MODES.has(raw.buyMode as BuyMode)
      ? (raw.buyMode as BuyMode)
      : 'x1';

  const totalPlayTimeSec = toSafeNonNegNumber(raw.totalPlayTimeSec, 0);
  const stalledSec = toSafeNonNegNumber(raw.stalledSec, 0);
  const lastInteractionAtSec =
    typeof raw.lastInteractionAtSec === 'number' &&
    Number.isFinite(raw.lastInteractionAtSec) &&
    raw.lastInteractionAtSec >= 0
      ? Math.min(raw.lastInteractionAtSec, totalPlayTimeSec)
      : null;

  const claimedOfflineIds = toSafeStringArray(raw.claimedOfflineIds, 50);
  const processedTransactionIds = toSafeStringArray(
    raw.processedTransactionIds,
    100,
  );
  const pendingAnalytics = sanitizePendingAnalytics(raw.pendingAnalytics);

  const sanitized: GameState = {
    version: GAME_STATE_VERSION,
    tour,
    cityIndex,
    restaurantSize: restaurantStage(cityIndex,
      typeof raw.restaurantSize === 'number' && !recipes.some(r => r.level > 0 && r.slotIndex >= Number(raw.restaurantSize))
        ? raw.restaurantSize : 6).count,
    totalTravels,
    cash,
    cashLedgerRemainder,
    runLifetimeCash,
    lifetimeCash,
    diamonds,
    claimedFame,
    recipes,
    service: {
      activeTimeSec,
      ...(rush ? { rush } : {}),
      serviceStarted,
      tablesOwned,
      chefsOwned,
      waitersOwned,
      nextRecipeCursor: toSafeNonNegInt(rawSvc.nextRecipeCursor, 0),
      nextOrderSeq: Math.max(1, toSafeNonNegInt(rawSvc.nextOrderSeq, 1)),
      nextTipSeq: Math.max(1, toSafeNonNegInt(rawSvc.nextTipSeq, 1)),
      nextOfferSeq: Math.max(1, toSafeNonNegInt(rawSvc.nextOfferSeq, 1)),
      prioritizedOrderId:
        typeof rawSvc.prioritizedOrderId === 'string' &&
        orders.some(
          (o) => o.id === rawSvc.prioritizedOrderId && o.status === 'queued',
        )
          ? rawSvc.prioritizedOrderId
          : null,
      priorityCooldownEndsAtSec: toSafeNonNegNumber(
        rawSvc.priorityCooldownEndsAtSec,
        0,
      ),
      seats,
      chefs,
      waiters,
      orders,
      activeTips,
      claimedTipIds,
      activeOffer,
      offerPacing,
      ...sanitizeDeliveryLog(rawSvc),
    },
    totalDeliveries: toSafeNonNegInt(raw.totalDeliveries, 0),
    cityDeliveries: toSafeNonNegInt(raw.cityDeliveries, 0),
    mastery,
    collection,
    rngState: normalizeRngSeed(
      typeof raw.rngState === 'number' ? raw.rngState : DEFAULT_RNG_SEED,
    ),
    timeWarpUnlocked:
      Boolean(raw.timeWarpUnlocked) || tablesOwned >= 2 || totalTravels >= 1,
    adBoostEndsAt: toSafeNonNegNumber(raw.adBoostEndsAt, 0),
    offlineCapSec: BASE_OFFLINE_CAP_SEC,
    diamondOfflineCapUpgrades,
    firstTravelCapGranted,
    pendingOffline: null,
    claimedOfflineIds,
    quests,
    starterPack,
    removeAds: Boolean(raw.removeAds),
    permanentX2: Boolean(raw.permanentX2),
    purchasedProducts,
    processedTransactionIds,
    pendingAnalytics,
    m1: sanitizeM1State(raw.m1),
    buyMode,
    totalPlayTimeSec,
    stalledSec,
    lastInteractionAtSec,
    lastActiveAt,
    lastWallClockAt,
    clockAnomalyCount: toSafeNonNegInt(raw.clockAnomalyCount, 0),
    firstLaunchAt,
    offerAdReady: true,
    regionDecision: { ...DEFAULT_REGION_DECISION },
    saveError: null,
    loadError: null,
  };

  sanitized.offlineCapSec = getEffectiveOfflineCapSec(sanitized);

  const pending = sanitizeOfflineSummary(
    raw.pendingOffline,
    sanitized.offlineCapSec,
    lastActiveAt,
  );
  if (pending && !claimedOfflineIds.includes(pending.claimId)) {
    sanitized.pendingOffline = pending;
  }

  return sanitized;
}
