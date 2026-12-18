/**
 * M1 Save Migration Engine: v1 / v2 -> v3 (`GAME_STATE_VERSION = 3`).
 *
 * Implements every binding guarantee from 73 M1, 75, and 79:
 * - Normalizes v1 -> v2 before applying v2 -> v3.
 * - Closes missing offline gap up to migration time ONCE using v2 formulas (never pulls `lastActiveAt` backwards).
 * - Refunds documented v2 level costs above 25 AND purchased local v2 upgrades FIRST, then caps levels at 25.
 * - Maps legacy 6 businesses 1:1 to slots 0..5, building `valueFloor` in slot order from prior open slots' average V (slot 0 = 0).
 * - Converts each hired v2 manager sequentially into +waiter, +chef, +table (repeating triple, capped at 4 each).
 * - Preserves `cityIndex` (0..5) intact — never resets or moves legacy advanced saves back to İstanbul.
 * - Preserves `claimedFame` frozen (`1 + 0.15 * claimedFame`), grants 6 mastery points per prior travel + 1 per current maxed stand (capped at 36), marks past completions WITHOUT granting retroactive crates.
 * - Strictly idempotent: migrating an already-v3 save (double migration across all 6 indices) produces the exact same state.
 */

import { BUSINESS_MAP, BUSINESS_ORDER, MILESTONES } from '../config/businesses';
import { MAX_MASTERY_POINTS } from '../config/mastery';
import {
  BASE_OFFLINE_CAP_SEC,
  MAX_DIAMOND_OFFLINE_CAP_UPGRADES,
  MAX_OFFLINE_CAP_SEC,
  MIN_OFFLINE_MODAL_SEC,
  OFFLINE_CAP_STEP_SEC,
} from '../config/shop';
import { FAME_MULTIPLIER_PER_POINT, UPGRADE_MAP, UPGRADES } from '../config/upgrades';
import {
  MAX_CHEFS,
  MAX_RECIPE_LEVEL,
  MAX_TABLES,
  MAX_WAITERS,
  SLOT_INDICES,
} from '../config/world';
import type {
  BusinessConfig,
  BusinessId,
  BuyMode,
  CityIndex,
  GameState,
  IAPProductId,
  LegacyV2BusinessState,
  M1PersistedState,
  OfflineSummary,
  PendingAnalyticsEvent,
  RecipeSlotState,
} from '../store/types';
import { getCiniKeyAwardKey } from './collection';
import { getRecipeEffectiveValue, getRecipeFormulaValue } from './economy';
import { createInitialGameState, GAME_STATE_VERSION } from './initialState';
import { getMasteryRecipeAwardKey } from './mastery';
import { getEffectiveOfflineCapSec } from './offline';
import {
  bootstrapServiceAssignments,
  createInitialServiceState,
  toCalendarDate,
} from './service';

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

/** Normal outbox capacity. Non-critical events beyond this are refused, never evicting older ones. */
export const ANALYTICS_SOFT_CAP = 100;
/** Reserve for critical events (migration, transaction-bound). The oldest event is never dropped. */
export const ANALYTICS_HARD_CAP = 200;
export const TX_LOG_CAP = 100;
export const OFFER_QUEUE_CAP = 10;

export function createDefaultM1State(): M1PersistedState {
  return { txLog: [], lastCrate: null, offerQueue: [], offerQueueSeq: 1, analyticsDropped: 0 };
}

/**
 * Appends to the durable outbox WITHOUT ever evicting the oldest event (96 §3). Duplicates by id are
 * ignored. Past the soft cap only `critical` events enter, up to the hard cap; anything refused is
 * counted in `dropped` so the loss is visible rather than silent.
 */
export function appendOutboxEvent(
  list: PendingAnalyticsEvent[],
  event: PendingAnalyticsEvent,
  critical: boolean,
): { list: PendingAnalyticsEvent[]; dropped: number } {
  if (list.some((e) => e.id === event.id)) return { list, dropped: 0 };
  const cap = critical ? ANALYTICS_HARD_CAP : ANALYTICS_SOFT_CAP;
  if (list.length >= cap) return { list, dropped: 1 };
  return { list: [...list, event], dropped: 0 };
}

/** Defensive, idempotent normalization of the persisted `m1` block (unknown / missing -> defaults). */
export function sanitizeM1State(raw: unknown): M1PersistedState {
  const out = createDefaultM1State();
  if (!isRecord(raw)) return out;
  const seen = new Set<string>();
  if (Array.isArray(raw.txLog)) {
    for (const t of raw.txLog) {
      if (!isRecord(t) || typeof t.id !== 'string' || t.id.length === 0 || seen.has(t.id)) continue;
      seen.add(t.id);
      out.txLog.push({
        id: t.id,
        kind: typeof t.kind === 'string' ? (t.kind as M1PersistedState['txLog'][number]['kind']) : 'custom',
        eventIds: Array.isArray(t.eventIds)
          ? t.eventIds.filter((e): e is string => typeof e === 'string').slice(0, 20)
          : [],
        atSec: toSafeNonNegNumber(t.atSec, 0),
        cashDelta: typeof t.cashDelta === 'number' && Number.isFinite(t.cashDelta) ? t.cashDelta : 0,
        diamondDelta:
          typeof t.diamondDelta === 'number' && Number.isFinite(t.diamondDelta) ? t.diamondDelta : 0,
      });
    }
    if (out.txLog.length > TX_LOG_CAP) out.txLog = out.txLog.slice(out.txLog.length - TX_LOG_CAP);
  }
  if (
    isRecord(raw.lastCrate) &&
    typeof raw.lastCrate.txId === 'string' &&
    isRecord(raw.lastCrate.record) &&
    typeof raw.lastCrate.record.transactionId === 'string'
  ) {
    out.lastCrate = {
      txId: raw.lastCrate.txId,
      record: raw.lastCrate.record as unknown as NonNullable<M1PersistedState['lastCrate']>['record'],
      consumed: raw.lastCrate.consumed === true,
    };
  }
  if (Array.isArray(raw.offerQueue)) {
    const ids = new Set<string>();
    for (const e of raw.offerQueue) {
      if (!isRecord(e) || typeof e.offerId !== 'string' || ids.has(e.offerId)) continue;
      ids.add(e.offerId);
      out.offerQueue.push({
        offerId: e.offerId,
        seq: toSafeNonNegInt(e.seq, out.offerQueue.length + 1),
        queuedAtSec: toSafeNonNegNumber(e.queuedAtSec, 0),
      });
    }
    out.offerQueue.sort((a, b) => a.seq - b.seq);
    if (out.offerQueue.length > OFFER_QUEUE_CAP) out.offerQueue = out.offerQueue.slice(0, OFFER_QUEUE_CAP);
  }
  const maxSeq = out.offerQueue.reduce((m, e) => Math.max(m, e.seq), 0);
  out.offerQueueSeq = Math.max(toSafeNonNegInt(raw.offerQueueSeq, 1), maxSeq + 1, 1);
  out.analyticsDropped = toSafeNonNegInt(raw.analyticsDropped, 0);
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

// ---------------------------------------------------------------------------
// Legacy v2 Formula Helpers (strictly for v2 -> v3 refunds & gap closure)
// ---------------------------------------------------------------------------

/** Exact documented v2 bulk upgrade cost from `fromLevel` for `count` levels. */
export function getV2BulkUpgradeCost(
  config: BusinessConfig,
  fromLevel: number,
  count: number,
): number {
  if (count <= 0) return 0;
  const r = config.costGrowth;
  const firstTerm = config.baseCost * Math.pow(r, fromLevel);
  if (!Number.isFinite(firstTerm)) return 0;
  const total = firstTerm * ((Math.pow(r, count) - 1) / (r - 1));
  return Number.isFinite(total) && total > 0 ? total : 0;
}

function getV2MilestoneMultipliers(level: number): {
  revenueMultiplier: number;
  speedDivisor: number;
} {
  let revenueMultiplier = 1;
  let speedDivisor = 1;
  for (const m of MILESTONES) {
    if (level >= m.level) {
      if (m.revenueMultiplier) revenueMultiplier *= m.revenueMultiplier;
      if (m.speedDivisor) speedDivisor *= m.speedDivisor;
    }
  }
  return { revenueMultiplier, speedDivisor };
}

function getV2UnboostedAutoCPS(
  businesses: Record<BusinessId, LegacyV2BusinessState>,
  purchasedUpgrades: Record<string, boolean>,
  claimedFame: number,
  permanentX2: boolean,
): number {
  let globalMult = 1 + Math.max(0, claimedFame) * FAME_MULTIPLIER_PER_POINT;
  for (const upg of UPGRADES) {
    if (upg.targetBusinessId === 'all' && purchasedUpgrades[upg.id]) {
      globalMult *= upg.multiplier;
    }
  }
  if (permanentX2) globalMult *= 2;

  let totalCps = 0;
  for (const id of BUSINESS_ORDER) {
    const biz = businesses[id];
    if (!biz || biz.level <= 0 || !biz.managerHired) continue;
    const cfg = BUSINESS_MAP[id];
    const { revenueMultiplier, speedDivisor } = getV2MilestoneMultipliers(biz.level);
    let bizUpgMult = 1;
    for (const upg of UPGRADES) {
      if (upg.targetBusinessId === id && purchasedUpgrades[upg.id]) {
        bizUpgMult *= upg.multiplier;
      }
    }
    const cycleSec = cfg.baseTimeSec / speedDivisor;
    if (cycleSec <= 0) continue;
    const rev = cfg.baseRevenue * biz.level * revenueMultiplier * bizUpgMult * globalMult;
    if (Number.isFinite(rev)) {
      totalCps += rev / cycleSec;
    }
  }
  return totalCps;
}

function computeV2OfflineBreakdown(
  baseCps: number,
  adBoostEndsAt: number,
  startMs: number,
  creditedSec: number,
): { baseEarned: number; adBonusCash: number } {
  if (baseCps <= 0 || creditedSec <= 0) {
    return { baseEarned: 0, adBonusCash: 0 };
  }
  const endMs = startMs + creditedSec * 1_000;
  const boostedMs =
    adBoostEndsAt > startMs
      ? Math.max(0, Math.min(adBoostEndsAt, endMs) - startMs)
      : 0;
  const boostedSec = boostedMs / 1_000;
  const normalSec = Math.max(0, creditedSec - boostedSec);
  return {
    baseEarned: baseCps * 2 * boostedSec + baseCps * normalSec,
    adBonusCash: baseCps * creditedSec,
  };
}

// ---------------------------------------------------------------------------
// v1/v2 -> v3 Pure Migration
// ---------------------------------------------------------------------------

/** Detects whether a raw persisted payload is a legacy v1/v2 save needing migration. */
export function isLegacySavePayload(raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  const ver = typeof raw.version === 'number' ? raw.version : 0;
  if (ver >= GAME_STATE_VERSION && Array.isArray(raw.recipes)) {
    return false;
  }
  return 'businesses' in raw || ver < GAME_STATE_VERSION;
}

/**
 * Purely migrates a normalized v1/v2 save object into a valid v3 `GameState`.
 * Guaranteed deterministic & safe on all 6 city indices (`0..5`).
 */
export function migrateV2RawToV3(
  raw: Record<string, unknown>,
  nowMs: number = Date.now(),
): GameState {
  const safeNow = toSafeTimestamp(nowMs, Date.now());
  const base = createInitialGameState(safeNow);

  const cityIndex = toSafeNonNegInt(raw.cityIndex, 0, 5) as CityIndex;
  const totalPrestiges = toSafeNonNegInt(raw.totalPrestiges, 0);
  const claimedFame = toSafeNonNegInt(raw.claimedFame, 0);
  const diamonds = toSafeNonNegInt(raw.diamonds, 0);
  let cash = toSafeNonNegNumber(raw.cash, 0);
  let runLifetimeCash = Math.max(cash, toSafeNonNegNumber(raw.runLifetimeCash, cash));
  let lifetimeCash = Math.max(
    runLifetimeCash,
    toSafeNonNegNumber(raw.lifetimeCash, runLifetimeCash),
  );

  // 1. Parse legacy v2 businesses (v1 -> v2 normalization included)
  const rawBusinesses = isRecord(raw.businesses) ? raw.businesses : {};
  const v2Businesses = {} as Record<BusinessId, LegacyV2BusinessState>;
  for (const id of BUSINESS_ORDER) {
    const cfg = BUSINESS_MAP[id];
    const rb = isRecord(rawBusinesses[id]) ? rawBusinesses[id] : {};
    const defaultLevel = cfg.startsUnlocked ? 1 : 0;
    const level = Math.max(defaultLevel, toSafeNonNegInt(rb.level, defaultLevel));
    const managerHired = level > 0 && Boolean(rb.managerHired);
    v2Businesses[id] = {
      id,
      level,
      managerHired,
      isProducing: level > 0 && (managerHired || Boolean(rb.isProducing)),
      progressMs: level > 0 ? toSafeNonNegNumber(rb.progressMs, 0) : 0,
    };
  }

  // 2. Parse legacy v2 purchased upgrades
  const purchasedUpgrades: Record<string, boolean> = {};
  if (isRecord(raw.purchasedUpgrades)) {
    for (const [k, v] of Object.entries(raw.purchasedUpgrades)) {
      if (UPGRADE_MAP[k] && v === true) {
        purchasedUpgrades[k] = true;
      }
    }
  }

  const diamondOfflineCapUpgrades = toSafeNonNegInt(
    raw.diamondOfflineCapUpgrades,
    0,
    MAX_DIAMOND_OFFLINE_CAP_UPGRADES,
  );
  // 73 M1: "İlk geçiş hakkını iki kez ekleme."
  const firstTravelCapGranted =
    Boolean(raw.fameOfflineCapUnlocked) || totalPrestiges >= 1;
  const effectiveCapSec = Math.min(
    MAX_OFFLINE_CAP_SEC,
    BASE_OFFLINE_CAP_SEC +
      diamondOfflineCapUpgrades * OFFLINE_CAP_STEP_SEC +
      (firstTravelCapGranted ? OFFLINE_CAP_STEP_SEC : 0),
  );

  const adBoostEndsAt = toSafeNonNegNumber(raw.adBoostEndsAt, 0);
  const permanentX2 = Boolean(raw.permanentX2);
  const removeAds = Boolean(raw.removeAds);
  const firstLaunchAt = toSafeTimestamp(raw.firstLaunchAt, safeNow);
  const rawLastActiveAt = toSafeTimestamp(raw.lastActiveAt, safeNow);
  const lastWallClockAt = toSafeTimestamp(raw.lastWallClockAt, rawLastActiveAt);
  const claimedOfflineIds = toSafeStringArray(raw.claimedOfflineIds, 50);

  let pendingOffline = sanitizeOfflineSummary(
    raw.pendingOffline,
    effectiveCapSec,
    rawLastActiveAt,
  );
  if (pendingOffline && claimedOfflineIds.includes(pendingOffline.claimId)) {
    pendingOffline = null;
  }

  // 3. Close missing offline gap up to migration time ONCE using v2 formulas (73 M1)
  // Clock never moves backwards (`lastActiveAt = max(rawLastActiveAt, safeNow)`).
  let migratedLastActiveAt = rawLastActiveAt;
  if (safeNow > rawLastActiveAt) {
    const v2BaseCps = getV2UnboostedAutoCPS(
      v2Businesses,
      purchasedUpgrades,
      claimedFame,
      permanentX2,
    );
    const gapSec = (safeNow - rawLastActiveAt) / 1_000;
    if (pendingOffline !== null) {
      const capSec = Math.max(pendingOffline.capSec, effectiveCapSec);
      const remainingCap = Math.max(0, capSec - pendingOffline.creditedSec);
      const addedCredited = Math.min(gapSec, remainingCap);
      const added = computeV2OfflineBreakdown(
        v2BaseCps,
        adBoostEndsAt,
        rawLastActiveAt,
        addedCredited,
      );
      // 73 M1: pending claimId, amount, used time, cap and claim history stay UNCHANGED.
      // The missing interval is closed once, within the remaining cap, as a direct v2-formula credit.
      if (added.baseEarned > 0) {
        cash += added.baseEarned;
        runLifetimeCash += added.baseEarned;
        lifetimeCash += added.baseEarned;
      }
    } else if (gapSec >= MIN_OFFLINE_MODAL_SEC && v2BaseCps > 0) {
      const creditedSec = Math.min(gapSec, effectiveCapSec);
      const earned = computeV2OfflineBreakdown(
        v2BaseCps,
        adBoostEndsAt,
        rawLastActiveAt,
        creditedSec,
      );
      if (earned.baseEarned > 0) {
        pendingOffline = {
          claimId: `offline_v2mig_${Math.floor(rawLastActiveAt)}_${Math.floor(safeNow)}`,
          elapsedSec: gapSec,
          creditedSec,
          capSec: effectiveCapSec,
          wasCapped: gapSec >= effectiveCapSec,
          baseEarned: earned.baseEarned,
          adBonusCash: earned.adBonusCash,
          calculatedAt: safeNow,
          adDoubledAvailable: true,
        };
      }
    } else if (gapSec > 0 && v2BaseCps > 0) {
      const silent = computeV2OfflineBreakdown(
        v2BaseCps,
        adBoostEndsAt,
        rawLastActiveAt,
        gapSec,
      ).baseEarned;
      if (silent > 0) {
        cash += silent;
        runLifetimeCash += silent;
        lifetimeCash += silent;
      }
    }
    migratedLastActiveAt = safeNow;
  }

  // 4. Refunds FIRST using v2 prices (73 M1 & 75), THEN cap levels at 25
  let totalRefundCash = 0;
  for (const id of BUSINESS_ORDER) {
    const biz = v2Businesses[id];
    if (biz.level > MAX_RECIPE_LEVEL) {
      totalRefundCash += getV2BulkUpgradeCost(
        BUSINESS_MAP[id],
        MAX_RECIPE_LEVEL,
        biz.level - MAX_RECIPE_LEVEL,
      );
    }
  }
  for (const [upgId, bought] of Object.entries(purchasedUpgrades)) {
    if (bought && UPGRADE_MAP[upgId]) {
      totalRefundCash += UPGRADE_MAP[upgId].cost;
    }
  }
  cash += totalRefundCash;

  // 5. Map 6 slots 1:1, cap at 25, and compute `valueFloor` in slot order from prior open slots' average V
  const recipeSlots: RecipeSlotState[] = [];
  const openEffectiveVs: number[] = [];
  for (const slotIndex of SLOT_INDICES) {
    const legacyId = BUSINESS_ORDER[slotIndex];
    const oldLevel = v2Businesses[legacyId].level;
    const cappedLevel =
      slotIndex === 0
        ? Math.max(1, Math.min(MAX_RECIPE_LEVEL, oldLevel))
        : Math.min(MAX_RECIPE_LEVEL, oldLevel);

    let valueFloor = 0;
    if (slotIndex > 0 && cappedLevel > 0 && openEffectiveVs.length > 0) {
      const sum = openEffectiveVs.reduce((acc, v) => acc + v, 0);
      valueFloor = sum / openEffectiveVs.length;
    }

    const slotState: RecipeSlotState = {
      slotIndex,
      level: cappedLevel,
      valueFloor,
    };
    recipeSlots.push(slotState);

    if (cappedLevel > 0) {
      const effV = Math.max(
        getRecipeFormulaValue(slotIndex, cappedLevel),
        valueFloor,
      );
      openEffectiveVs.push(effV);
    }
  }

  // 6. Manager conversion: each manager sequentially adds +waiter, +chef, +table (repeating triple)
  let hiredManagers = 0;
  for (const id of BUSINESS_ORDER) {
    if (v2Businesses[id].managerHired) hiredManagers += 1;
  }
  let waitersOwned = 1;
  let chefsOwned = 1;
  let tablesOwned = 1;
  for (let i = 0; i < hiredManagers; i++) {
    const mod = i % 3;
    if (mod === 0) {
      waitersOwned = Math.min(MAX_WAITERS, waitersOwned + 1);
    } else if (mod === 1) {
      chefsOwned = Math.min(MAX_CHEFS, chefsOwned + 1);
    } else {
      tablesOwned = Math.min(MAX_TABLES, tablesOwned + 1);
    }
  }
  const timeWarpUnlocked =
    hiredManagers >= 1 || totalPrestiges >= 1 || tablesOwned >= 2;

  // 7. Mastery points & past completions (6 per prior prestige + 1 per current level-25 slot, max 36; NO retroactive crates!)
  const awardedRecipeKeys: Record<string, true> = {};
  const ciniKeyAwardedKeys: Record<string, true> = {};
  let masteryEarned = 0;

  const priorFullCities = Math.min(6, totalPrestiges);
  for (let c = 0; c < priorFullCities; c++) {
    ciniKeyAwardedKeys[getCiniKeyAwardKey(1, c)] = true;
    for (const s of SLOT_INDICES) {
      const key = getMasteryRecipeAwardKey(c as CityIndex, s);
      if (!awardedRecipeKeys[key] && masteryEarned < MAX_MASTERY_POINTS) {
        awardedRecipeKeys[key] = true;
        masteryEarned += 1;
      }
    }
  }

  // Mark past cities up to cityIndex as completed (no retroactive crates)
  for (let c = 0; c < cityIndex; c++) {
    ciniKeyAwardedKeys[getCiniKeyAwardKey(1, c)] = true;
  }

  // Grant 1 point for each currently maxed recipe in active city (if not already marked)
  let currentMaxedCount = 0;
  for (const slot of recipeSlots) {
    if (slot.level >= MAX_RECIPE_LEVEL) {
      currentMaxedCount += 1;
      const key = getMasteryRecipeAwardKey(cityIndex, slot.slotIndex);
      if (!awardedRecipeKeys[key] && masteryEarned < MAX_MASTERY_POINTS) {
        awardedRecipeKeys[key] = true;
        masteryEarned += 1;
      }
    }
  }
  if (currentMaxedCount === 6) {
    ciniKeyAwardedKeys[getCiniKeyAwardKey(1, cityIndex)] = true;
  }

  // 8. Preserve quests, starter pack, IAPs, analytics, play time
  const rawQuests = isRecord(raw.quests) ? raw.quests : {};
  const totalTaps = toSafeNonNegInt(rawQuests.totalTaps, 0);
  const quests = {
    currentQuestIndex: toSafeNonNegInt(rawQuests.currentQuestIndex, 0),
    completedQuestIds: toSafeStringArray(rawQuests.completedQuestIds, 500),
    reachedQuestIds: toSafeStringArray(rawQuests.reachedQuestIds, 500),
    repeatablePrestigeRewardsClaimed: toSafeNonNegInt(
      rawQuests.repeatablePrestigeRewardsClaimed,
      0,
    ),
    totalTaps,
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

  const processedTransactionIds = toSafeStringArray(
    raw.processedTransactionIds,
    100,
  );
  const existingAnalytics = sanitizePendingAnalytics(raw.pendingAnalytics);
  const migEvent: PendingAnalyticsEvent = {
    id: `ev_mig_v2_v3_c${cityIndex}_${Math.floor(firstLaunchAt)}`,
    name: 'migration_v2_to_v3_completed',
    props: {
      fromVersion: typeof raw.version === 'number' ? raw.version : 1,
      cityIndex,
      refundCash: Math.floor(totalRefundCash),
      masteryGranted: masteryEarned,
      hiredManagersConverted: hiredManagers,
    },
  };
  const pendingAnalytics = appendOutboxEvent(existingAnalytics, migEvent, true).list;

  // Split fractional cash into whole cash + ledger remainder
  const wholeCash = Math.floor(cash);
  const cashLedgerRemainder = Math.max(0, cash - wholeCash);

  const hasPriorProgress =
    totalPlayTimeSec > 0 ||
    totalTaps > 0 ||
    hiredManagers > 0 ||
    totalPrestiges > 0 ||
    lifetimeCash > 0;

  const service = createInitialServiceState({
    tablesOwned,
    chefsOwned,
    waitersOwned,
    serviceStarted: hasPriorProgress,
    activeTimeSec: totalPlayTimeSec,
    dailyDate: toCalendarDate(migratedLastActiveAt),
  });

  const migrated: GameState = {
    ...base,
    version: GAME_STATE_VERSION,
    tour: 1,
    cityIndex,
    restaurantSize: 6,
    totalTravels: totalPrestiges,
    cash: wholeCash,
    cashLedgerRemainder,
    runLifetimeCash: Math.floor(runLifetimeCash),
    lifetimeCash: Math.floor(lifetimeCash),
    diamonds,
    claimedFame,
    recipes: recipeSlots as unknown as GameState['recipes'],
    service,
    totalDeliveries: totalTaps,
    cityDeliveries: 0,
    mastery: {
      ...base.mastery,
      availablePoints: masteryEarned,
      totalPointsEarned: masteryEarned,
      awardedRecipeKeys,
      resetUsedKeys: {},
    },
    collection: {
      ...base.collection,
      ciniKeyAwardedKeys,
    },
    timeWarpUnlocked,
    adBoostEndsAt,
    offlineCapSec: effectiveCapSec,
    diamondOfflineCapUpgrades,
    firstTravelCapGranted,
    pendingOffline,
    claimedOfflineIds,
    quests,
    starterPack,
    removeAds,
    permanentX2,
    purchasedProducts,
    processedTransactionIds,
    pendingAnalytics,
    m1: sanitizeM1State(raw.m1),
    buyMode,
    totalPlayTimeSec,
    stalledSec,
    lastInteractionAtSec,
    lastActiveAt: migratedLastActiveAt,
    lastWallClockAt,
    clockAnomalyCount: toSafeNonNegInt(raw.clockAnomalyCount, 0),
    firstLaunchAt,
  };

  migrated.offlineCapSec = getEffectiveOfflineCapSec(migrated);

  // Validate effective values sanity & bootstrap assignments if service already started
  for (const r of migrated.recipes) {
    void getRecipeEffectiveValue(r);
  }
  return hasPriorProgress ? bootstrapServiceAssignments(migrated) : migrated;
}

/**
 * Validates that a candidate v3 `GameState` satisfies core structural & numeric invariants
 * before committing migrated bytes to AsyncStorage (73 M1).
 */
export function validateV3State(state: GameState): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (state.version !== GAME_STATE_VERSION) {
    errors.push(`Invalid version: ${state.version}`);
  }
  if (state.tour !== 1 && state.tour !== 2) {
    errors.push(`Invalid tour: ${String(state.tour)}`);
  }
  if (
    !Number.isInteger(state.cityIndex) ||
    state.cityIndex < 0 ||
    state.cityIndex > 5
  ) {
    errors.push(`Invalid cityIndex: ${String(state.cityIndex)}`);
  }
  if (!Number.isFinite(state.cash) || state.cash < 0) {
    errors.push(`Invalid cash: ${state.cash}`);
  }
  if (
    !Number.isFinite(state.cashLedgerRemainder) ||
    state.cashLedgerRemainder < 0 ||
    state.cashLedgerRemainder >= 1
  ) {
    errors.push(`Invalid cashLedgerRemainder: ${state.cashLedgerRemainder}`);
  }
  if (!Array.isArray(state.recipes) || state.recipes.length !== 6) {
    errors.push('Invalid recipes length');
  } else {
    for (let i = 0; i < 6; i++) {
      const r = state.recipes[i];
      if (r.slotIndex !== i) errors.push(`Recipe slotIndex mismatch at ${i}`);
      if (r.level < 0 || r.level > MAX_RECIPE_LEVEL) {
        errors.push(`Recipe level out of bounds at ${i}: ${r.level}`);
      }
      if (i === 0 && r.level < 1) {
        errors.push('Slot 0 must be at least level 1');
      }
    }
  }
  if (
    state.service.tablesOwned < 1 ||
    state.service.tablesOwned > MAX_TABLES ||
    state.service.chefsOwned < 1 ||
    state.service.chefsOwned > MAX_CHEFS ||
    state.service.waitersOwned < 1 ||
    state.service.waitersOwned > MAX_WAITERS
  ) {
    errors.push('Service capacity counts out of bounds');
  }
  if (state.service.seats.length !== MAX_TABLES * 2) {
    errors.push('Seats length must be 8');
  }
  if (
    state.collection.copperPityCount < 0 ||
    state.collection.copperPityCount > 29
  ) {
    errors.push(`copperPityCount out of bounds: ${state.collection.copperPityCount}`);
  }
  if (
    state.mastery.totalPointsEarned < 0 ||
    state.mastery.totalPointsEarned > MAX_MASTERY_POINTS
  ) {
    errors.push(`mastery totalPointsEarned out of bounds: ${state.mastery.totalPointsEarned}`);
  }

  return { valid: errors.length === 0, errors };
}
