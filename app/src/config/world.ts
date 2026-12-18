import type {
  BusinessId,
  CityIndex,
  RecipeConfig,
  SlotIndex,
  WorldCityConfig,
} from '../store/types';

// ---------------------------------------------------------------------------
// Core Economy & Service Constants (73 + 75)
// ---------------------------------------------------------------------------

export const SLOT_INDICES: readonly SlotIndex[] = [0, 1, 2, 3, 4, 5] as const;

export const LEGACY_SLOT_BUSINESS_IDS: readonly [
  BusinessId,
  BusinessId,
  BusinessId,
  BusinessId,
  BusinessId,
  BusinessId,
] = ['simit', 'cay', 'doner', 'lahmacun', 'baklava', 'kafe'] as const;

/** Base plate sale value B per slot (identical across all 6 world stops). */
export const SLOT_BASE_VALUES: readonly [number, number, number, number, number, number] = [
  5, 20, 80, 320, 1_280, 5_120,
] as const;

/** Base recipe unlock cash cost per slot at city 0, tour 1. */
export const SLOT_BASE_UNLOCK_COSTS: readonly [
  number,
  number,
  number,
  number,
  number,
  number,
] = [0, 300, 1_200, 4_800, 19_200, 76_800] as const;

/** Maximum recipe level (25 = full/mastered). */
export const MAX_RECIPE_LEVEL = 25;
export const SECOND_PORTION_LEVEL = 10;

export function stationCapacity(level: number): number {
  return level <= 0 ? 0 : level < SECOND_PORTION_LEVEL ? 1 : level < 25 ? 2 : 3;
}

/** Old saves have no unopened crates. A newly earned machine only works after installation. */
export function installedMachines(recipe: {level: number; machines?: number}): number {
  const capacity = stationCapacity(recipe.level);
  if (recipe.machines == null || !Number.isInteger(recipe.machines)) return capacity;
  return Math.min(capacity, Math.max(1, recipe.machines));
}

/** Required level on previous slot before unlocking the next slot. */
export const UNLOCK_PREREQUISITE_LEVEL = 10;

/**
 * Recipe upgrade cost formula parameters: `6 * B * G^(L-1) * priceMult`.
 * Keep first upgrade unchanged. Raise the per-level multiplier from 1.22 to 1.24
 * to slow later levels across the multi-restaurant routes.
 */
export const RECIPE_LEVEL_COST_BASE_MULT = 6;
export const RECIPE_LEVEL_COST_GROWTH = 1.24;

/** Plate value linear slope per level above 1: `B * (1 + 0.15 * (L - 1)) * threshold`. */
export const RECIPE_LEVEL_VALUE_SLOPE = 0.15;

/** City price escalation base (`1.25^cityIndex`). */
export const CITY_PRICE_ESCALATION = 1.25;

/** Tour 2 local price multiplier on top of `1.25^cityIndex`. */
export const TOUR_2_PRICE_MULTIPLIER = 2;

/** Tour 2 cooking and two-way waiter travel duration multiplier. */
export const TOUR_2_WORK_DURATION_MULTIPLIER = 1.15;

/** Dining tables (2 seats each): 1st free, 2nd..4th base cash cost. */
export const MAX_TABLES = 4;
export const SEATS_PER_TABLE = 2;
export const TABLE_BASE_COSTS: readonly [number, number, number, number] = [
  0, 40, 600, 6_000,
] as const;

/** Shared kitchen chefs: 1st free, 2nd..4th base cash cost. */
export const MAX_CHEFS = 4;
export const CHEF_BASE_COSTS: readonly [number, number, number, number] = [
  0, 180, 2_400, 18_000,
] as const;

/** Hall waiters: 1st free, 2nd..4th base cash cost. */
export const MAX_WAITERS = 4;
export const WAITER_BASE_COSTS: readonly [number, number, number, number] = [
  0, 100, 1_500, 12_000,
] as const;

/** Base service durations in seconds (Tour 1, before speed bonuses). */
export const BASE_COOK_SEC = 3.0;
export const BASE_CARRY_SEC = 1.5;
export const BASE_RETURN_SEC = 1.5;
export const BASE_TURNOVER_SEC = 6.0;
export const RUSH_DURATION_SEC = 45;
export const RUSH_COOLDOWN_SEC = 180;
export const RUSH_TURNOVER_FACTOR = 1 / 3;

/** Perfect plate payout multiplier & global probability cap (25%). */
export const PERFECT_SALE_MULTIPLIER = 3;
export const MAX_PERFECT_CHANCE = 0.25;

/** Active service manual interaction parameters (75). */
export const PRIORITY_COOLDOWN_SEC = 15;
export const TIP_DELIVERY_INTERVAL = 5;
export const TIP_DURATION_SEC = 12;
export const TIP_BASE_VALUE_RATIO = 0.25;

/** Copper key delivery milestones (20th real delivery, then every 100). */
export const COPPER_KEY_FIRST_DELIVERY = 20;
export const COPPER_KEY_REPEAT_INTERVAL = 100;

/** Offer Man ("Para teklif eden adam") pacing & limits (73). */
export const AD_GLOBAL_SILENCE_SEC = 60;
export const OFFER_FIRST_MIN_PLAY_SEC = 90;
export const OFFER_FIRST_MIN_DELIVERIES = 5;
export const OFFER_COOLDOWN_SEC = 300;
export const OFFER_WAIT_DURATION_SEC = 25;
export const OFFER_REWARD_SECONDS_OF_R = 90;
/** Minimum active seconds between two x2-boost visitor displays (and only when no timed boost is active). */
export const OFFER_BOOST_MIN_INTERVAL_SEC = 600;
/** The visitor can be tapped/begun only during the first 23 active seconds of its 25 s visit. */
export const OFFER_TAPPABLE_SEC = 23;
export const OFFER_MAX_PER_SESSION = 3;
export const OFFER_MAX_PER_DAY = 6;

/** Offer Man animation phase boundaries within the 25s visit window. */
export const OFFER_ARRIVE_SEC = 2;
export const OFFER_LEAVE_SEC = 2;

/** Legacy v2 frozen fame multiplier per claimed Fame point (`1 + 0.15 * claimedFame`). */
export const LEGACY_FAME_MULTIPLIER_PER_POINT = 0.15;

// ---------------------------------------------------------------------------
// 6 World Stops & 36 Recipes (75 exact specification)
// ---------------------------------------------------------------------------

function buildCityRecipes(
  cityIndex: CityIndex,
  defs: readonly [
    { name: string; iconKey: string },
    { name: string; iconKey: string },
    { name: string; iconKey: string },
    { name: string; iconKey: string },
    { name: string; iconKey: string },
    { name: string; iconKey: string },
  ],
): readonly [
  RecipeConfig,
  RecipeConfig,
  RecipeConfig,
  RecipeConfig,
  RecipeConfig,
  RecipeConfig,
] {
  return defs.map((d, i) => {
    const slotIndex = i as SlotIndex;
    return {
      id: `${cityIndex}:${slotIndex}` as const,
      cityIndex,
      slotIndex,
      name: d.name,
      iconKey: d.iconKey,
      legacyBusinessId: LEGACY_SLOT_BUSINESS_IDS[slotIndex],
      baseValue: SLOT_BASE_VALUES[slotIndex],
      baseUnlockCost: SLOT_BASE_UNLOCK_COSTS[slotIndex],
    };
  }) as unknown as readonly [
    RecipeConfig,
    RecipeConfig,
    RecipeConfig,
    RecipeConfig,
    RecipeConfig,
    RecipeConfig,
  ];
}

export const WORLD_CITIES: readonly [
  WorldCityConfig,
  WorldCityConfig,
  WorldCityConfig,
  WorldCityConfig,
  WorldCityConfig,
  WorldCityConfig,
] = [
  {
    index: 0,
    countryCode: 'TR',
    country: 'Türkiye',
    city: 'İstanbul',
    district: 'Kadıköy',
    displayName: 'Türkiye · İstanbul, Kadıköy',
    roomDescription: 'Çini duvar, taş avlu, bakır davlumbaz ve taş fırın',
    roomTheme: 'kadikoy',
    legacyName: 'Mahalle Pazarı',
    recipes: buildCityRecipes(0, [
      { name: 'Simit', iconKey: 'food_simit' },
      { name: 'Midye dolma', iconKey: 'food_midye_dolma' },
      { name: 'Döner dürüm', iconKey: 'food_doner_durum' },
      { name: 'Lahmacun', iconKey: 'food_lahmacun' },
      { name: 'Baklava', iconKey: 'food_baklava' },
      { name: 'İskender kebap', iconKey: 'food_iskender_kebap' },
    ]),
  },
  {
    index: 1,
    countryCode: 'US',
    country: 'ABD',
    city: 'New York',
    district: 'Brooklyn',
    displayName: 'ABD · New York, Brooklyn',
    roomDescription: 'Tuğla duvar, mozaik zemin, çelik ızgara ve pizza fırını',
    roomTheme: 'brooklyn',
    legacyName: 'Kadıköy Çarşısı',
    recipes: buildCityRecipes(1, [
      { name: 'Pretzel', iconKey: 'food_pretzel' },
      { name: 'Krem peynirli bagel', iconKey: 'food_bagel' },
      { name: 'Hot dog', iconKey: 'food_hot_dog' },
      { name: 'Dilim pizza', iconKey: 'food_pizza_slice' },
      { name: 'Cheeseburger', iconKey: 'food_cheeseburger' },
      { name: 'Füme etli pastrami sandviç', iconKey: 'food_pastrami' },
    ]),
  },
  {
    index: 2,
    countryCode: 'JP',
    country: 'Japonya',
    city: 'Osaka',
    district: 'Namba',
    displayName: 'Japonya · Osaka, Namba',
    roomDescription: 'Ahşap kafes, gri karo, düz ızgara ve takoyaki kalıbı',
    roomTheme: 'namba',
    legacyName: 'İstiklal Caddesi',
    recipes: buildCityRecipes(2, [
      { name: 'Onigiri', iconKey: 'food_onigiri' },
      { name: 'Takoyaki', iconKey: 'food_takoyaki' },
      { name: 'Gyoza', iconKey: 'food_gyoza' },
      { name: 'Kitsune udon', iconKey: 'food_kitsune_udon' },
      { name: 'Okonomiyaki', iconKey: 'food_okonomiyaki' },
      { name: 'Tonkatsu', iconKey: 'food_tonkatsu' },
    ]),
  },
  {
    index: 3,
    countryCode: 'DE',
    country: 'Almanya',
    city: 'Berlin',
    district: 'Kreuzberg',
    displayName: 'Almanya · Berlin, Kreuzberg',
    roomDescription: 'Sırlı karo, terrazzo zemin, fırın ve sıcak servis tezgâhı',
    roomTheme: 'kreuzberg',
    legacyName: 'Gaziantep Çarşısı',
    recipes: buildCityRecipes(3, [
      { name: 'Brezel', iconKey: 'food_brezel' },
      { name: 'Kartoffelpuffer', iconKey: 'food_kartoffelpuffer' },
      { name: 'Currywurst', iconKey: 'food_currywurst' },
      { name: 'Frikadelle', iconKey: 'food_frikadelle' },
      { name: 'Käsespätzle', iconKey: 'food_kasespatzle' },
      { name: 'Sauerbraten', iconKey: 'food_sauerbraten' },
    ]),
  },
  {
    index: 4,
    countryCode: 'ES',
    country: 'İspanya',
    city: 'Madrid',
    district: 'La Latina',
    displayName: 'İspanya · Madrid, La Latina',
    roomDescription: 'Seramik duvar, toprak karo, tapas tezgâhı ve tava ocağı',
    roomTheme: 'la_latina',
    legacyName: 'Boğaz Hattı',
    recipes: buildCityRecipes(4, [
      { name: 'Churros', iconKey: 'food_churros' },
      { name: 'Pan con tomate', iconKey: 'food_pan_con_tomate' },
      { name: 'Patatas bravas', iconKey: 'food_patatas_bravas' },
      { name: 'Tortilla española', iconKey: 'food_tortilla' },
      { name: 'Bocadillo de calamares', iconKey: 'food_bocadillo' },
      { name: 'Cocido madrileño', iconKey: 'food_cocido' },
    ]),
  },
  {
    index: 5,
    countryCode: 'BR',
    country: 'Brezilya',
    city: 'São Paulo',
    district: 'Bixiga',
    displayName: 'Brezilya · São Paulo, Bixiga',
    roomDescription: 'Desenli karo, beton zemin, cam vitrin ve hamur işi fırını',
    roomTheme: 'bixiga',
    legacyName: 'Lezzet İmparatorluğu',
    recipes: buildCityRecipes(5, [
      { name: 'Pão de queijo', iconKey: 'food_pao_de_queijo' },
      { name: 'Coxinha', iconKey: 'food_coxinha' },
      { name: 'Pastel de queijo', iconKey: 'food_pastel_de_queijo' },
      { name: 'Tapioca com coco', iconKey: 'food_tapioca' },
      { name: 'Bauru', iconKey: 'food_bauru' },
      { name: 'Feijoada', iconKey: 'food_feijoada' },
    ]),
  },
] as const;

/** All 36 recipes flattened in world route order. */
export const ALL_RECIPES: readonly RecipeConfig[] = WORLD_CITIES.flatMap(
  (c) => c.recipes,
);

/** Look up a world stop by `cityIndex` (clamped 0..5). */
export function getWorldCity(cityIndex: number): WorldCityConfig {
  const clamped = Math.max(0, Math.min(5, Math.floor(cityIndex))) as CityIndex;
  return WORLD_CITIES[clamped];
}

/** Look up a specific recipe config by `(cityIndex, slotIndex)`. */
export function getRecipeConfig(
  cityIndex: CityIndex,
  slotIndex: SlotIndex,
): RecipeConfig {
  return WORLD_CITIES[cityIndex].recipes[slotIndex];
}
