import { diningLayout } from './diningLayout';
/**
 * Tur 3 Top Overlay & Touch Target Layer (79_astra_3d_karar.md & 75_astra_tur3_nihai.md).
 *
 * - Draws locks, prices, levels, pure-visual order bubbles, order detail & priority
 *   popover, per-table aggregated 12s tips, and offerer CTA in the final top layer.
 * - Uses shared transform & target descriptors from `touchGeometry.ts` (1:1 hitboxes).
 * - Guarantees >= 44x44 pt hitboxes, strict z-priority non-pass-through, and drag suppression.
 * - Never creates income; only dispatches validated IDs to `RoomCallbacks`.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type ImageSourcePropType,
} from 'react-native';
import {
  ClockIcon,
  CloseIcon,
  CoinIcon,
  PriorityIcon,
  ArrowUpIcon,
  TipIcon,
} from '../components/Icons';
import { ATLAS_SOURCES } from '../../assets/tur3/sources';
import { installedMachines, stationCapacity } from '../config/world';
import { formatCurrency } from '../engine/format';
import {
  OrderBadge,
  buildOrderBadgeDetailModel,
  shouldShowOrderBadge,
} from './OrderBadge';
import { getValidTipIdsForTable, type RoomSceneModel } from './roomEngine';
import {
  machinePoint,
  OFFERER_TOUCH_H,
  OFFERER_TOUCH_W,
  RECIPE_SLOTS_V3,
  TIP_TOUCH_H,
  TIP_TOUCH_W,
  type RoomViewport,
  type ScreenRect,
} from './roomLayout';
import { PALETTE, getCountryTheme } from './themes';
import {
  DRAG_THRESHOLD_PT,
  TOUCH_Z_PRIORITY,
  areInteractiveStatesEqual,
  computeOrderDetailPopoverRect,
  computeRoomTouchTargets,
  computeStandAnchor,
  createTouchGestureGuard,
  createTouchViewport,
  evaluateRoomTouchInteractive,
  formatExactCurrency,
  getRealOffererId,
  projectTouchRect,
  type RoomTouchInteractiveState,
  type StandAnchorPoint,
  type StandSelectionEvent,
  type VisibleWindowRect,
} from './touchGeometry';
import type {
  RecipeSlotIndex,
  RoomCallbacks,
  RoomOrderPhase,
  RoomViewSnapshot,
} from './v3Contract';

export interface RoomTouchLayerV3Props {
  readonly width: number;
  readonly height: number;
  readonly snapshot: RoomViewSnapshot;
  readonly scene: RoomSceneModel;
  readonly selectedRecipeSlot?: RecipeSlotIndex;
  readonly callbacks?: RoomCallbacks;
  readonly viewport?: Partial<RoomViewport>;
  readonly scrollY?: number;
  readonly visibleWindow?: VisibleWindowRect;
  readonly isDragging?: boolean;
  readonly visible?: boolean;
  readonly reducedMotion?: boolean;
  readonly dishSources?: readonly (ImageSourcePropType | null)[];
  readonly recipeUnitPrices?: readonly (number | undefined)[];
  readonly onStandSelect?: (event: StandSelectionEvent) => void;
  readonly onInteractiveStateChange?: (state: RoomTouchInteractiveState) => void;
}

const DISH_SOURCES = ATLAS_SOURCES as Readonly<Record<string, number | undefined>>;


function computeOrderRemainingSec(
  snapshot: RoomViewSnapshot,
  activeTimeSec: number,
  orderId: string,
  phase: RoomOrderPhase | null,
): number | null {
  if (!Number.isFinite(activeTimeSec)) {
    return null;
  }
  const ord = snapshot.orders.find((o) => o.orderId === orderId);
  let endAt: number | null | undefined;
  if (phase === 'cooking') {
    endAt = ord?.cookEndAtSec;
    if (endAt == null) {
      const chef = snapshot.chefs.find((c) => c.orderId === orderId);
      endAt = chef?.cookEndAtSec;
    }
  } else if (phase === 'delivering') {
    endAt = ord?.deliverEndAtSec;
  }
  if (endAt == null || !Number.isFinite(endAt)) {
    return null;
  }
  const rem = endAt - activeTimeSec;
  return rem > 0 ? rem : null;
}

function RoomTouchLayerV3Impl({
  width,
  height,
  snapshot,
  scene,
  selectedRecipeSlot,
  callbacks,
  viewport,
  scrollY = 0,
  visibleWindow,
  isDragging = false,
  visible = true,
  reducedMotion = false,
  dishSources,
  recipeUnitPrices,
  onStandSelect,
  onInteractiveStateChange,
}: RoomTouchLayerV3Props) {
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const gestureGuardRef = useRef(createTouchGestureGuard(DRAG_THRESHOLD_PT));
  const pressInActiveRef = useRef(false);
  const lastInteractiveRef = useRef<RoomTouchInteractiveState | null>(null);
  const prevScrollYRef = useRef(scrollY);

  const vp = useMemo(
    () => createTouchViewport(width, height, { viewport, scrollY }),
    [width, height, viewport, scrollY],
  );
  const theme = useMemo(() => getCountryTheme(snapshot.cityIndex), [snapshot.cityIndex]);
  const count = snapshot.recipes.length;
  const hall = diningLayout(snapshot.cityIndex, count);

  const activeDetailSeat = useMemo(() => {
    if (isDragging || !selectedOrderId || !visible) {
      return null;
    }
    const match = scene.seatStates.find(
      (s) =>
        s.orderId === selectedOrderId &&
        s.tableIndex < snapshot.openTables &&
        s.recipeSlot !== null &&
        shouldShowOrderBadge(s.phase),
    );
    return match ?? null;
  }, [isDragging, scene.seatStates, selectedOrderId, snapshot.openTables, visible]);

  if (selectedOrderId !== null && !activeDetailSeat) {
    setSelectedOrderId(null);
  }

  useEffect(() => {
    if (isDragging) {
      gestureGuardRef.current.markScrolled();
    }
  }, [isDragging]);

  useEffect(() => {
    if (Math.abs(scrollY - prevScrollYRef.current) > 0.5) {
      prevScrollYRef.current = scrollY;
      gestureGuardRef.current.markScrolled();
    }
  }, [scrollY]);

  const detailPopoverRect = useMemo(
    () =>
      activeDetailSeat
        ? computeOrderDetailPopoverRect(
            vp,
            activeDetailSeat.seatId,
            196,
            118,
            8,
            visibleWindow,
            hall.seats,
          )
        : null,
    [activeDetailSeat, vp, visibleWindow, hall.seats],
  );

  const targets = useMemo(
    () =>
      computeRoomTouchTargets(vp, snapshot, scene, {
        visible,
        visibleWindow,
        confirmOrderId: activeDetailSeat?.canPrioritize
          ? activeDetailSeat.orderId
          : null,
        confirmRect: detailPopoverRect,
      }),
    [vp, snapshot, scene, visible, visibleWindow, activeDetailSeat, detailPopoverRect],
  );

  const targetRectById = useMemo(() => {
    const map = new Map<string, ScreenRect>();
    for (const t of targets) {
      map.set(t.id, t.rect);
    }
    return map;
  }, [targets]);

  const interactiveState = useMemo(
    () =>
      evaluateRoomTouchInteractive({
        visible,
        width,
        height,
        isDragging,
        vp,
        scene,
        visibleWindow,
      }),
    [visible, width, height, isDragging, vp, scene, visibleWindow],
  );

  useEffect(() => {
    if (!areInteractiveStatesEqual(lastInteractiveRef.current, interactiveState)) {
      lastInteractiveRef.current = interactiveState;
      onInteractiveStateChange?.(interactiveState);
    }
  }, [interactiveState, onInteractiveStateChange]);

  const handlePressIn = useCallback(
    (e?: GestureResponderEvent) => {
      const nx = e?.nativeEvent?.pageX;
      const ny = e?.nativeEvent?.pageY;
      pressInActiveRef.current = true;
      gestureGuardRef.current.begin(
        typeof nx === 'number' && Number.isFinite(nx) ? nx : Number.NaN,
        typeof ny === 'number' && Number.isFinite(ny) ? ny : Number.NaN,
        scrollY,
      );
    },
    [scrollY],
  );

  const consumeTap = useCallback(
    (e?: GestureResponderEvent): boolean => {
      e?.stopPropagation?.();
      const nx = e?.nativeEvent?.pageX;
      const ny = e?.nativeEvent?.pageY;
      const endX = typeof nx === 'number' && Number.isFinite(nx) ? nx : undefined;
      const endY = typeof ny === 'number' && Number.isFinite(ny) ? ny : undefined;
      if (!pressInActiveRef.current && endX === undefined && endY === undefined) {
        return !isDragging;
      }
      const ok = gestureGuardRef.current.canTriggerTap(endX, endY, isDragging);
      queueMicrotask(() => {
        pressInActiveRef.current = false;
      });
      return ok;
    },
    [isDragging],
  );

  const handleStandPress = useCallback(
    (slotIndex: RecipeSlotIndex, recipeId: string, e?: GestureResponderEvent) => {
      if (!consumeTap(e)) return;
      setSelectedOrderId(null);
      const anchor = computeStandAnchor(vp, slotIndex);
      const event: StandSelectionEvent = { slotIndex, recipeId, anchor };
      onStandSelect?.(event);
      (
        callbacks as
          | (RoomCallbacks & {
              onRecipeSlotSelect?: (ev: StandSelectionEvent) => void;
            })
          | undefined
      )?.onRecipeSlotSelect?.(event);
      (
        callbacks?.onRecipeSlotTap as
          | ((s: RecipeSlotIndex, a?: StandAnchorPoint) => void)
          | undefined
      )?.(slotIndex, anchor);
    },
    [callbacks, consumeTap, onStandSelect, vp],
  );

  if (!visible) {
    return null;
  }

  const activeDetailModel =
    activeDetailSeat && activeDetailSeat.orderId && activeDetailSeat.recipeSlot !== null
      ? buildOrderBadgeDetailModel({
          seatId: activeDetailSeat.seatId,
          cityIndex: snapshot.cityIndex,
          recipeSlot: activeDetailSeat.recipeSlot,
          dishName: snapshot.recipes[activeDetailSeat.recipeSlot]?.name,
          phase: activeDetailSeat.phase,
          cookProgress: activeDetailSeat.cookProgress,
          remainingSec: computeOrderRemainingSec(
            snapshot,
            scene.activeTimeSec,
            activeDetailSeat.orderId,
            activeDetailSeat.phase,
          ),
          exactPrice: recipeUnitPrices?.[activeDetailSeat.recipeSlot],
          isPrioritized: activeDetailSeat.isPrioritized,
          canPrioritize: activeDetailSeat.canPrioritize,
        })
      : null;

  const ui = scene.offererUi;
  const realOfferId = getRealOffererId(ui.offerId);
  const startRect = targetRectById.get('start_service');
  const offererVisible = ui.visible && ui.tappable && realOfferId !== null;
  const offererRect = offererVisible
    ? targetRectById.get(`offerer_${realOfferId}`) ??
      projectTouchRect(vp, { x: ui.x, y: ui.y }, OFFERER_TOUCH_W, OFFERER_TOUCH_H)
    : null;
  const offererRemSec = Math.max(1, Math.ceil(ui.remainingSec));
  const offererIsBoost = ui.rewardKind === 'income_boost_x2';
  const offererBoostMin = Math.max(
    1,
    Math.round((ui.boostSec && ui.boostSec > 0 ? ui.boostSec : 600) / 60),
  );

  return (
    <View style={[styles.layer, { width, height }]} pointerEvents="box-none">
      {/* Only stands in the active restaurant receive touches. */}
      {RECIPE_SLOTS_V3.slice(0, snapshot.recipes.length).map((slot) => {
        const rec =
          snapshot.recipes[slot.slotIndex]?.slotIndex === slot.slotIndex
            ? snapshot.recipes[slot.slotIndex]
            : snapshot.recipes.find((r) => r.slotIndex === slot.slotIndex);
        const r = targetRectById.get(`stand_${slot.slotIndex}`);
        if (!rec || !r) return null;
        const recipeId = rec.recipeId;
        if (rec.unlockTile) {
          const ready = rec.unlockTile === 'ready';
          const icon = DISH_SOURCES[`dish.${theme.countryCode}.${slot.slotIndex}`];
          return (
            <Pressable
              key={`unlock_${slot.slotIndex}`}
              testID={`room-unlock-${slot.slotIndex}`}
              accessibilityRole="button"
              accessibilityLabel={`${rec.name}, yeni tezgâh, ${formatExactCurrency(rec.unlockCost)}${ready ? ', açılabilir' : ''}`}
              onPressIn={handlePressIn}
              onPress={(e) => handleStandPress(slot.slotIndex, recipeId, e)}
              style={[styles.target, styles.unlockTile, { left: r.left, top: r.top, width: r.width, height: r.height }]}
            >
              {icon !== undefined && <Image source={icon} style={styles.levelDish} resizeMode="contain" />}
              <Text style={styles.tilePrice} numberOfLines={1} adjustsFontSizeToFit>{formatCurrency(rec.unlockCost)}</Text>
              {ready && (
                <View style={[styles.upgradeDot, styles.tileArrow]} pointerEvents="none">
                  <ArrowUpIcon size={17} color="#FFFFFF" />
                </View>
              )}
            </Pressable>
          );
        }
        const selected = selectedRecipeSlot === slot.slotIndex;
        const shortName = theme.shortRecipes[slot.slotIndex];
        const recipeTitle = rec?.name ?? shortName;
        const accessibilityLabel = `${recipeTitle}, seviye ${rec.level}${rec.canUpgrade ? ', yükseltilebilir' : ''}`;

        return (
          <Pressable
            key={`slot_${slot.slotIndex}`}
            testID={`room-stand-${slot.slotIndex}`}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ selected }}
            onPressIn={handlePressIn}
            onPress={(e) => handleStandPress(slot.slotIndex, recipeId, e)}
            style={[
              styles.target,
              {
                zIndex: TOUCH_Z_PRIORITY.stand,
                left: r.left,
                top: r.top,
                width: r.width,
                height: r.height,
              },
            ]}
          >
            {rec.canUpgrade && (
              <View testID={`room-upgrade-${slot.slotIndex}`} style={styles.upgradeDot} pointerEvents="none">
                <ArrowUpIcon size={17} color="#FFFFFF" />
              </View>
            )}
              <View style={styles.recipeBadge} pointerEvents="none">
                <View
                  style={[
                    styles.levelPill,
                    rec.maxed && styles.levelPillMaxed,
                    selected && styles.levelPillSelected,
                  ]}
                >
                  {/* Kullanıcı: yemeğin adı yerine resmi (+ seviye). Resim yoksa kısa ad. */}
                  <View style={styles.levelRow}>
                    {DISH_SOURCES[`dish.${theme.countryCode}.${slot.slotIndex}`] !== undefined ? (
                      <Image
                        source={DISH_SOURCES[`dish.${theme.countryCode}.${slot.slotIndex}`]}
                        style={styles.levelDish}
                        resizeMode="contain"
                      />
                    ) : (
                      <Text style={styles.levelText} numberOfLines={1} allowFontScaling={false}>
                        {shortName}
                      </Text>
                    )}
                    <Text style={styles.levelText} numberOfLines={1} allowFontScaling={false}>
                      {rec.level}
                    </Text>
                  </View>
                </View>
              </View>
          </Pressable>
        );
      })}

      {snapshot.recipes.map(rec => {
        if (!rec.unlocked) return null;
        const index = installedMachines(rec);
        if (index < 1 || index >= stationCapacity(rec.level)) return null;
        const m = machinePoint(rec.slotIndex, index);
        const box = projectTouchRect(vp, { x: m.x, y: m.y - 22 }, 48, 46);
        return (
          <Pressable key={`crate_${rec.slotIndex}_${index}`}
            testID={`room-install-${rec.slotIndex}-${index}`}
            accessibilityRole="button"
            accessibilityLabel={`${rec.name}, ${index + 1}. makineyi kur`}
            onPressIn={handlePressIn}
            onPress={event => {
              if (consumeTap(event)) callbacks?.onInstallMachine?.(rec.slotIndex, index);
            }}
            style={[styles.target, { ...box, zIndex: TOUCH_Z_PRIORITY.stand + 1 }]}
          />
        );
      })}

      {/* 3. 8 Seated Customer Order Bubbles (pure visual bubble inside >=44x44 Pressable) */}
      {hall.seats.map((seat) => {
        if (seat.tableIndex >= snapshot.openTables) return null;
        if (scene.drawList.some(item => item.kind === 'walking_guest' && item.seatId === seat.seatId && item.walkPhase !== 'out')) return null;
        const direct = scene.seatStates[seat.seatId];
        const st =
          direct?.seatId === seat.seatId
            ? direct
            : scene.seatStates.find((s) => s.seatId === seat.seatId);
        if (!st || !st.orderId || st.recipeSlot === null || !shouldShowOrderBadge(st.phase)) {
          return null;
        }

        const r =
          targetRectById.get(`seat_${seat.seatId}`) ??
          projectTouchRect(vp, seat.touchCenter, seat.touchW, seat.touchH);
        const recSlot = st.recipeSlot;
        const orderId = st.orderId;
        const remainingSec = computeOrderRemainingSec(
          snapshot,
          scene.activeTimeSec,
          orderId,
          st.phase,
        );
        const detail = buildOrderBadgeDetailModel({
          seatId: seat.seatId,
          cityIndex: snapshot.cityIndex,
          recipeSlot: recSlot,
          dishName: snapshot.recipes[recSlot]?.name,
          phase: st.phase,
          cookProgress: st.cookProgress,
          remainingSec,
          exactPrice: recipeUnitPrices?.[recSlot],
          isPrioritized: st.isPrioritized,
          canPrioritize: st.canPrioritize,
        });

        return (
          <Pressable
            key={`seat_${seat.seatId}`}
            testID={`room-seat-order-${seat.seatId}`}
            accessibilityRole="button"
            accessibilityLabel={detail.accessibilityLabel}
            accessibilityHint={detail.accessibilityHint}
            accessibilityState={{
              selected: st.isPrioritized || selectedOrderId === orderId,
            }}
            onPressIn={handlePressIn}
            onPress={(e) => {
              if (!consumeTap(e)) return;
              setSelectedOrderId((prev) => (prev === orderId ? null : orderId));
            }}
            style={[
              styles.target,
              styles.centerTarget,
              {
                zIndex: TOUCH_Z_PRIORITY.seat_order,
                left: r.left,
                top: r.top,
                width: r.width,
                height: r.height,
              },
            ]}
          >
            <OrderBadge
              seatId={seat.seatId}
              cityIndex={snapshot.cityIndex}
              recipeSlot={recSlot}
              phase={st.phase}
              dishName={detail.dishName}
              dishSources={dishSources}
              cookProgress={st.cookProgress}
              remainingSec={remainingSec}
              exactPrice={recipeUnitPrices?.[recSlot]}
              isPrioritized={st.isPrioritized}
              canPrioritize={st.canPrioritize}
              reducedMotion={reducedMotion}
              accessible={false}
            />
          </Pressable>
        );
      })}

      {/* 4. Per-Table Aggregated Tip Targets (12s active lifetime, single button per table) */}
      {scene.tipGroups.map((group) => {
        const tbl = hall.tables[group.tableIndex];
        if (!tbl) return null;
        const r =
          targetRectById.get(`tip_table_${group.tableIndex}`) ??
          projectTouchRect(vp, tbl.tipPoint, TIP_TOUCH_W, TIP_TOUCH_H);
        const remSec = Math.max(1, Math.ceil(group.minRemainingSec));
        return (
          <Pressable
            key={`tip_table_${group.tableIndex}`}
            testID={`room-tip-table-${group.tableIndex}`}
            accessibilityRole="button"
            accessibilityLabel={`Masa ${group.tableIndex + 1} bahşiş, ${formatExactCurrency(group.totalAmount)}, ${group.count} adet, ${remSec} saniye kaldı`}
            onPressIn={handlePressIn}
            onPress={(e) => {
              if (!consumeTap(e)) return;
              setSelectedOrderId(null);
              const validIds = getValidTipIdsForTable(
                snapshot,
                group.tableIndex,
                snapshot.activeTimeSec,
              );
              if (validIds.length === 0) return;
              callbacks?.onCollectTips?.(group.tableIndex, validIds);
            }}
            style={[
              styles.target,
              styles.centerTarget,
              {
                zIndex: TOUCH_Z_PRIORITY.tip,
                left: r.left,
                top: r.top,
                width: r.width,
                height: r.height,
              },
            ]}
          >
            <View style={styles.wideCenter} pointerEvents="none">
              <View style={styles.tipPill}>
                <TipIcon size={13} color={PALETTE.priorityGold} />
                <Text style={styles.tipText} numberOfLines={1} allowFontScaling={false}>
                  {group.count > 1 ? `×${group.count} ` : ''}
                  {remSec}sn
                </Text>
              </View>
            </View>
          </Pressable>
        );
      })}

      {/* 5. Offerer Target at Courtyard Door */}
      {offererVisible && offererRect && realOfferId !== null ? (
        <Pressable
          testID="room-offerer-cta"
          accessibilityRole="button"
          accessibilityLabel={
            offererIsBoost
              ? `Ziyaretçi, ${offererBoostMin} dakika ×2 gelir desteği, ziyaret için ${offererRemSec} saniye kaldı`
              : `Ziyaretçi, ${formatExactCurrency(ui.rewardCash)}, ${offererRemSec} saniye kaldı`
          }
          onPressIn={handlePressIn}
          onPress={(e) => {
            if (!consumeTap(e)) return;
            setSelectedOrderId(null);
            callbacks?.onOffererTap?.(realOfferId);
          }}
          style={[
            styles.target,
            styles.centerTarget,
            {
              zIndex: TOUCH_Z_PRIORITY.offerer,
              left: offererRect.left,
              top: offererRect.top,
              width: offererRect.width,
              height: offererRect.height,
            },
          ]}
        >
          <View style={styles.wideCenter} pointerEvents="none">
            {offererIsBoost ? (
              <View style={styles.boostStack}>
                <View style={[styles.offererPill, styles.boostPill]}>
                  <ClockIcon size={11} color="#FFFFFF" />
                  <Text style={styles.offererText} numberOfLines={1} allowFontScaling={false}>
                    ×2 · {offererBoostMin} dk
                  </Text>
                </View>
                <Text style={styles.visitText} numberOfLines={1} allowFontScaling={false}>
                  ziyaret {offererRemSec}sn
                </Text>
              </View>
            ) : (
              <View style={[styles.offererPill, styles.cashOfferPill]}>
                <CoinIcon size={12} />
                <Text style={styles.offererText} numberOfLines={1} allowFontScaling={false}>
                  +{formatCurrency(ui.rewardCash)} · {offererRemSec}sn
                </Text>
              </View>
            )}
          </View>
        </Pressable>
      ) : null}

      {/* 6. Order Detail & Priority Popover (non-pass-through, dynamic font-scale ready) */}
      {activeDetailSeat && activeDetailModel && detailPopoverRect ? (
        <View
          testID="order-detail-popover"
          pointerEvents="auto"
          onStartShouldSetResponder={() => true}
          style={[
            styles.detailPopover,
            {
              zIndex: TOUCH_Z_PRIORITY.priority_confirm,
              left: detailPopoverRect.left,
              top: detailPopoverRect.top,
              minWidth: detailPopoverRect.width,
              maxWidth: Math.max(detailPopoverRect.width, width - 16),
            },
          ]}
        >
          <View style={styles.popoverHeader}>
            <Text
              style={styles.popoverTitle}
              allowFontScaling={true}
              maxFontSizeMultiplier={2}
            >
              {activeDetailModel.dishName}
            </Text>
            <Pressable
              testID="order-detail-close"
              accessibilityRole="button"
              accessibilityLabel="Sipariş ayrıntısını kapat"
              onPressIn={handlePressIn}
              onPress={(e) => {
                if (!consumeTap(e)) return;
                setSelectedOrderId(null);
              }}
              style={styles.popoverCloseBtn}
            >
              <CloseIcon size={14} color={PALETTE.ink} />
            </Pressable>
          </View>
          <Text
            style={styles.popoverMeta}
            allowFontScaling={true}
            maxFontSizeMultiplier={2}
          >
            {activeDetailModel.durationLabel
              ? `${activeDetailModel.statusLabel} · ${activeDetailModel.durationLabel}`
              : activeDetailModel.statusLabel}
          </Text>
          {activeDetailModel.exactPriceLabel ? (
            <Text
              style={styles.popoverPrice}
              allowFontScaling={true}
              maxFontSizeMultiplier={2}
            >
              Bedel: {activeDetailModel.exactPriceLabel}
            </Text>
          ) : null}
          {activeDetailSeat.canPrioritize && activeDetailSeat.orderId ? (
            <Pressable
              testID="order-detail-prioritize"
              accessibilityRole="button"
              accessibilityLabel={`${activeDetailModel.dishName} siparişini öne al`}
              onPressIn={handlePressIn}
              onPress={(e) => {
                if (!consumeTap(e)) return;
                const orderId = activeDetailSeat.orderId;
                setSelectedOrderId(null);
                if (orderId) {
                  callbacks?.onPrioritizeOrder?.(orderId);
                }
              }}
              style={styles.priorityCta}
            >
              <PriorityIcon size={13} color="#FFFFFF" />
              <Text
                style={styles.priorityCtaText}
                allowFontScaling={true}
                maxFontSizeMultiplier={2}
              >
                Öne al
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* 7. Fresh-Launch "Servisi başlat" Single CTA */}
      {!snapshot.serviceStarted ? (
        <View
          style={[
            styles.startWrap,
            {
              zIndex: TOUCH_Z_PRIORITY.start_service,
              top: startRect ? startRect.top : '38%',
            },
          ]}
          pointerEvents="box-none"
        >
          <Pressable
            testID="room-start-service-cta"
            accessibilityRole="button"
            accessibilityLabel="Servisi başlat"
            onPressIn={handlePressIn}
            onPress={(e) => {
              if (!consumeTap(e)) return;
              setSelectedOrderId(null);
              callbacks?.onStartService?.();
            }}
            style={[
              styles.startButton,
              startRect ? { minWidth: startRect.width } : null,
            ]}
          >
            <Text
              style={styles.startButtonText}
              allowFontScaling={true}
              maxFontSizeMultiplier={2}
            >
              Servisi başlat
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export const RoomTouchLayerV3 = memo(RoomTouchLayerV3Impl);

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  target: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  centerTarget: {
    justifyContent: 'center',
  },
  unlockTile: {
    justifyContent: 'center',
    zIndex: TOUCH_Z_PRIORITY.stand,
    backgroundColor: 'rgba(255,248,222,0.78)',
    borderStyle: 'dashed',
    borderWidth: 2,
    borderRadius: 9,
    borderColor: '#99643F',
  },
  tilePrice: { color: PALETTE.ink, fontSize: 12, fontWeight: '900' },
  tileArrow: { left: -10, top: -10 },
  upgradeDot: {
    position: 'absolute',
    top: 0,
    left: '19%',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E33732',
    borderBottomWidth: 2,
    borderColor: '#AD211D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeBadge: {
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  wideCenter: {
    position: 'absolute',
    left: -36,
    right: -36,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelPill: {
    maxWidth: '100%',
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: 'rgba(246, 232, 207, 0.94)',
    borderWidth: 1.2,
    borderColor: PALETTE.ink,
  },
  levelPillMaxed: {
    backgroundColor: PALETTE.sesame,
    borderColor: PALETTE.copper,
  },
  levelPillSelected: {
    borderColor: PALETTE.cini,
    borderWidth: 2,
  },
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  levelDish: {
    width: 22,
    height: 22,
  },
  levelText: {
    fontSize: 10,
    fontWeight: '800',
    color: PALETTE.ink,
    fontVariant: ['tabular-nums'],
  },
  detailPopover: {
    position: 'absolute',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#FFFBF2',
    borderWidth: 1.5,
    borderColor: PALETTE.ink,
    shadowColor: '#293448',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 12,
    gap: 4,
  },
  popoverHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  popoverTitle: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '800',
    color: PALETTE.ink,
  },
  popoverCloseBtn: {
    minWidth: 44,
    minHeight: 44,
    marginRight: -6,
    marginVertical: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popoverMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: PALETTE.ink,
  },
  popoverPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.copper,
    fontVariant: ['tabular-nums'],
  },
  priorityCta: {
    minWidth: 44,
    minHeight: 44,
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: PALETTE.cini,
    borderWidth: 1.5,
    borderColor: PALETTE.cream,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  priorityCtaText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  tipPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: PALETTE.tipGreen,
    borderWidth: 1.5,
    borderColor: PALETTE.cream,
  },
  tipText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  offererPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: PALETTE.offerTeal,
    borderWidth: 1.5,
    borderColor: PALETTE.sesame,
  },
  cashOfferPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  offererText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  boostPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  boostStack: {
    alignItems: 'center',
    gap: 1,
  },
  visitText: {
    fontSize: 9,
    fontWeight: '700',
    color: PALETTE.ink,
    backgroundColor: 'rgba(246, 232, 207, 0.9)',
    borderRadius: 6,
    paddingHorizontal: 4,
    fontVariant: ['tabular-nums'],
  },
  startWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '38%',
    alignItems: 'center',
  },
  startButton: {
    minWidth: 148,
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: PALETTE.cini,
    borderWidth: 2,
    borderColor: PALETTE.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
