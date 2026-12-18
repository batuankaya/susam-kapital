import { UPGRADES } from '../../config/upgrades';
import { getRecipeEffectiveValue, getAggregateBonuses } from '../economy';
import { appendOutboxEvent, migrateV2RawToV3, sanitizeM1State, validateV3State } from '../migrate';
import { sanitizeGameState } from '../sanitize';
import { selectRoomView } from '../selectors';

const NOW = 1_700_000_000_000;
const IDS = ['simit', 'cay', 'doner', 'lahmacun', 'baklava', 'kafe'] as const;

function v2Save(cityIndex: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const businesses: Record<string, unknown> = {};
  IDS.forEach((id, i) => {
    businesses[id] = { id, level: i <= cityIndex ? 25 + i * 10 : i === cityIndex + 1 ? 12 : 0, managerHired: i < 3, isProducing: true, progressMs: 0 };
  });
  return {
    version: 2, cityIndex, totalPrestiges: cityIndex, claimedFame: 4, cash: 123456.75, runLifetimeCash: 5e6, lifetimeCash: 9e7,
    diamonds: 77, businesses, purchasedUpgrades: { [UPGRADES[0].id]: true }, fameOfflineCapUnlocked: cityIndex > 0,
    permanentX2: true, lastActiveAt: NOW - 3 * 3600_000, lastWallClockAt: NOW - 3 * 3600_000, firstLaunchAt: NOW - 86400_000,
    totalPlayTimeSec: 5000, pendingAnalytics: [{ id: 'old_ev', name: 'x', props: {} }], claimedOfflineIds: ['old_claim'],
    processedTransactionIds: ['tx_old'], quests: { currentQuestIndex: 3, completedQuestIds: ['q1'], reachedQuestIds: ['q1', 'q2'], repeatablePrestigeRewardsClaimed: 0, totalTaps: 50 },
    ...extra,
  };
}

describe('v2 -> v3 migration (M1)', () => {
  test.each([0, 1, 2, 3, 4, 5])('city %i: double migration gives the same result; v3 validates', (c) => {
    const raw = v2Save(c);
    const a = migrateV2RawToV3(raw, NOW);
    const b = migrateV2RawToV3(JSON.parse(JSON.stringify(raw)), NOW);
    expect(b).toEqual(a);
    expect(validateV3State(a).valid).toBe(true);
    expect(a.cityIndex).toBe(c);
    expect(a.version).toBe(3);
    // migrating the already migrated v3 state again is a no-op
    const again = sanitizeGameState(JSON.parse(JSON.stringify(a)), NOW + 5);
    expect(again.recipes).toEqual(a.recipes);
    expect(again.mastery).toEqual(a.mastery);
    expect(again.collection).toEqual(a.collection);
    expect(again.cash).toBe(a.cash);
    expect(again.diamonds).toBe(a.diamonds);
    expect(again.pendingOffline).toEqual(a.pendingOffline);
    expect(sanitizeGameState(raw, NOW)).toEqual(a);
  });

  test('levels cut at 25 with refunds computed first; open slots kept; floors from earlier slots; fame frozen; progress kept', () => {
    const raw = v2Save(2);
    const s = migrateV2RawToV3(raw, NOW);
    expect(Math.max(...s.recipes.map((r) => r.level))).toBeLessThanOrEqual(25);
    expect(s.recipes[0].level).toBe(25);
    expect(s.recipes[0].valueFloor).toBe(0);
    expect(s.recipes[1].valueFloor).toBeGreaterThan(0);
    expect(s.cash).toBeGreaterThan(123_456);
    expect(s.diamonds).toBe(77);
    expect(s.claimedFame).toBe(4);
    expect(getAggregateBonuses(s).legacyFameMult).toBeCloseTo(1.6, 10);
    expect(s.permanentX2).toBe(true);
    expect(s.pendingAnalytics.some((e) => e.id === 'old_ev')).toBe(true);
    expect(s.pendingAnalytics.some((e) => e.name === 'migration_v2_to_v3_completed')).toBe(true);
    expect(s.claimedOfflineIds).toContain('old_claim');
    expect(s.processedTransactionIds).toContain('tx_old');
    expect(s.quests.completedQuestIds).toContain('q1');
    expect(s.lifetimeCash).toBeGreaterThanOrEqual(9e7);
    s.recipes.forEach((r) => expect(getRecipeEffectiveValue(r)).toBeGreaterThanOrEqual(0));
  });

  test('managers convert to waiter/chef/table in sequence; time warp unlocked; first-travel +2h not added twice', () => {
    const s = migrateV2RawToV3(v2Save(1), NOW);
    expect(s.service.waitersOwned).toBe(2);
    expect(s.service.chefsOwned).toBe(2);
    expect(s.service.tablesOwned).toBe(2);
    expect(s.timeWarpUnlocked).toBe(true);
    expect(s.firstTravelCapGranted).toBe(true);
    expect(s.offlineCapSec).toBe(14_400);
  });

  test('mastery: 6 per previous travel + 1 per full current stand, max 36; no retroactive crates', () => {
    const s = migrateV2RawToV3(v2Save(3), NOW);
    expect(s.mastery.totalPointsEarned).toBeLessThanOrEqual(36);
    expect(s.mastery.totalPointsEarned).toBe(6 * 3 + s.recipes.filter((r) => r.level >= 25).length);
    expect(s.mastery.availablePoints).toBe(s.mastery.totalPointsEarned);
    expect(s.collection.copperKeys).toBe(0);
    expect(s.collection.ciniKeys).toBe(0);
    const maxed = migrateV2RawToV3(v2Save(5, { totalPrestiges: 9 }), NOW);
    expect(maxed.mastery.totalPointsEarned).toBeLessThanOrEqual(36);
  });

  test('forward-position legacy save is not reset or moved to Istanbul and opens with a shared fallback room', () => {
    const s = migrateV2RawToV3(v2Save(4), NOW);
    expect(s.cityIndex).toBe(4);
    expect(s.tour).toBe(1);
    const room = selectRoomView(s);
    expect(room.cityIndex).toBe(4);
    expect(room.roomTheme).toBe('shared_fallback');
    expect(room.usesFallbackRoom).toBe(true);
  });

  test('missing offline interval is closed once into one pending claim; clock going backwards never rewinds lastActiveAt', () => {
    const s = migrateV2RawToV3(v2Save(1), NOW);
    expect(s.pendingOffline).not.toBeNull();
    expect(s.lastActiveAt).toBe(NOW);
    const back = migrateV2RawToV3(v2Save(1, { lastActiveAt: NOW + 7200_000 }), NOW);
    expect(back.lastActiveAt).toBe(NOW + 7200_000);
    const twice = sanitizeGameState(JSON.parse(JSON.stringify(s)), NOW + 3600_000);
    expect(twice.pendingOffline).toEqual(s.pendingOffline);
  });

  test('pending claimId, claimed ids and in-flight pending offline survive unchanged', () => {
    const pending = { claimId: 'keep_me', elapsedSec: 7000, creditedSec: 7000, capSec: 7200, wasCapped: false, baseEarned: 500, adBonusCash: 500, calculatedAt: NOW - 60_000, adDoubledAvailable: true };
    const s = migrateV2RawToV3(v2Save(0, { pendingOffline: pending, lastActiveAt: NOW - 1000 }), NOW);
    expect(s.pendingOffline?.claimId).toBe('keep_me');
    expect(s.pendingOffline?.baseEarned).toBe(500);
  });

  test('garbage input never throws and yields a valid v3', () => {
    for (const bad of [null, undefined, 5, 'x', [], { version: 'a', businesses: 7, cash: -1 }, { cityIndex: 99, cash: NaN }]) {
      const s = sanitizeGameState(bad, NOW);
      expect(validateV3State(s).valid).toBe(true);
    }
  });
});

describe('M1 v4 outbox and ledger sanitation', () => {
  test('migration keeps the oldest event when the outbox is full; refusals past the hard cap are reported', () => {
    const full = Array.from({ length: 100 }, (_, i) => ({ id: `e${i}`, name: 'x', props: {} }));
    const s = migrateV2RawToV3(v2Save(2, { pendingAnalytics: full }), NOW);
    expect(s.pendingAnalytics[0].id).toBe('e0');
    expect(s.pendingAnalytics.some((e) => e.name === 'migration_v2_to_v3_completed')).toBe(true);
    let list = full;
    let dropped = 0;
    for (let i = 0; i < 150; i++) {
      const r = appendOutboxEvent(list, { id: `n${i}`, name: 'y', props: {} }, true);
      list = r.list;
      dropped += r.dropped;
    }
    expect(list[0].id).toBe('e0');
    expect(list).toHaveLength(200);
    expect(dropped).toBe(50);
  });

  test('m1 block is idempotent and defaults safely', () => {
    expect(sanitizeM1State(undefined).txLog).toEqual([]);
    const m = sanitizeM1State({ txLog: [{ id: 'a', kind: 'crate', eventIds: ['e'], atSec: 1, cashDelta: -5, diamondDelta: 0 }, { id: 'a' }], offerQueue: [{ offerId: 'o', seq: 4, queuedAtSec: 2 }] });
    expect(m.txLog).toHaveLength(1);
    expect(m.offerQueueSeq).toBe(5);
    expect(sanitizeM1State(JSON.parse(JSON.stringify(m)))).toEqual(m);
    const a = migrateV2RawToV3(v2Save(4), NOW);
    expect(sanitizeGameState(JSON.parse(JSON.stringify(a)), NOW).m1).toEqual(a.m1);
  });
});
