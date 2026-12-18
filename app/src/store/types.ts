/**
 * Core v3 domain, configuration, runtime state, room view, selector,
 * region-compliance, migration, and Zustand store types for "Susam Kapital" (Tur 3).
 *
 * Designed for strict TypeScript (TS 6.0.3) and Zustand 5 with plain,
 * JSON-serializable, immutable-friendly state shapes.
 *
 * Binding design references:
 * - tartisma/73_astra_tur3_tasarim.md (M1 guarantees, balance targets)
 * - tartisma/74_kullanici_yanitlar.md (user decisions)
 * - tartisma/75_astra_tur3_nihai.md (Tur 3 economy, 36 recipes, 2 tours, crates)
 * - tartisma/79_astra_3d_karar.md (Wave 1 Turkey boundary, sprite/room contract)
 */

// ---------------------------------------------------------------------------
// Core v3 Domain ID Unions
// ---------------------------------------------------------------------------

/** Player world tour number (1 = first tour with mastery, 2 = harder second tour). */
export type TourNumber = 1 | 2;

/** Zero-based world stop index (0 = İstanbul .. 5 = São Paulo). */
export type CityIndex = 0 | 1 | 2 | 3 | 4 | 5;

/** Zero-based recipe slot index within a city's 6-recipe menu. */
export type SlotIndex = 0 | 1 | 2 | 3 | 4 | 5;

/** Canonical recipe ID formed from location and slot (`"<cityIndex>:<slotIndex>"`). */
export type RecipeId = `${CityIndex}:${SlotIndex}`;

/** Room visual theme IDs; non-Wave-1 cities render with `'shared_fallback'` when gated. */
export type RoomThemeId =
  | 'kadikoy'
  | 'brooklyn'
  | 'namba'
  | 'kreuzberg'
  | 'la_latina'
  | 'bixiga'
  | 'shared_fallback';

/** Legacy v2 business ID union preserved strictly for v2 -> v3 migration & quest mapping. */
export type BusinessId =
  | 'simit'
  | 'cay'
  | 'doner'
  | 'lahmacun'
  | 'baklava'
  | 'kafe';

/** Bulk-purchase quantity selector used in recipe upgrade buttons (capped at level 25). */
export type BuyMode = 'x1' | 'x10' | 'max';

/** Kitchen / hall staff role. */
export type StaffRole = 'chef' | 'waiter';

/** Bottleneck classification shown in HUD / Hall / Team panels. */
export type BottleneckKind = 'chef' | 'waiter' | 'table';

/** Mastery skill tree branch. */
export type MasteryBranch = 'kitchen' | 'hall' | 'trade';

/** Unique identifier for each of the 6 mastery nodes (3 roots + 3 specializations). */
export type MasteryNodeId =
  | 'kitchen_speed'
  | 'kitchen_perfect'
  | 'hall_waiter_speed'
  | 'hall_turnover_speed'
  | 'trade_sales'
  | 'trade_offline';

/** Wardrobe / pet collection slot. */
export type CollectionSlot = 'hat' | 'apron' | 'shoes' | 'pet';

/** Collection item rarity tier. */
export type ItemRarity = 'common' | 'rare' | 'epic';

/** All 12 unique collection item IDs (4 slots × 3 rarities). */
export type CollectionItemId =
  | 'hat_susam'
  | 'hat_lale'
  | 'hat_bogaz'
  | 'apron_susam'
  | 'apron_lale'
  | 'apron_bogaz'
  | 'shoes_susam'
  | 'shoes_lale'
  | 'shoes_bogaz'
  | 'pet_serce'
  | 'pet_tekir'
  | 'pet_marti';

/** Atlas part name corresponding to Neon-5 manifest convention (`role.slot.part`). */
export type AtlasWearablePart = 'susam' | 'lale' | 'bogaz';
export type AtlasPetPart = 'serce' | 'tekir' | 'marti';

/** Crate types. */
export type CrateType = 'copper' | 'cini';

/** Payment method for opening a crate (separate buttons; never auto-switched). */
export type CratePaymentMethod = 'key' | 'diamonds';

/** Real-money In-App Purchase product identifiers. */
export type IAPProductId =
  | 'starter_pack'
  | 'diamonds_small'
  | 'diamonds_medium'
  | 'diamonds_large'
  | 'remove_ads';

/** Premium items purchasable with diamonds in the in-game shop. */
export type DiamondItemId =
  | 'time_warp_10m'
  | 'time_warp_1h'
  | 'time_warp_4h'
  | 'permanent_x2'
  | 'offline_cap_plus_2h';

/** Rewarded video ad placement / reward categories. */
export type AdRewardKind =
  | 'offline_x2'
  | 'income_boost_x2'
  | 'offer_man'
  | 'customer_rush';

/** Supported progression quest criteria types (v3 + legacy compatibility). */
export type QuestType =
  | 'total_deliveries'
  | 'recipe_level'
  | 'unlock_recipe'
  | 'team_count'
  | 'tables_owned'
  | 'earn_cash'
  | 'travel_count'
  | 'business_level'
  | 'unlock_business'
  | 'hire_manager'
  | 'total_taps'
  | 'buy_upgrade'
  | 'prestige_count';

/** Analytics event names emitted atomically or via service layer. */
export type V3AnalyticsEventName =
  | 'session_start'
  | 'session_end'
  | 'retention_day'
  | 'first_service_completed'
  | 'recipe_unlocked'
  | 'recipe_upgraded'
  | 'recipe_maxed'
  | 'table_purchased'
  | 'chef_hired'
  | 'waiter_hired'
  | 'order_prioritized'
  | 'tip_collected'
  | 'city_traveled'
  | 'second_tour_started'
  | 'mastery_upgraded'
  | 'mastery_reset'
  | 'crate_rates_view'
  | 'crate_blocked'
  | 'crate_open'
  | 'item_equipped'
  | 'time_warp_purchased'
  | 'offer_man_shown'
  | 'offer_man_accepted'
  | 'offer_man_claimed'
  | 'offer_man_dismissed'
  | 'offline_modal_shown'
  | 'offline_claimed'
  | 'ad_offer_shown'
  | 'ad_offer_accepted'
  | 'ad_completed'
  | 'ad_cancelled'
  | 'reward_granted'
  | 'quest_shown'
  | 'quest_completed'
  | 'quest_claimed'
  | 'starter_pack_offered'
  | 'starter_pack_dismissed'
  | 'purchase_initiated'
  | 'first_purchase'
  | 'purchase_completed'
  | 'purchase_cancelled'
  | 'purchase_failed'
  | 'diamond_spent'
  | 'clock_anomaly'
  | 'migration_v2_to_v3_completed';

// ---------------------------------------------------------------------------
// Content Wave & Region Compliance Contracts
// ---------------------------------------------------------------------------

/** Content rollout config gating Wave 1 (Turkey only) vs Full 6-city / 2-tour route. */
export interface ContentWaveConfig {
  /** Wave identifier (e.g. `'wave_1_turkey'` or `'full_world'`). */
  waveId: string;
  /** Highest cityIndex reachable via travel (`0` in Wave 1, `5` in Full). */
  maxPlayableCityIndex: CityIndex;
  /** Highest tour reachable (`1` in Wave 1, `2` in Full). */
  maxPlayableTour: TourNumber;
  /** Room themes whose dedicated visual assets exist in this wave. */
  availableRoomThemes: readonly RoomThemeId[];
}

/**
 * Remote + store compliance decision for paid (diamond) crate openings.
 * Default is strictly closed (`paidCratesEnabled: false`).
 * Game city (`cityIndex`) NEVER determines store region.
 */
export interface RegionComplianceDecision {
  /** Remote feature flag; defaults to `false`. */
  paidCratesEnabled: boolean;
  /** Storefront ISO country code (e.g. `'TR'`, `'US'`, `'BE'`), or `null` if unknown. */
  storeRegionCode: string | null;
  /** True only when storefront region was explicitly verified. */
  storeRegionVerified: boolean;
  /** True only when platform age/rating compliance was verified (never stores exact age). */
  ageVerified: boolean;
  /** Provenance of this decision. */
  source: 'remote' | 'offline_fallback' | 'default_closed';
  /** Epoch timestamp (ms) when this decision was fetched, or `null`. */
  fetchedAtMs: number | null;
  /** Epoch timestamp (ms) after which this decision expires and closes automatically. */
  expiresAtMs: number | null;
}

/** Machine-readable reason why paid (diamond) crates are blocked. */
export type PaidCrateBlockReason =
  | 'flag_disabled'
  | 'source_not_remote'
  | 'region_unverified'
  | 'region_restricted'
  | 'age_unverified'
  | 'decision_expired';

/** Evaluation output for paid crate compliance check. */
export interface PaidCrateEligibility {
  allowed: boolean;
  reason?: PaidCrateBlockReason;
}

// ---------------------------------------------------------------------------
// Static Config Types
// ---------------------------------------------------------------------------

/** Definition of a single recipe within a city's 6-slot menu. */
export interface RecipeConfig {
  /** Canonical ID `"<cityIndex>:<slotIndex>"`. */
  id: RecipeId;
  /** City index (0..5). */
  cityIndex: CityIndex;
  /** Menu slot index (0..5). */
  slotIndex: SlotIndex;
  /** Localized Turkish display name (exact 75 spec). */
  name: string;
  /** Stable slug / icon atlas key (e.g. `'food_simit'`, `'food_midye_dolma'`). */
  iconKey: string;
  /** Legacy v2 business ID mapped to this slot index. */
  legacyBusinessId: BusinessId;
  /** Base sale value B for this slot (5, 20, 80, 320, 1280, 5120). */
  baseValue: number;
  /** Base unlock cash cost at city 0, tour 1 (0, 300, 1200, 4800, 19200, 76800). */
  baseUnlockCost: number;
}

/** Definition of one of the 6 world stops. */
export interface WorldCityConfig {
  /** Zero-based stop index (0..5). */
  index: CityIndex;
  /** ISO country code (`'TR' | 'US' | 'JP' | 'DE' | 'ES' | 'BR'`). */
  countryCode: 'TR' | 'US' | 'JP' | 'DE' | 'ES' | 'BR';
  /** Country name in Turkish (e.g. `'Türkiye'`). */
  country: string;
  /** City name (e.g. `'İstanbul'`). */
  city: string;
  /** District / neighborhood name (e.g. `'Kadıköy'`). */
  district: string;
  /** Combined display label (e.g. `'Türkiye · İstanbul, Kadıköy'`). */
  displayName: string;
  /** Room architecture / kitchen description. */
  roomDescription: string;
  /** Dedicated room visual theme ID. */
  roomTheme: Exclude<RoomThemeId, 'shared_fallback'>;
  /** Legacy v2 city name kept for migration / history reference. */
  legacyName: string;
  /** Ordered 6 recipes for this stop. */
  recipes: readonly [
    RecipeConfig,
    RecipeConfig,
    RecipeConfig,
    RecipeConfig,
    RecipeConfig,
    RecipeConfig,
  ];
}

/** Static definition of one of the 6 mastery tree nodes. */
export interface MasteryNodeConfig {
  id: MasteryNodeId;
  branch: MasteryBranch;
  /** Display title in Turkish. */
  title: string;
  /** Short effect description per tier. */
  description: string;
  /** Whether this is the branch root or requires root >= 2. */
  isSpecialization: boolean;
  /** Prerequisite root node ID for specializations. */
  requiresNodeId?: MasteryNodeId;
  /** Required tier on prerequisite node (2). */
  requiresTier?: number;
  /** Maximum tier (3). */
  maxTier: 3;
  /** Cost per tier step `[1, 2, 3]`. */
  tierCosts: readonly [1, 2, 3];
  /** Stat kind affected by this node. */
  stat:
    | 'cookSpeed'
    | 'perfectChance'
    | 'waiterSpeed'
    | 'turnoverSpeed'
    | 'salesBonus'
    | 'offlineBonus';
  /** Additive bonus per tier (e.g. `0.08` for +8%, `0.02` for +2pp). */
  bonusPerTier: number;
}

/** Static definition of one of the 12 wardrobe/pet collection items. */
export interface CollectionItemConfig {
  id: CollectionItemId;
  slot: CollectionSlot;
  rarity: ItemRarity;
  /** Turkish display name (e.g. `'Susam Başlık'`, `'Serçe'`). */
  name: string;
  /** Atlas part suffix (`'susam' | 'lale' | 'bogaz'` for gear, `'serce' | 'tekir' | 'marti'` for pets). */
  atlasPart: AtlasWearablePart | AtlasPetPart;
  /** Icon key in `manifest.json` (256x256). */
  iconKey: string;
  /** Stat affected by equipping this item. */
  stat: 'cookSpeed' | 'salesBonus' | 'waiterSpeed' | 'perfectChance';
  /** Base additive effect at 1 copy (e.g. `0.05` for +5%, `0.03` for +3pp). */
  baseEffect: number;
}

/** Static crate configuration. */
export interface CrateConfig {
  type: CrateType;
  name: string;
  keyName: string;
  diamondCost: number;
  rarityRates: Readonly<Record<ItemRarity, number>>;
}

/** Static definition for a diamond shop item. */
export interface DiamondShopItemConfig {
  id: DiamondItemId;
  title: string;
  description: string;
  costDiamonds: number;
  /** Duration in seconds for time-warp items. */
  warpDurationSec?: number;
  maxPurchases?: number;
}

/** Static definition for a sequential or repeatable progression quest. */
export interface QuestConfig {
  id: string;
  title: string;
  type: QuestType;
  /** Target recipe slot index (0..5) for recipe quests. */
  targetSlotIndex?: SlotIndex;
  /** Legacy target business ID (kept for migration/backward lookup). */
  targetBusinessId?: BusinessId;
  targetValue: number;
  rewardDiamonds: number;
  repeatable?: boolean;
}

// Legacy v2 config types (kept strictly for v2 -> v3 migration compatibility)
export interface MilestoneConfig {
  level: number;
  revenueMultiplier?: number;
  speedDivisor?: number;
  label: string;
}

export interface BusinessConfig {
  id: BusinessId;
  name: string;
  emoji: string;
  accentColor: string;
  unlockCost?: number;
  baseCost: number;
  costGrowth: number;
  baseRevenue: number;
  baseTimeSec: number;
  startsUnlocked?: boolean;
  managerName: string;
  managerTitle: string;
  managerCost: number;
}

export interface UpgradeConfig {
  id: string;
  name: string;
  description: string;
  targetBusinessId: BusinessId | 'all';
  multiplier: number;
  cost: number;
}

export interface CityConfig {
  index: number;
  name: string;
  subtitle: string;
  emoji: string;
}

// ---------------------------------------------------------------------------
// Runtime State Types (Persisted in GameState v3)
// ---------------------------------------------------------------------------

/** Per-slot recipe progress in the current city. */
export interface RecipeSlotState {
  machines?: number;
  slotIndex: SlotIndex;
  /** 0 = locked, 1..24 = unlocked, 25 = maxed. */
  level: number;
  /**
   * Recorded average V of already-open recipes at unlock time (`0` for slot 0).
   * Effective V = max(formulaV, valueFloor).
   */
  valueFloor: number;
}

/** Active service order moving through queued -> cooking -> ready -> carrying. */
export interface ServiceOrder {
  /** Unique monotonic string ID (`'ord_1'`, ...). */
  id: string;
  /** Monotonic integer arrival sequence (tie-breaker: smallest first). */
  seq: number;
  tableIndex: number;
  seatIndex: number;
  seatId: string;
  slotIndex: SlotIndex;
  recipeId: RecipeId;
  status: 'queued' | 'cooking' | 'ready' | 'carrying';
  /** Active play timestamp (sec) when the order was created. */
  createdAtSec: number;
  /** Active play timestamp (sec) when the current stage started. */
  stageStartedAtSec: number;
  /** Active play timestamp (sec) when the current stage ends (`0` if waiting). */
  stageEndsAtSec: number;
  /** Active play timestamp (sec) when placed on the ready shelf, or `null`. */
  readyAtSec: number | null;
  chefId: string | null;
  waiterId: string | null;
  /**
   * Fixed plate value at order creation (includes V, sales bonuses, permanent ×2, legacy fame;
   * excludes perfect ×3 and temporary ad ×2). Tips pay 25% of this value.
   */
  baseValue: number;
  /** Single perfect roll fixed at order creation. */
  isPerfect: boolean;
  /** Fixed value before temporary 2x ad boost (`baseValue * (isPerfect ? 3 : 1)`). */
  deliveryValueBeforeTempBoost: number;
  /** True if currently marked as the single prioritized queued order. */
  isPrioritized: boolean;
}

/** Runtime state of one of the 8 dining seats (4 tables × 2 seats). */
export interface SeatState {
  seatId: string;
  tableIndex: number;
  seatIndex: number;
  unlocked: boolean;
  status: 'locked' | 'waiting_start' | 'waiting_food' | 'eating';
  orderId: string | null;
  /** Deterministic appearance seed index for the shared customer pool. */
  customerSeed: number;
  eatingStartedAtSec: number | null;
  eatingEndsAtSec: number | null;
  /** Recipe of the plate being eaten (kept until the seat is free); optional for old saves. */
  eatenRecipeId?: RecipeId | null;
  /** Perfect flag of the plate being eaten (kept until the seat is free). */
  eatenIsPerfect?: boolean;
}

/** Runtime state of one of the owned chefs in the shared kitchen pool. */
export interface ChefState {
  id: string;
  index: number;
  /** 1-based hire order driving automatic visual variation. */
  hireOrder: number;
  status: 'idle' | 'cooking';
  orderId: string | null;
  slotIndex: SlotIndex | null;
  stageStartedAtSec: number | null;
  stageEndsAtSec: number | null;
}

/** Runtime state of one of the owned waiters. */
export interface WaiterState {
  id: string;
  index: number;
  /** 1-based hire order driving automatic visual variation. */
  hireOrder: number;
  status: 'idle' | 'carrying' | 'returning';
  orderId: string | null;
  tableIndex: number | null;
  seatIndex: number | null;
  slotIndex: SlotIndex | null;
  stageStartedAtSec: number | null;
  stageEndsAtSec: number | null;
}

/** Active tip dropped on a table (expires after 12 active seconds; frozen in background). */
export interface TipEntity {
  id: string;
  tableIndex: number;
  seatIndex: number;
  /** Exact fractional cash amount (`0.25 * order.baseValue`). */
  amount: number;
  spawnedAtSec: number;
  expiresAtSec: number;
}

/** Reward family of a courtyard visitor offer (legacy offers without a kind are `'cash'`). */
export type OfferRewardKind = 'cash' | 'income_boost_x2';

/** Active Offer Man ("Para teklif eden adam") visit at the courtyard gate. */
export interface OfferManState {
  offerId: string;
  /**
   * Reward family. Absent on legacy saves => `'cash'`. `'income_boost_x2'` pays NO cash
   * (`rewardCash === 0`) and grants `boostSec` real seconds of x2 income on claim.
   */
  rewardKind?: OfferRewardKind;
  /** Seconds of x2 income granted on claim (`600`) when `rewardKind === 'income_boost_x2'`. */
  boostSec?: number;
  /** Fixed `Math.floor(90 * R)` for cash offers; `0` for `income_boost_x2` offers. */
  rewardCash: number;
  spawnedAtSec: number;
  expiresAtSec: number;
  /** True while ad playback is in progress (allows completion even after `expiresAtSec`). */
  watching: boolean;
}

/** Persisted daily/session pacing counters for the Offer Man. */
export interface OfferManPacingState {
  /** Active play timestamp (sec) when the last offer became visible, or `null`. */
  lastShownAtSec: number | null;
  /**
   * Active play timestamp (sec) when the last `income_boost_x2` visit became visible, or `null`
   * (also `null` on legacy saves). Persisted; never reset by travel, reload or new session.
   */
  lastBoostShownAtSec: number | null;
  /** Number of offers shown in the current session (max 3; transient reset on new session). */
  sessionShows: number;
  /** Calendar date (`YYYY-MM-DD`) for `dailyShows`. */
  dailyDate: string;
  /** Number of offers shown on `dailyDate` (max 6; persisted). */
  dailyShows: number;
  /** Recent claimed offer IDs preventing duplicate payout. */
  claimedOfferIds: string[];
}

/** Active service simulation state embedded in `GameState`. */
export interface ServiceState {
  /** Monotonic active simulation clock in seconds (freezes in background). */
  activeTimeSec: number;
  /** False only on a brand-new save before tapping "Servisi başlat"; true afterwards. */
  serviceStarted: boolean;
  /** Number of unlocked 2-seat tables (1..4). */
  tablesOwned: number;
  /** Number of hired chefs in the shared kitchen pool (1..4). */
  chefsOwned: number;
  /** Number of hired waiters (1..4). */
  waitersOwned: number;
  /** Round-robin cursor across currently unlocked recipe slots. */
  nextRecipeCursor: number;
  /** Monotonic order sequence generator. */
  nextOrderSeq: number;
  /** Monotonic tip sequence generator. */
  nextTipSeq: number;
  /** Monotonic offer sequence generator. */
  nextOfferSeq: number;
  /** Currently prioritized queued order ID (at most one at a time). */
  prioritizedOrderId: string | null;
  /** Active timestamp (sec) when the 15s priority cooldown finishes. */
  priorityCooldownEndsAtSec: number;
  rush?: { endsAtSec: number; deliveries: number };
  /** All 8 seats (4 tables × 2 seats). */
  seats: SeatState[];
  /** Currently hired chefs (`length === chefsOwned`). */
  chefs: ChefState[];
  /** Currently hired waiters (`length === waitersOwned`). */
  waiters: WaiterState[];
  /** In-flight orders across queued / cooking / ready / carrying. */
  orders: ServiceOrder[];
  /** Uncollected, unexpired tips currently on tables. */
  activeTips: TipEntity[];
  /** Recent claimed tip IDs preventing double-tap / stale callback collection. */
  claimedTipIds: string[];
  /** Current courtyard Offer Man visit, or `null`. */
  activeOffer: OfferManState | null;
  /** Pacing and daily/session caps for the Offer Man. */
  offerPacing: OfferManPacingState;
}

/** Permanent mastery tree state. */
export interface MasteryState {
  /** Unspent mastery points available to allocate. */
  availablePoints: number;
  /** Total mastery points ever earned (capped at 36 across Tour 1 + migration). */
  totalPointsEarned: number;
  /** Current tier (0..3) per node. */
  nodes: Record<MasteryNodeId, number>;
  /** Keys `'c<cityIndex>_s<slotIndex>'` that already granted their one-time mastery point. */
  awardedRecipeKeys: Record<string, true>;
  /** Keys `'t<tour>_c<cityIndex>'` where the one-time free reset was already consumed. */
  resetUsedKeys: Record<string, true>;
}

/** Owned copies (1..3) per collection item. */
export interface OwnedItemState {
  copies: number;
}

/** Equipped item IDs per slot (at most 1 per slot; applies to whole team). */
export interface EquippedCollectionState {
  hat: CollectionItemId | null;
  apron: CollectionItemId | null;
  shoes: CollectionItemId | null;
  pet: CollectionItemId | null;
}

/** Stored idempotent result for a crate transaction ID. */
export interface CrateTxRecord {
  transactionId: string;
  crateType: CrateType;
  payment: CratePaymentMethod;
  price: number;
  pityBefore: number;
  pityAfter: number;
  guaranteed: boolean;
  itemId: CollectionItemId;
  rarity: ItemRarity;
  duplicateOutcome: 'unlocked' | 'upgraded' | 'converted_diamond';
  diamondsAwarded: number;
  copiesAfter: number;
}

/** Collection, keys, and crate pity state. */
export interface CollectionState {
  copperKeys: number;
  ciniKeys: number;
  /** Consecutive non-epic copper crate openings (0..29; at 29 next copper is guaranteed epic). */
  copperPityCount: number;
  /** Next `totalDeliveries` threshold that awards a copper key (starts at 20, then +100). */
  nextCopperKeyAtDelivery: number;
  /** Keys `'t<tour>_c<cityIndex>'` that already granted their 6/6 çini key (or marked on migration). */
  ciniKeyAwardedKeys: Record<string, true>;
  /** Owned items mapped to copy count (1..3). */
  ownedItems: Partial<Record<CollectionItemId, OwnedItemState>>;
  /** Currently equipped items per slot. */
  equipped: EquippedCollectionState;
  /** Recent processed crate transactions for atomic retry deduplication. */
  recentCrateTxs: CrateTxRecord[];
}

/** Lifecycle state for the time-limited Starter Pack offer. */
export interface StarterPackState {
  offered: boolean;
  offeredAt: number | null;
  expiresAt: number | null;
  purchased: boolean;
  /** Transient flag (not persisted). */
  modalVisible: boolean;
}

/** Persisted summary of offline earnings awaiting single-claim player collection. */
export interface OfflineSummary {
  claimId: string;
  elapsedSec: number;
  creditedSec: number;
  capSec: number;
  wasCapped: boolean;
  baseEarned: number;
  adBonusCash: number;
  calculatedAt: number;
  adDoubledAvailable: boolean;
}

/** Durable outbox analytics event stored atomically alongside state mutations. */
export interface PendingAnalyticsEvent {
  id: string;
  name: string;
  props: Record<string, string | number | boolean | null | undefined>;
}

/** Runtime progression state for the sequential and post-chain repeatable quest system. */
export interface QuestState {
  currentQuestIndex: number;
  completedQuestIds: string[];
  reachedQuestIds: string[];
  repeatablePrestigeRewardsClaimed: number;
  totalTaps: number;
}

/** Complete persisted and runtime v3 state managed by the Zustand game store. */
export interface GameState {
  restaurantSize?: number;
  /** Schema version (`3` for Tur 3). */
  version: number;
  /** Current world tour (1 or 2). */
  tour: TourNumber;
  /** Current world stop index (0..5). */
  cityIndex: CityIndex;
  /** Total completed travels across cities/tours (legacy `totalPrestiges` preserved). */
  totalTravels: number;
  /** Current spendable whole cash in the active city. */
  cash: number;
  /** Fractional cash accumulator `[0, 1)` ("küsurat nakit defterinde birikir"). */
  cashLedgerRemainder: number;
  /** Total cash earned during the current city run (resets on travel). */
  runLifetimeCash: number;
  /** Cumulative cash earned across all runs and tours. */
  lifetimeCash: number;
  /** Premium diamond balance. */
  diamonds: number;
  /** Frozen legacy v2 Fame points (`1 + 0.15 * claimedFame` permanent multiplier; no new fame earned). */
  claimedFame: number;
  /** Six recipe slots for the active city. */
  recipes: readonly [
    RecipeSlotState,
    RecipeSlotState,
    RecipeSlotState,
    RecipeSlotState,
    RecipeSlotState,
    RecipeSlotState,
  ];
  /** Active service engine state (tables, seats, shared chefs, waiters, orders, tips, offer man). */
  service: ServiceState;
  /** Total real plate deliveries across all cities & tours (never reset on travel). */
  totalDeliveries: number;
  /** Real plate deliveries in the current city (resets on travel). */
  cityDeliveries: number;
  /** Permanent mastery tree state. */
  mastery: MasteryState;
  /** Crates, keys, pity counter, wardrobe & pets. */
  collection: CollectionState;
  /** Deterministic PRNG state (uint32) for reproducible perfect rolls & crate draws. */
  rngState: number;
  /** Whether diamond time-warps are unlocked (once `tablesOwned >= 2`, `totalTravels >= 1`, or migrated with manager). */
  timeWarpUnlocked: boolean;
  /** Epoch timestamp (ms) when temporary 2x ad income boost expires. */
  adBoostEndsAt: number;
  /** Effective offline earnings cap in seconds (7200..28800). */
  offlineCapSec: number;
  /** Number of diamond +2h offline cap upgrades bought (0..2). */
  diamondOfflineCapUpgrades: number;
  /** True once the free first-travel +2h offline cap reward has been granted (never doubled). */
  firstTravelCapGranted: boolean;
  /** Persisted pending offline receivable awaiting collection, or `null`. */
  pendingOffline: OfflineSummary | null;
  /** Recent claimed offline `claimId`s preventing double payout. */
  claimedOfflineIds: string[];
  /** Sequential and post-chain repeatable quest state (preserving v2 quest IDs). */
  quests: QuestState;
  /** Limited-time Starter Pack offer state. */
  starterPack: StarterPackState;
  /** Remove Ads entitlement. */
  removeAds: boolean;
  /** Permanent ×2 revenue entitlement. */
  permanentX2: boolean;
  /** Purchase counts per IAP product ID. */
  purchasedProducts: Partial<Record<IAPProductId, number>>;
  /** Recent processed IAP `transactionId`s. */
  processedTransactionIds: string[];
  /** Durable outbox of analytics events queued atomically with mutations. */
  pendingAnalytics: PendingAnalyticsEvent[];
  /** Active bulk-buy mode selector. */
  buyMode: BuyMode;
  /** Cumulative active play time in seconds (independent of wall-clock jumps). */
  totalPlayTimeSec: number;
  /** Consecutive active seconds where player cannot afford any local cash action. */
  stalledSec: number;
  /** Active play time of the most recent player interaction, or `null`. */
  lastInteractionAtSec: number | null;
  /** Monotonic high-water epoch timestamp (ms) for offline accounting (never moves backwards). */
  lastActiveAt: number;
  /** Most recently observed raw device wall-clock epoch timestamp (ms). */
  lastWallClockAt: number;
  /** Count of detected suspicious clock jumps. */
  clockAnomalyCount: number;
  /** Epoch timestamp (ms) of very first launch. */
  firstLaunchAt: number;
  /** Transient flag: whether rewarded ad inventory is ready for Offer Man (not persisted). */
  offerAdReady: boolean;
  /** Transient region/age compliance decision injected by Neon-4 (not persisted; default closed). */
  regionDecision: RegionComplianceDecision;
  /**
   * M1 v4 persisted transaction ledger, last unconsumed crate outcome and persisted offer queue.
   * Optional so older fixtures keep compiling; `sanitizeGameState` always fills it (see `getM1State`).
   */
  m1?: M1PersistedState;
  /** Transient last AsyncStorage persistence error message, or `null` (not persisted). */
  saveError: string | null;
  /** Transient hydration/load failure lock (not persisted); blocks tick & writes while non-null. */
  loadError: string | null;
}

// ---------------------------------------------------------------------------
// Room View & Shared Selector View Models (Neon-2, Neon-3, Neon-4 Contracts)
// ---------------------------------------------------------------------------

/** Single recipe station representation for the Skia room (Neon-2). */
export interface RoomRecipeSlotView {
  machines?: number;
  slotIndex: SlotIndex;
  recipeId: RecipeId;
  iconKey: string;
  name: string;
  level: number;
  unlocked: boolean;
  maxed: boolean;
  /** Next unlock cost when locked (0 if already unlocked). */
  unlockCost: number;
  /** Whether previous slot is >= 10 and player can unlock this slot now. */
  canUnlockNow: boolean;
  canUpgrade?: boolean;
}

/** Single ready plate sitting on the counter shelf. */
export interface RoomReadyPlateView {
  orderId: string;
  seq: number;
  slotIndex: SlotIndex;
  recipeId: RecipeId;
  iconKey: string;
  isPerfect: boolean;
  readyAtSec: number;
  shelfIndex: number;
}

/** Grouped tip touch target for a single table (Neon-2 merges tips per table). */
export interface RoomTableTipGroup {
  tableIndex: number;
  /** Valid unexpired tip IDs on this table to pass into `collectTips(tableIndex, tipIds)`. */
  tipIds: string[];
  /** Number of active tips on this table. */
  tipCount: number;
  /** Combined display cash amount across tips on this table. */
  totalAmount: number;
  /** Shortest remaining active seconds among tips on this table. */
  minRemainingSec: number;
  /** Earliest expiration timestamp (activeTimeSec). */
  earliestExpiresAtSec: number;
  /** Per-tip details (same order as `tipIds`) with individual expiry timestamps. */
  tips: { id: string; amount: number; expiresAtSec: number }[];
}

/** Single seat view inside a table. */
export interface RoomSeatView {
  seatId: string;
  tableIndex: number;
  seatIndex: number;
  unlocked: boolean;
  status: 'locked' | 'waiting_start' | 'waiting_food' | 'eating';
  customerSeed: number;
  orderId: string | null;
  orderStatus: ServiceOrder['status'] | null;
  recipeId: RecipeId | null;
  recipeIconKey: string | null;
  isPerfect: boolean;
  isPrioritized: boolean;
  /** True when tapping this customer can invoke `prioritizeOrder(orderId)`. */
  canPrioritize: boolean;
  eatingStartedAtSec: number | null;
  eatingEndsAtSec: number | null;
  /** Normalized `[0, 1]` eating progress, or `0` if not eating. */
  eatingProgress: number;
}

/** Single 2-seat dining table view. */
export interface RoomTableView {
  tableIndex: number;
  unlocked: boolean;
  unlockCost: number;
  canAffordUnlock: boolean;
  seats: readonly [RoomSeatView, RoomSeatView];
  tipGroup: RoomTableTipGroup | null;
}

/** Single chef view in the shared kitchen pool. */
export interface RoomChefView {
  id: string;
  index: number;
  /** 1-based hire order for Skia tint/mask variation. */
  hireOrder: number;
  status: 'idle' | 'cooking';
  orderId: string | null;
  slotIndex: SlotIndex | null;
  recipeId: RecipeId | null;
  recipeIconKey: string | null;
  stageStartedAtSec: number | null;
  stageEndsAtSec: number | null;
  /** Normalized `[0, 1]` cook progress. */
  progress: number;
  /** Atlas layer keys for equipped gear (or null for default role gear). */
  wearables: {
    hat: string | null;
    apron: string | null;
    shoes: string | null;
  };
}

/** Single waiter view. */
export interface RoomWaiterView {
  id: string;
  index: number;
  /** 1-based hire order for Skia tint/mask variation. */
  hireOrder: number;
  status: 'idle' | 'carrying' | 'returning';
  orderId: string | null;
  tableIndex: number | null;
  seatIndex: number | null;
  slotIndex: SlotIndex | null;
  recipeId: RecipeId | null;
  recipeIconKey: string | null;
  isPerfect: boolean;
  /** Visual only: engine time the carried dish became ready (cook finished); null when not carrying. */
  readyAtSec?: number | null;
  stageStartedAtSec: number | null;
  stageEndsAtSec: number | null;
  /** Normalized `[0, 1]` carry or return leg progress. */
  progress: number;
  wearables: {
    hat: string | null;
    apron: string | null;
    shoes: string | null;
  };
}

/** Equipped pet view (follows `waiter_0`). */
export interface RoomPetView {
  itemId: CollectionItemId;
  atlasKey: AtlasPetPart;
  followsWaiterId: 'waiter_0';
}

/** Courtyard Offer Man view for Neon-2 animation & touch handling. */
export interface RoomOfferManView {
  offerId: string;
  /** Absent on legacy data => `'cash'`. */
  rewardKind?: OfferRewardKind;
  /** `600` for `income_boost_x2` visitors. */
  boostSec?: number;
  /** `0` for `income_boost_x2` visitors. */
  rewardCash: number;
  spawnedAtSec: number;
  expiresAtSec: number;
  remainingSec: number;
  watching: boolean;
  /** Animation phase derived strictly from activeTimeSec (0..2s arriving, 2..23s waving, 23..25s leaving). */
  phase: 'arriving' | 'waving' | 'leaving';
  /** Normalized `[0, 1]` progress within the current phase. */
  phaseProgress: number;
  /** True if player has `removeAds` and receives the reward directly after choosing "Etkinleştir"/"Al". */
  freeWithRemoveAds: boolean;
  /** True only while the visitor may be tapped: first 23 active seconds (arriving + waving) and not already watching. */
  tappable?: boolean;
}

/** Complete read-only Room snapshot consumed by Neon-2 (`app/src/room`). */
export interface RoomView {
  restaurantSize?: number;
  activeTimeSec: number;
  tour: TourNumber;
  cityIndex: CityIndex;
  roomTheme: RoomThemeId;
  /** True when legacy save is at a non-Wave-1 city and displays temporary shared room visuals. */
  usesFallbackRoom: boolean;
  /** Local border/trim theme used on default (unequipped) staff aprons. */
  localTrimTheme: RoomThemeId;
  serviceStarted: boolean;
  /** True on brand-new save before first "Servisi başlat" tap. */
  needsStartCta: boolean;
  recipes: readonly [
    RoomRecipeSlotView,
    RoomRecipeSlotView,
    RoomRecipeSlotView,
    RoomRecipeSlotView,
    RoomRecipeSlotView,
    RoomRecipeSlotView,
  ];
  tables: readonly [RoomTableView, RoomTableView, RoomTableView, RoomTableView];
  chefs: RoomChefView[];
  waiters: RoomWaiterView[];
  pet: RoomPetView | null;
  readyShelf: RoomReadyPlateView[];
  priority: {
    activeOrderId: string | null;
    cooldownRemainingSec: number;
    cooldownEndsAtSec: number;
    canPrioritizeAny: boolean;
    eligibleOrderIds: string[];
  };
  offerMan: RoomOfferManView | null;
}

/** Aggregated active gameplay modifiers from Mastery + Collection + Entitlements. */
export interface AggregateBonuses {
  chefSpeedBonus: number;
  waiterSpeedBonus: number;
  turnoverSpeedBonus: number;
  salesBonus: number;
  offlineBonus: number;
  perfectChance: number;
  permanentX2Mult: number;
  legacyFameMult: number;
}

/** Effective service durations (seconds) after Tour 2 and speed bonuses. */
export interface EffectiveDurations {
  cookSec: number;
  carrySec: number;
  returnSec: number;
  turnoverSec: number;
}

/** Capacity & expected income breakdown (`Q` and `R`). */
export interface RevenueEstimate {
  chefRate: number;
  waiterRate: number;
  seatRate: number;
  /** Estimated plates per second `Q`. */
  qPlatesPerSec: number;
  /** Average effective plate value `V` across currently unlocked recipes. */
  avgPlateValue: number;
  /** Permanent expected cash/sec `R` (no temp 2x boost; used for Time Warp, Offer Man, Offline). */
  permanentR: number;
  /** Live expected cash/sec including temporary 2x ad boost if active (HUD display). */
  effectiveR: number;
  /** Current service bottleneck. */
  bottleneck: BottleneckKind;
  /** Localized Turkish bottleneck explanation. */
  bottleneckLabel: string;
}

/** Preview for upgrading/unlocking a single recipe slot. */
export interface RecipeBuyPreview {
  slotIndex: SlotIndex;
  recipeId: RecipeId;
  count: number;
  cost: number;
  isUnlock: boolean;
  isMaxed: boolean;
  prerequisiteMet: boolean;
  prerequisiteSlotIndex: SlotIndex | null;
  canAfford: boolean;
  currentLevel: number;
  nextLevel: number;
  currentV: number;
  nextV: number;
  deltaV: number;
}

/** HUD view model for Neon-3. */
export interface HudView {
  cash: number;
  diamonds: number;
  permanentR: number;
  effectiveR: number;
  tour: TourNumber;
  cityIndex: CityIndex;
  cityDisplayName: string;
  cityShortName: string;
  completedRecipesCount: number;
  totalRecipesCount: number;
  bottleneck: BottleneckKind;
  bottleneckLabel: string;
  adBoostRemainingSec: number;
  hasPendingOffline: boolean;
  hasCompletedQuest: boolean;
  copperKeys: number;
  ciniKeys: number;
  availableMasteryPoints: number;
}

/** Single item probability entry for mandatory crate odds disclosure. */
export interface CrateItemOddView {
  itemId: CollectionItemId;
  name: string;
  slot: CollectionSlot;
  rarity: ItemRarity;
  /** Probability in `[0, 1]` (e.g. `0.1875` = 18.75%). */
  probability: number;
  ownedCopies: number;
  /** Outcome if this item drops right now. */
  ifDrawnOutcome: 'unlocked' | 'upgraded' | 'converted_diamond';
}

/** Full crate confirmation & odds disclosure view model for Neon-3. */
export interface CrateOddsPreview {
  crateType: CrateType;
  name: string;
  keyName: string;
  keyBalance: number;
  diamondCost: number;
  diamondBalance: number;
  canOpenWithKey: boolean;
  /** True ONLY when `paidEligibility.allowed` AND `diamondBalance >= diamondCost`. */
  canOpenWithDiamonds: boolean;
  /** False when region/age/remote flag blocks paid crates (hide diamond button in UI). */
  showDiamondButton: boolean;
  paidEligibility: PaidCrateEligibility;
  /** Copper pity counter (0..29); `null` for çini crate. */
  pityCount: number | null;
  /** Remaining copper openings until guaranteed epic (1..30); `null` for çini. */
  openingsUntilGuarantee: number | null;
  /** True when `crateType === 'copper' && copperPityCount === 29`. */
  isGuaranteedEpicNow: boolean;
  rarityRates: Readonly<Record<ItemRarity, number>>;
  itemOdds: readonly CrateItemOddView[];
}

/** Mastery reset confirmation preview showing spent points and effect delta. */
export interface MasteryResetPreview {
  canReset: boolean;
  reason?: 'tree_empty' | 'reset_already_used' | 'save_load_error';
  resetUsedForCurrentStop: boolean;
  spentPoints: number;
  currentBonuses: AggregateBonuses;
  afterResetBonuses: AggregateBonuses;
  currentPermanentR: number;
  afterResetPermanentR: number;
}

/** Travel loss & preservation confirmation summary. */
export interface TravelSummaryView {
  canTravel: boolean;
  reason?:
    | 'recipes_incomplete'
    | 'wave_locked_coming_soon'
    | 'final_city_reached'
    | 'pending_offline_unclaimed'
    | 'offer_ad_in_progress';
  nextCityIndex: CityIndex | null;
  nextCityDisplayName: string | null;
  isNextCityComingSoon: boolean;
  willResetCash: number;
  willLoseTipCount: number;
  willLoseTipCash: number;
  willResetTables: number;
  willResetChefs: number;
  willResetWaiters: number;
  willGrantFirstTravelCapBonus: boolean;
  hasPendingOffline: boolean;
  pendingOfflineBaseCash: number;
}

/** Second tour confirmation summary (São Paulo 6/6 in Tour 1). */
export interface SecondTourSummaryView {
  canStart: boolean;
  reason?:
    | 'already_tour_2'
    | 'not_final_city'
    | 'recipes_incomplete'
    | 'wave_locked_coming_soon'
    | 'pending_offline_unclaimed'
    | 'offer_ad_in_progress';
  isComingSoon: boolean;
  priceMultiplierText: string;
  durationMultiplierText: string;
  willLoseTipCount: number;
  willLoseTipCash: number;
}

// ---------------------------------------------------------------------------
// Store Action Results & Actions Interface
// ---------------------------------------------------------------------------

export interface FlushResult {
  ok: boolean;
  error: string | null;
  /**
   * M1 v4: highest accepted write sequence number that is confirmed on disk after this flush
   * (`0` = nothing written yet). A mutation whose `writeSeq` is `<= persistedSeq` is durable.
   */
  persistedSeq?: number;
}

export interface BuyRecipeResult {
  bought: number;
  cost: number;
  unlocked: boolean;
  reachedMax: boolean;
  masteryPointGranted: boolean;
  ciniKeyGranted: boolean;
}

export interface SimplePurchaseResult {
  ok: boolean;
  cost: number;
  newCount: number;
  reason?: 'save_load_error' | 'already_max' | 'insufficient_cash';
}

export interface PrioritizeOrderResult {
  ok: boolean;
  orderId?: string;
  cooldownEndsAtSec?: number;
  reason?:
    | 'save_load_error'
    | 'cooldown_active'
    | 'already_prioritized'
    | 'insufficient_queue'
    | 'already_head_of_queue'
    | 'order_not_queued';
}

export interface CollectTipsResult {
  collectedCount: number;
  cashAwarded: number;
  exactAmount: number;
  claimedIds: string[];
  reason?: 'save_load_error' | 'no_valid_tips';
}

export interface OfferActionResult {
  ok: boolean;
  offerId?: string;
  cashAwarded?: number;
  /** Real seconds of x2 income granted by an `income_boost_x2` claim (`600`). */
  addedBoostSec?: number;
  /** Wall-clock ms when the x2 boost ends after an `income_boost_x2` claim. */
  boostEndsAt?: number;
  reason?:
    | 'save_load_error'
    | 'no_active_offer'
    | 'offer_mismatch'
    | 'offer_expired'
    | 'already_claimed'
    | 'offer_not_started'
    | 'ad_not_ready'
    | 'boost_active';
}

export interface MasteryUpgradeResult {
  ok: boolean;
  nodeId: MasteryNodeId;
  newTier: number;
  pointsSpent: number;
  reason?:
    | 'save_load_error'
    | 'already_max'
    | 'prerequisite_not_met'
    | 'insufficient_points';
}

export interface MasteryResetResult {
  ok: boolean;
  pointsRefunded: number;
  reason?: 'save_load_error' | 'tree_empty' | 'reset_already_used';
}

export type CrateOpenRejectReason =
  | 'save_load_error'
  | 'insufficient_keys'
  | 'insufficient_diamonds'
  | PaidCrateBlockReason;

export interface CrateOpenResult {
  ok: boolean;
  alreadyProcessed?: boolean;
  record?: CrateTxRecord;
  reason?: CrateOpenRejectReason;
}

export interface TravelResult {
  ok: boolean;
  newCityIndex?: CityIndex;
  newTour?: TourNumber;
  firstTravelCapGranted?: boolean;
  reason?: TravelSummaryView['reason'] | SecondTourSummaryView['reason'] | 'save_load_error';
}

export interface QuestClaimResult {
  questId: string;
  diamondsAwarded: number;
}

export type GrantPurchaseRejectReason =
  | 'save_load_error'
  | 'unknown_product'
  | 'duplicate_transaction'
  | 'already_purchased'
  | 'starter_pack_expired'
  | 'starter_pack_not_offered';

export interface GrantPurchaseResult {
  granted: boolean;
  alreadyGranted?: boolean;
  reason?: GrantPurchaseRejectReason;
}

export type AdRewardRejectReason =
  | 'save_load_error'
  | 'locked_first_60s'
  | 'no_pending_offline'
  | 'claim_changed'
  | 'already_claimed'
  | 'boost_at_max'
  | 'no_active_offer'
  | 'offer_expired'
  | 'offer_not_started'
  | 'offer_kind_mismatch'
  | 'ad_not_ready'
  | 'boost_active';

export interface AdRewardResult {
  granted: boolean;
  reason?: AdRewardRejectReason;
  cashAwarded?: number;
  boostEndsAt?: number;
  addedBoostSec?: number;
}

export type DiamondSpendRejectReason =
  | 'save_load_error'
  | 'unknown_item'
  | 'insufficient_diamonds'
  | 'time_warp_locked'
  | 'zero_payout'
  | 'already_owned'
  | 'cap_already_max'
  | 'max_purchases_reached';

export interface CanDiamondSpendResult {
  ok: boolean;
  reason?: DiamondSpendRejectReason;
}

export interface DiamondSpendResult {
  success: boolean;
  reason?: DiamondSpendRejectReason;
  cashAwarded?: number;
  newOfflineCapSec?: number;
}

/** All state-mutating actions exposed by `useGameStore`. */
export interface GameActions {
  /** Start service on a brand-new save ("Servisi başlat"). Idempotent once started. */
  startService(): boolean;
  startRush(): boolean;
  /** Unlock or upgrade a recipe slot (capped at level 25). */
  installMachine(slotIndex: SlotIndex, index: number): boolean;
  buyRecipe(slotIndex: SlotIndex, mode?: BuyMode): BuyRecipeResult;
  /** Purchase the next 2-seat table (up to 4). */
  buyTable(): SimplePurchaseResult;
  /** Hire the next shared-kitchen chef (up to 4). */
  hireChef(): SimplePurchaseResult;
  /** Hire the next waiter (up to 4). */
  hireWaiter(): SimplePurchaseResult;
  /** Move a queued (non-head) order to top priority (15 active sec cooldown). */
  prioritizeOrder(orderId: string): PrioritizeOrderResult;
  /** Collect valid unexpired tips for a table (idempotent per tip ID). */
  collectTips(tableIndex: number, tipIds: string[]): CollectTipsResult;
  /** Mark that the player started watching the Offer Man rewarded ad (prevents 25s expiry abort). */
  beginOfferAd(offerId: string, nowMs?: number): OfferActionResult;
  /** Cancel/fail Offer Man ad playback without paying (retriable while unexpired). */
  cancelOfferAd(offerId: string): OfferActionResult;
  /** Dismiss Offer Man ("Geç") without claiming. */
  dismissOffer(offerId: string): OfferActionResult;
  /**
   * Claim the Offer Man reward after verified ad completion or with Remove Ads. Requires a prior
   * successful `beginOfferAd(offerId)`. Cash offers pay `rewardCash`; `income_boost_x2` offers
   * grant `boostSec` real seconds of x2 income (result carries `addedBoostSec`/`boostEndsAt`).
   */
  claimOffer(offerId: string, nowMs?: number): OfferActionResult;
  /** Upgrade a mastery tree node by 1 tier. */
  upgradeMastery(nodeId: MasteryNodeId): MasteryUpgradeResult;
  /** Use the one-time free mastery reset for the current `(tour, cityIndex)`. */
  resetMastery(): MasteryResetResult;
  /** Record that the player viewed crate odds disclosure (`crate_rates_view`). */
  recordCrateRatesViewed(crateType: CrateType): void;
  /** Atomically open a copper or çini crate via key OR diamonds (with compliance gate & tx dedupe). */
  openCrate(
    crateType: CrateType,
    payment: CratePaymentMethod,
    options?: {
      transactionId?: string;
      nowMs?: number;
      regionDecision?: RegionComplianceDecision;
    },
  ): CrateOpenResult;
  /** Equip an owned wardrobe item or pet. */
  equipItem(itemId: CollectionItemId): boolean;
  /** Unequip a wardrobe or pet slot (reverts to default role gear with local border). */
  unequipSlot(slot: CollectionSlot): boolean;
  /** Travel to the next city when 6/6 and allowed by `contentConfig`. */
  travelToNextCity(
    nowMs?: number,
    contentConfig?: ContentWaveConfig,
  ): TravelResult;
  /** Begin Tour 2 from São Paulo 6/6 when allowed by `contentConfig`. */
  startSecondTour(
    nowMs?: number,
    contentConfig?: ContentWaveConfig,
  ): TravelResult;
  /** Claim the current completed quest reward. */
  claimQuest(): QuestClaimResult | null;
  /** Idempotently compute/accumulate pending offline earnings since `lastActiveAt`. */
  calculateOffline(nowMs?: number): OfflineSummary | null;
  /** Atomically collect `pendingOffline` once per `claimId`. */
  applyOffline(doubled: boolean, claimId?: string): number;
  /** Idempotently fulfill a completed IAP product purchase + enqueue `purchase_completed`. */
  grantPurchase(
    productId: IAPProductId,
    nowMs?: number,
    transactionId?: string,
  ): GrantPurchaseResult;
  /** Apply rewarded-ad benefit (`offline_x2`, `income_boost_x2`, `offer_man`). */
  adReward(
    kind: AdRewardKind,
    nowMs?: number,
    claimId?: string,
  ): AdRewardResult;
  /** Spend diamonds on time warps (10m/1h/4h), permanent ×2, or offline cap +2h. */
  diamondSpend(itemId: DiamondItemId, nowMs?: number): DiamondSpendResult;
  /** Update the active bulk-buy mode selector. */
  setBuyMode(mode: BuyMode): void;
  /** Inject updated remote region/age compliance decision (Neon-4). */
  setRegionDecision(decision: RegionComplianceDecision): void;
  /** Update whether rewarded ad inventory is ready for Offer Man spawning (Neon-4). */
  setOfferAdReady(ready: boolean): void;
  /** Reset per-session Offer Man counter on new app session start (Neon-4). */
  startNewSession(): void;
  /** Record explicit UI interaction (used for Starter Pack active-stall detection). */
  recordInteraction(): void;
  /** Dismiss the Starter Pack promotional modal without purchasing. */
  dismissStarterPackModal(): void;
  /** Return a snapshot of pending outbox analytics events awaiting delivery. */
  drainPendingAnalytics(): PendingAnalyticsEvent[];
  /** Remove acknowledged event IDs from `pendingAnalytics`. */
  ackPendingAnalytics(ids: string[]): void;
  /** Retry rehydrating from AsyncStorage after a `loadError` lock. */
  retryLoad(): Promise<void>;
  /** Clear the transient persistence write error banner state. */
  clearSaveError(): void;
  /** Advance simulation by `dtMs` active milliseconds (clamped at 5000ms). */
  tick(dtMs: number, nowMs?: number): void;
  /** Reset all progress back to a fresh initial v3 save state. */
  resetGame(nowMs?: number): void;
}

/** Combined Zustand store type containing both v3 state and actions. */
export type GameStore = GameState & GameActions;

// Legacy v2 business state kept strictly for v2 -> v3 migration typing
export interface LegacyV2BusinessState {
  id: BusinessId;
  level: number;
  managerHired: boolean;
  isProducing: boolean;
  progressMs: number;
}

// ---------------------------------------------------------------------------
// M1 v4 contract (Sonnet-1): durable transactions, load gate, safe clock, courtyard
// ---------------------------------------------------------------------------

/** Kinds of money / reward / progress mutations that go through the durable transaction layer. */
export type TxKind =
  | 'purchase'
  | 'crate'
  | 'offer_claim'
  | 'offline_claim'
  | 'travel'
  | 'second_tour'
  | 'mastery_upgrade'
  | 'mastery_reset'
  | 'quest_claim'
  | 'diamond_spend'
  | 'ad_reward'
  | 'service_start'
  | 'custom';

/**
 * Lifecycle of one durable transaction (single id, single result, single event set):
 * - `pending`   mutation applied in memory, awaiting the confirming `flushSave` (runtime only);
 * - `verified`  the exact version containing the mutation is confirmed on disk (the only success);
 * - `rejected`  nothing was applied (load lock, precondition, engine refusal);
 * - `uncertain` mutation applied but the disk outcome is unknown. Never repeat the mutation:
 *   call `reconcileTx(txId)` which re-verifies with the same id.
 */
export type TxStatus = 'pending' | 'verified' | 'rejected' | 'uncertain';

/** Persisted ledger row written in the same state version as the mutation it describes. */
export interface TxLogEntry {
  id: string;
  kind: TxKind;
  /** Analytics outbox event ids created by this transaction (completed under the same id on reopen). */
  eventIds: string[];
  /** `totalPlayTimeSec` when applied. */
  atSec: number;
  /** Debit (negative) / credit (positive) cash delta, ledger-grade (whole currency). */
  cashDelta: number;
  diamondDelta: number;
}

/** Last crate result the player has not yet acknowledged on screen (survives kill/reload). */
export interface LastCrateOutcome {
  txId: string;
  record: CrateTxRecord;
  /** `true` after `consumeCrateOutcome(txId)`; consumed outcomes are never shown again. */
  consumed: boolean;
}

/** One entry of the persisted visitor-offer queue (order preserved, ids unique). */
export interface PersistedOfferQueueEntry {
  offerId: string;
  /** Monotonic enqueue order. */
  seq: number;
  /** `activeTimeSec` when queued. */
  queuedAtSec: number;
}

export interface M1PersistedState {
  /** Bounded (100, FIFO) ledger; dedup of older ids is also guaranteed by processed/claimed id lists. */
  txLog: TxLogEntry[];
  lastCrate: LastCrateOutcome | null;
  offerQueue: PersistedOfferQueueEntry[];
  /** Next `PersistedOfferQueueEntry.seq`. */
  offerQueueSeq: number;
  /** Non-critical analytics events refused because the outbox hit its hard cap (never silent). */
  analyticsDropped: number;
}

/** Durable outcome returned by every store `*Durable` wrapper and `commitDurable`. */
export interface DurableOutcome<T> {
  txId: string;
  status: TxStatus;
  /** `status === 'verified'`; the only value UI may treat as success. */
  saved: boolean;
  /** Mutation result when the mutation ran (or the recorded one for a repeated verified id). */
  result: T | null;
  error: string | null;
  /** `true` when `reconcileTx(txId)` can still turn `uncertain` into `verified`. */
  reconcilable: boolean;
  /** `true` when the id was already applied earlier and nothing was repeated. */
  repeated: boolean;
}

export type LoadGatePhase = 'loading' | 'ready' | 'failed';

/** Why the load gate is closed. `none` while loading/ready. */
export type LoadFailureKind =
  | 'none'
  | 'read_error'
  | 'corrupt_envelope'
  | 'state_null'
  | 'state_missing'
  | 'future_version'
  | 'validation_failed'
  | 'backup_failed'
  | 'write_failed'
  | 'readback_failed'
  | 'readback_mismatch'
  | 'unknown_write_outcome';

/** What the player may be told about stored data. */
export type LoadDataFate =
  | 'untouched' // main record never modified
  | 'recovered_from_backup' // main re-derived from the sound raw backup
  | 'migrated' // legacy save migrated and verified
  | 'unknown'; // a write was attempted and its outcome could not be established

export interface LoadGateSnapshot {
  phase: LoadGatePhase;
  failure: LoadFailureKind;
  message: string | null;
  fate: LoadDataFate;
  /** Never `true` unless `phase === 'ready'`: ticks, timers and autosave are all blocked otherwise. */
  tickAllowed: boolean;
  writeAllowed: boolean;
  /** Whether `retryLoad()` is meaningful (false only for `future_version`). */
  retryable: boolean;
}

/** One safe time reading shared by simulation, offer countdowns, quest banner and payments. */
export interface SafeClock {
  /** Monotonic wall-clock ms (`max(raw, lastActiveAt)`), never moves backwards. */
  nowMs: number;
  /** Active play seconds (`service.activeTimeSec`), frozen in background. */
  activeSec: number;
  /** `raw - nowMs` in ms when the device clock is behind the safe clock (>= 0), else 0. */
  clockBehindMs: number;
}

/** Transient (never persisted) courtyard visibility fed by the window owner (Sonnet-8). */
export interface CourtyardVisibility {
  /** The Avlu scene is on screen and drawing (not covered by a sheet, tab, or background). */
  drawable: boolean;
  /**
   * A visitor offer may be generated and tapped now (drawable + room assets ready + accessible).
   * The store passes `drawable && offerEligible` as `StepOptions.offerVisible` on every tick.
   * Default is closed (no visitors) until the window owner reports otherwise.
   */
  offerEligible: boolean;
  /** Epoch ms of the last change (safe clock), for 25 s visit counting from first visible moment. */
  changedAtMs: number;
}

/** Optional write-cost experiment (OFF by default; see engine/API.md M1 v4 §9). */
export interface SaveCostStats {
  setItemCalls: number;
  serializations: number;
  physicalWrites: number;
  bytesWritten: number;
  forcedFlushes: number;
  confirmP95Ms: number;
}
