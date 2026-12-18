import { SELF_PICKUP_SEC } from '../config/restaurants';
import {
  BASE_OFFLINE_CAP_SEC,
  DIAMOND_SHOP_ITEMS,
  DIAMOND_SHOP_MAP,
  MAX_DIAMOND_OFFLINE_CAP_UPGRADES,
  MAX_OFFLINE_CAP_SEC,
  OFFLINE_CAP_STEP_SEC,
} from '../config/shop';
import {
  BASE_CARRY_SEC,
  BASE_COOK_SEC,
  BASE_RETURN_SEC,
  BASE_TURNOVER_SEC,
  CHEF_BASE_COSTS,
  CITY_PRICE_ESCALATION,
  LEGACY_FAME_MULTIPLIER_PER_POINT,
  MAX_CHEFS,
  MAX_PERFECT_CHANCE,
  MAX_RECIPE_LEVEL,
  MAX_TABLES,
  MAX_WAITERS,
  RECIPE_LEVEL_COST_BASE_MULT,
  RECIPE_LEVEL_COST_GROWTH,
  RECIPE_LEVEL_VALUE_SLOPE,
  SEATS_PER_TABLE,
  installedMachines,
  SLOT_BASE_UNLOCK_COSTS,
  SLOT_BASE_VALUES,
  SLOT_INDICES,
  TABLE_BASE_COSTS,
  TOUR_2_PRICE_MULTIPLIER,
  TOUR_2_WORK_DURATION_MULTIPLIER,
  UNLOCK_PREREQUISITE_LEVEL,
  WAITER_BASE_COSTS,
} from '../config/world';
import type {
  AggregateBonuses,
  BottleneckKind,
  BuyMode,
  CanDiamondSpendResult,
  CityIndex,
  DiamondItemId,
  EffectiveDurations,
  GameState,
  RecipeBuyPreview,
  RecipeSlotState,
  RevenueEstimate,
  SlotIndex,
  TourNumber,
} from '../store/types';
import { getCollectionBonuses } from './collection';
import { getMasteryBonuses } from './mastery';

const SAFE_COST_LIMIT = Number.MAX_VALUE / 2;

export const BOTTLENECK_LABELS: Readonly<Record<BottleneckKind, string>> = {
  chef: 'Şef yetersiz',
  waiter: 'Garson yetersiz',
  table: 'Koltuk yetersiz',
};

/** Validates that a cash cost is a finite positive number below overflow threshold. */
export function isValidFiniteCost(cost: number): boolean {
  return Number.isFinite(cost) && cost > 0 && cost < SAFE_COST_LIMIT;
}

/**
 * Combined local price multiplier: `1.25^cityIndex * (tour === 2 ? 2 : 1)`.
 * Per 75: "İkinci turda tüm yerel fiyatlar 1,25^cityIndex üzerine ×2 ... Son fiyatı bir kez yukarı yuvarla."
 */
export function getCityTourPriceMultiplier(
  cityIndex: CityIndex,
  tour: TourNumber,
): number {
  const cityMult = Math.pow(CITY_PRICE_ESCALATION, cityIndex);
  return tour >= 2 ? cityMult * TOUR_2_PRICE_MULTIPLIER : cityMult;
}

/** Unlock cash cost for a recipe slot (slot 0 is always 0 / free). Rounded up once. */
export function getRecipeUnlockCost(
  slotIndex: SlotIndex,
  cityIndex: CityIndex,
  tour: TourNumber,
): number {
  const base = SLOT_BASE_UNLOCK_COSTS[slotIndex];
  if (base <= 0) return 0;
  return Math.ceil(base * getCityTourPriceMultiplier(cityIndex, tour));
}

/**
 * Single level upgrade cost from `level` to `level + 1` (`1 <= level < 25`).
 * Formula (73 + 75): `ceil(6 * B * G^(L - 1) (G = RECIPE_LEVEL_COST_GROWTH) * 1.25^c * (tour === 2 ? 2 : 1))`.
 */
export function getRecipeLevelCost(
  slotIndex: SlotIndex,
  currentLevel: number,
  cityIndex: CityIndex,
  tour: TourNumber,
): number {
  if (
    !Number.isFinite(currentLevel) ||
    currentLevel < 1 ||
    currentLevel >= MAX_RECIPE_LEVEL
  ) {
    return Number.POSITIVE_INFINITY;
  }
  const B = SLOT_BASE_VALUES[slotIndex];
  const raw =
    RECIPE_LEVEL_COST_BASE_MULT *
    B *
    Math.pow(RECIPE_LEVEL_COST_GROWTH, currentLevel - 1) *
    getCityTourPriceMultiplier(cityIndex, tour);
  const rounded = Math.ceil(raw);
  return isValidFiniteCost(rounded) ? rounded : Number.POSITIVE_INFINITY;
}

/** Sum of rounded per-step upgrade costs for buying `count` levels starting at `currentLevel` (capped at 25). */
export function getRecipeBulkCost(
  slotIndex: SlotIndex,
  currentLevel: number,
  count: number,
  cityIndex: CityIndex,
  tour: TourNumber,
): number {
  const safeCount = Math.min(
    Math.max(0, Math.floor(count)),
    Math.max(0, MAX_RECIPE_LEVEL - Math.floor(currentLevel)),
  );
  if (safeCount <= 0) return 0;
  let total = 0;
  for (let i = 0; i < safeCount; i++) {
    const step = getRecipeLevelCost(slotIndex, currentLevel + i, cityIndex, tour);
    if (!isValidFiniteCost(step)) return Number.POSITIVE_INFINITY;
    total += step;
  }
  return isValidFiniteCost(total) ? total : Number.POSITIVE_INFINITY;
}

/** Cash cost to purchase the next table (`tablesOwned` -> `tablesOwned + 1`), or `Infinity` if at max (4). */
export function getTableCost(
  tablesOwned: number,
  cityIndex: CityIndex,
  tour: TourNumber,
): number {
  if (tablesOwned < 1 || tablesOwned >= MAX_TABLES) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.ceil(
    TABLE_BASE_COSTS[tablesOwned] * getCityTourPriceMultiplier(cityIndex, tour),
  );
}

/** Cash cost to hire the next chef (`chefsOwned` -> `chefsOwned + 1`), or `Infinity` if at max (4). */
export function getChefCost(
  chefsOwned: number,
  cityIndex: CityIndex,
  tour: TourNumber,
): number {
  if (chefsOwned < 1 || chefsOwned >= MAX_CHEFS) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.ceil(
    CHEF_BASE_COSTS[chefsOwned] * getCityTourPriceMultiplier(cityIndex, tour),
  );
}

/** Cash cost to hire the next waiter (`waitersOwned` -> `waitersOwned + 1`), or `Infinity` if at max (4). */
export function getWaiterCost(
  waitersOwned: number,
  cityIndex: CityIndex,
  tour: TourNumber,
): number {
  if (waitersOwned < 1 || waitersOwned >= MAX_WAITERS) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.ceil(
    WAITER_BASE_COSTS[waitersOwned] * getCityTourPriceMultiplier(cityIndex, tour),
  );
}

/** Threshold multiplier for recipe level `L` (73 §1): 1–9 -> 1, 10–24 -> 2, 25 -> 3. */
export function getRecipeThresholdMultiplier(level: number): number {
  if (level >= MAX_RECIPE_LEVEL) return 3;
  if (level >= UNLOCK_PREREQUISITE_LEVEL) return 2;
  return 1;
}

/** Formula plate value `V_formula = B * [1 + 0.15 * (L - 1)] * threshold(L)` before floor. */
export function getRecipeFormulaValue(slotIndex: SlotIndex, level: number): number {
  if (!Number.isFinite(level) || level <= 0) return 0;
  const clamped = Math.min(MAX_RECIPE_LEVEL, Math.floor(level));
  const B = SLOT_BASE_VALUES[slotIndex];
  return (
    B *
    (1 + RECIPE_LEVEL_VALUE_SLOPE * (clamped - 1)) *
    getRecipeThresholdMultiplier(clamped)
  );
}

/** Effective plate value `V = max(V_formula, valueFloor)` (0 when locked). */
export function getRecipeEffectiveValue(slot: RecipeSlotState): number {
  if (slot.level <= 0) return 0;
  const formula = getRecipeFormulaValue(slot.slotIndex, slot.level);
  return Math.max(formula, slot.valueFloor);
}

/** Average effective plate value across all currently unlocked recipes. */
export function getAveragePlateValue(
  recipes: readonly RecipeSlotState[],
): number {
  let sum = 0;
  let openCount = 0;
  for (const r of recipes) {
    if (r.level > 0) {
      sum += getRecipeEffectiveValue(r);
      openCount += 1;
    }
  }
  return openCount > 0 ? sum / openCount : 0;
}

/** Returns whether slot `slotIndex` satisfies the prerequisite (slot 0 always true; slot s > 0 needs slot s-1 >= 10). */
export function isRecipeUnlockPrerequisiteMet(
  recipes: readonly RecipeSlotState[],
  slotIndex: SlotIndex,
): boolean {
  if (slotIndex === 0) return true;
  return recipes[slotIndex - 1].level >= UNLOCK_PREREQUISITE_LEVEL;
}

/** Computes the UI/engine buy preview for unlocking or upgrading a recipe slot (always capped at level 25). */
export function getRecipeBuyPreview(
  state: Pick<GameState, 'cash' | 'cityIndex' | 'tour' | 'recipes' | 'restaurantSize'>,
  slotIndex: SlotIndex,
  mode: BuyMode,
): RecipeBuyPreview {
  const slot = state.recipes[slotIndex];
  const recipeId = `${state.cityIndex}:${slotIndex}` as const;
  const safeCash = Number.isFinite(state.cash) && state.cash > 0 ? state.cash : 0;
  const currentV = getRecipeEffectiveValue(slot);
  const prerequisiteMet = slotIndex < (state.restaurantSize ?? 6) && isRecipeUnlockPrerequisiteMet(state.recipes, slotIndex);
  const prerequisiteSlotIndex =
    slotIndex > 0 ? ((slotIndex - 1) as SlotIndex) : null;

  if (slot.level >= MAX_RECIPE_LEVEL) {
    return {
      slotIndex,
      recipeId,
      count: 0,
      cost: 0,
      isUnlock: false,
      isMaxed: true,
      prerequisiteMet: true,
      prerequisiteSlotIndex,
      canAfford: false,
      currentLevel: MAX_RECIPE_LEVEL,
      nextLevel: MAX_RECIPE_LEVEL,
      currentV,
      nextV: currentV,
      deltaV: 0,
    };
  }

  // Locked -> unlock (0 -> 1)
  if (slot.level <= 0) {
    const cost = getRecipeUnlockCost(slotIndex, state.cityIndex, state.tour);
    const unlockFloor = getAveragePlateValue(state.recipes);
    const nextV = Math.max(getRecipeFormulaValue(slotIndex, 1), unlockFloor);
    return {
      slotIndex,
      recipeId,
      count: 1,
      cost,
      isUnlock: true,
      isMaxed: false,
      prerequisiteMet,
      prerequisiteSlotIndex,
      canAfford: prerequisiteMet && (cost === 0 || (isValidFiniteCost(cost) && safeCash >= cost)),
      currentLevel: 0,
      nextLevel: 1,
      currentV: 0,
      nextV,
      deltaV: nextV,
    };
  }

  const remaining = MAX_RECIPE_LEVEL - slot.level;
  let count = 0;
  let cost = 0;

  if (mode === 'x1') {
    count = 1;
    cost = getRecipeLevelCost(slotIndex, slot.level, state.cityIndex, state.tour);
  } else if (mode === 'x10') {
    count = Math.min(10, remaining);
    cost = getRecipeBulkCost(
      slotIndex,
      slot.level,
      count,
      state.cityIndex,
      state.tour,
    );
  } else {
    // mode === 'max' (capped at 25)
    let accCost = 0;
    let affordableCount = 0;
    for (let i = 0; i < remaining; i++) {
      const step = getRecipeLevelCost(
        slotIndex,
        slot.level + i,
        state.cityIndex,
        state.tour,
      );
      if (!isValidFiniteCost(step) || accCost + step > safeCash) {
        break;
      }
      accCost += step;
      affordableCount += 1;
    }
    if (affordableCount > 0) {
      count = affordableCount;
      cost = accCost;
    } else {
      count = 0;
      cost = getRecipeLevelCost(slotIndex, slot.level, state.cityIndex, state.tour);
    }
  }

  const nextLevel = slot.level + count;
  const nextV =
    count > 0
      ? Math.max(getRecipeFormulaValue(slotIndex, nextLevel), slot.valueFloor)
      : currentV;

  return {
    slotIndex,
    recipeId,
    count,
    cost,
    isUnlock: false,
    isMaxed: false,
    prerequisiteMet: true,
    prerequisiteSlotIndex,
    canAfford: count > 0 && isValidFiniteCost(cost) && safeCash >= cost,
    currentLevel: slot.level,
    nextLevel,
    currentV,
    nextV,
    deltaV: Math.max(0, nextV - currentV),
  };
}

/** Aggregates all permanent bonuses from Mastery + Equipped Collection + Entitlements + Legacy Fame. */
export function getAggregateBonuses(
  state: Pick<
    GameState,
    'mastery' | 'collection' | 'permanentX2' | 'claimedFame'
  >,
): AggregateBonuses {
  const m = getMasteryBonuses(state.mastery);
  const c = getCollectionBonuses(state.collection);
  return {
    chefSpeedBonus: m.cookSpeedBonus + c.cookSpeedBonus,
    waiterSpeedBonus: m.waiterSpeedBonus + c.waiterSpeedBonus,
    turnoverSpeedBonus: m.turnoverSpeedBonus,
    salesBonus: m.salesBonus + c.salesBonus,
    offlineBonus: m.offlineBonus,
    perfectChance: Math.min(
      MAX_PERFECT_CHANCE,
      m.perfectChanceBonus + c.perfectChanceBonus,
    ),
    permanentX2Mult: state.permanentX2 ? 2 : 1,
    legacyFameMult: 1 + Math.max(0, state.claimedFame) * LEGACY_FAME_MULTIPLIER_PER_POINT,
  };
}

/**
 * Computes effective cook, carry, return, and turnover durations (seconds).
 * Per 73 & 75:
 * - `duration = baseDuration / (1 + speedBonus)`
 * - Tour 2 multiplies base cook, carry, and return durations by `1.15`; turnover stays `×1`.
 */
export function getEffectiveDurations(
  tour: TourNumber,
  bonuses: Pick<
    AggregateBonuses,
    'chefSpeedBonus' | 'waiterSpeedBonus' | 'turnoverSpeedBonus'
  >,
): EffectiveDurations {
  const workTourMult = tour >= 2 ? TOUR_2_WORK_DURATION_MULTIPLIER : 1;
  return {
    cookSec: (BASE_COOK_SEC * workTourMult) / (1 + bonuses.chefSpeedBonus),
    carrySec: (BASE_CARRY_SEC * workTourMult) / (1 + bonuses.waiterSpeedBonus),
    returnSec:
      (BASE_RETURN_SEC * workTourMult) / (1 + bonuses.waiterSpeedBonus),
    turnoverSec: BASE_TURNOVER_SEC / (1 + bonuses.turnoverSpeedBonus),
  };
}

/**
 * Computes expected plate throughput `Q`, permanent expected revenue/sec `R`,
 * live `effectiveR` (including temporary 2x ad boost), and current bottleneck (73 §Ortak gelir).
 */
export function getRevenueEstimate(
  state: Pick<
    GameState,
    | 'tour'
    | 'recipes'
    | 'service'
    | 'mastery'
    | 'collection'
    | 'permanentX2'
    | 'claimedFame'
    | 'adBoostEndsAt'
    | 'lastActiveAt'
    | 'restaurantSize'
  >,
  nowMs: number = state.lastActiveAt,
): RevenueEstimate {
  const bonuses = getAggregateBonuses(state);
  const d = getEffectiveDurations(state.tour, bonuses);

  const M = Math.max(1, state.service.tablesOwned);
  const S = Math.max(1, state.service.chefsOwned);
  const G = Math.max(1, state.service.waitersOwned);

  const capacity = state.recipes.reduce((n, r) => n + installedMachines(r), 0);
  const chefRate = Math.min(S, capacity) / d.cookSec;
  const self = state.restaurantSize === 2;
  const waiterRate = self ? SEATS_PER_TABLE * M / SELF_PICKUP_SEC : G / (d.carrySec + d.returnSec);
  const seatRate = (SEATS_PER_TABLE * M) / (d.cookSec + (self ? SELF_PICKUP_SEC : d.carrySec) + d.turnoverSec);

  const qPlatesPerSec = Math.min(chefRate, waiterRate, seatRate);
  const avgPlateValue = getAveragePlateValue(state.recipes);

  const permanentR =
    qPlatesPerSec *
    avgPlateValue *
    (1 + bonuses.salesBonus) *
    bonuses.permanentX2Mult *
    bonuses.legacyFameMult *
    (1 + 2 * bonuses.perfectChance);

  const adBoostMult = state.adBoostEndsAt > nowMs ? 2 : 1;
  const effectiveR = permanentR * adBoostMult;

  let bottleneck: BottleneckKind;
  if (seatRate <= chefRate && seatRate <= waiterRate) {
    bottleneck = 'table';
  } else if (chefRate <= waiterRate) {
    bottleneck = 'chef';
  } else {
    bottleneck = 'waiter';
  }

  return {
    chefRate,
    waiterRate,
    seatRate,
    qPlatesPerSec,
    avgPlateValue,
    permanentR: Number.isFinite(permanentR) ? permanentR : 0,
    effectiveR: Number.isFinite(effectiveR) ? effectiveR : 0,
    bottleneck,
    bottleneckLabel: bottleneck === 'chef' && S >= capacity
      ? 'İstasyon kapasitesi dolu' : BOTTLENECK_LABELS[bottleneck],
  };
}

/** Computes expected `permanentR` delta if the player adds +1 table, chef, or waiter right now. */
export function getExpansionDeltaR(
  state: GameState,
  kind: 'table' | 'chef' | 'waiter',
): number {
  const currentR = getRevenueEstimate(state).permanentR;
  if (kind === 'table' && state.service.tablesOwned >= MAX_TABLES) return 0;
  if (kind === 'chef' && state.service.chefsOwned >= MAX_CHEFS) return 0;
  if (kind === 'waiter' && (state.restaurantSize === 2 || state.service.waitersOwned >= MAX_WAITERS)) return 0;

  const nextState: GameState = {
    ...state,
    service: {
      ...state.service,
      tablesOwned:
        kind === 'table'
          ? state.service.tablesOwned + 1
          : state.service.tablesOwned,
      chefsOwned:
        kind === 'chef'
          ? state.service.chefsOwned + 1
          : state.service.chefsOwned,
      waitersOwned:
        kind === 'waiter'
          ? state.service.waitersOwned + 1
          : state.service.waitersOwned,
    },
  };
  return Math.max(0, getRevenueEstimate(nextState).permanentR - currentR);
}

/** Returns whether diamond time warps are unlocked (2nd table bought, or >= 1 travel, or migrated with manager). */
export function isTimeWarpUnlocked(
  state: Pick<GameState, 'timeWarpUnlocked' | 'totalTravels' | 'service'>,
): boolean {
  return (
    state.timeWarpUnlocked ||
    state.service.tablesOwned >= 2 ||
    state.totalTravels >= 1
  );
}

/**
 * Computes instant cash payout for a time warp duration (`floor(R * durationSec)`).
 * Uses permanent expected `R` with NO temporary 2x ad boost (73 §3).
 */
export function getTimeWarpRewardCash(
  state: GameState,
  durationSec: number,
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  const r = getRevenueEstimate(state).permanentR;
  return Math.floor(r * durationSec);
}

/** Pre-check eligibility for diamond shop items (shared by UI and `diamondSpend`). */
export function canDiamondSpend(
  state: GameState,
  itemId: DiamondItemId,
): CanDiamondSpendResult {
  if (state.loadError !== null) {
    return { ok: false, reason: 'save_load_error' };
  }
  const item = DIAMOND_SHOP_MAP[itemId];
  if (!item) {
    return { ok: false, reason: 'unknown_item' };
  }

  if (
    itemId === 'time_warp_10m' ||
    itemId === 'time_warp_1h' ||
    itemId === 'time_warp_4h'
  ) {
    if (!isTimeWarpUnlocked(state)) {
      return { ok: false, reason: 'time_warp_locked' };
    }
    const payout = getTimeWarpRewardCash(state, item.warpDurationSec ?? 0);
    if (payout <= 0) {
      return { ok: false, reason: 'zero_payout' };
    }
    if (state.diamonds < item.costDiamonds) {
      return { ok: false, reason: 'insufficient_diamonds' };
    }
    return { ok: true };
  }

  if (itemId === 'permanent_x2') {
    if (state.permanentX2) {
      return { ok: false, reason: 'already_owned' };
    }
    if (state.diamonds < item.costDiamonds) {
      return { ok: false, reason: 'insufficient_diamonds' };
    }
    return { ok: true };
  }

  // offline_cap_plus_2h
  const effectiveCap =
    BASE_OFFLINE_CAP_SEC +
    Math.max(0, state.diamondOfflineCapUpgrades) * OFFLINE_CAP_STEP_SEC +
    (state.firstTravelCapGranted ? OFFLINE_CAP_STEP_SEC : 0);

  if (effectiveCap >= MAX_OFFLINE_CAP_SEC) {
    return { ok: false, reason: 'cap_already_max' };
  }
  if (state.diamondOfflineCapUpgrades >= MAX_DIAMOND_OFFLINE_CAP_UPGRADES) {
    return { ok: false, reason: 'max_purchases_reached' };
  }
  if (state.diamonds < item.costDiamonds) {
    return { ok: false, reason: 'insufficient_diamonds' };
  }
  return { ok: true };
}

/** Checks whether the player can afford any local cash action (recipe, table, chef, waiter). */
export function canAffordAnyAction(state: GameState): boolean {
  const cash = state.cash;
  if (!Number.isFinite(cash) || cash <= 0) return false;

  for (const slotIndex of SLOT_INDICES) {
    const preview = getRecipeBuyPreview(state, slotIndex, 'x1');
    if (preview.canAfford) return true;
  }
  if (
    state.service.tablesOwned < MAX_TABLES &&
    cash >= getTableCost(state.service.tablesOwned, state.cityIndex, state.tour)
  ) {
    return true;
  }
  if (
    state.service.chefsOwned < MAX_CHEFS &&
    cash >= getChefCost(state.service.chefsOwned, state.cityIndex, state.tour)
  ) {
    return true;
  }
  if (
    state.restaurantSize !== 2 && state.service.waitersOwned < MAX_WAITERS &&
    cash >= getWaiterCost(state.service.waitersOwned, state.cityIndex, state.tour)
  ) {
    return true;
  }
  return false;
}

/** Computes whether any diamond shop item is currently affordable. */
export function canAffordAnyDiamondItem(state: GameState): boolean {
  return DIAMOND_SHOP_ITEMS.some((item) => canDiamondSpend(state, item.id).ok);
}

/**
 * Credits a possibly fractional cash amount through the integer cash ledger,
 * accumulating fractional remainders `[0, 1)` cleanly without rounding loss (73 & 75).
 */
export function creditCashLedger(
  cash: number,
  remainder: number,
  amount: number,
): { cash: number; remainder: number; wholeAdded: number } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { cash, remainder, wholeAdded: 0 };
  }
  const totalFrac = (Number.isFinite(remainder) && remainder >= 0 ? remainder : 0) + amount;
  const wholeAdded = Math.floor(totalFrac + 1e-9);
  const nextRemainder = Math.max(0, totalFrac - wholeAdded);
  return {
    cash: cash + wholeAdded,
    remainder: nextRemainder < 1e-9 ? 0 : nextRemainder,
    wholeAdded,
  };
}

/** Alt gezinme rozetleri (salt okunur): Dünya = harcanmamış ustalık puanı, Koleksiyon = kullanılabilir anahtar. */
export interface TabBadgeFlags {
  courtyard: boolean;
  world: boolean;
  collection: boolean;
  shop: boolean;
  /** Harcanmamış ustalık puanı sayısı. */
  worldCount: number;
  /** Bakır + çini anahtar toplamı. */
  collectionCount: number;
}

export function getTabBadges(
  state: Pick<GameState, 'mastery' | 'collection'> & Partial<GameState>,
  _nowMs: number = 0,
): TabBadgeFlags {
  const worldCount = Math.max(0, state.mastery.availablePoints);
  const collectionCount =
    Math.max(0, state.collection.copperKeys) + Math.max(0, state.collection.ciniKeys);
  return {
    courtyard: false,
    world: worldCount > 0,
    collection: collectionCount > 0,
    shop: false,
    worldCount,
    collectionCount,
  };
}
