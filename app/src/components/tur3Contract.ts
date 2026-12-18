import { SELF_PICKUP_SEC, restaurantStage } from '../config/restaurants';
/**
 * Tur 3 UI Contract, Static Catalogs, Pure View-Model Selectors & Temporary Adapter.
 *
 * Ownership: NEON-3 (app/src/components).
 * Purpose:
 *   Provides strict TypeScript types, pure selectors, exact Tur 3 balance/catalog
 *   definitions (73 / 74 / 75 / 79), and a clean adapter boundary so all Tur 3
 *   screens and components work immediately in parallel with Neon-1 & Neon-5.
 *   When Neon-1 publishes v3 types/selectors in src/engine/API.md and src/store,
 *   bind `Tur3Adapter` directly to the store/engine and remove the temporary fallback.
 */
import { useShallow } from "zustand/react/shallow";
import React, { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import type { BusinessId, BuyMode, OfflineSummary } from '../store/types';
import { formatCurrency, formatDiamonds } from '../engine/format';
import * as W from '../config/world';
import {
  COPPER_PITY_GUARANTEE_AT,
  CRATE_CONFIGS,
  GUARANTEED_COPPER_RARITY_RATES,
} from '../config/collection';

// ---------------------------------------------------------------------------
// 1. Core Tur 3 Domain Types (aligned with 73, 75, 79)
// ---------------------------------------------------------------------------

export type RecipeSlot = 1 | 2 | 3 | 4 | 5 | 6;
export type TourNumber = 1 | 2;
export type CrateType = 'copper' | 'cini';
export type CratePaymentMethod = 'key' | 'diamonds';
export type ItemRarity = 'common' | 'rare' | 'epic';
export type CollectionSlot = 'head' | 'apron' | 'shoes' | 'pet';
export type MasteryBranchId = 'kitchen' | 'hall' | 'trade';
export type MasteryNodeId =
  | 'kitchen_speed'
  | 'kitchen_perfect'
  | 'hall_waiter_speed'
  | 'hall_table_turn'
  | 'trade_sale_value'
  | 'trade_offline';
export type BottleneckKind = 'chef' | 'waiter' | 'seat' | 'balanced';
export type TimeWarpId = 'time_warp_10m' | 'time_warp_1h' | 'time_warp_4h';

export interface Tur3RecipeConfig {
  id: string; // e.g. "0:1" (cityIndex:slot)
  cityIndex: number;
  slot: RecipeSlot;
  legacyBusinessId: BusinessId;
  name: string;
  baseSaleB: number;
  baseUnlockCost: number; // 0 for slot 1
  iconKey: string;
}

export interface Tur3CityConfig {
  index: number;
  country: string;
  city: string;
  district: string;
  shortName: string;
  displayTitle: string; // e.g. "Türkiye · İstanbul, Kadıköy"
  roomThemeLabel: string;
  accentColor: string;
  borderColor: string;
  recipes: readonly [
    Tur3RecipeConfig,
    Tur3RecipeConfig,
    Tur3RecipeConfig,
    Tur3RecipeConfig,
    Tur3RecipeConfig,
    Tur3RecipeConfig,
  ];
}

export interface Tur3RecipeState {
  machines?: number;
  slot: RecipeSlot;
  level: number; // 0 = locked, 1..25
  floorValueV: number; // taban V saved on unlock (slot 1 = 0)
}

export interface Tur3MasteryNodeConfig {
  id: MasteryNodeId;
  branch: MasteryBranchId;
  isSpecialty: boolean;
  requiresNodeId?: MasteryNodeId;
  requiresLevel?: number;
  title: string;
  effectUnit: 'pct' | 'pp'; // % bonus or percentage-points (perfect)
  perTierValue: number; // 8, 2, 8, 10, 10, 10
  tierCosts: readonly [1, 2, 3];
  shortEffectLabel: string; // e.g. "pişirme hızı"
}

export interface Tur3CollectionItemConfig {
  id: string;
  slot: CollectionSlot;
  rarity: ItemRarity;
  setName: 'Susam' | 'Lale' | 'Boğaz' | 'Pet';
  name: string;
  baseEffect: number; // % for gear (5/10/20, 8/16/32), pp for pet (3/6/12)
  effectUnit: 'pct' | 'pp';
  effectLabel: string;
  iconKey: string;
}

export interface Tur3RegionPolicy {
  /** Remote flag: defaults strictly to false; only true when verified region + age ok. */
  paidCratesEnabled: boolean;
  reason?: 'default_off' | 'region_blocked' | 'unknown_region' | 'offline' | 'expired' | 'age_restricted' | 'allowed';
}

export interface Tur3OffererState {
  visible: boolean;
  rewardCash: number; // fixed floor(90R) when visitor appeared
  remainingSec: number; // 0..25 active sec
  offerId: string | null;
  /**
   * Odul turu (Sonnet-1 store alani). Turu olmayan teklif NAKIT sayilir.
   * `income_boost_x2`: nakit 0, `boostSec` sure ×2 gelir (arayuz sifir nakit gostermez).
   */
  rewardKind?: 'cash' | 'income_boost_x2';
  /** `income_boost_x2` icin ×2 suresi (sn); nakit tekliflerde 0/yok. */
  boostSec?: number;
}

export interface Tur3PriorityState {
  activeOrderId: string | null;
  cooldownRemainingSec: number; // 0..15 active sec
  eligibleWaitingCount: number; // waiting orders count (>=2 needed to pick non-head)
}

export interface Tur3PendingTipsState {
  count: number;
  totalCash: number;
  byTable: readonly { tableIndex: number; count: number; cash: number; minRemainingSec: number }[];
}

export interface Tur3TimeWarpConfig {
  id: TimeWarpId;
  title: string;
  durationSec: number;
  costDiamonds: number;
}

export interface Tur3Snapshot {
  restaurantSize?: number;
  tour: TourNumber;
  cityIndex: number;
  /** First-wave playable ceiling (0 = only Türkiye playable; ABD+ shown as "Yakında"). */
  maxPlayableCityIndex: number;
  /** True when the player opened a legacy save located on cityIndex > maxPlayableCityIndex. */
  usingSharedRoomFallback: boolean;
  serviceStarted: boolean;
  cash: number;
  diamonds: number;
  buyMode: BuyMode;
  /** Permanent expected cash/sec R (excludes temp x2 boost; includes permanent bonuses & legacy fame). */
  permanentR: number;
  /** Live expected cash/sec including active temp x2 boost (for HUD readout). */
  liveR: number;
  /** Legacy claimedFame multiplier (1 + 0.15 * claimedFame) preserved on v2->v3 migration. */
  legacyFameMultiplier: number;
  permanentX2: boolean;
  removeAds: boolean;
  adBoostRemainingSec: number;
  offlineCapSec: number;
  diamondOfflineCapUpgrades: number;
  firstMoveCapGranted: boolean;
  totalMoves: number;
  recipes: Record<RecipeSlot, Tur3RecipeState>;
  tablesUnlocked: number; // 1..4
  chefsHired: number; // 1..4
  waitersHired: number; // 0 in self-service, 1..4 otherwise
  bottleneck: BottleneckKind;
  priority: Tur3PriorityState;
  pendingTips: Tur3PendingTipsState;
  pendingOffline: OfflineSummary | null;
  adOpen: boolean;
  offerer: Tur3OffererState;
  // Mastery
  masteryLevels: Record<MasteryNodeId, number>; // 0..3
  masteryPointsAvailable: number;
  masteryPointsTotalEarned: number; // max 36 (Tour 1 only)
  /** Whether the free reset for current (tour, cityIndex) is still available. */
  masteryFreeResetAvailable: boolean;
  // Collection & Crates
  copperKeys: number;
  ciniKeys: number;
  totalDeliveries: number; // persists across moves
  nextCopperKeyInDeliveries: number; // 20 first, then every 100
  copperPityCount: number; // 0..29 (at 29, next copper is guaranteed epic)
  /** City indices completed (6/6) in current tour — grants 1 cini key once per (tour, city). */
  completedCitiesInTour: readonly number[];
  /** Copies owned per item id (0 = unowned, 1 = Lv1, 2 = +25%, 3 = +50%, 4+ converted to 1 diamond). */
  ownedItems: Record<string, number>;
  equipped: Record<CollectionSlot, string | null>;
  regionPolicy: Tur3RegionPolicy;
  // Time warp unlock (2nd table bought OR 1st move done, permanent once unlocked)
  timeWarpUnlocked: boolean;
}

export interface CrateOpenOutcome {
  ok: boolean;
  requestId: string;
  reason?:
    | 'region_blocked'
    | 'insufficient_keys'
    | 'insufficient_diamonds'
    | 'save_failed'
    | 'duplicate_request'
    | 'busy'
    | 'rejected';
  /**
   * Basarisiz sonuçta işlem store'a işlenmiş olabilir (kayıt doğrulanamadı). Doğruysa AYNI requestId ile
   * yeniden dene: mevcut sonuç uzlaştırılır, ikinci çekiliş / ikinci kesinti olmaz.
   */
  committed?: boolean;
  /** Aynı requestId önceden işlenmişti (uzlaştırma yolu). */
  alreadyProcessed?: boolean;
  itemId?: string;
  rarity?: ItemRarity;
  duplicateOutcome?: 'new' | 'upgrade' | 'diamonds';
  diamondsRefunded?: number;
  pityBefore?: number;
  pityAfter?: number;
  guaranteed?: boolean;
}

export interface ActionResult {
  ok: boolean;
  reason?: string;
}

export interface TimeWarpOutcome {
  ok: boolean;
  cashAwarded?: number;
  reason?: 'locked' | 'insufficient_diamonds' | 'zero_reward' | 'save_failed';
}

export interface Tur3Actions {
  startService(): ActionResult;
  setBuyMode(mode: BuyMode): void;
  buyRecipe(slot: RecipeSlot, mode?: BuyMode): ActionResult;
  buyTable(): ActionResult;
  hireChef(): ActionResult;
  hireWaiter(): ActionResult;
  moveToNextCity(): Promise<ActionResult>;
  startSecondTour(): Promise<ActionResult>;
  upgradeMastery(nodeId: MasteryNodeId): ActionResult;
  /**
   * Kalıcı ustalık yükseltmesi (store `upgradeMasteryDurable`): `ok` yalnız diskte onaylıysa.
   * `reason`: rejected | save_failed | busy | not_ready... (ayrıntılı). Ekranlar bunu kullanmalı (WorldScreen → Sonnet-8).
   */
  upgradeMasteryDurable?(nodeId: MasteryNodeId): Promise<ActionResult & { txId?: string; status?: string }>;
  resetMastery(): Promise<ActionResult>;
  openCrate(
    crateType: CrateType,
    payment: CratePaymentMethod,
    requestId: string,
  ): Promise<CrateOpenOutcome>;
  equipItem(slot: CollectionSlot, itemId: string | null): ActionResult;
  /**
   * Diskte onaylı ama oyuncuya sunulmamış SON kasa sonucunu kimlik verilmeden bulur (kapanma sonrası geri getirme).
   * Sağlayıcı yoksa `null`. Başarı değildir: ekran sonucu sunduktan sonra `acknowledgeCrate` çağırır.
   */
  recoverCrateResult?(): Promise<CrateOpenOutcome | null>;
  /** Sonuç sunuldu ve tüketildi ("Tamam" / başarılı "Hemen tak"). Idempotent. */
  acknowledgeCrate?(requestId: string): Promise<boolean>;
  buyTimeWarp(warpId: TimeWarpId): Promise<TimeWarpOutcome>;
  acceptOfferer(offerId: string): Promise<ActionResult>;
  dismissOfferer(offerId: string): void;
}

export interface Tur3Adapter {
  getSnapshot(): Tur3Snapshot;
  subscribe(listener: () => void): () => void;
  actions: Tur3Actions;
}

// ---------------------------------------------------------------------------
// 2. Static Tur 3 Catalogs (exact values from 73 & 75)
// ---------------------------------------------------------------------------

export const MAX_RECIPE_LEVEL = 25;
export const UNLOCK_PREV_REQUIRED_LEVEL = 10;
export const COPPER_PITY_THRESHOLD = COPPER_PITY_GUARANTEE_AT;
export const COPPER_KEY_DIAMOND_COST = CRATE_CONFIGS.copper.diamondCost;
export const CINI_KEY_DIAMOND_COST = CRATE_CONFIGS.cini.diamondCost;
export const PRIORITY_COOLDOWN_SEC = 15;
export const TIP_LIFETIME_SEC = 12;
export const BASE_COOK_SEC = W.BASE_COOK_SEC;
export const BASE_CARRY_SEC = W.BASE_CARRY_SEC;
export const BASE_TABLE_TURN_SEC = W.BASE_TURNOVER_SEC;
export const MAX_PERFECT_CHANCE = W.MAX_PERFECT_CHANCE;

export const RECIPE_SLOTS: readonly RecipeSlot[] = [1, 2, 3, 4, 5, 6];
const LEGACY_IDS: readonly BusinessId[] = ['simit', 'cay', 'doner', 'lahmacun', 'baklava', 'kafe'];
export const BASE_SALE_B: readonly [number, number, number, number, number, number] = [
  5, 20, 80, 320, 1280, 5120,
];
export const BASE_UNLOCK_COSTS: readonly [number, number, number, number, number, number] = [
  0, 300, 1200, 4800, 19200, 76800,
];

export const BASE_TABLE_COSTS: readonly [number, number, number, number] = [0, 40, 600, 6000];
export const BASE_WAITER_COSTS: readonly [number, number, number, number] = [0, 100, 1500, 12000];
export const BASE_CHEF_COSTS: readonly [number, number, number, number] = [0, 180, 2400, 18000];

export const TIME_WARP_ITEMS: readonly Tur3TimeWarpConfig[] = [
  { id: 'time_warp_10m', title: '10 Dk Zaman Atlama', durationSec: 600, costDiamonds: 6 },
  { id: 'time_warp_1h', title: '1 Saat Zaman Atlama', durationSec: 3600, costDiamonds: 30 },
  { id: 'time_warp_4h', title: '4 Saat Zaman Atlama', durationSec: 14400, costDiamonds: 100 },
] as const;

function makeCityRecipes(
  cityIndex: number,
  names: readonly [string, string, string, string, string, string],
  slugs: readonly [string, string, string, string, string, string],
): Tur3CityConfig['recipes'] {
  return [0, 1, 2, 3, 4, 5].map((i) => ({
    id: `${cityIndex}:${i + 1}`,
    cityIndex,
    slot: (i + 1) as RecipeSlot,
    legacyBusinessId: LEGACY_IDS[i],
    name: names[i],
    baseSaleB: BASE_SALE_B[i],
    baseUnlockCost: BASE_UNLOCK_COSTS[i],
    iconKey: `food.${cityIndex}.${slugs[i]}`,
  })) as unknown as Tur3CityConfig['recipes'];
}

export const TUR3_CITIES: readonly Tur3CityConfig[] = [
  {
    index: 0,
    country: 'Türkiye',
    city: 'İstanbul',
    district: 'Kadıköy',
    shortName: 'Kadıköy',
    displayTitle: 'Türkiye · İstanbul, Kadıköy',
    roomThemeLabel: 'Çini duvar, taş avlu, bakır davlumbaz ve taş fırın',
    accentColor: '#197D83',
    borderColor: '#BC603A',
    recipes: makeCityRecipes(
      0,
      ['Simit', 'Midye dolma', 'Döner dürüm', 'Lahmacun', 'Baklava', 'İskender kebap'],
      ['simit', 'midye_dolma', 'doner_durum', 'lahmacun', 'baklava', 'iskender_kebap'],
    ),
  },
  {
    index: 1,
    country: 'ABD',
    city: 'New York',
    district: 'Brooklyn',
    shortName: 'Brooklyn',
    displayTitle: 'ABD · New York, Brooklyn',
    roomThemeLabel: 'Tuğla duvar, mozaik zemin, çelik ızgara ve pizza fırını',
    accentColor: '#8B3E2F',
    borderColor: '#4A5D73',
    recipes: makeCityRecipes(
      1,
      [
        'Pretzel',
        'Krem peynirli bagel',
        'Hot dog',
        'Dilim pizza',
        'Cheeseburger',
        'Füme etli pastrami sandviç',
      ],
      ['pretzel', 'bagel', 'hot_dog', 'pizza_slice', 'cheeseburger', 'pastrami_sandwich'],
    ),
  },
  {
    index: 2,
    country: 'Japonya',
    city: 'Osaka',
    district: 'Namba',
    shortName: 'Namba',
    displayTitle: 'Japonya · Osaka, Namba',
    roomThemeLabel: 'Ahşap kafes, gri karo, düz ızgara ve takoyaki kalıbı',
    accentColor: '#2E5B73',
    borderColor: '#B84A39',
    recipes: makeCityRecipes(
      2,
      ['Onigiri', 'Takoyaki', 'Gyoza', 'Kitsune udon', 'Okonomiyaki', 'Tonkatsu'],
      ['onigiri', 'takoyaki', 'gyoza', 'kitsune_udon', 'okonomiyaki', 'tonkatsu'],
    ),
  },
  {
    index: 3,
    country: 'Almanya',
    city: 'Berlin',
    district: 'Kreuzberg',
    shortName: 'Kreuzberg',
    displayTitle: 'Almanya · Berlin, Kreuzberg',
    roomThemeLabel: 'Sırlı karo, terrazzo zemin, fırın ve sıcak servis tezgâhı',
    accentColor: '#456B52',
    borderColor: '#A6633C',
    recipes: makeCityRecipes(
      3,
      ['Brezel', 'Kartoffelpuffer', 'Currywurst', 'Frikadelle', 'Käsespätzle', 'Sauerbraten'],
      ['brezel', 'kartoffelpuffer', 'currywurst', 'frikadelle', 'kasespatzle', 'sauerbraten'],
    ),
  },
  {
    index: 4,
    country: 'İspanya',
    city: 'Madrid',
    district: 'La Latina',
    shortName: 'La Latina',
    displayTitle: 'İspanya · Madrid, La Latina',
    roomThemeLabel: 'Seramik duvar, toprak karo, tapas tezgâhı ve tava ocağı',
    accentColor: '#B54B2A',
    borderColor: '#D49A3A',
    recipes: makeCityRecipes(
      4,
      [
        'Churros',
        'Pan con tomate',
        'Patatas bravas',
        'Tortilla española',
        'Bocadillo de calamares',
        'Cocido madrileño',
      ],
      [
        'churros',
        'pan_con_tomate',
        'patatas_bravas',
        'tortilla_espanola',
        'bocadillo_calamares',
        'cocido_madrileno',
      ],
    ),
  },
  {
    index: 5,
    country: 'Brezilya',
    city: 'São Paulo',
    district: 'Bixiga',
    shortName: 'Bixiga',
    displayTitle: 'Brezilya · São Paulo, Bixiga',
    roomThemeLabel: 'Desenli karo, beton zemin, cam vitrin ve hamur işi fırını',
    accentColor: '#1E7A55',
    borderColor: '#E0A82E',
    recipes: makeCityRecipes(
      5,
      [
        'Pão de queijo',
        'Coxinha',
        'Pastel de queijo',
        'Tapioca com coco',
        'Bauru',
        'Feijoada',
      ],
      ['pao_de_queijo', 'coxinha', 'pastel_de_queijo', 'tapioca_com_coco', 'bauru', 'feijoada'],
    ),
  },
] as const;

export const ALL_36_RECIPES: readonly Tur3RecipeConfig[] = TUR3_CITIES.flatMap((c) => c.recipes);

export const MASTERY_NODES: readonly Tur3MasteryNodeConfig[] = [
  {
    id: 'kitchen_speed',
    branch: 'kitchen',
    isSpecialty: false,
    title: 'Hızlı Ocak',
    effectUnit: 'pct',
    perTierValue: 8,
    tierCosts: [1, 2, 3],
    shortEffectLabel: 'pişirme hızı',
  },
  {
    id: 'kitchen_perfect',
    branch: 'kitchen',
    isSpecialty: true,
    requiresNodeId: 'kitchen_speed',
    requiresLevel: 2,
    title: 'Usta Dokunuşu',
    effectUnit: 'pp',
    perTierValue: 2,
    tierCosts: [1, 2, 3],
    shortEffectLabel: 'perfect şansı',
  },
  {
    id: 'hall_waiter_speed',
    branch: 'hall',
    isSpecialty: false,
    title: 'Çevik Servis',
    effectUnit: 'pct',
    perTierValue: 8,
    tierCosts: [1, 2, 3],
    shortEffectLabel: 'garson hızı',
  },
  {
    id: 'hall_table_turn',
    branch: 'hall',
    isSpecialty: true,
    requiresNodeId: 'hall_waiter_speed',
    requiresLevel: 2,
    title: 'Hızlı Masa',
    effectUnit: 'pct',
    perTierValue: 10,
    tierCosts: [1, 2, 3],
    shortEffectLabel: 'masa yenileme hızı',
  },
  {
    id: 'trade_sale_value',
    branch: 'trade',
    isSpecialty: false,
    title: 'Usta Tarif',
    effectUnit: 'pct',
    perTierValue: 10,
    tierCosts: [1, 2, 3],
    shortEffectLabel: 'satış değeri',
  },
  {
    id: 'trade_offline',
    branch: 'trade',
    isSpecialty: true,
    requiresNodeId: 'trade_sale_value',
    requiresLevel: 2,
    title: 'Gece Kasası',
    effectUnit: 'pct',
    perTierValue: 10,
    tierCosts: [1, 2, 3],
    shortEffectLabel: 'çevrimdışı gelir',
  },
] as const;

export const MASTERY_BRANCH_LABELS: Record<MasteryBranchId, string> = {
  kitchen: 'Mutfak',
  hall: 'Salon',
  trade: 'Ticaret',
};

export const COLLECTION_ITEMS: readonly Tur3CollectionItemConfig[] = [
  // Common (Sıradan)
  {
    id: 'head_susam',
    slot: 'head',
    rarity: 'common',
    setName: 'Susam',
    name: 'Susam Başlık',
    baseEffect: 5,
    effectUnit: 'pct',
    effectLabel: 'pişirme hızı',
    iconKey: 'item.head.susam',
  },
  {
    id: 'apron_susam',
    slot: 'apron',
    rarity: 'common',
    setName: 'Susam',
    name: 'Susam Önlük',
    baseEffect: 8,
    effectUnit: 'pct',
    effectLabel: 'satış',
    iconKey: 'item.apron.susam',
  },
  {
    id: 'shoes_susam',
    slot: 'shoes',
    rarity: 'common',
    setName: 'Susam',
    name: 'Susam Ayakkabı',
    baseEffect: 5,
    effectUnit: 'pct',
    effectLabel: 'garson hızı',
    iconKey: 'item.shoes.susam',
  },
  {
    id: 'pet_serce',
    slot: 'pet',
    rarity: 'common',
    setName: 'Pet',
    name: 'Serçe',
    baseEffect: 3,
    effectUnit: 'pp',
    effectLabel: 'perfect şansı',
    iconKey: 'item.pet.serce',
  },
  // Rare (Nadir)
  {
    id: 'head_lale',
    slot: 'head',
    rarity: 'rare',
    setName: 'Lale',
    name: 'Lale Başlık',
    baseEffect: 10,
    effectUnit: 'pct',
    effectLabel: 'pişirme hızı',
    iconKey: 'item.head.lale',
  },
  {
    id: 'apron_lale',
    slot: 'apron',
    rarity: 'rare',
    setName: 'Lale',
    name: 'Lale Önlük',
    baseEffect: 16,
    effectUnit: 'pct',
    effectLabel: 'satış',
    iconKey: 'item.apron.lale',
  },
  {
    id: 'shoes_lale',
    slot: 'shoes',
    rarity: 'rare',
    setName: 'Lale',
    name: 'Lale Ayakkabı',
    baseEffect: 10,
    effectUnit: 'pct',
    effectLabel: 'garson hızı',
    iconKey: 'item.shoes.lale',
  },
  {
    id: 'pet_tekir',
    slot: 'pet',
    rarity: 'rare',
    setName: 'Pet',
    name: 'Tekir',
    baseEffect: 6,
    effectUnit: 'pp',
    effectLabel: 'perfect şansı',
    iconKey: 'item.pet.tekir',
  },
  // Epic (Çok nadir)
  {
    id: 'head_bogaz',
    slot: 'head',
    rarity: 'epic',
    setName: 'Boğaz',
    name: 'Boğaz Başlık',
    baseEffect: 20,
    effectUnit: 'pct',
    effectLabel: 'pişirme hızı',
    iconKey: 'item.head.bogaz',
  },
  {
    id: 'apron_bogaz',
    slot: 'apron',
    rarity: 'epic',
    setName: 'Boğaz',
    name: 'Boğaz Önlük',
    baseEffect: 32,
    effectUnit: 'pct',
    effectLabel: 'satış',
    iconKey: 'item.apron.bogaz',
  },
  {
    id: 'shoes_bogaz',
    slot: 'shoes',
    rarity: 'epic',
    setName: 'Boğaz',
    name: 'Boğaz Ayakkabı',
    baseEffect: 20,
    effectUnit: 'pct',
    effectLabel: 'garson hızı',
    iconKey: 'item.shoes.bogaz',
  },
  {
    id: 'pet_marti',
    slot: 'pet',
    rarity: 'epic',
    setName: 'Pet',
    name: 'Martı',
    baseEffect: 12,
    effectUnit: 'pp',
    effectLabel: 'perfect şansı',
    iconKey: 'item.pet.marti',
  },
] as const;

export const COLLECTION_ITEM_MAP: Readonly<Record<string, Tur3CollectionItemConfig>> =
  Object.fromEntries(COLLECTION_ITEMS.map((item) => [item.id, item]));

export const RARITY_LABELS: Record<ItemRarity, string> = {
  common: 'Sıradan',
  rare: 'Nadir',
  epic: 'Çok nadir',
};

export const SLOT_LABELS: Record<CollectionSlot, string> = {
  head: 'Başlık',
  apron: 'Önlük',
  shoes: 'Ayakkabı',
  pet: 'Pet',
};

// ---------------------------------------------------------------------------
// 3. Exact Tur 3 Economy & Probability Formulas (73 & 75)
// ---------------------------------------------------------------------------

export function getTur3City(cityIndex: number): Tur3CityConfig {
  const safe = Math.max(0, Math.min(TUR3_CITIES.length - 1, Math.floor(cityIndex)));
  return TUR3_CITIES[safe];
}

/** Price scale factor for a city & tour: 1.25^c × (tour===2 ? 2 : 1). */
export function getLocalPriceMultiplier(cityIndex: number, tour: TourNumber): number {
  const c = Math.max(0, Math.min(5, Math.floor(cityIndex)));
  const tourMult = tour >= 2 ? W.TOUR_2_PRICE_MULTIPLIER : 1;
  return Math.pow(W.CITY_PRICE_ESCALATION, c) * tourMult;
}

/** Round final local investment price UP once (75). */
export function scaleLocalPrice(basePrice: number, cityIndex: number, tour: TourNumber): number {
  if (basePrice <= 0) return 0;
  return Math.ceil(basePrice * getLocalPriceMultiplier(cityIndex, tour));
}

/** Recipe L -> L+1 cost: ceil(6B × G^(L-1) × 1.25^c × tourMult) (73 & 75). */
export function getRecipeLevelCost(
  baseSaleB: number,
  currentLevel: number,
  cityIndex: number,
  tour: TourNumber,
): number {
  if (currentLevel <= 0 || currentLevel >= MAX_RECIPE_LEVEL) return 0;
  const raw = W.RECIPE_LEVEL_COST_BASE_MULT * baseSaleB * Math.pow(W.RECIPE_LEVEL_COST_GROWTH, currentLevel - 1) * getLocalPriceMultiplier(cityIndex, tour);
  return Math.ceil(raw);
}

export function getRecipeUnlockCost(
  recipe: Tur3RecipeConfig,
  cityIndex: number,
  tour: TourNumber,
): number {
  return scaleLocalPrice(recipe.baseUnlockCost, cityIndex, tour);
}

/** Threshold multiplier: 1..9 -> 1, 10..24 -> 2, 25 -> 3 (73). */
export function getRecipeThresholdMultiplier(level: number): number {
  if (level >= 25) return 3;
  if (level >= 10) return 2;
  return 1;
}

/** Raw formula V = B × [1 + 0.15(L-1)] × threshold. */
export function getRecipeFormulaValueV(baseSaleB: number, level: number): number {
  if (level <= 0) return baseSaleB;
  return baseSaleB * (1 + W.RECIPE_LEVEL_VALUE_SLOPE * (level - 1)) * getRecipeThresholdMultiplier(level);
}

/** Effective plate value V = max(formula, floorValueV) (73). */
export function getRecipeEffectiveValueV(
  baseSaleB: number,
  level: number,
  floorValueV: number,
): number {
  if (level <= 0) return baseSaleB;
  return Math.max(getRecipeFormulaValueV(baseSaleB, level), floorValueV);
}

/** Effective item bonus including duplicate copy upgrades (+25% base per extra copy, max 2 extra). */
export function getCollectionItemEffectiveBonus(
  item: Tur3CollectionItemConfig,
  copies: number,
): number {
  if (copies <= 0) return 0;
  const upgradeCopies = Math.min(2, Math.max(0, copies - 1));
  return item.baseEffect * (1 + 0.25 * upgradeCopies);
}

export interface AggregatedBonuses {
  cookSpeedPct: number;
  waiterSpeedPct: number;
  tableTurnPct: number;
  saleValuePct: number;
  offlinePct: number;
  perfectChance: number; // 0..0.25
  masteryPerfectPp: number;
  petPerfectPp: number;
}

export function computeAggregatedBonuses(snapshot: Pick<Tur3Snapshot, 'masteryLevels' | 'equipped' | 'ownedItems'>): AggregatedBonuses {
  const m = snapshot.masteryLevels;
  let cookSpeedPct = (m.kitchen_speed ?? 0) * 8;
  let waiterSpeedPct = (m.hall_waiter_speed ?? 0) * 8;
  const tableTurnPct = (m.hall_table_turn ?? 0) * 10;
  let saleValuePct = (m.trade_sale_value ?? 0) * 10;
  const offlinePct = (m.trade_offline ?? 0) * 10;
  const masteryPerfectPp = (m.kitchen_perfect ?? 0) * 2;
  let petPerfectPp = 0;

  const headId = snapshot.equipped.head;
  if (headId && COLLECTION_ITEM_MAP[headId]) {
    cookSpeedPct += getCollectionItemEffectiveBonus(
      COLLECTION_ITEM_MAP[headId],
      snapshot.ownedItems[headId] ?? 0,
    );
  }
  const apronId = snapshot.equipped.apron;
  if (apronId && COLLECTION_ITEM_MAP[apronId]) {
    saleValuePct += getCollectionItemEffectiveBonus(
      COLLECTION_ITEM_MAP[apronId],
      snapshot.ownedItems[apronId] ?? 0,
    );
  }
  const shoesId = snapshot.equipped.shoes;
  if (shoesId && COLLECTION_ITEM_MAP[shoesId]) {
    waiterSpeedPct += getCollectionItemEffectiveBonus(
      COLLECTION_ITEM_MAP[shoesId],
      snapshot.ownedItems[shoesId] ?? 0,
    );
  }
  const petId = snapshot.equipped.pet;
  if (petId && COLLECTION_ITEM_MAP[petId]) {
    petPerfectPp += getCollectionItemEffectiveBonus(
      COLLECTION_ITEM_MAP[petId],
      snapshot.ownedItems[petId] ?? 0,
    );
  }

  const perfectChance = Math.min(MAX_PERFECT_CHANCE, (masteryPerfectPp + petPerfectPp) / 100);
  return {
    cookSpeedPct,
    waiterSpeedPct,
    tableTurnPct,
    saleValuePct,
    offlinePct,
    perfectChance,
    masteryPerfectPp,
    petPerfectPp,
  };
}

/** Expected plates/sec Q and permanent cash/sec R (73 & 75). */
function kitchenCapacity(snapshot: Tur3Snapshot): number {
  return Object.values(snapshot.recipes).reduce((n, r) => n + W.installedMachines(r), 0);
}

export function computeServiceMetrics(
  snapshot: Tur3Snapshot,
  override?: { tablesUnlocked?: number; chefsHired?: number; waitersHired?: number },
): {
  cookSec: number;
  carrySec: number;
  tableTurnSec: number;
  Q: number;
  avgV: number;
  permanentR: number;
  liveR: number;
  bottleneck: BottleneckKind;
} {
  const bonuses = computeAggregatedBonuses(snapshot);
  const tourDurMult = snapshot.tour >= 2 ? W.TOUR_2_WORK_DURATION_MULTIPLIER : 1;
  const cookSec = (BASE_COOK_SEC * tourDurMult) / (1 + bonuses.cookSpeedPct / 100);
  const carrySec = (BASE_CARRY_SEC * tourDurMult) / (1 + bonuses.waiterSpeedPct / 100);
  const tableTurnSec = BASE_TABLE_TURN_SEC / (1 + bonuses.tableTurnPct / 100);

  const M = override?.tablesUnlocked ?? snapshot.tablesUnlocked;
  const S = override?.chefsHired ?? snapshot.chefsHired;
  const G = override?.waitersHired ?? snapshot.waitersHired;

  const capacity = kitchenCapacity(snapshot);
  const capChef = Math.min(S, capacity) / cookSec;
  const self = snapshot.restaurantSize === 2;
  const capWaiter = self ? 2 * M / SELF_PICKUP_SEC : G / (2 * carrySec);
  const capSeat = (2 * M) / (cookSec + (self ? SELF_PICKUP_SEC : carrySec) + tableTurnSec);
  const Q = Math.min(capChef, capWaiter, capSeat);

  // Same tie order as getRevenueEstimate: seats, chefs, then waiters.
  const bottleneck: BottleneckKind = capSeat <= capChef && capSeat <= capWaiter
    ? 'seat' : capChef <= capWaiter ? 'chef' : 'waiter';

  const city = getTur3City(snapshot.cityIndex);
  let sumV = 0;
  let openCount = 0;
  for (const recipe of city.recipes) {
    const st = snapshot.recipes[recipe.slot];
    if (st && st.level > 0) {
      sumV += getRecipeEffectiveValueV(recipe.baseSaleB, st.level, st.floorValueV);
      openCount += 1;
    }
  }
  const avgV = openCount > 0 ? sumV / openCount : city.recipes[0].baseSaleB;

  const permMult =
    (1 + bonuses.saleValuePct / 100) *
    (snapshot.permanentX2 ? 2 : 1) *
    Math.max(1, snapshot.legacyFameMultiplier) *
    (1 + 2 * bonuses.perfectChance);

  const permanentR = Q * avgV * permMult;
  const liveR = permanentR * (snapshot.adBoostRemainingSec > 0 ? 2 : 1);

  return { cookSec, carrySec, tableTurnSec, Q, avgV, permanentR, liveR, bottleneck };
}

export function getBottleneckLabel(kind: BottleneckKind, snapshot?: Tur3Snapshot): string {
  if (kind === 'chef' && snapshot && snapshot.chefsHired >= kitchenCapacity(snapshot)) {
    return 'İstasyon kapasitesi dolu';
  }
  switch (kind) {
    case 'chef':
      return 'Şef yetersiz';
    case 'waiter':
      return 'Garson yetersiz';
    case 'seat':
      return 'Koltuk yetersiz';
    case 'balanced':
      return 'Servis dengeli';
  }
}

export function getCompletedRecipeCount(snapshot: Tur3Snapshot): number {
  return RECIPE_SLOTS.reduce(
    (acc, slot) => acc + ((snapshot.recipes[slot]?.level ?? 0) >= MAX_RECIPE_LEVEL ? 1 : 0),
    0,
  );
}

// ---------------------------------------------------------------------------
// 4. Pure ViewModel Builders (used directly by UI & verified by Jest tests)
// ---------------------------------------------------------------------------

export interface StandRowViewModel {
  slot: RecipeSlot;
  recipe: Tur3RecipeConfig;
  level: number;
  isLocked: boolean;
  isComplete: boolean;
  canUnlockByPrev: boolean;
  prevRecipeName: string | null;
  currentV: number;
  nextV: number;
  buyCount: number;
  buyCost: number;
  canAfford: boolean;
  missingCash: number;
  nextThresholdLevel: 10 | 25 | null;
  nextThresholdLabel: string;
  progressRatio: number;
  formattedPrice: string;
  formattedCurrentV: string;
  formattedNextV: string;
}

export function computeRecipeBuyPreview(
  recipe: Tur3RecipeConfig,
  state: Tur3RecipeState,
  prevLevel: number,
  cash: number,
  mode: BuyMode,
  cityIndex: number,
  tour: TourNumber,
): { count: number; cost: number; canAfford: boolean; isUnlock: boolean; canUnlockByPrev: boolean } {
  const canUnlockByPrev = recipe.slot === 1 || prevLevel >= UNLOCK_PREV_REQUIRED_LEVEL;
  if (state.level <= 0) {
    const cost = getRecipeUnlockCost(recipe, cityIndex, tour);
    return {
      count: 1,
      cost,
      canAfford: canUnlockByPrev && cash >= cost,
      isUnlock: true,
      canUnlockByPrev,
    };
  }
  if (state.level >= MAX_RECIPE_LEVEL) {
    return { count: 0, cost: 0, canAfford: false, isUnlock: false, canUnlockByPrev: true };
  }
  const remaining = MAX_RECIPE_LEVEL - state.level;
  if (mode === 'x1') {
    const cost = getRecipeLevelCost(recipe.baseSaleB, state.level, cityIndex, tour);
    return { count: 1, cost, canAfford: cash >= cost, isUnlock: false, canUnlockByPrev: true };
  }
  if (mode === 'x10') {
    const targetCount = Math.min(10, remaining);
    let cost = 0;
    for (let i = 0; i < targetCount; i += 1) {
      cost += getRecipeLevelCost(recipe.baseSaleB, state.level + i, cityIndex, tour);
    }
    return {
      count: targetCount,
      cost,
      canAfford: cash >= cost,
      isUnlock: false,
      canUnlockByPrev: true,
    };
  }
  // mode === 'max' (capped at 25)
  let count = 0;
  let totalCost = 0;
  for (let i = 0; i < remaining; i += 1) {
    const stepCost = getRecipeLevelCost(recipe.baseSaleB, state.level + i, cityIndex, tour);
    if (totalCost + stepCost > cash) break;
    totalCost += stepCost;
    count += 1;
  }
  if (count === 0) {
    const firstCost = getRecipeLevelCost(recipe.baseSaleB, state.level, cityIndex, tour);
    return { count: 1, cost: firstCost, canAfford: false, isUnlock: false, canUnlockByPrev: true };
  }
  return { count, cost: totalCost, canAfford: true, isUnlock: false, canUnlockByPrev: true };
}

export function buildStandRowsViewModel(snapshot: Tur3Snapshot): StandRowViewModel[] {
  const city = getTur3City(snapshot.cityIndex);
  const openVs: number[] = [];
  for (const r of city.recipes) {
    const st = snapshot.recipes[r.slot];
    if (st.level > 0) {
      openVs.push(getRecipeEffectiveValueV(r.baseSaleB, st.level, st.floorValueV));
    }
  }
  const avgOpenV = openVs.length > 0 ? openVs.reduce((a, b) => a + b, 0) / openVs.length : 0;

  return city.recipes.slice(0, snapshot.restaurantSize ?? 6).map((recipe, idx) => {
    const st = snapshot.recipes[recipe.slot];
    const prevRecipe = idx > 0 ? city.recipes[idx - 1] : null;
    const prevLevel = prevRecipe ? snapshot.recipes[prevRecipe.slot].level : MAX_RECIPE_LEVEL;
    const preview = computeRecipeBuyPreview(
      recipe,
      st,
      prevLevel,
      snapshot.cash,
      snapshot.buyMode,
      snapshot.cityIndex,
      snapshot.tour,
    );
    const isLocked = st.level <= 0;
    const isComplete = st.level >= MAX_RECIPE_LEVEL;
    const currentV = isLocked
      ? Math.max(recipe.baseSaleB, avgOpenV)
      : getRecipeEffectiveValueV(recipe.baseSaleB, st.level, st.floorValueV);
    const nextLevel = isLocked ? 1 : Math.min(MAX_RECIPE_LEVEL, st.level + Math.max(1, preview.count));
    const nextV = isLocked
      ? Math.max(recipe.baseSaleB, avgOpenV)
      : getRecipeEffectiveValueV(recipe.baseSaleB, nextLevel, st.floorValueV);

    const nextThresholdLevel: 10 | 25 | null =
      st.level < 10 ? 10 : st.level < 25 ? 25 : null;
    const nextThresholdLabel =
      nextThresholdLevel === 10
        ? 'Sv.10 · ×2'
        : nextThresholdLevel === 25
          ? 'Sv.25 · ×3'
          : 'Tam · ×3';
    const progressRatio = isComplete
      ? 1
      : isLocked
        ? 0
        : st.level < 10
          ? st.level / 10
          : (st.level - 10) / 15;

    return {
      slot: recipe.slot,
      recipe,
      level: st.level,
      isLocked,
      isComplete,
      canUnlockByPrev: preview.canUnlockByPrev,
      prevRecipeName: prevRecipe?.name ?? null,
      currentV,
      nextV,
      buyCount: preview.count,
      buyCost: preview.cost,
      canAfford: preview.canAfford,
      missingCash: Math.max(0, preview.cost - snapshot.cash),
      nextThresholdLevel,
      nextThresholdLabel,
      progressRatio,
      formattedPrice: preview.cost <= 0 ? 'Ücretsiz' : formatCurrency(preview.cost),
      formattedCurrentV: formatCurrency(currentV),
      formattedNextV: formatCurrency(nextV),
    };
  });
}

export interface HallTableRowViewModel {
  tableNumber: number; // 1..4
  seats: number; // 2
  isOpen: boolean;
  isNextToBuy: boolean;
  cost: number;
  canAfford: boolean;
  missingCash: number;
  currentR: number;
  projectedR: number;
  deltaR: number;
  pendingTipCash: number;
  pendingTipCount: number;
}

export function buildHallRowsViewModel(snapshot: Tur3Snapshot): HallTableRowViewModel[] {
  const baseMetrics = computeServiceMetrics(snapshot);
  return [1, 2, 3, 4].map((num) => {
    const isOpen = num <= snapshot.tablesUnlocked;
    const isNextToBuy = num === snapshot.tablesUnlocked + 1;
    const cost = scaleLocalPrice(BASE_TABLE_COSTS[num - 1], snapshot.cityIndex, snapshot.tour);
    const nextMetrics = isNextToBuy
      ? computeServiceMetrics(snapshot, { tablesUnlocked: num })
      : baseMetrics;
    const tipEntry = snapshot.pendingTips.byTable.find((t) => t.tableIndex === num - 1);
    return {
      tableNumber: num,
      seats: 2,
      isOpen,
      isNextToBuy,
      cost,
      canAfford: isNextToBuy && snapshot.cash >= cost,
      missingCash: Math.max(0, cost - snapshot.cash),
      currentR: baseMetrics.liveR,
      projectedR: nextMetrics.liveR,
      deltaR: Math.max(0, nextMetrics.liveR - baseMetrics.liveR),
      pendingTipCash: tipEntry?.cash ?? 0,
      pendingTipCount: tipEntry?.count ?? 0,
    };
  });
}

export interface CrewHireViewModel {
  role: 'chef' | 'waiter';
  title: string;
  count: number;
  maxCount: number;
  isMaxed: boolean;
  nextCost: number;
  canAfford: boolean;
  missingCash: number;
  currentR: number;
  projectedR: number;
  deltaR: number;
  durationSecLabel: string;
}

export function buildCrewViewModel(snapshot: Tur3Snapshot): {
  bottleneck: BottleneckKind;
  bottleneckLabel: string;
  chefs: CrewHireViewModel;
  waiters: CrewHireViewModel;
} {
  const cur = computeServiceMetrics(snapshot);
  const nextChefCost =
    snapshot.chefsHired < 4
      ? scaleLocalPrice(BASE_CHEF_COSTS[snapshot.chefsHired], snapshot.cityIndex, snapshot.tour)
      : 0;
  const nextWaiterCost =
    snapshot.restaurantSize !== 2 && snapshot.waitersHired < 4
      ? scaleLocalPrice(BASE_WAITER_COSTS[snapshot.waitersHired], snapshot.cityIndex, snapshot.tour)
      : 0;
  const nextChefM =
    snapshot.chefsHired < 4
      ? computeServiceMetrics(snapshot, { chefsHired: snapshot.chefsHired + 1 })
      : cur;
  const nextWaiterM =
    snapshot.restaurantSize !== 2 && snapshot.waitersHired < 4
      ? computeServiceMetrics(snapshot, { waitersHired: snapshot.waitersHired + 1 })
      : cur;

  return {
    bottleneck: cur.bottleneck,
    bottleneckLabel: getBottleneckLabel(cur.bottleneck, snapshot),
    chefs: {
      role: 'chef',
      title: 'Şefler',
      count: snapshot.chefsHired,
      maxCount: 4,
      isMaxed: snapshot.chefsHired >= 4,
      nextCost: nextChefCost,
      canAfford: snapshot.chefsHired < 4 && snapshot.cash >= nextChefCost,
      missingCash: Math.max(0, nextChefCost - snapshot.cash),
      currentR: cur.liveR,
      projectedR: nextChefM.liveR,
      deltaR: Math.max(0, nextChefM.liveR - cur.liveR),
      durationSecLabel: `${cur.cookSec.toFixed(2).replace('.', ',')} sn pişirme`,
    },
    waiters: {
      role: 'waiter',
      title: 'Garsonlar',
      count: snapshot.waitersHired,
      maxCount: 4,
      isMaxed: snapshot.waitersHired >= 4,
      nextCost: nextWaiterCost,
      canAfford: snapshot.restaurantSize !== 2 && snapshot.waitersHired < 4 && snapshot.cash >= nextWaiterCost,
      missingCash: Math.max(0, nextWaiterCost - snapshot.cash),
      currentR: cur.liveR,
      projectedR: nextWaiterM.liveR,
      deltaR: Math.max(0, nextWaiterM.liveR - cur.liveR),
      durationSecLabel: `${cur.carrySec.toFixed(2).replace('.', ',')} sn tek yön taşıma`,
    },
  };
}

// --- Crate Confirmation ViewModel (75 & 79 Acceptance Criteria) ---

export interface CrateItemRateRow {
  item: Tur3CollectionItemConfig;
  probabilityPct: number; // e.g. 18.75, 5.5, 0.75, 25, 0
  probabilityFormatted: string; // e.g. "%18,75"
  ownedCopies: number;
  duplicateOutcome: 'new' | 'upgrade_25pct' | 'convert_1_diamond';
  duplicateOutcomeLabel: string;
}

export interface CrateClassSummaryRow {
  rarity: ItemRarity;
  label: string;
  classTotalPct: number;
  perItemPct: number;
  formattedSummary: string; // e.g. "%75 / %18,75"
}

export interface CrateConfirmViewModel {
  crateType: CrateType;
  crateTitle: string;
  payment: CratePaymentMethod;
  isGuaranteed: boolean;
  pityCount: number;
  remainingUntilGuarantee: number | null; // null for cini
  regionBlocked: boolean;
  cost: number;
  currencyLabel: string;
  currentBalance: number;
  remainingBalance: number;
  canAfford: boolean;
  canConfirm: boolean;
  classSummaries: readonly CrateClassSummaryRow[];
  itemRates: readonly CrateItemRateRow[]; // always all 12 items!
  duplicateRuleSummary: string;
}

function roundPct(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}
function toPct(rate: number): number {
  return roundPct(rate * 100);
}

export function formatTurkishPercent(pct: number): string {
  if (Number.isInteger(pct)) return `%${pct}`;
  const str = Number(pct.toFixed(2)).toString().replace('.', ',');
  return `%${str}`;
}

export function buildCrateConfirmViewModel(
  snapshot: Pick<Tur3Snapshot, 'copperPityCount' | 'ownedItems' | 'regionPolicy' | 'copperKeys' | 'ciniKeys' | 'diamonds'>,
  crateType: CrateType,
  payment: CratePaymentMethod,
): CrateConfirmViewModel {
  const isCopper = crateType === 'copper';
  const pity = Math.max(0, Math.min(COPPER_PITY_THRESHOLD, Math.floor(snapshot.copperPityCount)));
  const isGuaranteed = isCopper && pity >= COPPER_PITY_THRESHOLD;

  // Oranlar `config/collection.ts` verisinden (motorun kullandığı tablo) türetilir; ikinci kopya yok.
  const rateSource = isGuaranteed ? GUARANTEED_COPPER_RARITY_RATES : CRATE_CONFIGS[crateType].rarityRates;
  const classTotals = {
    common: toPct(rateSource.common),
    rare: toPct(rateSource.rare),
    epic: toPct(rateSource.epic),
  } as Record<ItemRarity, number>;
  const itemsInRarity = (r: ItemRarity) => COLLECTION_ITEMS.filter((i) => i.rarity === r).length || 1;

  const rarities: readonly ItemRarity[] = ['common', 'rare', 'epic'];
  const classSummaries: CrateClassSummaryRow[] = rarities.map((rarity) => {
    const total = classTotals[rarity];
    const each = roundPct(total / itemsInRarity(rarity));
    return {
      rarity,
      label: RARITY_LABELS[rarity],
      classTotalPct: total,
      perItemPct: each,
      formattedSummary: `${formatTurkishPercent(total)} / ${formatTurkishPercent(each)}`,
    };
  });

  const itemRates: CrateItemRateRow[] = COLLECTION_ITEMS.map((item) => {
    const prob = roundPct(classTotals[item.rarity] / itemsInRarity(item.rarity));
    const copies = snapshot.ownedItems[item.id] ?? 0;
    const duplicateOutcome: CrateItemRateRow['duplicateOutcome'] =
      copies <= 0 ? 'new' : copies < 3 ? 'upgrade_25pct' : 'convert_1_diamond';
    const duplicateOutcomeLabel =
      duplicateOutcome === 'new'
        ? 'Yeni açılır'
        : duplicateOutcome === 'upgrade_25pct'
          ? `Kopya ${copies + 1}/3 · +%25 temel etki`
          : 'Tekrar · +1 Elmas';
    return {
      item,
      probabilityPct: prob,
      probabilityFormatted: formatTurkishPercent(prob),
      ownedCopies: copies,
      duplicateOutcome,
      duplicateOutcomeLabel,
    };
  });

  const regionBlocked = payment === 'diamonds' && !snapshot.regionPolicy.paidCratesEnabled;
  const cost =
    payment === 'key'
      ? 1
      : isCopper
        ? COPPER_KEY_DIAMOND_COST
        : CINI_KEY_DIAMOND_COST;
  const currentBalance =
    payment === 'key'
      ? isCopper
        ? snapshot.copperKeys
        : snapshot.ciniKeys
      : snapshot.diamonds;
  const remainingBalance = Math.max(0, currentBalance - cost);
  const canAfford = currentBalance >= cost;

  return {
    crateType,
    crateTitle: isCopper ? 'Bakır Erzak Kutusu' : 'Çini Baharat Çekmecesi',
    payment,
    isGuaranteed,
    pityCount: pity,
    remainingUntilGuarantee: isCopper ? Math.max(0, COPPER_PITY_THRESHOLD + 1 - pity) : null,
    regionBlocked,
    cost,
    currencyLabel:
      payment === 'key'
        ? isCopper
          ? 'Bakır Anahtar'
          : 'Çini Anahtar'
        : 'Elmas',
    currentBalance,
    remainingBalance,
    canAfford,
    canConfirm: canAfford && !regionBlocked,
    classSummaries,
    itemRates,
    duplicateRuleSummary:
      'İlk kopya eşyayı açar. 2. ve 3. kopyalar temel etkiyi +%25 artırır. 4. ve sonraki kopyalar +1 elmasa dönüşür.',
  };
}

// --- Mastery Reset ViewModel (75 & 79 Acceptance Criteria) ---

export interface MasteryResetEffectDiff {
  nodeId: MasteryNodeId;
  title: string;
  beforeLabel: string;
  afterLabel: string;
}

export interface MasteryResetViewModel {
  spentPoints: number;
  isTreeEmpty: boolean;
  freeResetAvailable: boolean;
  canReset: boolean;
  disabledReason: string | null;
  effectDiffs: readonly MasteryResetEffectDiff[];
}

export function computeMasterySpentPoints(levels: Record<MasteryNodeId, number>): number {
  let spent = 0;
  for (const node of MASTERY_NODES) {
    const lv = Math.max(0, Math.min(3, Math.floor(levels[node.id] ?? 0)));
    for (let t = 0; t < lv; t += 1) {
      spent += node.tierCosts[t];
    }
  }
  return spent;
}

export function buildMasteryResetViewModel(snapshot: Tur3Snapshot): MasteryResetViewModel {
  const spentPoints = computeMasterySpentPoints(snapshot.masteryLevels);
  const isTreeEmpty = spentPoints <= 0;
  const effectDiffs: MasteryResetEffectDiff[] = [];

  for (const node of MASTERY_NODES) {
    const lv = Math.max(0, Math.min(3, Math.floor(snapshot.masteryLevels[node.id] ?? 0)));
    if (lv > 0) {
      const val = lv * node.perTierValue;
      const beforeLabel =
        node.effectUnit === 'pct'
          ? `+%${val} ${node.shortEffectLabel}`
          : `+${val} puan ${node.shortEffectLabel}`;
      const afterLabel =
        node.effectUnit === 'pct'
          ? `+%0 ${node.shortEffectLabel}`
          : `+0 puan ${node.shortEffectLabel}`;
      effectDiffs.push({
        nodeId: node.id,
        title: node.title,
        beforeLabel,
        afterLabel,
      });
    }
  }

  let disabledReason: string | null = null;
  if (isTreeEmpty) {
    disabledReason = 'Ağaç boş — harcanmış ustalık puanı yok (hakkın korunur).';
  } else if (!snapshot.masteryFreeResetAvailable) {
    disabledReason = 'Bu tur ve konumdaki ücretsiz sıfırlama hakkı kullanıldı.';
  }

  return {
    spentPoints,
    isTreeEmpty,
    freeResetAvailable: snapshot.masteryFreeResetAvailable,
    canReset: !isTreeEmpty && snapshot.masteryFreeResetAvailable,
    disabledReason,
    effectDiffs,
  };
}

// --- World Move & Tour 2 ViewModel (73, 75, 79) ---

export interface MoveConfirmViewModel {
  stage: ReturnType<typeof restaurantStage>;
  completedCount: number;
  isSixOfSix: boolean;
  currentCity: Tur3CityConfig;
  nextCity: Tur3CityConfig | null;
  nextCityLockedByWave: boolean;
  isLastCity: boolean;
  canMoveToNextCity: boolean;
  canStartTour2: boolean;
  isTour2FinalComplete: boolean;
  blockedByPendingOffline: boolean;
  blockedByActiveAd: boolean;
  pendingOfflineCash: number;
  pendingTipsCount: number;
  pendingTipsCash: number;
  grantsFirstMoveOfflineCap: boolean;
  ciniKeyAlreadyAwardedHere: boolean;
  lossLines: readonly string[];
  keptLines: readonly string[];
}

export function buildMoveConfirmViewModel(snapshot: Tur3Snapshot): MoveConfirmViewModel {
  const completedCount = getCompletedRecipeCount(snapshot);
  const stage = restaurantStage(snapshot.cityIndex, snapshot.restaurantSize);
  const isSixOfSix = completedCount >= 6;
  const currentCity = getTur3City(snapshot.cityIndex);
  const isLastCity = snapshot.cityIndex >= TUR3_CITIES.length - 1;
  const nextCity = isLastCity ? null : getTur3City(snapshot.cityIndex + 1);
  const nextCityLockedByWave =
    !stage.next && nextCity !== null && nextCity.index > snapshot.maxPlayableCityIndex;
  const blockedByPendingOffline = snapshot.pendingOffline !== null;
  const blockedByActiveAd = snapshot.adOpen;
  const canMoveToNextCity =
    completedCount >= stage.count &&
    (stage.next !== null || nextCity !== null) &&
    !nextCityLockedByWave &&
    !blockedByPendingOffline &&
    !blockedByActiveAd;
  const canStartTour2 =
    isSixOfSix &&
    isLastCity &&
    snapshot.tour === 1 &&
    snapshot.maxPlayableCityIndex >= TUR3_CITIES.length - 1 &&
    !blockedByPendingOffline &&
    !blockedByActiveAd;
  const isTour2FinalComplete = isSixOfSix && isLastCity && snapshot.tour === 2;

  const lossLines: string[] = [
    'Yerel nakit ve bu şubenin kazancı',
    'Bu restoranın tarif seviyeleri ve makineleri',
    'Masalar, şefler, garsonlar ve kuyruktaki siparişler',
    snapshot.pendingTips.count > 0
      ? `Masalarda toplanmamış ${snapshot.pendingTips.count} bahşiş (${formatCurrency(snapshot.pendingTips.totalCash)}) silinir`
      : 'Masalarda toplanmamış bahşişler silinir',
  ];

  const keptLines: string[] = [
    'Elmaslar, bakır ve çini anahtarlar, bakır garanti sayacı',
    'Koleksiyon, takılı giysiler ve pet',
    'Ustalık puanları ve yetenekler',
    'Kalıcı ×2, Reklamsız, aktif destek süresi ve çevrimdışı tavan',
    'Toplam teslim sayacı ve istatistikler',
  ];

  return {
    stage,
    completedCount,
    isSixOfSix,
    currentCity,
    nextCity,
    nextCityLockedByWave,
    isLastCity,
    canMoveToNextCity,
    canStartTour2,
    isTour2FinalComplete,
    blockedByPendingOffline,
    blockedByActiveAd,
    pendingOfflineCash: snapshot.pendingOffline?.baseEarned ?? 0,
    pendingTipsCount: snapshot.pendingTips.count,
    pendingTipsCash: snapshot.pendingTips.totalCash,
    grantsFirstMoveOfflineCap: stage.next === null && snapshot.tour === 1 && !snapshot.firstMoveCapGranted,
    ciniKeyAlreadyAwardedHere: snapshot.completedCitiesInTour.includes(snapshot.cityIndex),
    lossLines,
    keptLines,
  };
}

// --- Time Warp Confirm ViewModel (73 §3) ---

export interface TimeWarpConfirmViewModel {
  config: Tur3TimeWarpConfig;
  unlocked: boolean;
  previewCash: number;
  currentDiamonds: number;
  remainingDiamonds: number;
  canAfford: boolean;
  canConfirm: boolean;
  blockedReason: string | null;
}

export function buildTimeWarpConfirmViewModel(
  snapshot: Tur3Snapshot,
  warpId: TimeWarpId,
): TimeWarpConfirmViewModel {
  const config = TIME_WARP_ITEMS.find((t) => t.id === warpId) ?? TIME_WARP_ITEMS[1];
  const unlocked = snapshot.timeWarpUnlocked || snapshot.tablesUnlocked >= 2 || snapshot.totalMoves >= 1;
  // Permanent expected R only — temporary boost excluded (73 §3).
  const previewCash = Math.floor(Math.max(0, snapshot.permanentR) * config.durationSec);
  const canAfford = snapshot.diamonds >= config.costDiamonds;
  const remainingDiamonds = Math.max(0, snapshot.diamonds - config.costDiamonds);
  let blockedReason: string | null = null;
  if (!unlocked) {
    blockedReason = 'İkinci masayı aç veya ilk kez taşın.';
  } else if (previewCash <= 0) {
    blockedReason = 'Şu an kazanç ₺0 — önce servisi başlat.';
  } else if (!canAfford) {
    blockedReason = `${formatDiamonds(config.costDiamonds - snapshot.diamonds)} elmas eksik.`;
  }

  return {
    config,
    unlocked,
    previewCash,
    currentDiamonds: snapshot.diamonds,
    remainingDiamonds,
    canAfford,
    canConfirm: unlocked && previewCash > 0 && canAfford,
    blockedReason,
  };
}

// ---------------------------------------------------------------------------
// 5. Default Local Fallback Adapter (bridges v2 store until Neon-1 publishes v3)
// ---------------------------------------------------------------------------

function createDefaultMasteryLevels(): Record<MasteryNodeId, number> {
  return {
    kitchen_speed: 0,
    kitchen_perfect: 0,
    hall_waiter_speed: 0,
    hall_table_turn: 0,
    trade_sale_value: 0,
    trade_offline: 0,
  };
}

export function createSampleSnapshot(overrides?: Partial<Tur3Snapshot>): Tur3Snapshot {
  const baseRecipes: Record<RecipeSlot, Tur3RecipeState> = {
    1: { slot: 1, level: 1, floorValueV: 0 },
    2: { slot: 2, level: 0, floorValueV: 0 },
    3: { slot: 3, level: 0, floorValueV: 0 },
    4: { slot: 4, level: 0, floorValueV: 0 },
    5: { slot: 5, level: 0, floorValueV: 0 },
    6: { slot: 6, level: 0, floorValueV: 0 },
  };
  const base: Tur3Snapshot = {
    tour: 1,
    cityIndex: 0,
    maxPlayableCityIndex: 0, // First wave: Türkiye only; ABD "Yakında" (79)
    usingSharedRoomFallback: false,
    serviceStarted: true,
    cash: 0,
    diamonds: 0,
    buyMode: 'x1',
    permanentR: 0.95,
    liveR: 0.95,
    legacyFameMultiplier: 1,
    permanentX2: false,
    removeAds: false,
    adBoostRemainingSec: 0,
    offlineCapSec: 7200,
    diamondOfflineCapUpgrades: 0,
    firstMoveCapGranted: false,
    totalMoves: 0,
    recipes: baseRecipes,
    tablesUnlocked: 1,
    chefsHired: 1,
    waitersHired: 1,
    bottleneck: 'seat',
    priority: { activeOrderId: null, cooldownRemainingSec: 0, eligibleWaitingCount: 0 },
    pendingTips: { count: 0, totalCash: 0, byTable: [] },
    pendingOffline: null,
    adOpen: false,
    offerer: { visible: false, rewardCash: 0, remainingSec: 0, offerId: null, rewardKind: 'cash', boostSec: 0 },
    masteryLevels: createDefaultMasteryLevels(),
    masteryPointsAvailable: 0,
    masteryPointsTotalEarned: 0,
    masteryFreeResetAvailable: true,
    copperKeys: 0,
    ciniKeys: 0,
    totalDeliveries: 0,
    nextCopperKeyInDeliveries: 20,
    copperPityCount: 0,
    completedCitiesInTour: [],
    ownedItems: {},
    equipped: { head: null, apron: null, shoes: null, pet: null },
    regionPolicy: { paidCratesEnabled: false, reason: 'default_off' },
    timeWarpUnlocked: false,
  };
  const merged: Tur3Snapshot = {
    ...base,
    ...overrides,
    recipes: overrides?.recipes ?? base.recipes,
    masteryLevels: overrides?.masteryLevels ?? base.masteryLevels,
    equipped: overrides?.equipped ?? base.equipped,
    regionPolicy: overrides?.regionPolicy ?? base.regionPolicy,
  };
  const metrics = computeServiceMetrics(merged);
  return {
    ...merged,
    permanentR: overrides?.permanentR ?? metrics.permanentR,
    liveR: overrides?.liveR ?? metrics.liveR,
    bottleneck: overrides?.bottleneck ?? metrics.bottleneck,
    usingSharedRoomFallback:
      overrides?.usingSharedRoomFallback ?? merged.cityIndex > merged.maxPlayableCityIndex,
  };
}

/** Sample states mirroring Astra's 3 acceptance scenes + edge states (79). */
export const SAMPLE_INITIAL_SNAPSHOT: Tur3Snapshot = createSampleSnapshot({
  serviceStarted: false,
  cash: 0,
  diamonds: 10,
});

export const SAMPLE_BUSY_SALON_SNAPSHOT: Tur3Snapshot = createSampleSnapshot({
  cash: 14500,
  diamonds: 85,
  tablesUnlocked: 3,
  chefsHired: 2,
  waitersHired: 2,
  timeWarpUnlocked: true,
  recipes: {
    1: { slot: 1, level: 25, floorValueV: 0 },
    2: { slot: 2, level: 16, floorValueV: 15 },
    3: { slot: 3, level: 11, floorValueV: 60 },
    4: { slot: 4, level: 4, floorValueV: 120 },
    5: { slot: 5, level: 0, floorValueV: 0 },
    6: { slot: 6, level: 0, floorValueV: 0 },
  },
  priority: { activeOrderId: 'ord_42', cooldownRemainingSec: 9, eligibleWaitingCount: 3 },
  pendingTips: {
    count: 2,
    totalCash: 420,
    byTable: [
      { tableIndex: 0, count: 1, cash: 180, minRemainingSec: 8 },
      { tableIndex: 1, count: 1, cash: 240, minRemainingSec: 11 },
    ],
  },
  masteryPointsAvailable: 1,
  masteryPointsTotalEarned: 1,
  copperKeys: 2,
  totalDeliveries: 135,
  nextCopperKeyInDeliveries: 85,
  copperPityCount: 7,
});

export const SAMPLE_SIX_OF_SIX_SNAPSHOT: Tur3Snapshot = createSampleSnapshot({
  cash: 950000,
  diamonds: 140,
  tablesUnlocked: 4,
  chefsHired: 4,
  waitersHired: 4,
  timeWarpUnlocked: true,
  recipes: {
    1: { slot: 1, level: 25, floorValueV: 0 },
    2: { slot: 2, level: 25, floorValueV: 15 },
    3: { slot: 3, level: 25, floorValueV: 60 },
    4: { slot: 4, level: 25, floorValueV: 240 },
    5: { slot: 5, level: 25, floorValueV: 900 },
    6: { slot: 6, level: 25, floorValueV: 3000 },
  },
  completedCitiesInTour: [0],
  ciniKeys: 1,
  copperKeys: 3,
  masteryPointsAvailable: 2,
  masteryPointsTotalEarned: 6,
  masteryLevels: {
    kitchen_speed: 2,
    kitchen_perfect: 1,
    hall_waiter_speed: 0,
    hall_table_turn: 0,
    trade_sale_value: 0,
    trade_offline: 0,
  },
});

export const SAMPLE_PITY_29_SNAPSHOT: Tur3Snapshot = createSampleSnapshot({
  cash: 50000,
  diamonds: 120,
  copperKeys: 1,
  ciniKeys: 1,
  copperPityCount: 29,
  ownedItems: {
    head_susam: 3,
    apron_lale: 1,
    pet_marti: 2,
  },
  regionPolicy: { paidCratesEnabled: true, reason: 'allowed' },
});

/**
 * Inert default adapter: serves SAMPLE_BUSY_SALON_SNAPSHOT and rejects every command.
 * Real money/progress comes ONLY from the engine through `createStoreAdapter`
 * (tur3StoreAdapter.ts) injected by `Tur3Provider` / `Tur3StoreProvider`.
 * UI never mutates cash in this file.
 */
export function createStaticAdapter(snapshot: Tur3Snapshot = SAMPLE_BUSY_SALON_SNAPSHOT): Tur3Adapter {
  const reject = (): ActionResult => ({ ok: false, reason: 'adapter_not_bound' });
  const actions: Tur3Actions = {
    startService: reject,
    setBuyMode: () => {},
    buyRecipe: reject,
    buyTable: reject,
    hireChef: reject,
    hireWaiter: reject,
    moveToNextCity: async () => reject(),
    startSecondTour: async () => reject(),
    upgradeMastery: reject,
    resetMastery: async () => reject(),
    openCrate: async (_crateType, _payment, requestId) => ({
      ok: false,
      requestId,
      reason: 'save_failed',
    }),
    equipItem: reject,
    buyTimeWarp: async () => ({ ok: false, reason: 'locked' }),
    acceptOfferer: async () => reject(),
    dismissOfferer: () => {},
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    actions,
  };
}

const defaultAdapter = createStaticAdapter();
const Tur3Context = createContext<Tur3Adapter>(defaultAdapter);

export function Tur3Provider({
  adapter,
  children,
}: {
  adapter: Tur3Adapter;
  children: React.ReactNode;
}) {
  return React.createElement(Tur3Context.Provider, { value: adapter }, children);
}

export function useTur3Adapter(): Tur3Adapter {
  return useContext(Tur3Context);
}

export function useTur3Selection<T>(select: (snapshot: Tur3Snapshot) => T): T {
  const adapter = useTur3Adapter();
  const stable = useShallow(select);
  const read = () => stable(adapter.getSnapshot());
  return useSyncExternalStore(adapter.subscribe, read, read);
}

export function useTur3Snapshot(): Tur3Snapshot {
  const adapter = useContext(Tur3Context);
  return useSyncExternalStore(adapter.subscribe, adapter.getSnapshot, adapter.getSnapshot);
}

export function useTur3Actions(): Tur3Actions {
  const adapter = useContext(Tur3Context);
  return useMemo(() => adapter.actions, [adapter]);
}

// ---------------------------------------------------------------------------
// Kasa açma oturumu (saf durum makinesi; tek Sheet: onay -> işlem -> sonuç / anlaşılır hata)
// ---------------------------------------------------------------------------
//
// Garantiler (75 & 79 Kabul):
//  - Bir onay = bir `requestId`. Belirsiz kayıt hatasında (save_failed / busy / istisna) AYNI requestId ile
//    yeniden denenir; store `transactionId` ile uzlaştırır (ikinci çekiliş / ikinci kesinti olmaz).
//  - Belirsiz durumdayken bakiye (son anahtar tükenmiş, elmas düşmüş) yeniden denemeyi ENGELLEMEZ ve
//    yeni bir kasa açmayı ENGELLER (`begin` -> 'unresolved').
//  - Ödül (haptic/duyuru/eşya) yalnız kalıcı başarıdan (`outcome.ok`) sonra gösterilir.
//  - Kazanılan eşya katalogda yoksa sessiz kapanmaz: `unknown_item` hatası gösterilir.

export type CrateSheetPhase = 'idle' | 'confirm' | 'processing' | 'result' | 'error';
export type CrateErrorKind =
  | 'region_blocked'
  | 'insufficient'
  | 'unresolved'
  | 'rejected'
  | 'unknown_item';

export interface CrateSessionError {
  kind: CrateErrorKind;
  message: string;
  /** true: aynı requestId ile "Kaydı doğrula / tekrar dene" sunulur. */
  retryable: boolean;
}

export interface CrateSessionState {
  phase: CrateSheetPhase;
  /** Sheet görünür mü (belirsiz durumda kapatılabilir, oturum yaşar). */
  open: boolean;
  crateType: CrateType | null;
  payment: CratePaymentMethod | null;
  /** Onay başına tek kimlik; yalnız ilk onayda üretilir, terminal sonuçta temizlenir. */
  requestId: string | null;
  /** Gösterilen (kalıcı) sonucun kimliği; "Tamam"/"Hemen tak" sonrası tüketim bununla yapılır. */
  resultId: string | null;
  /** Sonuç kapanma sonrası diskten geri getirildi (aynı çekiliş, ikinci çekiliş değil). */
  restored: boolean;
  vm: CrateConfirmViewModel | null;
  outcome: CrateOpenOutcome | null;
  error: CrateSessionError | null;
  attempts: number;
}

export type CrateBeginResult = 'opened' | 'unresolved' | 'region_blocked' | 'busy';
export type CrateConfirmResult =
  | 'success'
  | 'ignored'
  | 'blocked'
  | 'insufficient'
  | 'unresolved'
  | 'rejected'
  | 'unknown_item';

export interface CrateSessionDeps {
  openCrate: Tur3Actions['openCrate'];
  getSnapshot(): Tur3Snapshot;
  /** Diskten sunulmamış son sonucu bulur (kimliksiz). */
  recover?(): Promise<CrateOpenOutcome | null>;
  /** Sonuç tüketildi. */
  acknowledge?(requestId: string): Promise<boolean>;
  /** Yalnız kalıcı başarıdan sonra çağrılır (haptic + erişilebilirlik duyurusu). */
  onSuccess?(outcome: CrateOpenOutcome, item: Tur3CollectionItemConfig): void;
  onBlocked?(info: { crateType: CrateType; payment: CratePaymentMethod; reason: string }): void;
  makeRequestId?(crateType: CrateType, payment: CratePaymentMethod, seq: number): string;
}

export interface CrateSession {
  getState(): CrateSessionState;
  subscribe(listener: () => void): () => void;
  begin(crateType: CrateType, payment: CratePaymentMethod): CrateBeginResult;
  /** Onay ve "tekrar dene" aynı yoldur: requestId varsa yeniden kullanılır. */
  confirm(): Promise<CrateConfirmResult>;
  /** Onay aşamasındaki görünümü canlı bakiye/oranlarla tazeler (işlem başladıktan sonra donar). */
  refresh(): void;
  close(): void;
  /** Belirsiz işlem varken Sheet'i yeniden açar. */
  resume(): boolean;
  /**
   * Açılışta/sekme dönüşünde: diskte onaylı ama sunulmamış sonucu geri getirir (sonuç ekranı).
   * Başka bir akış açıkken veya kasa işlenirken hiçbir şey yapmaz. Aynı sonuç ikinci kez gösterilmez.
   */
  restore(): Promise<'restored' | 'none' | 'skipped'>;
  /** Gösterilen sonucu tüketir ("Tamam" / başarılı "Hemen tak") ve Sheet'i kapatır. İkinci çağrı etkisiz. */
  consumeResult(): Promise<boolean>;
  hasUnresolved(): boolean;
}

export const CRATE_IDLE_STATE: CrateSessionState = {
  phase: 'idle',
  open: false,
  crateType: null,
  payment: null,
  requestId: null,
  resultId: null,
  restored: false,
  vm: null,
  outcome: null,
  error: null,
  attempts: 0,
};

const CRATE_UNRESOLVED_MESSAGE =
  'Kayıt doğrulanamadı. Aynı işlem tekrar denenir; ikinci kez ücretlendirilmezsin ve ikinci eşya çekilmez.';

export function createCrateSession(deps: CrateSessionDeps): CrateSession {
  let state: CrateSessionState = CRATE_IDLE_STATE;
  const listeners = new Set<() => void>();
  let inFlight = false;
  let seq = 0;

  const set = (next: Partial<CrateSessionState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };
  const reset = () => {
    state = CRATE_IDLE_STATE;
    listeners.forEach((l) => l());
  };
  const hasUnresolved = () =>
    state.requestId !== null && state.error?.kind === 'unresolved';

  const makeId = (crateType: CrateType, payment: CratePaymentMethod): string => {
    seq += 1;
    if (deps.makeRequestId) return deps.makeRequestId(crateType, payment, seq);
    const rand = Math.random().toString(36).slice(2, 8);
    return `crate_${crateType}_${payment}_${Date.now().toString(36)}_${seq}_${rand}`;
  };

  const unresolved = (outcome: CrateOpenOutcome | null): CrateConfirmResult => {
    set({
      phase: 'error',
      open: true,
      outcome: outcome && !outcome.ok ? outcome : state.outcome,
      error: { kind: 'unresolved', message: CRATE_UNRESOLVED_MESSAGE, retryable: true },
    });
    return 'unresolved';
  };

  let consuming: Promise<boolean> | null = null;
  let restoring = false;
  const consume = (): Promise<boolean> => {
    if (consuming) return consuming;
    const id = state.resultId;
    const consumable = state.phase === 'result' || state.error?.kind === 'unknown_item';
    if (!consumable) return Promise.resolve(false);
    // Arayüz hemen kapanır; tüketim hatası sonucu sonraki açılışta tekrar gösterir (sessiz kayıp yok).
    reset();
    consuming = (async () => {
      try {
        return id && deps.acknowledge ? await deps.acknowledge(id) : true;
      } catch {
        return false;
      } finally {
        consuming = null;
      }
    })();
    return consuming;
  };

  return {
    getState: () => state,
    consumeResult: consume,
    async restore() {
      if (restoring || inFlight || consuming || state.phase !== 'idle' || !deps.recover) return 'skipped';
      restoring = true;
      let outcome: CrateOpenOutcome | null = null;
      try {
        outcome = await deps.recover();
      } catch {
        outcome = null;
      } finally {
        restoring = false;
      }
      // Beklerken kullanıcı başka bir kasa başlattıysa üstüne yazma.
      if (!outcome || !outcome.ok || state.phase !== 'idle' || inFlight) return outcome ? 'skipped' : 'none';
      const item = outcome.itemId ? COLLECTION_ITEM_MAP[outcome.itemId] : undefined;
      if (!item) {
        set({
          phase: 'error',
          open: true,
          resultId: outcome.requestId,
          restored: true,
          outcome,
          error: {
            kind: 'unknown_item',
            message: 'Kasa açıldı ve kaydedildi ama eşya gösterilemedi. Gardırop veya Pet sekmesinden kontrol edebilirsin.',
            retryable: false,
          },
        });
        return 'restored';
      }
      set({ phase: 'result', open: true, resultId: outcome.requestId, restored: true, outcome, error: null });
      return 'restored';
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    hasUnresolved,
    begin(crateType, payment) {
      if (inFlight || state.phase === 'processing') return 'busy';
      // Belirsiz bir işlem varken yeni kasa AÇILMAZ: önce o uzlaştırılır.
      if (hasUnresolved()) {
        set({ open: true });
        return 'unresolved';
      }
      const snap = deps.getSnapshot();
      if (payment === 'diamonds' && !snap.regionPolicy.paidCratesEnabled) {
        deps.onBlocked?.({
          crateType,
          payment,
          reason: snap.regionPolicy.reason ?? 'region_blocked',
        });
        return 'region_blocked';
      }
      state = {
        ...CRATE_IDLE_STATE,
        phase: 'confirm',
        open: true,
        crateType,
        payment,
        vm: buildCrateConfirmViewModel(snap, crateType, payment),
      };
      listeners.forEach((l) => l());
      return 'opened';
    },
    refresh() {
      if (state.phase !== 'confirm' || !state.crateType || !state.payment) return;
      set({ vm: buildCrateConfirmViewModel(deps.getSnapshot(), state.crateType, state.payment) });
    },
    close() {
      if (state.phase === 'processing' || inFlight) return;
      if ((state.phase === 'result' || state.error?.kind === 'unknown_item') && state.resultId) {
        void consume();
        return;
      }
      if (hasUnresolved()) {
        set({ open: false });
        return;
      }
      reset();
    },
    resume() {
      if (!hasUnresolved()) return false;
      set({ open: true });
      return true;
    },
    async confirm() {
      if (inFlight || state.phase === 'processing') return 'ignored';
      if (state.phase !== 'confirm' && !hasUnresolved()) return 'ignored';
      const { crateType, payment } = state;
      if (!crateType || !payment) return 'ignored';

      const retrying = state.requestId !== null;
      if (!retrying) {
        // Canlı yeniden denetim: bölge bayrağı ve bakiye onay anında.
        const live = deps.getSnapshot();
        const liveVm = buildCrateConfirmViewModel(live, crateType, payment);
        if (liveVm.regionBlocked) {
          deps.onBlocked?.({
            crateType,
            payment,
            reason: live.regionPolicy.reason ?? 'region_blocked',
          });
          set({
            phase: 'error',
            vm: liveVm,
            error: {
              kind: 'region_blocked',
              message: 'Bu bölgede elmasla kasa açılışı şu an kapalı. Elmas kesilmedi; anahtarını kullanabilirsin.',
              retryable: false,
            },
          });
          return 'blocked';
        }
        if (!liveVm.canAfford) {
          set({
            phase: 'error',
            vm: liveVm,
            error: {
              kind: 'insufficient',
              message: payment === 'key' ? 'Anahtarın yok. Hiçbir şey kesilmedi.' : 'Yetersiz elmas. Hiçbir şey kesilmedi.',
              retryable: false,
            },
          });
          return 'insufficient';
        }
      }

      const requestId = state.requestId ?? makeId(crateType, payment);
      inFlight = true;
      set({
        phase: 'processing',
        requestId,
        error: null,
        attempts: state.attempts + 1,
      });

      let outcome: CrateOpenOutcome;
      try {
        outcome = await deps.openCrate(crateType, payment, requestId);
      } catch {
        inFlight = false;
        return unresolved(null);
      }
      inFlight = false;

      if (outcome.ok) {
        const item = outcome.itemId ? COLLECTION_ITEM_MAP[outcome.itemId] : undefined;
        if (!item) {
          // Kalıcı ama gösterilemeyen sonuç: sessiz kapanma yok, ödül duyurma yok.
          set({
            phase: 'error',
            requestId: null,
            resultId: outcome.requestId,
            outcome,
            error: {
              kind: 'unknown_item',
              message: 'Kasa açıldı ve kaydedildi ama eşya gösterilemedi. Gardırop veya Pet sekmesinden kontrol edebilirsin.',
              retryable: false,
            },
          });
          return 'unknown_item';
        }
        set({ phase: 'result', requestId: null, resultId: outcome.requestId, restored: false, outcome, error: null });
        deps.onSuccess?.(outcome, item);
        return 'success';
      }

      switch (outcome.reason) {
        case 'region_blocked':
          set({
            phase: 'error',
            requestId: null,
            outcome,
            error: {
              kind: 'region_blocked',
              message: 'Bu bölgede elmasla kasa açılışı kapalı. Elmas kesilmedi.',
              retryable: false,
            },
          });
          deps.onBlocked?.({ crateType, payment, reason: 'region_blocked' });
          return 'blocked';
        case 'insufficient_keys':
        case 'insufficient_diamonds':
          set({
            phase: 'error',
            requestId: null,
            outcome,
            error: { kind: 'insufficient', message: 'Yetersiz bakiye. Hiçbir şey kesilmedi.', retryable: false },
          });
          return 'insufficient';
        case 'rejected':
          if (!outcome.committed) {
            set({
              phase: 'error',
              requestId: null,
              outcome,
              error: { kind: 'rejected', message: 'Kasa şu an açılamadı. Hiçbir şey kesilmedi.', retryable: false },
            });
            return 'rejected';
          }
          return unresolved(outcome);
        default:
          // save_failed | busy | duplicate_request | tanımsız -> aynı kimlikle uzlaştır.
          return unresolved(outcome);
      }
    },
  };
}
