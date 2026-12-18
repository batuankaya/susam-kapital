import {
  MASTERY_NODE_MAP,
  MASTERY_NODE_ORDER,
  MASTERY_NODES,
} from '../config/mastery';
import type {
  GameState,
  MasteryNodeId,
  MasteryResetResult,
  MasteryState,
  MasteryUpgradeResult,
  TourNumber,
  CityIndex,
} from '../store/types';

export interface MasteryBonuses {
  cookSpeedBonus: number;
  perfectChanceBonus: number;
  waiterSpeedBonus: number;
  turnoverSpeedBonus: number;
  salesBonus: number;
  offlineBonus: number;
}

/** Builds the key tracking the one-time free reset for a `(tour, cityIndex)` pair. */
export function getMasteryResetKey(
  tour: TourNumber,
  cityIndex: CityIndex,
): string {
  return `t${tour}_c${cityIndex}`;
}

/** Builds the key tracking the one-time Tour 1 mastery point for `(cityIndex, slotIndex)`. */
export function getMasteryRecipeAwardKey(
  cityIndex: CityIndex,
  slotIndex: number,
): string {
  return `c${cityIndex}_s${slotIndex}`;
}

/** Computes total points spent in a single node up to `tier` (0 -> 0, 1 -> 1, 2 -> 3, 3 -> 6). */
export function getNodeSpentPoints(tier: number): number {
  const clamped = Math.max(0, Math.min(3, Math.floor(tier)));
  let sum = 0;
  for (let i = 0; i < clamped; i++) {
    sum += i + 1;
  }
  return sum;
}

/** Computes total mastery points currently spent across all 6 nodes. */
export function getMasterySpentPoints(mastery: MasteryState): number {
  let total = 0;
  for (const id of MASTERY_NODE_ORDER) {
    total += getNodeSpentPoints(mastery.nodes[id] ?? 0);
  }
  return total;
}

/** Computes additive mastery bonuses from the current mastery tree. */
export function getMasteryBonuses(mastery: MasteryState): MasteryBonuses {
  const nodes = mastery.nodes;
  return {
    cookSpeedBonus:
      (nodes.kitchen_speed ?? 0) * MASTERY_NODE_MAP.kitchen_speed.bonusPerTier,
    perfectChanceBonus:
      (nodes.kitchen_perfect ?? 0) * MASTERY_NODE_MAP.kitchen_perfect.bonusPerTier,
    waiterSpeedBonus:
      (nodes.hall_waiter_speed ?? 0) *
      MASTERY_NODE_MAP.hall_waiter_speed.bonusPerTier,
    turnoverSpeedBonus:
      (nodes.hall_turnover_speed ?? 0) *
      MASTERY_NODE_MAP.hall_turnover_speed.bonusPerTier,
    salesBonus:
      (nodes.trade_sales ?? 0) * MASTERY_NODE_MAP.trade_sales.bonusPerTier,
    offlineBonus:
      (nodes.trade_offline ?? 0) * MASTERY_NODE_MAP.trade_offline.bonusPerTier,
  };
}

/** Returns the cost (1, 2, or 3) for the next tier of a mastery node, or `null` if maxed. */
export function getNextMasteryTierCost(
  mastery: MasteryState,
  nodeId: MasteryNodeId,
): number | null {
  const cfg = MASTERY_NODE_MAP[nodeId];
  const currentTier = mastery.nodes[nodeId] ?? 0;
  if (currentTier >= cfg.maxTier) {
    return null;
  }
  return cfg.tierCosts[currentTier];
}

/** Checks whether a mastery node can currently be upgraded by 1 tier. */
export function canUpgradeMasteryNode(
  mastery: MasteryState,
  nodeId: MasteryNodeId,
): { ok: boolean; cost: number; reason?: MasteryUpgradeResult['reason'] } {
  const cfg = MASTERY_NODE_MAP[nodeId];
  const currentTier = mastery.nodes[nodeId] ?? 0;
  if (currentTier >= cfg.maxTier) {
    return { ok: false, cost: 0, reason: 'already_max' };
  }
  if (cfg.isSpecialization && cfg.requiresNodeId && cfg.requiresTier) {
    const reqTier = mastery.nodes[cfg.requiresNodeId] ?? 0;
    if (reqTier < cfg.requiresTier) {
      return { ok: false, cost: 0, reason: 'prerequisite_not_met' };
    }
  }
  const cost = cfg.tierCosts[currentTier];
  if (mastery.availablePoints < cost) {
    return { ok: false, cost, reason: 'insufficient_points' };
  }
  return { ok: true, cost };
}

/** Purely applies a 1-tier mastery upgrade, returning updated `MasteryState` and result. */
export function applyMasteryUpgrade(
  mastery: MasteryState,
  nodeId: MasteryNodeId,
): { mastery: MasteryState; result: MasteryUpgradeResult } {
  const check = canUpgradeMasteryNode(mastery, nodeId);
  const currentTier = mastery.nodes[nodeId] ?? 0;
  if (!check.ok) {
    return {
      mastery,
      result: {
        ok: false,
        nodeId,
        newTier: currentTier,
        pointsSpent: 0,
        reason: check.reason,
      },
    };
  }

  const newTier = currentTier + 1;
  return {
    mastery: {
      ...mastery,
      availablePoints: mastery.availablePoints - check.cost,
      nodes: {
        ...mastery.nodes,
        [nodeId]: newTier,
      },
    },
    result: {
      ok: true,
      nodeId,
      newTier,
      pointsSpent: check.cost,
    },
  };
}

/** Checks whether the one-time free reset is available for the current `(tour, cityIndex)`. */
export function canResetMastery(
  state: Pick<GameState, 'tour' | 'cityIndex' | 'mastery'>,
): { ok: boolean; spentPoints: number; reason?: MasteryResetResult['reason'] } {
  const key = getMasteryResetKey(state.tour, state.cityIndex);
  const spentPoints = getMasterySpentPoints(state.mastery);
  if (spentPoints <= 0) {
    // 75: "Boş ağaç hakkı tüketmez."
    return { ok: false, spentPoints: 0, reason: 'tree_empty' };
  }
  if (state.mastery.resetUsedKeys[key]) {
    return { ok: false, spentPoints, reason: 'reset_already_used' };
  }
  return { ok: true, spentPoints };
}

/**
 * Purely executes the free mastery reset for `(tour, cityIndex)`.
 * Never alters already-started service stage durations or existing order values (75).
 */
export function applyMasteryReset(
  state: Pick<GameState, 'tour' | 'cityIndex' | 'mastery'>,
): { mastery: MasteryState; result: MasteryResetResult } {
  const check = canResetMastery(state);
  if (!check.ok) {
    return {
      mastery: state.mastery,
      result: {
        ok: false,
        pointsRefunded: 0,
        reason: check.reason,
      },
    };
  }

  const key = getMasteryResetKey(state.tour, state.cityIndex);
  const zeroNodes = {} as Record<MasteryNodeId, number>;
  for (const node of MASTERY_NODES) {
    zeroNodes[node.id] = 0;
  }

  return {
    mastery: {
      ...state.mastery,
      availablePoints: state.mastery.availablePoints + check.spentPoints,
      nodes: zeroNodes,
      resetUsedKeys: {
        ...state.mastery.resetUsedKeys,
        [key]: true,
      },
    },
    result: {
      ok: true,
      pointsRefunded: check.spentPoints,
    },
  };
}

/** Creates an empty initial `MasteryState`. */
export function createInitialMasteryState(): MasteryState {
  return {
    availablePoints: 0,
    totalPointsEarned: 0,
    nodes: {
      kitchen_speed: 0,
      kitchen_perfect: 0,
      hall_waiter_speed: 0,
      hall_turnover_speed: 0,
      trade_sales: 0,
      trade_offline: 0,
    },
    awardedRecipeKeys: {},
    resetUsedKeys: {},
  };
}
