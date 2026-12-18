import type { CityConfig, UpgradeConfig } from '../store/types';

/** Cash denominator used in the Fame square-root prestige formula (2e11 = ₺200 Mr; first threshold 7 Fame ≈ ₺98 Mr). */
export const PRESTIGE_BASE_CASH = 200_000_000_000;

/** Scale factor applied to sqrt(lifetimeCash / PRESTIGE_BASE_CASH). */
export const PRESTIGE_FAME_SCALE = 10;

/** Minimum claimable Fame Points required before a player can trigger prestige. */
export const MIN_PRESTIGE_FAME = 7;

/** Additive global income multiplier bonus granted by each claimed Fame Point (+15%). */
export const FAME_MULTIPLIER_PER_POINT = 0.15;

/** Cash-purchasable upgrades (3 per business + 2 global festival upgrades). */
export const UPGRADES: readonly UpgradeConfig[] = [
  // Simit Tezgâhı
  {
    id: 'simit_upg_1',
    name: 'Çifte Kavrulmuş Susam',
    description: 'Simit Tezgâhı geliri ×2',
    targetBusinessId: 'simit',
    multiplier: 2,
    cost: 750,
  },
  {
    id: 'simit_upg_2',
    name: 'Üzüm Pekmezi Kazanı',
    description: 'Simit Tezgâhı geliri ×2',
    targetBusinessId: 'simit',
    multiplier: 2,
    cost: 7_500,
  },
  {
    id: 'simit_upg_3',
    name: 'Taş Fırın Simit Hattı',
    description: 'Simit Tezgâhı geliri ×3',
    targetBusinessId: 'simit',
    multiplier: 3,
    cost: 75_000,
  },

  // Çay Ocağı
  {
    id: 'cay_upg_1',
    name: 'İnce Belli Bardak Seti',
    description: 'Çay Ocağı geliri ×2',
    targetBusinessId: 'cay',
    multiplier: 2,
    cost: 12_000,
  },
  {
    id: 'cay_upg_2',
    name: 'Bakır Semaver',
    description: 'Çay Ocağı geliri ×2',
    targetBusinessId: 'cay',
    multiplier: 2,
    cost: 120_000,
  },
  {
    id: 'cay_upg_3',
    name: 'Rize İlk Sürgün Harman',
    description: 'Çay Ocağı geliri ×3',
    targetBusinessId: 'cay',
    multiplier: 3,
    cost: 1_200_000,
  },

  // Döner Büfesi
  {
    id: 'doner_upg_1',
    name: 'Odun Ateşi Ocağı',
    description: 'Döner Büfesi geliri ×2',
    targetBusinessId: 'doner',
    multiplier: 2,
    cost: 250_000,
  },
  {
    id: 'doner_upg_2',
    name: 'Özel Sos & Taze Lavaş',
    description: 'Döner Büfesi geliri ×2',
    targetBusinessId: 'doner',
    multiplier: 2,
    cost: 2_500_000,
  },
  {
    id: 'doner_upg_3',
    name: 'Yaprak Et Marinasyonu',
    description: 'Döner Büfesi geliri ×3',
    targetBusinessId: 'doner',
    multiplier: 3,
    cost: 25_000_000,
  },

  // Lahmacun Fırını
  {
    id: 'lahmacun_upg_1',
    name: 'Zırh Kıyması Hazırlığı',
    description: 'Lahmacun Fırını geliri ×2',
    targetBusinessId: 'lahmacun',
    multiplier: 2,
    cost: 6_000_000,
  },
  {
    id: 'lahmacun_upg_2',
    name: 'Kara Fırın Kubbesi',
    description: 'Lahmacun Fırını geliri ×2',
    targetBusinessId: 'lahmacun',
    multiplier: 2,
    cost: 60_000_000,
  },
  {
    id: 'lahmacun_upg_3',
    name: 'Bol Yeşillik & Sumak Servisi',
    description: 'Lahmacun Fırını geliri ×3',
    targetBusinessId: 'lahmacun',
    multiplier: 3,
    cost: 600_000_000,
  },

  // Baklavacı
  {
    id: 'baklava_upg_1',
    name: 'Boz Antep Fıstığı',
    description: 'Baklavacı geliri ×2',
    targetBusinessId: 'baklava',
    multiplier: 2,
    cost: 150_000_000,
  },
  {
    id: 'baklava_upg_2',
    name: '40 Kat İnce Yufka',
    description: 'Baklavacı geliri ×2',
    targetBusinessId: 'baklava',
    multiplier: 2,
    cost: 1_500_000_000,
  },
  {
    id: 'baklava_upg_3',
    name: 'Urfa Sade Yağı',
    description: 'Baklavacı geliri ×3',
    targetBusinessId: 'baklava',
    multiplier: 3,
    cost: 15_000_000_000,
  },

  // Gurme Kafe
  {
    id: 'kafe_upg_1',
    name: 'Közde Türk Kahvesi',
    description: 'Gurme Kafe geliri ×2',
    targetBusinessId: 'kafe',
    multiplier: 2,
    cost: 4_000_000_000,
  },
  {
    id: 'kafe_upg_2',
    name: 'Üçüncü Nesil Kavurma',
    description: 'Gurme Kafe geliri ×2',
    targetBusinessId: 'kafe',
    multiplier: 2,
    cost: 40_000_000_000,
  },
  {
    id: 'kafe_upg_3',
    name: 'Boğaz Manzaralı Teras',
    description: 'Gurme Kafe geliri ×3',
    targetBusinessId: 'kafe',
    multiplier: 3,
    cost: 400_000_000_000,
  },

  // Küresel Yükseltmeler
  {
    id: 'global_festival_1',
    name: 'Mahalle Lezzet Şenliği',
    description: 'Tüm işletmelerin geliri ×2',
    targetBusinessId: 'all',
    multiplier: 2,
    cost: 500_000,
  },
  {
    id: 'global_guide_2',
    name: 'Gurme Şehir Rehberi',
    description: 'Tüm işletmelerin geliri ×2',
    targetBusinessId: 'all',
    multiplier: 2,
    cost: 50_000_000,
  },
] as const;

/** Lookup table of upgrade configs by ID. */
export const UPGRADE_MAP: Readonly<Record<string, UpgradeConfig>> =
  Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

/** City tiers unlocked through successive prestiges. */
export const CITIES: readonly CityConfig[] = [
  {
    index: 0,
    name: 'Mahalle Pazarı',
    subtitle: 'Küçük bir simit tezgâhıyla başlayan yolculuk',
    emoji: '🏘️',
  },
  {
    index: 1,
    name: 'Kadıköy Çarşısı',
    subtitle: 'Vapurlardan inen acıkmış kalabalıklar',
    emoji: '⛴️',
  },
  {
    index: 2,
    name: 'İstiklal Caddesi',
    subtitle: 'Günün her saati hareketli sokak lezzetleri',
    emoji: '🚋',
  },
  {
    index: 3,
    name: 'Gaziantep Çarşısı',
    subtitle: 'Ustaların ve taş fırınların başkenti',
    emoji: '🔥',
  },
  {
    index: 4,
    name: 'Boğaz Hattı',
    subtitle: 'İki kıtayı buluşturan gurme zinciri',
    emoji: '🌉',
  },
  {
    index: 5,
    name: 'Lezzet İmparatorluğu',
    subtitle: 'Türkiye genelinde efsaneleşmiş sokak markası',
    emoji: '👑',
  },
] as const;
