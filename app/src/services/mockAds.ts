/**
 * Mock rewarded-ad service. Shows a fake full-screen "ad" (rendered by
 * <AdOverlay/>) and resolves once. A real SDK (AdMob, AppLovin) can replace
 * this class behind the same IAdService interface.
 *
 * Guarantees (Astra review P0):
 *  - one ad at a time; each ad has an id and settles exactly once
 *  - the service, not the overlay, decides whether the ad was watched long enough
 */
import { AppState } from 'react-native';
import { analytics } from './analytics';
import type { AdPlacement, AdResult, AdShowOptions, IAdService } from './types';

export const MOCK_AD_DURATION_SEC = 3;

export interface ActiveAd {
  id: string;
  placement: AdPlacement;
  /** Reward text for the overlay (set by the flow that knows the real reward). */
  rewardLabel: string | null;
  durationSec: number;
  /** Wall time the current visible stretch began (null while app not active). */
  visibleSince: number | null;
  /** Visible milliseconds accumulated before `visibleSince`. */
  watchedMs: number;
}

/** Visible seconds watched so far (only counts time the app was in the foreground). */
export function watchedSec(ad: ActiveAd, now = Date.now()): number {
  return (ad.watchedMs + (ad.visibleSince !== null ? now - ad.visibleSince : 0)) / 1000;
}

type Listener = (ad: ActiveAd | null) => void;

class MockAdService implements IAdService {
  private listeners = new Set<Listener>();
  private active: ActiveAd | null = null;
  private resolveActive: ((r: AdResult) => void) | null = null;
  private seq = 0;
  private available = true;
  /** Number of mounted overlays; with none, a close is complete the moment the ad settles. */
  private overlays = 0;
  private closeWaiters = new Map<string, (() => void)[]>();
  private closedIds = new Set<string>();
  private presentedIds = new Set<string>();

  constructor() {
    // Seconds while the app is backgrounded do not count as watched.
    AppState.addEventListener('change', (next) => {
      const ad = this.active;
      if (!ad) return;
      const now = Date.now();
      if (next !== 'active' && ad.visibleSince !== null) {
        this.active = { ...ad, watchedMs: ad.watchedMs + (now - ad.visibleSince), visibleSince: null };
        this.emit();
      } else if (next === 'active' && ad.visibleSince === null) {
        this.active = { ...ad, visibleSince: now };
        this.emit();
      }
    });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.active);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Called by <AdOverlay/> on mount; returns the unregister function. */
  registerOverlay(): () => void {
    this.overlays += 1;
    return () => {
      this.overlays = Math.max(0, this.overlays - 1);
      if (this.overlays === 0) this.flushAllClosed();
    };
  }

  /** Called by <AdOverlay/> after the view of `adId` has actually left the screen (post commit). */
  notifyClosed(adId: string): void {
    this.closedIds.add(adId);
    if (this.closedIds.size > 32) {
      const first = this.closedIds.values().next().value;
      if (first !== undefined) this.closedIds.delete(first);
    }
    const waiters = this.closeWaiters.get(adId);
    this.closeWaiters.delete(adId);
    waiters?.forEach((w) => w());
  }

  private flushAllClosed() {
    for (const id of [...this.closeWaiters.keys()]) this.notifyClosed(id);
  }

  /**
   * Resolves once the ad window of `adId` is really gone (overlay unmounted), not after a fixed
   * delay. Resolves immediately when no overlay is mounted, the ad bypassed the overlay, or it was
   * already reported closed. A safety cap (3 s) only guards a lost notification.
   */
  whenClosed(adId: string | null | undefined): Promise<void> {
    if (!adId || this.overlays === 0 || !this.presentedIds.has(adId) || this.closedIds.has(adId)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        const list = this.closeWaiters.get(adId);
        if (list) {
          this.closeWaiters.set(adId, list.filter((w) => w !== done));
        }
        resolve();
      }, 3000);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      this.closeWaiters.set(adId, [...(this.closeWaiters.get(adId) ?? []), done]);
    });
  }

  private emit() {
    for (const l of this.listeners) l(this.active);
  }

  /** Called by the overlay. Ignored unless `adId` is the ad currently showing. */
  finish(adId: string, userWantsReward: boolean): void {
    const ad = this.active;
    const resolve = this.resolveActive;
    if (!ad || ad.id !== adId || !resolve) return;
    const completed = userWantsReward && watchedSec(ad) >= ad.durationSec - 0.05;
    this.active = null;
    this.resolveActive = null;
    this.emit();
    analytics.resumeActive('ad');
    resolve(
      completed
        ? { rewarded: true, outcome: 'rewarded', adId }
        : {
            rewarded: false,
            outcome: 'cancelled',
            adId,
            cancelledReason: userWantsReward ? 'too_early' : 'closed_early',
          },
    );
  }

  /**
   * Fails the currently active ad with a provider-level outcome (`unavailable` or `failed`).
   * Ignored unless `adId` matches the active ad.
   */
  fail(
    adId: string,
    outcome: 'unavailable' | 'failed' = 'failed',
    reason?: string,
  ): void {
    const ad = this.active;
    const resolve = this.resolveActive;
    if (!ad || ad.id !== adId || !resolve) return;
    this.active = null;
    this.resolveActive = null;
    this.emit();
    analytics.resumeActive('ad');
    resolve({
      rewarded: false,
      outcome,
      adId,
      cancelledReason: reason ?? outcome,
    });
  }

  /** Controls mock ad inventory availability (for tests and debug). */
  setAvailable(available: boolean): void {
    this.available = available;
  }

  /** Returns true when a rewarded ad is ready to present (or bypassed via Remove Ads). */
  isRewardedReady(_placement: AdPlacement, options?: { removeAds?: boolean }): boolean {
    if (options?.removeAds) return true;
    return this.available && this.active === null;
  }

  /** Returns true while a rewarded ad overlay is currently active. */
  hasActiveAd(): boolean {
    return this.active !== null;
  }

  showRewarded(placement: AdPlacement, options?: AdShowOptions): Promise<AdResult> {
    const adId = `ad_${Date.now().toString(36)}_${++this.seq}`;
    if (options?.removeAds) {
      return Promise.resolve({
        rewarded: true,
        outcome: 'rewarded',
        bypassedByRemoveAds: true,
        adId,
      });
    }
    if (this.active) {
      return Promise.resolve({
        rewarded: false,
        outcome: 'busy',
        adId,
        cancelledReason: 'busy',
      });
    }
    if (!this.available) {
      return Promise.resolve({
        rewarded: false,
        outcome: 'unavailable',
        adId,
        cancelledReason: 'no_fill',
      });
    }
    return new Promise<AdResult>((resolve) => {
      this.presentedIds.add(adId);
      if (this.presentedIds.size > 32) {
        const first = this.presentedIds.values().next().value;
        if (first !== undefined) this.presentedIds.delete(first);
      }
      this.active = {
        id: adId,
        placement,
        rewardLabel: options?.rewardLabel ?? null,
        durationSec: MOCK_AD_DURATION_SEC,
        visibleSince: AppState.currentState === 'active' ? Date.now() : null,
        watchedMs: 0,
      };
      this.resolveActive = resolve;
      analytics.pauseActive('ad'); // ad time is not play time
      this.emit();
    });
  }
}

export const adService = new MockAdService();
