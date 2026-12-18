/**
 * v3 integration scenarios (Neon-4 / Sonnet-4): region flag, crate flow,
 * save coordinator. Runs against a mocked store module so it does not depend
 * on Neon-1's in-flight store; the mock mirrors the API.md v3 surface.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const storeMock = {
  flushSave: jest.fn(),
  getLastSaveError: jest.fn(),
  state: {
    pendingOffline: null as unknown,
    pendingAnalytics: [] as unknown[],
    setRegionDecision: jest.fn(),
  },
  openCrate: jest.fn(),
};

jest.mock('../../store/useGameStore', () => ({
  STORAGE_KEY: 'sokak-lezzetleri-save-v1',
  GAME_STATE_VERSION: 3,
  flushSave: (...a: unknown[]) => storeMock.flushSave(...a),
  getLastSaveError: () => storeMock.getLastSaveError(),
  reconcileTx: async () => {
    const f = await storeMock.flushSave();
    return f.ok ? 'verified' : 'uncertain';
  },
  // Mirrors the M1 v4 wrapper: store action + confirmed write -> verified | uncertain.
  openCrateDurable: async (
    crateType: unknown,
    payment: unknown,
    options?: { transactionId?: string },
  ) => {
    const res = storeMock.openCrate(crateType, payment, options);
    if (!res.ok) return { ...res, saved: false, txId: options?.transactionId, status: 'rejected', error: res.reason ?? null };
    const f = await storeMock.flushSave();
    return {
      ...res,
      saved: f.ok,
      txId: options?.transactionId,
      status: f.ok ? 'verified' : 'uncertain',
      error: f.ok ? null : (f.error ?? 'save_failed'),
    };
  },
  useGameStore: {
    getState: () => ({ ...storeMock.state, openCrate: storeMock.openCrate }),
  },
}));

const NOW = 1_800_000_000_000;

function load() {
  jest.resetModules();
  const region = require('../regionPolicy') as typeof import('../regionPolicy');
  const crate = require('../crateFlow') as typeof import('../crateFlow');
  const save = require('../saveCoordinator') as typeof import('../saveCoordinator');
  return { region, crate, save };
}

const remoteOk = {
  paidCratesEnabled: true,
  storeRegionCode: 'TR',
  storeRegionVerified: true,
  ageVerified: true,
  ttlMs: 60_000,
};

function record(tx: string) {
  return {
    transactionId: tx,
    crateType: 'copper',
    payment: 'diamonds',
    price: 20,
    pityBefore: 0,
    pityAfter: 1,
    guaranteed: false,
    itemId: 'x',
    rarity: 'common',
    duplicateOutcome: null,
    diamondsAwarded: 0,
  };
}

beforeEach(() => {
  storeMock.flushSave.mockReset().mockResolvedValue({ ok: true, error: null });
  storeMock.getLastSaveError.mockReset().mockReturnValue(null);
  storeMock.openCrate.mockReset();
  storeMock.state.setRegionDecision.mockReset();
  storeMock.state.pendingAnalytics = [];
});

describe('regionPolicy fail-closed', () => {
  it('defaults closed and never trusts in-game city', () => {
    const { region } = load();
    const snap = region.regionPolicy.evaluate(NOW);
    expect(snap.paidCratesEnabled).toBe(false);
    expect(snap.blockReason).toBe('flag_disabled');
  });

  it('opens only for remote, verified, non-restricted, unexpired decisions', () => {
    const { region } = load();
    expect(region.regionPolicy.applyRemoteDecision(remoteOk, NOW).paidCratesEnabled).toBe(true);
    expect(region.regionPolicy.evaluate(NOW + 60_000).blockReason).toBe('decision_expired');
    expect(storeMock.state.setRegionDecision).toHaveBeenCalled();
  });

  it.each(['BE', 'NL'])('closes restricted region %s', (code) => {
    const { region } = load();
    const snap = region.regionPolicy.applyRemoteDecision({ ...remoteOk, storeRegionCode: code }, NOW);
    expect(snap.blockReason).toBe('region_restricted');
  });

  it('closes on unverified age / region and on fetch failure', async () => {
    const { region } = load();
    expect(
      region.regionPolicy.applyRemoteDecision({ ...remoteOk, ageVerified: false }, NOW).blockReason,
    ).toBe('age_unverified');
    expect(
      region.regionPolicy.applyRemoteDecision({ ...remoteOk, storeRegionVerified: false }, NOW)
        .blockReason,
    ).toBe('region_unverified');
    region.regionPolicy.applyRemoteDecision(remoteOk, NOW);
    const snap = await region.regionPolicy.refresh(() => Promise.reject(new Error('net')), NOW);
    expect(snap.paidCratesEnabled).toBe(false);
  });

  it('free key path stays open when paid crates are closed', () => {
    const { region } = load();
    expect(region.regionPolicy.canOpenKeyCrate(NOW).allowed).toBe(true);
    expect(region.regionPolicy.canOpenPaidCrate(NOW).allowed).toBe(false);
  });
});

describe('crateFlow guarantees', () => {
  it('does not debit diamonds when the flag closes before confirmation', async () => {
    const { region, crate } = load();
    region.regionPolicy.applyRemoteDecision(remoteOk, Date.now());
    region.regionPolicy.disablePaidCrates();
    const out = await crate.openCrateDurable({
      crateType: 'copper',
      paymentMethod: 'diamonds',
      transactionId: 'tx1',
      source: 'test',
    });
    expect(out.status).toBe('blocked');
    expect(out.diamondsDeducted).toBe(0);
    expect(storeMock.openCrate).not.toHaveBeenCalled();
  });

  it('does not debit when the flag closes during the preflight flush', async () => {
    const { region, crate } = load();
    region.regionPolicy.applyRemoteDecision(remoteOk, Date.now());
    storeMock.getLastSaveError.mockReturnValue('old_error');
    storeMock.flushSave.mockImplementation(async () => {
      region.regionPolicy.disablePaidCrates();
      return { ok: true, error: null };
    });
    const out = await crate.openCrateDurable({
      crateType: 'cini',
      paymentMethod: 'diamonds',
      transactionId: 'tx2',
      source: 'test',
    });
    expect(out.status).toBe('blocked');
    expect(out.diamondsDeducted).toBe(0);
    expect(storeMock.openCrate).not.toHaveBeenCalled();
  });

  it('key path opens even while paid crates are closed', async () => {
    const { crate } = load();
    storeMock.openCrate.mockReturnValue({
      ok: true,
      alreadyProcessed: false,
      record: { ...record('tx3'), payment: 'key', price: 1 },
    });
    const out = await crate.openCrateDurable({
      crateType: 'copper',
      paymentMethod: 'key',
      transactionId: 'tx3',
      source: 'test',
    });
    expect(out.status).toBe('opened');
    expect(out.diamondsDeducted).toBe(0);
  });

  it('retry with the same transaction id never pays a second reward', async () => {
    const { region, crate } = load();
    region.regionPolicy.applyRemoteDecision(remoteOk, Date.now());
    storeMock.openCrate
      .mockReturnValueOnce({ ok: true, alreadyProcessed: false, record: record('tx4') })
      .mockReturnValueOnce({ ok: true, alreadyProcessed: true, record: record('tx4') });
    const req = {
      crateType: 'copper' as const,
      paymentMethod: 'diamonds' as const,
      transactionId: 'tx4',
      source: 'test',
    };
    const first = await crate.openCrateDurable(req);
    const second = await crate.openCrateDurable(req);
    expect(first.diamondsDeducted).toBe(20);
    expect(second.alreadyProcessed).toBe(true);
    expect(second.diamondsDeducted).toBe(0);
  });

  it('reports save_failed (not success) when the durable flush fails', async () => {
    const { region, crate } = load();
    region.regionPolicy.applyRemoteDecision(remoteOk, Date.now());
    storeMock.openCrate.mockReturnValue({ ok: true, alreadyProcessed: false, record: record('tx5') });
    storeMock.flushSave.mockResolvedValue({ ok: false, error: 'disk_full' });
    const out = await crate.openCrateDurable({
      crateType: 'copper',
      paymentMethod: 'diamonds',
      transactionId: 'tx5',
      source: 'test',
    });
    expect(out.status).toBe('save_failed');
    expect(out.ok).toBe(false);
  });

  it('rejects a concurrent second open (single flight)', async () => {
    const { region, crate } = load();
    region.regionPolicy.applyRemoteDecision(remoteOk, Date.now());
    storeMock.openCrate.mockReturnValue({ ok: true, alreadyProcessed: false, record: record('tx6') });
    const req = {
      crateType: 'copper' as const,
      paymentMethod: 'diamonds' as const,
      transactionId: 'tx6',
      source: 'test',
    };
    const [a, b] = await Promise.all([crate.openCrateDurable(req), crate.openCrateDurable(req)]);
    expect([a.status, b.status].sort()).toEqual(['busy', 'opened']);
  });
});

describe('saveCoordinator boot protocol', () => {
  function memStorage(initial: Record<string, string>) {
    const data = { ...initial };
    const calls: string[] = [];
    return {
      data,
      calls,
      getItem: async (k: string) => (k in data ? data[k] : null),
      setItem: async (k: string, v: string) => {
        calls.push(k);
        data[k] = v;
      },
    };
  }
  const KEY = 'sokak-lezzetleri-save-v1';
  const old = {
    state: {
      cityIndex: 3,
      cash: 5,
      runLifetimeCash: 5,
      lifetimeCash: 5,
      diamonds: 2,
      lastActiveAt: 100,
      pendingOffline: { claimId: 'c1', baseEarned: 50, capSec: 60 },
    },
    version: 2,
  };

  it('writes the raw backup before the migrated save and keeps cityIndex', async () => {
    const { save } = load();
    const st = memStorage({ [KEY]: JSON.stringify(old) });
    const c = new save.SafeSaveCoordinator({
      storage: st,
      saveKey: KEY,
      targetVersion: 3,
      migrator: (s) => ({ ...s, version: 3 }),
    });
    const res = await c.prepareBeforeClock(NOW);
    expect(res.status).toBe('migrated');
    expect(st.calls[0]).toBe(`${KEY}:backup-raw`);
    expect(st.data[`${KEY}:backup-raw`]).toBe(JSON.stringify(old));
    expect(JSON.parse(st.data[KEY]).state.cityIndex).toBe(3);
    expect(JSON.parse(st.data[KEY]).state.pendingOffline.claimId).toBe('c1');
    expect(c.isBootReady()).toBe(true);
  });

  it('keeps the original and blocks the clock when validation fails', async () => {
    const { save } = load();
    const st = memStorage({ [KEY]: JSON.stringify(old) });
    const c = new save.SafeSaveCoordinator({
      storage: st,
      saveKey: KEY,
      targetVersion: 3,
      migrator: (s) => ({ ...s, version: 3, cityIndex: 0 }),
    });
    const res = await c.prepareBeforeClock(NOW);
    expect(res.ok).toBe(false);
    expect(st.data[KEY]).toBe(JSON.stringify(old));
    expect(c.isBootReady()).toBe(false);
  });

  it('blocks the clock on corrupt JSON without writing', async () => {
    const { save } = load();
    const st = memStorage({ [KEY]: '{broken' });
    const c = new save.SafeSaveCoordinator({ storage: st, saveKey: KEY, targetVersion: 3 });
    const res = await c.prepareBeforeClock(NOW);
    expect(res.status).toBe('corrupt');
    expect(st.calls).toHaveLength(0);
  });

  it('serializes concurrent writes', async () => {
    const { save } = load();
    const order: string[] = [];
    const c = new save.SafeSaveCoordinator({ storage: memStorage({}), saveKey: KEY });
    const slow = c.enqueueSequential(async () => {
      await new Promise((r) => setTimeout(r, 10));
      order.push('a');
    });
    const fast = c.enqueueSequential(async () => {
      order.push('b');
    });
    await Promise.all([slow, fast]);
    expect(order).toEqual(['a', 'b']);
  });
});
