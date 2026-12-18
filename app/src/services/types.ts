/**
 * Service layer interfaces and DTO types for Ads, In-App Purchases (IAP),
 * and local retention/funnel Analytics.
 *
 * Imports only domain IDs from `../store/types` to maintain a strict
 * one-way dependency graph (`store/types` <- `services/types`).
 */

import type {
  AdRewardKind,
  IAPProductId,
  V3AnalyticsEventName,
} from '../store/types';

// ---------------------------------------------------------------------------
// Rewarded Ads Service Types
// ---------------------------------------------------------------------------

/** Rewarded ad placement identifier matching store `AdRewardKind`. */
export type AdPlacement = AdRewardKind;

/** Provider-level outcome reported by an `IAdService` implementation. */
export type AdProviderOutcome =
  | 'rewarded'
  | 'cancelled'
  | 'unavailable'
  | 'failed'
  | 'busy';

/** Result returned after attempting to show a rewarded video ad. */
export interface AdResult {
  /** True if the user earned the reward (watched in full or bypassed via Remove Ads). */
  rewarded: boolean;
  /** Optional structured provider outcome when reported by the ad service. */
  outcome?: AdProviderOutcome;
  /** True when the reward was granted immediately because `removeAds` is active. */
  bypassedByRemoveAds?: boolean;
  /** Optional reason if the ad was dismissed, failed, or unavailable. */
  cancelledReason?: string;
  /** Unique id of this ad attempt (offer/attempt correlation in analytics). */
  adId?: string;
}

/** Options for presenting a rewarded ad. */
export interface AdShowOptions {
  removeAds?: boolean;
  /** Short, already-localized reward text the (mock) overlay shows, e.g. "+₺500" or "10 dk ×2 gelir". */
  rewardLabel?: string;
}

/** Abstraction over rewarded video ad providers (mock in dev, native SDK in prod). */
export interface IAdService {
  /** Present a rewarded ad for the given placement or bypass if `removeAds` is enabled. */
  showRewarded(
    placement: AdPlacement,
    options?: AdShowOptions,
  ): Promise<AdResult>;
  /** Optional readiness probe so unavailable ad inventory never counts as an offerer impression. */
  isRewardedReady?(placement: AdPlacement, options?: { removeAds?: boolean }): boolean;
  /** Optional probe indicating whether a rewarded ad overlay is currently open. */
  hasActiveAd?(): boolean;
}

// ---------------------------------------------------------------------------
// In-App Purchase (IAP) Service Types
// ---------------------------------------------------------------------------

/** Storefront metadata and reward payload for a single IAP product. */
export interface IAPProduct {
  /** Unique product identifier matching `IAPProductId`. */
  id: IAPProductId;
  /** Localized product title shown in the shop UI. */
  title: string;
  /** Localized product description. */
  description: string;
  /** Numeric price in Turkish Lira (TRY). */
  priceTRY: number;
  /** Formatted price string for display (e.g. "₺49,99"). */
  priceFormatted: string;
  /** Whether the product can only be purchased once per account/save. */
  oneTime: boolean;
  /** Optional promotional badge text (e.g. "En Popüler", "%70 İndirim"). */
  badge?: string;
  /** Diamonds granted by this product, if any. */
  diamonds?: number;
  /** Instant time-warp duration in seconds granted by this product, if any. */
  timeWarpSec?: number;
  /** Temporary income boost duration in seconds granted by this product, if any. */
  boostSec?: number;
  /** Whether purchasing this product permanently removes mandatory/rewarded ad waits. */
  removesAds?: boolean;
}

/** Result of a purchase attempt through `IIAPService`. */
export interface PurchaseResult {
  /** Whether the transaction succeeded and entitlement should be granted. */
  success: boolean;
  /** Identifier of the attempted product. */
  productId: IAPProductId;
  /** Store/mock transaction identifier when `success` is true. */
  transactionId?: string;
  /** True if the user cancelled the checkout flow. */
  cancelled?: boolean;
  /** Error message when the purchase failed unexpectedly. */
  error?: string;
}

/** Abstraction over native IAP stores (mock in dev, StoreKit/Billing in prod). */
export interface IIAPService {
  /** Read-only catalog of available IAP products. */
  readonly products: readonly IAPProduct[];
  /** Look up product metadata by its `IAPProductId`. */
  getProduct(productId: IAPProductId): IAPProduct | undefined;
  /** Initiate a purchase flow for the specified product. */
  purchase(productId: IAPProductId): Promise<PurchaseResult>;
}

// ---------------------------------------------------------------------------
// Analytics & Retention Service Types
// ---------------------------------------------------------------------------

/** Tracked gameplay, monetization, and retention event names (v3 + legacy UI compatibility). */
export type AnalyticsEventName =
  | V3AnalyticsEventName
  | 'business_unlocked'
  | 'business_upgraded'
  | 'manager_hired'
  | 'upgrade_purchased'
  | 'fame_upgrade_purchased'
  | 'prestige_triggered'
  | 'prestige_available'
  | 'first_production_started'
  | 'shop_viewed'
  | 'screen_view'
  | 'debug_opened'
  | 'export_requested'
  | 'shop_scene_shown'
  | 'save_migrated'
  | 'save_migration_failed'
  | 'save_write_failed'
  | 'memory_budget_sample';

/** Flat key-value properties attached to an analytics event. */
export type AnalyticsEventProps = Record<
  string,
  string | number | boolean | null | undefined
>;

/** Persisted analytics event record. */
export interface AnalyticsEventRecord {
  /** Unique event ID. */
  id: string;
  /** Event name from `AnalyticsEventName`. */
  name: AnalyticsEventName;
  /** Epoch timestamp (ms) when the event was recorded. */
  timestamp: number;
  /** Identifier of the session in which the event occurred. */
  sessionId: string;
  /** Optional structured metadata associated with the event. */
  props?: AnalyticsEventProps;
}

/** Aggregated local retention and monetization summary metrics. */
export interface RetentionSummary {
  /** ISO calendar date (`YYYY-MM-DD`) when the user first launched the app. */
  firstSeenDate: string;
  /** Whole calendar days elapsed since `firstSeenDate`. */
  daysSinceInstall: number;
  /** Sorted unique calendar dates (`YYYY-MM-DD`) on which the user was active. */
  activeDays: string[];
  /** True if the user was active on exactly calendar day 1 after install (classic D1). */
  d1Retained: boolean;
  /** True if the user was active on exactly calendar day 7 after install (classic D7). */
  d7Retained: boolean;
  /** Total number of recorded play sessions. */
  totalSessions: number;
  /** Total accumulated play time across all sessions in seconds. */
  totalPlayTimeSec: number;
  /** Average session duration in seconds. */
  avgSessionDurationSec: number;
  /** Accumulated play time today in seconds. */
  todayPlayTimeSec: number;
  /** True if the player has completed at least one IAP purchase. */
  hasPurchased: boolean;
  /** Cumulative play seconds at the moment of the first purchase, or `null`. */
  firstPurchaseAtSec: number | null;
  /** Total number of rewarded ad offers shown. */
  adOffersShown: number;
  /** Total number of rewarded ad offers accepted. */
  adOffersAccepted: number;
}

/** Abstraction for local event tracking and retention metrics storage. */
export interface IAnalyticsService {
  /** Initialize storage and load existing retention/event records. */
  init(): Promise<void>;
  /** Start a new session, compute daily retention, and return the new `sessionId`. */
  startSession(): Promise<string>;
  /** End the active session and record its duration in seconds. */
  endSession(durationSec?: number): Promise<void>;
  /** Enqueue/record an analytics event with optional properties. */
  track(event: AnalyticsEventName, props?: AnalyticsEventProps): void;
  /** Retrieve all stored analytics event records. */
  getEvents(): Promise<AnalyticsEventRecord[]>;
  /** Compute and return the current aggregated retention summary. */
  getRetentionSummary(): Promise<RetentionSummary>;
  /** Serialize all stored analytics data and summary as formatted JSON. */
  exportJSON(): Promise<string>;
  /** Wipe all stored analytics events and retention state. */
  clear(): Promise<void>;
}
