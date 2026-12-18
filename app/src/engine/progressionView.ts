import { COLLECTION_ITEMS } from '../config/collection';
import { DEFAULT_CONTENT_CONFIG } from '../config/content';
import { MASTERY_NODES } from '../config/mastery';
import {
  MAX_CHEFS,
  MAX_RECIPE_LEVEL,
  MAX_TABLES,
  MAX_WAITERS,
  SLOT_INDICES,
  UNLOCK_PREREQUISITE_LEVEL,
  LEGACY_SLOT_BUSINESS_IDS,
  getRecipeConfig,
} from '../config/world';
import type {
  BuyMode,
  ContentWaveConfig,
  GameState,
  QuestConfig,
  QuestType,
  RecipeId,
  RecipeSlotState,
  SlotIndex,
} from '../store/types';
import {
  getAggregateBonuses,
  getAveragePlateValue,
  getChefCost,
  getEffectiveDurations,
  getRecipeBuyPreview,
  getRecipeFormulaValue,
  getRevenueEstimate,
  getTableCost,
  getWaiterCost,
  isRecipeUnlockPrerequisiteMet,
} from './economy';
import {
  formatCurrency,
  formatExactCount,
  formatQuestCounter,
  formatQuestValue,
  formatRate,
  isCurrencyQuestType,
} from './format';
import { canUpgradeMasteryNode } from './mastery';
import { getSafeNowMs } from './offline';
import { getQuestProgress } from './quests';
import { getCompletedRecipeCount } from './travel';

const EPS = 1e-12;

export type ProgressionTabId = 'courtyard' | 'world' | 'collection' | 'shop';

export type ProgressionSectionId =
  | 'stands' // Avlu -> Standlar (rowIndex: 0..5 tarif yuvası)
  | 'hall' // Avlu -> Salon (rowIndex: 0..3 masa indeksi)
  | 'crew' // Avlu -> Ekip (rowIndex: 0 Şefler, 1 Garsonlar)
  | 'room' // Avlu -> Oda sahnesi (rowIndex: null)
  | 'crates' // Koleksiyon -> Kasalar (rowIndex: 0 Bakır, 1 Çini)
  | 'wardrobe' // Koleksiyon -> Gardırop (rowIndex: null)
  | 'travel' // Dünya -> Taşınma (rowIndex: null)
  | 'mastery'; // Dünya -> Ustalık (rowIndex: null)

export interface ProgressionTarget {
  tab: ProgressionTabId;
  section: ProgressionSectionId;
  /** Sıfır tabanlı satır indeksi (yoksa null). */
  rowIndex: number | null;
  /** Kısa Türkçe yönlendirme etiketi. */
  actionLabel: string;
}

export type ActiveGoalKind =
  | 'quest' // Normal görev veya (eski alınabilir ödül / açık içerikte) taşınma görevi
  | 'complete_six_recipes' // Kapalı taşınma yerine: 6 tarifi 25'e tamamlama
  | 'use_cini_key' // Kapalı taşınma yerine: kullanılabilir çini anahtarı
  | 'collection_goal' // Kapalı taşınma yerine: erişilebilir koleksiyon / bakır anahtar hedefi
  | 'free_service'; // Tüm ulaşılabilir hedefler bitti: serbest servis

export interface ActiveGoalView {
  kind: ActiveGoalKind;
  /** Yalnız gerçek görevde dolu; yönlendirme hedeflerinde null (yeni ödül üretilmez). */
  questId: string | null;
  /** Kapalı taşınma gizlendiyse orijinal görev kimliği (salt bilgi/tanı). */
  suppressedQuestId: string | null;
  questType: QuestType | null;
  /** Para görevi mi ('cash') yoksa tam sayı mı ('count')? */
  valueUnit: 'cash' | 'count';
  title: string;
  subtitle: string | null;
  current: number;
  targetValue: number;
  /** [0, 1] ilerleme oranı. */
  ratio: number;
  formattedCurrent: string;
  formattedTarget: string;
  /** Görev şeridi / pencere için hazır sayaç ("3 / 5", "₺125B / ₺500B", "1.250 / 1.500", "Tamamlandı"). */
  progressLabel: string;
  /** Eski ödül alınabilirse true kalır; kapalı taşınma yönlendirmesinde false. */
  canClaim: boolean;
  /** Yalnız gerçek görevde dolu; yönlendirmede null. */
  rewardDiamonds: number | null;
  /** Görev kapalı bir taşınmayı bastırdı mı? */
  isTravelLockedFallback: boolean;
  target: ProgressionTarget;
}

export interface StandIncomePreview {
  slotIndex: SlotIndex;
  recipeId: RecipeId;
  recipeName: string;
  mode: BuyMode;
  currentLevel: number;
  /** Satın alınacak gerçek seviye adedi (max kipinde para yetmezse 0). */
  buyCount: number;
  /** Önizlemede hesaplanan adım (max kipinde para yetmezse 1 seviye önizlenir; maxed ise 0). */
  previewStepCount: number;
  nextLevel: number;
  isUnlock: boolean;
  isMaxed: boolean;
  prerequisiteMet: boolean;
  prerequisiteSlotIndex: SlotIndex | null;
  cost: number;
  missingCash: number;
  canAfford: boolean;
  cookDurationSec: number;
  /** Ham tarif formül/taban değeri (V). */
  currentV: number;
  nextV: number;
  deltaV: number;
  /** Kalıcı çarpanlar dahil tek tabak satış değeri (geçici ×2 hariç, toplam R/sn'den ayrı). */
  currentPlateSale: number;
  nextPlateSale: number;
  deltaPlateSale: number;
  /** Toplam tahmini kalıcı gelir/sn (R) ve bu alımın net farkı (+ΔR/sn). */
  currentR: number;
  projectedR: number;
  deltaR: number;
  /** Geçici ×2 dahil anlık canlı gelir/sn farkı (güvenli saatle). */
  currentEffectiveR: number;
  projectedEffectiveR: number;
  deltaEffectiveR: number;
  /** Maliyet / deltaR (saniye), deltaR <= 0 ise null. */
  paybackSec: number | null;
  /** Biçimlendirilmiş hazır etiketler. */
  formattedCost: string;
  formattedPlateSale: string;
  formattedNextPlateSale: string;
  formattedDeltaPlateSale: string;
  formattedCurrentR: string;
  formattedProjectedR: string;
  formattedDeltaR: string;
}

export interface ExpansionIncomePreview {
  kind: 'table' | 'chef' | 'waiter';
  owned: number;
  maxOwned: number;
  isMaxed: boolean;
  cost: number | null;
  missingCash: number;
  canAfford: boolean;
  currentR: number;
  projectedR: number;
  deltaR: number;
  currentEffectiveR: number;
  projectedEffectiveR: number;
  deltaEffectiveR: number;
  paybackSec: number | null;
  formattedCost: string | null;
  formattedCurrentR: string;
  formattedProjectedR: string;
  formattedDeltaR: string;
  target: ProgressionTarget;
}

export interface InitialDecisionComparison {
  snapshotSafeNowMs: number;
  /** Slot 0 (Simit) Lv 1 -> Lv 2 (₺30) önizlemesi. */
  recipeUpgrade: StandIncomePreview;
  /** 1 -> 2. masa (₺40) önizlemesi. */
  secondTable: ExpansionIncomePreview;
  /** Aynı anlık durumda R/₺ verimliliği yüksek seçenek ('table' | 'recipe' | 'equal'). */
  recommended: 'table' | 'recipe' | 'equal';
  /** secondTable.deltaR / recipeUpgrade.deltaR (başlangıçta ~5,0). */
  deltaRRatio: number | null;
}

export interface NextIncomeSuggestion {
  kind:
    | 'recipe_upgrade'
    | 'recipe_unlock'
    | 'table'
    | 'chef'
    | 'waiter'
    | 'mastery'
    | 'crate';
  title: string;
  subtitle: string;
  cost: number | null;
  formattedCost: string | null;
  deltaR: number;
  formattedDeltaR: string;
  paybackSec: number | null;
  canAfford: boolean;
  target: ProgressionTarget;
}

export interface HallStatusView {
  tablesOwned: number;
  maxTables: number;
  allTablesOpen: boolean;
  /** 4 masa açıkken 'Tüm masalar açık', aksi halde darboğaz etiketi. */
  statusLabel: string;
  /** Geliri artırmak için sıradaki öneri (4 masa sonrası dahil). */
  nextSuggestion: NextIncomeSuggestion | null;
}

function resolveQuestSlotIndex(quest: QuestConfig): SlotIndex {
  if (
    quest.targetSlotIndex !== undefined &&
    quest.targetSlotIndex >= 0 &&
    quest.targetSlotIndex <= 5
  ) {
    return quest.targetSlotIndex;
  }
  if (quest.targetBusinessId) {
    const idx = LEGACY_SLOT_BUSINESS_IDS.indexOf(quest.targetBusinessId);
    if (idx >= 0 && idx <= 5) {
      return idx as SlotIndex;
    }
  }
  return 0;
}

function isTravelStepOpen(
  state: Pick<GameState, 'cityIndex' | 'tour'>,
  contentConfig: ContentWaveConfig,
): boolean {
  if (state.cityIndex < 5) {
    return state.cityIndex + 1 <= contentConfig.maxPlayableCityIndex;
  }
  return state.tour < 2 && contentConfig.maxPlayableTour >= 2;
}

function resolveCrewRowIndex(state: GameState, safeNow: number): 0 | 1 {
  if (state.restaurantSize === 2) return 0;
  const chefsOwned = state.service.chefsOwned;
  const waitersOwned = state.service.waitersOwned;
  if (chefsOwned >= MAX_CHEFS && waitersOwned < MAX_WAITERS) {
    return 1;
  }
  if (waitersOwned >= MAX_WAITERS && chefsOwned < MAX_CHEFS) {
    return 0;
  }
  if (chefsOwned >= MAX_CHEFS && waitersOwned >= MAX_WAITERS) {
    return 0;
  }

  const chefPreview = getExpansionIncomePreview(state, 'chef', safeNow);
  const waiterPreview = getExpansionIncomePreview(state, 'waiter', safeNow);
  if (chefPreview.deltaR > waiterPreview.deltaR + EPS) {
    return 0;
  }
  if (waiterPreview.deltaR > chefPreview.deltaR + EPS) {
    return 1;
  }

  const rev = getRevenueEstimate(state, safeNow);
  if (rev.chefRate < rev.waiterRate - EPS) {
    return 0;
  }
  if (rev.waiterRate < rev.chefRate - EPS) {
    return 1;
  }

  const chefCost = getChefCost(chefsOwned, state.cityIndex, state.tour);
  const waiterCost = getWaiterCost(waitersOwned, state.cityIndex, state.tour);
  return waiterCost <= chefCost ? 1 : 0;
}

function buildQuestTarget(
  state: GameState,
  quest: QuestConfig,
  safeNow: number,
): ProgressionTarget {
  switch (quest.type) {
    case 'total_deliveries':
    case 'total_taps':
      return {
        tab: 'courtyard',
        section: 'room',
        rowIndex: null,
        actionLabel: 'Avluda servis yap',
      };
    case 'earn_cash':
      return {
        tab: 'courtyard',
        section: 'room',
        rowIndex: null,
        actionLabel: 'Avluda kazancı artır',
      };
    case 'recipe_level':
    case 'business_level': {
      const slot = resolveQuestSlotIndex(quest);
      const recipeName = getRecipeConfig(state.cityIndex, slot).name;
      return {
        tab: 'courtyard',
        section: 'stands',
        rowIndex: slot,
        actionLabel: `${recipeName} standını geliştir`,
      };
    }
    case 'unlock_recipe':
    case 'unlock_business': {
      const slot = resolveQuestSlotIndex(quest);
      const recipeName = getRecipeConfig(state.cityIndex, slot).name;
      return {
        tab: 'courtyard',
        section: 'stands',
        rowIndex: slot,
        actionLabel: `${recipeName} standını aç`,
      };
    }
    case 'tables_owned':
    case 'buy_upgrade': {
      const targetRow =
        state.service.tablesOwned < quest.targetValue
          ? state.service.tablesOwned
          : quest.targetValue - 1;
      const rowIndex = Math.min(MAX_TABLES - 1, Math.max(0, targetRow));
      return {
        tab: 'courtyard',
        section: 'hall',
        rowIndex,
        actionLabel: 'Salonda masa aç',
      };
    }
    case 'team_count':
    case 'hire_manager': {
      const rowIndex = resolveCrewRowIndex(state, safeNow);
      return {
        tab: 'courtyard',
        section: 'crew',
        rowIndex,
        actionLabel: rowIndex === 0 ? 'Şef işe al' : 'Garson işe al',
      };
    }
    case 'travel_count':
    case 'prestige_count':
      return {
        tab: 'world',
        section: 'travel',
        rowIndex: null,
        actionLabel: 'Dünya sekmesine git',
      };
  }
}

function buildFreeServiceGoal(
  suppressedQuestId: string | null,
  isTravelLockedFallback: boolean,
): ActiveGoalView {
  return {
    kind: 'free_service',
    questId: null,
    suppressedQuestId,
    questType: null,
    valueUnit: 'count',
    title: 'Serbest servis',
    subtitle:
      'Tüm mevcut hedefler tamamlandı. Yeni şehirler gelene kadar servisi sürdür.',
    current: 1,
    targetValue: 1,
    ratio: 1,
    formattedCurrent: formatExactCount(1),
    formattedTarget: formatExactCount(1),
    progressLabel: 'Tamamlandı',
    canClaim: false,
    rewardDiamonds: null,
    isTravelLockedFallback,
    target: {
      tab: 'courtyard',
      section: 'room',
      rowIndex: null,
      actionLabel: 'Avluya dön',
    },
  };
}

function countOwnedCollectionItems(state: GameState): number {
  let owned = 0;
  for (const item of COLLECTION_ITEMS) {
    if ((state.collection.ownedItems[item.id]?.copies ?? 0) > 0) {
      owned += 1;
    }
  }
  return owned;
}

function findFirstActionableIncompleteSlot(
  recipes: readonly RecipeSlotState[],
): SlotIndex {
  let targetSlot: SlotIndex = 0;
  for (const slotIndex of SLOT_INDICES) {
    if (recipes[slotIndex].level < MAX_RECIPE_LEVEL) {
      targetSlot = slotIndex;
      break;
    }
  }
  while (
    targetSlot > 0 &&
    recipes[targetSlot].level === 0 &&
    recipes[targetSlot - 1].level < UNLOCK_PREREQUISITE_LEVEL
  ) {
    targetSlot = (targetSlot - 1) as SlotIndex;
  }
  return targetSlot;
}

/**
 * Görev çubuğu ve yönlendirme butonları için ulaşılabilir aktif hedefi seçer.
 * - Tamamlanmış ödüller (kapalı seyahat dahil) daima alınabilir kalır.
 * - Kapalı seyahat görevleri yeni ödül üretmeden 6/6 -> çini -> bakır/koleksiyon -> serbest servis sırasına yönlendirir.
 */
export function selectActiveGoalView(
  state: GameState,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
  nowMs: number = state.lastActiveAt,
): ActiveGoalView {
  const safeNow = getSafeNowMs(state, nowMs);
  const progress = getQuestProgress(state);
  const quest = progress.quest;
  if (!quest) {
    return buildFreeServiceGoal(null, false);
  }

  const isTravelQuest =
    quest.type === 'travel_count' || quest.type === 'prestige_count';
  const travelOpen = isTravelStepOpen(state, contentConfig);

  if (progress.isComplete || !isTravelQuest || travelOpen) {
    const valueUnit: 'cash' | 'count' = isCurrencyQuestType(quest.type)
      ? 'cash'
      : 'count';
    const target: ProgressionTarget =
      progress.isComplete && isTravelQuest && !travelOpen
        ? {
            tab: 'courtyard',
            section: 'room',
            rowIndex: null,
            actionLabel: 'Ödülü al',
          }
        : buildQuestTarget(state, quest, safeNow);

    return {
      kind: 'quest',
      questId: quest.id,
      suppressedQuestId: null,
      questType: quest.type,
      valueUnit,
      title: progress.resolvedTitle,
      subtitle: null,
      current: progress.current,
      targetValue: progress.target,
      ratio: progress.ratio,
      formattedCurrent: formatQuestValue(quest.type, progress.current),
      formattedTarget: formatQuestValue(quest.type, progress.target),
      progressLabel: formatQuestCounter(
        quest.type,
        progress.current,
        progress.target,
      ),
      canClaim: progress.isComplete,
      rewardDiamonds: quest.rewardDiamonds,
      isTravelLockedFallback: false,
      target,
    };
  }

  const completedRecipes = getCompletedRecipeCount(state.recipes);
  if (completedRecipes < 6) {
    const targetSlot = findFirstActionableIncompleteSlot(state.recipes);
    const recipeName = getRecipeConfig(state.cityIndex, targetSlot).name;
    return {
      kind: 'complete_six_recipes',
      questId: null,
      suppressedQuestId: quest.id,
      questType: null,
      valueUnit: 'count',
      title: '6 tarifi 25. seviyeye çıkar',
      subtitle: `${recipeName} standını geliştir`,
      current: completedRecipes,
      targetValue: 6,
      ratio: Math.min(1, completedRecipes / 6),
      formattedCurrent: formatExactCount(completedRecipes),
      formattedTarget: formatExactCount(6),
      progressLabel: `${formatExactCount(completedRecipes)} / 6`,
      canClaim: false,
      rewardDiamonds: null,
      isTravelLockedFallback: true,
      target: {
        tab: 'courtyard',
        section: 'stands',
        rowIndex: targetSlot,
        actionLabel: `${recipeName} standını geliştir`,
      },
    };
  }

  const ciniKeys = Math.max(0, Math.floor(state.collection.ciniKeys));
  if (ciniKeys > 0) {
    return {
      kind: 'use_cini_key',
      questId: null,
      suppressedQuestId: quest.id,
      questType: null,
      valueUnit: 'count',
      title: 'Çini anahtarını kullan',
      subtitle: `${formatExactCount(ciniKeys)} çini anahtarı hazır`,
      current: 0,
      targetValue: 1,
      ratio: 0,
      formattedCurrent: formatExactCount(0),
      formattedTarget: formatExactCount(1),
      progressLabel: formatExactCount(ciniKeys),
      canClaim: false,
      rewardDiamonds: null,
      isTravelLockedFallback: true,
      target: {
        tab: 'collection',
        section: 'crates',
        rowIndex: 1,
        actionLabel: 'Çini kasasını aç',
      },
    };
  }

  const copperKeys = Math.max(0, Math.floor(state.collection.copperKeys));
  const ownedDistinct = countOwnedCollectionItems(state);
  const totalItems = COLLECTION_ITEMS.length;
  if (copperKeys > 0 || ownedDistinct < totalItems) {
    const ratio = totalItems > 0 ? Math.min(1, ownedDistinct / totalItems) : 1;
    const progressLabel = `${formatExactCount(ownedDistinct)} / ${formatExactCount(totalItems)}`;
    if (copperKeys > 0) {
      return {
        kind: 'collection_goal',
        questId: null,
        suppressedQuestId: quest.id,
        questType: null,
        valueUnit: 'count',
        title: 'Bakır anahtarını kullan',
        subtitle:
          ownedDistinct < totalItems
            ? `Koleksiyon: ${ownedDistinct} / ${totalItems}`
            : `${formatExactCount(copperKeys)} bakır anahtarı hazır`,
        current: ownedDistinct,
        targetValue: totalItems,
        ratio,
        formattedCurrent: formatExactCount(ownedDistinct),
        formattedTarget: formatExactCount(totalItems),
        progressLabel,
        canClaim: false,
        rewardDiamonds: null,
        isTravelLockedFallback: true,
        target: {
          tab: 'collection',
          section: 'crates',
          rowIndex: 0,
          actionLabel: 'Bakır kasasını aç',
        },
      };
    }
    return {
      kind: 'collection_goal',
      questId: null,
      suppressedQuestId: quest.id,
      questType: null,
      valueUnit: 'count',
      title: 'Koleksiyonu tamamla',
      subtitle: 'Teslimatlarla bakır anahtar kazan',
      current: ownedDistinct,
      targetValue: totalItems,
      ratio,
      formattedCurrent: formatExactCount(ownedDistinct),
      formattedTarget: formatExactCount(totalItems),
      progressLabel,
      canClaim: false,
      rewardDiamonds: null,
      isTravelLockedFallback: true,
      target: {
        tab: 'collection',
        section: 'crates',
        rowIndex: 0,
        actionLabel: 'Koleksiyona git',
      },
    };
  }

  return buildFreeServiceGoal(quest.id, true);
}

/**
 * Tek tarif standı için tabak satış değeri ve toplam gelir/sn (+ΔR/sn) önizlemesi.
 * Tabak satış değeri ile toplam beklenen R/sn farkını kesin olarak ayırır.
 */
export function getStandIncomePreview(
  state: GameState,
  slotIndex: SlotIndex,
  mode: BuyMode = state.buyMode,
  nowMs: number = state.lastActiveAt,
): StandIncomePreview {
  const safeNow = getSafeNowMs(state, nowMs);
  const buyPreview = getRecipeBuyPreview(state, slotIndex, mode);
  const recipeName = getRecipeConfig(state.cityIndex, slotIndex).name;
  const bonuses = getAggregateBonuses(state);
  const durations = getEffectiveDurations(state.tour, bonuses);
  const permanentPlateMult =
    (1 + bonuses.salesBonus) * bonuses.permanentX2Mult * bonuses.legacyFameMult;

  const buyCount = buyPreview.count;
  const previewStepCount = buyPreview.isMaxed
    ? 0
    : buyPreview.isUnlock
      ? 1
      : mode === 'max' && buyPreview.count === 0
        ? 1
        : buyPreview.count;

  const nextLevel = buyPreview.isMaxed
    ? buyPreview.currentLevel
    : buyPreview.currentLevel + previewStepCount;

  const slot = state.recipes[slotIndex];
  const currentV = buyPreview.currentV;
  let nextV = currentV;
  if (buyPreview.isMaxed) {
    nextV = currentV;
  } else if (buyPreview.isUnlock) {
    nextV = buyPreview.nextV;
  } else if (mode === 'max' && buyPreview.count === 0) {
    nextV = Math.max(getRecipeFormulaValue(slotIndex, nextLevel), slot.valueFloor);
  } else {
    nextV = buyPreview.nextV;
  }

  const deltaV = Math.max(0, nextV - currentV);
  const currentPlateSale = currentV * permanentPlateMult;
  const nextPlateSale = nextV * permanentPlateMult;
  const deltaPlateSale = Math.max(0, nextPlateSale - currentPlateSale);

  const currentRev = getRevenueEstimate(state, safeNow);
  let projectedR = currentRev.permanentR;
  let projectedEffectiveR = currentRev.effectiveR;

  if (previewStepCount > 0) {
    const unlockFloor = buyPreview.isUnlock
      ? getAveragePlateValue(state.recipes)
      : slot.valueFloor;
    const projectedRecipes = state.recipes.map((r, idx) =>
      idx === slotIndex
        ? {
            slotIndex,
            level: nextLevel,
            valueFloor: unlockFloor,
          }
        : r,
    ) as unknown as GameState['recipes'];
    const projectedRev = getRevenueEstimate(
      { ...state, recipes: projectedRecipes },
      safeNow,
    );
    projectedR = projectedRev.permanentR;
    projectedEffectiveR = projectedRev.effectiveR;
  }

  const deltaR = Math.max(0, projectedR - currentRev.permanentR);
  const deltaEffectiveR = Math.max(
    0,
    projectedEffectiveR - currentRev.effectiveR,
  );

  const cost = buyPreview.cost;
  const safeCash =
    Number.isFinite(state.cash) && state.cash > 0 ? state.cash : 0;
  const missingCash = Number.isFinite(cost) ? Math.max(0, cost - safeCash) : 0;
  const paybackSec =
    deltaR > EPS && Number.isFinite(cost) && cost > 0 ? cost / deltaR : null;

  return {
    slotIndex,
    recipeId: buyPreview.recipeId,
    recipeName,
    mode,
    currentLevel: buyPreview.currentLevel,
    buyCount,
    previewStepCount,
    nextLevel,
    isUnlock: buyPreview.isUnlock,
    isMaxed: buyPreview.isMaxed,
    prerequisiteMet: buyPreview.prerequisiteMet,
    prerequisiteSlotIndex: buyPreview.prerequisiteSlotIndex,
    cost,
    missingCash,
    canAfford: buyPreview.canAfford,
    cookDurationSec: durations.cookSec,
    currentV,
    nextV,
    deltaV,
    currentPlateSale,
    nextPlateSale,
    deltaPlateSale,
    currentR: currentRev.permanentR,
    projectedR,
    deltaR,
    currentEffectiveR: currentRev.effectiveR,
    projectedEffectiveR,
    deltaEffectiveR,
    paybackSec,
    formattedCost: Number.isFinite(cost) ? formatCurrency(cost) : '₺0',
    formattedPlateSale: formatCurrency(currentPlateSale),
    formattedNextPlateSale: formatCurrency(nextPlateSale),
    formattedDeltaPlateSale:
      deltaPlateSale > 0
        ? `+${formatCurrency(deltaPlateSale)}`
        : formatCurrency(0),
    formattedCurrentR: formatRate(currentRev.permanentR),
    formattedProjectedR: formatRate(projectedR),
    formattedDeltaR: formatRate(deltaR, true),
  };
}

/** Masa, şef veya garson genişletmesi için gelir/sn (+ΔR/sn) ve geri ödeme süresi önizlemesi. */
export function getExpansionIncomePreview(
  state: GameState,
  kind: 'table' | 'chef' | 'waiter',
  nowMs: number = state.lastActiveAt,
): ExpansionIncomePreview {
  const safeNow = getSafeNowMs(state, nowMs);
  const currentRev = getRevenueEstimate(state, safeNow);

  const owned =
    kind === 'table'
      ? state.service.tablesOwned
      : kind === 'chef'
        ? state.service.chefsOwned
        : state.service.waitersOwned;
  const maxOwned =
    kind === 'table' ? MAX_TABLES : kind === 'chef' ? MAX_CHEFS : MAX_WAITERS;
  const isMaxed = owned >= maxOwned;

  let target: ProgressionTarget;
  if (kind === 'table') {
    target = {
      tab: 'courtyard',
      section: 'hall',
      rowIndex: isMaxed ? null : owned,
      actionLabel: isMaxed ? 'Tüm masalar açık' : `${owned + 1}. masayı aç`,
    };
  } else if (kind === 'chef') {
    target = {
      tab: 'courtyard',
      section: 'crew',
      rowIndex: 0,
      actionLabel: isMaxed ? 'Şef kadrosu dolu' : 'Şef işe al',
    };
  } else {
    target = {
      tab: 'courtyard',
      section: 'crew',
      rowIndex: 1,
      actionLabel: isMaxed ? 'Garson kadrosu dolu' : 'Garson işe al',
    };
  }

  if (isMaxed) {
    return {
      kind,
      owned,
      maxOwned,
      isMaxed: true,
      cost: null,
      missingCash: 0,
      canAfford: false,
      currentR: currentRev.permanentR,
      projectedR: currentRev.permanentR,
      deltaR: 0,
      currentEffectiveR: currentRev.effectiveR,
      projectedEffectiveR: currentRev.effectiveR,
      deltaEffectiveR: 0,
      paybackSec: null,
      formattedCost: null,
      formattedCurrentR: formatRate(currentRev.permanentR),
      formattedProjectedR: formatRate(currentRev.permanentR),
      formattedDeltaR: formatRate(0, true),
      target,
    };
  }

  const rawCost =
    kind === 'table'
      ? getTableCost(owned, state.cityIndex, state.tour)
      : kind === 'chef'
        ? getChefCost(owned, state.cityIndex, state.tour)
        : getWaiterCost(owned, state.cityIndex, state.tour);
  const cost = Number.isFinite(rawCost) ? rawCost : null;
  const safeCash =
    Number.isFinite(state.cash) && state.cash > 0 ? state.cash : 0;
  const missingCash = cost !== null ? Math.max(0, cost - safeCash) : 0;
  const canAfford = cost !== null && safeCash >= cost;

  const nextState: GameState = {
    ...state,
    service: {
      ...state.service,
      tablesOwned:
        kind === 'table'
          ? state.service.tablesOwned + 1
          : state.service.tablesOwned,
      chefsOwned:
        kind === 'chef'
          ? state.service.chefsOwned + 1
          : state.service.chefsOwned,
      waitersOwned:
        kind === 'waiter'
          ? state.service.waitersOwned + 1
          : state.service.waitersOwned,
    },
  };
  const projectedRev = getRevenueEstimate(nextState, safeNow);
  const deltaR = Math.max(0, projectedRev.permanentR - currentRev.permanentR);
  const deltaEffectiveR = Math.max(
    0,
    projectedRev.effectiveR - currentRev.effectiveR,
  );
  const paybackSec =
    deltaR > EPS && cost !== null && cost > 0 ? cost / deltaR : null;

  return {
    kind,
    owned,
    maxOwned,
    isMaxed: false,
    cost,
    missingCash,
    canAfford,
    currentR: currentRev.permanentR,
    projectedR: projectedRev.permanentR,
    deltaR,
    currentEffectiveR: currentRev.effectiveR,
    projectedEffectiveR: projectedRev.effectiveR,
    deltaEffectiveR,
    paybackSec,
    formattedCost: cost !== null ? formatCurrency(cost) : null,
    formattedCurrentR: formatRate(currentRev.permanentR),
    formattedProjectedR: formatRate(projectedRev.permanentR),
    formattedDeltaR: formatRate(deltaR, true),
    target,
  };
}

/**
 * Başlangıç kararını (1. tarif Lv1->2 vs 2. masa) aynı güvenli saat anında karşılaştırır.
 */
export function compareFirstRecipeAndSecondTable(
  state: GameState,
  nowMs: number = state.lastActiveAt,
): InitialDecisionComparison {
  const snapshotSafeNowMs = getSafeNowMs(state, nowMs);
  const recipeUpgrade = getStandIncomePreview(state, 0, 'x1', snapshotSafeNowMs);
  const secondTable = getExpansionIncomePreview(
    state,
    'table',
    snapshotSafeNowMs,
  );

  const recipeEff =
    recipeUpgrade.cost > 0 && Number.isFinite(recipeUpgrade.cost)
      ? recipeUpgrade.deltaR / recipeUpgrade.cost
      : 0;
  const tableEff =
    secondTable.cost !== null && secondTable.cost > 0
      ? secondTable.deltaR / secondTable.cost
      : 0;

  let recommended: InitialDecisionComparison['recommended'];
  if (Math.abs(tableEff - recipeEff) <= EPS) {
    recommended = 'equal';
  } else if (tableEff > recipeEff) {
    recommended = 'table';
  } else {
    recommended = 'recipe';
  }

  const deltaRRatio =
    recipeUpgrade.deltaR > EPS
      ? secondTable.deltaR / recipeUpgrade.deltaR
      : null;

  return {
    snapshotSafeNowMs,
    recipeUpgrade,
    secondTable,
    recommended,
    deltaRRatio,
  };
}

function buildStandSuggestion(
  preview: StandIncomePreview,
): NextIncomeSuggestion {
  const kind = preview.isUnlock ? 'recipe_unlock' : 'recipe_upgrade';
  const title = preview.isUnlock
    ? `${preview.recipeName} tarifini aç`
    : `${preview.recipeName} standını geliştir`;
  const subtitle = preview.isUnlock
    ? `Yeni tarif · ${preview.formattedDeltaR}`
    : `Sv. ${preview.currentLevel} → ${preview.nextLevel} · ${preview.formattedDeltaR}`;
  return {
    kind,
    title,
    subtitle,
    cost: preview.cost,
    formattedCost: preview.formattedCost,
    deltaR: preview.deltaR,
    formattedDeltaR: preview.formattedDeltaR,
    paybackSec: preview.paybackSec,
    canAfford: preview.canAfford,
    target: {
      tab: 'courtyard',
      section: 'stands',
      rowIndex: preview.slotIndex,
      actionLabel: preview.isUnlock
        ? `${preview.recipeName} standını aç`
        : `${preview.recipeName} standını geliştir`,
    },
  };
}

/**
 * En kısa geri ödeme süresine (`cost / deltaR`) sahip sıradaki gelir artışı önerisini döndürür.
 * Nakit adımı kalmadıysa ustalık puanı, anahtar veya en ucuz açık standa düşer.
 */
export function getNextIncomeSuggestion(
  state: GameState,
  nowMs: number = state.lastActiveAt,
): NextIncomeSuggestion | null {
  const safeNow = getSafeNowMs(state, nowMs);
  const candidates: NextIncomeSuggestion[] = [];
  const nonMaxStands: StandIncomePreview[] = [];

  for (const slotIndex of SLOT_INDICES) {
    const slot = state.recipes[slotIndex];
    if (slot.level >= MAX_RECIPE_LEVEL) continue;
    if (
      slot.level === 0 &&
      !isRecipeUnlockPrerequisiteMet(state.recipes, slotIndex)
    ) {
      continue;
    }

    const preview = getStandIncomePreview(state, slotIndex, 'x1', safeNow);
    nonMaxStands.push(preview);
    if (
      preview.deltaR > EPS &&
      preview.paybackSec !== null &&
      Number.isFinite(preview.cost)
    ) {
      candidates.push(buildStandSuggestion(preview));
    }
  }

  for (const expKind of ['table', 'chef', 'waiter'] as const) {
    const exp = getExpansionIncomePreview(state, expKind, safeNow);
    if (
      !exp.isMaxed &&
      exp.deltaR > EPS &&
      exp.paybackSec !== null &&
      exp.cost !== null
    ) {
      const title =
        expKind === 'table'
          ? `${exp.owned + 1}. masayı aç`
          : expKind === 'chef'
            ? `${exp.owned + 1}. şefi işe al`
            : `${exp.owned + 1}. garsonu işe al`;
      candidates.push({
        kind: expKind,
        title,
        subtitle: exp.formattedDeltaR,
        cost: exp.cost,
        formattedCost: exp.formattedCost,
        deltaR: exp.deltaR,
        formattedDeltaR: exp.formattedDeltaR,
        paybackSec: exp.paybackSec,
        canAfford: exp.canAfford,
        target: exp.target,
      });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => {
      const aPayback = a.paybackSec ?? Number.POSITIVE_INFINITY;
      const bPayback = b.paybackSec ?? Number.POSITIVE_INFINITY;
      if (Math.abs(aPayback - bPayback) > EPS) {
        return aPayback - bPayback;
      }
      return (
        (a.cost ?? Number.POSITIVE_INFINITY) -
        (b.cost ?? Number.POSITIVE_INFINITY)
      );
    });
    return candidates[0];
  }

  if (
    state.mastery.availablePoints > 0 &&
    MASTERY_NODES.some((n) => canUpgradeMasteryNode(state.mastery, n.id).ok)
  ) {
    const pts = Math.floor(state.mastery.availablePoints);
    return {
      kind: 'mastery',
      title: 'Ustalık puanı kullan',
      subtitle: `${formatExactCount(pts)} ustalık puanı hazır`,
      cost: null,
      formattedCost: null,
      deltaR: 0,
      formattedDeltaR: formatRate(0, true),
      paybackSec: null,
      canAfford: true,
      target: {
        tab: 'world',
        section: 'mastery',
        rowIndex: null,
        actionLabel: 'Ustalık ağacına git',
      },
    };
  }

  const ciniKeys = Math.max(0, Math.floor(state.collection.ciniKeys));
  const copperKeys = Math.max(0, Math.floor(state.collection.copperKeys));
  if (ciniKeys > 0 || copperKeys > 0) {
    const isCini = ciniKeys > 0;
    const keyCount = isCini ? ciniKeys : copperKeys;
    return {
      kind: 'crate',
      title: isCini ? 'Çini anahtarını kullan' : 'Bakır anahtarını kullan',
      subtitle: `${formatExactCount(keyCount)} anahtar hazır`,
      cost: null,
      formattedCost: null,
      deltaR: 0,
      formattedDeltaR: formatRate(0, true),
      paybackSec: null,
      canAfford: true,
      target: {
        tab: 'collection',
        section: 'crates',
        rowIndex: isCini ? 1 : 0,
        actionLabel: isCini ? 'Çini kasasını aç' : 'Bakır kasasını aç',
      },
    };
  }

  if (nonMaxStands.length > 0) {
    nonMaxStands.sort((a, b) => a.cost - b.cost);
    return buildStandSuggestion(nonMaxStands[0]);
  }

  return null;
}

/**
 * Salon durum özetini ve sıradaki gelir önerisini döndürür.
 * 4 masa açıldığında asla "Koltuk yetersiz" demez; "Tüm masalar açık" döndürür.
 */
export function getHallStatusView(
  state: GameState,
  nowMs: number = state.lastActiveAt,
): HallStatusView {
  const safeNow = getSafeNowMs(state, nowMs);
  const tablesOwned = state.service.tablesOwned;
  const allTablesOpen = tablesOwned >= MAX_TABLES;
  const rev = getRevenueEstimate(state, safeNow);

  return {
    tablesOwned,
    maxTables: MAX_TABLES,
    allTablesOpen,
    statusLabel: allTablesOpen ? 'Tüm masalar açık' : rev.bottleneckLabel,
    nextSuggestion: getNextIncomeSuggestion(state, safeNow),
  };
}
