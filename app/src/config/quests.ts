import type { QuestConfig } from '../store/types';

/** Diamonds rewarded per city travel after completing the main quest chain. */
export const REPEATABLE_PRESTIGE_REWARD_DIAMONDS = 25;

/** First travel index covered by the post-chain repeatable reward (quest #18 covers travel 1). */
export const FIRST_REPEATABLE_PRESTIGE = 2;

/**
 * Sequential onboarding and progression quests (18 quests).
 * Per 73 §Uygulama sırası:
 * - Preserves all 18 v2 quest IDs and already-claimed rewards across migration.
 * - Maps legacy manager quests -> team headcount (chefs + waiters).
 * - Maps legacy upgrade quests -> dining tables owned.
 * - Maps legacy prestige quests -> city travel count.
 */
export const QUESTS: readonly QuestConfig[] = [
  {
    id: 'q_taps_5',
    title: '5 sipariş teslim et',
    type: 'total_deliveries',
    targetValue: 5,
    rewardDiamonds: 5,
  },
  {
    id: 'q_simit_lv5',
    title: '1. tarifi Seviye 5 yap',
    type: 'recipe_level',
    targetSlotIndex: 0,
    targetBusinessId: 'simit',
    targetValue: 5,
    rewardDiamonds: 5,
  },
  {
    id: 'q_simit_lv10',
    title: '1. tarifi Seviye 10 yap (×2 eşik)',
    type: 'recipe_level',
    targetSlotIndex: 0,
    targetBusinessId: 'simit',
    targetValue: 10,
    rewardDiamonds: 10,
  },
  {
    id: 'q_unlock_cay',
    title: '2. tarifi aç',
    type: 'unlock_recipe',
    targetSlotIndex: 1,
    targetBusinessId: 'cay',
    targetValue: 1,
    rewardDiamonds: 10,
  },
  {
    id: 'q_mgr_simit',
    title: 'Ekibini 2 kişiye çıkar',
    type: 'team_count',
    targetBusinessId: 'simit',
    targetValue: 2,
    rewardDiamonds: 15,
  },
  {
    id: 'q_upg_1',
    title: '2. masayı aç',
    type: 'tables_owned',
    targetValue: 2,
    rewardDiamonds: 10,
  },
  {
    id: 'q_cay_lv10',
    title: '2. tarifi Seviye 10 yap',
    type: 'recipe_level',
    targetSlotIndex: 1,
    targetBusinessId: 'cay',
    targetValue: 10,
    rewardDiamonds: 10,
  },
  {
    id: 'q_unlock_doner',
    title: '3. tarifi aç',
    type: 'unlock_recipe',
    targetSlotIndex: 2,
    targetBusinessId: 'doner',
    targetValue: 1,
    rewardDiamonds: 15,
  },
  {
    id: 'q_mgr_cay',
    title: 'Ekibi 4 çalışana çıkar',
    type: 'team_count',
    targetBusinessId: 'cay',
    targetValue: 4,
    rewardDiamonds: 15,
  },
  {
    id: 'q_simit_lv25',
    title: '1. tarifi Seviye 25 yap (Tam)',
    type: 'recipe_level',
    targetSlotIndex: 0,
    targetBusinessId: 'simit',
    targetValue: 25,
    rewardDiamonds: 15,
  },
  {
    id: 'q_unlock_lahmacun',
    title: '4. tarifi aç',
    type: 'unlock_recipe',
    targetSlotIndex: 3,
    targetBusinessId: 'lahmacun',
    targetValue: 1,
    rewardDiamonds: 15,
  },
  {
    id: 'q_mgr_doner',
    title: 'Ekibi 5 çalışana çıkar',
    type: 'team_count',
    targetBusinessId: 'doner',
    targetValue: 5,
    rewardDiamonds: 15,
  },
  {
    id: 'q_upg_4',
    title: 'Tüm 4 masayı aç',
    type: 'tables_owned',
    targetValue: 4,
    rewardDiamonds: 20,
  },
  {
    id: 'q_unlock_baklava',
    title: '5. tarifi aç',
    type: 'unlock_recipe',
    targetSlotIndex: 4,
    targetBusinessId: 'baklava',
    targetValue: 1,
    rewardDiamonds: 20,
  },
  {
    id: 'q_mgr_lahmacun',
    title: 'Ekibi 6 çalışana çıkar',
    type: 'team_count',
    targetBusinessId: 'lahmacun',
    targetValue: 6,
    rewardDiamonds: 20,
  },
  {
    id: 'q_earn_500k',
    title: 'Toplam ₺500B kazanca ulaş',
    type: 'earn_cash',
    targetValue: 500_000,
    rewardDiamonds: 25,
  },
  {
    id: 'q_unlock_kafe',
    title: '6. tarifi aç',
    type: 'unlock_recipe',
    targetSlotIndex: 5,
    targetBusinessId: 'kafe',
    targetValue: 1,
    rewardDiamonds: 25,
  },
  {
    id: 'q_prestige_1',
    title: 'Yeni şehre taşın',
    type: 'travel_count',
    targetValue: 1,
    rewardDiamonds: 25,
  },
] as const;
