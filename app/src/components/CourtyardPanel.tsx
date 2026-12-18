/** Single price-ordered upgrade list. New stations are purchased on the map. */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, Path } from '@shopify/react-native-skia';
import {
  AccessibilityInfo,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { COMPACT_PANEL_H, COURTYARD_PANEL_H } from '../room/layout';
import { installedMachines, RUSH_COOLDOWN_SEC, RUSH_DURATION_SEC } from '../config/world';
import { useGameStore } from '../store/useGameStore';
import type { BuyMode } from '../store/types';
import { formatCurrency, formatRate } from '../engine/format';
import { colors, radius, shadow } from './theme';
import { haptic } from './ui';
import { ArrowUpIcon, BoltIcon, CheckIcon, CoinIcon } from './Icons';
import { getTur3IconSource } from './tur3Icons';
import {
  BASE_CHEF_COSTS,
  BASE_TABLE_COSTS,
  BASE_WAITER_COSTS,
  computeRecipeBuyPreview,
  computeServiceMetrics,
  getBottleneckLabel,
  getRecipeEffectiveValueV,
  getRecipeLevelCost,
  getRecipeUnlockCost,
  getTur3City,
  MAX_RECIPE_LEVEL,
  RECIPE_SLOTS,
  scaleLocalPrice,
  type RecipeSlot,
  type Tur3PriorityState,
  type Tur3RecipeState,
  type Tur3Snapshot,
  UNLOCK_PREV_REQUIRED_LEVEL,
  useTur3Actions,
  useTur3Adapter,
  useTur3Selection,
} from './tur3Contract';

export type CourtyardSubTab = 'upgrades' | 'stands' | 'hall' | 'crew';
export type CourtyardSectionAlias = CourtyardSubTab | 'recipes' | 'tables' | 'team';

export function normalizeCourtyardSection(section: CourtyardSectionAlias): CourtyardSubTab {
  switch (section) {
    case 'recipes':
      return 'stands';
    case 'tables':
      return 'hall';
    case 'team':
      return 'crew';
    default:
      return section;
  }
}

export interface CourtyardPanelProps {
  compact?: boolean;
  /** Controlled expanded state; if omitted, local state defaults to false (single-line collapsed). */
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  /** Controlled or initial sub-tab. */
  subTab?: CourtyardSubTab;
  onSubTabChange?: (tab: CourtyardSubTab) => void;
  /** Highlighted recipe slot (1..6) when selected from the room. */
  selectedSlot?: RecipeSlot;
  onSelectSlot?: (slot: RecipeSlot) => void;
  /** 0-based table index focused when player taps a locked table in the room (0..3). */
  focusedTableIndex?: number | null;
  onClearFocusedTable?: () => void;
  /** 0-based crew index focused (0 = chefs, 1 = waiters). */
  focusedCrewIndex?: number | null;
  onClearFocusedCrew?: () => void;
  /** Highlights the first tip cue in the status bar while pending tips exist. */
  showFirstTipHint?: boolean;
  /** Error callback when an action fails (e.g. save_failed). */
  onActionError?: (message: string) => void;
}

export interface NextIncomeSuggestion {
  section: CourtyardSubTab;
  rowIndex: number;
  title: string;
  subtitle: string;
  cost: number;
  deltaR: number;
  canAfford: boolean;
}

const BUY_MODES: readonly { id: BuyMode; label: string }[] = [
  { id: 'x1', label: '×1' },
  { id: 'x10', label: '×10' },
  { id: 'max', label: 'En çok' },
];

const SAVE_ERROR_MESSAGE = 'Kaydı doğrulayamadık. Tekrar dene.';

// ---------------------------------------------------------------------------
// Pure Helpers (exported for tests & UI)
// ---------------------------------------------------------------------------

function computeAverageOpenV(snapshot: Tur3Snapshot): number {
  const city = getTur3City(snapshot.cityIndex);
  let sumOpenV = 0;
  let openCount = 0;
  for (const r of city.recipes) {
    const st = snapshot.recipes[r.slot];
    if (st && st.level > 0) {
      sumOpenV += getRecipeEffectiveValueV(r.baseSaleB, st.level, st.floorValueV);
      openCount += 1;
    }
  }
  return openCount > 0 ? sumOpenV / openCount : 0;
}

export function computeRecipeDeltaR(
  snapshot: Tur3Snapshot,
  slot: RecipeSlot,
  buyCount: number,
): { currentR: number; projectedR: number; deltaR: number } {
  const cur = computeServiceMetrics(snapshot);
  const currentR = cur.liveR;
  const city = getTur3City(snapshot.cityIndex);
  const recipe = city.recipes.find((r) => r.slot === slot);
  const st = snapshot.recipes[slot];

  if (!recipe || !st || st.level >= MAX_RECIPE_LEVEL || buyCount <= 0) {
    return { currentR, projectedR: currentR, deltaR: 0 };
  }

  let nextState: Tur3RecipeState;
  if (st.level <= 0) {
    const avgOpenV = computeAverageOpenV(snapshot);
    const floorValueV = Math.max(recipe.baseSaleB, avgOpenV);
    nextState = { slot, level: 1, floorValueV };
  } else {
    const nextLevel = Math.min(MAX_RECIPE_LEVEL, st.level + Math.max(1, Math.floor(buyCount)));
    nextState = { ...st, machines: installedMachines(st), level: nextLevel };
  }

  const nextSnapshot: Tur3Snapshot = {
    ...snapshot,
    recipes: {
      ...snapshot.recipes,
      [slot]: nextState,
    },
  };
  const nextMetrics = computeServiceMetrics(nextSnapshot);
  const projectedR = nextMetrics.liveR;
  return {
    currentR,
    projectedR,
    deltaR: Math.max(0, projectedR - currentR),
  };
}

function formatSuggestionSubtitle(deltaR: number, cost: number): string {
  return deltaR > 0 ? `${formatRate(deltaR, true)} · ${formatCurrency(cost)}` : formatCurrency(cost);
}

export function computeNextIncomeSuggestion(snapshot: Tur3Snapshot): NextIncomeSuggestion | null {
  const city = getTur3City(snapshot.cityIndex);
  const cur = computeServiceMetrics(snapshot);
  const candidates: NextIncomeSuggestion[] = [];

  for (let idx = 0; idx < (snapshot.restaurantSize ?? city.recipes.length); idx += 1) {
    const recipe = city.recipes[idx];
    const st = snapshot.recipes[recipe.slot];
    if (!st || st.level >= MAX_RECIPE_LEVEL) continue;

    const prevRecipe = idx > 0 ? city.recipes[idx - 1] : null;
    const prevLevel = prevRecipe ? snapshot.recipes[prevRecipe.slot].level : MAX_RECIPE_LEVEL;
    const canUnlockByPrev = recipe.slot === 1 || prevLevel >= UNLOCK_PREV_REQUIRED_LEVEL;
    if (st.level <= 0 && !canUnlockByPrev) continue;

    const isUnlock = st.level <= 0;
    const cost = isUnlock
      ? getRecipeUnlockCost(recipe, snapshot.cityIndex, snapshot.tour)
      : getRecipeLevelCost(recipe.baseSaleB, st.level, snapshot.cityIndex, snapshot.tour);
    const deltaR = computeRecipeDeltaR(snapshot, recipe.slot, 1).deltaR;
    const title = isUnlock ? `${recipe.name} aç` : `${recipe.name} Sv.${st.level + 1}`;

    candidates.push({
      section: 'stands',
      rowIndex: recipe.slot - 1,
      title,
      subtitle: formatSuggestionSubtitle(deltaR, cost),
      cost,
      deltaR,
      canAfford: snapshot.cash >= cost,
    });
  }

  if (snapshot.chefsHired < 4) {
    const cost = scaleLocalPrice(
      BASE_CHEF_COSTS[snapshot.chefsHired],
      snapshot.cityIndex,
      snapshot.tour,
    );
    const next = computeServiceMetrics(snapshot, { chefsHired: snapshot.chefsHired + 1 });
    const deltaR = Math.max(0, next.liveR - cur.liveR);
    candidates.push({
      section: 'crew',
      rowIndex: 0,
      title: 'Şef işe al',
      subtitle: formatSuggestionSubtitle(deltaR, cost),
      cost,
      deltaR,
      canAfford: snapshot.cash >= cost,
    });
  }

  if (snapshot.restaurantSize !== 2 && snapshot.waitersHired < 4) {
    const cost = scaleLocalPrice(
      BASE_WAITER_COSTS[snapshot.waitersHired],
      snapshot.cityIndex,
      snapshot.tour,
    );
    const next = computeServiceMetrics(snapshot, { waitersHired: snapshot.waitersHired + 1 });
    const deltaR = Math.max(0, next.liveR - cur.liveR);
    candidates.push({
      section: 'crew',
      rowIndex: 1,
      title: 'Garson işe al',
      subtitle: formatSuggestionSubtitle(deltaR, cost),
      cost,
      deltaR,
      canAfford: snapshot.cash >= cost,
    });
  }

  if (candidates.length === 0) return null;

  const pickBestRoi = (items: NextIncomeSuggestion[]): NextIncomeSuggestion =>
    items.reduce((best, item) => {
      const bestRoi = best.deltaR / Math.max(1, best.cost);
      const itemRoi = item.deltaR / Math.max(1, item.cost);
      if (itemRoi > bestRoi) return item;
      if (itemRoi === bestRoi && item.deltaR > best.deltaR) return item;
      if (itemRoi === bestRoi && item.deltaR === best.deltaR && item.cost < best.cost) return item;
      return best;
    });

  const pickCheapest = (items: NextIncomeSuggestion[]): NextIncomeSuggestion =>
    items.reduce((best, item) => {
      if (item.cost < best.cost) return item;
      if (item.cost === best.cost && item.deltaR > best.deltaR) return item;
      return best;
    });

  const positive = candidates.filter((c) => c.deltaR > 0);
  if (positive.length > 0) {
    const affordable = positive.filter((c) => c.canAfford);
    return affordable.length > 0 ? pickBestRoi(affordable) : pickCheapest(positive);
  }

  const affordable = candidates.filter((c) => c.canAfford);
  return affordable.length > 0 ? pickCheapest(affordable) : pickCheapest(candidates);
}

export function getHallStatusSummary(snapshot: Tur3Snapshot): {
  allTablesOpen: boolean;
  label: string;
  suggestion: NextIncomeSuggestion | null;
} {
  if (snapshot.tablesUnlocked >= 4) {
    return {
      allTablesOpen: true,
      label: 'Tüm masalar açık',
      suggestion: computeNextIncomeSuggestion(snapshot),
    };
  }
  return {
    allTablesOpen: false,
    label: getBottleneckLabel(snapshot.bottleneck, snapshot),
    suggestion: null,
  };
}

export function shouldShowPriorityStatus(priority: Tur3PriorityState): boolean {
  return (
    priority.cooldownRemainingSec > 0 ||
    priority.activeOrderId !== null ||
    priority.eligibleWaitingCount >= 2
  );
}

export function shouldShowScrollHint(
  contentHeight: number,
  viewportHeight: number,
  scrollY: number,
): boolean {
  return (
    viewportHeight > 0 &&
    contentHeight > viewportHeight + 12 &&
    scrollY < contentHeight - viewportHeight - 10
  );
}

// ---------------------------------------------------------------------------
// Narrow Primitive Selectors (96 §5 Experiment 3)
// ---------------------------------------------------------------------------

const selectServiceStarted = (s: Tur3Snapshot) => s.serviceStarted;
const selectCityShortName = (s: Tur3Snapshot) => getTur3City(s.cityIndex).shortName;
const selectBuyMode = (s: Tur3Snapshot) => s.buyMode;

export function selectPanelHeaderSlice(snapshot: Tur3Snapshot, showFirstTipHint: boolean) {
  const cityShortName = getTur3City(snapshot.cityIndex).shortName;
  const showPriority = shouldShowPriorityStatus(snapshot.priority);
  const priorityCooldownActive = snapshot.priority.cooldownRemainingSec > 0;
  const priorityText = !showPriority
    ? ''
    : priorityCooldownActive
      ? `Öncelik: ${Math.ceil(snapshot.priority.cooldownRemainingSec)}sn`
      : snapshot.priority.activeOrderId !== null
        ? 'Öncelik aktif'
        : 'Öncelik hazır';

  const hallSummary = getHallStatusSummary(snapshot);
  const hasTips = snapshot.pendingTips.count > 0;
  const tipBannerKind: 'first_hint' | 'summary' | 'none' = hasTips
    ? showFirstTipHint
      ? 'first_hint'
      : 'summary'
    : 'none';
  const tipBannerText =
    tipBannerKind === 'none' ? '' : `Bahşiş +${formatCurrency(snapshot.pendingTips.totalCash)}`;

  return {
    serviceStarted: snapshot.serviceStarted,
    cityShortName,
    buyMode: snapshot.buyMode,
    showPriority,
    priorityText,
    priorityCooldownActive,
    statusLabel: hallSummary.label,
    allTablesOpen: hallSummary.allTablesOpen,
    suggestionTitle: hallSummary.suggestion?.title ?? '',
    suggestionSection: hallSummary.suggestion?.section ?? null,
    suggestionRowIndex: hallSummary.suggestion?.rowIndex ?? -1,
    tipBannerKind,
    tipBannerText,
  };
}

export function selectStandRowSlice(snapshot: Tur3Snapshot, slot: RecipeSlot) {
  const city = getTur3City(snapshot.cityIndex);
  const idx = Math.max(
    0,
    city.recipes.findIndex((r) => r.slot === slot),
  );
  const recipe = city.recipes[idx];
  const st = snapshot.recipes[recipe.slot];
  const prevRecipe = idx > 0 ? city.recipes[idx - 1] : null;
  const prevLevel = prevRecipe ? snapshot.recipes[prevRecipe.slot].level : MAX_RECIPE_LEVEL;

  const preview = computeRecipeBuyPreview(
    recipe,
    st,
    prevLevel,
    snapshot.cash,
    snapshot.buyMode,
    snapshot.cityIndex,
    snapshot.tour,
  );

  const isLocked = st.level <= 0;
  const isComplete = st.level >= MAX_RECIPE_LEVEL;
  const canUnlockByPrev = preview.canUnlockByPrev;
  const prevRecipeName = prevRecipe?.name ?? null;
  const avgOpenV = isLocked ? computeAverageOpenV(snapshot) : 0;

  const currentV = isLocked
    ? Math.max(recipe.baseSaleB, avgOpenV)
    : getRecipeEffectiveValueV(recipe.baseSaleB, st.level, st.floorValueV);
  const nextLevel = isLocked
    ? 1
    : Math.min(MAX_RECIPE_LEVEL, st.level + Math.max(1, preview.count));
  const nextV = isLocked
    ? Math.max(recipe.baseSaleB, avgOpenV)
    : getRecipeEffectiveValueV(recipe.baseSaleB, nextLevel, st.floorValueV);

  const formattedCurrentV = formatCurrency(currentV);
  const formattedNextV = formatCurrency(nextV);
  const formattedPrice = preview.cost <= 0 ? 'Ücretsiz' : formatCurrency(preview.cost);
  const missingCash = Math.max(0, preview.cost - snapshot.cash);
  const formattedMissing =
    isComplete || (isLocked && !canUnlockByPrev) || preview.canAfford || missingCash <= 0
      ? ''
      : formatCurrency(missingCash);

  const deltaR =
    isComplete || (isLocked && !canUnlockByPrev)
      ? 0
      : computeRecipeDeltaR(snapshot, recipe.slot, Math.max(1, preview.count)).deltaR;
  const formattedDeltaR = deltaR > 0 ? formatRate(deltaR, true) : '';

  const nextThresholdLabel =
    st.level < 10 ? 'Sv.10 · ×2 + 2. makine' : st.level < 25 ? 'Sv.25 · ×3 + 3. makine' : 'Tam · ×3';
  const progressRatio = isComplete
    ? 1
    : isLocked
      ? 0
      : st.level < 10
        ? st.level / 10
        : (st.level - 10) / 15;

  const buyLabel = isLocked ? 'Aç' : preview.count > 1 ? `+${preview.count} Sv.` : 'Geliştir';
  const priceSublabel = isComplete
    ? ''
    : isLocked && !canUnlockByPrev
      ? formattedPrice
      : preview.canAfford
        ? formattedPrice
        : `${formattedMissing} eksik`;

  const valueTransitionText = isComplete
    ? `Tabak: ${formattedCurrentV} (Tam)`
    : isLocked
      ? `Tabak: ${formattedCurrentV}`
      : `Tabak: ${formattedCurrentV} → ${formattedNextV}`;

  return {
    recipeId: recipe.id,
    recipeName: recipe.name,
    iconKey: recipe.iconKey,
    accentColor: city.accentColor,
    slot: recipe.slot,
    level: st.level,
    isLocked,
    isComplete,
    canUnlockByPrev,
    prevRecipeName,
    buyCount: preview.count,
    canAfford: preview.canAfford,
    formattedPrice,
    formattedMissing,
    formattedCurrentV,
    formattedNextV,
    formattedDeltaR,
    nextThresholdLabel,
    progressRatio,
    buyLabel,
    priceSublabel,
    valueTransitionText,
  };
}

export function selectHallRowSlice(snapshot: Tur3Snapshot, tableNumber: number) {
  const isOpen = tableNumber <= snapshot.tablesUnlocked;
  const isNextToBuy = tableNumber === snapshot.tablesUnlocked + 1;
  const cost = scaleLocalPrice(BASE_TABLE_COSTS[tableNumber - 1], snapshot.cityIndex, snapshot.tour);
  const formattedCost = formatCurrency(cost);
  const canAfford = isNextToBuy && snapshot.cash >= cost;
  const missingCash = isNextToBuy ? Math.max(0, cost - snapshot.cash) : 0;
  const formattedMissing =
    !isNextToBuy || canAfford || missingCash <= 0 ? '' : formatCurrency(missingCash);

  let formattedCurrentR = '';
  let formattedProjectedR = '';
  let formattedDeltaR = '';
  if (isNextToBuy) {
    const baseMetrics = computeServiceMetrics(snapshot);
    const nextMetrics = computeServiceMetrics(snapshot, { tablesUnlocked: tableNumber });
    const deltaR = Math.max(0, nextMetrics.liveR - baseMetrics.liveR);
    formattedCurrentR = formatRate(baseMetrics.liveR);
    formattedProjectedR = formatRate(nextMetrics.liveR);
    formattedDeltaR = formatRate(deltaR, true);
  }

  const tipEntry = isOpen
    ? snapshot.pendingTips.byTable.find((t) => t.tableIndex === tableNumber - 1)
    : undefined;
  const pendingTipCount = tipEntry?.count ?? 0;
  const formattedPendingTipCash =
    tipEntry && tipEntry.cash > 0 ? formatCurrency(tipEntry.cash) : '';

  return {
    tableNumber,
    seats: 2,
    isOpen,
    isNextToBuy,
    canAfford,
    formattedCost,
    formattedMissing,
    formattedCurrentR,
    formattedProjectedR,
    formattedDeltaR,
    pendingTipCount,
    formattedPendingTipCash,
  };
}

export function selectHallBannerSlice(snapshot: Tur3Snapshot) {
  const summary = getHallStatusSummary(snapshot);
  const suggestion = summary.suggestion;
  return {
    allTablesOpen: summary.allTablesOpen,
    label: summary.label,
    hasSuggestion: suggestion !== null,
    suggestionSection: suggestion?.section ?? null,
    suggestionRowIndex: suggestion?.rowIndex ?? -1,
    suggestionTitle: suggestion?.title ?? '',
    suggestionSubtitle: suggestion?.subtitle ?? '',
    suggestionCanAfford: suggestion?.canAfford ?? false,
  };
}

export function selectCrewHeaderSlice(snapshot: Tur3Snapshot) {
  const allTablesOpen = snapshot.tablesUnlocked >= 4;
  const hideSeatWarning = allTablesOpen && snapshot.bottleneck === 'seat';
  const suggestion = hideSeatWarning ? getHallStatusSummary(snapshot).suggestion : null;
  return {
    allTablesOpen,
    hideSeatWarning,
    statusLabel: hideSeatWarning ? 'Tüm masalar açık' : snapshot.bottleneck === 'seat' ? '' : getBottleneckLabel(snapshot.bottleneck, snapshot),
    hasSuggestion: suggestion !== null,
    suggestionSection: suggestion?.section ?? null,
    suggestionRowIndex: suggestion?.rowIndex ?? -1,
    suggestionTitle: suggestion?.title ?? '',
    suggestionSubtitle: suggestion?.subtitle ?? '',
  };
}

export function selectCrewUnitSlice(snapshot: Tur3Snapshot, role: 'chef' | 'waiter') {
  const isChef = role === 'chef';
  const title = isChef ? 'Şefler' : 'Garsonlar';
  const count = isChef ? snapshot.chefsHired : snapshot.waitersHired;
  const maxCount = 4;
  const isMaxed = count >= maxCount;

  const cur = computeServiceMetrics(snapshot);
  const durationSecLabel = isChef
    ? `${cur.cookSec.toFixed(2).replace('.', ',')} sn pişirme`
    : `${cur.carrySec.toFixed(2).replace('.', ',')} sn tek yön taşıma`;

  if (isMaxed) {
    return {
      role,
      title,
      count,
      maxCount,
      isMaxed: true,
      canAfford: false,
      formattedCost: '',
      formattedMissing: '',
      formattedCurrentR: '',
      formattedProjectedR: '',
      formattedDeltaR: '',
      durationSecLabel,
    };
  }

  const costTable = isChef ? BASE_CHEF_COSTS : BASE_WAITER_COSTS;
  const nextCost = scaleLocalPrice(costTable[count], snapshot.cityIndex, snapshot.tour);
  const canAfford = snapshot.cash >= nextCost;
  const missingCash = Math.max(0, nextCost - snapshot.cash);
  const formattedCost = formatCurrency(nextCost);
  const formattedMissing = canAfford || missingCash <= 0 ? '' : formatCurrency(missingCash);

  const nextMetrics = computeServiceMetrics(
    snapshot,
    isChef ? { chefsHired: count + 1 } : { waitersHired: count + 1 },
  );
  const deltaR = Math.max(0, nextMetrics.liveR - cur.liveR);

  return {
    role,
    title,
    count,
    maxCount,
    isMaxed: false,
    canAfford,
    formattedCost,
    formattedMissing,
    formattedCurrentR: formatRate(cur.liveR),
    formattedProjectedR: formatRate(nextMetrics.liveR),
    formattedDeltaR: formatRate(deltaR, true),
    durationSecLabel,
  };
}

// ---------------------------------------------------------------------------
// Memoized Subcomponents
// ---------------------------------------------------------------------------

const RecipeIconThumb = memo(function RecipeIconThumb({
  iconKey,
  accentColor,
  dim,
}: {
  iconKey: string;
  accentColor: string;
  dim?: boolean;
}) {
  const src = getTur3IconSource(iconKey);
  if (src) {
    return (
      <Image
        source={src}
        style={[styles.recipeThumb, dim && styles.dim]}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View
      style={[
        styles.recipeThumb,
        styles.recipeThumbFallback,
        { backgroundColor: accentColor },
        dim && styles.dim,
      ]}
      accessible={false}
    >
      <Canvas style={{ width: 32, height: 32 }}>
        <Path color="#FFF5DA" path="M3 19a13 13 0 0 0 26 0ZM10 29h12v2H10z" />
        <Path
          color="#FFF5DA"
          strokeWidth={2}
          strokeCap="round"
          style="stroke"
          path="M3 16h26M10 12C5 8 14 7 10 3M16 12c-5-4 4-5 0-9M22 12c-5-4 4-5 0-9"
        />
      </Canvas>
    </View>
  );
});

type Upgrade = {
  kind: 'table' | 'chef' | 'waiter' | 'stand';
  title: string;
  detail: string;
  price: number;
  mode?: BuyMode;
  slot?: RecipeSlot;
  iconKey?: string;
};

export function nextUpgrades(s: Tur3Snapshot): Upgrade[] {
  const rows: Upgrade[] = [];
  const price = (base: number) => scaleLocalPrice(base, s.cityIndex, s.tour);
  if (s.tablesUnlocked < 4) rows.push({
    kind: 'table', title: 'Yeni masa', detail: '+2 müşteri',
    price: price(BASE_TABLE_COSTS[s.tablesUnlocked]),
  });
  if (s.chefsHired < 4) rows.push({
    kind: 'chef', title: 'Şef işe al', detail: `${s.chefsHired} → ${s.chefsHired + 1} şef`,
    price: price(BASE_CHEF_COSTS[s.chefsHired]),
  });
  if (s.restaurantSize !== 2 && s.waitersHired > 0 && s.waitersHired < 4) rows.push({
    kind: 'waiter', title: 'Garson işe al', detail: `${s.waitersHired} → ${s.waitersHired + 1} garson`,
    price: price(BASE_WAITER_COSTS[s.waitersHired]),
  });
  for (const recipe of getTur3City(s.cityIndex).recipes.slice(0, s.restaurantSize ?? 6)) {
    const state = s.recipes[recipe.slot];
    if (!state.level || state.level >= MAX_RECIPE_LEVEL) continue;
    const preview = computeRecipeBuyPreview(recipe, state, MAX_RECIPE_LEVEL,
      s.cash, s.buyMode, s.cityIndex, s.tour);
    rows.push({
      kind: 'stand', title: recipe.name, slot: recipe.slot, iconKey: recipe.iconKey,
      detail: `Sv. ${state.level} → ${state.level + preview.count}`,
      price: preview.cost, mode: s.buyMode,
    });
  }
  return rows.sort((a, b) => a.price - b.price);
}

export const availableUpgrades = (s: Tur3Snapshot) =>
  nextUpgrades(s).filter(row => row.price <= s.cash).length;

const UpgradeList = memo(function UpgradeList({ onBuy }: { onBuy: (item: Upgrade) => void }) {
  const adapter = useTur3Adapter();
  // Subscribe only to values that can change the list or its prices.
  useTur3Selection(s => [s.cityIndex, s.tour, s.restaurantSize, s.tablesUnlocked, s.chefsHired,
    s.waitersHired, s.cash, s.buyMode, ...RECIPE_SLOTS.map(slot => s.recipes[slot].level)]);
  const snapshot = adapter.getSnapshot();
  const items = nextUpgrades(snapshot);
  if (!items.length) return (
    <View style={styles.allOpenHeader}>
      <CheckIcon color={colors.success} />
      <Text style={styles.rowTitle}>Tüm yükseltmeler alındı</Text>
    </View>
  );
  return <>{items.map(item => {
    const ready = item.price <= snapshot.cash;
    const price = formatCurrency(item.price);
    return (
      <View key={item.slot ?? item.kind} style={[styles.rowCard, ready && styles.upgradeReady]}>
        <View style={styles.upgradeArt}>
          {item.kind === 'table' ? (
            <Image source={require('../../assets/tur3/prop_table.png')} style={styles.recipeThumb} resizeMode="contain" />
          ) : (
            <RecipeIconThumb iconKey={item.iconKey ?? (item.kind === 'chef' ? 'item.hat.susam' : 'item.apron.susam')}
              accentColor={colors.primary} />
          )}
        </View>
        <View style={styles.rowBody}>
          <Text style={styles.rowTitle} numberOfLines={2}>{item.title}</Text>
          <Text style={styles.lockHintText}>{item.detail}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, ${item.detail}, ${price}`}
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={() => onBuy(item)}
          style={[styles.upgradePrice, ready && styles.upgradePriceReady]}
        >
          {ready && <ArrowUpIcon size={14} color={colors.text} />}
          <Text style={styles.upgradeAmount} numberOfLines={1} adjustsFontSizeToFit>{price}</Text>
        </Pressable>
      </View>
    );
  })}</>;
});

const RushButton = memo(function RushButton() {
  const unlocked = useGameStore(s => s.service.serviceStarted && s.service.tablesOwned >= 2);
  const deliveries = useGameStore(s => s.service.rush?.deliveries ?? 0);
  const remaining = useGameStore(({ service: s }) =>
    s.rush ? Math.max(-RUSH_COOLDOWN_SEC, Math.ceil(s.rush.endsAtSec - s.activeTimeSec)) : -RUSH_COOLDOWN_SEC);
  if (!unlocked) return null;
  const ready = remaining <= -RUSH_COOLDOWN_SEC;
  const active = remaining > 0;
  const label = ready ? 'Yoğun Saat' : active ? `⚡ ${remaining} sn · ${deliveries} tabak` : `${deliveries} tabak`;
  const hint = ready ? `${RUSH_DURATION_SEC} sn · 3× devir` : active ? 'Yoğun Saat' : `${remaining + RUSH_COOLDOWN_SEC} sn sonra hazır`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={ready ? `Yoğun Saat, ${RUSH_DURATION_SEC} saniye boyunca masalar üç kat hızlı boşalır` : label}
      disabled={!ready}
      onPress={() => { if (useGameStore.getState().startRush()) haptic('success'); }}
      style={[styles.rushButton, ready && styles.rushReady]}
    >
      <Text style={styles.rushText} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
      <Text style={styles.rushHint} adjustsFontSizeToFit numberOfLines={1}>{hint}</Text>
    </Pressable>
  );
});

const PanelStatusBar = memo(function PanelStatusBar({
  expanded,
  showFirstTipHint,
  largeFont,
  onToggleExpanded,
}: {
  expanded: boolean;
  showFirstTipHint: boolean;
  largeFont: boolean;
  onToggleExpanded: () => void;
}) {
  const count = useTur3Selection(availableUpgrades);
  const header = useTur3Selection(
    useCallback((s: Tur3Snapshot) => selectPanelHeaderSlice(s, showFirstTipHint), [showFirstTipHint]),
  );

  return (
    <View style={styles.headerRow}>
      <Pressable
        style={[styles.headerStatusArea, largeFont && styles.headerStatusWrap]}
        onPress={onToggleExpanded}
        accessible={false}
      >
        {header.tipBannerKind === 'first_hint' ? (
          <View style={[styles.statusPill, styles.firstTipPill]}>
            <CoinIcon size={14} />
            <Text
              style={styles.firstTipText}
              numberOfLines={largeFont ? 2 : 1}
              adjustsFontSizeToFit={!largeFont}
            >
              {header.tipBannerText}
            </Text>
          </View>
        ) : header.tipBannerKind === 'summary' ? (
          <View style={[styles.statusPill, styles.tipPill]}>
            <CoinIcon size={13} />
            <Text style={styles.tipPillText} numberOfLines={largeFont ? 2 : 1}>
              {header.tipBannerText}
            </Text>
          </View>
        ) : null}

        {header.showPriority && header.tipBannerKind === 'none' ? (
          <View style={styles.statusPill}>
            <BoltIcon
              size={13}
              color={header.priorityCooldownActive ? colors.disabledText : colors.sesame}
            />
            <Text
              style={styles.statusText}
              adjustsFontSizeToFit={!largeFont}
              numberOfLines={largeFont ? 2 : 1}
            >
              {header.priorityText}
            </Text>
          </View>
        ) : null}

      </Pressable>

      <RushButton />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={expanded ? 'Paneli daralt' : `Yükseltmeler, ${count} alınabilir`}
        onPress={onToggleExpanded}
        style={[styles.expandToggleBtn, expanded && styles.expandToggleBtnExpanded]}
      >
        <Text style={[styles.expandToggleText, expanded && styles.expandToggleTextExpanded]}>
          {expanded ? 'Daralt' : 'Yükseltmeler'}
        </Text>
        {!expanded && count > 0 && (
          <View style={styles.upgradeCount}><Text style={styles.upgradeCountText}>{count}</Text></View>
        )}
        <View style={expanded ? styles.downArrowWrap : undefined}>
          <ArrowUpIcon
            size={12}
            color={expanded ? colors.text : colors.onPrimary}
          />
        </View>
      </Pressable>
    </View>
  );
});

const BuyModeSelector = memo(function BuyModeSelector() {
  const buyMode = useTur3Selection(selectBuyMode);
  const actions = useTur3Actions();

  return (
    <View style={styles.buyModeWrap} accessibilityRole="radiogroup">
      {BUY_MODES.map((m) => {
        const active = buyMode === m.id;
        return (
          <Pressable
            key={m.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Alım miktarı ${m.label}`}
            style={[styles.modeBtn, active && styles.modeBtnActive]}
            onPress={() => {
              haptic('light');
              actions.setBuyMode(m.id);
            }}
          >
            <Text style={[styles.modeText, active && styles.modeTextActive]}>{m.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
});

export function CourtyardPanel({
  compact,
  expanded,
  onExpandedChange,
  onSubTabChange,
  focusedTableIndex = null,
  onClearFocusedTable,
  focusedCrewIndex = null,
  onClearFocusedCrew,
  showFirstTipHint = false,
  onActionError,
}: CourtyardPanelProps) {
  const adapter = useTur3Adapter();
  const actions = useTur3Actions();
  const upgradeRows = useTur3Selection(s => nextUpgrades(s).length);
  const serviceStarted = useTur3Selection(selectServiceStarted);
  const cityShortName = useTur3Selection(selectCityShortName);

  const { height: winH, fontScale } = useWindowDimensions();
  const largeFont = fontScale >= 1.4;
  const [actionError, setActionError] = useState<string | null>(null);
  const listRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [contentH, setContentH] = useState(0);
  const [viewportH, setViewportH] = useState(0);
  const [scrollY, setScrollY] = useState(0);

  const tableFocused = focusedTableIndex !== null && focusedTableIndex >= 0;
  const effectiveFocusedCrew = focusedCrewIndex;
  const crewFocused = effectiveFocusedCrew !== null && effectiveFocusedCrew >= 0;
  const autoExpandTrigger = tableFocused || crewFocused;

  const [localExpanded, setLocalExpanded] = useState(
    () => expanded === undefined && autoExpandTrigger,
  );
  const [prevAutoExpandTrigger, setPrevAutoExpandTrigger] = useState(autoExpandTrigger);
  if (autoExpandTrigger !== prevAutoExpandTrigger) {
    setPrevAutoExpandTrigger(autoExpandTrigger);
    if (expanded === undefined && autoExpandTrigger) {
      setLocalExpanded(true);
    }
  }

  const isExpanded = expanded ?? localExpanded;
  const setExpandedState = useCallback(
    (next: boolean) => {
      haptic('light');
      if (expanded === undefined) {
        setLocalExpanded(next);
      }
      onExpandedChange?.(next);
      if (!next) {
        if (tableFocused) onClearFocusedTable?.();
        if (focusedCrewIndex !== null && focusedCrewIndex >= 0) onClearFocusedCrew?.();
      }
    },
    [expanded, onExpandedChange, tableFocused, onClearFocusedTable, focusedCrewIndex, onClearFocusedCrew],
  );

  const toggleExpanded = useCallback(() => {
    setExpandedState(!isExpanded);
  }, [setExpandedState, isExpanded]);

  useEffect(() => {
    if (isExpanded) listRef.current?.scrollTo({ y: 0, animated: false });
  }, [isExpanded]);

  const inFlightRef = useRef(false);

  const reportError = useCallback(
    (message: string) => {
      setActionError(message);
      onActionError?.(message);
      AccessibilityInfo.announceForAccessibility(message);
    },
    [onActionError],
  );

  const handleBuyTable = useCallback(
    (tableNumber: number) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const res = actions.buyTable();
        if (res.ok) {
          setActionError(null);
          haptic('success');
          AccessibilityInfo.announceForAccessibility(`Masa ${tableNumber} açıldı.`);
          onClearFocusedTable?.();
        } else if (res.reason === 'save_failed') {
          reportError(SAVE_ERROR_MESSAGE);
        }
      } finally {
        inFlightRef.current = false;
      }
    },
    [actions, onClearFocusedTable, reportError],
  );

  const handleHireCrew = useCallback(
    (role: 'chef' | 'waiter') => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const res = role === 'chef' ? actions.hireChef() : actions.hireWaiter();
        if (res.ok) {
          setActionError(null);
          haptic('success');
          AccessibilityInfo.announceForAccessibility(
            role === 'chef' ? 'Yeni şef işe alındı.' : 'Yeni garson işe alındı.',
          );
          onClearFocusedCrew?.();
        } else if (res.reason === 'save_failed') {
          reportError(SAVE_ERROR_MESSAGE);
        }
      } finally {
        inFlightRef.current = false;
      }
    },
    [actions, onClearFocusedCrew, reportError],
  );

  const buyUpgrade = useCallback((item: Upgrade) => {
    // A held press must never buy a more expensive successor after a state change.
    const state = adapter.getSnapshot();
    const live = nextUpgrades(state).find(row => row.kind === item.kind);
    if (!live || live.price !== item.price || live.slot !== item.slot || live.mode !== item.mode || live.price > state.cash) return;
    if (item.kind === 'table') handleBuyTable(state.tablesUnlocked + 1);
    else if (item.kind === 'stand') {
      if (!item.slot || inFlightRef.current || state.recipes[item.slot].level === 0) return;
      inFlightRef.current = true;
      try {
        const result = actions.buyRecipe(item.slot, item.mode);
        if (result.ok) {
          setActionError(null);
          haptic('medium');
          AccessibilityInfo.announceForAccessibility(`${item.title} geliştirildi.`);
        } else if (result.reason === 'save_failed') reportError(SAVE_ERROR_MESSAGE);
      } finally {
        inFlightRef.current = false;
      }
    } else handleHireCrew(item.kind);
  }, [adapter, actions, handleBuyTable, handleHireCrew, reportError]);

  const openUpgrades = useCallback(() => {
    onSubTabChange?.('upgrades');
    setExpandedState(true);
  }, [onSubTabChange, setExpandedState]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gs) =>
          Math.abs(gs.dy) > 10 &&
          Math.abs(gs.dy) > Math.abs(gs.dx) &&
          (isExpanded ? gs.dy > 0 : gs.dy < 0),
        onPanResponderRelease: (_, gs) => {
          if (isExpanded && (gs.dy > 32 || gs.vy > 0.5)) {
            setExpandedState(false);
          } else if (!isExpanded && (gs.dy < -32 || gs.vy < -0.5)) {
            openUpgrades();
          }
        },
      }),
    [isExpanded, setExpandedState, openUpgrades],
  );

  // Quiet single-line status bar before service starts (only active CTA is in the room).
  if (!serviceStarted) {
    return (
      <View style={[styles.panelBase, styles.panelCollapsed, compact && styles.panelCollapsedCompact]}>
        <View style={styles.startBanner}>
          <Text style={styles.startHint} numberOfLines={largeFont ? 2 : 1}>
            {cityShortName} avlusu hazır · Servisi başlatmak için avluya dokun
          </Text>
        </View>
      </View>
    );
  }

  if (!isExpanded) {
    return (
      <View
        {...panResponder.panHandlers}
        style={[styles.panelBase, styles.panelCollapsed, compact && styles.panelCollapsedCompact]}
      >
        <PanelStatusBar
          expanded={false}
          showFirstTipHint={showFirstTipHint}
          largeFont={largeFont}
          onToggleExpanded={openUpgrades}
        />
      </View>
    );
  }

  const baseExpandedH = compact ? COMPACT_PANEL_H + 74 : COURTYARD_PANEL_H + 84;
  const expandedHeight = Math.max(baseExpandedH, Math.min(148 + upgradeRows * 68, Math.round(winH * 0.52)));
  const showScrollHint = shouldShowScrollHint(contentH, viewportH, scrollY);

  return (
    <View
      style={[
        styles.panelBase,
        styles.panelExpanded,
        compact && styles.panelExpandedCompact,
        { height: expandedHeight },
      ]}
    >
      <View {...panResponder.panHandlers}>
        <Pressable
          onPress={() => setExpandedState(false)}
          style={styles.handleWrap}
          accessibilityRole="button"
          accessibilityLabel="Paneli daralt"
        >
          <View style={styles.handleBar} />
        </Pressable>

        <PanelStatusBar
          expanded
          showFirstTipHint={showFirstTipHint}
          largeFont={largeFont}
          onToggleExpanded={toggleExpanded}
        />
      </View>

      {actionError ? (
        <Pressable
          accessibilityRole="alert"
          onPress={() => setActionError(null)}
          style={styles.errorBanner}
        >
          <Text style={styles.errorBannerText} numberOfLines={2}>
            {actionError}
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.topControls}>
        <Text style={styles.rowTitle} numberOfLines={1} adjustsFontSizeToFit>Yükseltmeler</Text>
        <BuyModeSelector />
      </View>

      {/* Scrollable list + non-blocking scroll hint */}
      <View style={styles.listWrap}>
        <ScrollView
          ref={listRef}
          style={styles.listScroll}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onLayout={(e) => setViewportH(e.nativeEvent.layout.height)}
          onContentSizeChange={(_, h) => setContentH(h)}
          onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        >
          <UpgradeList onBuy={buyUpgrade} />
        </ScrollView>

        {showScrollHint ? (
          <View pointerEvents="none" style={styles.scrollHintWrap}>
            <View style={styles.scrollHintPill}>
              <Text style={styles.scrollHintText}>Daha fazlası için kaydır</Text>
              <View style={styles.downArrowWrap}>
                <ArrowUpIcon size={11} color={colors.onPrimary} />
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panelBase: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    borderTopWidth: 2,
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: colors.outline,
    paddingHorizontal: 10,
    ...shadow,
  },
  panelCollapsed: {
    minHeight: 48,
    paddingVertical: 3,
    justifyContent: 'center',
  },
  panelCollapsedCompact: {
    minHeight: 48,
    paddingVertical: 2,
  },
  panelExpanded: {
    paddingTop: 4,
    paddingBottom: 6,
    gap: 6,
  },
  panelExpandedCompact: {
    paddingTop: 2,
    paddingBottom: 4,
    gap: 4,
  },
  handleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  startBanner: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  startHint: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    textAlign: 'center',
  },
  rushButton: {
    justifyContent: 'center', alignItems: 'center', minHeight: 44, paddingHorizontal: 6,
    borderRadius: radius.sm, backgroundColor: colors.surfaceAlt, maxWidth: 119,
  },
  rushReady: { backgroundColor: colors.sesame },
  rushText: { color: colors.text, fontSize: 12, fontWeight: '900' },
  rushHint: { color: colors.text, fontSize: 10, fontWeight: '600' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    minHeight: 44,
  },
  headerStatusArea: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'nowrap',
  },
  headerStatusWrap: {
    flexWrap: 'wrap',
    paddingVertical: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    flexShrink: 1,
  },
  tipPill: { backgroundColor: colors.mint, borderColor: colors.success },
  firstTipPill: { backgroundColor: colors.gold, borderColor: colors.outline },
  statusText: {
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  tipPillText: {
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800',
    color: colors.success,
    fontVariant: ['tabular-nums'],
  },
  firstTipText: {
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800',
    color: colors.text,
  },
  upgradeCount: {
    minWidth: 19, height: 19, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#DF3934',
  },
  upgradeCountText: { color: '#FFF', fontSize: 12, fontWeight: '900' },
  upgradeArt: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surfaceAlt, borderRadius: radius.md },
  upgradeReady: { borderColor: colors.primary },
  upgradePrice: {
    minHeight: 44, width: 94, borderRadius: radius.md, borderWidth: 1.5, borderBottomWidth: 3,
    backgroundColor: colors.surfaceAlt, borderColor: colors.border,
    flexDirection: 'row', gap: 5, justifyContent: 'center', alignItems: 'center',
  },
  upgradePriceReady: { backgroundColor: colors.sesame, borderColor: colors.outline },
  upgradeAmount: { fontSize: 15, fontWeight: '900', color: colors.text, flexShrink: 1 },
  expandToggleBtn: {
    minHeight: 44,
    minWidth: 68,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: colors.primaryDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    flexShrink: 0,
  },
  expandToggleBtnExpanded: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.outline,
  },
  expandToggleText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.onPrimary,
  },
  expandToggleTextExpanded: {
    color: colors.text,
  },
  downArrowWrap: {
    transform: [{ rotate: '180deg' }],
  },
  errorBanner: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: '#FCE8E6',
    borderWidth: 1,
    borderColor: colors.error,
  },
  errorBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.error,
  },
  topControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  buyModeWrap: {
    flexDirection: 'row',
    minHeight: 44,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.outline,
    padding: 2,
    gap: 2,
  },
  modeBtn: {
    minWidth: 38,
    minHeight: 44,
    paddingHorizontal: 6,
    borderRadius: radius.md - 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnActive: { backgroundColor: colors.cini },
  modeText: { fontSize: 11, fontWeight: '800', color: colors.textMuted },
  modeTextActive: { color: colors.onPrimary },
  listWrap: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
  },
  listScroll: { flex: 1 },
  listContent: { gap: 6, paddingBottom: 22 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.border,
    minHeight: 62,
  },
  recipeThumb: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1.2,
    borderColor: colors.outline,
  },
  recipeThumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: { opacity: 0.45 },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '800',
    color: colors.text,
    flexShrink: 1,
  },
  lockHintText: { fontSize: 11, fontWeight: '700', color: colors.disabledText, flexShrink: 1 },
  allOpenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scrollHintWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 4,
    alignItems: 'center',
  },
  scrollHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    opacity: 0.9,
  },
  scrollHintText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.onPrimary,
  },
});
