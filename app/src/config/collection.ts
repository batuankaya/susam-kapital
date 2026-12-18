import type {
  CollectionItemConfig,
  CollectionItemId,
  CollectionSlot,
  CrateConfig,
  CrateType,
  ItemRarity,
} from '../store/types';

export const COLLECTION_SLOTS: readonly CollectionSlot[] = [
  'hat',
  'apron',
  'shoes',
  'pet',
] as const;

export const ITEM_RARITIES: readonly ItemRarity[] = [
  'common',
  'rare',
  'epic',
] as const;

/** Maximum copy level before excess duplicates convert to diamonds (copy 1 unlocks, 2 & 3 add +25% each). */
export const MAX_ITEM_COPIES = 3;

/** Additional effect ratio per duplicate copy (copy 2 -> 1.25x, copy 3 -> 1.50x). */
export const DUPLICATE_COPY_BONUS_STEP = 0.25;

/** Diamonds awarded when drawing a 4th+ duplicate of an already maxed (3-copy) item. */
export const DUPLICATE_OVERFLOW_DIAMONDS = 1;

/** Consecutive non-epic copper crate count at which the next copper crate guarantees an epic. */
export const COPPER_PITY_GUARANTEE_AT = 29;

/** Storefront country codes where paid (diamond) random crates are strictly blocked (75). */
export const RESTRICTED_PAID_CRATE_REGIONS: ReadonlySet<string> = new Set([
  'BE',
  'NL',
]);

/** All 12 collection items (4 slots × 3 rarities) per 73 & 79. */
export const COLLECTION_ITEMS: readonly CollectionItemConfig[] = [
  // Başlık (+5% / +10% / +20% pişirme hızı)
  {
    id: 'hat_susam',
    slot: 'hat',
    rarity: 'common',
    name: 'Susam Başlık',
    atlasPart: 'susam',
    iconKey: 'item_hat_susam',
    stat: 'cookSpeed',
    baseEffect: 0.05,
  },
  {
    id: 'hat_lale',
    slot: 'hat',
    rarity: 'rare',
    name: 'Lale Başlık',
    atlasPart: 'lale',
    iconKey: 'item_hat_lale',
    stat: 'cookSpeed',
    baseEffect: 0.1,
  },
  {
    id: 'hat_bogaz',
    slot: 'hat',
    rarity: 'epic',
    name: 'Boğaz Başlık',
    atlasPart: 'bogaz',
    iconKey: 'item_hat_bogaz',
    stat: 'cookSpeed',
    baseEffect: 0.2,
  },
  // Önlük (+8% / +16% / +32% satış)
  {
    id: 'apron_susam',
    slot: 'apron',
    rarity: 'common',
    name: 'Susam Önlük',
    atlasPart: 'susam',
    iconKey: 'item_apron_susam',
    stat: 'salesBonus',
    baseEffect: 0.08,
  },
  {
    id: 'apron_lale',
    slot: 'apron',
    rarity: 'rare',
    name: 'Lale Önlük',
    atlasPart: 'lale',
    iconKey: 'item_apron_lale',
    stat: 'salesBonus',
    baseEffect: 0.16,
  },
  {
    id: 'apron_bogaz',
    slot: 'apron',
    rarity: 'epic',
    name: 'Boğaz Önlük',
    atlasPart: 'bogaz',
    iconKey: 'item_apron_bogaz',
    stat: 'salesBonus',
    baseEffect: 0.32,
  },
  // Ayakkabı (+5% / +10% / +20% garson hızı)
  {
    id: 'shoes_susam',
    slot: 'shoes',
    rarity: 'common',
    name: 'Susam Ayakkabı',
    atlasPart: 'susam',
    iconKey: 'item_shoes_susam',
    stat: 'waiterSpeed',
    baseEffect: 0.05,
  },
  {
    id: 'shoes_lale',
    slot: 'shoes',
    rarity: 'rare',
    name: 'Lale Ayakkabı',
    atlasPart: 'lale',
    iconKey: 'item_shoes_lale',
    stat: 'waiterSpeed',
    baseEffect: 0.1,
  },
  {
    id: 'shoes_bogaz',
    slot: 'shoes',
    rarity: 'epic',
    name: 'Boğaz Ayakkabı',
    atlasPart: 'bogaz',
    iconKey: 'item_shoes_bogaz',
    stat: 'waiterSpeed',
    baseEffect: 0.2,
  },
  // Pet (+3 / +6 / +12 yüzde puan perfect)
  {
    id: 'pet_serce',
    slot: 'pet',
    rarity: 'common',
    name: 'Serçe',
    atlasPart: 'serce',
    iconKey: 'item_pet_serce',
    stat: 'perfectChance',
    baseEffect: 0.03,
  },
  {
    id: 'pet_tekir',
    slot: 'pet',
    rarity: 'rare',
    name: 'Tekir',
    atlasPart: 'tekir',
    iconKey: 'item_pet_tekir',
    stat: 'perfectChance',
    baseEffect: 0.06,
  },
  {
    id: 'pet_marti',
    slot: 'pet',
    rarity: 'epic',
    name: 'Martı',
    atlasPart: 'marti',
    iconKey: 'item_pet_marti',
    stat: 'perfectChance',
    baseEffect: 0.12,
  },
] as const;

export const COLLECTION_ITEM_MAP: Readonly<
  Record<CollectionItemId, CollectionItemConfig>
> = Object.fromEntries(
  COLLECTION_ITEMS.map((item) => [item.id, item]),
) as Record<CollectionItemId, CollectionItemConfig>;

/** Items grouped by rarity in deterministic slot order (`hat`, `apron`, `shoes`, `pet`). */
export const COLLECTION_ITEMS_BY_RARITY: Readonly<
  Record<ItemRarity, readonly [CollectionItemConfig, CollectionItemConfig, CollectionItemConfig, CollectionItemConfig]>
> = {
  common: [
    COLLECTION_ITEM_MAP.hat_susam,
    COLLECTION_ITEM_MAP.apron_susam,
    COLLECTION_ITEM_MAP.shoes_susam,
    COLLECTION_ITEM_MAP.pet_serce,
  ],
  rare: [
    COLLECTION_ITEM_MAP.hat_lale,
    COLLECTION_ITEM_MAP.apron_lale,
    COLLECTION_ITEM_MAP.shoes_lale,
    COLLECTION_ITEM_MAP.pet_tekir,
  ],
  epic: [
    COLLECTION_ITEM_MAP.hat_bogaz,
    COLLECTION_ITEM_MAP.apron_bogaz,
    COLLECTION_ITEM_MAP.shoes_bogaz,
    COLLECTION_ITEM_MAP.pet_marti,
  ],
};

/** Crate definitions and rarity probability tables (75). */
export const CRATE_CONFIGS: Readonly<Record<CrateType, CrateConfig>> = {
  copper: {
    type: 'copper',
    name: 'Bakır Erzak Kutusu',
    keyName: 'Bakır Anahtar',
    diamondCost: 20,
    rarityRates: {
      common: 0.75,
      rare: 0.22,
      epic: 0.03,
    },
  },
  cini: {
    type: 'cini',
    name: 'Çini Baharat Çekmecesi',
    keyName: 'Çini Anahtar',
    diamondCost: 60,
    rarityRates: {
      common: 0.4,
      rare: 0.45,
      epic: 0.15,
    },
  },
};

export const GUARANTEED_COPPER_RARITY_RATES: Readonly<Record<ItemRarity, number>> = {
  common: 0,
  rare: 0,
  epic: 1,
};
