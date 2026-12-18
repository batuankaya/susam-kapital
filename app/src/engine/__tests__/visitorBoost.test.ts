import { OFFER_TAPPABLE_SEC } from '../../config/world';
import type { GameState, OfferManState } from '../../store/types';
import { stripTransientFieldsForDisk } from '../../store/storage';
import { runBalanceSim } from '../balance/sim';
import { createInitialGameState } from '../initialState';
import { validateV3State } from '../migrate';
import { calculateOfflineEarnings, getBoostAddableSec } from '../offline';
import { sanitizeGameState } from '../sanitize';
import { selectRoomView } from '../selectors';
import {
  beginOfferAdPure,
  cancelOfferAdPure,
  claimOfferPure,
  createInitialServiceState,
  dismissOfferPure,
  startServicePure,
  stepService as rawStepService,
  type StepOptions,
  toCalendarDate,
} from '../service';
import { travelToNextCityPure } from '../travel';
import { FULL_CONTENT_CONFIG } from '../../config/content';

const NOW = 1_700_000_000_000;

/** Test helper: the Courtyard is visible, drawn and tappable unless a test says otherwise. */
const stepService = (
  s: GameState,
  dt: number,
  a: number,
  b: number,
  o: StepOptions = { offerVisible: true },
): GameState => rawStepService(s, dt, a, b, o);

interface Opts {
  playTime?: number;
  deliveries?: number;
  adReady?: boolean;
  removeAds?: boolean;
  lastShown?: number | null;
  lastBoostShown?: number | null;
  sessionShows?: number;
  dailyShows?: number;
  dailyDate?: string;
  adBoostEndsAt?: number;
  levels?: number[];
}

/** Started service at activeTimeSec 0; pacing times are relative to that origin (may be negative). */
function base(o: Opts = {}): GameState {
  const s = createInitialGameState(NOW, 99);
  const lv = o.levels ?? [10, 10, 10, 0, 0, 0];
  const recipes = s.recipes.map((r, i) => ({ ...r, level: lv[i] ?? 0 })) as unknown as GameState['recipes'];
  const svc = createInitialServiceState({
    tablesOwned: 2,
    chefsOwned: 2,
    waitersOwned: 2,
    serviceStarted: false,
    dailyDate: o.dailyDate ?? toCalendarDate(NOW),
  });
  const st = startServicePure({
    ...s,
    recipes,
    offerAdReady: o.adReady ?? true,
    removeAds: o.removeAds ?? false,
    adBoostEndsAt: o.adBoostEndsAt ?? 0,
    totalPlayTimeSec: o.playTime ?? 100,
    totalDeliveries: o.deliveries ?? 5,
    service: svc,
  });
  return {
    ...st,
    service: {
      ...st.service,
      offerPacing: {
        ...st.service.offerPacing,
        lastShownAtSec: o.lastShown ?? null,
        lastBoostShownAtSec: o.lastBoostShown ?? null,
        sessionShows: o.sessionShows ?? 0,
        dailyShows: o.dailyShows ?? 0,
      },
    },
  };
}

function step(s: GameState, dt: number): GameState {
  return stepService(s, dt, s.lastActiveAt, s.lastActiveAt + dt * 1000);
}

/** A hand-built active visitor for pure begin/claim tests. */
function withOffer(over: Partial<OfferManState> = {}, st: Partial<GameState> = {}, activeTimeSec = 10): GameState {
  const b = base();
  return {
    ...b,
    ...st,
    service: {
      ...b.service,
      activeTimeSec,
      activeOffer: {
        offerId: 'offer_1',
        rewardKind: 'income_boost_x2',
        boostSec: 600,
        rewardCash: 0,
        spawnedAtSec: 0,
        expiresAtSec: 25,
        watching: false,
        ...over,
      },
    },
  };
}

describe('visitor spawn: gating boundaries', () => {
  test('first visit: 89 vs 90 active seconds', () => {
    expect(step(base({ playTime: 89 }), 0.5).service.activeOffer).toBeNull();
    const at90 = step(base({ playTime: 89 }), 1).service.activeOffer;
    expect(at90).not.toBeNull();
    expect(at90!.spawnedAtSec).toBeCloseTo(1, 6);
    expect(step(base({ playTime: 60 }), 1).service.activeOffer).toBeNull(); // first 60 s silent
  });

  test('first visit: 4 vs 5 deliveries', () => {
    expect(step(base({ deliveries: 4 }), 0.1).service.activeOffer).toBeNull();
    expect(step(base({ deliveries: 5 }), 0.1).service.activeOffer).not.toBeNull();
  });

  test('shared spacing: 299 vs 300 active seconds', () => {
    const at299 = base({ lastShown: -299.6 });
    expect(step(at299, 0.3).service.activeOffer).toBeNull();
    const reached = step(at299, 0.5).service.activeOffer;
    expect(reached).not.toBeNull();
    expect(reached!.spawnedAtSec).toBeCloseTo(0.4, 6); // exactly at the 300 s mark
  });

  test('x2 spacing: 599 vs 600 active seconds', () => {
    // cooldown satisfied (300 s) in both; only the x2 interval differs
    const early = step(base({ lastShown: -300, lastBoostShown: -599.5 }), 0.1).service.activeOffer;
    expect(early?.rewardKind).toBe('cash');
    expect(early!.rewardCash).toBeGreaterThan(0);
    const exact = step(base({ lastShown: -300, lastBoostShown: -600 }), 0.1).service.activeOffer;
    expect(exact?.rewardKind).toBe('income_boost_x2');
  });

  test('first eligible visit is x2: zero cash, 600 s, pacing stored separately', () => {
    const s = step(base(), 0.1);
    const o = s.service.activeOffer!;
    expect(o.rewardKind).toBe('income_boost_x2');
    expect(o.boostSec).toBe(600);
    expect(o.rewardCash).toBe(0);
    expect(o.expiresAtSec - o.spawnedAtSec).toBe(25);
    expect(s.service.offerPacing.lastBoostShownAtSec).toBe(o.spawnedAtSec);
    expect(s.service.offerPacing.lastShownAtSec).toBe(o.spawnedAtSec);
    expect(s.service.offerPacing.sessionShows).toBe(1);
    expect(s.service.offerPacing.dailyShows).toBe(1);
    const shown = s.pendingAnalytics.filter((e) => e.name === 'offer_man_shown');
    expect(shown).toHaveLength(1);
    const view = selectRoomView(s).offerMan!;
    expect(view.rewardKind).toBe('income_boost_x2');
    expect(view.boostSec).toBe(600);
    expect(view.rewardCash).toBe(0);
  });

  test('cash visitor between x2 visits pays floor(90 R) and does not touch lastBoostShownAtSec', () => {
    const s = step(base({ lastShown: -300, lastBoostShown: -300 }), 0.1);
    const o = s.service.activeOffer!;
    expect(o.rewardKind).toBe('cash');
    expect(o.boostSec).toBeUndefined();
    expect(s.service.offerPacing.lastBoostShownAtSec).toBe(-300);
    expect(s.service.offerPacing.lastShownAtSec).toBeCloseTo(0.0, 6);
  });

  test('an active timed boost turns the visitor into cash even on the first eligible display', () => {
    const s = step(base({ adBoostEndsAt: NOW + 3_600_000 }), 0.1);
    expect(s.service.activeOffer?.rewardKind).toBe('cash');
    expect(s.service.offerPacing.lastBoostShownAtSec).toBeNull();
  });

  test('ad not ready (and no Remove Ads): no visitor, no counters, no sequence use', () => {
    const s0 = base({ adReady: false });
    const s = step(s0, 5);
    expect(s.service.activeOffer).toBeNull();
    expect(s.service.offerPacing.sessionShows).toBe(0);
    expect(s.service.offerPacing.dailyShows).toBe(0);
    expect(s.service.offerPacing.lastShownAtSec).toBeNull();
    expect(s.service.nextOfferSeq).toBe(1);
    expect(step(base({ adReady: false, removeAds: true }), 0.1).service.activeOffer).not.toBeNull();
  });

  test('zero cash on a non-x2 slot never fakes a display', () => {
    const s0 = base({ lastShown: -300, lastBoostShown: -100, levels: [0, 0, 0, 0, 0, 0] });
    const s = step(s0, 0.1);
    const o = s.service.activeOffer;
    if (o) expect(o.rewardCash).toBeGreaterThan(0);
    else {
      expect(s.service.offerPacing.sessionShows).toBe(0);
      expect(s.service.nextOfferSeq).toBe(1);
    }
  });

  test('session cap 3 and daily cap 6; daily rolls only forward at midnight, never on a backwards clock', () => {
    expect(step(base({ sessionShows: 3 }), 1).service.activeOffer).toBeNull();
    expect(step(base({ dailyShows: 6 }), 1).service.activeOffer).toBeNull();
    const yesterday = toCalendarDate(NOW - 86_400_000);
    const rolled = step(base({ dailyShows: 6, dailyDate: yesterday }), 0.1);
    expect(rolled.service.activeOffer).not.toBeNull();
    expect(rolled.service.offerPacing.dailyDate).toBe(toCalendarDate(NOW));
    expect(rolled.service.offerPacing.dailyShows).toBe(1);
    const tomorrow = toCalendarDate(NOW + 86_400_000);
    const backwards = step(base({ dailyShows: 6, dailyDate: tomorrow }), 1);
    expect(backwards.service.activeOffer).toBeNull();
    expect(backwards.service.offerPacing.dailyDate).toBe(tomorrow);
    expect(backwards.service.offerPacing.dailyShows).toBe(6);
  });

  test('midnight inside a tick: daily cap resets at the exact crossing', () => {
    const midnight = Math.floor(NOW / 86_400_000) * 86_400_000 + 86_400_000;
    const s0 = base({ dailyShows: 6, dailyDate: toCalendarDate(NOW) });
    const start = midnight - 500;
    const s = stepService({ ...s0, lastActiveAt: start }, 1, start, start + 1000);
    expect(s.service.offerPacing.dailyDate).toBe(toCalendarDate(midnight));
    expect(s.service.activeOffer).not.toBeNull();
  });
});

describe('visitor begin / cancel / claim', () => {
  test('tappable window: begin at 22.9 s ok, at 23 s refused; view tappable flag matches', () => {
    expect(beginOfferAdPure(withOffer({}, {}, 22.9), 'offer_1', NOW).result.ok).toBe(true);
    const late = beginOfferAdPure(withOffer({}, {}, OFFER_TAPPABLE_SEC), 'offer_1', NOW);
    expect(late.result).toEqual({ ok: false, reason: 'offer_expired' });
    expect(late.nextState.service.activeOffer?.watching).toBe(false);
    expect(selectRoomView(withOffer({}, {}, 22.9)).offerMan!.tappable).toBe(true);
    expect(selectRoomView(withOffer({}, {}, 23)).offerMan!.tappable).toBe(false);
    expect(selectRoomView(withOffer({}, {}, 23)).offerMan!.phase).toBe('leaving');
    expect(selectRoomView(withOffer({}, {}, 24.9)).offerMan!.phase).toBe('leaving');
    expect(selectRoomView(withOffer({ watching: true }, {}, 10)).offerMan!.tappable).toBe(false);
  });

  test('begin: mismatch, not-ready ad, active boost; double begin is idempotent', () => {
    expect(beginOfferAdPure(withOffer(), 'offer_9', NOW).result.reason).toBe('offer_mismatch');
    expect(beginOfferAdPure(withOffer({}, { offerAdReady: false }), 'offer_1', NOW).result.reason).toBe('ad_not_ready');
    expect(beginOfferAdPure(withOffer({}, { offerAdReady: false, removeAds: true }), 'offer_1', NOW).result.ok).toBe(true);
    expect(beginOfferAdPure(withOffer({}, { adBoostEndsAt: NOW + 5_000 }), 'offer_1', NOW).result.reason).toBe('boost_active');
    // a cash visitor is still allowed while a boost runs
    expect(
      beginOfferAdPure(withOffer({ rewardKind: 'cash', rewardCash: 50, boostSec: undefined }, { adBoostEndsAt: NOW + 5_000 }), 'offer_1', NOW).result.ok,
    ).toBe(true);
    const once = beginOfferAdPure(withOffer(), 'offer_1', NOW);
    const twice = beginOfferAdPure(once.nextState, 'offer_1', NOW);
    expect(twice.result.ok).toBe(true);
    expect(twice.nextState).toBe(once.nextState);
    expect(twice.nextState.pendingAnalytics.filter((e) => e.name === 'offer_man_accepted')).toHaveLength(1);
  });

  test('x2 claim: one mutation = 600 real seconds, claimed id and one event; no cash', () => {
    const started = beginOfferAdPure(withOffer(), 'offer_1', NOW).nextState;
    const late = { ...started, service: { ...started.service, activeTimeSec: 40 } }; // watching survives expiry
    const { nextState, result } = claimOfferPure(late, 'offer_1', NOW);
    expect(result).toEqual({ ok: true, offerId: 'offer_1', addedBoostSec: 600, boostEndsAt: NOW + 600_000 });
    expect(nextState.adBoostEndsAt).toBe(NOW + 600_000);
    expect(nextState.cash).toBe(late.cash);
    expect(nextState.lifetimeCash).toBe(late.lifetimeCash);
    expect(nextState.service.activeOffer).toBeNull();
    expect(nextState.service.offerPacing.claimedOfferIds).toContain('offer_1');
    expect(nextState.pendingAnalytics.filter((e) => e.name === 'offer_man_claimed')).toHaveLength(1);
    const again = claimOfferPure(nextState, 'offer_1', NOW);
    expect(again.result.reason).toBe('already_claimed');
    expect(again.nextState).toBe(nextState);
  });

  test('claim requires a started, matching visit; cancel pays nothing', () => {
    const s = withOffer();
    expect(claimOfferPure(s, 'offer_1', NOW).result.reason).toBe('offer_not_started');
    expect(claimOfferPure(s, 'offer_1', NOW).nextState).toBe(s);
    expect(claimOfferPure(s, 'offer_2', NOW).result.reason).toBe('offer_mismatch');
    const started = beginOfferAdPure(s, 'offer_1', NOW).nextState;
    const cancelled = cancelOfferAdPure(started, 'offer_1').nextState;
    expect(cancelled.service.activeOffer?.watching).toBe(false);
    expect(cancelled.adBoostEndsAt).toBe(0);
    expect(claimOfferPure(cancelled, 'offer_1', NOW).result.reason).toBe('offer_not_started');
    // cancel after the visit window closed removes the visitor
    const expired = cancelOfferAdPure({ ...started, service: { ...started.service, activeTimeSec: 26 } }, 'offer_1');
    expect(expired.nextState.service.activeOffer).toBeNull();
    // dismiss never pays
    const d = dismissOfferPure(s, 'offer_1');
    expect(d.nextState.adBoostEndsAt).toBe(0);
    expect(d.nextState.service.activeOffer).toBeNull();
  });

  test('never stacks, shortens or replaces an active boost; claim refused without mutation', () => {
    const started = beginOfferAdPure(withOffer(), 'offer_1', NOW).nextState;
    const longBoost = NOW + 4 * 3_600_000;
    const s = { ...started, adBoostEndsAt: longBoost };
    const r = claimOfferPure(s, 'offer_1', NOW);
    expect(r.result.reason).toBe('boost_active');
    expect(r.nextState).toBe(s);
    expect(r.nextState.adBoostEndsAt).toBe(longBoost);
  });

  test('backwards wall clock cannot shorten the grant: uses max(now, lastActiveAt)', () => {
    const started = beginOfferAdPure(withOffer({}, { lastActiveAt: NOW }), 'offer_1', NOW).nextState;
    const r = claimOfferPure(started, 'offer_1', NOW - 10_000_000);
    expect(r.result.boostEndsAt).toBe(NOW + 600_000);
  });

  test('cash and x2 are exclusive per id; legacy offer without kind pays cash and reads as cash', () => {
    const legacy = withOffer({ rewardKind: undefined, boostSec: undefined, rewardCash: 500, watching: true });
    expect(selectRoomView(legacy).offerMan!.rewardKind).toBe('cash');
    const c = claimOfferPure(legacy, 'offer_1', NOW);
    expect(c.result).toEqual({ ok: true, offerId: 'offer_1', cashAwarded: 500 });
    expect(c.nextState.cash).toBe(legacy.cash + 500);
    expect(c.nextState.adBoostEndsAt).toBe(legacy.adBoostEndsAt);
    // malformed x2 record carrying cash still pays no cash
    const odd = withOffer({ rewardCash: 999, watching: true });
    const o = claimOfferPure(odd, 'offer_1', NOW);
    expect(o.nextState.cash).toBe(odd.cash);
    expect(o.result.addedBoostSec).toBe(600);
  });

  test('boost does not change service speed; deliveries stay identical with and without boost cash aside', () => {
    const a = base();
    const b = { ...base(), adBoostEndsAt: NOW + 3_600_000 };
    const ra = step(step(a, 30), 30);
    const rb = step(step(b, 30), 30);
    expect(rb.totalDeliveries).toBe(ra.totalDeliveries);
    expect(rb.cash).toBeGreaterThan(ra.cash);
  });
});

describe('boost economics and persistence', () => {
  test('visitor grant is 600 s; 28 800 s shared ceiling still caps getBoostAddableSec', () => {
    expect(getBoostAddableSec({ adBoostEndsAt: 0 }, NOW)).toBe(600);
    expect(getBoostAddableSec({ adBoostEndsAt: NOW + 28_700_000 }, NOW)).toBe(100);
    expect(getBoostAddableSec({ adBoostEndsAt: NOW + 28_800_000 }, NOW)).toBe(0);
  });

  test('offline overlap: only the 600 s boost window doubles the gap', () => {
    const s0 = base();
    const started = beginOfferAdPure(withOffer({}, { lastActiveAt: NOW, serviceStarted: true } as Partial<GameState>), 'offer_1', NOW).nextState;
    void s0;
    const granted = claimOfferPure(started, 'offer_1', NOW).nextState;
    const plain = { ...granted, adBoostEndsAt: 0 };
    const gapMs = 1_800_000;
    const withBoost = calculateOfflineEarnings({ ...granted, lastActiveAt: NOW }, NOW + gapMs)!;
    const without = calculateOfflineEarnings({ ...plain, lastActiveAt: NOW }, NOW + gapMs)!;
    // 600 s of 1 800 s are doubled => 1.333x base
    expect(withBoost.baseEarned / without.baseEarned).toBeCloseTo(1 + 600 / 1800, 2);
  });

  test('reload: legacy cash offer and zero-cash x2 offer survive; watching is cleared; pacing field defaults to null', () => {
    const cashSave = JSON.parse(JSON.stringify(withOffer({ rewardKind: undefined, boostSec: undefined, rewardCash: 750, watching: true })));
    delete cashSave.service.offerPacing.lastBoostShownAtSec;
    const c = sanitizeGameState(cashSave, NOW);
    expect(c.service.activeOffer?.rewardCash).toBe(750);
    expect(c.service.activeOffer?.rewardKind ?? 'cash').toBe('cash');
    expect(c.service.activeOffer?.watching).toBe(false);
    expect(c.service.offerPacing.lastBoostShownAtSec).toBeNull();

    const boostSave = JSON.parse(JSON.stringify(withOffer({ watching: true })));
    const b = sanitizeGameState(boostSave, NOW);
    expect(b.service.activeOffer).toMatchObject({ offerId: 'offer_1', rewardKind: 'income_boost_x2', boostSec: 600, rewardCash: 0, watching: false });
    expect(validateV3State(b).valid).toBe(true);
    // 0 cash without an x2 kind is still dropped
    const dead = JSON.parse(JSON.stringify(withOffer({ rewardKind: undefined, boostSec: undefined, rewardCash: 0 })));
    expect(sanitizeGameState(dead, NOW).service.activeOffer).toBeNull();
    // forced close: disk copy never carries watching
    const disk = stripTransientFieldsForDisk(withOffer({ watching: true }));
    expect(disk.service.activeOffer?.watching).toBe(false);
  });

  test('city travel and reload keep pacing: session/daily counters and both timestamps survive', () => {
    const s0 = base({ lastShown: 10, lastBoostShown: 4, sessionShows: 2, dailyShows: 5 });
    const ready = { ...s0, recipes: s0.recipes.map((r) => ({ ...r, level: 25 })) as unknown as GameState['recipes'] };
    const t = travelToNextCityPure(ready, NOW, FULL_CONTENT_CONFIG);
    expect(t.result.ok).toBe(true);
    const pace = t.nextState.service.offerPacing;
    expect(pace.lastShownAtSec).toBe(10);
    expect(pace.lastBoostShownAtSec).toBe(4);
    expect(pace.sessionShows).toBe(2);
    expect(pace.dailyShows).toBe(5);
    const reloaded = sanitizeGameState(JSON.parse(JSON.stringify(t.nextState)), NOW);
    expect(reloaded.service.offerPacing).toMatchObject({ lastShownAtSec: 10, lastBoostShownAtSec: 4, dailyShows: 5 });
  });
});

describe('balance simulation: ads group', () => {
  test('visits are split between x2 windows and cash; not every visit counts as cash', () => {
    const r = runBalanceSim({ strategy: 'payback', group: 'ads', interaction: false, seed: 1 });
    expect(r.deadlock).toBe(false);
    expect(r.visitorBoostVisits).toBeGreaterThan(0);
    expect(r.visitorCashVisits).toBeGreaterThan(0);
    const c = runBalanceSim({ strategy: 'payback', group: 'continuous', interaction: false, seed: 1 });
    expect(c.visitorBoostVisits + c.visitorCashVisits).toBe(0);
    // ads help, but x2 only during 600 s windows (never a blanket x2)
    expect(r.totalActiveSec).toBeLessThan(c.totalActiveSec);
    expect(r.totalActiveSec).toBeGreaterThan(c.totalActiveSec / 2);
  });
});

describe('visible-only visitor production (Sonnet-4)', () => {
  const hidden = { offerVisible: false };
  /** Like the tick: advances active play time with the step. */
  const adv = (s: GameState, dt: number, o?: StepOptions): GameState => {
    const n = stepService(s, dt, s.lastActiveAt, s.lastActiveAt + dt * 1000, o);
    return { ...n, totalPlayTimeSec: s.totalPlayTimeSec + dt, lastActiveAt: s.lastActiveAt + dt * 1000 };
  };

  test('hidden: no spawn, no quota, no counters, no event; id sequence untouched', () => {
    let s = base({ playTime: 200, deliveries: 10 });
    const ev0 = s.pendingAnalytics.length;
    s = stepService(s, 60, s.lastActiveAt, s.lastActiveAt + 60_000, hidden);
    expect(s.service.activeOffer).toBeNull();
    expect(s.service.offerPacing).toMatchObject({ sessionShows: 0, dailyShows: 0, lastShownAtSec: null, lastBoostShownAtSec: null });
    expect(s.service.nextOfferSeq).toBe(1);
    expect(s.pendingAnalytics.filter((e) => e.name === 'offer_man_shown').length).toBe(0);
    expect(s.pendingAnalytics.length).toBeGreaterThanOrEqual(ev0);
  });

  test('undefined options is closed too (fail-closed default)', () => {
    const s0 = base({ playTime: 200, deliveries: 10 });
    const s = rawStepService(s0, 5, s0.lastActiveAt, s0.lastActiveAt + 5000);
    expect(s.service.activeOffer).toBeNull();
    expect(s.service.nextOfferSeq).toBe(1);
  });

  test('89 s -> world tab for 26 s -> return: first visit appears on return and its 25 s starts then', () => {
    let s = base({ playTime: 89, deliveries: 10 });
    s = adv(s, 0.5);
    expect(s.service.activeOffer).toBeNull();
    s = adv(s, 26, hidden);
    expect(s.service.activeOffer).toBeNull();
    expect(s.service.offerPacing.sessionShows).toBe(0);
    const back = s.service.activeTimeSec;
    s = adv(s, 0.1);
    const o = s.service.activeOffer!;
    expect(o).not.toBeNull();
    expect(o.spawnedAtSec).toBeCloseTo(back, 6);
    expect(o.expiresAtSec - o.spawnedAtSec).toBe(25);
    expect(s.service.offerPacing.sessionShows).toBe(1);
  });

  test('an already shown visitor keeps counting while hidden and then leaves without payout', () => {
    let s = stepService(base({ playTime: 90, deliveries: 10 }), 1, NOW, NOW + 1000);
    expect(s.service.activeOffer).not.toBeNull();
    s = stepService(s, 30, s.lastActiveAt, s.lastActiveAt + 30_000, hidden);
    expect(s.service.activeOffer).toBeNull();
    expect(s.service.offerPacing.claimedOfferIds).toHaveLength(0);
  });

  test('visible schedule: 90 / 390 / 690 active seconds (gap 300), x2 only on the first and 600 s later', () => {
    let s = base({ playTime: 0, deliveries: 10 });
    const shows: { t: number; kind?: string }[] = [];
    let seen = '';
    for (let i = 0; i < 7_500; i++) {
      s = adv(s, 0.1);
      const o = s.service.activeOffer;
      if (o && o.offerId !== seen) {
        seen = o.offerId;
        shows.push({ t: Math.round(o.spawnedAtSec), kind: o.rewardKind });
      }
      if (o && !o.watching && s.service.activeTimeSec > o.spawnedAtSec + 1) {
        s = { ...s, service: { ...s.service, activeOffer: null } }; // "Geç"
      }
    }
    expect(shows.map((x) => x.t)).toEqual([90, 390, 690]);
    expect(shows.map((x) => x.kind)).toEqual(['income_boost_x2', 'cash', 'income_boost_x2']);
  });

  test('offer id sequence and history survive city travel; claimed ids are skipped; stale callbacks cannot pay', () => {
    const s0 = base({ playTime: 200, deliveries: 10 });
    let s = stepService(s0, 1, NOW, NOW + 1000);
    expect(s.service.activeOffer!.offerId).toBe('offer_1');
    const b = beginOfferAdPure(s, 'offer_1', s.lastActiveAt);
    const c = claimOfferPure(b.nextState, 'offer_1', s.lastActiveAt);
    expect(c.result.ok).toBe(true);
    const ready = { ...c.nextState, recipes: c.nextState.recipes.map((r) => ({ ...r, level: 25 })) as unknown as GameState['recipes'] };
    const t = travelToNextCityPure(ready, NOW, FULL_CONTENT_CONFIG).nextState;
    expect(t.service.nextOfferSeq).toBe(ready.service.nextOfferSeq);
    expect(t.service.nextOfferSeq).toBeGreaterThanOrEqual(2);
    // legacy save whose counter was reset to 1 still never reuses a claimed id
    const legacy = { ...t, service: { ...t.service, nextOfferSeq: 1 } };
    const n = stepService(
      { ...legacy, service: { ...legacy.service, offerPacing: { ...legacy.service.offerPacing, lastShownAtSec: null, lastBoostShownAtSec: null, sessionShows: 0 } }, totalDeliveries: 10 },
      1, NOW, NOW + 1000,
    ).service.activeOffer;
    expect(n?.offerId).toBe('offer_2');
    // stale callback for the old id
    expect(claimOfferPure(t, 'offer_1', NOW).result).toMatchObject({ ok: false });
    expect(beginOfferAdPure(t, 'offer_1', NOW).result.ok).toBe(false);
  });
});
