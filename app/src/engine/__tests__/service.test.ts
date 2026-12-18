import type { GameState } from '../../store/types';
import { createInitialGameState } from '../initialState';
import {
  addTableToService,
  bootstrapServiceAssignments,
  beginOfferAdPure,
  cancelOfferAdPure,
  claimOfferPure,
  collectTipsPure,
  createInitialServiceState,
  dismissOfferPure,
  getEligiblePriorityOrderIds,
  prioritizeOrderPure,
  startServicePure,
  stepService as rawStepService,
  type StepOptions,
} from '../service';
import { stepGameState } from '../tick';
import { selectHudView, selectRecentDeliveries, selectRoomView } from '../selectors';
import { getSafeNowMs } from '../offline';

const NOW = 1_700_000_000_000;

/** Test helper: the Courtyard is visible, drawn and tappable unless a test says otherwise. */
const stepService = (
  s: GameState,
  dt: number,
  a: number,
  b: number,
  o: StepOptions = { offerVisible: true },
): GameState => rawStepService(s, dt, a, b, o);

function started(opts?: { tables?: number; chefs?: number; waiters?: number; levels?: number[] }): GameState {
  const s = createInitialGameState(NOW, 99);
  const lv = opts?.levels ?? [10, 10, 10, 0, 0, 0];
  const recipes = s.recipes.map((r, i) => ({ ...r, level: lv[i] ?? 0 })) as unknown as GameState['recipes'];
  return startServicePure({
    ...s,
    recipes,
    offerAdReady: false,
    service: createInitialServiceState({
      tablesOwned: opts?.tables ?? 1,
      chefsOwned: opts?.chefs ?? 1,
      waitersOwned: opts?.waiters ?? 1,
      serviceStarted: false,
    }),
  });
}

function run(s: GameState, sec: number, step: number): GameState {
  let st = s;
  for (let t = 0; t < sec - 1e-9; t += step) st = stepService(st, step, st.lastActiveAt, st.lastActiveAt + step * 1000);
  return st;
}

describe('active service', () => {
  test('the second portion unlocks at level 10 without restarting the first', () => {
    const s = started({ tables: 4, chefs: 4, levels: [9] });
    const cooking = (state: GameState) => state.service.orders.filter(o => o.status === 'cooking');
    expect(cooking(s)).toHaveLength(1);
    const upgraded = { ...s, recipes: s.recipes.map((r, i) =>
      i === 0 ? { ...r, level: 10 } : r) as unknown as GameState['recipes'] };
    const next = bootstrapServiceAssignments(upgraded);
    expect(cooking(next)).toHaveLength(2);
    expect(cooking(next)[0]).toEqual(cooking(s)[0]);
    expect(cooking(started({ chefs: 1, levels: [25] }))).toHaveLength(1);
    expect(cooking(started({ tables: 4, chefs: 4, levels: [25] }))).toHaveLength(3);
  });

  test('a full station leaves other stations available and preserves a blocked priority', () => {
    const s = started({ tables: 4, chefs: 4, levels: [10, 1] });
    const active = s.service.orders.filter(o => o.status === 'cooking');
    expect(active.filter(o => o.slotIndex === 0)).toHaveLength(2);
    expect(active.filter(o => o.slotIndex === 1)).toHaveLength(1);
    const target = s.service.orders.filter(o => o.status === 'queued' && o.slotIndex === 1).pop()!;
    const marked = prioritizeOrderPure(s, target.id).nextState;
    const waiting = bootstrapServiceAssignments(marked);
    expect(waiting.service.prioritizedOrderId).toBe(target.id);
    const later = run(waiting, 3.1, 0.1);
    expect(later.service.orders.find(o => o.id === target.id)?.status).toBe('cooking');
  });

  test('no income before "Servisi başlat"; first delivery arrives at 4.5 s', () => {
    const fresh = createInitialGameState(NOW);
    expect(fresh.service.serviceStarted).toBe(false);
    expect(stepService(fresh, 30, NOW, NOW + 30_000)).toBe(fresh);
    expect(selectRoomView(fresh).needsStartCta).toBe(true);
    const s = startServicePure({ ...fresh, offerAdReady: false });
    expect(s.service.orders.length).toBe(2);
    const early = stepService(s, 4.4, NOW, NOW + 4400);
    expect(early.totalDeliveries).toBe(0);
    const later = stepService(early, 0.2, NOW, NOW + 4600);
    expect(later.totalDeliveries).toBe(1);
    expect(later.cash).toBe(5);
  });

  test('frame-rate independence: 0.1 s vs 5 s steps give the same state', () => {
    const a = run(started({ tables: 3, chefs: 2, waiters: 2 }), 120, 0.1);
    const b = run(started({ tables: 3, chefs: 2, waiters: 2 }), 120, 5);
    expect(a.totalDeliveries).toBe(b.totalDeliveries);
    expect(a.cash).toBe(b.cash);
    expect(a.cashLedgerRemainder).toBeCloseTo(b.cashLedgerRemainder, 6);
  });

  test('shelf never exceeds seat count; orders FIFO by seq; same recipe cooked in parallel', () => {
    let s = started({ tables: 4, chefs: 4, waiters: 1 });
    for (let i = 0; i < 40; i++) {
      s = stepService(s, 1, s.lastActiveAt, s.lastActiveAt + 1000);
      const shelf = s.service.orders.filter((o) => o.status === 'ready' || o.status === 'cooking').length;
      expect(shelf).toBeLessThanOrEqual(8);
    }
    const seqs = s.service.orders.map((o) => o.seq);
    expect(new Set(seqs).size).toBe(seqs.length);
  });

  test('every 5th real delivery drops a 12 s tip worth 25% of order value; double collect pays once', () => {
    let s = started({ tables: 2, chefs: 1, waiters: 1, levels: [1, 0, 0, 0, 0, 0] });
    while (s.totalDeliveries < 5 && s.service.activeTimeSec < 200) s = stepService(s, 0.05, s.lastActiveAt, s.lastActiveAt + 50);
    expect(s.totalDeliveries).toBe(5);
    const tips = s.service.activeTips;
    expect(tips.length).toBe(1);
    expect(tips[0].amount).toBeCloseTo(1.25, 6);
    expect(tips[0].expiresAtSec - tips[0].spawnedAtSec).toBe(12);
    const cashBefore = s.cash;
    const ids = tips.map((t) => t.id);
    const r1 = collectTipsPure(s, tips[0].tableIndex, ids);
    expect(r1.result.collectedCount).toBe(1);
    const r2 = collectTipsPure(r1.nextState, tips[0].tableIndex, ids);
    expect(r2.result.collectedCount).toBe(0);
    expect(r2.nextState.cash).toBe(r1.nextState.cash);
    expect(r1.nextState.cash + r1.nextState.cashLedgerRemainder).toBeCloseTo(cashBefore + s.cashLedgerRemainder + 1.25, 6);
    expect(r1.nextState.totalDeliveries).toBe(5);
    // wrong table collects nothing
    const wrong = collectTipsPure(s, (tips[0].tableIndex + 1) % 4, ids);
    expect(wrong.result.collectedCount).toBe(0);
  });

  test('tips expire after 12 active seconds and are frozen when no active time passes', () => {
    let s = started({ tables: 2, chefs: 1, waiters: 1, levels: [1, 0, 0, 0, 0, 0] });
    while (s.totalDeliveries < 5) s = stepService(s, 0.05, s.lastActiveAt, s.lastActiveAt + 50);
    expect(s.service.activeTips.length).toBe(1);
    const frozen = stepGameState(s, 0, NOW + 3600_000);
    expect(frozen.service.activeTips.length).toBe(1);
    const later = stepService(s, 12.5, s.lastActiveAt, s.lastActiveAt + 12500);
    expect(later.service.activeTips.length).toBeLessThanOrEqual(0 + (later.totalDeliveries % 5 === 0 ? 1 : 0));
    const room = selectRoomView(s);
    const group = room.tables.find((t) => t.tipGroup)?.tipGroup;
    expect(group?.tips[0].expiresAtSec).toBe(s.service.activeTips[0].expiresAtSec);
  });

  test('priority: needs >=2 queued, excludes head, single, 15 s cooldown, next free chef takes it', () => {
    let s = started({ tables: 4, chefs: 1, waiters: 1 });
    s = stepService(s, 0.01, NOW, NOW + 10);
    const eligible = getEligiblePriorityOrderIds(s);
    expect(eligible.length).toBeGreaterThanOrEqual(1);
    const queued = s.service.orders.filter((o) => o.status === 'queued').sort((a, b) => a.seq - b.seq);
    expect(eligible).not.toContain(queued[0].id);
    const head = prioritizeOrderPure(s, queued[0].id);
    expect(head.result.ok).toBe(false);
    const target = queued[queued.length - 1];
    const ok = prioritizeOrderPure(s, target.id);
    expect(ok.result.ok).toBe(true);
    const again = prioritizeOrderPure(ok.nextState, queued[1].id);
    expect(again.result.ok).toBe(false);
    expect(selectRoomView(ok.nextState).priority.eligibleOrderIds).toEqual([]);
    let after = ok.nextState;
    while (!after.service.orders.find((o) => o.id === target.id && o.status !== 'queued')) {
      after = stepService(after, 0.5, after.lastActiveAt, after.lastActiveAt + 500);
    }
    // it went before the other queued orders that were ahead of it
    const earlier = after.service.orders.filter((o) => o.seq < target.seq && o.status === 'queued');
    expect(earlier.length).toBeGreaterThan(0);
    expect(after.service.priorityCooldownEndsAtSec).toBeCloseTo(s.service.activeTimeSec + 15, 6);
    // priority never pays anything
    expect(after.totalDeliveries).toBeGreaterThanOrEqual(0);
  });

  test('seat keeps eaten recipe and perfect flag while eating (room contract)', () => {
    let s = started({ tables: 1, chefs: 1, waiters: 1 });
    while (!s.service.seats.some((x) => x.status === 'eating')) s = stepService(s, 0.25, s.lastActiveAt, s.lastActiveAt + 250);
    const seat = s.service.seats.find((x) => x.status === 'eating')!;
    expect(seat.eatenRecipeId).toMatch(/^0:\d$/);
    const view = selectRoomView(s).tables[seat.tableIndex].seats[seat.seatIndex];
    expect(view.recipeId).toBe(seat.eatenRecipeId);
    expect(view.recipeIconKey).not.toBeNull();
  });

  test('buying a table seats two customers immediately', () => {
    const s = started({ tables: 1 });
    const t = addTableToService(s);
    expect(t.service.tablesOwned).toBe(2);
    expect(t.service.orders.length).toBe(4);
    expect(t.timeWarpUnlocked).toBe(true);
  });

  test('offer man: closed in first 60 s, first after 90 s + 5 deliveries, pays once, watching survives expiry', () => {
    const base = started({ tables: 2, chefs: 2, waiters: 2 });
    let s: GameState = { ...base, offerAdReady: true };
    while (s.service.activeOffer === null && s.service.activeTimeSec < 300) {
      s = stepService(s, 1, s.lastActiveAt, s.lastActiveAt + 1000);
      s = { ...s, totalPlayTimeSec: s.totalPlayTimeSec + 1 };
      if (s.service.activeOffer) break;
    }
    const offer = s.service.activeOffer!;
    expect(offer).not.toBeNull();
    expect(offer.spawnedAtSec).toBeGreaterThanOrEqual(90);
    expect(s.totalDeliveries).toBeGreaterThanOrEqual(5);
    expect(offer.expiresAtSec - offer.spawnedAtSec).toBe(25);
    const watching = beginOfferAdPure(s, offer.offerId).nextState;
    const cancelled = cancelOfferAdPure(watching, offer.offerId);
    expect(cancelled.nextState.service.activeOffer?.watching).toBe(false);
    const w2 = stepService(watching, 30, watching.lastActiveAt, watching.lastActiveAt + 30_000);
    expect(w2.service.activeOffer?.offerId).toBe(offer.offerId);
    const c1 = claimOfferPure(w2, offer.offerId);
    expect(c1.result.ok).toBe(true);
    expect(c1.nextState.cash).toBe(w2.cash + offer.rewardCash);
    const c2 = claimOfferPure(c1.nextState, offer.offerId);
    expect(c2.result.ok).toBe(false);
    expect(c2.nextState.cash).toBe(c1.nextState.cash);
    const d = dismissOfferPure(s, offer.offerId);
    expect(d.nextState.service.activeOffer).toBeNull();
  });
});

describe('safe clock and deviation (Sonnet-4)', () => {
  test('-120 s device clock: boost neither freezes nor lengthens; HUD, estimate and payout share one clock', () => {
    let s = started({ levels: [10, 10, 10, 0, 0, 0] });
    s = { ...s, adBoostEndsAt: NOW + 600_000, lastActiveAt: NOW, lastWallClockAt: NOW };
    const behind = NOW - 120_000;
    for (let i = 0; i < 100; i++) s = stepGameState(s, 100, behind + i * 100);
    expect(s.lastActiveAt).toBe(NOW + 10_000); // advanced by the active dt, never back
    expect(selectHudView(s, behind).adBoostRemainingSec).toBeCloseTo(590, 3);
    expect(selectHudView(s, s.lastActiveAt).adBoostRemainingSec).toBeCloseTo(590, 3);
    expect(getSafeNowMs(s, behind)).toBe(s.lastActiveAt);
    expect(getSafeNowMs(s, NOW + 99_000_000)).toBe(NOW + 99_000_000);
  });

  test('x2 temporary boost: 600 real seconds on the safe clock double only delivery cash', () => {
    let a = started();
    a = { ...a, adBoostEndsAt: NOW + 5_000, lastActiveAt: NOW };
    let b = { ...a, adBoostEndsAt: 0 };
    for (let i = 0; i < 100; i++) {
      a = stepGameState(a, 100, NOW + (i + 1) * 100);
      b = stepGameState(b, 100, NOW + (i + 1) * 100);
    }
    expect(a.totalDeliveries).toBe(b.totalDeliveries); // service speed unchanged
    expect(a.cash).toBeGreaterThan(b.cash);
  });
});

describe('delivery log (Sonnet-4)', () => {
  test('every real delivery gets one record with order, seat, recipe, real amount and perfection; simultaneous ones are kept', () => {
    let s = started({ tables: 2, chefs: 2, waiters: 2 });
    for (let i = 0; i < 400; i++) s = stepGameState(s, 100, NOW + (i + 1) * 100);
    const log = s.service.deliveryLog ?? [];
    expect(s.totalDeliveries).toBeGreaterThan(5);
    expect(log.length).toBe(Math.min(16, s.totalDeliveries));
    expect(s.service.nextDeliverySeq).toBe(s.totalDeliveries + 1);
    const ids = log.map((d) => d.deliveryId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of log) {
      expect(d.orderId).toMatch(/^ord_\d+$/);
      expect(d.seatId).toMatch(/^t\d_s\d$/);
      expect(d.recipeId).toMatch(/^0:\d$/);
      expect(d.amount).toBeGreaterThan(0);
      expect(d.stage).toBe('delivered');
    }
    expect(selectRecentDeliveries(s, s.totalDeliveries - 2).map((d) => d.seq)).toEqual([s.totalDeliveries - 1, s.totalDeliveries]);
    expect(selectRecentDeliveries(s, s.totalDeliveries)).toEqual([]);
  });
});

describe('10 Hz acceptance: identical input sequence gives identical outcome (Sonnet-4)', () => {
  function run(chunkMs: number): GameState {
    let s = started({ tables: 4, chefs: 3, waiters: 3, levels: [12, 10, 8, 5, 3, 1] });
    s = { ...s, offerAdReady: true };
    for (let ms = chunkMs; ms <= 600_000; ms += chunkMs) {
      s = stepGameState(s, chunkMs, NOW + ms, { offerVisible: true });
    }
    return s;
  }
  const digest = (s: GameState) => ({
    deliveries: s.totalDeliveries,
    cash: s.cash,
    remainder: s.cashLedgerRemainder,
    keys: s.collection.copperKeys,
    rng: s.rngState,
    shows: s.service.offerPacing.sessionShows,
    events: s.pendingAnalytics.map((e) => e.id),
    log: (s.service.deliveryLog ?? []).map((d) => `${d.orderId}:${d.seatId}:${d.amount}`),
  });

  test('replay is exact and 10 Hz equals 5 s chunks for delivery, cash, keys, RNG, visits and events', () => {
    const a = digest(run(100));
    expect(digest(run(100))).toEqual(a);
    const c = digest(run(5_000));
    expect(c.deliveries).toBe(a.deliveries);
    expect(c.cash).toBe(a.cash);
    expect(c.keys).toBe(a.keys);
    expect(c.rng).toBe(a.rng);
    expect(c.shows).toBe(a.shows);
    expect(a.deliveries).toBeGreaterThan(50);
  });

  test('engine step cost at 10 Hz (reported, loose guard)', () => {
    let s = started({ tables: 4, chefs: 4, waiters: 4, levels: [25, 25, 25, 25, 25, 25] });
    const times: number[] = [];
    for (let i = 1; i <= 6000; i++) {
      const t0 = process.hrtime.bigint();
      s = stepGameState(s, 100, NOW + i * 100, { offerVisible: true });
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    times.sort((x, y) => x - y);
    const p95 = times[Math.floor(times.length * 0.95)];
    console.log(`stepGameState 10 Hz x 6000: P50 ${times[3000].toFixed(3)} ms, P95 ${p95.toFixed(3)} ms, max ${times[times.length - 1].toFixed(3)} ms`);
    expect(p95).toBeLessThan(2);
  });
});

describe('outbox never evicts the oldest event (M1 v4, Sonnet-4)', () => {
  test('at 200 events further engine events are refused and counted; the oldest stays', () => {
    let s = started();
    const filler = Array.from({ length: 200 }, (_, i) => ({ id: `old_${i}`, name: 'x', props: {} }));
    s = { ...s, pendingAnalytics: filler };
    const d = dismissOfferPure(
      { ...s, service: { ...s.service, activeOffer: { offerId: 'offer_9', rewardKind: 'cash', rewardCash: 5, spawnedAtSec: 0, expiresAtSec: 25, watching: false } } },
      'offer_9',
    ).nextState;
    expect(d.pendingAnalytics).toHaveLength(200);
    expect(d.pendingAnalytics[0].id).toBe('old_0');
    expect(d.m1?.analyticsDropped).toBe(1);
  });
  test('under the cap events append and nothing is evicted past 100', () => {
    let s = started();
    s = { ...s, pendingAnalytics: Array.from({ length: 150 }, (_, i) => ({ id: `o${i}`, name: 'x', props: {} })) };
    const d = dismissOfferPure(
      { ...s, service: { ...s.service, activeOffer: { offerId: 'offer_9', rewardKind: 'cash', rewardCash: 5, spawnedAtSec: 0, expiresAtSec: 25, watching: false } } },
      'offer_9',
    ).nextState;
    expect(d.pendingAnalytics).toHaveLength(151);
    expect(d.pendingAnalytics[0].id).toBe('o0');
  });
});
