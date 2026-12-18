/**
 * Glue between UI, ad/IAP/policy services, store and analytics, so every screen
 * fires the same events in the same order and enforces M1 durability:
 *   ad:    ad_offer_accepted → (ad) → ad_completed | ad_cancelled → store → flushSave → reward_granted
 *   iap:   purchase_initiated → (store sheet) → purchase_cancelled | purchase_failed
 *          | store.grantPurchase(txId) + flushSave → purchase_completed (+first_purchase once)
 *   crate: crate_rates_view → live region check → store.openCrate(txId) + flushSave → crate_open | crate_blocked
 *   offer: beginOfferAd(offerId) → (ad) → cancelOfferAd | claimOffer(offerId) + flushSave → offer_man_claimed
 */
import { Alert } from 'react-native';
import type {
  AdRewardKind,
  AdRewardResult,
  ContentWaveConfig,
  DiamondItemId,
  DiamondSpendResult,
  IAPProductId,
  MasteryNodeId,
  MasteryResetResult,
  MasteryUpgradeResult,
  OfferActionResult,
  QuestClaimResult,
  TravelResult,
} from '../store/types';
import {
  ackPendingAnalytics,
  claimOfferDurable,
  commitDurable,
  reconcileTx,
  upgradeMasteryDurable as upgradeMasteryDurableCore,
  drainPendingAnalytics,
  flushSave,
  getLastSaveError,
  grantPurchaseDurable,
  useGameStore,
} from '../store/useGameStore';
import type { AdPlacement, AdResult, AnalyticsEventName } from './types';
import { adService } from './mockAds';
import { formatCurrency } from '../engine/format';
import { analytics } from './analytics';
import {
  createTransactionId,
  isCrateInFlight,
  openCrateDurable as openCrateDurableCore,
  trackCrateRatesViewed,
  type OpenCrateFlowOutcome,
  type OpenCrateRequest,
} from './crateFlow';
import { iapService } from './mockIAP';
import { resolveV3StoreBridge } from './v3Contracts';

export { createTransactionId, isCrateInFlight, trackCrateRatesViewed };
export type { OpenCrateFlowOutcome, OpenCrateRequest };

/** Detailed, UI-facing outcome status for rewarded-ad flows. */
export type AdFlowStatus =
  | 'granted'
  | 'cancelled'
  | 'unavailable'
  | 'failed'
  | 'busy';

/** Detailed outcome of attempting to watch a rewarded ad (before store reward delivery). */
export type WatchRewardedAdOutcome =
  | {
      status: 'granted';
      adId: string;
      bypassedByRemoveAds: boolean;
      canRetry: false;
      reason: null;
    }
  | {
      status: 'cancelled';
      adId: string | null;
      bypassedByRemoveAds: false;
      canRetry: true;
      reason: string;
    }
  | {
      status: 'unavailable';
      adId: string | null;
      bypassedByRemoveAds: false;
      canRetry: true;
      reason: string;
    }
  | {
      status: 'failed';
      adId: string | null;
      bypassedByRemoveAds: false;
      canRetry: true;
      reason: string;
    }
  | {
      status: 'busy';
      adId: string | null;
      bypassedByRemoveAds: false;
      canRetry: false;
      reason: 'busy';
    };

/** Detailed outcome of a rewarded-ad flow including store reward delivery. */
export type AdRewardFlowOutcome =
  | {
      status: 'granted';
      granted: true;
      adId: string;
      bypassedByRemoveAds: boolean;
      canRetry: false;
      reason: null;
      reward: AdRewardResult;
    }
  | {
      status: 'cancelled';
      granted: false;
      adId: string | null;
      bypassedByRemoveAds: false;
      canRetry: true;
      reason: string;
      reward: null;
    }
  | {
      status: 'unavailable';
      granted: false;
      adId: string | null;
      bypassedByRemoveAds: false;
      canRetry: true;
      reason: string;
      reward: null;
    }
  | {
      status: 'failed';
      granted: false;
      adId: string | null;
      bypassedByRemoveAds: boolean;
      canRetry: boolean;
      reason: string;
      /** Non-null when the ad completed but the store rejected reward delivery (e.g. `claim_changed`). */
      reward: AdRewardResult | null;
    }
  | {
      status: 'busy';
      granted: false;
      adId: string | null;
      bypassedByRemoveAds: false;
      canRetry: false;
      reason: 'busy';
      reward: null;
    };

/** Detailed outcome for the Tur 3 Offer Man ("Para teklif eden adam") rewarded flow. */
export type OfferManFlowOutcome =
  | {
      status: 'granted';
      granted: true;
      offerId: string;
      adId: string;
      bypassedByRemoveAds: boolean;
      canRetry: false;
      reason: null;
      reward: OfferActionResult;
    }
  | {
      status: 'cancelled' | 'unavailable' | 'failed' | 'save_failed' | 'busy';
      granted: false;
      offerId: string;
      adId: string | null;
      bypassedByRemoveAds: boolean;
      canRetry: boolean;
      reason: string;
      reward: OfferActionResult | null;
    };

const CANCELLED_REASONS = new Set([
  'closed_early',
  'too_early',
  'cancelled',
  'canceled',
  'user_cancelled',
  'user_canceled',
  'dismissed',
]);

const UNAVAILABLE_REASONS = new Set([
  'unavailable',
  'no_fill',
  'not_ready',
  'not_loaded',
  'no_inventory',
  'ad_unavailable',
]);

const shownThisSession = new Set<string>();
const shownOfferIds = new Set<string>();

/** Visitor stays tappable for its first 23 active seconds (arriving 2 + waiting 21); the last 2 are "leaving". */
export const OFFER_TAPPABLE_SEC = 23;
/** Default ×2 support length when an offer carries no `boostSec` (95 #4: 10 dakika). */
export const OFFER_BOOST_DEFAULT_SEC = 600;

/**
 * Reward shape of a visitor offer. `rewardKind` / `boostSec` come from the engine (Sonnet-1) through
 * the room/tur3 views; a kind-less (legacy) offer is cash. A ×2 offer legitimately has `rewardCash = 0`.
 */
export interface OfferRewardShape {
  rewardKind?: 'cash' | 'income_boost_x2';
  rewardCash?: number;
  boostSec?: number;
}

export function isBoostOffer(offer: OfferRewardShape | null | undefined): boolean {
  return offer?.rewardKind === 'income_boost_x2';
}

/** Whole minutes of a ×2 offer ("10 dk ×2 gelir"). */
export function offerBoostMinutes(offer: OfferRewardShape | null | undefined): number {
  const sec = offer?.boostSec && offer.boostSec > 0 ? offer.boostSec : OFFER_BOOST_DEFAULT_SEC;
  return Math.max(1, Math.round(sec / 60));
}

/** Short reward text: "+₺500" for cash, "10 dk ×2 gelir" for ×2. */
export function describeOfferReward(offer: OfferRewardShape | null | undefined): string {
  if (isBoostOffer(offer)) return `${offerBoostMinutes(offer)} dk ×2 gelir`;
  return `+${formatCurrency(Math.max(0, Math.floor(offer?.rewardCash ?? 0)))}`;
}
/** Offline claims applied in memory whose save has not been confirmed yet (settled by claimId). */
interface UnsettledOfflineClaim {
  claimId: string;
  awarded: number;
  doubled: boolean;
  adId: string | null;
  source: string;
}
const unsettledOffline = new Map<string, UnsettledOfflineClaim>();
interface UnsettledOfferReward {
  offerId: string;
  adId: string;
  bypassedByRemoveAds: boolean;
  claim: OfferActionResult;
  source: string;
  txId: string;
}
/** Offer rewards granted in memory whose write failed; settled by id, never by another ad. */
const unsettledOffers = new Map<string, UnsettledOfferReward>();
const offerReconcileInFlight = new Set<string>();
const offlineClaimInFlight = new Set<string>();
const questClaimInFlight = new Set<string>();
const masteryUpgradeInFlight = new Set<string>();
let adInFlight = false;
let purchaseInFlight = false;
let masteryResetInFlight = false;
let travelInFlight = false;
let diamondSpendInFlight = false;

/** Returns true while a rewarded ad flow is currently active. */
export function isAdInFlight(): boolean {
  return adInFlight || adService.hasActiveAd();
}

/** Returns true while an IAP purchase flow is currently active. */
export function isPurchaseInFlight(): boolean {
  return purchaseInFlight;
}

/**
 * Returns true while any transactional ad, purchase, crate, travel, or reset flow is open.
 * Guards against city travel or mastery reset during an active ad/claim (73 M1).
 */
export function hasActiveBlockingFlow(): boolean {
  return (
    isAdInFlight() ||
    purchaseInFlight ||
    isCrateInFlight() ||
    masteryResetInFlight ||
    travelInFlight ||
    diamondSpendInFlight
  );
}

/**
 * Returns true if the Offer Man can actually grant a reward right now
 * (either Remove Ads entitlement is owned OR rewarded ad inventory is ready).
 * 73 §4: "Hazır reklam veya hak yoksa gösterim sayma."
 */
export function canShowOfferManAd(removeAds?: boolean): boolean {
  const bypass = removeAds ?? useGameStore.getState().removeAds;
  return adService.isRewardedReady('offer_man', { removeAds: bypass });
}

/** Pushes current ad readiness to the store (`setOfferAdReady`). */
export function syncOfferAdReadiness(): boolean {
  const ready = canShowOfferManAd();
  resolveV3StoreBridge().setOfferAdReady?.(ready);
  return ready;
}

/** Track an ad offer impression once per placement+source per app process. */
export function trackAdOfferShown(kind: AdPlacement, source: string, oncePerSession = true) {
  const key = `${kind}:${source}`;
  if (oncePerSession && shownThisSession.has(key)) return;
  shownThisSession.add(key);
  analytics.track('ad_offer_shown', { placement: kind, source });
}

/** Allow an always-visible offer to log a fresh impression (e.g. after cooldown ends). */
export function resetAdOfferShown(kind: AdPlacement, source: string) {
  shownThisSession.delete(`${kind}:${source}`);
}

/**
 * Tracks a visible Offer Man appearance once per `offerId`.
 * Returns false (without counting impression) if no ad is ready and Remove Ads is not owned.
 */
export function trackOfferManShown(
  offerId: string,
  rewardCash: number,
  source = 'room_gate',
): boolean {
  if (!canShowOfferManAd()) return false;
  if (shownOfferIds.has(offerId)) return true;
  shownOfferIds.add(offerId);
  analytics.track('offer_man_shown', {
    offer_id: offerId,
    reward_cash: Math.floor(rewardCash),
    bypass: useGameStore.getState().removeAds,
    source,
  });
  analytics.track('ad_offer_shown', {
    placement: 'offer_man',
    offer_id: offerId,
    source,
  });
  return true;
}

/** Dismisses the active Offer Man ("Geç") without claiming any reward. */
export function dismissOfferMan(offerId: string, source = 'room_gate'): OfferActionResult {
  const bridge = resolveV3StoreBridge();
  const res: OfferActionResult = bridge.dismissOffer
    ? bridge.dismissOffer(offerId)
    : { ok: false, reason: 'no_active_offer' };
  if (res.ok) {
    void flushPendingAnalytics();
  } else {
    analytics.track('offer_man_dismissed', { offer_id: offerId, source });
  }
  return res;
}

function classifyNonRewardedAd(result: AdResult): Exclude<WatchRewardedAdOutcome, { status: 'granted' }> {
  const adId = result.adId ?? null;
  const rawReason = result.cancelledReason;

  if (result.outcome === 'busy' || rawReason === 'busy') {
    return {
      status: 'busy',
      adId,
      bypassedByRemoveAds: false,
      canRetry: false,
      reason: 'busy',
    };
  }

  if (
    result.outcome === 'cancelled' ||
    (result.outcome === undefined && rawReason !== undefined && CANCELLED_REASONS.has(rawReason))
  ) {
    return {
      status: 'cancelled',
      adId,
      bypassedByRemoveAds: false,
      canRetry: true,
      reason: rawReason ?? 'cancelled',
    };
  }

  if (
    result.outcome === 'unavailable' ||
    (result.outcome === undefined && rawReason !== undefined && UNAVAILABLE_REASONS.has(rawReason))
  ) {
    return {
      status: 'unavailable',
      adId,
      bypassedByRemoveAds: false,
      canRetry: true,
      reason: rawReason ?? 'unavailable',
    };
  }

  return {
    status: 'failed',
    adId,
    bypassedByRemoveAds: false,
    canRetry: true,
    reason: rawReason ?? 'unknown',
  };
}

async function executeRewardedAd(
  kind: AdPlacement,
  source: string,
  rewardLabel?: string,
): Promise<WatchRewardedAdOutcome> {
  const removeAds = useGameStore.getState().removeAds;
  analytics.track('ad_offer_accepted', { placement: kind, source, bypass: removeAds });
  let result: AdResult;
  try {
    result = await adService.showRewarded(kind, { removeAds, rewardLabel });
  } catch (err) {
    const reason = err instanceof Error && err.message ? err.message : 'ad_error';
    analytics.track('ad_cancelled', {
      placement: kind,
      source,
      offer_id: null,
      reason,
      outcome: 'failed',
    });
    return {
      status: 'failed',
      adId: null,
      bypassedByRemoveAds: false,
      canRetry: true,
      reason,
    };
  }

  // The ad window must be really gone before any claim, event or next window starts (no fixed delay).
  await adService.whenClosed(result.adId);

  if (!result.rewarded) {
    const classified = classifyNonRewardedAd(result);
    analytics.track('ad_cancelled', {
      placement: kind,
      source,
      offer_id: result.adId ?? null,
      reason: result.cancelledReason ?? classified.reason,
      outcome: classified.status,
    });
    return classified;
  }

  const adId = result.adId ?? 'bypass';
  const bypassedByRemoveAds = !!result.bypassedByRemoveAds;
  analytics.track('ad_completed', {
    placement: kind,
    source,
    offer_id: result.adId ?? null,
    bypass: bypassedByRemoveAds,
  });
  return {
    status: 'granted',
    adId,
    bypassedByRemoveAds,
    canRetry: false,
    reason: null,
  };
}

/**
 * Show a rewarded ad (or bypass with Remove Ads) and return a discriminated outcome
 * (`granted` | `cancelled` | `unavailable` | `failed` | `busy`).
 */
export async function watchRewardedAdDetailed(
  kind: AdPlacement,
  source: string,
): Promise<WatchRewardedAdOutcome> {
  if (adInFlight) {
    return {
      status: 'busy',
      adId: null,
      bypassedByRemoveAds: false,
      canRetry: false,
      reason: 'busy',
    };
  }
  adInFlight = true;
  try {
    return await executeRewardedAd(kind, source);
  } finally {
    adInFlight = false;
  }
}

/** Show a rewarded ad (or bypass with Remove Ads). Returns the ad id when rewarded, else null. */
export async function watchRewardedAd(kind: AdPlacement, source: string): Promise<string | null> {
  const outcome = await watchRewardedAdDetailed(kind, source);
  return outcome.status === 'granted' ? outcome.adId : null;
}

function logReward(kind: AdPlacement, source: string, adId: string, r: AdRewardResult) {
  analytics.track('reward_granted', {
    placement: kind,
    source,
    offer_id: adId,
    granted: r.granted,
    reason: r.reason ?? null,
    awarded_cash: r.cashAwarded ?? null,
    added_boost_sec: r.addedBoostSec ?? null,
  });
}

async function runRewardedAdFlow(
  kind: AdRewardKind,
  source: string,
  applyReward: () => AdRewardResult,
  claimId?: string,
): Promise<AdRewardFlowOutcome> {
  if (adInFlight) {
    return {
      status: 'busy',
      granted: false,
      adId: null,
      bypassedByRemoveAds: false,
      canRetry: false,
      reason: 'busy',
      reward: null,
    };
  }
  adInFlight = true;
  try {
    const adOutcome = await executeRewardedAd(kind, source);
    if (adOutcome.status !== 'granted') {
      return {
        ...adOutcome,
        granted: false,
        reward: null,
      };
    }

    let r: AdRewardResult;
    if (kind === 'offline_x2' && claimId !== undefined) {
      // Same ledger id as the normal claim (`offline:<claimId>`): one payout whichever path wins.
      const tx = await commitDurable<AdRewardResult>({
        txId: `offline:${claimId}`,
        kind: 'offline_claim',
        apply: () => {
          const x = applyReward();
          return { applied: x.granted, result: x, reason: x.reason };
        },
      });
      r = tx.result ?? { granted: false, reason: 'already_claimed' };
      if (r.granted && !tx.saved) {
        unsettledOffline.set(claimId, {
          claimId,
          awarded: r.cashAwarded ?? 0,
          doubled: true,
          adId: adOutcome.adId,
          source,
        });
        analytics.track('save_write_failed', {
          context: 'offline_double_claim',
          claim_id: claimId,
          error: tx.error ?? 'save_failed',
        });
        return {
          status: 'failed',
          granted: false,
          adId: adOutcome.adId,
          bypassedByRemoveAds: adOutcome.bypassedByRemoveAds,
          canRetry: true,
          reason: 'save_failed',
          reward: r,
        };
      }
      if (r.granted) await flushPendingAnalytics();
    } else {
      r = applyReward();
    }
    logReward(kind, source, adOutcome.adId, r);
    if (!r.granted) {
      return {
        status: 'failed',
        granted: false,
        adId: adOutcome.adId,
        bypassedByRemoveAds: adOutcome.bypassedByRemoveAds,
        canRetry: false,
        reason: r.reason ?? 'reward_rejected',
        reward: r,
      };
    }

    void flushPendingAnalytics();
    return {
      status: 'granted',
      granted: true,
      adId: adOutcome.adId,
      bypassedByRemoveAds: adOutcome.bypassedByRemoveAds,
      canRetry: false,
      reason: null,
      reward: r,
    };
  } finally {
    adInFlight = false;
  }
}

/** Rewarded ad for a store-side reward (boost, rush, offer_man) with detailed discriminated outcome. */
export async function watchAdForRewardDetailed(
  kind: Exclude<AdRewardKind, 'offline_x2'>,
  source: string,
): Promise<AdRewardFlowOutcome> {
  // 95 #1/#4: ×2 support and visitor rewards are only available through a real visitor offer
  // (`watchAdForOfferManDetailed`). The old HUD/generic path is rejected before any ad or event.
  if (kind === 'income_boost_x2' || kind === 'offer_man' || kind === 'customer_rush') {
    return {
      status: 'failed',
      granted: false,
      adId: null,
      bypassedByRemoveAds: false,
      canRetry: false,
      reason: 'offer_flow_required',
      reward: null,
    };
  }
  return runRewardedAdFlow(kind, source, () => useGameStore.getState().adReward(kind, Date.now()));
}

/** Rewarded ad for a store-side reward (boost, rush). Returns null if ad did not complete. */
export async function watchAdForReward(
  kind: Exclude<AdRewardKind, 'offline_x2'>,
  source: string,
): Promise<AdRewardResult | null> {
  const outcome = await watchAdForRewardDetailed(kind, source);
  return outcome.reward;
}

/**
 * Offline bonus with detailed discriminated outcome: ad first, then the store pays
 * base + bonus for THE SAME claim that was on screen when the ad started.
 */
export async function watchAdForOfflineDoubleDetailed(
  source: string,
  claimId: string,
): Promise<AdRewardFlowOutcome> {
  return runRewardedAdFlow('offline_x2', source, () =>
    useGameStore.getState().adReward('offline_x2', Date.now(), claimId),
    claimId,
  );
}

/**
 * Offline bonus: ad first, then the store pays base + bonus for THE SAME claim
 * that was on screen when the ad started (a stale ad can't pay a newer claim).
 */
export async function watchAdForOfflineDouble(
  source: string,
  claimId: string,
): Promise<AdRewardResult | null> {
  const outcome = await watchAdForOfflineDoubleDetailed(source, claimId);
  return outcome.reward;
}

/** True while an offerId waits for a confirmed write (UI shows "Tekrar dene"; no new ad or payment). */
export function hasUnsettledOfferReward(offerId: string): boolean {
  return unsettledOffers.has(offerId);
}

async function finishOfferReward(u: UnsettledOfferReward): Promise<OfferManFlowOutcome> {
  // Single gate: the ledger row `offer_claim:<offerId>` on disk is the only success signal.
  const status = await reconcileTx(u.txId);
  if (status !== 'verified') {
    return {
      status: 'save_failed',
      granted: false,
      offerId: u.offerId,
      adId: u.adId,
      bypassedByRemoveAds: u.bypassedByRemoveAds,
      canRetry: true,
      reason: 'save_unconfirmed',
      reward: u.claim,
    };
  }
  unsettledOffers.delete(u.offerId);
  await flushPendingAnalytics();
  await analytics.init();
  // Same event id on every path (first success or reconcile): recorded exactly once.
  analytics.trackExternal(`ev_offer_reward_${u.offerId}`, 'reward_granted', {
    placement: 'offer_man',
    source: u.source,
    offer_id: u.offerId,
    ad_id: u.adId,
    granted: true,
    reason: null,
    awarded_cash: u.claim.cashAwarded ?? null,
    added_boost_sec: u.claim.addedBoostSec ?? null,
  });
  await analytics.flush();
  return {
    status: 'granted',
    granted: true,
    offerId: u.offerId,
    adId: u.adId,
    bypassedByRemoveAds: u.bypassedByRemoveAds,
    canRetry: false,
    reason: null,
    reward: u.claim,
  };
}

/** Re-confirms the write of an already granted offer reward with the SAME id (no ad, no second payout). */
export async function reconcileOfferReward(offerId: string): Promise<OfferManFlowOutcome> {
  const u = unsettledOffers.get(offerId);
  if (!u) {
    return {
      status: 'failed',
      granted: false,
      offerId,
      adId: null,
      bypassedByRemoveAds: false,
      canRetry: false,
      reason: 'nothing_to_reconcile',
      reward: null,
    };
  }
  if (offerReconcileInFlight.has(offerId)) {
    return {
      status: 'busy',
      granted: false,
      offerId,
      adId: u.adId,
      bypassedByRemoveAds: u.bypassedByRemoveAds,
      canRetry: false,
      reason: 'busy',
      reward: u.claim,
    };
  }
  offerReconcileInFlight.add(offerId);
  try {
    return await finishOfferReward(u);
  } finally {
    offerReconcileInFlight.delete(offerId);
  }
}

/**
 * Tur 3 Offer Man ("Para teklif eden adam") end-to-end rewarded flow (73 §4, 75, 79):
 *  1. Marks `beginOfferAd(offerId)` in store BEFORE starting ad so even if the 25s
 *     courtyard visit expires while watching, completion is still honored.
 *  2. Runs `adService.showRewarded('offer_man', { removeAds })`.
 *  3. On cancel/unavailable/error: calls `cancelOfferAd(offerId)` (no payout; player
 *     can retry while visit time remains).
 *  4. On reward: calls `claimOffer(offerId)` -> awaits `flushSave()` -> reports
 *     success ONLY after durability is confirmed -> flushes pending analytics.
 *  5. Duplicate callbacks or force-quit retries with the same `offerId` NEVER pay twice.
 */
export async function watchAdForOfferManDetailed(
  offerId: string,
  source = 'room_gate',
): Promise<OfferManFlowOutcome> {
  const fail = (
    status: Exclude<OfferManFlowOutcome['status'], 'granted'>,
    reason: string,
    extra: Partial<Pick<OfferManFlowOutcome, 'adId' | 'bypassedByRemoveAds' | 'canRetry' | 'reward'>> = {},
  ): OfferManFlowOutcome => ({
    status,
    granted: false,
    offerId,
    adId: extra.adId ?? null,
    bypassedByRemoveAds: extra.bypassedByRemoveAds ?? false,
    canRetry: extra.canRetry ?? false,
    reason,
    reward: extra.reward ?? null,
  });

  if (unsettledOffers.has(offerId)) return reconcileOfferReward(offerId);
  if (adInFlight) return fail('busy', 'busy');

  adInFlight = true;
  // True between a successful `beginOfferAd` and a settled claim: any other exit must release `watching`.
  let begun = false;
  let claimed = false;
  const bridge = resolveV3StoreBridge();
  try {
    if (!bridge.beginOfferAd || !bridge.claimOffer) {
      return fail('failed', 'v3_store_not_available');
    }

    // Preflight save check: never start a reward transaction on an unrecoverable save error.
    if (getLastSaveError() !== null) {
      const retry = await flushSave();
      if (!retry.ok) {
        return fail('save_failed', retry.error ?? 'save_unavailable', { canRetry: true });
      }
    }

    // Only "arriving" and "waiting" start an ad; the last 2 s of the 25 s visit are "leaving".
    const svc = useGameStore.getState().service;
    const current = svc.activeOffer;
    if (
      current &&
      current.offerId === offerId &&
      !current.watching &&
      svc.activeTimeSec - current.spawnedAtSec >= OFFER_TAPPABLE_SEC - 1e-6
    ) {
      return fail('failed', 'offer_leaving');
    }
    const rewardLabel = describeOfferReward(current && current.offerId === offerId ? current : null);

    // Readiness may have been flipped to false by a foreground sync while an earlier ad was open.
    syncOfferAdReadiness();

    const started = bridge.beginOfferAd(offerId);
    if (!started.ok) {
      // No ready inventory is "unavailable" (retryable once an ad loads), not a hard failure.
      if (started.reason === 'ad_not_ready') {
        return fail('unavailable', 'ad_not_ready', { canRetry: true, reward: started });
      }
      return fail('failed', started.reason ?? 'no_active_offer', { reward: started });
    }
    begun = true;
    // `offer_man_accepted` is emitted once per offerId by the engine's outbox (begin is idempotent);
    // a second direct track here would duplicate it.

    const adOutcome = await executeRewardedAd('offer_man', source, rewardLabel);
    if (adOutcome.status !== 'granted') {
      return fail(adOutcome.status, adOutcome.reason, {
        adId: adOutcome.adId,
        canRetry: adOutcome.canRetry,
      });
    }

    const durable = await claimOfferDurable(offerId);
    const claim: OfferActionResult = durable;
    if (!durable.ok && durable.status !== 'uncertain' && durable.status !== 'pending') {
      analytics.track('reward_granted', {
        placement: 'offer_man',
        source,
        offer_id: offerId,
        ad_id: adOutcome.adId,
        granted: false,
        reason: claim.reason ?? 'reward_rejected',
        awarded_cash: null,
      });
      return fail('failed', claim.reason ?? 'reward_rejected', {
        adId: adOutcome.adId,
        bypassedByRemoveAds: adOutcome.bypassedByRemoveAds,
        reward: claim,
      });
    }
    claimed = true;

    const unsettled: UnsettledOfferReward = {
      offerId,
      adId: adOutcome.adId,
      bypassedByRemoveAds: adOutcome.bypassedByRemoveAds,
      claim,
      source,
      txId: durable.txId,
    };
    unsettledOffers.set(offerId, unsettled);
    const done = await finishOfferReward(unsettled);
    if (done.status === 'save_failed') {
      analytics.track('save_write_failed', {
        context: 'offer_man_claim',
        offer_id: offerId,
        error: done.reason,
      });
    }
    return done;
  } finally {
    // Cancel/error/throw: release `watching` so the visitor can be tapped again; never pays.
    if (begun && !claimed) {
      try {
        bridge.cancelOfferAd?.(offerId);
      } catch {
        // best effort; the store also clears the flag on load and on expiry
      }
    }
    adInFlight = false;
    // The ad is gone: restore readiness so a still-valid visitor can be tapped again right away.
    syncOfferAdReadiness();
  }
}

/** Opens a crate transactionally (live region check + flushSave + outbox analytics). */
export function openCrateDurable(req: OpenCrateRequest): Promise<OpenCrateFlowOutcome> {
  return openCrateDurableCore(req, flushPendingAnalytics);
}

/** Confirms the ledger row `offline:<claimId>` on disk (M1 v4 `reconcileTx`); records unsettled state on failure. */
async function settleOfflineTx(
  claimId: string,
  awarded: number,
  doubled: boolean,
  adId: string | null,
  source: string,
): Promise<{ ok: boolean; reason: string | null }> {
  const status = await reconcileTx(`offline:${claimId}`);
  if (status === 'verified') {
    unsettledOffline.delete(claimId);
    await flushPendingAnalytics();
    return { ok: true, reason: null };
  }
  unsettledOffline.set(claimId, { claimId, awarded, doubled, adId, source });
  analytics.track('save_write_failed', {
    context: 'offline_claim',
    claim_id: claimId,
    error: status ?? 'save_unconfirmed',
  });
  return { ok: false, reason: 'save_failed' };
}

/**
 * Settles an offline claim that was applied but whose write is unconfirmed: only the SAME ledger
 * id is re-verified (never `applyOffline` again, never another ad). The `offline_claimed` event is
 * the engine's outbox event `ev_offline_claim_<id>`.
 */
export async function reconcileOfflineClaim(
  claimId: string,
): Promise<{ ok: boolean; awardedCash: number; reason: string | null }> {
  const pending = unsettledOffline.get(claimId);
  if (!pending) return { ok: false, awardedCash: 0, reason: 'nothing_to_reconcile' };
  const r = await settleOfflineTx(claimId, pending.awarded, pending.doubled, pending.adId, pending.source);
  return { ok: r.ok, awardedCash: pending.awarded, reason: r.reason };
}

/** True while an offline claim waits for a confirmed write (UI offers "Tekrar dene", never a new ad). */
export function hasUnsettledOfflineClaim(claimId: string): boolean {
  return unsettledOffline.has(claimId);
}

/**
 * Durable offline claim through the single gate (`commitDurable`, tx `offline:<claimId>`).
 * One operation per id; success only after the confirmed write; a repeat after an unconfirmed write
 * reconciles the same id. Screens must not send `offline_claimed` themselves.
 */
export async function claimOfflineDurable(
  doubled: boolean,
  claimId: string,
  source = 'offline_modal',
): Promise<{ ok: boolean; awardedCash: number; reason: string | null }> {
  if (offlineClaimInFlight.has(claimId)) {
    return { ok: false, awardedCash: 0, reason: 'busy' };
  }
  offlineClaimInFlight.add(claimId);
  try {
    if (unsettledOffline.has(claimId)) return await reconcileOfflineClaim(claimId);
    const out = await commitDurable<number>({
      txId: `offline:${claimId}`,
      kind: 'offline_claim',
      apply: () => {
        const awarded = useGameStore.getState().applyOffline(doubled, claimId);
        return { applied: awarded > 0, result: awarded, reason: 'already_claimed_or_missing' };
      },
    });
    if (out.status === 'verified' && !out.repeated) {
      await flushPendingAnalytics();
      return { ok: true, awardedCash: out.result ?? 0, reason: null };
    }
    if (out.status === 'uncertain' || out.status === 'pending') {
      unsettledOffline.set(claimId, { claimId, awarded: out.result ?? 0, doubled, adId: null, source });
      analytics.track('save_write_failed', {
        context: 'offline_claim',
        claim_id: claimId,
        error: out.error ?? 'save_failed',
      });
      return { ok: false, awardedCash: out.result ?? 0, reason: out.error ?? 'save_failed' };
    }
    return { ok: false, awardedCash: 0, reason: out.error ?? 'already_claimed_or_missing' };
  } finally {
    offlineClaimInFlight.delete(claimId);
  }
}

/** Durable quest claim: engine claim + confirmed write; the `quest_claimed` event is the engine's outbox event. */
export async function claimQuestDurable(): Promise<{
  ok: boolean;
  reason: string | null;
  result: QuestClaimResult | null;
}> {
  const key = String(useGameStore.getState().quests.currentQuestIndex);
  if (questClaimInFlight.has(key)) return { ok: false, reason: 'busy', result: null };
  questClaimInFlight.add(key);
  try {
    const out = await commitDurable<QuestClaimResult | null>({
      txId: `quest_claim:${key}:${useGameStore.getState().quests.completedQuestIds.length}`,
      kind: 'quest_claim',
      apply: () => {
        const res = useGameStore.getState().claimQuest();
        return { applied: res !== null, result: res, reason: 'not_claimable' };
      },
    });
    if (out.status !== 'verified') {
      return { ok: false, reason: out.error ?? 'save_failed', result: out.result };
    }
    await flushPendingAnalytics();
    return { ok: true, reason: null, result: out.result };
  } finally {
    questClaimInFlight.delete(key);
  }
}

/**
 * Durable city travel / second-tour start (73 M1, 75, 79):
 *  - Refuses while any ad/purchase/crate/reset flow is active.
 *  - Refuses while an uncollected `pendingOffline` receivable exists so the player
 *    always sees and claims/spends it before resetting the city.
 *  - Reports success ONLY after `flushSave()` confirms durability.
 */
export async function travelDurable(params: {
  startSecondTour?: boolean;
  contentConfig?: ContentWaveConfig;
  nowMs?: number;
} = {}): Promise<{ ok: boolean; reason: string | null; result: TravelResult | null }> {
  if (travelInFlight || hasActiveBlockingFlow()) {
    return { ok: false, reason: 'offer_ad_in_progress', result: null };
  }
  travelInFlight = true;
  try {
    const bridge = resolveV3StoreBridge();
    if (bridge.hasPendingOffline()) {
      return { ok: false, reason: 'pending_offline_unclaimed', result: null };
    }
    const action = params.startSecondTour
      ? bridge.startSecondTour
      : bridge.travelToNextCity;
    if (!action) {
      return { ok: false, reason: 'v3_store_not_available', result: null };
    }
    if (getLastSaveError() !== null) {
      const retry = await flushSave();
      if (!retry.ok) {
        return { ok: false, reason: retry.error ?? 'save_unavailable', result: null };
      }
    }

    const res = action(params.nowMs ?? Date.now(), params.contentConfig);
    if (!res.ok) {
      return { ok: false, reason: res.reason ?? 'rejected', result: res };
    }

    const saved = await flushSave();
    if (!saved.ok) {
      analytics.track('save_write_failed', {
        context: params.startSecondTour ? 'second_tour' : 'city_travel',
        error: saved.error ?? 'save_failed',
      });
      return { ok: false, reason: saved.error ?? 'save_failed', result: res };
    }

    await flushPendingAnalytics();
    return { ok: true, reason: null, result: res };
  } finally {
    travelInFlight = false;
  }
}

/** Durable mastery node upgrade (`flushSave` before reporting success + outbox flush). */
export async function upgradeMasteryDurable(
  nodeId: MasteryNodeId,
): Promise<{ ok: boolean; reason: string | null; result: MasteryUpgradeResult | null }> {
  if (masteryUpgradeInFlight.size > 0) return { ok: false, reason: 'busy', result: null };
  masteryUpgradeInFlight.add(nodeId);
  try {
    const res = await upgradeMasteryDurableCore(nodeId);
    if (!res.ok) return { ok: false, reason: res.reason ?? 'rejected', result: res };
    if (res.status !== 'verified') {
      analytics.track('save_write_failed', {
        context: 'mastery_upgrade',
        node_id: nodeId,
        error: res.error ?? 'save_failed',
      });
      return { ok: false, reason: res.error ?? 'save_failed', result: res };
    }
    await flushPendingAnalytics();
    return { ok: true, reason: null, result: res };
  } finally {
    masteryUpgradeInFlight.delete(nodeId);
  }
}

/**
 * Durable one-time free mastery reset (75 §Ustalık, 73 M1):
 *  - Single-flight lock prevents double-confirm from consuming the reset right twice.
 *  - Blocked while any ad/purchase/crate flow is active or pendingOffline exists.
 *  - Empty tree never consumes the reset right.
 */
export async function resetMasteryDurable(): Promise<{
  ok: boolean;
  reason: string | null;
  result: MasteryResetResult | null;
}> {
  if (masteryResetInFlight || hasActiveBlockingFlow()) {
    return { ok: false, reason: 'active_flow_in_progress', result: null };
  }
  masteryResetInFlight = true;
  try {
    const bridge = resolveV3StoreBridge();
    if (bridge.hasPendingOffline()) {
      return { ok: false, reason: 'pending_offline_unclaimed', result: null };
    }
    if (!bridge.resetMastery) {
      return { ok: false, reason: 'v3_store_not_available', result: null };
    }
    if (getLastSaveError() !== null) {
      const retry = await flushSave();
      if (!retry.ok) {
        return { ok: false, reason: retry.error ?? 'save_unavailable', result: null };
      }
    }
    const res = bridge.resetMastery();
    if (!res.ok) {
      return { ok: false, reason: res.reason ?? 'rejected', result: res };
    }
    const saved = await flushSave();
    if (!saved.ok) {
      analytics.track('save_write_failed', {
        context: 'mastery_reset',
        error: saved.error ?? 'save_failed',
      });
      return { ok: false, reason: saved.error ?? 'save_failed', result: res };
    }
    await flushPendingAnalytics();
    return { ok: true, reason: null, result: res };
  } finally {
    masteryResetInFlight = false;
  }
}

/**
 * Durable diamond spend (time warps 10m/1h/4h, permanent ×2, offline cap +2h).
 * Single-flight lock + preflight save check + `flushSave()` before reporting success.
 */
export async function spendDiamondsDurable(
  itemId: DiamondItemId,
  nowMs: number = Date.now(),
): Promise<{ ok: boolean; reason: string | null; result: DiamondSpendResult | null }> {
  if (diamondSpendInFlight) {
    return { ok: false, reason: 'busy', result: null };
  }
  diamondSpendInFlight = true;
  try {
    if (getLastSaveError() !== null) {
      const retry = await flushSave();
      if (!retry.ok) {
        return { ok: false, reason: retry.error ?? 'save_unavailable', result: null };
      }
    }
    const bridge = resolveV3StoreBridge();
    const res = bridge.diamondSpend
      ? bridge.diamondSpend(itemId, nowMs)
      : useGameStore.getState().diamondSpend(itemId, nowMs);
    if (!res.success) {
      return { ok: false, reason: res.reason ?? 'rejected', result: res };
    }
    const saved = await flushSave();
    if (!saved.ok) {
      analytics.track('save_write_failed', {
        context: 'diamond_spend',
        item_id: itemId,
        error: saved.error ?? 'save_failed',
      });
      return { ok: false, reason: saved.error ?? 'save_failed', result: res };
    }
    await flushPendingAnalytics();
    return { ok: true, reason: null, result: res };
  } finally {
    diamondSpendInFlight = false;
  }
}

/** Run a mock IAP purchase end-to-end. Returns true when the entitlement was granted. */
export async function buyProduct(productId: IAPProductId, source: string): Promise<boolean> {
  if (purchaseInFlight) return false; // one open transaction at a time
  purchaseInFlight = true;
  try {
    const product = iapService.getProduct(productId);
    const base = {
      product_id: productId,
      source,
      price_try: product?.priceTRY ?? null,
      is_mock: true,
    };
    // An earlier save failed: finish writing that (and any grant it holds)
    // before charging again. Never start a new transaction on a broken save.
    if (getLastSaveError() !== null) {
      const retry = await flushSave();
      if (!retry.ok) {
        analytics.track('purchase_failed', { ...base, reason: 'save_unavailable' });
        Alert.alert('Kayıt yazılamıyor', 'Satın alma şu an başlatılamadı. Lütfen biraz sonra tekrar dene.');
        return false;
      }
    }
    analytics.track('purchase_initiated', {
      ...base,
      play_time_sec: Math.round(useGameStore.getState().totalPlayTimeSec),
    });
    const result = await iapService.purchase(productId);
    if (!result.success) {
      analytics.track(result.cancelled ? 'purchase_cancelled' : 'purchase_failed', {
        ...base,
        reason: result.error ?? (result.cancelled ? 'user_cancelled' : 'unknown'),
      });
      return false;
    }
    // Grant + queued 'purchase_completed' are written atomically by the store;
    // the analytics event is then moved over by flushPendingAnalytics().
    const grant = await grantPurchaseDurable(productId, Date.now(), result.transactionId);
    if (grant.granted && !grant.saved) {
      // Granted in memory but the save failed: don't report success. The
      // grant and its queued event stay in the store and are retried by the
      // next save; the transaction id makes re-delivery idempotent.
      analytics.track('purchase_failed', {
        ...base,
        transaction_id: result.transactionId ?? null,
        reason: 'save_failed',
      });
      return false;
    }
    if (!grant.granted) {
      analytics.track('purchase_failed', {
        ...base,
        transaction_id: result.transactionId ?? null,
        reason: grant.reason ?? 'rejected',
      });
      return false;
    }
    flushPendingAnalytics();
    return true;
  } finally {
    purchaseInFlight = false;
  }
}

/**
 * Moves events the store queued together with an entitlement (e.g.
 * purchase_completed, crate_open, city_traveled, mastery_reset) into analytics,
 * deduped by id, then acks them.
 */
let analyticsTransfer: Promise<void> = Promise.resolve();

/**
 * Serialised (never two transfers at once) and only after the game save
 * that holds the grant is on disk; the store's queue is acked only once
 * analytics has written the events too.
 */
export function flushPendingAnalytics(): Promise<void> {
  analyticsTransfer = analyticsTransfer.catch(() => {}).then(transferPendingAnalytics);
  return analyticsTransfer;
}

async function transferPendingAnalytics(): Promise<void> {
  // Snapshot first: only events that existed before the save started are
  // known to be in that save. Anything queued meanwhile waits for the next run.
  const pending = drainPendingAnalytics();
  if (!pending.length) return;
  const saved = await flushSave();
  if (!saved.ok) return; // grant not durable yet: report nothing, retry later
  const done: string[] = [];
  for (const ev of pending) {
    if (analytics.trackExternal(ev.id, ev.name as AnalyticsEventName, toSnakeProps(ev.props))) {
      done.push(ev.id);
    }
  }
  if (!done.length) return;
  const ok = await analytics.flush();
  // Ack only once the events are on disk. On failure they stay recorded in
  // memory (deduped by id) and in the store queue, so the next transfer just
  // writes them again; after a restart the store queue re-delivers them.
  if (ok) ackPendingAnalytics(done);
}

/** Store queues camelCase props; analytics uses snake_case (productId → product_id, priceTRY → price_try). */
function toSnakeProps(props: Record<string, unknown>): Record<string, string | number | boolean | null | undefined> {
  const out: Record<string, string | number | boolean | null | undefined> = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    const key = k
      .replace(/([a-z0-9])([A-Z]+)/g, '$1_$2')
      .toLowerCase();
    out[key] = v as string | number | boolean | null | undefined;
  }
  return out;
}
