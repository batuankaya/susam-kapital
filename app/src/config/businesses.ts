import type { BusinessConfig, BusinessId, MilestoneConfig } from '../store/types';

/** Ordered list of all businesses from earliest to highest tier. */
export const BUSINESS_ORDER: readonly BusinessId[] = [
  'simit',
  'cay',
  'doner',
  'lahmacun',
  'baklava',
  'kafe',
] as const;

/** Cycle duration threshold (ms) below which businesses switch to continuous streaming income. */
export const CONTINUOUS_THRESHOLD_MS = 250;

/** Level milestones applied uniformly across every business. */
export const MILESTONES: readonly MilestoneConfig[] = [
  { level: 10, speedDivisor: 1.5, label: 'Hız ×1,5' },
  { level: 25, revenueMultiplier: 2, label: 'Gelir ×2' },
  { level: 50, speedDivisor: 2, label: 'Hız ×2' },
  { level: 100, revenueMultiplier: 3, label: 'Gelir ×3' },
  { level: 150, revenueMultiplier: 2, label: 'Gelir ×2' },
  { level: 200, revenueMultiplier: 3, label: 'Gelir ×3' },
] as const;

/** Static configuration for the 6 Turkish street-food businesses. */
export const BUSINESSES: readonly BusinessConfig[] = [
  {
    id: 'simit',
    name: 'Simit Tezgâhı',
    emoji: '🥨',
    accentColor: '#D97706',
    baseCost: 6,
    costGrowth: 1.09,
    baseRevenue: 1,
    baseTimeSec: 1.5,
    startsUnlocked: true,
    managerName: 'Hasan Usta',
    managerTitle: 'Simit Ustası',
    managerCost: 320,
  },
  {
    id: 'cay',
    name: 'Çay Ocağı',
    emoji: '🍵',
    accentColor: '#DC2626',
    baseCost: 100,
    costGrowth: 1.12,
    baseRevenue: 14,
    baseTimeSec: 3.5,
    managerName: "Rize'li Ali",
    managerTitle: 'Çaycı Başı',
    managerCost: 2_500,
  },
  {
    id: 'doner',
    name: 'Döner Büfesi',
    emoji: '🥙',
    accentColor: '#EA580C',
    baseCost: 2_500,
    costGrowth: 1.13,
    baseRevenue: 200,
    baseTimeSec: 7,
    managerName: 'Dönerci Kemal',
    managerTitle: 'Bıçak Ustası',
    managerCost: 40_000,
  },
  {
    id: 'lahmacun',
    name: 'Lahmacun Fırını',
    emoji: '🫓',
    accentColor: '#B91C1C',
    baseCost: 60_000,
    costGrowth: 1.14,
    baseRevenue: 2_800,
    baseTimeSec: 14,
    managerName: "Antep'li Mehmet",
    managerTitle: 'Taş Fırın Ustası',
    managerCost: 750_000,
  },
  {
    id: 'baklava',
    name: 'Baklavacı',
    emoji: '🧁',
    accentColor: '#15803D',
    unlockCost: 8_000_000,
    baseCost: 1_500_000,
    costGrowth: 1.14,
    baseRevenue: 42_000,
    baseTimeSec: 28,
    managerName: 'Fıstıkçı Ayşe',
    managerTitle: 'Tatlı Ustası',
    managerCost: 18_000_000,
  },
  {
    id: 'kafe',
    name: 'Gurme Kafe',
    emoji: '☕',
    accentColor: '#7C3AED',
    unlockCost: 30_000_000_000,
    baseCost: 30_000_000,
    costGrowth: 1.15,
    baseRevenue: 650_000,
    baseTimeSec: 56,
    managerName: 'Barista Zeynep',
    managerTitle: 'Baş Barista',
    managerCost: 300_000_000,
  },
] as const;

/** Fast lookup table of business configs by `BusinessId`. */
export const BUSINESS_MAP: Readonly<Record<BusinessId, BusinessConfig>> = {
  simit: BUSINESSES[0],
  cay: BUSINESSES[1],
  doner: BUSINESSES[2],
  lahmacun: BUSINESSES[3],
  baklava: BUSINESSES[4],
  kafe: BUSINESSES[5],
};
