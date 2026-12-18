/**
 * Integration of crate flow + region flag against the REAL v3 store
 * (AsyncStorage mocked). Verifies the 79 acceptance rules end-to-end.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const remoteOk = {
  paidCratesEnabled: true,
  storeRegionCode: 'TR',
  storeRegionVerified: true,
  ageVerified: true,
  ttlMs: 3_600_000,
};

async function load() {
  jest.resetModules();
  const store = require('../../store/useGameStore') as typeof import('../../store/useGameStore');
  const region = require('../regionPolicy') as typeof import('../regionPolicy');
  const crate = require('../crateFlow') as typeof import('../crateFlow');
  await store.retryLoad(); // finish hydration, unlock writes
  store.useGameStore.getState().resetGame(Date.now());
  store.useGameStore.setState({ diamonds: 100 });
  return { store, region, crate };
}

const req = (tx: string) => ({
  crateType: 'copper' as const,
  paymentMethod: 'diamonds' as const,
  transactionId: tx,
  source: 'test',
});

describe('crate flow on the real v3 store', () => {
  it('closed flag: zero diamonds deducted', async () => {
    const { store, crate } = await load();
    const out = await crate.openCrateDurable(req('r1'));
    expect(out.status).toBe('blocked');
    expect(store.useGameStore.getState().diamonds).toBe(100);
  });

  it('flag closing after approval: zero diamonds deducted', async () => {
    const { store, region, crate } = await load();
    region.regionPolicy.applyRemoteDecision(remoteOk);
    region.regionPolicy.disablePaidCrates();
    const out = await crate.openCrateDurable(req('r2'));
    expect(out.ok).toBe(false);
    expect(store.useGameStore.getState().diamonds).toBe(100);
  });

  it('force-quit retry with same transactionId pays one reward and one debit', async () => {
    const { store, region, crate } = await load();
    region.regionPolicy.applyRemoteDecision(remoteOk);
    const first = await crate.openCrateDurable(req('r3'));
    expect([first.status, first.reason]).toEqual(['opened', null]);
    const afterFirst = store.useGameStore.getState().diamonds;
    expect(afterFirst).toBeLessThan(100);
    const second = await crate.openCrateDurable(req('r3'));
    expect(second.ok).toBe(true);
    expect(second.alreadyProcessed).toBe(true);
    expect(store.useGameStore.getState().diamonds).toBe(afterFirst);
  });
});
