/**
 * Compact seated-customer order bubble (99 / 101 R3-R4).
 *
 * - Pure RN Views + dish thumbnail (zero <Text> and zero emoji inside the bubble).
 * - Removed immediately on delivery (`phase === 'eating'` or `null`).
 * - Pure helpers are exported for deterministic Node Jest verification.
 */

import { memo, useState } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { ICON_SOURCES } from '../../assets/tur3/sources';
import { CheckIcon, PriorityIcon } from '../components/Icons';
import { getCountryTheme, type CountryTheme } from './themes';
import { formatExactCurrency } from './touchGeometry';
import type { RecipeSlotIndex, RoomOrderPhase, SeatIndex } from './v3Contract';

export const ORDER_BADGE_SIZE_PT = 32;
export const ORDER_BADGE_VISUAL_FOOTPRINT_PT = 36;

const RING_SIZE = ORDER_BADGE_SIZE_PT;
const RING_STROKE = 2.5;
const INNER_PLATE_SIZE = RING_SIZE - RING_STROKE * 2;
const DISH_IMAGE_SIZE = 21;
const FALLBACK_PLATE_SIZE = 20;
const FALLBACK_FOOD_SIZE = 12;
const CORNER_BADGE_SIZE = 14;

const BADGE_FILL = '#FFF3D6';
const BADGE_BORDER = '#D9B98C';
const BADGE_PRIORITY_CAN_BORDER = '#006D68';
const RING_COLOR = '#E37932';
const RING_TRACK_COLOR = 'rgba(227, 121, 50, 0.22)';
const READY_BG = '#137344';
const READY_BORDER = '#FFFFFF';
const PRIORITY_BG = '#FFB51B';
const PRIORITY_INK = '#351B19';

export type DishAssetStatus = 'ready' | 'missing' | 'error';

export interface OrderDishVisual {
  readonly canonicalKey: string;
  readonly countryCode: CountryTheme['countryCode'];
  readonly recipeSlot: RecipeSlotIndex;
  readonly source: ImageSourcePropType | null;
  readonly isRealAsset: boolean;
  readonly assetStatus: DishAssetStatus;
  readonly swatchColor: string;
}

export interface OrderBadgeDetailInput {
  readonly seatId: SeatIndex;
  readonly cityIndex: number;
  readonly recipeSlot: RecipeSlotIndex;
  readonly dishName?: string;
  readonly phase: RoomOrderPhase | null;
  readonly cookProgress?: number;
  readonly remainingSec?: number | null;
  readonly exactPrice?: number | null;
  readonly isPrioritized?: boolean;
  readonly canPrioritize?: boolean;
}

export interface OrderBadgeDetailModel {
  readonly visible: boolean;
  readonly dishName: string;
  readonly statusLabel: string;
  readonly durationLabel: string | null;
  readonly exactPriceLabel: string | null;
  readonly accessibilityLabel: string;
  readonly accessibilityHint: string;
}

export interface OrderBadgeProps {
  readonly seatId: SeatIndex;
  readonly cityIndex: number;
  readonly recipeSlot: RecipeSlotIndex;
  readonly phase: RoomOrderPhase | null;
  readonly dishName?: string;
  readonly dishSources?: readonly (ImageSourcePropType | null)[];
  readonly cookProgress?: number;
  readonly remainingSec?: number | null;
  readonly exactPrice?: number | null;
  readonly isPrioritized?: boolean;
  readonly canPrioritize?: boolean;
  readonly reducedMotion?: boolean;
  readonly accessible?: boolean;
  readonly testID?: string;
}

/**
 * Order bubble is shown ONLY during pre-delivery phases (`queued`, `cooking`,
 * `ready`, `delivering`) and removed once food reaches the customer (`eating` or `null`).
 */
export function shouldShowOrderBadge(phase: RoomOrderPhase | null): boolean {
  return (
    phase === 'queued' ||
    phase === 'cooking' ||
    phase === 'ready' ||
    phase === 'delivering'
  );
}

/**
 * Resolve the exact city+slot dish asset (`dish.<cc>.<slot>`).
 * Never falls back to another city's artwork when a city dish asset is missing.
 */
export function resolveOrderDishVisual(
  cityIndex: number,
  recipeSlot: RecipeSlotIndex,
  dishSources?: readonly (ImageSourcePropType | null)[],
): OrderDishVisual {
  const theme = getCountryTheme(cityIndex);
  const countryCode = theme.countryCode;
  const canonicalKey = `dish.${countryCode}.${recipeSlot}`;
  const swatchColor = theme.dishColors[recipeSlot] ?? theme.dishColors[0];

  const explicitSource = dishSources?.[recipeSlot];
  if (explicitSource != null) {
    return {
      canonicalKey,
      countryCode,
      recipeSlot,
      source: explicitSource,
      isRealAsset: true,
      assetStatus: 'ready',
      swatchColor,
    };
  }

  const mappedSource =
    ICON_SOURCES && Object.prototype.hasOwnProperty.call(ICON_SOURCES, canonicalKey)
      ? ICON_SOURCES[canonicalKey]
      : undefined;

  if (mappedSource != null) {
    return {
      canonicalKey,
      countryCode,
      recipeSlot,
      source: mappedSource,
      isRealAsset: true,
      assetStatus: 'ready',
      swatchColor,
    };
  }

  return {
    canonicalKey,
    countryCode,
    recipeSlot,
    source: null,
    isRealAsset: false,
    assetStatus: 'missing',
    swatchColor,
  };
}

/**
 * Compute right and left semicircular rotation angles (each 0..180 deg) for the
 * pure-View cooking progress ring.
 */
export function computeCookRingAngles(
  progress: number,
  reducedMotion = false,
): { rightDeg: number; leftDeg: number; progressPct: number } {
  const raw = Number.isFinite(progress) ? progress : 0;
  const clamped = Math.min(1, Math.max(0, raw));
  const effective = reducedMotion ? Math.round(clamped * 4) / 4 : clamped;
  const rightDeg = Math.min(1, Math.max(0, effective * 2)) * 180;
  const leftDeg = Math.min(1, Math.max(0, (effective - 0.5) * 2)) * 180;
  const progressPct = Math.round(effective * 100);
  return { rightDeg, leftDeg, progressPct };
}

/**
 * Build full accessible label, status, duration, and exact price model for
 * screen readers, detail actions, and menus.
 */
export function buildOrderBadgeDetailModel(
  input: OrderBadgeDetailInput,
): OrderBadgeDetailModel {
  const visible = shouldShowOrderBadge(input.phase);
  const theme = getCountryTheme(input.cityIndex);
  const dishName = input.dishName?.trim() || theme.recipes[input.recipeSlot];

  let statusLabel = '';
  if (input.phase === 'queued') {
    statusLabel = input.isPrioritized ? 'Öncelikli, sırada' : 'Sırada';
  } else if (input.phase === 'cooking') {
    const { progressPct } = computeCookRingAngles(input.cookProgress ?? 0);
    statusLabel = input.isPrioritized
      ? `Öncelikli, pişiyor (%${progressPct})`
      : `Pişiyor (%${progressPct})`;
  } else if (input.phase === 'ready') {
    statusLabel = input.isPrioritized ? 'Öncelikli, hazır' : 'Hazır';
  } else if (input.phase === 'delivering') {
    statusLabel = input.isPrioritized ? 'Öncelikli, serviste' : 'Serviste';
  }

  const durationLabel =
    visible &&
    input.remainingSec != null &&
    Number.isFinite(input.remainingSec) &&
    input.remainingSec > 0
      ? `${Math.max(1, Math.ceil(input.remainingSec))} sn kaldı`
      : null;

  const exactPriceLabel =
    input.exactPrice != null &&
    Number.isFinite(input.exactPrice) &&
    input.exactPrice > 0
      ? formatExactCurrency(input.exactPrice)
      : null;

  if (!visible) {
    return {
      visible: false,
      dishName,
      statusLabel: '',
      durationLabel: null,
      exactPriceLabel,
      accessibilityLabel: '',
      accessibilityHint: '',
    };
  }

  const parts: string[] = [
    `Koltuk ${input.seatId + 1}`,
    dishName,
    statusLabel,
  ];
  if (durationLabel) {
    parts.push(durationLabel);
  }
  if (exactPriceLabel) {
    parts.push(`bedel ${exactPriceLabel}`);
  }
  parts.push(
    input.canPrioritize
      ? 'öne almak veya ayrıntı için dokun'
      : 'ayrıntı için dokun',
  );

  return {
    visible: true,
    dishName,
    statusLabel,
    durationLabel,
    exactPriceLabel,
    accessibilityLabel: parts.join(', '),
    accessibilityHint: input.canPrioritize
      ? 'Siparişi öne almak veya sipariş ayrıntısını görmek için dokunun'
      : 'Sipariş ayrıntısını görmek için dokunun',
  };
}

export function buildOrderAccessibilityLabel(input: OrderBadgeDetailInput): string {
  return buildOrderBadgeDetailModel(input).accessibilityLabel;
}

function OrderBadgeImpl({
  seatId,
  cityIndex,
  recipeSlot,
  phase,
  dishName,
  dishSources,
  cookProgress = 0,
  remainingSec,
  exactPrice,
  isPrioritized = false,
  canPrioritize = false,
  reducedMotion = false,
  accessible = true,
  testID,
}: OrderBadgeProps) {
  const [erroredSource, setErroredSource] = useState<{
    canonicalKey: string;
    source: ImageSourcePropType;
  } | null>(null);

  if (!shouldShowOrderBadge(phase)) {
    return null;
  }

  const visual = resolveOrderDishVisual(cityIndex, recipeSlot, dishSources);
  const hasError =
    erroredSource !== null &&
    erroredSource.canonicalKey === visual.canonicalKey &&
    erroredSource.source === visual.source;
  const showRealImage = visual.source != null && !hasError;

  const detail = buildOrderBadgeDetailModel({
    seatId,
    cityIndex,
    recipeSlot,
    dishName,
    phase,
    cookProgress,
    remainingSec,
    exactPrice,
    isPrioritized,
    canPrioritize,
  });

  const isCooking = phase === 'cooking';
  const isReadyOrDelivering = phase === 'ready' || phase === 'delivering';
  const ringAngles = isCooking
    ? computeCookRingAngles(cookProgress, reducedMotion)
    : null;

  const showPrioritizableCue = !isPrioritized && canPrioritize;
  const baseId = testID ?? `order-badge-${seatId}`;

  return (
    <View
      testID={baseId}
      pointerEvents="none"
      accessible={accessible}
      accessibilityElementsHidden={accessible ? undefined : true}
      importantForAccessibility={accessible ? undefined : 'no-hide-descendants'}
      accessibilityLabel={accessible ? detail.accessibilityLabel : undefined}
      accessibilityHint={accessible ? detail.accessibilityHint : undefined}
      style={styles.footprint}
    >
      <View
        style={[
          styles.bubble,
          showPrioritizableCue && styles.bubblePrioritizable,
          isCooking && styles.bubbleCooking,
        ]}
      >
        {isCooking && ringAngles ? (
          <View style={styles.ringOverlay} pointerEvents="none">
            <View style={styles.ringTrack} />
            {ringAngles.rightDeg > 0 ? (
              <View style={styles.ringRightMask}>
                <View
                  style={[
                    styles.ringHalfRight,
                    { transform: [{ rotate: `${-135 + ringAngles.rightDeg}deg` }] },
                  ]}
                />
              </View>
            ) : null}
            {ringAngles.leftDeg > 0 ? (
              <View style={styles.ringLeftMask}>
                <View
                  style={[
                    styles.ringHalfLeft,
                    { transform: [{ rotate: `${-135 + ringAngles.leftDeg}deg` }] },
                  ]}
                />
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.dishSlot}>
          {showRealImage && visual.source != null ? (
            <Image
              key={visual.canonicalKey}
              testID={`${baseId}-dish-image`}
              source={visual.source}
              style={styles.dishImage}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              onError={() => {
                if (visual.source != null) {
                  setErroredSource({
                    canonicalKey: visual.canonicalKey,
                    source: visual.source,
                  });
                }
              }}
            />
          ) : (
            <View
              testID={`${baseId}-dish-fallback`}
              style={styles.fallbackPlate}
            >
              <View
                style={[
                  styles.fallbackFood,
                  { backgroundColor: visual.swatchColor },
                ]}
              />
            </View>
          )}
        </View>
      </View>

      {isPrioritized ? (
        <View
          testID={`${baseId}-priority-badge`}
          style={styles.priorityCorner}
          pointerEvents="none"
        >
          <PriorityIcon size={9} color={PRIORITY_INK} />
        </View>
      ) : null}

      {isReadyOrDelivering ? (
        <View
          testID={`${baseId}-ready-badge`}
          style={styles.readyCorner}
          pointerEvents="none"
        >
          <CheckIcon size={9} color="#FFFFFF" />
        </View>
      ) : null}
    </View>
  );
}

export const OrderBadge = memo(OrderBadgeImpl);

const rawStyles = {
  footprint: {
    width: ORDER_BADGE_VISUAL_FOOTPRINT_PT,
    height: ORDER_BADGE_VISUAL_FOOTPRINT_PT,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  bubble: {
    width: ORDER_BADGE_SIZE_PT,
    height: ORDER_BADGE_SIZE_PT,
    borderRadius: ORDER_BADGE_SIZE_PT / 2,
    backgroundColor: BADGE_FILL,
    borderWidth: 1.5,
    borderColor: BADGE_BORDER,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  bubblePrioritizable: {
    borderWidth: 2,
    borderColor: BADGE_PRIORITY_CAN_BORDER,
  },
  bubbleCooking: {
    borderWidth: 0,
  },
  ringOverlay: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
  },
  ringTrack: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_STROKE,
    borderColor: RING_TRACK_COLOR,
  },
  ringRightMask: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    width: RING_SIZE / 2,
    height: RING_SIZE,
    overflow: 'hidden' as const,
  },
  ringHalfRight: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_STROKE,
    borderTopColor: RING_COLOR,
    borderRightColor: RING_COLOR,
    borderBottomColor: 'transparent',
    borderLeftColor: 'transparent',
  },
  ringLeftMask: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    width: RING_SIZE / 2,
    height: RING_SIZE,
    overflow: 'hidden' as const,
  },
  ringHalfLeft: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_STROKE,
    borderTopColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: RING_COLOR,
    borderLeftColor: RING_COLOR,
  },
  dishSlot: {
    width: INNER_PLATE_SIZE,
    height: INNER_PLATE_SIZE,
    borderRadius: INNER_PLATE_SIZE / 2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    overflow: 'hidden' as const,
  },
  dishImage: {
    width: DISH_IMAGE_SIZE,
    height: DISH_IMAGE_SIZE,
  },
  fallbackPlate: {
    width: FALLBACK_PLATE_SIZE,
    height: FALLBACK_PLATE_SIZE,
    borderRadius: FALLBACK_PLATE_SIZE / 2,
    backgroundColor: '#FFFDF7',
    borderWidth: 1,
    borderColor: '#D6C2A3',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  fallbackFood: {
    width: FALLBACK_FOOD_SIZE,
    height: FALLBACK_FOOD_SIZE,
    borderRadius: FALLBACK_FOOD_SIZE / 2,
  },
  priorityCorner: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    width: CORNER_BADGE_SIZE,
    height: CORNER_BADGE_SIZE,
    borderRadius: CORNER_BADGE_SIZE / 2,
    backgroundColor: PRIORITY_BG,
    borderWidth: 1.5,
    borderColor: PRIORITY_INK,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  readyCorner: {
    position: 'absolute' as const,
    bottom: 0,
    right: 0,
    width: CORNER_BADGE_SIZE,
    height: CORNER_BADGE_SIZE,
    borderRadius: CORNER_BADGE_SIZE / 2,
    backgroundColor: READY_BG,
    borderWidth: 1.5,
    borderColor: READY_BORDER,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
};

const styles =
  typeof StyleSheet !== 'undefined' && typeof StyleSheet.create === 'function'
    ? StyleSheet.create(rawStyles)
    : rawStyles;
