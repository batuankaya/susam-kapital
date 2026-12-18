import { COLLECTION_ITEMS } from '../../config/collection';
import { DEFAULT_CONTENT_CONFIG, FULL_CONTENT_CONFIG } from '../../config/content';
import { QUESTS } from '../../config/quests';
import type { CollectionItemId, GameState } from '../../store/types';
import { createInitialGameState } from '../initialState';
import {
  compareFirstRecipeAndSecondTable,
  getExpansionIncomePreview,
  getHallStatusView,
  getNextIncomeSuggestion,
  getStandIncomePreview,
  selectActiveGoalView,
} from '../progressionView';

const NOW = 1_700_000_000_000;

function setRecipes(state: GameState, levels: readonly number[]): GameState {
  return {
    ...state,
    recipes: state.recipes.map((r, i) => ({
      ...r,
      level: levels[i] ?? r.level,
    })) as unknown as GameState['recipes'],
  };
}

function withAllCollectionOwned(state: GameState): GameState {
  const ownedItems: GameState['collection']['ownedItems'] = {};
  for (const item of COLLECTION_ITEMS) {
    ownedItems[item.id as CollectionItemId] = { copies: 1 };
  }
  return {
    ...state,
    collection: {
      ...state.collection,
      ownedItems,
    },
  };
}

function makeTravelQuestState(overrides?: Partial<GameState>): GameState {
  const base = createInitialGameState(NOW);
  const travelIdx = QUESTS.findIndex((q) => q.id === 'q_prestige_1');
  return {
    ...base,
    quests: {
      ...base.quests,
      currentQuestIndex: travelIdx,
    },
    ...overrides,
  };
}

describe('selectActiveGoalView — normal quest routing and units', () => {
  test('maps every normal quest type to exact tab, section, 0-based rowIndex, and valueUnit', () => {
    const base = createInitialGameState(NOW);

    // 1. total_deliveries -> courtyard / room / null / count
    const deliveriesView = selectActiveGoalView(base);
    expect(deliveriesView.kind).toBe('quest');
    expect(deliveriesView.questId).toBe('q_taps_5');
    expect(deliveriesView.valueUnit).toBe('count');
    expect(deliveriesView.target).toMatchObject({
      tab: 'courtyard',
      section: 'room',
      rowIndex: null,
    });

    // 2. recipe_level -> courtyard / stands / 0 / count
    const recipeLvIdx = QUESTS.findIndex((q) => q.id === 'q_simit_lv5');
    const recipeView = selectActiveGoalView({
      ...base,
      quests: { ...base.quests, currentQuestIndex: recipeLvIdx },
    });
    expect(recipeView.valueUnit).toBe('count');
    expect(recipeView.target).toMatchObject({
      tab: 'courtyard',
      section: 'stands',
      rowIndex: 0,
    });

    // 3. unlock_recipe -> courtyard / stands / 1 / count
    const unlockIdx = QUESTS.findIndex((q) => q.id === 'q_unlock_cay');
    const unlockView = selectActiveGoalView({
      ...base,
      quests: { ...base.quests, currentQuestIndex: unlockIdx },
    });
    expect(unlockView.valueUnit).toBe('count');
    expect(unlockView.target).toMatchObject({
      tab: 'courtyard',
      section: 'stands',
      rowIndex: 1,
    });

    // 4. team_count -> courtyard / crew / 0|1 / count
    const teamIdx = QUESTS.findIndex((q) => q.id === 'q_mgr_simit');
    const teamView = selectActiveGoalView({
      ...base,
      quests: { ...base.quests, currentQuestIndex: teamIdx },
    });
    expect(teamView.valueUnit).toBe('count');
    expect(teamView.target.tab).toBe('courtyard');
    expect(teamView.target.section).toBe('crew');
    expect([0, 1]).toContain(teamView.target.rowIndex);

    // Respects maxed chef/waiter when choosing crew row
    const teamNeedWaiter = selectActiveGoalView({
      ...base, restaurantSize: 3,
      service: { ...base.service, chefsOwned: 4, waitersOwned: 1 },
      quests: { ...base.quests, currentQuestIndex: teamIdx },
    });
    expect(teamNeedWaiter.target.rowIndex).toBe(1);

    const teamNeedChef = selectActiveGoalView({
      ...base,
      service: { ...base.service, chefsOwned: 1, waitersOwned: 4 },
      quests: { ...base.quests, currentQuestIndex: teamIdx },
    });
    expect(teamNeedChef.target.rowIndex).toBe(0);

    // 5. tables_owned -> courtyard / hall / 0-based table index / count
    const tableIdx = QUESTS.findIndex((q) => q.id === 'q_upg_1');
    const tableView = selectActiveGoalView({
      ...base,
      quests: { ...base.quests, currentQuestIndex: tableIdx },
    });
    expect(tableView.valueUnit).toBe('count');
    expect(tableView.target).toMatchObject({
      tab: 'courtyard',
      section: 'hall',
      rowIndex: 1,
    });

    const table4Idx = QUESTS.findIndex((q) => q.id === 'q_upg_4');
    const table4InProgress = selectActiveGoalView({
      ...base,
      service: { ...base.service, tablesOwned: 2 },
      quests: { ...base.quests, currentQuestIndex: table4Idx },
    });
    expect(table4InProgress.target.rowIndex).toBe(2);

    // 6. earn_cash -> courtyard / room / null / cash, formatted compactly
    const cashIdx = QUESTS.findIndex((q) => q.id === 'q_earn_500k');
    const cashView = selectActiveGoalView({
      ...base,
      lifetimeCash: 125_000,
      quests: { ...base.quests, currentQuestIndex: cashIdx },
    });
    expect(cashView.valueUnit).toBe('cash');
    expect(cashView.formattedCurrent).toBe('₺125B');
    expect(cashView.formattedTarget).toBe('₺500B');
    expect(cashView.progressLabel).toBe('₺125B / ₺500B');
    expect(cashView.target).toMatchObject({
      tab: 'courtyard',
      section: 'room',
      rowIndex: null,
    });
  });
});

describe('selectActiveGoalView — travel lock fallback & legacy preservation', () => {
  test('follows strict fallback priority under DEFAULT_CONTENT_CONFIG without creating rewards', () => {
    // 1. < 6 recipes at Lv 25 -> complete_six_recipes (slot 2 incomplete)
    let state = makeTravelQuestState();
    state = setRecipes(state, [25, 25, 12, 1, 0, 0]);
    const step1 = selectActiveGoalView(state, DEFAULT_CONTENT_CONFIG, NOW);
    expect(step1.kind).toBe('complete_six_recipes');
    expect(step1.questId).toBeNull();
    expect(step1.suppressedQuestId).toBe('q_prestige_1');
    expect(step1.canClaim).toBe(false);
    expect(step1.rewardDiamonds).toBeNull();
    expect(step1.isTravelLockedFallback).toBe(true);
    expect(step1.current).toBe(2);
    expect(step1.targetValue).toBe(6);
    expect(step1.progressLabel).toBe('2 / 6');
    expect(step1.target).toMatchObject({
      tab: 'courtyard',
      section: 'stands',
      rowIndex: 2,
    });

    // Edge case: if first incomplete slot is locked (0) and previous slot < 10 (e.g. 25,25,25,25,5,0 -> slot 4; or 25,25,25,25,25,0 with slot 4 < 10)
    const prereqFallbackState = setRecipes(makeTravelQuestState(), [25, 25, 25, 25, 8, 0]);
    const prereqStep = selectActiveGoalView(
      prereqFallbackState,
      DEFAULT_CONTENT_CONFIG,
      NOW,
    );
    expect(prereqStep.kind).toBe('complete_six_recipes');
    expect(prereqStep.target.rowIndex).toBe(4);

    // 2. 6/6 + ciniKeys > 0 -> use_cini_key (collection / crates / rowIndex: 1)
    state = setRecipes(makeTravelQuestState(), [25, 25, 25, 25, 25, 25]);
    state = {
      ...state,
      collection: { ...state.collection, ciniKeys: 2, copperKeys: 3 },
    };
    const step2 = selectActiveGoalView(state, DEFAULT_CONTENT_CONFIG, NOW);
    expect(step2.kind).toBe('use_cini_key');
    expect(step2.questId).toBeNull();
    expect(step2.canClaim).toBe(false);
    expect(step2.rewardDiamonds).toBeNull();
    expect(step2.progressLabel).toBe('2');
    expect(step2.target).toMatchObject({
      tab: 'collection',
      section: 'crates',
      rowIndex: 1,
    });

    // 3. 6/6 + ciniKeys === 0 + copperKeys > 0 -> collection_goal (Bakır kasası, rowIndex: 0)
    state = {
      ...state,
      collection: { ...state.collection, ciniKeys: 0, copperKeys: 4 },
    };
    const step3 = selectActiveGoalView(state, DEFAULT_CONTENT_CONFIG, NOW);
    expect(step3.kind).toBe('collection_goal');
    expect(step3.title).toBe('Bakır anahtarını kullan');
    expect(step3.questId).toBeNull();
    expect(step3.canClaim).toBe(false);
    expect(step3.rewardDiamonds).toBeNull();
    expect(step3.target).toMatchObject({
      tab: 'collection',
      section: 'crates',
      rowIndex: 0,
    });

    // 4. 6/6 + ciniKeys === 0 + copperKeys === 0 + owned < 12 -> collection_goal (owned / 12)
    state = {
      ...state,
      collection: {
        ...state.collection,
        ciniKeys: 0,
        copperKeys: 0,
        ownedItems: { hat_susam: { copies: 1 }, pet_serce: { copies: 2 } },
      },
    };
    const step4 = selectActiveGoalView(state, DEFAULT_CONTENT_CONFIG, NOW);
    expect(step4.kind).toBe('collection_goal');
    expect(step4.title).toBe('Koleksiyonu tamamla');
    expect(step4.current).toBe(2);
    expect(step4.targetValue).toBe(12);
    expect(step4.progressLabel).toBe('2 / 12');
    expect(step4.questId).toBeNull();
    expect(step4.canClaim).toBe(false);
    expect(step4.rewardDiamonds).toBeNull();
    expect(step4.target).toMatchObject({
      tab: 'collection',
      section: 'crates',
      rowIndex: 0,
    });

    // 5. 6/6 + no keys + all 12 owned -> free_service
    state = withAllCollectionOwned(state);
    const step5 = selectActiveGoalView(state, DEFAULT_CONTENT_CONFIG, NOW);
    expect(step5.kind).toBe('free_service');
    expect(step5.progressLabel).toBe('Tamamlandı');
    expect(step5.questId).toBeNull();
    expect(step5.canClaim).toBe(false);
    expect(step5.rewardDiamonds).toBeNull();
    expect(step5.target).toMatchObject({
      tab: 'courtyard',
      section: 'room',
      rowIndex: null,
    });
  });

  test('keeps legacy claimable travel rewards accessible even under DEFAULT_CONTENT_CONFIG', () => {
    const reachedLegacy = makeTravelQuestState({
      cityIndex: 2,
      totalTravels: 1,
      quests: {
        ...createInitialGameState(NOW).quests,
        currentQuestIndex: QUESTS.findIndex((q) => q.id === 'q_prestige_1'),
        reachedQuestIds: ['q_prestige_1'],
      },
    });
    const goal1 = selectActiveGoalView(reachedLegacy, DEFAULT_CONTENT_CONFIG, NOW);
    expect(goal1.kind).toBe('quest');
    expect(goal1.questId).toBe('q_prestige_1');
    expect(goal1.canClaim).toBe(true);
    expect(goal1.rewardDiamonds).toBe(25);
    expect(goal1.isTravelLockedFallback).toBe(false);
    expect(goal1.target.section).not.toBe('travel');

    const repeatableClaimable = makeTravelQuestState({
      cityIndex: 2,
      totalTravels: 2,
      quests: {
        ...createInitialGameState(NOW).quests,
        currentQuestIndex: QUESTS.length,
        repeatablePrestigeRewardsClaimed: 0,
      },
    });
    const goal2 = selectActiveGoalView(
      repeatableClaimable,
      DEFAULT_CONTENT_CONFIG,
      NOW,
    );
    expect(goal2.kind).toBe('quest');
    expect(goal2.questId).toBe('q_repeat_prestige_2');
    expect(goal2.canClaim).toBe(true);
    expect(goal2.rewardDiamonds).toBe(25);
    expect(goal2.target.section).not.toBe('travel');
  });

  test('preserves travel quest under FULL_CONTENT_CONFIG until Tour 2 City 5', () => {
    const city0 = makeTravelQuestState({ cityIndex: 0, tour: 1, totalTravels: 0 });
    const g0 = selectActiveGoalView(city0, FULL_CONTENT_CONFIG, NOW);
    expect(g0.kind).toBe('quest');
    expect(g0.target).toMatchObject({ tab: 'world', section: 'travel', rowIndex: null });

    const tour1City5 = makeTravelQuestState({ cityIndex: 5, tour: 1, totalTravels: 0 });
    const g5t1 = selectActiveGoalView(tour1City5, FULL_CONTENT_CONFIG, NOW);
    expect(g5t1.kind).toBe('quest');
    expect(g5t1.target).toMatchObject({ tab: 'world', section: 'travel', rowIndex: null });

    const tour2City5 = makeTravelQuestState({ cityIndex: 5, tour: 2, totalTravels: 0 });
    const g5t2 = selectActiveGoalView(tour2City5, FULL_CONTENT_CONFIG, NOW);
    expect(g5t2.kind).toBe('complete_six_recipes');
    expect(g5t2.isTravelLockedFallback).toBe(true);
  });
});

describe('income previews, initial comparison, and safe clock', () => {
  test('separates plate sale value from total R/s and compares ₺30 Simit vs ₺40 Table 2 accurately', () => {
    const state = createInitialGameState(NOW);
    const cmp = compareFirstRecipeAndSecondTable(state, NOW);

    expect(cmp.snapshotSafeNowMs).toBe(NOW);

    // Simit Lv1 -> Lv2 (₺30)
    expect(cmp.recipeUpgrade.cost).toBe(30);
    expect(cmp.recipeUpgrade.currentV).toBe(5);
    expect(cmp.recipeUpgrade.nextV).toBeCloseTo(5.75, 10);
    expect(cmp.recipeUpgrade.currentPlateSale).toBe(5);
    expect(cmp.recipeUpgrade.nextPlateSale).toBeCloseTo(5.75, 10);
    expect(cmp.recipeUpgrade.deltaPlateSale).toBeCloseTo(0.75, 10);
    expect(cmp.recipeUpgrade.deltaR).toBeCloseTo(1 / 7, 4);
    expect(cmp.recipeUpgrade.deltaR).not.toBeCloseTo(cmp.recipeUpgrade.deltaPlateSale, 2);

    // Table 1 -> 2 (₺40)
    expect(cmp.secondTable.cost).toBe(40);
    expect(cmp.secondTable.deltaR).toBeCloseTo(5 / 7, 4);

    expect(cmp.recommended).toBe('table');
    expect(cmp.deltaRRatio).toBeCloseTo(5, 4);
  });

  test('max mode previews 1 step when unaffordable without setting buyCount > 0', () => {
    const state = { ...createInitialGameState(NOW), cash: 0 };
    const preview = getStandIncomePreview(state, 0, 'max', NOW);
    expect(preview.buyCount).toBe(0);
    expect(preview.previewStepCount).toBe(1);
    expect(preview.nextLevel).toBe(2);
    expect(preview.canAfford).toBe(false);
    expect(preview.cost).toBe(30);
    expect(preview.deltaPlateSale).toBeCloseTo(0.75, 10);
    expect(preview.deltaR).toBeCloseTo(1 / 7, 4);
  });

  test('clamps backward nowMs to state.lastActiveAt for boost-aware effectiveR', () => {
    const state: GameState = {
      ...createInitialGameState(NOW),
      lastActiveAt: NOW + 10_000,
      adBoostEndsAt: NOW + 5_000,
    };
    // Passing stale NOW (< lastActiveAt) must clamp to lastActiveAt so expired boost is NOT active
    const cmp = compareFirstRecipeAndSecondTable(state, NOW);
    expect(cmp.snapshotSafeNowMs).toBe(NOW + 10_000);
    expect(cmp.recipeUpgrade.currentEffectiveR).toBeCloseTo(cmp.recipeUpgrade.currentR, 10);
    expect(cmp.secondTable.currentEffectiveR).toBeCloseTo(cmp.secondTable.currentR, 10);

    // Active boost beyond lastActiveAt doubles effectiveR consistently
    const boostedState: GameState = {
      ...state,
      adBoostEndsAt: NOW + 60_000,
    };
    const standBoosted = getStandIncomePreview(boostedState, 0, 'x1', NOW);
    const tableBoosted = getExpansionIncomePreview(boostedState, 'table', NOW);
    expect(standBoosted.deltaEffectiveR).toBeCloseTo(standBoosted.deltaR * 2, 10);
    expect(tableBoosted.deltaEffectiveR).toBeCloseTo(tableBoosted.deltaR * 2, 10);
  });
});

describe('getHallStatusView & getNextIncomeSuggestion', () => {
  test('4 tables open reports Tüm masalar açık (never Koltuk yetersiz) and provides valid nextSuggestion', () => {
    const base = createInitialGameState(NOW);
    const fourTablesState: GameState = {
      ...base,
      service: {
        ...base.service,
        tablesOwned: 4,
      },
    };
    const hall = getHallStatusView(fourTablesState, NOW);
    expect(hall.tablesOwned).toBe(4);
    expect(hall.allTablesOpen).toBe(true);
    expect(hall.statusLabel).toBe('Tüm masalar açık');
    expect(hall.statusLabel).not.toBe('Koltuk yetersiz');
    expect(hall.nextSuggestion).not.toBeNull();
    expect(hall.nextSuggestion!.deltaR).toBeGreaterThan(0);
    expect(hall.nextSuggestion!.target.rowIndex).not.toBeNull();
  });

  test('falls back to mastery, crate, or null when all cash upgrades are maxed', () => {
    const base = createInitialGameState(NOW);
    const maxedCashState = setRecipes(
      {
        ...base,
        service: {
          ...base.service,
          tablesOwned: 4,
          chefsOwned: 4,
          waitersOwned: 4,
        },
      },
      [25, 25, 25, 25, 25, 25],
    );

    const masteryState: GameState = {
      ...maxedCashState,
      mastery: { ...maxedCashState.mastery, availablePoints: 2 },
    };
    expect(getNextIncomeSuggestion(masteryState, NOW)).toMatchObject({
      kind: 'mastery',
      target: { tab: 'world', section: 'mastery', rowIndex: null },
    });

    const crateState: GameState = {
      ...maxedCashState,
      collection: { ...maxedCashState.collection, ciniKeys: 1 },
    };
    expect(getNextIncomeSuggestion(crateState, NOW)).toMatchObject({
      kind: 'crate',
      target: { tab: 'collection', section: 'crates', rowIndex: 1 },
    });

    expect(getNextIncomeSuggestion(maxedCashState, NOW)).toBeNull();
  });
});
