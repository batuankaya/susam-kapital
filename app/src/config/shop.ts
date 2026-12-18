import type { IAPProduct } from '../services/types';
import type { DiamondItemId, DiamondShopItemConfig, IAPProductId } from '../store/types';

// ---------------------------------------------------------------------------
// Offline, Boost, Time Warp & Starter Pack Timing Constants (73 + 75)
// ---------------------------------------------------------------------------

/** Base offline earnings cap in seconds (2 hours). */
export const BASE_OFFLINE_CAP_SEC = 7_200;

/** Offline cap increment granted by each diamond upgrade or first travel (+2 hours). */
export const OFFLINE_CAP_STEP_SEC = 7_200;

/** Maximum possible offline earnings cap in seconds (8 hours). */
export const MAX_OFFLINE_CAP_SEC = 28_800;

/** Maximum number of diamond +2h offline cap upgrades purchasable. */
export const MAX_DIAMOND_OFFLINE_CAP_UPGRADES = 2;

/** Offline earnings base efficiency ratio (`0.20 * R`, boosted by Trade mastery). */
export const OFFLINE_BASE_EFFICIENCY = 0.20;

/** Minimum offline elapsed time (seconds) before displaying the welcome-back modal. */
export const MIN_OFFLINE_MODAL_SEC = 60;

/** Real seconds of x2 income granted by one verified courtyard-visitor boost reward (10 minutes). */
export const AD_BOOST_ADD_SEC = 600;

/** Maximum stackable duration for the 2x Income Boost (8 hours). */
export const AD_BOOST_MAX_SEC = 28_800;

/** Time warp durations in seconds (73 §3). */
export const TIME_WARP_10M_SEC = 600;
export const TIME_WARP_1H_SEC = 3_600;
export const TIME_WARP_4H_SEC = 14_400;

/** Legacy constants kept for reference/migration safety. */
export const RUSH_REWARD_SEC = 1_800;
export const RUSH_COOLDOWN_SEC = 900;

/** Limited-time Starter Pack availability window after first trigger (24 hours). */
export const STARTER_PACK_DURATION_SEC = 86_400;

/** Minimum active play time (seconds) required before Starter Pack can trigger. */
export const STARTER_PACK_MIN_PLAY_SEC = 150;

/** Consecutive active stall seconds (nothing affordable) required for Starter Pack friction trigger. */
export const STARTER_PACK_STALL_SEC = 45;

// ---------------------------------------------------------------------------
// Mock In-App Purchase Catalog
// ---------------------------------------------------------------------------

export const IAP_PRODUCTS: readonly IAPProduct[] = [
  {
    id: 'starter_pack',
    title: 'Başlangıç Paketi',
    description: '300 Elmas + 4 Saat ×2 Gelir Desteği',
    priceTRY: 49.99,
    priceFormatted: '₺49,99',
    oneTime: true,
    badge: 'Tek Seferlik',
    diamonds: 300,
    boostSec: 14_400,
  },
  {
    id: 'diamonds_small',
    title: 'Avuç Elmas',
    description: '80 Elmas anında hesabına eklenir.',
    priceTRY: 29.99,
    priceFormatted: '₺29,99',
    oneTime: false,
    diamonds: 80,
  },
  {
    id: 'diamonds_medium',
    title: 'Kese Elmas',
    description: '500 Elmas anında hesabına eklenir.',
    priceTRY: 149.99,
    priceFormatted: '₺149,99',
    oneTime: false,
    badge: 'En Popüler',
    diamonds: 500,
  },
  {
    id: 'diamonds_large',
    title: 'Sandık Elmas',
    description: '1.200 Elmas anında hesabına eklenir.',
    priceTRY: 299.99,
    priceFormatted: '₺299,99',
    oneTime: false,
    badge: 'En İyi Değer',
    diamonds: 1_200,
  },
  {
    id: 'remove_ads',
    title: 'Reklamları Kaldır',
    description:
      'Oyundaki tüm ödüllü reklam ödülleri (Çevrimdışı ×2, Avlu ziyaretçisi teklifleri) reklam izlemeden verilir.',
    priceTRY: 119.99,
    priceFormatted: '₺119,99',
    oneTime: true,
    badge: 'Kalıcı',
    removesAds: true,
  },
] as const;

export const IAP_PRODUCT_MAP: Readonly<Record<IAPProductId, IAPProduct>> = {
  starter_pack: IAP_PRODUCTS[0],
  diamonds_small: IAP_PRODUCTS[1],
  diamonds_medium: IAP_PRODUCTS[2],
  diamonds_large: IAP_PRODUCTS[3],
  remove_ads: IAP_PRODUCTS[4],
};

// ---------------------------------------------------------------------------
// Diamond Shop Items (73 §3)
// ---------------------------------------------------------------------------

export const DIAMOND_SHOP_ITEMS: readonly DiamondShopItemConfig[] = [
  {
    id: 'time_warp_10m',
    title: '10 Dk Zaman Atlama',
    description: '10 dakikalık kalıcı beklenen geliri anında kasana al.',
    costDiamonds: 6,
    warpDurationSec: TIME_WARP_10M_SEC,
  },
  {
    id: 'time_warp_1h',
    title: '1 Saat Zaman Atlama',
    description: '1 saatlik kalıcı beklenen geliri anında kasana al.',
    costDiamonds: 30,
    warpDurationSec: TIME_WARP_1H_SEC,
  },
  {
    id: 'time_warp_4h',
    title: '4 Saat Zaman Atlama',
    description: '4 saatlik kalıcı beklenen geliri anında kasana al.',
    costDiamonds: 100,
    warpDurationSec: TIME_WARP_4H_SEC,
  },
  {
    id: 'offline_cap_plus_2h',
    title: 'Çevrimdışı Kasa +2 Saat',
    description:
      'Çevrimdışı kazanç biriktirme süreni kalıcı +2 saat artır (en fazla 2 kez).',
    costDiamonds: 150,
    maxPurchases: MAX_DIAMOND_OFFLINE_CAP_UPGRADES,
  },
  {
    id: 'permanent_x2',
    title: 'Kalıcı ×2 Gelir',
    description: 'Tüm şehirlerde ve tariflerde gelirini kalıcı olarak 2 katına çıkarır.',
    costDiamonds: 400,
    maxPurchases: 1,
  },
] as const;

export const DIAMOND_SHOP_MAP: Readonly<
  Record<DiamondItemId, DiamondShopItemConfig>
> = {
  time_warp_10m: DIAMOND_SHOP_ITEMS[0],
  time_warp_1h: DIAMOND_SHOP_ITEMS[1],
  time_warp_4h: DIAMOND_SHOP_ITEMS[2],
  offline_cap_plus_2h: DIAMOND_SHOP_ITEMS[3],
  permanent_x2: DIAMOND_SHOP_ITEMS[4],
};
