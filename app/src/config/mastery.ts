import type { MasteryNodeConfig, MasteryNodeId } from '../store/types';

/** Maximum total mastery points earnable across Tour 1 (6 cities × 6 recipes). */
export const MAX_MASTERY_POINTS = 36;

/** Cost per tier step `[1, 2, 3]` (6 points per node, 36 points across all 6 nodes). */
export const MASTERY_TIER_COSTS: readonly [1, 2, 3] = [1, 2, 3] as const;

export const MASTERY_NODE_ORDER: readonly MasteryNodeId[] = [
  'kitchen_speed',
  'kitchen_perfect',
  'hall_waiter_speed',
  'hall_turnover_speed',
  'trade_sales',
  'trade_offline',
] as const;

export const MASTERY_NODES: readonly MasteryNodeConfig[] = [
  {
    id: 'kitchen_speed',
    branch: 'kitchen',
    title: 'Hızlı Ocak',
    description: 'Kademe başına +%8 pişirme hızı',
    isSpecialization: false,
    maxTier: 3,
    tierCosts: MASTERY_TIER_COSTS,
    stat: 'cookSpeed',
    bonusPerTier: 0.08,
  },
  {
    id: 'kitchen_perfect',
    branch: 'kitchen',
    title: 'Usta Dokunuşu',
    description: 'Kademe başına +2 yüzde puan perfect olasılığı',
    isSpecialization: true,
    requiresNodeId: 'kitchen_speed',
    requiresTier: 2,
    maxTier: 3,
    tierCosts: MASTERY_TIER_COSTS,
    stat: 'perfectChance',
    bonusPerTier: 0.02,
  },
  {
    id: 'hall_waiter_speed',
    branch: 'hall',
    title: 'Çevik Servis',
    description: 'Kademe başına +%8 garson hızı',
    isSpecialization: false,
    maxTier: 3,
    tierCosts: MASTERY_TIER_COSTS,
    stat: 'waiterSpeed',
    bonusPerTier: 0.08,
  },
  {
    id: 'hall_turnover_speed',
    branch: 'hall',
    title: 'Hızlı Masa Yenileme',
    description: 'Kademe başına +%10 masa yenileme hızı',
    isSpecialization: true,
    requiresNodeId: 'hall_waiter_speed',
    requiresTier: 2,
    maxTier: 3,
    tierCosts: MASTERY_TIER_COSTS,
    stat: 'turnoverSpeed',
    bonusPerTier: 0.1,
  },
  {
    id: 'trade_sales',
    branch: 'trade',
    title: 'Esnaf Bereketi',
    description: 'Kademe başına +%10 satış değeri',
    isSpecialization: false,
    maxTier: 3,
    tierCosts: MASTERY_TIER_COSTS,
    stat: 'salesBonus',
    bonusPerTier: 0.1,
  },
  {
    id: 'trade_offline',
    branch: 'trade',
    title: 'Gece Kasası',
    description: 'Kademe başına +%10 çevrimdışı gelir',
    isSpecialization: true,
    requiresNodeId: 'trade_sales',
    requiresTier: 2,
    maxTier: 3,
    tierCosts: MASTERY_TIER_COSTS,
    stat: 'offlineBonus',
    bonusPerTier: 0.1,
  },
] as const;

export const MASTERY_NODE_MAP: Readonly<Record<MasteryNodeId, MasteryNodeConfig>> = {
  kitchen_speed: MASTERY_NODES[0],
  kitchen_perfect: MASTERY_NODES[1],
  hall_waiter_speed: MASTERY_NODES[2],
  hall_turnover_speed: MASTERY_NODES[3],
  trade_sales: MASTERY_NODES[4],
  trade_offline: MASTERY_NODES[5],
};
