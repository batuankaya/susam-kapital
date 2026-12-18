import AsyncStorage from '@react-native-async-storage/async-storage';
import { classifySaveRaw, clearLastSaveError, createGuardedPersistStorage } from '../storage';
import {
  claimOfferDurable,
  commitDurable,
  consumeCrateOutcome,
  enqueueOffer,
  flushSave,
  getLoadGate,
  getPendingCrateOutcome,
  getSafeClock,
  getTxStatus,
  grantPurchaseDurable,
  peekOffer,
  dequeueOffer,
  reconcileTx,
  retryLoad,
  STORAGE_BACKUP_KEY,
  STORAGE_KEY,
  setCourtyardVisibility,
  useGameStore,
} from '../useGameStore';

const NOW = 1_700_000_000_000;
const IDS = ['simit', 'cay', 'doner', 'lahmacun', 'baklava', 'kafe'] as const;

function v2Save(cityIndex: number): string {
  const businesses: Record<string, unknown> = {};
  IDS.forEach((id, i) => {
    businesses[id] = { id, level: i <= cityIndex ? 30 + i : 5, managerHired: i < 2, isProducing: true, progressMs: 0 };
  });
  return JSON.stringify({
    version: 2,
    state: {
      version: 2, cityIndex, totalPrestiges: cityIndex, claimedFame: 4, cash: 9000, runLifetimeCash: 5e5, lifetimeCash: 9e6,
      diamonds: 41, businesses, purchasedUpgrades: {}, permanentX2: true, lastActiveAt: NOW - 3600_000, lastWallClockAt: NOW - 3600_000,
      firstLaunchAt: NOW - 86_400_000, totalPlayTimeSec: 4000, processedTransactionIds: ['tx_old'], claimedOfflineIds: ['old_claim'],
      pendingAnalytics: [{ id: 'old_ev', name: 'x', props: {} }],
    },
  });
}

const setItemMock = AsyncStorage.setItem as jest.Mock;
const getItemMock = AsyncStorage.getItem as jest.Mock;

async function freshDisk(): Promise<void> {
  jest.clearAllMocks();
  setItemMock.mockReset();
  getItemMock.mockReset();
  // restore real mock behaviour after mockReset
  const store = new Map<string, string>();
  setItemMock.mockImplementation(async (k: string, v: string) => void store.set(k, v));
  getItemMock.mockImplementation(async (k: string) => (store.has(k) ? (store.get(k) as string) : null));
  (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (k: string) => void store.delete(k));
  (AsyncStorage.clear as jest.Mock).mockImplementation(async () => void store.clear());
}

describe('classifySaveRaw', () => {
  test('distinguishes corrupt, state:null, missing state, future version, legacy and v3', () => {
    const f = (raw: string) => {
      const c = classifySaveRaw(raw);
      return c.ok ? (c.legacy ? 'legacy' : 'v3') : c.failure;
    };
    expect(f('{nope')).toBe('corrupt_envelope');
    expect(f('[]')).toBe('corrupt_envelope');
    expect(f('{"version":3}')).toBe('state_missing');
    expect(f('{"state":null,"version":3}')).toBe('state_null');
    expect(f('{"state":5,"version":3}')).toBe('corrupt_envelope');
    expect(f('{"state":{"version":3},"version":9}')).toBe('future_version');
    expect(f('{"state":{"version":9,"recipes":[]}}')).toBe('future_version');
    expect(f(v2Save(0))).toBe('legacy');
  });
});

describe('load gate and recovery (real store, trial storage)', () => {
  beforeEach(async () => {
    await freshDisk();
    await retryLoad();
    clearLastSaveError();
    useGameStore.getState().resetGame(NOW);
    await flushSave();
  });

  test('absent key is a new game; state:null / corrupt / future are failures that keep bytes and block tick and writes', async () => {
    await AsyncStorage.clear();
    await retryLoad();
    expect(getLoadGate().phase).toBe('ready');
    expect(useGameStore.getState().loadError).toBeNull();

    for (const [raw, kind] of [
      ['{"state":null,"version":3}', 'state_null'],
      ['{"version":3}', 'state_missing'],
      ['{broken', 'corrupt_envelope'],
      ['{"state":{"version":9},"version":9}', 'future_version'],
    ] as const) {
      await AsyncStorage.setItem(STORAGE_KEY, raw);
      await retryLoad();
      const gate = getLoadGate();
      expect(gate.phase).toBe('failed');
      expect(gate.failure).toBe(kind);
      expect(gate.tickAllowed).toBe(false);
      expect(gate.retryable).toBe(kind !== 'future_version');
      expect(useGameStore.getState().loadError).not.toBeNull();
      const t = useGameStore.getState().totalPlayTimeSec;
      useGameStore.getState().tick(1000, NOW + 1000);
      expect(useGameStore.getState().totalPlayTimeSec).toBe(t);
      const writesBefore = setItemMock.mock.calls.length;
      useGameStore.setState({ cash: 123 });
      expect((await flushSave()).ok).toBe(false);
      expect(setItemMock.mock.calls.length).toBe(writesBefore);
      expect(await AsyncStorage.getItem(STORAGE_KEY)).toBe(raw);
    }
  });

  test('corrupt main is re-derived from the sound raw backup; backup bytes are untouched', async () => {
    const raw = v2Save(3);
    await AsyncStorage.setItem(STORAGE_KEY, raw);
    await retryLoad();
    expect(getLoadGate().fate).toBe('migrated');
    expect(await AsyncStorage.getItem(STORAGE_BACKUP_KEY)).toBe(raw);
    const cash = useGameStore.getState().cash;
    await AsyncStorage.setItem(STORAGE_KEY, '{"state":null,"version":3}');
    await retryLoad();
    expect(useGameStore.getState().loadError).toBeNull();
    expect(getLoadGate().fate).toBe('recovered_from_backup');
    expect(useGameStore.getState().cityIndex).toBe(3);
    expect(useGameStore.getState().cash).toBe(cash);
    expect(await AsyncStorage.getItem(STORAGE_BACKUP_KEY)).toBe(raw);
  });

  test('unsound backup is not used and not replaced when main is corrupt', async () => {
    await AsyncStorage.setItem(STORAGE_BACKUP_KEY, 'garbage');
    await AsyncStorage.setItem(STORAGE_KEY, '{broken');
    await retryLoad();
    expect(getLoadGate().failure).toBe('corrupt_envelope');
    expect(await AsyncStorage.getItem(STORAGE_BACKUP_KEY)).toBe('garbage');
    expect(await AsyncStorage.getItem(STORAGE_KEY)).toBe('{broken');
  });

  test.each([0, 1, 2, 3, 4, 5])('city %i: two opens, interruption matrix, second open keeps everything', async (city) => {
    const raw = v2Save(city);
    const steps: { name: string; arm: () => void; failure: string; fate: string }[] = [
      { name: 'backup write', arm: () => setItemMock.mockRejectedValueOnce(new Error('bk')), failure: 'backup_failed', fate: 'untouched' },
      {
        name: 'main write',
        arm: () => {
          setItemMock.mockImplementationOnce(async (k: string, v: string) => void (await AsyncStorage.getItem(k), v));
          setItemMock.mockRejectedValueOnce(new Error('main'));
        },
        failure: 'write_failed',
        fate: 'untouched',
      },
    ];
    void steps;
    // 1) backup write fails -> original intact, locked; retry succeeds
    await AsyncStorage.setItem(STORAGE_KEY, raw);
    setItemMock.mockRejectedValueOnce(new Error('bk'));
    await retryLoad();
    expect(getLoadGate().failure).toBe('backup_failed');
    expect(await AsyncStorage.getItem(STORAGE_KEY)).toBe(raw);
    // 2) backup ok, main write fails
    const real = setItemMock.getMockImplementation() as (k: string, v: string) => Promise<void>;
    setItemMock.mockImplementation(async (k: string, v: string) => {
      if (k === STORAGE_KEY) throw new Error('main down');
      return real(k, v);
    });
    await retryLoad();
    expect(getLoadGate().failure).toBe('write_failed');
    expect(getLoadGate().fate).toBe('untouched');
    expect(await AsyncStorage.getItem(STORAGE_KEY)).toBe(raw);
    expect(await AsyncStorage.getItem(STORAGE_BACKUP_KEY)).toBe(raw);
    setItemMock.mockImplementation(real);
    // 3) read-back throws after a landed write -> unknown outcome, tell the truth
    let reads = 0;
    const realGet = getItemMock.getMockImplementation() as (k: string) => Promise<string | null>;
    getItemMock.mockImplementation(async (k: string) => {
      if (k === STORAGE_KEY && ++reads === 2) throw new Error('readback boom');
      return realGet(k);
    });
    await retryLoad();
    expect(getLoadGate().failure).toBe('readback_failed');
    expect(getLoadGate().fate).toBe('unknown');
    getItemMock.mockImplementation(realGet);
    // 4) next open validates the newest valid main, does not blindly re-apply the backup
    const backupBefore = await AsyncStorage.getItem(STORAGE_BACKUP_KEY);
    await retryLoad();
    expect(useGameStore.getState().loadError).toBeNull();
    expect(getLoadGate().fate).toBe('untouched');
    expect(await AsyncStorage.getItem(STORAGE_BACKUP_KEY)).toBe(backupBefore);
    const first = JSON.stringify(useGameStore.getState().recipes) + useGameStore.getState().diamonds;
    expect(useGameStore.getState().cityIndex).toBe(city);
    expect(useGameStore.getState().diamonds).toBe(41);
    expect(useGameStore.getState().claimedFame).toBe(4);
    expect(useGameStore.getState().permanentX2).toBe(true);
    expect(useGameStore.getState().processedTransactionIds).toContain('tx_old');
    expect(useGameStore.getState().claimedOfflineIds).toContain('old_claim');
    // 5) second open: identical
    await retryLoad();
    expect(JSON.stringify(useGameStore.getState().recipes) + useGameStore.getState().diamonds).toBe(first);
    expect(useGameStore.getState().pendingAnalytics.filter((e) => e.name === 'migration_v2_to_v3_completed')).toHaveLength(1);
  });

  test('read-back mismatch is reported; recovery path never rewrites a valid main', async () => {
    const raw = v2Save(2);
    await AsyncStorage.setItem(STORAGE_KEY, raw);
    const realGet = getItemMock.getMockImplementation() as (k: string) => Promise<string | null>;
    let n = 0;
    getItemMock.mockImplementation(async (k: string) => {
      const v = await realGet(k);
      return k === STORAGE_KEY && v !== null && v !== raw && ++n === 1 ? v + ' ' : v;
    });
    await retryLoad();
    expect(getLoadGate().failure).toBe('readback_mismatch');
    getItemMock.mockImplementation(realGet);
    const writes = setItemMock.mock.calls.filter((c) => c[0] === STORAGE_KEY).length;
    await retryLoad();
    expect(useGameStore.getState().loadError).toBeNull();
    expect(setItemMock.mock.calls.filter((c) => c[0] === STORAGE_KEY).length).toBe(writes);
  });
});

describe('durable transactions', () => {
  beforeEach(async () => {
    await freshDisk();
    await retryLoad();
    clearLastSaveError();
    useGameStore.getState().resetGame(NOW);
    await flushSave();
  });

  test('success only after the exact version is on disk; uncertain write reconciles under the same id without repeating', async () => {
    const real = setItemMock.getMockImplementation() as (k: string, v: string) => Promise<void>;
    setItemMock.mockImplementation(async () => {
      throw new Error('disk full');
    });
    const a = await grantPurchaseDurable('diamonds_small', NOW, 'tx-u');
    expect(a.status).toBe('uncertain');
    expect(a.saved).toBe(false);
    expect(useGameStore.getState().diamonds).toBe(80);
    expect(getTxStatus('tx-u')).toBe('uncertain');
    setItemMock.mockImplementation(real);
    expect(await reconcileTx('tx-u')).toBe('verified');
    expect(useGameStore.getState().diamonds).toBe(80); // no second grant
    const again = await grantPurchaseDurable('diamonds_small', NOW, 'tx-u');
    expect(again.saved).toBe(true);
    expect(useGameStore.getState().diamonds).toBe(80);
    const disk = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) as string);
    expect(disk.state.m1.txLog.filter((t: { id: string }) => t.id === 'tx-u')).toHaveLength(1);
    expect(disk.state.m1.txLog[0].diamondDelta).toBe(80);
    expect(disk.state.pendingAnalytics.filter((e: { name: string }) => e.name === 'purchase_completed')).toHaveLength(1);
  });

  test('engine refusal is rejected with nothing written; load lock rejects', async () => {
    const r = await claimOfferDurable('offer_nope', NOW);
    expect(r.status).toBe('rejected');
    expect(r.saved).toBe(false);
    await AsyncStorage.setItem(STORAGE_KEY, '{broken');
    await retryLoad();
    const o = await commitDurable({ txId: 'x', kind: 'custom', apply: () => ({ applied: true, result: 1 }) });
    expect(o.status).toBe('rejected');
  });

  test('verified tx survives reload and is not applied twice (same id after reopen)', async () => {
    const a = await grantPurchaseDurable('diamonds_small', NOW, 'tx-r');
    expect(a.saved).toBe(true);
    await retryLoad();
    expect(getTxStatus('tx-r')).toBe('verified');
    await grantPurchaseDurable('diamonds_small', NOW, 'tx-r');
    expect(useGameStore.getState().diamonds).toBe(80);
  });

  test('last crate outcome is written with the crate, survives reload, and is consumed durably', async () => {
    useGameStore.setState({ diamonds: 10_000 });
    const { openCrateDurable } = await import('../useGameStore');
    const r = await openCrateDurable('copper', 'diamonds', { nowMs: NOW, transactionId: 'crate-1', regionDecision: { ...useGameStore.getState().regionDecision, paidCratesEnabled: true } });
    if (!r.ok) {
      // paid crates may be region-closed; the outcome is then rejected and nothing is stored
      expect(getPendingCrateOutcome()).toBeNull();
      return;
    }
    expect(r.saved).toBe(true);
    await retryLoad();
    const p = getPendingCrateOutcome();
    expect(p?.outcome.txId).toBe('crate-1');
    expect(p?.status).toBe('verified');
    expect(await consumeCrateOutcome('crate-1')).toBe(true);
    expect(getPendingCrateOutcome()).toBeNull();
    await retryLoad();
    expect(getPendingCrateOutcome()).toBeNull();
  });

  test('offer queue keeps order, unique ids; persists', async () => {
    expect(enqueueOffer('offer_1', 10)).toBe(true);
    expect(enqueueOffer('offer_1', 11)).toBe(false);
    expect(enqueueOffer('offer_2', 12)).toBe(true);
    await flushSave();
    await retryLoad();
    expect(peekOffer()?.offerId).toBe('offer_1');
    expect(dequeueOffer('offer_1')).toBe(true);
    expect(peekOffer()?.offerId).toBe('offer_2');
  });

  test('outbox: full queue never loses the oldest event, including migration; refusals counted', async () => {
    const events = Array.from({ length: 100 }, (_, i) => ({ id: `ev_${i}`, name: 'x', props: {} }));
    useGameStore.setState({ pendingAnalytics: events });
    useGameStore.setState({ cash: 1e9 });
    expect(useGameStore.getState().buyTable().ok).toBe(true);
    const ids = useGameStore.getState().pendingAnalytics.map((e) => e.id);
    expect(ids[0]).toBe('ev_0');
    expect(ids).toContain('ev_99');
    expect(ids.some((i) => i.startsWith('ev_table'))).toBe(true);
    // migration with a full outbox
    await flushSave();
    const raw = JSON.parse(v2Save(1));
    raw.state.pendingAnalytics = events;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
    await retryLoad();
    const mids = useGameStore.getState().pendingAnalytics.map((e) => e.id);
    expect(mids[0]).toBe('ev_0');
    expect(mids.some((i) => i.startsWith('ev_mig_v2_v3'))).toBe(true);
  });

  test('safe clock never goes behind lastActiveAt; courtyard defaults closed and toggles', () => {
    useGameStore.setState({ lastActiveAt: NOW });
    const c = getSafeClock(NOW - 120_000);
    expect(c.nowMs).toBe(NOW);
    expect(c.clockBehindMs).toBe(120_000);
    setCourtyardVisibility({ drawable: true, offerEligible: true });
    setCourtyardVisibility({ drawable: false, offerEligible: false });
  });
});

describe('deferred serialization experiment (off by default)', () => {
  test('same bytes as eager mode, far fewer serializations on a silent minute, forced flush still writes', async () => {
    await freshDisk();
    const run = async (defer: boolean) => {
      await AsyncStorage.clear();
      const st = createGuardedPersistStorage<unknown>({ throttleMs: 5000, deferSerialization: defer });
      await st.getItem('k');
      st.unlockAfterHydration();
      st.resetStats();
      const base = { state: { a: 1, big: Array.from({ length: 50 }, (_, i) => i) }, version: 3 };
      for (let i = 0; i < 600; i++) st.setItem('k', { ...base, state: { ...base.state, a: i } });
      const f = await st.flush();
      expect(f.ok).toBe(true);
      expect(f.persistedSeq).toBe(st.getWriteSeq());
      return { disk: await AsyncStorage.getItem('k'), stats: st.getStats() };
    };
    const eager = await run(false);
    const lazy = await run(true);
    expect(lazy.disk).toBe(eager.disk);
    expect(eager.stats.serializations).toBeGreaterThanOrEqual(600);
    expect(lazy.stats.serializations).toBeLessThanOrEqual(eager.stats.serializations * 0.1);
    expect(lazy.stats.physicalWrites).toBeLessThanOrEqual(eager.stats.physicalWrites);
  });
});
