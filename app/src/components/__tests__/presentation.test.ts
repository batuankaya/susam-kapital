import {
  WINDOW_ORDER,
  reportUnsettledOffer,
  computeCourtyardGate,
  describeBalanceChange,
  formatCount,
  getCourtyardGate,
  publishCourtyardGate,
  resolveActiveWindow,
  resolveQuestRoute,
  rootTx,
  subscribeCourtyardGate,
  txFailureMessage,
  txReasonText,
  windowManager,
  windowSettleDelayMs,
  isNearFull,
  type WindowId,
} from '../presentation';

const base = {
  ready: true,
  appActive: true,
  courtyardTabActive: true,
  windowActive: null,
  layoutReady: true,
} as const;

describe('window order', () => {
  beforeEach(() => windowManager.reset());

  it('ad > offline > starter > local', () => {
    expect(resolveActiveWindow(new Set<WindowId>(['starter', 'offline', 'ad', 'settings']))).toBe('ad');
    expect(resolveActiveWindow(new Set<WindowId>(['starter', 'offline']))).toBe('offline');
    expect(resolveActiveWindow(new Set<WindowId>(['quest', 'starter']))).toBe('starter');
    expect(WINDOW_ORDER[0]).toBe('ad');
  });

  it('rejects a second local window while one is active', () => {
    expect(windowManager.want('settings')).toBe(true);
    expect(windowManager.want('quest')).toBe(false);
    expect(windowManager.want('crate')).toBe(false);
    expect(windowManager.getActive()).toBe('settings');
  });

  it('system window preempts local, local returns after it closes', () => {
    windowManager.want('quest');
    windowManager.want('offline');
    expect(windowManager.getActive()).toBe('offline');
    windowManager.want('ad');
    expect(windowManager.getActive()).toBe('ad');
    windowManager.release('ad');
    expect(windowManager.getActive()).toBe('offline');
    windowManager.release('offline');
    expect(windowManager.getActive()).toBe('quest');
    windowManager.release('quest');
    expect(windowManager.getActive()).toBeNull();
  });

  it('notifies once per active change and leaves no blocker after release', () => {
    const fn = jest.fn();
    windowManager.subscribe(fn);
    windowManager.want('guide');
    windowManager.want('guide');
    windowManager.release('guide');
    windowManager.release('guide');
    expect(fn).toHaveBeenCalledTimes(2);
    expect(windowManager.getActive()).toBeNull();
  });

  it('settle gap only between native windows', () => {
    expect(windowSettleDelayMs('settings', 'offline')).toBeGreaterThan(0);
    expect(windowSettleDelayMs('ad', 'offline')).toBe(0);
    expect(windowSettleDelayMs('offline', 'ad')).toBe(0);
    expect(windowSettleDelayMs(null, 'quest')).toBe(0);
    expect(windowSettleDelayMs('quest', null)).toBe(0);
  });
});

describe('courtyard gate', () => {
  it('drawable only when ready, foreground, courtyard tab, uncovered and measured', () => {
    expect(computeCourtyardGate(base).drawable).toBe(true);
    expect(computeCourtyardGate({ ...base, ready: false }).reason).toBe('not_ready');
    expect(computeCourtyardGate({ ...base, appActive: false }).reason).toBe('background');
    expect(computeCourtyardGate({ ...base, courtyardTabActive: false }).reason).toBe('inactive_tab');
    expect(computeCourtyardGate({ ...base, windowActive: 'quest' }).reason).toBe('window_open');
    expect(computeCourtyardGate({ ...base, layoutReady: false }).reason).toBe('layout_pending');
  });

  it('separates drawability from new-visitor eligibility', () => {
    const g = computeCourtyardGate({ ...base, roomAssetsReady: false });
    expect(g.drawable).toBe(true);
    expect(g.offerEligible).toBe(false);
    expect(g.reason).toBe('assets_pending');
    expect(computeCourtyardGate({ ...base, roomAssetsReady: true }).offerEligible).toBe(true);
  });

  it('covered or inactive room never offers or draws', () => {
    for (const w of ['settings', 'ad', 'offline', 'starter', 'quest'] as const) {
      const g = computeCourtyardGate({ ...base, windowActive: w });
      expect(g.drawable).toBe(false);
      expect(g.offerEligible).toBe(false);
      expect(g.reachable).toBe(false);
    }
  });

  it('publishes only on change', () => {
    const fn = jest.fn();
    const un = subscribeCourtyardGate(fn);
    const g = computeCourtyardGate(base);
    publishCourtyardGate(computeCourtyardGate({ ...base, ready: false }));
    fn.mockClear();
    expect(publishCourtyardGate(g)).toBe(true);
    expect(publishCourtyardGate({ ...g })).toBe(false);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(getCourtyardGate().drawable).toBe(true);
    un();
  });
});

describe('quest routing', () => {
  const common = { tablesOwned: 1, maxTables: 4, travelClosed: false };
  it('routes recipes to a 1-based slot from the zero-based row', () => {
    const r = resolveQuestRoute({ ...common, destination: { tab: 'courtyard', section: 'recipes', rowIndex: 2 } });
    expect(r).toMatchObject({ tab: 'courtyard', section: 'stands', slot: 3 });
  });
  it('routes tables to the next zero-based hall row, clamped', () => {
    expect(
      resolveQuestRoute({ ...common, destination: { tab: 'courtyard', section: 'tables', rowIndex: null } }),
    ).toMatchObject({ section: 'hall', tableIndex: 1 });
    expect(
      resolveQuestRoute({ ...common, tablesOwned: 4, destination: { tab: 'courtyard', section: 'tables', rowIndex: null } }),
    ).toMatchObject({ tableIndex: 3 });
  });
  it('routes team, collection and world; never points at closed travel', () => {
    expect(resolveQuestRoute({ ...common, destination: { tab: 'courtyard', section: 'team', rowIndex: null } })).toMatchObject({ section: 'crew' });
    expect(resolveQuestRoute({ ...common, destination: { tab: 'collection', section: 'keys', rowIndex: null } })).toMatchObject({ tab: 'collection' });
    expect(resolveQuestRoute({ ...common, destination: { tab: 'world', section: 'travel', rowIndex: null } })).toMatchObject({ tab: 'world' });
    const closed = resolveQuestRoute({ ...common, travelClosed: true, destination: { tab: 'world', section: 'travel', rowIndex: null } });
    expect(closed?.tab).not.toBe('world');
  });
  it('no route for a ready quest', () => {
    expect(resolveQuestRoute({ ...common, complete: true, destination: { tab: 'courtyard', section: 'team', rowIndex: null } })).toBeNull();
  });
});

describe('root transaction state', () => {
  beforeEach(() => rootTx.reset());

  it('keeps a failure after the offer left memory, one entry per id', () => {
    rootTx.report({ id: 'offer_1', kind: 'offer', status: 'unknown', reason: 'save_failed' });
    rootTx.report({ id: 'offer_1', kind: 'offer', status: 'unknown', reason: 'save_failed' });
    expect(rootTx.getSnapshot()).toHaveLength(1);
    expect(rootTx.firstFailure()?.id).toBe('offer_1');
    expect(txFailureMessage(rootTx.firstFailure()!)).toBe('Kaydı doğrulayamadık. Tekrar dene. Kayıt yazılamadı.');
  });

  it('retry reuses the same id and clears only on verification', async () => {
    const retry = jest
      .fn()
      .mockResolvedValueOnce({ status: 'rejected', reason: 'save_failed' })
      .mockResolvedValueOnce({ status: 'verified' });
    rootTx.report({ id: 'crate_9', kind: 'crate', status: 'unknown', reason: 'unknown_write', retry });
    expect(await rootTx.retry('crate_9')).toBe('rejected');
    expect(rootTx.firstFailure()?.reason).toBe('save_failed');
    expect(await rootTx.retry('crate_9')).toBe('verified');
    expect(rootTx.getSnapshot()).toHaveLength(0);
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it('a throwing retry stays unknown and pending is not a failure', async () => {
    rootTx.report({ id: 'a', kind: 'quest', status: 'pending', reason: null });
    expect(rootTx.firstFailure()).toBeNull();
    rootTx.report({ id: 'b', kind: 'quest', status: 'unknown', reason: 'x', retry: () => Promise.reject(new Error('x')) });
    expect(await rootTx.retry('b')).toBe('unknown');
  });

  it('never leaks raw reason strings', () => {
    expect(txReasonText('weird_internal_code')).toBe('Kayıt doğrulanamadı.');
    expect(txReasonText(null)).toBe('Neden bilinmiyor.');
  });
});

describe('exact numbers', () => {
  it('groups whole counts and shows exact before/after', () => {
    expect(formatCount(1250)).toBe('1.250');
    expect(formatCount(999)).toBe('999');
    expect(formatCount(3510.9)).toBe('3.510');
    expect(describeBalanceChange(3510, 3490, 'key')).toBe('3.510 → 3.490');
    expect(describeBalanceChange(1000, 940, 'lira')).toBe('₺1.000 → ₺940');
  });
  it('flags mastery near 25', () => {
    expect(isNearFull(24)).toBe(true);
    expect(isNearFull(25)).toBe(false);
    expect(isNearFull(10)).toBe(false);
  });
});

describe('unsettled offer reward', () => {
  beforeEach(() => rootTx.reset());
  it('shows the verify-failed message and retries with the same offerId, no new ad', async () => {
    const accept = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'save_failed' })
      .mockResolvedValueOnce({ ok: true });
    expect(reportUnsettledOffer('offer_7', accept)).toBe(true);
    expect(reportUnsettledOffer('offer_7', accept)).toBe(false);
    expect(txFailureMessage(rootTx.firstFailure()!)).toContain('Kaydı doğrulayamadık. Tekrar dene.');
    expect(await rootTx.retry('offer_offer_7')).toBe('unknown');
    expect(await rootTx.retry('offer_offer_7')).toBe('verified');
    expect(accept).toHaveBeenNthCalledWith(1, 'offer_7');
    expect(accept).toHaveBeenNthCalledWith(2, 'offer_7');
    expect(rootTx.getSnapshot()).toHaveLength(0);
  });
});
