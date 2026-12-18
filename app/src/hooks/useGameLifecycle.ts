/**
 * Wires the pure v3 store to the device lifecycle (73 M1, 75, 79):
 *  - Waits for save hydration + migration to finish with `loadError === null`
 *    BEFORE starting the 100 ms game loop (zero ticks / auto-writes before ready).
 *  - Runs the 100 ms active-service loop ONLY while ready AND foreground active
 *    (active service, priority cooldown, tip timers & offerer timers freeze in background).
 *  - Handles background/foreground (offline earnings + durable save flush),
 *    session start/end, outbox analytics flush, offer ad readiness sync, and
 *    fail-closed remote region policy refresh.
 *  - Detects iOS 'inactive' blips without splitting sessions.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { analytics } from '../services/analytics';
import { regionPolicy } from '../services/regionPolicy';
import {
  flushPendingAnalytics,
  syncOfferAdReadiness,
} from '../services/rewardFlow';
import { resolveV3StoreBridge } from '../services/v3Contracts';
import { onAppBackground, onAppForeground, useGameStore } from '../store/useGameStore';

const TICK_MS = 100;
const MAX_DT_MS = 1000;

function subscribeHydration(onStoreChange: () => void): () => void {
  if (useGameStore.persist.hasHydrated()) return () => {};
  const unsub = useGameStore.persist.onFinishHydration(() => {
    unsub();
    onStoreChange();
  });
  return unsub;
}

function getHydrationSnapshot(): boolean {
  return useGameStore.persist.hasHydrated();
}

/**
 * Syncs store session counters, ad readiness, region policy, offline credit,
 * and durable outbox analytics upon entering active foreground.
 */
function resumeFromOffline(now: number) {
  const bridge = resolveV3StoreBridge();
  bridge.startNewSession?.();
  syncOfferAdReadiness();
  bridge.setRegionDecision?.(regionPolicy.getDecision());
  void regionPolicy.refresh();

  const beforeAnomalies = useGameStore.getState().clockAnomalyCount;
  onAppForeground(now);
  const afterState = useGameStore.getState();
  const newAnomalies = afterState.clockAnomalyCount - beforeAnomalies;

  void analytics.startSession().then(() => {
    if (newAnomalies > 0) {
      analytics.track('clock_anomaly', {
        source: 'foreground',
        count: afterState.clockAnomalyCount,
      });
    }
    void flushPendingAnalytics();
  });
}

function subscribeAppState(onStoreChange: () => void): () => void {
  const sub = AppState.addEventListener('change', () => onStoreChange());
  return () => sub.remove();
}

function getAppActiveSnapshot(): boolean {
  return AppState.currentState === 'active';
}

/** Ön plan (AppState === 'active') durumu; kök Avlu kapısı bunu kullanır. */
export function useAppActive(): boolean {
  return useSyncExternalStore(subscribeAppState, getAppActiveSnapshot, getAppActiveSnapshot);
}

export function useGameLifecycle(): { ready: boolean } {
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    getHydrationSnapshot,
    getHydrationSnapshot,
  );
  const loadError = useGameStore((s) => s.loadError);
  const ready = hydrated && loadError === null;

  // AppState tracking & foreground 100 ms game loop (re-synced once ready, so nothing is missed during load).
  useEffect(() => {
    if (!ready) return;

    let lastTick = 0;
    let timerId: ReturnType<typeof setInterval> | null = null;
    let lastKnownAnomalies = useGameStore.getState().clockAnomalyCount;

    const startLoop = () => {
      if (timerId !== null) return;
      lastTick = Date.now();
      timerId = setInterval(() => {
        const currentState = useGameStore.getState();
        if (currentState.loadError !== null) {
          stopLoop();
          return;
        }
        const now = Date.now();
        const dt = Math.min(MAX_DT_MS, Math.max(0, now - lastTick));
        lastTick = now;
        if (dt > 0) {
          currentState.tick(dt, now);
          const after = useGameStore.getState();
          if (after.clockAnomalyCount > lastKnownAnomalies) {
            lastKnownAnomalies = after.clockAnomalyCount;
            analytics.track('clock_anomaly', {
              source: 'tick',
              count: after.clockAnomalyCount,
            });
          }
          if (after.pendingAnalytics.length > 0) {
            void flushPendingAnalytics();
          }
        }
      }, TICK_MS);
    };

    const stopLoop = () => {
      if (timerId === null) return;
      clearInterval(timerId);
      timerId = null;
    };

    // If we become ready while not yet active (cold start into 'inactive' /
    // 'unknown'), the first transition to 'active' must still be processed once.
    let inBackground = AppState.currentState !== 'active';
    if (AppState.currentState === 'active') {
      resumeFromOffline(Date.now());
      startLoop();
    }

    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') {
        analytics.resumeActive('inactive');
        syncOfferAdReadiness();
        if (inBackground) {
          inBackground = false;
          resumeFromOffline(Date.now());
        } else {
          void regionPolicy.refresh();
        }
        startLoop();
      } else {
        stopLoop();
        analytics.pauseActive('inactive');
        if (next === 'inactive') {
          void onAppBackground(Date.now());
        } else if (next === 'background' && !inBackground) {
          inBackground = true;
          void onAppBackground(Date.now());
          void analytics.endSession();
        }
      }
    });

    return () => {
      stopLoop();
      sub.remove();
    };
  }, [ready]);

  return { ready };
}
