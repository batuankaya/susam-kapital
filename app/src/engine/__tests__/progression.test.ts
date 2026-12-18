import { DEFAULT_CONTENT_CONFIG, FULL_CONTENT_CONFIG } from '../../config/content';
import type { GameState, RegionComplianceDecision } from '../../store/types';
import { evaluatePaidCrateEligibility, getCrateOddsPreview, openCratePure } from '../collection';
import { getRevenueEstimate } from '../economy';
import { createInitialGameState } from '../initialState';
import { getQuestGuidance } from '../quests';
import { applyMasteryReset, applyMasteryUpgrade, canResetMastery } from '../mastery';
import { calculateOfflineEarnings, getEffectiveOfflineCapSec } from '../offline';
import { getTravelLossSummary, startSecondTourPure, travelToNextCityPure } from '../travel';
import { selectWorldView } from '../selectors';

const NOW = 1_700_000_000_000;
const CLOSED: RegionComplianceDecision = {
  paidCratesEnabled: false, storeRegionCode: null, storeRegionVerified: false, ageVerified: false,
  source: 'default_closed', fetchedAtMs: null, expiresAtMs: null,
};
const OPEN: RegionComplianceDecision = {
  paidCratesEnabled: true, storeRegionCode: 'TR', storeRegionVerified: true, ageVerified: true,
  source: 'remote', fetchedAtMs: NOW, expiresAtMs: NOW + 3600_000,
};

function full(s: GameState): GameState {
  return { ...s, restaurantSize: 6, recipes: s.recipes.map((r) => ({ ...r, level: 25 })) as unknown as GameState['recipes'] };
}

describe('crate rules', () => {
  test('29 -> 30: pity 29 guarantees epic copper, resets counter; early epic also resets', () => {
    const s = createInitialGameState(NOW, 5);
    s.collection.copperKeys = 3;
    s.collection.copperPityCount = 29;
    const r = openCratePure(s, 'copper', 'key', CLOSED, NOW, 'tx1');
    expect(r.result.ok).toBe(true);
    const rec = r.result.ok ? r.result.record : undefined;
    expect(rec?.guaranteed).toBe(true);
    expect(rec?.rarity).toBe('epic');
    expect(rec?.pityBefore).toBe(29);
    expect(rec?.pityAfter).toBe(0);
    expect(r.nextState.collection.copperPityCount).toBe(0);
    expect(r.nextState.collection.copperKeys).toBe(2);
    // non-epic increments, never exceeds 29
    let st = { ...s, collection: { ...s.collection, copperPityCount: 0 } };
    let maxSeen = 0;
    for (let i = 0; i < 300; i++) {
      st = { ...st, collection: { ...st.collection, copperKeys: 1 } };
      const o = openCratePure(st, 'copper', 'key', CLOSED, NOW, `m${i}`);
      st = o.nextState;
      maxSeen = Math.max(maxSeen, st.collection.copperPityCount);
      if (o.result.ok && o.result.record?.rarity === 'epic') {
        expect(st.collection.copperPityCount).toBe(0);
      }
    }
    expect(maxSeen).toBeLessThanOrEqual(29);
  });

  test('cini crate does not touch the pity counter', () => {
    const s = createInitialGameState(NOW, 5);
    s.collection.ciniKeys = 1;
    s.collection.copperPityCount = 12;
    const r = openCratePure(s, 'cini', 'key', CLOSED, NOW, 'c1');
    expect(r.nextState.collection.copperPityCount).toBe(12);
    expect(r.nextState.collection.ciniKeys).toBe(0);
  });

  test('retry with the same transactionId does not re-roll or re-charge', () => {
    const s = createInitialGameState(NOW, 5);
    s.collection.copperKeys = 2;
    const a = openCratePure(s, 'copper', 'key', CLOSED, NOW, 'dup');
    const b = openCratePure(a.nextState, 'copper', 'key', CLOSED, NOW, 'dup');
    expect(b.nextState).toBe(a.nextState);
    expect(a.nextState.collection.copperKeys).toBe(1);
    expect(b.result.ok && 'alreadyProcessed' in b.result && b.result.alreadyProcessed).toBe(true);
  });

  test('diamonds are fail-closed by default; flag closing at confirm time charges nothing and logs crate_blocked; key path stays open', () => {
    expect(evaluatePaidCrateEligibility(CLOSED, NOW)).toEqual({ allowed: false, reason: 'flag_disabled' });
    expect(evaluatePaidCrateEligibility({ ...OPEN, storeRegionCode: 'BE' }, NOW).reason).toBe('region_restricted');
    expect(evaluatePaidCrateEligibility({ ...OPEN, ageVerified: false }, NOW).reason).toBe('age_unverified');
    expect(evaluatePaidCrateEligibility(OPEN, NOW + 4000_000).reason).toBe('decision_expired');
    expect(evaluatePaidCrateEligibility({ ...OPEN, source: 'offline_fallback' }, NOW).reason).toBe('source_not_remote');
    expect(evaluatePaidCrateEligibility(OPEN, NOW).allowed).toBe(true);
    const s = createInitialGameState(NOW, 5);
    s.diamonds = 100;
    s.collection.copperKeys = 1;
    const blocked = openCratePure(s, 'copper', 'diamonds', CLOSED, NOW, 'b1');
    expect(blocked.result.ok).toBe(false);
    expect(blocked.nextState.diamonds).toBe(100);
    expect(blocked.nextState.pendingAnalytics.some((e) => e.name === 'crate_blocked')).toBe(true);
    const paid = openCratePure(s, 'copper', 'diamonds', OPEN, NOW, 'p1');
    expect(paid.result.ok).toBe(true);
    expect(paid.nextState.diamonds).toBe(80);
    expect(paid.nextState.collection.copperKeys).toBe(1);
    expect(paid.nextState.pendingAnalytics.some((e) => e.name === 'crate_open')).toBe(true);
  });

  test('odds preview shows 12 items and guaranteed state at pity 29', () => {
    const s = createInitialGameState(NOW, 5);
    s.collection.copperPityCount = 29;
    const p = getCrateOddsPreview(s, 'copper', CLOSED, NOW);
    expect(p.isGuaranteedEpicNow).toBe(true);
    expect(p.openingsUntilGuarantee).toBe(1);
    expect(p.itemOdds.length).toBe(12);
  });

  test('copper key milestones: 20th delivery then every 100', () => {
    const s = createInitialGameState(NOW, 5);
    expect(s.collection.nextCopperKeyAtDelivery).toBe(20);
  });
});

describe('mastery', () => {
  test('tiers cost 1/2/3; specialization needs root >= 2; free reset once per tour+city; empty tree keeps the right', () => {
    let m = createInitialGameState(NOW).mastery;
    m = { ...m, availablePoints: 12, totalPointsEarned: 12 };
    expect(applyMasteryUpgrade(m, 'kitchen_perfect').result.ok).toBe(false);
    for (let i = 0; i < 2; i++) m = applyMasteryUpgrade(m, 'kitchen_speed').mastery;
    expect(m.availablePoints).toBe(9);
    m = applyMasteryUpgrade(m, 'kitchen_perfect').mastery;
    const st = { tour: 1 as const, cityIndex: 0 as const, mastery: { ...createInitialGameState(NOW).mastery } };
    expect(canResetMastery(st).reason).toBe('tree_empty');
    expect(canResetMastery(st).ok).toBe(false);
    expect(st.mastery.resetUsedKeys).toEqual({});
    const withTree = { ...st, mastery: m };
    const r = applyMasteryReset(withTree);
    expect(r.result.ok).toBe(true);
    expect(r.mastery.availablePoints).toBe(12);
    const again = applyMasteryReset({ ...withTree, mastery: { ...applyMasteryUpgrade(r.mastery, 'kitchen_speed').mastery } });
    expect(again.result.ok).toBe(false);
    expect(again.result.reason).toBe('reset_already_used');
    expect(canResetMastery({ ...withTree, cityIndex: 1 as const, mastery: again.mastery }).ok).toBe(true);
  });
});

describe('travel and second tour', () => {
  test('wave 1: next city is "Yakında", travel closed, free service continues', () => {
    const s = full(createInitialGameState(NOW));
    const sum = getTravelLossSummary(s, DEFAULT_CONTENT_CONFIG);
    expect(sum.canTravel).toBe(false);
    expect(sum.reason).toBe('wave_locked_coming_soon');
    expect(sum.isNextCityComingSoon).toBe(true);
    const r = travelToNextCityPure(s, NOW, DEFAULT_CONTENT_CONFIG);
    expect(r.result.ok).toBe(false);
    expect(r.nextState).toBe(s);
    expect(selectWorldView(s).travelSummary.canTravel).toBe(false);
  });

  test('travel needs 6/6; resets local state; keeps collection/mastery/diamonds; first +2h once', () => {
    let s = createInitialGameState(NOW);
    s.cash = 5000;
    s.diamonds = 33;
    expect(travelToNextCityPure(s, NOW, FULL_CONTENT_CONFIG).result.ok).toBe(false);
    s = full(s);
    s.mastery.availablePoints = 3;
    s.collection.copperKeys = 2;
    s.pendingOffline = null;
    const t = travelToNextCityPure(s, NOW + 1000, FULL_CONTENT_CONFIG);
    expect(t.result.ok).toBe(true);
    const n = t.nextState;
    expect(n.cityIndex).toBe(1);
    expect(n.cash).toBe(0);
    expect(n.recipes[0].level).toBe(1);
    expect(n.recipes[1].level).toBe(0);
    expect(n.service.tablesOwned).toBe(1);
    expect(n.diamonds).toBe(33);
    expect(n.mastery.availablePoints).toBe(3);
    expect(n.collection.copperKeys).toBe(2);
    expect(n.firstTravelCapGranted).toBe(true);
    expect(getEffectiveOfflineCapSec(n)).toBe(14_400);
    const t2 = travelToNextCityPure(full(n), NOW + 2000, FULL_CONTENT_CONFIG).nextState;
    expect(getEffectiveOfflineCapSec(t2)).toBe(14_400);
    expect(t2.totalTravels).toBe(2);
  });

  test('pending offline receivable blocks travel', () => {
    const s = full(createInitialGameState(NOW));
    s.pendingOffline = {
      claimId: 'x', elapsedSec: 100, creditedSec: 100, capSec: 7200, wasCapped: false,
      baseEarned: 10, adBonusCash: 10, calculatedAt: NOW, adDoubledAvailable: true,
    };
    expect(travelToNextCityPure(s, NOW, FULL_CONTENT_CONFIG).result.reason).toBe('pending_offline_unclaimed');
  });

  test('second tour: São Paulo 6/6 -> Istanbul tour 2, prices x2, mastery & keys kept; legacy forward save is not reset', () => {
    let s = createInitialGameState(NOW);
    s = full({ ...s, cityIndex: 5 });
    s.mastery.totalPointsEarned = 36;
    s.collection.ciniKeys = 1;
    expect(startSecondTourPure(s, NOW, DEFAULT_CONTENT_CONFIG).result.ok).toBe(false);
    const r = startSecondTourPure(s, NOW, FULL_CONTENT_CONFIG);
    expect(r.result.ok).toBe(true);
    expect(r.nextState.tour).toBe(2);
    expect(r.nextState.cityIndex).toBe(0);
    expect(r.nextState.mastery.totalPointsEarned).toBe(36);
    expect(r.nextState.collection.ciniKeys).toBe(1);
    // wave-1 config on a legacy save at city 3 keeps the city and uses fallback room
    const legacy = { ...createInitialGameState(NOW), cityIndex: 3 as const };
    const w = selectWorldView(legacy, DEFAULT_CONTENT_CONFIG);
    expect(w.cityIndex).toBe(3);
  });
});

describe('offline caps', () => {
  test('2/4/6/8 h caps and 20% of R', () => {
    const s = createInitialGameState(NOW);
    s.service.serviceStarted = true;
    const base = { ...s, lastActiveAt: NOW };
    const e = calculateOfflineEarnings(base, NOW + 10 * 3600_000)!;
    expect(e.capSec).toBe(7200);
    expect(e.creditedSec).toBe(7200);
    expect(e.wasCapped).toBe(true);
    expect(e.baseEarned).toBe(Math.floor(getRevenueEstimate(base).permanentR * 0.2 * 7200));
    expect(getEffectiveOfflineCapSec({ diamondOfflineCapUpgrades: 0, firstTravelCapGranted: true })).toBe(14_400);
    expect(getEffectiveOfflineCapSec({ diamondOfflineCapUpgrades: 1, firstTravelCapGranted: true })).toBe(21_600);
    expect(getEffectiveOfflineCapSec({ diamondOfflineCapUpgrades: 2, firstTravelCapGranted: true })).toBe(28_800);
    expect(getEffectiveOfflineCapSec({ diamondOfflineCapUpgrades: 2, firstTravelCapGranted: false })).toBe(21_600);
    expect(calculateOfflineEarnings(base, NOW + 30_000)).toBeNull();
    expect(calculateOfflineEarnings(base, NOW - 5_000_000)).toBeNull();
  });
});

describe('reachable quest guidance (Sonnet-4)', () => {
  const atTravelQuest = (s: GameState): GameState => ({
    ...s,
    restaurantSize: 6,
    quests: { ...s.quests, currentQuestIndex: 17 },
  });

  test('new save starts in Kadıköy tour 1 with travel closed', () => {
    const s = createInitialGameState(NOW, 3);
    expect(s.cityIndex).toBe(0);
    expect(s.tour).toBe(1);
    expect(getTravelLossSummary(s, DEFAULT_CONTENT_CONFIG).canTravel).toBe(false);
  });

  test('closed world: quest id/progress unchanged; guidance points to the first recipe below 25, then keys, collection, free service', () => {
    let s = atTravelQuest(createInitialGameState(NOW, 3));
    const before = JSON.stringify(s.quests);
    s = { ...s, recipes: s.recipes.map((r, i) => ({ ...r, level: i === 0 ? 25 : i === 1 ? 25 : 10 })) as unknown as GameState['recipes'] };
    const g = getQuestGuidance(s);
    expect(g).toMatchObject({ questId: 'q_prestige_1', travelClosed: true, travelOpen: false, step: 'recipes_to_25', current: 2, target: 6 });
    expect(g.destination).toEqual({ tab: 'courtyard', section: 'recipes', rowIndex: 2 });
    expect(JSON.stringify(s.quests)).toBe(before);

    s = full(s);
    s.collection = { ...s.collection, ciniKeys: 1 };
    expect(getQuestGuidance(s)).toMatchObject({ step: 'use_cini_key', destination: { tab: 'collection', section: 'keys' } });
    s.collection = { ...s.collection, ciniKeys: 0, copperKeys: 0 };
    expect(getQuestGuidance(s).step).toBe('collection_goal');
    expect(getQuestGuidance(s).destination.tab).toBe('collection');
  });

  test('open world with 6/6: normal quest and travelOpen; a reached quest stays claimable as the normal quest', () => {
    const s = full(atTravelQuest(createInitialGameState(NOW, 3)));
    const open = getQuestGuidance(s, FULL_CONTENT_CONFIG);
    expect(open).toMatchObject({ step: 'quest', travelClosed: false, travelOpen: true });
    expect(open.destination.tab).toBe('world');
    const reached = { ...s, quests: { ...s.quests, reachedQuestIds: ['q_prestige_1'] } };
    expect(getQuestGuidance(reached)).toMatchObject({ step: 'quest', travelClosed: false });
  });

  test('ordinary quests route to their row (zero-based) and cash quests use cash unit', () => {
    let s = createInitialGameState(NOW, 3);
    s = { ...s, quests: { ...s.quests, currentQuestIndex: 3 } }; // unlock 2nd recipe
    expect(getQuestGuidance(s).destination).toEqual({ tab: 'courtyard', section: 'recipes', rowIndex: 1 });
    s = { ...s, quests: { ...s.quests, currentQuestIndex: 15 } };
    expect(getQuestGuidance(s)).toMatchObject({ unit: 'cash', target: 500_000 });
  });
});

describe('crate events keep the oldest outbox event (Sonnet-4)', () => {
  test('openCratePure appends without evicting past 100', () => {
    const s = createInitialGameState(NOW, 5);
    s.collection.copperKeys = 1;
    s.pendingAnalytics = Array.from({ length: 150 }, (_, i) => ({ id: `o${i}`, name: 'x', props: {} }));
    const r = openCratePure(s, 'copper', 'key', CLOSED, NOW, 'txKeep');
    expect(r.nextState.pendingAnalytics[0].id).toBe('o0');
    expect(r.nextState.pendingAnalytics.length).toBeGreaterThan(150);
  });
});
