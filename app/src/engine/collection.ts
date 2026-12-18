import {
  COLLECTION_ITEM_MAP,
  COLLECTION_ITEMS,
  COLLECTION_ITEMS_BY_RARITY,
  COPPER_PITY_GUARANTEE_AT,
  CRATE_CONFIGS,
  DUPLICATE_COPY_BONUS_STEP,
  DUPLICATE_OVERFLOW_DIAMONDS,
  GUARANTEED_COPPER_RARITY_RATES,
  MAX_ITEM_COPIES,
  RESTRICTED_PAID_CRATE_REGIONS,
} from '../config/collection';
import { COPPER_KEY_FIRST_DELIVERY } from '../config/world';
import type {
  CollectionItemId,
  CollectionSlot,
  CollectionState,
  CrateItemOddView,
  CrateOddsPreview,
  CrateOpenResult,
  CratePaymentMethod,
  CrateTxRecord,
  CrateType,
  GameState,
  ItemRarity,
  PaidCrateEligibility,
  PendingAnalyticsEvent,
  RegionComplianceDecision,
} from '../store/types';
import { nextRandom } from './rng';
import { withOutboxEvent } from './service';

const MAX_RECENT_CRATE_TXS = 50;

export interface CollectionBonuses {
  cookSpeedBonus: number;
  salesBonus: number;
  waiterSpeedBonus: number;
  perfectChanceBonus: number;
}

/** Builds the key tracking the one-time 6/6 çini key for `(tour, cityIndex)`. */
export function getCiniKeyAwardKey(tour: number, cityIndex: number): string {
  return `t${tour}_c${cityIndex}`;
}

/** Creates an empty initial `CollectionState`. */
export function createInitialCollectionState(): CollectionState {
  return {
    copperKeys: 0,
    ciniKeys: 0,
    copperPityCount: 0,
    nextCopperKeyAtDelivery: COPPER_KEY_FIRST_DELIVERY,
    ciniKeyAwardedKeys: {},
    ownedItems: {},
    equipped: {
      hat: null,
      apron: null,
      shoes: null,
      pet: null,
    },
    recentCrateTxs: [],
  };
}

/**
 * Effective stat bonus for a single collection item given its copy count (`1..3`):
 * - Copy 1: `1.00 * baseEffect`
 * - Copy 2: `1.25 * baseEffect`
 * - Copy 3: `1.50 * baseEffect`
 */
export function getItemEffectiveBonus(
  itemId: CollectionItemId,
  copies: number,
): number {
  if (!Number.isFinite(copies) || copies <= 0) {
    return 0;
  }
  const cfg = COLLECTION_ITEM_MAP[itemId];
  const clamped = Math.min(MAX_ITEM_COPIES, Math.floor(copies));
  return cfg.baseEffect * (1 + (clamped - 1) * DUPLICATE_COPY_BONUS_STEP);
}

/** Computes aggregate bonuses from all currently equipped wardrobe items and pet. */
export function getCollectionBonuses(
  collection: CollectionState,
): CollectionBonuses {
  let cookSpeedBonus = 0;
  let salesBonus = 0;
  let waiterSpeedBonus = 0;
  let perfectChanceBonus = 0;

  const equippedIds: (CollectionItemId | null)[] = [
    collection.equipped.hat,
    collection.equipped.apron,
    collection.equipped.shoes,
    collection.equipped.pet,
  ];

  for (const itemId of equippedIds) {
    if (!itemId) continue;
    const owned = collection.ownedItems[itemId];
    if (!owned || owned.copies <= 0) continue;
    const cfg = COLLECTION_ITEM_MAP[itemId];
    const bonus = getItemEffectiveBonus(itemId, owned.copies);
    switch (cfg.stat) {
      case 'cookSpeed':
        cookSpeedBonus += bonus;
        break;
      case 'salesBonus':
        salesBonus += bonus;
        break;
      case 'waiterSpeed':
        waiterSpeedBonus += bonus;
        break;
      case 'perfectChance':
        perfectChanceBonus += bonus;
        break;
    }
  }

  return {
    cookSpeedBonus,
    salesBonus,
    waiterSpeedBonus,
    perfectChanceBonus,
  };
}

/**
 * Evaluates whether paid (diamond) crate openings are permitted under the current
 * `RegionComplianceDecision` at timestamp `nowMs`.
 *
 * Strictly fail-closed (75):
 * - Remote `paidCratesEnabled` defaults to false.
 * - Requires `source === 'remote'`, verified approved store region (not BE/NL),
 *   verified age compliance, and non-expired decision.
 * - Game city (`cityIndex`) NEVER influences this check.
 */
export function evaluatePaidCrateEligibility(
  decision: RegionComplianceDecision,
  nowMs: number,
): PaidCrateEligibility {
  if (!decision.paidCratesEnabled) {
    return { allowed: false, reason: 'flag_disabled' };
  }
  if (decision.source !== 'remote') {
    return { allowed: false, reason: 'source_not_remote' };
  }
  if (
    decision.expiresAtMs === null ||
    !Number.isFinite(decision.expiresAtMs) ||
    !Number.isFinite(nowMs) ||
    nowMs >= decision.expiresAtMs
  ) {
    return { allowed: false, reason: 'decision_expired' };
  }
  if (
    !decision.storeRegionVerified ||
    !decision.storeRegionCode ||
    decision.storeRegionCode.trim().length === 0
  ) {
    return { allowed: false, reason: 'region_unverified' };
  }
  const normalizedRegion = decision.storeRegionCode.trim().toUpperCase();
  if (RESTRICTED_PAID_CRATE_REGIONS.has(normalizedRegion)) {
    return { allowed: false, reason: 'region_restricted' };
  }
  if (!decision.ageVerified) {
    return { allowed: false, reason: 'age_unverified' };
  }
  return { allowed: true };
}

/**
 * Returns full mandatory disclosure odds (class rates + all 12 individual item
 * probabilities, pity counter, duplicate outcomes, and compliance-gated diamond eligibility).
 */
export function getCrateOddsPreview(
  state: Pick<GameState, 'diamonds' | 'collection' | 'regionDecision'>,
  crateType: CrateType,
  regionDecision: RegionComplianceDecision = state.regionDecision,
  nowMs: number = Date.now(),
): CrateOddsPreview {
  const cfg = CRATE_CONFIGS[crateType];
  const isCopper = crateType === 'copper';
  const pityCount = isCopper ? state.collection.copperPityCount : null;
  const isGuaranteedEpicNow =
    isCopper && state.collection.copperPityCount >= COPPER_PITY_GUARANTEE_AT;

  const rarityRates = isGuaranteedEpicNow
    ? GUARANTEED_COPPER_RARITY_RATES
    : cfg.rarityRates;

  const itemOdds: CrateItemOddView[] = COLLECTION_ITEMS.map((item) => {
    const ownedCopies = state.collection.ownedItems[item.id]?.copies ?? 0;
    const ifDrawnOutcome: CrateItemOddView['ifDrawnOutcome'] =
      ownedCopies <= 0
        ? 'unlocked'
        : ownedCopies < MAX_ITEM_COPIES
          ? 'upgraded'
          : 'converted_diamond';
    return {
      itemId: item.id,
      name: item.name,
      slot: item.slot,
      rarity: item.rarity,
      probability: rarityRates[item.rarity] / 4,
      ownedCopies,
      ifDrawnOutcome,
    };
  });

  const keyBalance = isCopper
    ? state.collection.copperKeys
    : state.collection.ciniKeys;
  const paidEligibility = evaluatePaidCrateEligibility(regionDecision, nowMs);

  return {
    crateType,
    name: cfg.name,
    keyName: cfg.keyName,
    keyBalance,
    diamondCost: cfg.diamondCost,
    diamondBalance: state.diamonds,
    canOpenWithKey: keyBalance >= 1,
    canOpenWithDiamonds:
      paidEligibility.allowed && state.diamonds >= cfg.diamondCost,
    showDiamondButton: paidEligibility.allowed,
    paidEligibility,
    pityCount,
    openingsUntilGuarantee:
      pityCount !== null ? COPPER_PITY_GUARANTEE_AT + 1 - pityCount : null,
    isGuaranteedEpicNow,
    rarityRates,
    itemOdds,
  };
}

/**
 * Pure atomic crate opening transaction (75):
 * - Deduplicates retries by `transactionId` without re-rolling RNG or double-charging.
 * - Re-checks `RegionComplianceDecision` at execution time for `'diamonds'` payment;
 *   never deducts diamonds if blocked and emits `crate_blocked`.
 * - Shares `copperPityCount` (0..29) across copper key & diamond openings; çini does not affect it.
 * - Updates balance, pity counter, item copies / duplicate diamond conversion, RNG state,
 *   and produces the atomic `crate_open` analytics event in one step.
 */
export function openCratePure(
  state: GameState,
  crateType: CrateType,
  payment: CratePaymentMethod,
  regionDecision: RegionComplianceDecision,
  nowMs: number,
  transactionId: string,
): {
  nextState: GameState;
  result: CrateOpenResult;
  event: PendingAnalyticsEvent | null;
} {
  // 1. Idempotent retry check by transactionId
  const existingTx = state.collection.recentCrateTxs.find(
    (tx) => tx.transactionId === transactionId,
  );
  if (existingTx) {
    return {
      nextState: state,
      result: { ok: true, alreadyProcessed: true, record: existingTx },
      event: null,
    };
  }

  const cfg = CRATE_CONFIGS[crateType];
  const isCopper = crateType === 'copper';

  // 2. Payment validation & live region compliance check for diamonds
  if (payment === 'diamonds') {
    const eligibility = evaluatePaidCrateEligibility(regionDecision, nowMs);
    if (!eligibility.allowed) {
      const blockedEvent: PendingAnalyticsEvent = {
        id: `ev_crate_blocked_${transactionId}`,
        name: 'crate_blocked',
        props: {
          transactionId,
          crateType,
          paymentMethod: 'diamonds',
          price: cfg.diamondCost,
          blockReason: eligibility.reason ?? 'flag_disabled',
        },
      };
      return {
        nextState: {
          ...state,
          ...withOutboxEvent(state, blockedEvent),
        },
        result: {
          ok: false,
          reason: eligibility.reason ?? 'flag_disabled',
        },
        event: blockedEvent,
      };
    }

    if (state.diamonds < cfg.diamondCost) {
      return {
        nextState: state,
        result: { ok: false, reason: 'insufficient_diamonds' },
        event: null,
      };
    }
  } else {
    const keys = isCopper
      ? state.collection.copperKeys
      : state.collection.ciniKeys;
    if (keys < 1) {
      return {
        nextState: state,
        result: { ok: false, reason: 'insufficient_keys' },
        event: null,
      };
    }
  }

  // 3. Determine rarity using pity & deterministic PRNG
  const pityBefore = state.collection.copperPityCount;
  const guaranteed = isCopper && pityBefore >= COPPER_PITY_GUARANTEE_AT;

  let rng = state.rngState;
  let rarity: ItemRarity;
  if (guaranteed) {
    rarity = 'epic';
  } else {
    const r1 = nextRandom(rng);
    rng = r1.nextState;
    const rates = cfg.rarityRates;
    if (r1.value < rates.common) {
      rarity = 'common';
    } else if (r1.value < rates.common + rates.rare) {
      rarity = 'rare';
    } else {
      rarity = 'epic';
    }
  }

  // 4. Equal 25% across the 4 slots within the rolled rarity
  const r2 = nextRandom(rng);
  rng = r2.nextState;
  const slotIdx = Math.min(3, Math.floor(r2.value * 4));
  const drawnItem = COLLECTION_ITEMS_BY_RARITY[rarity][slotIdx];

  // 5. Update pity counter (copper only; duplicates still count by rarity)
  let pityAfter = pityBefore;
  if (isCopper) {
    pityAfter =
      rarity === 'epic'
        ? 0
        : Math.min(COPPER_PITY_GUARANTEE_AT, pityBefore + 1);
  }

  // 6. Apply duplicate / unlock / diamond conversion
  const prevCopies = state.collection.ownedItems[drawnItem.id]?.copies ?? 0;
  let copiesAfter = prevCopies;
  let duplicateOutcome: CrateTxRecord['duplicateOutcome'];
  let diamondsAwarded = 0;

  if (prevCopies <= 0) {
    copiesAfter = 1;
    duplicateOutcome = 'unlocked';
  } else if (prevCopies < MAX_ITEM_COPIES) {
    copiesAfter = prevCopies + 1;
    duplicateOutcome = 'upgraded';
  } else {
    copiesAfter = MAX_ITEM_COPIES;
    duplicateOutcome = 'converted_diamond';
    diamondsAwarded = DUPLICATE_OVERFLOW_DIAMONDS;
  }

  // 7. Deduct payment and credit any duplicate overflow diamond
  const price = payment === 'diamonds' ? cfg.diamondCost : 1;
  const nextDiamonds =
    state.diamonds -
    (payment === 'diamonds' ? cfg.diamondCost : 0) +
    diamondsAwarded;
  const nextCopperKeys =
    state.collection.copperKeys - (payment === 'key' && isCopper ? 1 : 0);
  const nextCiniKeys =
    state.collection.ciniKeys - (payment === 'key' && !isCopper ? 1 : 0);

  const record: CrateTxRecord = {
    transactionId,
    crateType,
    payment,
    price,
    pityBefore,
    pityAfter,
    guaranteed,
    itemId: drawnItem.id,
    rarity,
    duplicateOutcome,
    diamondsAwarded,
    copiesAfter,
  };

  const recentCrateTxs = [...state.collection.recentCrateTxs, record];
  const cappedTxs =
    recentCrateTxs.length > MAX_RECENT_CRATE_TXS
      ? recentCrateTxs.slice(recentCrateTxs.length - MAX_RECENT_CRATE_TXS)
      : recentCrateTxs;

  const openEvent: PendingAnalyticsEvent = {
    id: `ev_crate_open_${transactionId}`,
    name: 'crate_open',
    props: {
      transactionId,
      crateType,
      paymentMethod: payment,
      price,
      pityBefore,
      pityAfter,
      guaranteed,
      itemId: drawnItem.id,
      itemRarity: rarity,
      duplicateOutcome,
      diamondsAwarded,
    },
  };

  const nextState: GameState = {
    ...state,
    diamonds: nextDiamonds,
    rngState: rng,
    collection: {
      ...state.collection,
      copperKeys: nextCopperKeys,
      ciniKeys: nextCiniKeys,
      copperPityCount: pityAfter,
      ownedItems: {
        ...state.collection.ownedItems,
        [drawnItem.id]: { copies: copiesAfter },
      },
      recentCrateTxs: cappedTxs,
    },
    ...withOutboxEvent(state, openEvent),
  };

  return {
    nextState,
    result: { ok: true, record },
    event: openEvent,
  };
}

/** Equips an owned collection item into its corresponding slot. */
export function equipCollectionItemPure(
  collection: CollectionState,
  itemId: CollectionItemId,
): { collection: CollectionState; ok: boolean } {
  const owned = collection.ownedItems[itemId];
  if (!owned || owned.copies <= 0) {
    return { collection, ok: false };
  }
  const cfg = COLLECTION_ITEM_MAP[itemId];
  if (collection.equipped[cfg.slot] === itemId) {
    return { collection, ok: true };
  }
  return {
    collection: {
      ...collection,
      equipped: {
        ...collection.equipped,
        [cfg.slot]: itemId,
      },
    },
    ok: true,
  };
}

/** Unequips a collection slot (returns to default role appearance + local border). */
export function unequipCollectionSlotPure(
  collection: CollectionState,
  slot: CollectionSlot,
): { collection: CollectionState; ok: boolean } {
  if (collection.equipped[slot] === null) {
    return { collection, ok: false };
  }
  return {
    collection: {
      ...collection,
      equipped: {
        ...collection.equipped,
        [slot]: null,
      },
    },
    ok: true,
  };
}
