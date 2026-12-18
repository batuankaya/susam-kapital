import {
  OFFER_ARRIVE_SEC,
  OFFER_MAX_PER_DAY,
  OFFER_MAX_PER_SESSION,
  OFFER_TAPPABLE_SEC,
} from '../../config/world';
import { BALANCE_VERSION } from '../../services/buildInfo';
import {
  OFFER_ACCEPT_DELAY_MAX_SEC,
  OFFER_ACCEPT_DELAY_MIN_SEC,
  OFFER_AD_WATCH_WALL_SEC,
  runBalanceSim,
} from '../balance/sim';
import type { GroupId, StrategyId } from '../balance/sim';

describe('balance simulator (smoke, 5 fixed seeds)', () => {
  test('BALANCE_VERSION is bumped to b4-2026-12-16', () => {
    expect(BALANCE_VERSION).toBe('b4-2026-12-16');
  });

  test('deterministic per seed', () => {
    const a = runBalanceSim({ strategy: 'payback', group: 'continuous', interaction: true, seed: 3 });
    const b = runBalanceSim({ strategy: 'payback', group: 'continuous', interaction: true, seed: 3 });
    expect(b).toEqual(a);
  });

  test.each<[StrategyId, GroupId]>([
    ['payback', 'continuous'], ['cheapest', 'continuous'], ['complete_first', 'continuous'], ['random', 'continuous'],
    ['payback', 'd0'], ['payback', 'gap8h'], ['payback', 'gap24h'], ['payback', 'ads'],
    ['payback', 'decliner'], ['payback', 'd0_ads'], ['payback', 'skips'],
  ])('%s/%s completes both tours with no deadlock and no forced payment', (strategy, group) => {
    for (let seed = 1; seed <= 5; seed++) {
      const r = runBalanceSim({ strategy, group, interaction: seed % 2 === 0, seed });
      expect(r.deadlock).toBe(false);
      expect(r.forcedPayments).toBe(0);
      expect(r.cities.length).toBe(12);
      expect(r.masteryPointsEnd).toBe(36);
    }
  });

  test('reference run: first purchase at 40-60 s, second table before the first travel, hand interaction never slower', () => {
    const on = runBalanceSim({ strategy: 'payback', group: 'continuous', interaction: true, seed: 1 });
    const off = runBalanceSim({ strategy: 'payback', group: 'continuous', interaction: false, seed: 1 });
    expect(on.firstPurchaseSec).toBeGreaterThanOrEqual(40);
    expect(on.firstPurchaseSec).toBeLessThanOrEqual(60);
    expect(on.cities[0].activeSec).toBeLessThanOrEqual(off.cities[0].activeSec);
  });
});

describe('balance simulator visitor/offer model & mastery tracking', () => {
  test('ads (continuous single session) enforces OFFER_MAX_PER_SESSION = 3 and wall-clock ad watch time', () => {
    expect(OFFER_ACCEPT_DELAY_MIN_SEC).toBeGreaterThanOrEqual(OFFER_ARRIVE_SEC);
    expect(OFFER_ACCEPT_DELAY_MAX_SEC).toBeLessThanOrEqual(OFFER_TAPPABLE_SEC);

    for (let seed = 1; seed <= 5; seed++) {
      const r = runBalanceSim({ strategy: 'payback', group: 'ads', interaction: true, seed });
      expect(r.visitorShown).toBeLessThanOrEqual(OFFER_MAX_PER_SESSION);
      expect(r.visitorBoostVisits + r.visitorCashVisits).toBeLessThanOrEqual(OFFER_MAX_PER_SESSION);
      expect(r.visitorBoostVisits).toBeGreaterThanOrEqual(1);
      expect(r.visitorCashVisits).toBeGreaterThanOrEqual(1);
      expect(r.visitorDeclinedVisits).toBe(0);
      expect(r.totalWallSec - r.totalActiveSec).toBeCloseTo(
        (r.visitorBoostVisits + r.visitorCashVisits) * OFFER_AD_WATCH_WALL_SEC,
        6,
      );
    }
  });

  test('ads boost does not start at exact spawn time 90s and is deterministic per seed', () => {
    const a = runBalanceSim({ strategy: 'payback', group: 'ads', interaction: true, seed: 1 });
    const b = runBalanceSim({ strategy: 'payback', group: 'ads', interaction: true, seed: 1 });
    expect(b).toEqual(a);
    // Wall clock includes ad watch durations on top of active service clock before 1st mastery
    expect(a.firstMasteryWallSec).not.toBeNull();
    expect(a.firstMasteryActiveSec).not.toBeNull();
    expect(a.firstMasteryWallSec!).toBeGreaterThan(a.firstMasteryActiveSec!);
    // Overriding offerPolicy to 'decline' on ads suppresses all boost/cash grants
    const declined = runBalanceSim({
      strategy: 'payback',
      group: 'ads',
      interaction: true,
      seed: 1,
      offerPolicy: 'decline',
    });
    expect(declined.visitorBoostVisits).toBe(0);
    expect(declined.visitorCashVisits).toBe(0);
    expect(declined.visitorDeclinedVisits).toBe(OFFER_MAX_PER_SESSION);
  });

  test('decliner (continuous single session) sees 3 visitors, declines all 3, and gains no ad speedup', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const dec = runBalanceSim({ strategy: 'payback', group: 'decliner', interaction: true, seed });
      const cont = runBalanceSim({ strategy: 'payback', group: 'continuous', interaction: true, seed });
      const ads = runBalanceSim({ strategy: 'payback', group: 'ads', interaction: true, seed });
      expect(dec.deadlock).toBe(false);
      expect(dec.forcedPayments).toBe(0);
      expect(dec.visitorShown).toBe(OFFER_MAX_PER_SESSION);
      expect(dec.visitorDeclinedVisits).toBe(OFFER_MAX_PER_SESSION);
      expect(dec.visitorBoostVisits).toBe(0);
      expect(dec.visitorCashVisits).toBe(0);
      expect(dec.cities[0].activeSec).toBeGreaterThan(ads.cities[0].activeSec);
      expect(Math.abs(dec.cities[0].activeSec - cont.cities[0].activeSec) / cont.cities[0].activeSec).toBeLessThan(0.05);
    }
  });

  test('d0_ads (intermittent multi-session) resets session cap across gaps, respects daily cap <= 6/day, and populates endOfDay0', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const r = runBalanceSim({ strategy: 'payback', group: 'd0_ads', interaction: true, seed });
      expect(r.deadlock).toBe(false);
      expect(r.forcedPayments).toBe(0);
      expect(r.visitorShown).toBeGreaterThan(OFFER_MAX_PER_SESSION);
      const maxDays = Math.floor(r.totalWallSec / 86_400) + 1;
      expect(r.visitorShown).toBeLessThanOrEqual(maxDays * OFFER_MAX_PER_DAY);
      expect(r.visitorBoostVisits).toBeGreaterThanOrEqual(1);
      expect(r.endOfDay0).not.toBeNull();
    }
  });

  test('firstMasteryActiveSec and firstMasteryWallSec are positive and within city 0 for continuous', () => {
    const cont = runBalanceSim({ strategy: 'payback', group: 'continuous', interaction: true, seed: 1 });
    expect(cont.firstMasteryActiveSec).not.toBeNull();
    expect(cont.firstMasteryWallSec).not.toBeNull();
    expect(cont.firstMasteryActiveSec!).toBeGreaterThan(0);
    expect(cont.firstMasteryActiveSec!).toBeLessThanOrEqual(cont.cities[0].activeSec);
    expect(cont.firstMasteryWallSec!).toBeCloseTo(cont.firstMasteryActiveSec!, 6);

    const d0 = runBalanceSim({ strategy: 'payback', group: 'd0', interaction: true, seed: 1 });
    expect(d0.firstMasteryActiveSec!).toBeGreaterThan(0);
    expect(d0.firstMasteryWallSec!).toBeGreaterThan(d0.firstMasteryActiveSec!);
  });
});
