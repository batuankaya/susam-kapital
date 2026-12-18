/**
 * Service-layer scenarios from tartisma/32_astra_M1_onay.md (P1-2).
 * Every test loads a fresh module graph (singletons start clean) and runs on
 * jest's modern fake timers (Date + performance.now are both faked).
 */
/* eslint-disable @typescript-eslint/no-require-imports */
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

type AsyncStorageMock = {
  getItem: jest.Mock;
  setItem: jest.Mock;
  multiSet: jest.Mock;
  getAllKeys: () => Promise<string[]>;
  multiGet: (keys: string[]) => Promise<[string, string | null][]>;
  clear: () => Promise<void>;
};

const ANALYTICS_KEYS = ['analytics.events.v2', 'analytics.meta.v2'];

function localTime(y: number, mo: number, d: number, h = 12, mi = 0, s = 0): Date {
  return new Date(y, mo - 1, d, h, mi, s);
}

/** Flush microtasks / zero-delay timers. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await jest.advanceTimersByTimeAsync(0);
}

function requireAsyncStorage(): AsyncStorageMock {
  const m = require('@react-native-async-storage/async-storage');
  return (m.default ?? m) as AsyncStorageMock;
}

function loadAnalytics() {
  jest.resetModules();
  const AsyncStorage = requireAsyncStorage();
  const { analytics } = require('../analytics') as typeof import('../analytics');
  return { AsyncStorage, analytics };
}

interface Env {
  AsyncStorage: AsyncStorageMock;
  analytics: typeof import('../analytics').analytics;
  flow: typeof import('../rewardFlow');
  store: typeof import('../../store/useGameStore');
  iapService: typeof import('../mockIAP').iapService;
  adService: typeof import('../mockAds').adService;
  failure: {
    store: boolean;
    analytics: boolean;
    analyticsFailNext: number;
    storeGate: Promise<void> | null;
  };
}

/** Fresh store + analytics + rewardFlow. Writes can be failed per key group. */
async function loadAll(): Promise<Env> {
  jest.resetModules();
  const AsyncStorage = requireAsyncStorage();
  const failure: Env['failure'] = {
    store: false,
    analytics: false,
    analyticsFailNext: 0,
    storeGate: null,
  };
  const realMultiSet = AsyncStorage.multiSet.getMockImplementation()!;
  // AsyncStorage.setItem delegates to multiSet in the official mock.
  AsyncStorage.multiSet.mockImplementation(async (pairs: [string, string][], cb?: unknown) => {
    const keys = pairs.map(([k]) => k);
    if (failure.storeGate && keys.includes(store.STORAGE_KEY)) {
      const gate = failure.storeGate;
      failure.storeGate = null;
      await gate; // hold this one store write until the test releases it
    }
    if (failure.store && keys.includes(store.STORAGE_KEY)) throw new Error('store write failed');
    if (keys.some((k) => ANALYTICS_KEYS.includes(k))) {
      if (failure.analyticsFailNext > 0) {
        failure.analyticsFailNext -= 1;
        throw new Error('analytics write failed once');
      }
      if (failure.analytics) throw new Error('analytics write failed');
    }
    return realMultiSet(pairs, cb);
  });
  const store = require('../../store/useGameStore') as typeof import('../../store/useGameStore');
  const { analytics } = require('../analytics') as typeof import('../analytics');
  const flow = require('../rewardFlow') as typeof import('../rewardFlow');
  const { iapService } = require('../mockIAP') as typeof import('../mockIAP');
  const { adService } = require('../mockAds') as typeof import('../mockAds');
  await store.retryLoad(); // finish hydration, unlock writes
  await analytics.init();
  store.useGameStore.getState().resetGame(Date.now());
  await store.flushSave();
  return { AsyncStorage, analytics, flow, store, iapService, adService, failure };
}

async function eventsNamed(analytics: Env['analytics'], name: string) {
  return (await analytics.getEvents()).filter((e) => e.name === name);
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(localTime(2026, 6, 1, 12));
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('analytics: retention', () => {
  test('1a. install day 0, active day 2 only -> d1Retained false', async () => {
    const { analytics } = loadAnalytics();
    await analytics.startSession();
    await analytics.endSession();
    jest.setSystemTime(localTime(2026, 6, 3, 12));
    await analytics.startSession();
    await analytics.endSession();
    const s = await analytics.getRetentionSummary();
    expect(s.activeDays).toEqual(['2026-06-01', '2026-06-03']);
    expect(s.d1Retained).toBe(false);
    expect(s.d7Retained).toBe(false);
  });

  test('1b. active on exactly day 7 -> d7Retained true', async () => {
    const { analytics } = loadAnalytics();
    await analytics.startSession();
    await analytics.endSession();
    jest.setSystemTime(localTime(2026, 6, 8, 12));
    await analytics.startSession();
    const s = await analytics.getRetentionSummary();
    expect(s.d7Retained).toBe(true);
    expect(s.d1Retained).toBe(false);
  });

  test('1c. active day 8 only -> d7Retained false', async () => {
    const { analytics } = loadAnalytics();
    await analytics.startSession();
    await analytics.endSession();
    jest.setSystemTime(localTime(2026, 6, 9, 12));
    await analytics.startSession();
    const s = await analytics.getRetentionSummary();
    expect(s.d7Retained).toBe(false);
  });
});

describe('analytics: local midnight', () => {
  test('2a. session spanning midnight credits both days and marks both active', async () => {
    jest.setSystemTime(localTime(2026, 6, 1, 23, 59, 50));
    const { analytics } = loadAnalytics();
    await analytics.startSession();
    await jest.advanceTimersByTimeAsync(20_000); // crosses 00:00; checkpoint at +15 s splits
    await analytics.endSession();
    const exp = JSON.parse(await analytics.exportJSON());
    const play = exp.daily.playSecByDay as Record<string, number>;
    expect(play['2026-06-01']).toBeGreaterThan(0);
    expect(play['2026-06-02']).toBeGreaterThan(0);
    expect(play['2026-06-01'] + play['2026-06-02']).toBeCloseTo(20, 0);
    expect(exp.daily.activeDays).toEqual(expect.arrayContaining(['2026-06-01', '2026-06-02']));
    expect((await analytics.getRetentionSummary()).d1Retained).toBe(true);
  });

  test('2b. paused across midnight: next day still active via positive seconds, paused minutes not counted', async () => {
    jest.setSystemTime(localTime(2026, 6, 1, 23, 58, 30));
    const { analytics } = loadAnalytics();
    await analytics.startSession();
    await jest.advanceTimersByTimeAsync(30_000); // 23:59:00
    analytics.pauseActive('debug');
    await jest.advanceTimersByTimeAsync(6 * 60_000); // -> 00:05 next day, paused
    analytics.resumeActive('debug');
    await jest.advanceTimersByTimeAsync(30_000); // 30 s of real play on day 1
    await analytics.endSession();
    const exp = JSON.parse(await analytics.exportJSON());
    const play = exp.daily.playSecByDay as Record<string, number>;
    expect(play['2026-06-01']).toBeCloseTo(30, 0);
    expect(play['2026-06-02']).toBeCloseTo(30, 0);
    expect(exp.summary.totalPlayTimeSec).toBe(60); // 6 paused minutes excluded
    expect(exp.daily.activeDays).toContain('2026-06-02');
    expect((await analytics.getRetentionSummary()).d1Retained).toBe(true);
  });
});

describe('analytics: storage resilience', () => {
  const storedMeta = {
    schema: 2,
    installId: 'install-keep-me',
    firstSeenAt: localTime(2026, 5, 20, 9).getTime(),
    firstSeenTzOffsetMin: 0,
    activeDays: ['2026-05-20'],
    sessions: 3,
  };

  test('3a. corrupt events blob with valid meta keeps install_id and firstSeenAt', async () => {
    const { AsyncStorage, analytics } = loadAnalytics();
    await AsyncStorage.clear();
    await AsyncStorage.setItem('analytics.meta.v2', JSON.stringify(storedMeta));
    await AsyncStorage.setItem('analytics.events.v2', '{not valid json');
    await analytics.init();
    expect(await analytics.getEvents()).toEqual([]);
    await analytics.startSession();
    const exp = JSON.parse(await analytics.exportJSON());
    expect(exp.install_id).toBe('install-keep-me');
    expect(exp.summary.firstSeenDate).toBe('2026-05-20');
    const persisted = JSON.parse((await AsyncStorage.getItem('analytics.meta.v2'))!);
    expect(persisted.installId).toBe('install-keep-me');
    expect(persisted.firstSeenAt).toBe(storedMeta.firstSeenAt);
  });

  test('3b. getItem rejecting once: no write, install_id not regenerated, later init() succeeds', async () => {
    const { AsyncStorage, analytics } = loadAnalytics();
    await AsyncStorage.clear();
    await AsyncStorage.setItem('analytics.meta.v2', JSON.stringify(storedMeta));
    AsyncStorage.multiSet.mockClear();
    AsyncStorage.setItem.mockClear();
    AsyncStorage.getItem.mockRejectedValueOnce(new Error('read failed'));

    await analytics.init(); // resolves without throwing, but not loaded
    await jest.advanceTimersByTimeAsync(10_000);
    expect(AsyncStorage.multiSet).not.toHaveBeenCalled();
    const raw = JSON.parse((await AsyncStorage.getItem('analytics.meta.v2'))!);
    expect(raw.installId).toBe('install-keep-me');

    await analytics.init(); // retry succeeds
    await settle();
    const exp = JSON.parse(await analytics.exportJSON());
    expect(exp.install_id).toBe('install-keep-me');
  });
});

describe('rewardFlow: purchases', () => {
  const PRODUCT = 'diamonds_small' as const;

  function deferredPurchase(env: Env, transactionId = 'tx_fixed_1') {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const spy = jest.spyOn(env.iapService, 'purchase').mockImplementation(async (productId) => {
      await gate;
      return { success: true, productId, transactionId };
    });
    return { spy, release };
  }

  test('4. double confirm: second concurrent buyProduct returns false, one grant, one purchase_completed', async () => {
    const env = await loadAll();
    const before = env.store.useGameStore.getState().diamonds;
    const { spy, release } = deferredPurchase(env);

    const first = env.flow.buyProduct(PRODUCT, 'test');
    const second = env.flow.buyProduct(PRODUCT, 'test');
    await expect(second).resolves.toBe(false);
    release();
    await settle();
    await expect(first).resolves.toBe(true);
    await settle();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(env.store.useGameStore.getState().diamonds).toBe(before + 80);
    expect(await eventsNamed(env.analytics, 'purchase_completed')).toHaveLength(1);
    expect(env.store.drainPendingAnalytics()).toHaveLength(0);
  });

  test('5. cancel: purchase_cancelled recorded, no grant, returns false', async () => {
    const env = await loadAll();
    const before = env.store.useGameStore.getState().diamonds;
    jest
      .spyOn(env.iapService, 'purchase')
      .mockResolvedValue({ success: false, cancelled: true, productId: PRODUCT });

    await expect(env.flow.buyProduct(PRODUCT, 'test')).resolves.toBe(false);
    await settle();

    expect(env.store.useGameStore.getState().diamonds).toBe(before);
    expect(await eventsNamed(env.analytics, 'purchase_cancelled')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'purchase_completed')).toHaveLength(0);
    expect(env.store.drainPendingAnalytics()).toHaveLength(0);
  });

  test('6. game save failure: false + no purchase_completed; after recovery exactly one, snake_case, queue acked', async () => {
    const env = await loadAll();
    jest.spyOn(env.iapService, 'purchase').mockResolvedValue({
      success: true,
      productId: PRODUCT,
      transactionId: 'tx_save_fail',
    });

    env.failure.store = true;
    await expect(env.flow.buyProduct(PRODUCT, 'test')).resolves.toBe(false);
    await settle();
    expect(await eventsNamed(env.analytics, 'purchase_completed')).toHaveLength(0);
    expect(env.store.drainPendingAnalytics()).toHaveLength(1); // kept for retry

    env.failure.store = false;
    expect((await env.store.flushSave()).ok).toBe(true);
    await env.flow.flushPendingAnalytics();
    await settle();

    const done = await eventsNamed(env.analytics, 'purchase_completed');
    expect(done).toHaveLength(1);
    expect(done[0].props).toMatchObject({
      product_id: PRODUCT,
      transaction_id: 'tx_save_fail',
      price_try: 29.99,
      is_mock: true,
    });
    expect(done[0].props).not.toHaveProperty('productId');
    expect(env.store.drainPendingAnalytics()).toEqual([]);
    expect(env.store.useGameStore.getState().diamonds).toBe(80);
  });

  test('7. analytics write failure: no ack; after recovery a second flush records it exactly once', async () => {
    const env = await loadAll();
    jest.spyOn(env.iapService, 'purchase').mockResolvedValue({
      success: true,
      productId: PRODUCT,
      transactionId: 'tx_analytics_fail',
    });

    env.failure.analytics = true;
    await expect(env.flow.buyProduct(PRODUCT, 'test')).resolves.toBe(true);
    await settle();
    expect(env.store.drainPendingAnalytics()).toHaveLength(1); // NOT acked

    env.failure.analytics = false;
    await env.flow.flushPendingAnalytics();
    await settle();
    await env.flow.flushPendingAnalytics(); // idempotent once acked
    await settle();

    expect(await eventsNamed(env.analytics, 'purchase_completed')).toHaveLength(1);
    expect(env.store.drainPendingAnalytics()).toEqual([]);
    // what actually reached disk
    const disk = JSON.parse((await env.AsyncStorage.getItem('analytics.events.v2'))!) as {
      name: string;
    }[];
    expect(disk.filter((e) => e.name === 'purchase_completed')).toHaveLength(1);
  });

  // Regression: a failed analytics write used to drop the events from memory while
  // meta.firstPurchase and countsByDay stayed set, so the retry lost 'first_purchase'
  // and double-counted purchase_completed. Failed writes now keep the events in memory.
  test('7b. after a failed analytics write, retry still yields first_purchase and correct daily counts', async () => {
    const env = await loadAll();
    jest.spyOn(env.iapService, 'purchase').mockResolvedValue({
      success: true,
      productId: PRODUCT,
      transactionId: 'tx_first',
    });
    env.failure.analytics = true;
    await env.flow.buyProduct(PRODUCT, 'test');
    await settle();
    env.failure.analytics = false;
    await env.flow.flushPendingAnalytics();
    await settle();

    expect(await eventsNamed(env.analytics, 'first_purchase')).toHaveLength(1);
    const exp = JSON.parse(await env.analytics.exportJSON());
    const counts = Object.values(exp.daily.countsByDay as Record<string, Record<string, number>>);
    const total = counts.reduce((n, c) => n + (c.purchase_completed ?? 0), 0);
    expect(total).toBe(1);
  });

  test('10. two concurrent flushPendingAnalytics, first analytics write rejects: one purchase_completed on disk, queue empty', async () => {
    const env = await loadAll();
    const g = await env.store.grantPurchaseDurable(PRODUCT, Date.now(), 'tx_concurrent');
    expect(g).toMatchObject({ granted: true, saved: true });
    expect(env.store.drainPendingAnalytics()).toHaveLength(1);

    env.failure.analyticsFailNext = 1;
    const a = env.flow.flushPendingAnalytics();
    const b = env.flow.flushPendingAnalytics();
    await Promise.all([a, b]);
    await settle();

    expect(await eventsNamed(env.analytics, 'purchase_completed')).toHaveLength(1);
    const disk = JSON.parse((await env.AsyncStorage.getItem('analytics.events.v2'))!) as {
      name: string;
    }[];
    expect(disk.filter((e) => e.name === 'purchase_completed')).toHaveLength(1);
    expect(env.store.drainPendingAnalytics()).toEqual([]);
  });

  test('11. game save rejecting: flushPendingAnalytics records nothing in analytics and keeps the queue', async () => {
    const env = await loadAll();
    env.failure.store = true;
    const g = await env.store.grantPurchaseDurable(PRODUCT, Date.now(), 'tx_nosave');
    expect(g).toMatchObject({ granted: true, saved: false });

    await env.flow.flushPendingAnalytics();
    await settle();
    expect(await eventsNamed(env.analytics, 'purchase_completed')).toHaveLength(0);
    expect(await eventsNamed(env.analytics, 'first_purchase')).toHaveLength(0);
    expect(env.store.drainPendingAnalytics()).toHaveLength(1);

    env.failure.store = false;
    await env.flow.flushPendingAnalytics();
    await settle();
    expect(await eventsNamed(env.analytics, 'purchase_completed')).toHaveLength(1);
    expect(env.store.drainPendingAnalytics()).toEqual([]);
  });

  test('12. grant B queued while A\'s save is in flight and B\'s write fails: only A transferred; after recovery + restart each exactly once', async () => {
    const env = await loadAll();
    let release!: () => void;
    env.failure.storeGate = new Promise<void>((r) => (release = r));
    // A: grant starts a store write that is held by the gate
    expect(
      env.store.useGameStore.getState().grantPurchase(PRODUCT, Date.now(), 'tx_A'),
    ).toMatchObject({ granted: true });
    const transfer = env.flow.flushPendingAnalytics(); // snapshot = [A], awaits the held save
    await settle();
    // B lands in the queue while A's save is pending; B's write will fail
    env.failure.store = true;
    expect(
      env.store.useGameStore.getState().grantPurchase(PRODUCT, Date.now() + 1, 'tx_B'),
    ).toMatchObject({ granted: true });
    release();
    await transfer;
    await settle();

    const completed = await eventsNamed(env.analytics, 'purchase_completed');
    // B must never be reported before its write is durable. A's flushSave is a
    // single drain that also tries B's pending write, fails, and so reports
    // not-ok: the transfer is conservatively skipped (A is not lost, it stays queued).
    expect(completed.map((e) => e.props?.transaction_id)).not.toContain('tx_B');
    expect(completed.length).toBeLessThanOrEqual(1);
    const queued = env.store.drainPendingAnalytics().map((e) => e.id);
    expect(queued).toContain('ev_purchase_tx_B');

    // recovery
    env.failure.store = false;
    expect((await env.store.flushSave()).ok).toBe(true);
    await env.flow.flushPendingAnalytics();
    await settle();
    await env.flow.flushPendingAnalytics();
    await settle();

    // restart: fresh modules over the same AsyncStorage contents
    const AsyncStorage = env.AsyncStorage;
    const entries = (await AsyncStorage.multiGet(await AsyncStorage.getAllKeys())).filter(
      (e): e is [string, string] => e[1] !== null,
    );
    jest.resetModules();
    const fresh = requireAsyncStorage();
    await fresh.clear();
    await fresh.multiSet(entries);
    const store2 = require('../../store/useGameStore') as typeof import('../../store/useGameStore');
    const { analytics: analytics2 } = require('../analytics') as typeof import('../analytics');
    const flow2 = require('../rewardFlow') as typeof import('../rewardFlow');
    await store2.retryLoad();
    await analytics2.init();
    await flow2.flushPendingAnalytics();
    await settle();

    const disk = JSON.parse((await fresh.getItem('analytics.events.v2'))!) as {
      name: string;
      props: Record<string, unknown>;
    }[];
    const ids = disk
      .filter((e) => e.name === 'purchase_completed')
      .map((e) => e.props.transaction_id)
      .sort();
    expect(ids).toEqual(['tx_A', 'tx_B']);
    expect(store2.drainPendingAnalytics()).toEqual([]);
    expect(store2.useGameStore.getState().diamonds).toBe(160);
  });
});

describe('mockAds: backgrounding', () => {
  function setup() {
    jest.resetModules();
    const { AppState } = require('react-native') as {
      AppState: { addEventListener: jest.Mock; currentState: string };
    };
    const { adService } = require('../mockAds') as typeof import('../mockAds');
    const listener = AppState.addEventListener.mock.calls[0][1] as (s: string) => void;
    let current: import('../mockAds').ActiveAd | null = null;
    adService.subscribe((ad) => (current = ad));
    return { adService, listener, ad: () => current! };
  }

  test('8a. 1 visible second (10 s in background) with userWantsReward -> too_early', async () => {
    const { adService, listener, ad } = setup();
    const p = adService.showRewarded('income_boost_x2' as never);
    const id = ad().id;
    await jest.advanceTimersByTimeAsync(1_000);
    listener('background');
    await jest.advanceTimersByTimeAsync(10_000);
    listener('active');
    adService.finish(id, true);
    await expect(p).resolves.toMatchObject({ rewarded: false, cancelledReason: 'too_early' });
  });

  test('8b. >= 3 visible seconds (excluding background) -> rewarded', async () => {
    const { adService, listener, ad } = setup();
    const p = adService.showRewarded('income_boost_x2' as never);
    const id = ad().id;
    await jest.advanceTimersByTimeAsync(1_000);
    listener('background');
    await jest.advanceTimersByTimeAsync(10_000);
    listener('active');
    await jest.advanceTimersByTimeAsync(2_000);
    adService.finish(id, true);
    await expect(p).resolves.toMatchObject({ rewarded: true, adId: id });
  });

  test('8c. closed early without wanting reward -> closed_early', async () => {
    const { adService, ad } = setup();
    const p = adService.showRewarded('income_boost_x2' as never);
    const id = ad().id;
    await jest.advanceTimersByTimeAsync(5_000);
    adService.finish(id, false);
    await expect(p).resolves.toMatchObject({ rewarded: false, cancelledReason: 'closed_early' });
  });
});

describe('rewardFlow: offline double', () => {
  async function withPendingClaim() {
    const env = await loadAll();
    env.store.useGameStore.setState({
      removeAds: true, // ad bypass: adService rewards immediately
      pendingOffline: {
        claimId: 'A',
        elapsedSec: 3_600,
        creditedSec: 3_600,
        capSec: 7_200,
        wasCapped: false,
        baseEarned: 100,
        adBonusCash: 100,
        calculatedAt: Date.now(),
        adDoubledAvailable: true,
      },
    });
    return env;
  }

  test('9a. stale claimId -> claim_changed, cash unchanged, pending claim kept', async () => {
    const env = await withPendingClaim();
    const cash = env.store.useGameStore.getState().cash;
    const r = await env.flow.watchAdForOfflineDouble('test', 'A-stale-different-id');
    expect(r).toMatchObject({ granted: false, reason: 'claim_changed' });
    const s = env.store.useGameStore.getState();
    expect(s.cash).toBe(cash);
    expect(s.pendingOffline?.claimId).toBe('A');
    expect(s.claimedOfflineIds).not.toContain('A');
  });

  test('9b. matching claimId pays base + bonus exactly once', async () => {
    const env = await withPendingClaim();
    const cash = env.store.useGameStore.getState().cash;
    const r = await env.flow.watchAdForOfflineDouble('test', 'A');
    expect(r).toMatchObject({ granted: true, cashAwarded: 200 });
    expect(env.store.useGameStore.getState().cash).toBe(cash + 200);
    const again = await env.flow.watchAdForOfflineDouble('test', 'A');
    expect(again?.granted).toBe(false);
    expect(env.store.useGameStore.getState().cash).toBe(cash + 200);
  });
});

describe('rewardFlow: durable offline claim', () => {
  async function loadClaim() {
    const env = await loadAll();
    env.store.useGameStore.setState(() => ({
      totalPlayTimeSec: 600,
      pendingOffline: {
        claimId: 'claim_d',
        elapsedSec: 3_600,
        creditedSec: 3_600,
        capSec: 7_200,
        wasCapped: false,
        baseEarned: 150,
        adBonusCash: 150,
        calculatedAt: Date.now(),
        adDoubledAvailable: true,
      },
    }));
    return env;
  }

  test('normal claim: one net change, one engine event, success only after the write', async () => {
    const env = await loadClaim();
    const cash = env.store.useGameStore.getState().cash;
    const [a, b] = await Promise.all([
      env.flow.claimOfflineDurable(false, 'claim_d'),
      env.flow.claimOfflineDurable(false, 'claim_d'),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(env.store.useGameStore.getState().cash).toBe(cash + 150);
    await settle();
    expect(await eventsNamed(env.analytics, 'offline_claimed')).toHaveLength(1);
  });

  test('failed write: not success, same id reconciles once without paying again', async () => {
    const env = await loadClaim();
    const cash = env.store.useGameStore.getState().cash;
    env.failure.store = true;
    const first = await env.flow.claimOfflineDurable(false, 'claim_d');
    expect(first.ok).toBe(false);
    expect(env.flow.hasUnsettledOfflineClaim('claim_d')).toBe(true);
    expect(await eventsNamed(env.analytics, 'offline_claimed')).toHaveLength(0);
    env.failure.store = false;
    const retry = await env.flow.claimOfflineDurable(false, 'claim_d');
    expect(retry).toMatchObject({ ok: true, awardedCash: 150 });
    expect(env.store.useGameStore.getState().cash).toBe(cash + 150);
    expect(env.flow.hasUnsettledOfflineClaim('claim_d')).toBe(false);
    await expect(env.flow.claimOfflineDurable(false, 'claim_d')).resolves.toMatchObject({ ok: false });
    expect(env.store.useGameStore.getState().cash).toBe(cash + 150);
    expect(await eventsNamed(env.analytics, 'offline_claimed')).toHaveLength(1);
  });

  test('doubled ad claim with failed write: no success, no second ad, one payout after reconcile', async () => {
    const env = await loadClaim();
    const cash = env.store.useGameStore.getState().cash;
    let current: import('../mockAds').ActiveAd | null = null;
    const unsub = env.adService.subscribe((ad) => {
      current = ad;
    });
    const p = env.flow.watchAdForOfflineDoubleDetailed('offline_modal', 'claim_d');
    const id = (current as unknown as import('../mockAds').ActiveAd).id;
    await jest.advanceTimersByTimeAsync(3_100);
    env.failure.store = true;
    env.adService.finish(id, true);
    const res = await p;
    expect(res).toMatchObject({ status: 'failed', granted: false, reason: 'save_failed' });
    expect(env.flow.hasUnsettledOfflineClaim('claim_d')).toBe(true);
    env.failure.store = false;
    const showSpy = jest.spyOn(env.adService, 'showRewarded');
    const done = await env.flow.reconcileOfflineClaim('claim_d');
    expect(done).toMatchObject({ ok: true, awardedCash: 300 });
    expect(showSpy).not.toHaveBeenCalled();
    expect(env.store.useGameStore.getState().cash).toBe(cash + 300);
    await settle();
    expect(await eventsNamed(env.analytics, 'offline_claimed')).toHaveLength(1);
    unsub();
  });
});

describe('rewardFlow: detailed ad outcome contract & regression', () => {
  async function loadWithManager() {
    const env = await loadAll();
    env.store.useGameStore.getState().startService();
    env.store.useGameStore.setState(() => ({
      totalPlayTimeSec: 600, // past the first-60s ad silence window
      pendingOffline: {
        claimId: 'claim_1',
        elapsedSec: 3_600,
        creditedSec: 3_600,
        capSec: 7_200,
        wasCapped: false,
        baseEarned: 150,
        adBonusCash: 150,
        calculatedAt: Date.now(),
        adDoubledAvailable: true,
      },
    }));
    return env;
  }

  function trackActiveAd(env: Env) {
    let current: import('../mockAds').ActiveAd | null = null;
    const unsub = env.adService.subscribe((ad) => {
      current = ad;
    });
    return {
      ad: () => current,
      unsub,
    };
  }

  test('13a. user cancel (closed_early & too_early) returns status=cancelled, preserves pendingOffline base reward', async () => {
    const env = await loadWithManager();
    const { ad, unsub } = trackActiveAd(env);
    const cashBefore = env.store.useGameStore.getState().cash;

    // 1. closed_early
    const p1 = env.flow.watchAdForOfflineDoubleDetailed('offline_modal', 'claim_1');
    const id1 = ad()!.id;
    await jest.advanceTimersByTimeAsync(1_000);
    env.adService.finish(id1, false);
    const res1 = await p1;

    expect(res1).toEqual({
      status: 'cancelled',
      granted: false,
      adId: id1,
      bypassedByRemoveAds: false,
      canRetry: true,
      reason: 'closed_early',
      reward: null,
    });
    expect(env.store.useGameStore.getState().cash).toBe(cashBefore);
    expect(env.store.useGameStore.getState().pendingOffline?.claimId).toBe('claim_1');
    expect(env.store.useGameStore.getState().pendingOffline?.baseEarned).toBe(150);

    // 2. too_early (user tries to claim before 3 visible seconds)
    const p2 = env.flow.watchAdForOfflineDoubleDetailed('offline_modal', 'claim_1');
    const id2 = ad()!.id;
    expect(id2).not.toBe(id1);
    await jest.advanceTimersByTimeAsync(1_000);
    env.adService.finish(id2, true);
    const res2 = await p2;

    expect(res2).toEqual({
      status: 'cancelled',
      granted: false,
      adId: id2,
      bypassedByRemoveAds: false,
      canRetry: true,
      reason: 'too_early',
      reward: null,
    });
    expect(env.store.useGameStore.getState().cash).toBe(cashBefore);
    expect(env.store.useGameStore.getState().pendingOffline?.claimId).toBe('claim_1');

    // Analytics: 2 accepted, 2 cancelled (outcome=cancelled), 0 completed, 0 reward_granted
    expect(await eventsNamed(env.analytics, 'ad_offer_accepted')).toHaveLength(2);
    const cancelled = await eventsNamed(env.analytics, 'ad_cancelled');
    expect(cancelled).toHaveLength(2);
    expect(cancelled[0].props).toMatchObject({ reason: 'closed_early', outcome: 'cancelled' });
    expect(cancelled[1].props).toMatchObject({ reason: 'too_early', outcome: 'cancelled' });
    expect(await eventsNamed(env.analytics, 'ad_completed')).toHaveLength(0);
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(0);

    // Base reward remains intact and claimable once
    const basePaid = env.store.useGameStore.getState().applyOffline(false, 'claim_1');
    expect(basePaid).toBe(150);
    expect(env.store.useGameStore.getState().cash).toBe(cashBefore + 150);
    expect(env.store.useGameStore.getState().pendingOffline).toBeNull();
    unsub();
  });

  test('13b. ad unavailable then retry creates a genuinely new request and grants reward once', async () => {
    const env = await loadWithManager();
    const { ad, unsub } = trackActiveAd(env);
    const showSpy = jest.spyOn(env.adService, 'showRewarded');
    const cashBefore = env.store.useGameStore.getState().cash;

    // First attempt: provider reports unavailable (no_fill)
    const first = env.flow.watchAdForOfflineDoubleDetailed('offline_modal', 'claim_1');
    const id1 = ad()!.id;
    env.adService.fail(id1, 'unavailable', 'no_fill');
    const r1 = await first;

    expect(r1).toEqual({
      status: 'unavailable',
      granted: false,
      adId: id1,
      bypassedByRemoveAds: false,
      canRetry: true,
      reason: 'no_fill',
      reward: null,
    });
    expect(env.store.useGameStore.getState().cash).toBe(cashBefore);
    expect(env.store.useGameStore.getState().pendingOffline?.claimId).toBe('claim_1');

    // Retry creates a brand-new ad request with a distinct adId
    const retry = env.flow.watchAdForOfflineDoubleDetailed('offline_modal', 'claim_1');
    const id2 = ad()!.id;
    expect(id2).not.toBe(id1);
    await jest.advanceTimersByTimeAsync(3_100);
    env.adService.finish(id2, true);
    const r2 = await retry;

    expect(r2).toMatchObject({
      status: 'granted',
      granted: true,
      adId: id2,
      bypassedByRemoveAds: false,
      canRetry: false,
      reason: null,
      reward: { granted: true, cashAwarded: 300 },
    });
    expect(showSpy).toHaveBeenCalledTimes(2);
    expect(env.store.useGameStore.getState().cash).toBe(cashBefore + 300);
    expect(env.store.useGameStore.getState().pendingOffline).toBeNull();
    expect(await eventsNamed(env.analytics, 'ad_offer_accepted')).toHaveLength(2);
    expect(await eventsNamed(env.analytics, 'ad_cancelled')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'ad_completed')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(1);
    unsub();
  });

  test('13h. offline_x2 ad finishing after the claim was already settled never pays a stale reward', async () => {
    const env = await loadWithManager();
    const { ad, unsub } = trackActiveAd(env);

    const offlinePromise = env.flow.watchAdForOfflineDoubleDetailed('offline_modal', 'claim_1');
    const offlineAdId = ad()!.id;

    // Claim is settled (1x) elsewhere while the ad is still in flight.
    env.store.useGameStore.setState({ pendingOffline: null });
    const cashAfterSettle = env.store.useGameStore.getState().cash;

    await jest.advanceTimersByTimeAsync(3_100);
    env.adService.finish(offlineAdId, true);
    const offlineRes = await offlinePromise;
    expect(offlineRes).toMatchObject({
      status: 'failed',
      granted: false,
      canRetry: false,
      reason: 'no_pending_offline',
      reward: { granted: false, reason: 'no_pending_offline' },
    });
    expect(env.store.useGameStore.getState().cash).toBe(cashAfterSettle);

    // Pending IAP analytics outbox flushes cleanly exactly once.
    env.failure.analytics = true;
    const g = await env.store.grantPurchaseDurable('diamonds_small', Date.now(), 'tx_outbox');
    expect(g).toMatchObject({ granted: true, saved: true });
    expect(env.store.drainPendingAnalytics()).toHaveLength(1);

    env.failure.analytics = false;
    await env.flow.flushPendingAnalytics();
    await settle();
    expect(await eventsNamed(env.analytics, 'purchase_completed')).toHaveLength(1);
    expect(env.store.drainPendingAnalytics()).toEqual([]);
    unsub();
  });
});

// ---------------------------------------------------------------------------
// 95 #1/#4/#8: the only ad path for ×2 and visitor cash is a real visitor offer.
// begin -> verified ad result -> claim | cancel, for BOTH reward kinds.
// ---------------------------------------------------------------------------
type OfferKind = 'cash' | 'income_boost_x2' | 'legacy_cash';

describe('rewardFlow: legacy HUD path is rejected (95 #1)', () => {
  test('14a. watchAdForReward* refuse income_boost_x2 / offer_man / customer_rush without an ad or an event', async () => {
    const env = await loadAll();
    env.store.useGameStore.setState({ totalPlayTimeSec: 600 });
    const showSpy = jest.spyOn(env.adService, 'showRewarded');
    const boostBefore = env.store.useGameStore.getState().adBoostEndsAt;
    const cashBefore = env.store.useGameStore.getState().cash;

    for (const kind of ['income_boost_x2', 'offer_man', 'customer_rush'] as const) {
      await expect(env.flow.watchAdForRewardDetailed(kind, 'header')).resolves.toEqual({
        status: 'failed',
        granted: false,
        adId: null,
        bypassedByRemoveAds: false,
        canRetry: false,
        reason: 'offer_flow_required',
        reward: null,
      });
      await expect(env.flow.watchAdForReward(kind, 'header')).resolves.toBeNull();
    }
    expect(showSpy).not.toHaveBeenCalled();
    expect(env.adService.hasActiveAd()).toBe(false);
    expect(env.flow.isAdInFlight()).toBe(false);
    expect(env.store.useGameStore.getState().adBoostEndsAt).toBe(boostBefore);
    expect(env.store.useGameStore.getState().cash).toBe(cashBefore);
    expect(await eventsNamed(env.analytics, 'ad_offer_accepted')).toHaveLength(0);
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(0);
  });

  test('14b. store.adReward without a started visitor never pays ×2 or cash', async () => {
    const env = await loadAll();
    env.store.useGameStore.setState({ totalPlayTimeSec: 600 });
    const s = () => env.store.useGameStore.getState();
    const boostBefore = s().adBoostEndsAt;
    const cashBefore = s().cash;
    for (const kind of ['income_boost_x2', 'offer_man', 'customer_rush'] as const) {
      expect(s().adReward(kind, Date.now())).toMatchObject({ granted: false });
    }
    expect(s().adBoostEndsAt).toBe(boostBefore);
    expect(s().cash).toBe(cashBefore);
  });
});

describe.each<OfferKind>(['cash', 'income_boost_x2', 'legacy_cash'])('visitor offer flow (%s)', (kind) => {
  const isBoost = kind === 'income_boost_x2';
  const CASH = 500;

  async function load() {
    const env = await loadAll();
    const st = env.store.useGameStore;
    st.getState().startService();
    st.setState({ totalPlayTimeSec: 600 });
    return env;
  }

  /** Seeds one visitor in the real store (as the engine would spawn it). */
  function seed(env: Env, opts: { id?: string; ageSec?: number } = {}) {
    const st = env.store.useGameStore;
    const svc = st.getState().service;
    const offerId = opts.id ?? 'offer_t1';
    const spawnedAtSec = svc.activeTimeSec - (opts.ageSec ?? 5);
    st.setState({
      service: {
        ...svc,
        activeOffer: {
          offerId,
          ...(kind === 'legacy_cash' ? {} : { rewardKind: isBoost ? 'income_boost_x2' : 'cash' }),
          ...(isBoost ? { boostSec: 600 } : {}),
          rewardCash: isBoost ? 0 : CASH,
          spawnedAtSec,
          expiresAtSec: spawnedAtSec + 25,
          watching: false,
        },
      },
    });
    st.getState().setOfferAdReady(true);
    return offerId;
  }

  function track(env: Env) {
    let current: import('../mockAds').ActiveAd | null = null;
    const seen: (import('../mockAds').ActiveAd | null)[] = [];
    const unsub = env.adService.subscribe((ad) => {
      current = ad;
      seen.push(ad);
    });
    seen.length = 0;
    return { ad: () => current, seen, unsub };
  }

  const state = (env: Env) => env.store.useGameStore.getState();
  const offerOf = (env: Env) => state(env).service.activeOffer;
  const expectUnlocked = (env: Env) => {
    expect(env.adService.hasActiveAd()).toBe(false);
    expect(env.flow.isAdInFlight()).toBe(false);
    expect(env.flow.hasActiveBlockingFlow()).toBe(false);
  };

  /** What a single successful claim must have paid. */
  function expectPaidOnce(env: Env, before: { cash: number; boostEndsAt: number }) {
    if (isBoost) {
      expect(state(env).cash).toBe(before.cash);
      expect(state(env).adBoostEndsAt).toBeGreaterThan(before.boostEndsAt);
    } else {
      expect(state(env).cash).toBe(before.cash + CASH);
      expect(state(env).adBoostEndsAt).toBe(before.boostEndsAt);
    }
  }

  const snapshot = (env: Env) => ({ cash: state(env).cash, boostEndsAt: state(env).adBoostEndsAt });

  test('begin -> verified ad -> claim pays once, one event, durable, locks released', async () => {
    const env = await load();
    const { ad, seen, unsub } = track(env);
    const offerId = seed(env);
    const before = snapshot(env);

    const p = env.flow.watchAdForOfferManDetailed(offerId);
    expect(offerOf(env)?.watching).toBe(true);
    const active = ad()!;
    // The overlay is told the real reward (cash amount or "10 dk ×2 gelir"), never the old +2 saat text.
    expect(active.rewardLabel).toBe(isBoost ? '10 dk ×2 gelir' : '+₺500');
    await jest.advanceTimersByTimeAsync(3_100);
    env.adService.finish(active.id, true);
    const res = await p;

    expect(res).toMatchObject({ status: 'granted', granted: true, offerId, adId: active.id, canRetry: false });
    if (isBoost) {
      expect(res.reward).toMatchObject({ ok: true, addedBoostSec: 600 });
      expect(res.reward?.cashAwarded ?? 0).toBe(0);
    } else {
      expect(res.reward).toMatchObject({ ok: true, cashAwarded: CASH });
    }
    expectPaidOnce(env, before);
    expect(offerOf(env)).toBeNull();
    expect(state(env).service.offerPacing.claimedOfferIds).toContain(offerId);
    expect(seen.filter(Boolean).length).toBeGreaterThan(0);
    expect(seen[seen.length - 1]).toBeNull();
    expectUnlocked(env);

    await env.flow.flushPendingAnalytics();
    expect(await eventsNamed(env.analytics, 'offer_man_accepted')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'offer_man_claimed')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'ad_completed')).toHaveLength(1);
    const granted = await eventsNamed(env.analytics, 'reward_granted');
    expect(granted).toHaveLength(1);
    expect(granted[0].props).toMatchObject({ placement: 'offer_man', offer_id: offerId, granted: true });
    expect(granted[0].props?.added_boost_sec ?? null).toBe(isBoost ? 600 : null);

    // The same id can never pay again (repeat / old callback), and nothing else is shown.
    const again = await env.flow.watchAdForOfferManDetailed(offerId);
    expect(again).toMatchObject({ status: 'failed', granted: false });
    expectPaidOnce(env, before);
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(1);
    unsub();
  });

  test('early close and too-early reward pay nothing, release watching, visitor stays tappable', async () => {
    const env = await load();
    const { ad, unsub } = track(env);
    const offerId = seed(env);
    const before = snapshot(env);

    const p1 = env.flow.watchAdForOfferManDetailed(offerId);
    const id1 = ad()!.id;
    await jest.advanceTimersByTimeAsync(1_000);
    env.adService.finish(id1, false);
    await expect(p1).resolves.toMatchObject({
      status: 'cancelled',
      granted: false,
      canRetry: true,
      reason: 'closed_early',
      reward: null,
    });
    expect(offerOf(env)).toMatchObject({ offerId, watching: false });
    expectUnlocked(env);

    const p2 = env.flow.watchAdForOfferManDetailed(offerId);
    const id2 = ad()!.id;
    expect(id2).not.toBe(id1);
    await jest.advanceTimersByTimeAsync(1_000);
    env.adService.finish(id2, true); // wants the reward but < 3 visible seconds
    await expect(p2).resolves.toMatchObject({ status: 'cancelled', reason: 'too_early' });
    expect(offerOf(env)).toMatchObject({ offerId, watching: false });
    expect(snapshot(env)).toEqual(before);
    expectUnlocked(env);

    // Real retry still pays exactly once.
    const p3 = env.flow.watchAdForOfferManDetailed(offerId);
    await jest.advanceTimersByTimeAsync(3_100);
    env.adService.finish(ad()!.id, true);
    await expect(p3).resolves.toMatchObject({ status: 'granted' });
    expectPaidOnce(env, before);
    await env.flow.flushPendingAnalytics();
    expect(await eventsNamed(env.analytics, 'offer_man_accepted')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'offer_man_claimed')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'ad_cancelled')).toHaveLength(2);
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(1);
    unsub();
  });

  test('provider error, ambiguous result and no fill: failed/unavailable, nothing paid, retry works', async () => {
    const env = await load();
    const { ad, unsub } = track(env);
    const offerId = seed(env);
    const before = snapshot(env);

    const showSpy = jest
      .spyOn(env.adService, 'showRewarded')
      .mockRejectedValueOnce(new Error('sdk_network_error'))
      .mockResolvedValueOnce({ rewarded: false });
    await expect(env.flow.watchAdForOfferManDetailed(offerId)).resolves.toMatchObject({
      status: 'failed',
      reason: 'sdk_network_error',
      canRetry: true,
      reward: null,
    });
    expect(offerOf(env)?.watching).toBe(false);
    await expect(env.flow.watchAdForOfferManDetailed(offerId)).resolves.toMatchObject({
      status: 'failed',
      reason: 'unknown',
      canRetry: true,
    });
    expect(offerOf(env)?.watching).toBe(false);
    showSpy.mockRestore();

    // Provider says no fill on a stale "ready": unavailable, retryable, visitor stays tappable.
    jest
      .spyOn(env.adService, 'showRewarded')
      .mockResolvedValueOnce({ rewarded: false, outcome: 'unavailable', cancelledReason: 'no_fill' });
    await expect(env.flow.watchAdForOfferManDetailed(offerId)).resolves.toMatchObject({
      status: 'unavailable',
      granted: false,
      canRetry: true,
      reason: 'no_fill',
    });
    expect(offerOf(env)).toMatchObject({ offerId, watching: false });

    // No inventory at all: the engine refuses the start (hazır reklam yok), no overlay.
    env.adService.setAvailable(false);
    await expect(env.flow.watchAdForOfferManDetailed(offerId)).resolves.toMatchObject({
      status: 'unavailable',
      granted: false,
      canRetry: true,
      reason: 'ad_not_ready',
    });
    expect(env.adService.hasActiveAd()).toBe(false);
    expect(offerOf(env)).toMatchObject({ offerId, watching: false });
    expect(snapshot(env)).toEqual(before);
    expectUnlocked(env);

    env.adService.setAvailable(true);
    const p = env.flow.watchAdForOfferManDetailed(offerId);
    await jest.advanceTimersByTimeAsync(3_100);
    env.adService.finish(ad()!.id, true);
    await expect(p).resolves.toMatchObject({ status: 'granted' });
    expectPaidOnce(env, before);
    unsub();
  });

  test('remove_ads bypass: no overlay, one reward, rapid double press returns busy', async () => {
    const env = await load();
    const { seen, unsub } = track(env);
    env.store.useGameStore.setState({ removeAds: true });
    const offerId = seed(env);
    const before = snapshot(env);
    const showSpy = jest.spyOn(env.adService, 'showRewarded');

    const first = env.flow.watchAdForOfferManDetailed(offerId);
    const second = env.flow.watchAdForOfferManDetailed(offerId);
    const [r1, r2] = await Promise.all([first, second]);

    expect(r1).toMatchObject({ status: 'granted', bypassedByRemoveAds: true });
    expect(r2).toMatchObject({ status: 'busy', granted: false, canRetry: false, reason: 'busy' });
    expect(showSpy).toHaveBeenCalledTimes(1);
    expect(seen.every((a) => a === null)).toBe(true);
    expectPaidOnce(env, before);
    await env.flow.flushPendingAnalytics();
    expect(await eventsNamed(env.analytics, 'offer_man_accepted')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(1);
    expectUnlocked(env);
    unsub();
  });

  test('rapid double press with an ad: second call is busy, one ad, one reward; double finish settles once', async () => {
    const env = await load();
    const { ad, unsub } = track(env);
    const offerId = seed(env);
    const before = snapshot(env);
    const showSpy = jest.spyOn(env.adService, 'showRewarded');

    const first = env.flow.watchAdForOfferManDetailed(offerId);
    const second = env.flow.watchAdForOfferManDetailed(offerId);
    await expect(second).resolves.toMatchObject({ status: 'busy', granted: false, reason: 'busy' });
    // A concurrent offline-double ad is also refused while the visitor ad is in flight.
    await expect(env.flow.watchAdForOfflineDoubleDetailed('t', 'x')).resolves.toMatchObject({ status: 'busy' });
    expect(showSpy).toHaveBeenCalledTimes(1);
    expect(await env.adService.showRewarded('offer_man')).toMatchObject({ outcome: 'busy' });

    const id = ad()!.id;
    await jest.advanceTimersByTimeAsync(3_100);
    env.adService.finish(id, true);
    env.adService.finish(id, true);
    await expect(first).resolves.toMatchObject({ status: 'granted' });
    expectPaidOnce(env, before);
    await env.flow.flushPendingAnalytics();
    expect(await eventsNamed(env.analytics, 'ad_offer_accepted')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'offer_man_accepted')).toHaveLength(1);
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(1);
    unsub();
  });

  test('stale callback of an earlier ad cannot settle or pay the next one', async () => {
    const env = await load();
    const { ad, unsub } = track(env);
    const offerId = seed(env);
    const before = snapshot(env);

    const p1 = env.flow.watchAdForOfferManDetailed(offerId);
    const id1 = ad()!.id;
    env.adService.finish(id1, false);
    await p1;

    const p2 = env.flow.watchAdForOfferManDetailed(offerId);
    const id2 = ad()!.id;
    expect(id2).not.toBe(id1);
    await jest.advanceTimersByTimeAsync(3_100);
    env.adService.finish(id1, true); // old callback: ignored
    expect(ad()?.id).toBe(id2);
    expect(snapshot(env)).toEqual(before);
    env.adService.finish(id2, true);
    await expect(p2).resolves.toMatchObject({ status: 'granted', adId: id2 });
    expectPaidOnce(env, before);
    unsub();
  });

  test('visit expiring while the ad plays still completes (watching), but not once cancelled', async () => {
    const env = await load();
    const { ad, unsub } = track(env);
    const offerId = seed(env, { ageSec: 20 });
    const before = snapshot(env);

    const p = env.flow.watchAdForOfferManDetailed(offerId);
    const id = ad()!.id;
    // 10 active seconds pass while watching: past expiresAtSec.
    const svc = state(env).service;
    env.store.useGameStore.setState({ service: { ...svc, activeTimeSec: svc.activeTimeSec + 10 } });
    await jest.advanceTimersByTimeAsync(3_100);
    env.adService.finish(id, true);
    await expect(p).resolves.toMatchObject({ status: 'granted' });
    expectPaidOnce(env, before);

    // A second visitor that expires during a CANCELLED ad is simply gone (no pay, no stuck lock).
    const afterFirst = snapshot(env);
    if (isBoost) env.store.useGameStore.setState({ adBoostEndsAt: 0 }); // first support ended
    const id3 = seed(env, { id: 'offer_t2', ageSec: 20 });
    const p3 = env.flow.watchAdForOfferManDetailed(id3);
    const svc2 = state(env).service;
    env.store.useGameStore.setState({ service: { ...svc2, activeTimeSec: svc2.activeTimeSec + 10 } });
    env.adService.finish(ad()!.id, false);
    await expect(p3).resolves.toMatchObject({ status: 'cancelled' });
    expect(offerOf(env)).toBeNull();
    expect(state(env).cash).toBe(afterFirst.cash);
    expect(state(env).adBoostEndsAt).toBe(isBoost ? 0 : afterFirst.boostEndsAt);
    expectUnlocked(env);
    unsub();
  });

  test('app backgrounded during the ad: background seconds do not count as watched', async () => {
    const env = await load();
    const { ad, unsub } = track(env);
    const offerId = seed(env);
    const before = snapshot(env);
    const rn = require('react-native') as { AppState: { addEventListener: jest.Mock } };
    const emit = (next: string) => {
      for (const [type, cb] of rn.AppState.addEventListener.mock.calls) {
        if (type === 'change') (cb as (s: string) => void)(next);
      }
    };

    const p = env.flow.watchAdForOfferManDetailed(offerId);
    const id = ad()!.id;
    await jest.advanceTimersByTimeAsync(1_000);
    emit('background');
    await jest.advanceTimersByTimeAsync(20_000);
    emit('active');
    env.adService.finish(id, true);
    await expect(p).resolves.toMatchObject({ status: 'cancelled', reason: 'too_early' });
    expect(snapshot(env)).toEqual(before);
    expect(offerOf(env)).toMatchObject({ offerId, watching: false });
    expectUnlocked(env);
    unsub();
  });

  test('save failure after claim: not reported as success, never paid twice, lock released', async () => {
    const env = await load();
    const { ad, unsub } = track(env);
    const offerId = seed(env);
    const before = snapshot(env);

    const p = env.flow.watchAdForOfferManDetailed(offerId);
    const id = ad()!.id;
    await jest.advanceTimersByTimeAsync(3_100);
    env.failure.store = true;
    env.adService.finish(id, true);
    const res = await p;
    expect(res).toMatchObject({ status: 'save_failed', granted: false, offerId });
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(0);
    expectUnlocked(env);

    // Mutation happened once in the store; recovery + the same id never pays again.
    expectPaidOnce(env, before);
    env.failure.store = false;
    // Same id after recovery: only the write is reconciled, no new ad, no second payout, one event.
    expect(env.flow.hasUnsettledOfferReward(offerId)).toBe(true);
    const showSpy = jest.spyOn(env.adService, 'showRewarded');
    const again = await env.flow.watchAdForOfferManDetailed(offerId);
    expect(again).toMatchObject({ granted: true, status: 'granted', offerId });
    expect(showSpy).not.toHaveBeenCalled();
    expectPaidOnce(env, before);
    expect(env.flow.hasUnsettledOfferReward(offerId)).toBe(false);
    const repeat = await env.flow.reconcileOfferReward(offerId);
    expect(repeat).toMatchObject({ granted: false, reason: 'nothing_to_reconcile' });
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(1);
    unsub();
  });

  test('refused starts show no ad: leaving window, no visitor, ad not ready', async () => {
    const env = await load();
    const { seen, unsub } = track(env);
    const showSpy = jest.spyOn(env.adService, 'showRewarded');
    const before = snapshot(env);

    // No visitor.
    await expect(env.flow.watchAdForOfferManDetailed('offer_none')).resolves.toMatchObject({
      status: 'failed',
      reason: 'no_active_offer',
    });

    // Leaving: only the first 23 s of the 25 s visit may start an ad.
    const leaving = seed(env, { ageSec: 23.5 });
    await expect(env.flow.watchAdForOfferManDetailed(leaving)).resolves.toMatchObject({
      status: 'failed',
      reason: 'offer_leaving',
      canRetry: false,
    });
    expect(offerOf(env)?.watching).toBe(false);

    // Last tappable moment (22.9 s) still starts.
    const last = seed(env, { id: 'offer_t3', ageSec: 22.9 });
    const pLast = env.flow.watchAdForOfferManDetailed(last);
    expect(env.adService.hasActiveAd()).toBe(true);
    env.adService.finish(seen.filter(Boolean).slice(-1)[0]!.id, false);
    await pLast;
    expect(showSpy).toHaveBeenCalledTimes(1);

    // Ad inventory not ready (and no removeAds right): the engine refuses the start.
    const fresh = seed(env, { id: 'offer_t4' });
    env.store.useGameStore.setState({ offerAdReady: false });
    env.adService.setAvailable(false);
    const notReady = await env.flow.watchAdForOfferManDetailed(fresh);
    expect(notReady.granted).toBe(false);
    expect(showSpy).toHaveBeenCalledTimes(1);
    expect(snapshot(env)).toEqual(before);
    expectUnlocked(env);
    unsub();
  });

  test('"Geç" dismisses without ad or pay; claim after dismiss is refused', async () => {
    const env = await load();
    const offerId = seed(env);
    const before = snapshot(env);
    expect(env.flow.dismissOfferMan(offerId)).toMatchObject({ ok: true });
    expect(offerOf(env)).toBeNull();
    await expect(env.flow.watchAdForOfferManDetailed(offerId)).resolves.toMatchObject({ granted: false });
    expect(snapshot(env)).toEqual(before);
    expect(await eventsNamed(env.analytics, 'reward_granted')).toHaveLength(0);
  });

  test('remove_ads purchase bypasses the overlay for the visitor and the offline bonus', async () => {
    const env = await load();
    env.store.useGameStore.setState({
      pendingOffline: {
        claimId: 'claim_1',
        elapsedSec: 3_600,
        creditedSec: 3_600,
        capSec: 7_200,
        wasCapped: false,
        baseEarned: 150,
        adBonusCash: 150,
        calculatedAt: Date.now(),
        adDoubledAvailable: true,
      },
    });
    const { seen, unsub } = track(env);
    jest.spyOn(env.iapService, 'purchase').mockResolvedValueOnce({
      success: true,
      productId: 'remove_ads',
      transactionId: 'tx_remove_ads_1',
    });
    await expect(env.flow.buyProduct('remove_ads', 'shop')).resolves.toBe(true);
    const offerId = seed(env);
    const before = snapshot(env);

    const rOffer = await env.flow.watchAdForOfferManDetailed(offerId);
    const rOffline = await env.flow.watchAdForOfflineDoubleDetailed('offline_modal', 'claim_1');
    expect(rOffer).toMatchObject({ status: 'granted', bypassedByRemoveAds: true });
    expect(rOffline).toMatchObject({ status: 'granted', bypassedByRemoveAds: true });
    expect(seen.every((a) => a === null)).toBe(true);
    // offline bonus (150 base + 150 bonus) plus the visitor's own reward, each exactly once
    expect(state(env).cash).toBe(before.cash + 300 + (isBoost ? 0 : CASH));
    if (isBoost) expect(state(env).adBoostEndsAt).toBeGreaterThan(before.boostEndsAt);
    unsub();
  });
});

describe('visitor ×2 specifics', () => {
  async function load() {
    const env = await loadAll();
    env.store.useGameStore.getState().startService();
    env.store.useGameStore.setState({ totalPlayTimeSec: 600 });
    return env;
  }

  function seedBoost(env: Env, id = 'offer_b1') {
    const st = env.store.useGameStore;
    const svc = st.getState().service;
    st.setState({
      service: {
        ...svc,
        activeOffer: {
          offerId: id,
          rewardKind: 'income_boost_x2',
          boostSec: 600,
          rewardCash: 0,
          spawnedAtSec: svc.activeTimeSec - 3,
          expiresAtSec: svc.activeTimeSec + 22,
          watching: false,
        },
      },
    });
    st.getState().setOfferAdReady(true);
    return id;
  }

  test('15a. ×2 with zero cash is valid: wall-clock 600 s, no cash, no stacking with an active boost', async () => {
    const env = await load();
    env.store.useGameStore.setState({ removeAds: true });
    const offerId = seedBoost(env);
    const cash = env.store.useGameStore.getState().cash;
    const t0 = Date.now();

    const res = await env.flow.watchAdForOfferManDetailed(offerId);
    expect(res).toMatchObject({ status: 'granted', reward: { ok: true, addedBoostSec: 600 } });
    const ends = env.store.useGameStore.getState().adBoostEndsAt;
    expect(ends).toBeGreaterThanOrEqual(t0 + 600_000);
    expect(ends).toBeLessThanOrEqual(Date.now() + 600_000);
    expect(env.store.useGameStore.getState().cash).toBe(cash);
  });

  test('15b. boost already active at claim: refused, released, no change; the visitor can be dismissed', async () => {
    const env = await load();
    env.store.useGameStore.setState({ removeAds: true });
    const offerId = seedBoost(env);
    const cash = env.store.useGameStore.getState().cash;
    const active = Date.now() + 300_000;
    env.store.useGameStore.setState({ adBoostEndsAt: active });

    const res = await env.flow.watchAdForOfferManDetailed(offerId);
    expect(res).toMatchObject({ granted: false, status: 'failed' });
    expect(['boost_active']).toContain(res.reason);
    expect(env.store.useGameStore.getState().adBoostEndsAt).toBe(active);
    expect(env.store.useGameStore.getState().cash).toBe(cash);
    expect(env.store.useGameStore.getState().service.activeOffer?.watching).toBe(false);
    expect(env.flow.hasActiveBlockingFlow()).toBe(false);
    expect(env.flow.dismissOfferMan(offerId)).toMatchObject({ ok: true });
  });

  test('15c. offer reward texts: ×2 minutes, cash amount, legacy offer is cash', () => {
    jest.resetModules();
    const flow = require('../rewardFlow') as typeof import('../rewardFlow');
    expect(flow.describeOfferReward({ rewardKind: 'income_boost_x2', rewardCash: 0, boostSec: 600 })).toBe('10 dk ×2 gelir');
    expect(flow.describeOfferReward({ rewardKind: 'income_boost_x2', rewardCash: 0 })).toBe('10 dk ×2 gelir');
    expect(flow.describeOfferReward({ rewardKind: 'cash', rewardCash: 500 })).toBe('+₺500');
    expect(flow.describeOfferReward({ rewardCash: 500 })).toBe('+₺500');
    expect(flow.isBoostOffer({ rewardCash: 500 })).toBe(false);
    expect(flow.isBoostOffer({ rewardKind: 'income_boost_x2', rewardCash: 0 })).toBe(true);
  });
});

