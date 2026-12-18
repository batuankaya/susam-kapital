import { Canvas, Path } from '@shopify/react-native-skia';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SECOND_PORTION_LEVEL, installedMachines, stationCapacity } from '../config/world';
import { formatCurrency, formatRate } from '../engine/format';
import {
  ArrowUpIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  CoinIcon,
  LockIcon,
} from './Icons';
import { colors, radius, shadow } from './theme';
import { getTur3IconSource } from './tur3Icons';
import {
  type ActionResult,
  BASE_TABLE_COSTS,
  computeRecipeBuyPreview,
  computeServiceMetrics,
  getRecipeEffectiveValueV,
  getTur3City,
  MAX_RECIPE_LEVEL,
  RECIPE_SLOTS,
  type RecipeSlot,
  scaleLocalPrice,
  type Tur3RecipeState,
  type Tur3Snapshot,
  UNLOCK_PREV_REQUIRED_LEVEL,
  useTur3Actions,
  useTur3Selection,
} from './tur3Contract';
import { haptic, ProgressBar } from './ui';

export interface StandAnchorRect {
  x: number;
  y: number;
  width?: number;
  height?: number;
  containerW?: number;
  containerH?: number;
  scrollY?: number;
}

export interface StandCardLayout {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  arrowX: number;
  arrowDirection: 'up' | 'down';
  clampedHorizontal: boolean;
  flippedAbove: boolean;
}

export function computeStandCardLayout(params: {
  anchor: StandAnchorRect;
  containerW: number;
  containerH: number;
  fontScale?: number;
  compact?: boolean;
  margin?: number;
  estimatedCardH?: number;
}): StandCardLayout {
  const margin = params.margin ?? 8;
  const fontScale = params.fontScale ?? 1;
  const compact = params.compact ?? false;
  const estimatedCardH = params.estimatedCardH ?? (compact ? 210 : 236);
  const { anchor, containerW, containerH } = params;

  const width = Math.min(
    Math.max(220, containerW - margin * 2),
    fontScale >= 1.4 ? Math.min(340, containerW - margin * 2) : 284,
  );

  const rawLeft = anchor.x - width / 2;
  const maxLeft = Math.max(margin, containerW - width - margin);
  const left = Math.min(maxLeft, Math.max(margin, rawLeft));
  const clampedHorizontal = left !== rawLeft;

  const maxHeight = Math.max(150, containerH - margin * 2 - 12);
  const anchorH = anchor.height ?? 44;
  const belowTop = anchor.y + anchorH / 2 + 10;
  const maxTop = Math.max(margin, containerH - margin - Math.min(estimatedCardH, maxHeight));

  let top = belowTop;
  let arrowDirection: 'up' | 'down' = 'up';
  let flippedAbove = false;

  if (belowTop + estimatedCardH > containerH - margin) {
    flippedAbove = true;
    arrowDirection = 'down';
    const aboveTop = anchor.y - anchorH / 2 - 10 - estimatedCardH;
    top = Math.min(maxTop, Math.max(margin, aboveTop));
  } else {
    top = Math.min(maxTop, Math.max(margin, belowTop));
  }

  const arrowX = Math.max(18, Math.min(width - 18, anchor.x - left));

  return {
    left,
    top,
    width,
    maxHeight,
    arrowX,
    arrowDirection,
    clampedHorizontal,
    flippedAbove,
  };
}

export function computeSingleStepDeltaR(
  snapshot: Tur3Snapshot,
  slot: RecipeSlot,
): { cookSec: number; currentR: number; projectedR: number; deltaR: number } {
  const baseMetrics = computeServiceMetrics(snapshot);
  const currentR = baseMetrics.liveR;
  const st = snapshot.recipes[slot];
  if (!st || st.level >= MAX_RECIPE_LEVEL) {
    return {
      cookSec: baseMetrics.cookSec,
      currentR,
      projectedR: currentR,
      deltaR: 0,
    };
  }

  const city = getTur3City(snapshot.cityIndex);
  let nextRecipeState: Tur3RecipeState;

  if (st.level <= 0) {
    let sumOpenV = 0;
    let openCount = 0;
    for (const r of city.recipes) {
      const rState = snapshot.recipes[r.slot];
      if (rState && rState.level > 0) {
        sumOpenV += getRecipeEffectiveValueV(r.baseSaleB, rState.level, rState.floorValueV);
        openCount += 1;
      }
    }
    const avgOpenV = openCount > 0 ? sumOpenV / openCount : 0;
    nextRecipeState = { slot, level: 1, floorValueV: avgOpenV };
  } else {
    nextRecipeState = { ...st, machines: installedMachines(st), level: st.level + 1 };
  }

  const nextSnapshot: Tur3Snapshot = {
    ...snapshot,
    recipes: {
      ...snapshot.recipes,
      [slot]: nextRecipeState,
    },
  };
  const nextMetrics = computeServiceMetrics(nextSnapshot);
  const projectedR = nextMetrics.liveR;

  return {
    cookSec: baseMetrics.cookSec,
    currentR,
    projectedR,
    deltaR: Math.max(0, projectedR - currentR),
  };
}

export interface StandCardViewModel {
  slot: RecipeSlot;
  recipeId: string;
  recipeName: string;
  iconKey: string;
  accentColor: string;
  level: number;
  maxLevel: number;
  isLocked: boolean;
  isComplete: boolean;
  canUnlockByPrev: boolean;
  prevSlot: RecipeSlot | null;
  prevRecipeName: string | null;
  cookSec: number;
  formattedCookSec: string;
  currentV: number;
  nextV: number;
  formattedCurrentV: string;
  formattedNextV: string;
  currentR: number;
  projectedR: number;
  deltaR: number;
  formattedCurrentR: string;
  formattedProjectedR: string;
  formattedDeltaR: string;
  buyCost: number;
  formattedPrice: string;
  canAfford: boolean;
  missingCash: number;
  formattedMissingCash: string;
  machines: number;
  nextThresholdLevel: 10 | 25 | null;
  nextThresholdLabel: string;
  progressRatio: number;
  isNextMilestone10: boolean;
  isNextMilestone25: boolean;
  blockedReason: string | null;
  targetKind: 'focus_slot' | 'open_hall' | null;
  targetSlot: RecipeSlot | null;
  targetTableIndex: number | null;
  targetLabel: string | null;
}

export function buildStandCardViewModel(
  snapshot: Tur3Snapshot,
  slot: RecipeSlot,
): StandCardViewModel {
  const city = getTur3City(snapshot.cityIndex);
  const recipe = city.recipes.find((r) => r.slot === slot) ?? city.recipes[0];
  const st = snapshot.recipes[recipe.slot] ?? { slot: recipe.slot, level: 0, floorValueV: 0 };

  const prevSlot: RecipeSlot | null = recipe.slot > 1 ? ((recipe.slot - 1) as RecipeSlot) : null;
  const prevRecipe = prevSlot ? city.recipes.find((r) => r.slot === prevSlot) ?? null : null;
  const prevLevel = prevSlot ? (snapshot.recipes[prevSlot]?.level ?? 0) : MAX_RECIPE_LEVEL;

  const preview = computeRecipeBuyPreview(
    recipe,
    st,
    prevLevel,
    snapshot.cash,
    'x1',
    snapshot.cityIndex,
    snapshot.tour,
  );

  let sumOpenV = 0;
  let openCount = 0;
  for (const r of city.recipes) {
    const rState = snapshot.recipes[r.slot];
    if (rState && rState.level > 0) {
      sumOpenV += getRecipeEffectiveValueV(r.baseSaleB, rState.level, rState.floorValueV);
      openCount += 1;
    }
  }
  const avgOpenV = openCount > 0 ? sumOpenV / openCount : 0;

  const isLocked = st.level <= 0;
  const isComplete = st.level >= MAX_RECIPE_LEVEL;
  const currentV = isLocked
    ? Math.max(recipe.baseSaleB, avgOpenV)
    : getRecipeEffectiveValueV(recipe.baseSaleB, st.level, st.floorValueV);
  const nextLevel = isLocked ? 1 : Math.min(MAX_RECIPE_LEVEL, st.level + 1);
  const nextV = isLocked
    ? Math.max(recipe.baseSaleB, avgOpenV)
    : getRecipeEffectiveValueV(recipe.baseSaleB, nextLevel, st.floorValueV);

  const stepMetrics = computeSingleStepDeltaR(snapshot, recipe.slot);
  const formattedCookSec = `${stepMetrics.cookSec.toFixed(2).replace('.', ',')} sn`;

  const nextThresholdLevel: 10 | 25 | null =
    st.level < 10 ? 10 : st.level < MAX_RECIPE_LEVEL ? 25 : null;
  const nextThresholdLabel =
    nextThresholdLevel === 10
      ? 'Sv.10 · ×2'
      : nextThresholdLevel === 25
        ? 'Sv.25 · ×3 + 3. makine'
        : 'Tam · ×3';
  const progressRatio = isComplete
    ? 1
    : isLocked
      ? 0
      : st.level < 10
        ? st.level / 10
        : (st.level - 10) / 15;

  const isNextMilestone10 = st.level === 9;
  const isNextMilestone25 = st.level === 24;

  const buyCost = preview.cost;
  const missingCash = isComplete ? 0 : Math.max(0, buyCost - snapshot.cash);

  let blockedReason: string | null = null;
  let targetKind: 'focus_slot' | 'open_hall' | null = null;
  let targetSlot: RecipeSlot | null = null;
  let targetTableIndex: number | null = null;
  let targetLabel: string | null = null;

  if (isLocked && !preview.canUnlockByPrev && prevRecipe) {
    blockedReason = `Önce ${prevRecipe.name} Sv.10 olmalı`;
    targetKind = 'focus_slot';
    targetSlot = prevSlot;
    targetLabel = `${prevRecipe.name} kartına geç`;
  } else if (isComplete) {
    blockedReason = 'Stand tamamlandı (25/25)';
    const currentIdx = RECIPE_SLOTS.indexOf(recipe.slot);
    for (let offset = 1; offset < RECIPE_SLOTS.length; offset += 1) {
      const candidateSlot = RECIPE_SLOTS[(currentIdx + offset) % RECIPE_SLOTS.length];
      if (candidateSlot > (snapshot.restaurantSize ?? 6)) continue;
      const candState = snapshot.recipes[candidateSlot];
      if (!candState || candState.level >= MAX_RECIPE_LEVEL) continue;
      const candUnlocked = candState.level > 0;
      const candPrevLevel =
        candidateSlot === 1
          ? MAX_RECIPE_LEVEL
          : (snapshot.recipes[(candidateSlot - 1) as RecipeSlot]?.level ?? 0);
      const candUnlockable = candPrevLevel >= UNLOCK_PREV_REQUIRED_LEVEL;
      if (candUnlocked || candUnlockable) {
        const nextRecipe = city.recipes.find((r) => r.slot === candidateSlot);
        if (nextRecipe) {
          targetKind = 'focus_slot';
          targetSlot = candidateSlot;
          targetLabel = `${nextRecipe.name} kartına geç`;
          break;
        }
      }
    }
  } else if (!preview.canAfford) {
    blockedReason = `${formatCurrency(missingCash)} eksik`;
    if (snapshot.tablesUnlocked < 4) {
      const nextTableCost = scaleLocalPrice(
        BASE_TABLE_COSTS[snapshot.tablesUnlocked],
        snapshot.cityIndex,
        snapshot.tour,
      );
      if (nextTableCost <= snapshot.cash) {
        targetKind = 'open_hall';
        targetTableIndex = snapshot.tablesUnlocked;
        targetLabel = `Masa ${snapshot.tablesUnlocked + 1} açılabilir`;
      }
    }
  }

  return {
    slot: recipe.slot,
    recipeId: recipe.id,
    recipeName: recipe.name,
    iconKey: recipe.iconKey,
    accentColor: city.accentColor,
    level: st.level,
    maxLevel: MAX_RECIPE_LEVEL,
    isLocked,
    isComplete,
    canUnlockByPrev: preview.canUnlockByPrev,
    prevSlot,
    prevRecipeName: prevRecipe?.name ?? null,
    cookSec: stepMetrics.cookSec,
    formattedCookSec,
    currentV,
    nextV,
    formattedCurrentV: formatCurrency(currentV),
    formattedNextV: formatCurrency(nextV),
    currentR: stepMetrics.currentR,
    projectedR: stepMetrics.projectedR,
    deltaR: stepMetrics.deltaR,
    formattedCurrentR: formatRate(stepMetrics.currentR),
    formattedProjectedR: formatRate(stepMetrics.projectedR),
    formattedDeltaR: formatRate(stepMetrics.deltaR, true),
    buyCost,
    formattedPrice: buyCost <= 0 ? 'Ücretsiz' : formatCurrency(buyCost),
    canAfford: preview.canAfford,
    missingCash,
    formattedMissingCash: formatCurrency(missingCash),
    machines: installedMachines(st),
    nextThresholdLevel,
    nextThresholdLabel,
    progressRatio,
    isNextMilestone10,
    isNextMilestone25,
    blockedReason,
    targetKind,
    targetSlot,
    targetTableIndex,
    targetLabel,
  };
}

export function createStandPurchaseGuard(): {
  tryExecute<T extends ActionResult>(
    run: () => T | Promise<T>,
  ): Promise<{ status: 'ignored_pending' } | { status: 'done'; result: T }>;
  isPending(): boolean;
} {
  let pending = false;
  return {
    async tryExecute<T extends ActionResult>(
      run: () => T | Promise<T>,
    ): Promise<{ status: 'ignored_pending' } | { status: 'done'; result: T }> {
      if (pending) {
        return { status: 'ignored_pending' };
      }
      pending = true;
      try {
        const result = await run();
        return { status: 'done', result };
      } finally {
        pending = false;
      }
    },
    isPending: () => pending,
  };
}

export function isDragGesture(dx: number, dy: number, slop = 8): boolean {
  return Math.hypot(dx, dy) > slop;
}

export function formatStandPurchaseError(reason?: string): string {
  switch (reason) {
    case 'save_failed':
      return 'Kaydı doğrulayamadık. Tekrar dene.';
    case 'insufficient_cash':
      return 'Yetersiz nakit.';
    case 'locked':
    case 'prerequisite_not_met':
      return 'Önce önceki tarifi Sv.10 yap.';
    default:
      return 'İşlem tamamlanamadı. Tekrar dene.';
  }
}

export interface StandCardProps {
  slot: RecipeSlot;
  anchor: StandAnchorRect;
  containerW: number;
  containerH: number;
  compact?: boolean;
  onClose: () => void;
  onSwitchSlot?: (slot: RecipeSlot) => void;
  onNavigateHall?: (tableIndex: number) => void;
  onPurchaseConfirmed?: (info: { slot: RecipeSlot; wasUnlock: boolean; newLevel: number }) => void;
}

function StandThumb({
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
        style={[styles.thumb, dim && styles.dim]}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View
      style={[
        styles.thumb,
        styles.thumbFallback,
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
}

export function StandCard({
  slot,
  anchor,
  containerW,
  containerH,
  compact,
  onClose,
  onSwitchSlot,
  onNavigateHall,
  onPurchaseConfirmed,
}: StandCardProps) {
  const vm = useTur3Selection(
    useCallback((snap: Tur3Snapshot) => buildStandCardViewModel(snap, slot), [slot]),
  );
  const actions = useTur3Actions();
  const { fontScale } = useWindowDimensions();

  const [pending, setPending] = useState(false);
  const [errorState, setErrorState] = useState<{ slot: RecipeSlot; message: string } | null>(null);
  const guardRef = useRef(createStandPurchaseGuard());
  const errorMsg = errorState && errorState.slot === slot ? errorState.message : null;

  const backdropPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const backdropDraggedRef = useRef(false);
  const buyPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const buyDraggedRef = useRef(false);
  const [holdingSlot, setHoldingSlot] = useState<RecipeSlot | null>(null);
  const holding = holdingSlot === slot;
  const repeated = useRef(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const layout = computeStandCardLayout({
    anchor,
    containerW,
    containerH,
    fontScale,
    compact,
  });

  const handleBackdropPressIn = (e: GestureResponderEvent) => {
    backdropPressStartRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
    backdropDraggedRef.current = false;
  };

  const handleBackdropPressOut = (e: GestureResponderEvent) => {
    const start = backdropPressStartRef.current;
    backdropPressStartRef.current = null;
    if (!start) return;
    if (isDragGesture(e.nativeEvent.pageX - start.x, e.nativeEvent.pageY - start.y)) {
      backdropDraggedRef.current = true;
    }
  };

  const handleBackdropPress = () => {
    if (backdropDraggedRef.current) {
      backdropDraggedRef.current = false;
      return;
    }
    onClose();
  };

  const handleBuyPressIn = (e: GestureResponderEvent) => {
    buyPressStartRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
    repeated.current = false;
    buyDraggedRef.current = false;
  };

  const handleBuyPressOut = (e: GestureResponderEvent) => {
    setHoldingSlot(null);
    const start = buyPressStartRef.current;
    buyPressStartRef.current = null;
    if (!start) return;
    if (isDragGesture(e.nativeEvent.pageX - start.x, e.nativeEvent.pageY - start.y)) {
      buyDraggedRef.current = true;
    }
  };

  const handlePurchase = useCallback(async () => {
    if (buyDraggedRef.current) {
      buyDraggedRef.current = false;
      return;
    }
    if (vm.isComplete || (vm.isLocked && !vm.canUnlockByPrev) || !vm.canAfford) {
      return;
    }
    if (guardRef.current.isPending()) return;

    const wasUnlock = vm.isLocked;
    const targetSlot = vm.slot;
    const expectedNewLevel = wasUnlock ? 1 : Math.min(MAX_RECIPE_LEVEL, vm.level + 1);
    const recipeName = vm.recipeName;

    setPending(true);
    try {
      const outcome = await guardRef.current.tryExecute(() =>
        actions.buyRecipe(targetSlot, 'x1'),
      );
      if (outcome.status === 'ignored_pending') return;

      const res = outcome.result;
      if (res.ok) {
        setErrorState(null);
        haptic(wasUnlock ? 'success' : 'medium');
        AccessibilityInfo.announceForAccessibility(
          wasUnlock
            ? `${recipeName} açıldı.`
            : `${recipeName} seviye ${expectedNewLevel} oldu.`,
        );
        onPurchaseConfirmed?.({
          slot: targetSlot,
          wasUnlock,
          newLevel: expectedNewLevel,
        });
      } else {
        setErrorState({ slot: targetSlot, message: formatStandPurchaseError(res.reason) });
      }
    } catch {
      setErrorState({ slot: targetSlot, message: formatStandPurchaseError() });
    } finally {
      setPending(false);
    }
  }, [actions, onPurchaseConfirmed, vm]);

  const purchaseRef = useRef(handlePurchase);
  useEffect(() => { purchaseRef.current = handlePurchase; }, [handlePurchase]);
  useEffect(() => {
    if (!holding) return;
    if (vm.isComplete || vm.isLocked || !vm.canAfford || errorMsg) {
      buyPressStartRef.current = null;
      return;
    }
    if (pending) return;
    const timer = setTimeout(() => {
      if (buyPressStartRef.current && !buyDraggedRef.current) void purchaseRef.current();
    }, 150);
    return () => clearTimeout(timer);
  }, [holding, pending, vm.level, vm.isComplete, vm.isLocked, vm.canAfford, errorMsg]);

  const levelBadgeText = vm.isLocked
    ? 'Kilitli'
    : vm.isComplete
      ? `${vm.maxLevel}/${vm.maxLevel}`
      : `Sv.${vm.level}/${vm.maxLevel}`;

  const valueText = vm.isComplete
    ? `Tabak: ${vm.formattedCurrentV} (Tam)`
    : vm.isLocked
      ? `Tabak: ${vm.formattedCurrentV}`
      : `Tabak: ${vm.formattedCurrentV} → ${vm.formattedNextV}`;

  const buyTitle = vm.isLocked ? `Aç · ${vm.formattedPrice}` : `+1 Sv. · ${vm.formattedPrice}`;
  const isBuyEnabled =
    (!pending || holding) && !vm.isComplete && !(vm.isLocked && !vm.canUnlockByPrev) && vm.canAfford;

  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
      <Pressable
        style={styles.backdrop}
        onPressIn={handleBackdropPressIn}
        onPressOut={handleBackdropPressOut}
        onPress={handleBackdropPress}
        accessibilityRole="button"
        accessibilityLabel="Stand kartını kapat"
      />

      <View
        style={[
          styles.cardShell,
          {
            left: layout.left,
            top: layout.top,
            width: layout.width,
          },
        ]}
        accessibilityViewIsModal
      >
        <View
          pointerEvents="none"
          style={[
            styles.caret,
            layout.arrowDirection === 'up' ? styles.caretUp : styles.caretDown,
            { left: layout.arrowX - 7 },
          ]}
        />

        <ScrollView
          style={[styles.cardScroll, { maxHeight: layout.maxHeight }]}
          contentContainerStyle={styles.cardContent}
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerRow}>
            <StandThumb
              iconKey={vm.iconKey}
              accentColor={vm.accentColor}
              dim={vm.isLocked}
            />
            <View style={styles.headerMeta}>
              <Text style={styles.title} numberOfLines={2}>
                {vm.recipeName}
              </Text>
              <View style={[styles.levelBadge, vm.isComplete && styles.levelBadgeDone]}>
                <Text
                  style={[styles.levelBadgeText, vm.isComplete && styles.levelBadgeTextDone]}
                  numberOfLines={1}
                >
                  {levelBadgeText}{!vm.isLocked ? ` · ${vm.machines} makine` : ''}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Stand kartını kapat"
              hitSlop={6}
            >
              <CloseIcon size={16} color={colors.text} />
            </Pressable>
          </View>

          {!vm.isLocked ? (
            <View style={styles.progressRow}>
              <View style={styles.progressBarWrap}>
                <ProgressBar
                  ratio={vm.progressRatio}
                  color={vm.isComplete ? colors.success : colors.sesame}
                  height={5}
                  trackColor={colors.surfaceAlt}
                />
              </View>
              <Text style={styles.thresholdText} numberOfLines={1}>
                {vm.level < SECOND_PORTION_LEVEL
                  ? `Sv.${SECOND_PORTION_LEVEL} · ×2 gelir + 2. makine`
                  : vm.nextThresholdLabel}
              </Text>
            </View>
          ) : null}

          {vm.machines < stationCapacity(vm.level) ? (
            <Text style={styles.milestoneText}>Yeni makine hazır. Kurmak için tezgahtaki sandığa dokun.</Text>
          ) : vm.isNextMilestone10 ? (
            <View style={styles.milestonePill}>
              <ArrowUpIcon size={12} color={colors.primaryDark} />
              <Text style={styles.milestoneText}>
                Bir sonraki seviyede ikinci makine gelir.
              </Text>
            </View>
          ) : vm.isNextMilestone25 ? (
            <View style={styles.milestonePill}>
              <CheckIcon size={12} color={colors.success} />
              <Text style={styles.milestoneText}>
                Sv.25 · Üçüncü makine ve ×3 gelir
              </Text>
            </View>
          ) : null}

          <View style={styles.metricsBox}>
            <View style={styles.metricLine}>
              <ClockIcon size={12} color={colors.primary} />
              <Text style={styles.metricMuted}>Pişirme: {vm.formattedCookSec}</Text>
            </View>
            <Text style={styles.metricValue} numberOfLines={2}>
              {valueText}
            </Text>
            {!vm.isComplete ? (
              <Text style={styles.metricDelta} numberOfLines={2}>
                Tahmini gelir: {vm.formattedCurrentR} → {vm.formattedProjectedR} ({vm.formattedDeltaR})
              </Text>
            ) : (
              <Text style={styles.metricDelta} numberOfLines={1}>
                Toplam gelir: {vm.formattedCurrentR}
              </Text>
            )}
          </View>

          {vm.blockedReason ? (
            <View style={styles.blockedRow}>
              {vm.isLocked ? (
                <LockIcon size={12} color={colors.disabledText} />
              ) : vm.isComplete ? (
                <CheckIcon size={12} color={colors.success} />
              ) : (
                <CoinIcon size={13} />
              )}
              <Text style={styles.blockedText}>{vm.blockedReason}</Text>
            </View>
          ) : null}

          {vm.targetKind === 'focus_slot' && vm.targetSlot !== null && vm.targetLabel && onSwitchSlot ? (
            <Pressable
              style={styles.navChip}
              onPress={() => onSwitchSlot(vm.targetSlot as RecipeSlot)}
              accessibilityRole="button"
              accessibilityLabel={vm.targetLabel}
            >
              <Text style={styles.navChipText}>{vm.targetLabel}</Text>
            </Pressable>
          ) : null}

          {vm.targetKind === 'open_hall' &&
          vm.targetTableIndex !== null &&
          vm.targetLabel &&
          onNavigateHall ? (
            <Pressable
              style={styles.navChip}
              onPress={() => onNavigateHall(vm.targetTableIndex as number)}
              accessibilityRole="button"
              accessibilityLabel={vm.targetLabel}
            >
              <Text style={styles.navChipText}>{vm.targetLabel}</Text>
            </Pressable>
          ) : null}

          {errorMsg ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          {vm.isComplete ? (
            <View style={[styles.actionBtn, styles.actionBtnDone]}>
              <CheckIcon size={14} color={colors.success} />
              <Text style={[styles.actionBtnText, styles.actionBtnTextDone]}>
                Tamamlandı · 25/25
              </Text>
            </View>
          ) : vm.isLocked && !vm.canUnlockByPrev ? (
            <View style={[styles.actionBtn, styles.actionBtnLocked]}>
              <LockIcon size={13} color={colors.disabledText} />
              <Text style={[styles.actionBtnText, styles.actionBtnTextDisabled]}>
                Kilitli · {vm.formattedPrice}
              </Text>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${vm.recipeName} ${buyTitle}`}
              accessibilityState={{ disabled: !isBuyEnabled }}
              disabled={!isBuyEnabled}
              onPressIn={handleBuyPressIn}
              onPressOut={handleBuyPressOut}
              accessibilityHint={vm.isLocked ? undefined : 'Art arda yükseltmek için basılı tut.'}
              delayLongPress={350}
              onLongPress={vm.isLocked ? undefined : () => {
                if (!buyPressStartRef.current || buyDraggedRef.current) return;
                repeated.current = true;
                setHoldingSlot(slot);
                void handlePurchase();
              }}
              onTouchMove={e => {
                const start = buyPressStartRef.current;
                if (start && isDragGesture(e.nativeEvent.pageX - start.x, e.nativeEvent.pageY - start.y)) {
                  buyDraggedRef.current = true;
                  setHoldingSlot(null);
                }
              }}
              onPress={() => {
                if (!repeated.current) void handlePurchase();
              }}
              style={({ pressed }) => [
                styles.actionBtn,
                isBuyEnabled ? styles.actionBtnAffordable : styles.actionBtnDisabled,
                isBuyEnabled && pressed && styles.actionBtnPressed,
              ]}
            >
              {({ pressed }) => (
                <>
                  {isBuyEnabled ? (
                    <ArrowUpIcon
                      size={13}
                      color={pressed ? colors.onPrimary : colors.text}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.actionBtnText,
                      isBuyEnabled
                        ? pressed
                          ? styles.actionBtnTextPressed
                          : styles.actionBtnTextAffordable
                        : styles.actionBtnTextDisabled,
                    ]}
                    numberOfLines={fontScale >= 1.4 ? 2 : 1}
                  >
                    {pending && !holding ? 'Kaydediliyor...' : buyTitle}
                  </Text>
                </>
              )}
            </Pressable>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const ABS_FILL = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} as const;

type NamedStyleMap<T> = { [K in keyof T]: ViewStyle | TextStyle | ImageStyle };

const createStyles = <T extends NamedStyleMap<T>>(s: T): T =>
  typeof StyleSheet?.create === 'function' ? StyleSheet.create(s) : s;

const styles = createStyles({
  overlayRoot: {
    ...ABS_FILL,
    zIndex: 40,
  },
  backdrop: {
    ...ABS_FILL,
    backgroundColor: 'rgba(40, 22, 15, 0.16)',
  },
  cardShell: {
    position: 'absolute',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.outline,
    overflow: 'visible',
    ...shadow,
  },
  caret: {
    position: 'absolute',
    width: 14,
    height: 14,
    backgroundColor: colors.surface,
    borderColor: colors.outline,
    transform: [{ rotate: '45deg' }],
    zIndex: 2,
  },
  caretUp: {
    top: -8,
    borderTopWidth: 2,
    borderLeftWidth: 2,
  },
  caretDown: {
    bottom: -8,
    borderRightWidth: 2,
    borderBottomWidth: 2,
  },
  cardScroll: {
    borderRadius: radius.lg - 2,
  },
  cardContent: {
    padding: 12,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.outline,
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: {
    opacity: 0.45,
  },
  headerMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: '800',
    color: colors.text,
  },
  levelBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  levelBadgeDone: {
    backgroundColor: colors.mint,
    borderColor: colors.success,
  },
  levelBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  levelBadgeTextDone: {
    color: colors.success,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    marginRight: -6,
    marginTop: -6,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressBarWrap: {
    flex: 1,
  },
  thresholdText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  milestonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.mint,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  milestoneText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  metricsBox: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  metricLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metricMuted: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  metricValue: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '800',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  metricDelta: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    color: colors.success,
    fontVariant: ['tabular-nums'],
  },
  blockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  blockedText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  navChip: {
    minHeight: 38,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.focus,
  },
  errorBox: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: '#FDE8E6',
    borderWidth: 1,
    borderColor: colors.error,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.error,
  },
  actionBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnAffordable: {
    backgroundColor: colors.gold,
    borderColor: colors.outline,
    borderBottomColor: colors.goldDark,
  },
  actionBtnPressed: {
    backgroundColor: colors.primaryDark,
    borderBottomColor: colors.primaryDark,
  },
  actionBtnDisabled: {
    backgroundColor: colors.disabled,
    borderColor: colors.border,
    borderBottomColor: colors.disabledDark,
  },
  actionBtnLocked: {
    backgroundColor: colors.disabled,
    borderColor: colors.border,
    borderBottomColor: colors.disabledDark,
  },
  actionBtnDone: {
    backgroundColor: colors.mint,
    borderColor: colors.success,
    borderBottomColor: colors.success,
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  actionBtnTextAffordable: {
    color: colors.text,
  },
  actionBtnTextPressed: {
    color: colors.onPrimary,
  },
  actionBtnTextDisabled: {
    color: colors.disabledText,
  },
  actionBtnTextDone: {
    color: colors.success,
  },
});
