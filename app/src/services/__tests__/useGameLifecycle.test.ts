/**
 * Lifecycle & hydration regression suite for `src/hooks/useGameLifecycle.ts`.
 * Placed under `src/services/__tests__/` so the existing `jest.config.js`
 * `testMatch` runs it automatically without modifying config files.
 *
 * Uses a minimal real React 19 `react-reconciler` host loaded from the same
 * reset module registry as `useGameLifecycle`, so `useSyncExternalStore`,
 * `useEffect`, mount/re-render/unmount, and cleanup run with real React semantics.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
import type ReactType from 'react';

(globalThis as { __DEV__?: boolean }).__DEV__ = false;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const noop = () => {};

function createHostConfig(): Record<string, unknown> {
  return {
    supportsMutation: true,
    createInstance: noop,
    createTextInstance: noop,
    appendInitialChild: noop,
    appendChildToContainer: noop,
    removeChildFromContainer: noop,
    finalizeInitialChildren: () => false,
    prepareUpdate: () => null,
    shouldSetTextContent: () => false,
    getRootHostContext: () => ({}),
    getChildHostContext: () => ({}),
    getPublicInstance: (i: unknown) => i,
    prepareForCommit: () => null,
    resetAfterCommit: noop,
    clearContainer: noop,
    detachDeletedInstance: noop,
    resolveUpdatePriority: () => 16,
    getCurrentUpdatePriority: () => 16,
    setCurrentUpdatePriority: noop,
    maySuspendCommit: () => false,
    preloadInstance: () => true,
    startSuspendingCommit: noop,
    suspendInstance: noop,
    waitForCommitToBeReady: () => null,
    NotPendingTransition: null,
    resetFormInstance: noop,
    requestPostPaintCallback: noop,
    shouldAttemptEagerTransition: () => false,
    trackSchedulerEvent: noop,
    resolveEventType: () => null,
    resolveEventTimeStamp: () => -1.1,
  };
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

type AppStateStatus = 'active' | 'background' | 'inactive' | 'unknown' | 'extension';

interface LifecycleEnv {
  React: typeof ReactType;
  AsyncStorage: {
    getItem: jest.Mock;
    setItem: jest.Mock;
    clear: () => Promise<void>;
  };
  AppState: {
    currentState: AppStateStatus;
    addEventListener: jest.Mock;
  };
  store: typeof import('../../store/useGameStore');
  analytics: typeof import('../analytics').analytics;
  useGameLifecycle: typeof import('../../hooks/useGameLifecycle').useGameLifecycle;
  mountHook: <T>(useHook: () => T) => {
    current: () => T;
    rerender: () => void;
    unmount: () => void;
  };
  emitAppState: (next: AppStateStatus) => void;
  activeAppStateListeners: () => number;
  lifecycleListenerRegistrations: () => number;
  lifecycleListenerRemovals: () => number;
}

function setupLifecycleEnv(options?: {
  initialAppState?: AppStateStatus;
  failInitialRead?: boolean;
}): LifecycleEnv {
  jest.resetModules();

  const React = require('react') as typeof ReactType;
  const Reconciler = require('react-reconciler') as (
    hostConfig: Record<string, unknown>,
  ) => {
    createContainer: (...args: unknown[]) => unknown;
    updateContainer: (
      element: ReactType.ReactNode,
      container: unknown,
      parentComponent: null,
      callback: () => void,
    ) => void;
  };
  const reconciler = Reconciler(createHostConfig());

  const mountHook = <T,>(useHook: () => T) => {
    let latest!: T;
    function Harness({ tick: _tick }: { tick: number }) {
      latest = useHook();
      return null;
    }
    const container = reconciler.createContainer(
      {},
      0,
      null,
      false,
      null,
      '',
      console.error,
      null,
    );
    let renderSeq = 0;

    const render = () => {
      renderSeq += 1;
      React.act(() => {
        reconciler.updateContainer(
          React.createElement(Harness, { tick: renderSeq }),
          container,
          null,
          noop,
        );
      });
    };

    const unmount = () => {
      React.act(() => {
        reconciler.updateContainer(null, container, null, noop);
      });
    };

    render();
    return {
      current: () => latest,
      rerender: render,
      unmount,
    };
  };

  const rn = require('react-native') as {
    AppState: {
      currentState: AppStateStatus;
      addEventListener: jest.Mock;
    };
  };
  rn.AppState.currentState = options?.initialAppState ?? 'active';

  const listeners = new Set<(next: AppStateStatus) => void>();
  let registrations = 0;
  let removals = 0;

  rn.AppState.addEventListener.mockImplementation(
    (_type: string, cb: (next: AppStateStatus) => void) => {
      listeners.add(cb);
      registrations += 1;
      let removed = false;
      return {
        remove: jest.fn(() => {
          if (removed) return;
          removed = true;
          listeners.delete(cb);
          removals += 1;
        }),
      };
    },
  );

  const rawStorage = require('@react-native-async-storage/async-storage');
  const AsyncStorage = (rawStorage.default ?? rawStorage) as LifecycleEnv['AsyncStorage'];
  if (options?.failInitialRead) {
    AsyncStorage.getItem.mockRejectedValueOnce(new Error('boot read error'));
  }

  const store = require('../../store/useGameStore') as typeof import('../../store/useGameStore');
  const { analytics } = require('../analytics') as typeof import('../analytics');
  // Snapshot registrations from module-level listeners (e.g. mockAds) before lifecycle mounts.
  const { useGameLifecycle } = require('../../hooks/useGameLifecycle') as typeof import('../../hooks/useGameLifecycle');
  const baselineRegistrations = registrations;
  const baselineRemovals = removals;

  return {
    React,
    AsyncStorage,
    AppState: rn.AppState,
    store,
    analytics,
    useGameLifecycle,
    mountHook,
    emitAppState: (next: AppStateStatus) => {
      rn.AppState.currentState = next;
      for (const cb of Array.from(listeners)) cb(next);
    },
    activeAppStateListeners: () => listeners.size - baselineRegistrations,
    lifecycleListenerRegistrations: () => registrations - baselineRegistrations,
    lifecycleListenerRemovals: () => removals - baselineRemovals,
  };
}

describe('useGameLifecycle: hydration, subscription/timer deduplication, and 59s/60s background return', () => {
  const BASE_TIME = new Date(2026, 5, 1, 12, 0, 0).getTime();

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(BASE_TIME);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test('load error + failed retryLoad + recovery creates single AppState listener and single game loop timer, cleaned up on unmount', async () => {
    const env = setupLifecycleEnv({ failInitialRead: true });
    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = jest.spyOn(globalThis, 'clearInterval');
    const onFinishSpy = jest.spyOn(env.store.useGameStore.persist, 'onFinishHydration');

    await flushMicrotasks();
    expect(env.store.useGameStore.persist.hasHydrated()).toBe(false);
    expect(env.store.useGameStore.getState().loadError).toBe('boot read error');

    const hook = env.mountHook(env.useGameLifecycle);
    expect(hook.current()).toEqual({ ready: false });
    expect(onFinishSpy).toHaveBeenCalledTimes(1);
    expect(env.lifecycleListenerRegistrations()).toBe(0);
    expect(setIntervalSpy).not.toHaveBeenCalled();

    // Failed retryLoad: still unhydrated, no duplicate subscriptions or timers
    env.AsyncStorage.getItem.mockRejectedValueOnce(new Error('retry read error'));
    await env.React.act(async () => {
      await env.store.retryLoad();
    });
    expect(hook.current()).toEqual({ ready: false });
    expect(onFinishSpy).toHaveBeenCalledTimes(1);
    expect(env.lifecycleListenerRegistrations()).toBe(0);

    const tickSpy = jest.spyOn(env.store.useGameStore.getState(), 'tick');
    await jest.advanceTimersByTimeAsync(1_000);
    expect(tickSpy).not.toHaveBeenCalled();

    // Successful retryLoad -> ready becomes true, registers exactly 1 AppState listener & 1 game loop interval
    await env.React.act(async () => {
      await env.store.retryLoad();
      await flushMicrotasks();
    });
    expect(hook.current()).toEqual({ ready: true });
    expect(env.lifecycleListenerRegistrations()).toBe(1);
    expect(env.activeAppStateListeners()).toBe(1);

    const gameLoopIntervals = setIntervalSpy.mock.calls.filter(([, ms]) => ms === 100);
    expect(gameLoopIntervals).toHaveLength(1);

    // Re-rendering the host component must NOT add duplicate listeners or timers
    hook.rerender();
    hook.rerender();
    expect(onFinishSpy).toHaveBeenCalledTimes(1);
    expect(env.lifecycleListenerRegistrations()).toBe(1);
    expect(setIntervalSpy.mock.calls.filter(([, ms]) => ms === 100)).toHaveLength(1);

    // Unmount removes the AppState listener and clears the game loop interval
    const clearsBeforeUnmount = clearIntervalSpy.mock.calls.length;
    hook.unmount();
    expect(env.lifecycleListenerRemovals()).toBe(1);
    expect(env.activeAppStateListeners()).toBe(0);
    expect(clearIntervalSpy.mock.calls.length).toBeGreaterThan(clearsBeforeUnmount);

    // No further ticks run after unmount
    tickSpy.mockClear();
    await jest.advanceTimersByTimeAsync(500);
    expect(tickSpy).not.toHaveBeenCalled();
  });

  test('59s vs 60s background return, duplicate active events, and inactive blip keep single timer and single credit', async () => {
    const env = setupLifecycleEnv({ initialAppState: 'active' });
    await flushMicrotasks();
    await env.analytics.init();

    // Seed automated Simit manager so offline earnings are non-zero
    env.store.useGameStore.getState().resetGame(Date.now());
    env.store.useGameStore.getState().startService();
    env.store.useGameStore.setState(() => ({
      lastActiveAt: Date.now(),
      lastWallClockAt: Date.now(),
    }));
    await env.store.flushSave();

    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval');
    const hook = env.mountHook(env.useGameLifecycle);
    await flushMicrotasks();
    expect(hook.current()).toEqual({ ready: true });
    expect(setIntervalSpy.mock.calls.filter(([, ms]) => ms === 100)).toHaveLength(1);

    // 1. iOS inactive blip -> stops loop, does NOT split session or credit offline on return
    const sessionsBeforeBlip = (await env.analytics.getRetentionSummary()).totalSessions;
    env.React.act(() => {
      env.emitAppState('inactive');
    });
    const cashDuringInactive = env.store.useGameStore.getState().cash;
    jest.setSystemTime(Date.now() + 2_000);
    env.React.act(() => {
      env.emitAppState('active');
    });
    await flushMicrotasks();
    expect((await env.analytics.getRetentionSummary()).totalSessions).toBe(sessionsBeforeBlip);
    expect(env.store.useGameStore.getState().cash).toBe(cashDuringInactive);
    expect(env.store.useGameStore.getState().pendingOffline).toBeNull();

    // 2. Exact 59s background return -> silent credit once, no modal, 1 silent offline_claimed
    const cashBefore59 = env.store.useGameStore.getState().cash;
    env.React.act(() => {
      env.emitAppState('background');
    });
    await flushMicrotasks();
    jest.setSystemTime(Date.now() + 59_000);
    env.React.act(() => {
      env.emitAppState('active');
      // Duplicate OS 'active' event for the exact same return must be a no-op
      env.emitAppState('active');
    });
    await flushMicrotasks();

    const cashAfter59 = env.store.useGameStore.getState().cash;
    expect(cashAfter59).toBeGreaterThan(cashBefore59);
    expect(env.store.useGameStore.getState().pendingOffline).toBeNull();
    const silentEvents = (await env.analytics.getEvents()).filter(
      (e) => e.name === 'offline_claimed' && e.props?.silent === true,
    );
    expect(silentEvents).toHaveLength(0);

    // 3. Exact 60s background return -> opens pendingOffline modal, no silent cash credit
    const cashBefore60 = env.store.useGameStore.getState().cash;
    env.React.act(() => {
      env.emitAppState('background');
      // Duplicate 'background' event must not double-end session
      env.emitAppState('background');
    });
    await flushMicrotasks();
    jest.setSystemTime(Date.now() + 60_000);
    env.React.act(() => {
      env.emitAppState('active');
    });
    await flushMicrotasks();

    const pending = env.store.useGameStore.getState().pendingOffline;
    expect(pending).not.toBeNull();
    expect(pending!.creditedSec).toBe(60);
    expect(env.store.useGameStore.getState().cash).toBe(cashBefore60);
    const silentEventsAfter60 = (await env.analytics.getEvents()).filter(
      (e) => e.name === 'offline_claimed' && e.props?.silent === true,
    );
    expect(silentEventsAfter60).toHaveLength(0);

    // Still only 1 AppState listener registered across all transitions
    expect(env.lifecycleListenerRegistrations()).toBe(1);
    expect(env.activeAppStateListeners()).toBe(1);
    hook.unmount();
  });

  test('cold start into inactive defers resumeFromOffline and loop until first active transition', async () => {
    const env = setupLifecycleEnv({ initialAppState: 'inactive' });
    await flushMicrotasks();
    await env.analytics.init();

    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval');
    const hook = env.mountHook(env.useGameLifecycle);
    await flushMicrotasks();

    expect(hook.current()).toEqual({ ready: true });
    expect(setIntervalSpy.mock.calls.filter(([, ms]) => ms === 100)).toHaveLength(0);
    expect((await env.analytics.getRetentionSummary()).totalSessions).toBe(0);

    env.React.act(() => {
      env.emitAppState('active');
    });
    await flushMicrotasks();

    expect(setIntervalSpy.mock.calls.filter(([, ms]) => ms === 100)).toHaveLength(1);
    expect((await env.analytics.getRetentionSummary()).totalSessions).toBe(1);
    hook.unmount();
  });
});

describe('useAppActive (root foreground signal)', () => {
  it('is exported separately so useGameLifecycle keeps a single AppState listener', () => {
    const src = jest.requireActual('fs').readFileSync(
      require('path').join(process.cwd(), 'src/hooks/useGameLifecycle.ts'),
      'utf8',
    ) as string;
    expect(src).toMatch(/export function useAppActive\(\): boolean/);
    expect(src).toMatch(/export function useGameLifecycle\(\): \{ ready: boolean \}/);
  });
});
