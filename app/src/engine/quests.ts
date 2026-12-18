import {
  FIRST_REPEATABLE_PRESTIGE,
  QUESTS,
  REPEATABLE_PRESTIGE_REWARD_DIAMONDS,
} from '../config/quests';
import { COLLECTION_ITEMS } from '../config/collection';
import { DEFAULT_CONTENT_CONFIG } from '../config/content';
import {
  getRecipeConfig,
  LEGACY_SLOT_BUSINESS_IDS,
  MAX_RECIPE_LEVEL,
} from '../config/world';
import type {
  ContentWaveConfig,
  GameState,
  QuestConfig,
  QuestState,
  SlotIndex,
} from '../store/types';

/** UI-ready quest progress snapshot. */
export interface QuestProgress {
  quest: QuestConfig | null;
  /** Localized title resolved against the active city's local recipe names. */
  resolvedTitle: string;
  current: number;
  target: number;
  ratio: number;
  isComplete: boolean;
}

function resolveQuestSlot(quest: QuestConfig): SlotIndex | null {
  if (quest.targetSlotIndex !== undefined) {
    return quest.targetSlotIndex;
  }
  if (quest.targetBusinessId) {
    const idx = LEGACY_SLOT_BUSINESS_IDS.indexOf(quest.targetBusinessId);
    if (idx >= 0 && idx <= 5) return idx as SlotIndex;
  }
  return null;
}

function resolveLocalizedTitle(state: GameState, quest: QuestConfig): string {
  const slot = resolveQuestSlot(quest);
  if (slot !== null) {
    const recipeName = getRecipeConfig(state.cityIndex, slot).name;
    if (slot >= (state.restaurantSize ?? 6) && !state.quests.reachedQuestIds.includes(quest.id)) {
      return `${recipeName} için ${slot + 1} tezgâhlı restorana geç`;
    }
    if (quest.type === 'unlock_recipe' || quest.type === 'unlock_business') {
      return `${recipeName} tarifini aç`;
    }
    if (quest.type === 'recipe_level' || quest.type === 'business_level') {
      if (quest.targetValue === 25) {
        return `${recipeName} tarifini Seviye 25 yap (Tam)`;
      }
      if (quest.targetValue === 10) {
        return `${recipeName} tarifini Seviye 10 yap (×2 eşik)`;
      }
      return `${recipeName} tarifini Seviye ${quest.targetValue} yap`;
    }
  }
  return quest.title;
}

/**
 * Returns the active quest from the 18-quest chain, or the post-chain repeatable
 * travel quest (+25 diamonds per city travel).
 */
export function getCurrentQuest(state: GameState): QuestConfig | null {
  const idx = state.quests.currentQuestIndex;
  if (idx < 0) {
    return QUESTS[0] ?? null;
  }
  if (idx < QUESTS.length) {
    return QUESTS[idx];
  }

  const targetTravel =
    FIRST_REPEATABLE_PRESTIGE +
    Math.max(0, state.quests.repeatablePrestigeRewardsClaimed);
  return {
    id: `q_repeat_prestige_${targetTravel}`,
    title: `Yeni şehre taşın (${targetTravel}. Taşınma)`,
    type: 'travel_count',
    targetValue: targetTravel,
    rewardDiamonds: REPEATABLE_PRESTIGE_REWARD_DIAMONDS,
    repeatable: true,
  };
}

function evaluateQuestCurrentValue(state: GameState, quest: QuestConfig): number {
  const slot = resolveQuestSlot(quest);
  switch (quest.type) {
    case 'total_deliveries':
    case 'total_taps':
      return state.totalDeliveries;
    case 'recipe_level':
    case 'business_level':
      return slot !== null ? state.recipes[slot]?.level ?? 0 : 0;
    case 'unlock_recipe':
    case 'unlock_business':
      return slot !== null && (state.recipes[slot]?.level ?? 0) >= 1 ? 1 : 0;
    case 'team_count':
    case 'hire_manager':
      return state.service.chefsOwned + (state.restaurantSize === 2 ? 0 : state.service.waitersOwned);
    case 'tables_owned':
    case 'buy_upgrade':
      return state.service.tablesOwned;
    case 'earn_cash':
      return state.lifetimeCash;
    case 'travel_count':
    case 'prestige_count':
      return state.totalTravels;
  }
}

/**
 * Returns current quest progress. Quests already recorded in `reachedQuestIds`
 * remain claimable even after traveling resets local recipes/tables/team.
 */
export function getQuestProgress(state: GameState): QuestProgress {
  const quest = getCurrentQuest(state);
  if (!quest) {
    return {
      quest: null,
      resolvedTitle: '',
      current: 0,
      target: 0,
      ratio: 1,
      isComplete: false,
    };
  }

  const resolvedTitle = resolveLocalizedTitle(state, quest);
  const target = Math.max(1, quest.targetValue);

  if (state.quests.reachedQuestIds.includes(quest.id)) {
    return {
      quest,
      resolvedTitle,
      current: target,
      target,
      ratio: 1,
      isComplete: true,
    };
  }

  const current = Math.max(0, evaluateQuestCurrentValue(state, quest));
  const ratio = Math.min(1, current / target);

  return {
    quest,
    resolvedTitle,
    current,
    target,
    ratio,
    isComplete: current >= target,
  };
}

/** Idempotently records the active quest ID into `reachedQuestIds` once completed. */
export function recordReachedQuest(state: GameState): QuestState {
  const progress = getQuestProgress(state);
  if (
    !progress.quest ||
    !progress.isComplete ||
    state.quests.reachedQuestIds.includes(progress.quest.id)
  ) {
    return state.quests;
  }
  return {
    ...state.quests,
    reachedQuestIds: [...state.quests.reachedQuestIds, progress.quest.id],
  };
}

/** Where a quest or guidance step points the player (zero-based row). */
export interface QuestGuidanceTarget {
  tab: 'courtyard' | 'world' | 'collection' | 'shop';
  section:
    | 'recipes'
    | 'team'
    | 'tables'
    | 'travel'
    | 'keys'
    | 'collection'
    | 'none';
  rowIndex: number | null;
}

export interface QuestGuidance {
  questId: string | null;
  /** The current quest asks for travel while the next city is closed. */
  travelClosed: boolean;
  /** Next city exists, is open in this content wave and all 6 recipes are at 25. */
  travelOpen: boolean;
  step:
    | 'quest'
    | 'recipes_to_25'
    | 'use_cini_key'
    | 'collection_goal'
    | 'free_service';
  title: string;
  current: number;
  target: number;
  unit: 'count' | 'cash';
  destination: QuestGuidanceTarget;
}

function questDestination(state: GameState, quest: QuestConfig): QuestGuidanceTarget {
  const slot = resolveQuestSlot(quest);
  if (slot !== null && slot >= (state.restaurantSize ?? 6)) {
    return { tab: 'world', section: 'travel', rowIndex: null };
  }
  switch (quest.type) {
    case 'total_deliveries':
    case 'total_taps':
    case 'earn_cash':
      return { tab: 'courtyard', section: 'none', rowIndex: null };
    case 'recipe_level':
    case 'business_level':
    case 'unlock_recipe':
    case 'unlock_business':
      return { tab: 'courtyard', section: 'recipes', rowIndex: slot };
    case 'team_count':
    case 'hire_manager':
      return { tab: 'courtyard', section: 'team', rowIndex: null };
    case 'tables_owned':
    case 'buy_upgrade':
      return { tab: 'courtyard', section: 'tables', rowIndex: null };
    case 'travel_count':
    case 'prestige_count':
      return { tab: 'world', section: 'travel', rowIndex: null };
  }
}

/**
 * Reachable guidance for the current quest. Never changes quest ids, progress, `reachedQuestIds`
 * or rewards. When the quest needs travel and the next city is closed, points to goals that
 * can actually be completed now (recipes to 25, usable keys, collection, then free service).
 */
export function getQuestGuidance(
  state: GameState,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): QuestGuidance {
  const progress = getQuestProgress(state);
  const quest = progress.quest;
  const unit: 'count' | 'cash' = quest?.type === 'earn_cash' ? 'cash' : 'count';
  if (!quest) {
    return {
      questId: null,
      travelClosed: false,
      travelOpen: false,
      step: 'free_service',
      title: 'Serbest servis',
      current: 0,
      target: 0,
      unit: 'count',
      destination: { tab: 'courtyard', section: 'none', rowIndex: null },
    };
  }
  const needsTravel = quest.type === 'travel_count' || quest.type === 'prestige_count';
  const size = state.restaurantSize ?? 6;
  const nextCityClosed = size === 6 && state.cityIndex + 1 > contentConfig.maxPlayableCityIndex;
  const travelOpen =
    (size < 6 || state.cityIndex < 5) &&
    !nextCityClosed &&
    state.recipes.slice(0, size).every((r) => r.level >= MAX_RECIPE_LEVEL);
  const travelClosed =
    needsTravel && !progress.isComplete && nextCityClosed;
  if (!travelClosed) {
    return {
      questId: quest.id,
      travelClosed: false,
      travelOpen,
      step: 'quest',
      title: progress.resolvedTitle,
      current: progress.current,
      target: progress.target,
      unit,
      destination: questDestination(state, quest),
    };
  }

  const base = { questId: quest.id, travelClosed: true, travelOpen, unit: 'count' as const };
  const firstIncomplete = state.recipes.findIndex((r) => r.level < MAX_RECIPE_LEVEL);
  if (firstIncomplete !== -1) {
    const done = state.recipes.filter((r) => r.level >= MAX_RECIPE_LEVEL).length;
    return {
      ...base,
      step: 'recipes_to_25',
      title: '6 tarifi 25. seviyeye çıkar',
      current: done,
      target: 6,
      destination: { tab: 'courtyard', section: 'recipes', rowIndex: firstIncomplete },
    };
  }
  if (state.collection.ciniKeys > 0 || state.collection.copperKeys > 0) {
    return {
      ...base,
      step: 'use_cini_key',
      title: state.collection.ciniKeys > 0 ? 'Çini anahtarını kullan' : 'Bakır anahtarını kullan',
      current: 0,
      target: 1,
      destination: { tab: 'collection', section: 'keys', rowIndex: null },
    };
  }
  const owned = Object.keys(state.collection.ownedItems).length;
  if (owned < COLLECTION_ITEMS.length) {
    return {
      ...base,
      step: 'collection_goal',
      title: 'Koleksiyonu tamamla',
      current: owned,
      target: COLLECTION_ITEMS.length,
      destination: { tab: 'collection', section: 'collection', rowIndex: null },
    };
  }
  return {
    ...base,
    step: 'free_service',
    title: 'Serbest servis',
    current: 0,
    target: 0,
    destination: { tab: 'courtyard', section: 'none', rowIndex: null },
  };
}
