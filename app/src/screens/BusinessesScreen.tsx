/**
 * Avlu ekranı (Tur 3): üstte Skia oda (RoomV3), altta Standlar / Salon / Ekip paneli.
 * - Oda görünümü motor seçicisinden (`selectRoomView`) gelir; oda hiçbir sayı üretmez.
 * - Oda dokunuşları yalnız store komutlarını çağırır: servisi başlat, öne al, bahşiş topla, teklifçi.
 * - Stand dokunuşu yerinde StandCard açar; kilitli masaya dokunmak Salon sekmesini açar ve vurgular.
 */
import { FULL_CONTENT_CONFIG } from '../config/content';
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import {
  CourtyardPanel,
  type CourtyardSectionAlias,
  type CourtyardSubTab,
  normalizeCourtyardSection,
} from '../components/CourtyardPanel';
import { OffererModal } from '../components/OffererModal';
import { useActiveWindow, useWindowSlot } from '../components/presentation';
import { StandCard, type StandAnchorRect } from '../components/StandCard';
import type { RecipeSlot } from '../components/tur3Contract';
import { haptic, useReducedMotion } from '../components/ui';
import { selectRoomView } from '../engine/selectors';
import { RoomV3 } from '../room';
import type { RoomVisibleBounds } from '../room/RoomV3';
import { makeViewport, RECIPE_SLOTS_V3, worldToScreenV3 } from '../room/roomLayout';
import type { RecipeSlotIndex, RoomCallbacks, TableIndex } from '../room/v3Contract';
import { analytics } from '../services/analytics';
import { useGameStore } from '../store/useGameStore';

export interface CourtyardFocusTarget {
  /** Hedef bölüm: 'stands' | 'hall' | 'crew' */
  section: CourtyardSectionAlias;
  /** Sıfır tabanlı satır indeksi: stands 0..5, hall 0..3, crew 0 (Şefler) | 1 (Garsonlar) */
  rowIndex: number;
  /** Aynı hedefe art arda dokunuşu tetiklemek için artan istek sayacı */
  requestId: number;
  /** true ve section==='stands' ise paneli açmak yerine o standın yerinde kartını açar (varsayılan: false) */
  openStandCard?: boolean;
}

export interface BusinessesScreenProps {
  /** 1..6 seçili tarif yuvası (kontrollü kullanım için; verilmezse yerel). */
  selectedSlot?: RecipeSlot;
  onSelectSlot?: (slot: RecipeSlot) => void;
  compact?: boolean;
  /** Bir tam ekran sayfa odayı örttüğünde false: oda animasyon döngüsü durur ve odak kapanır. */
  roomVisible?: boolean;
  /** Odada kilitli masaya dokunulunca Salon'a atlayıp o masayı vurgulamak için (0 tabanlı). */
  focusedTableIndex?: number | null;
  onClearFocusedTable?: () => void;
  subTab?: CourtyardSubTab;
  onSubTabChange?: (tab: CourtyardSubTab) => void;
  reducedMotion?: boolean;
  /** Görev kartından gelen bölüm/satır hedefi. */
  focusTarget?: CourtyardFocusTarget | null;
  onClearFocusTarget?: () => void;
  /**
   * Tek pencere sahibi ziyaretçi penceresini kökte yönetiyorsa bu callback verilir.
   * Verilmezse BusinessesScreen yerel OffererModal yedeğini kullanır.
   */
  onOpenOfferer?: (offerId: string) => void;
  /**
   * Avlu odasının görünür/çizilebilir ve dokunulabilir olduğu anları bildirir.
   * StandCard açıkken oda görünür kalır (ekonomi ve sahne sürer).
   */
  onRoomInteractableChange?: (interactable: boolean) => void;
}

export function computeFallbackStandAnchor(
  slotIndex: RecipeSlotIndex,
  roomW: number,
  roomH: number,
  scrollY = 0,
  contentHeight?: number,
): StandAnchorRect {
  const safeW = Math.max(1, roomW);
  const safeH = Math.max(1, roomH);
  const safeContentH =
    contentHeight !== undefined && contentHeight > safeH ? contentHeight : safeH;
  const slotLayout = RECIPE_SLOTS_V3[slotIndex] ?? RECIPE_SLOTS_V3[0];
  const vp = makeViewport(safeW, safeContentH);
  const screenPt = worldToScreenV3(vp, { x: slotLayout.x, y: slotLayout.y });
  return {
    x: screenPt.x,
    y: screenPt.y - scrollY,
    width: Math.max(44, slotLayout.touchW * vp.scale),
    height: Math.max(44, slotLayout.touchH * vp.scale),
    containerW: safeW,
    containerH: safeH,
    scrollY,
  };
}

/**
 * Converts a room-container or previously-scrolled stand anchor into visible viewport coordinates
 * without double-subtracting `scrollY`.
 */
export function adjustStandAnchorForScroll(
  anchor: StandAnchorRect,
  visibleScrollY: number,
  containerW: number,
  containerH: number,
): StandAnchorRect {
  const safeScrollY = Number.isFinite(visibleScrollY) ? Math.max(0, visibleScrollY) : 0;
  const anchorScrollY =
    typeof anchor.scrollY === 'number' && Number.isFinite(anchor.scrollY) ? anchor.scrollY : 0;
  const deltaScroll = safeScrollY - anchorScrollY;
  return {
    ...anchor,
    y: anchor.y - deltaScroll,
    containerW: containerW > 0 ? containerW : anchor.containerW,
    containerH: containerH > 0 ? containerH : anchor.containerH,
    scrollY: safeScrollY,
  };
}

export interface CourtyardUiState {
  selectedSlot: RecipeSlot;
  standCardSlot: RecipeSlot | null;
  standCardAnchor: StandAnchorRect | null;
  panelExpanded: boolean;
  subTab: CourtyardSubTab;
  focusedTableIndex: number | null;
  focusedCrewIndex: number | null;
  firstTipCollected: boolean;
  activeOfferId: string | null;
}

export function createInitialCourtyardUiState(
  initialSubTab: CourtyardSubTab = 'upgrades',
): CourtyardUiState {
  return {
    selectedSlot: 1,
    standCardSlot: null,
    standCardAnchor: null,
    panelExpanded: false,
    subTab: initialSubTab,
    focusedTableIndex: null,
    focusedCrewIndex: null,
    firstTipCollected: false,
    activeOfferId: null,
  };
}

export type CourtyardUiAction =
  | { type: 'TAP_STAND'; slot: RecipeSlot; anchor: StandAnchorRect }
  | { type: 'CLOSE_STAND_CARD' }
  | { type: 'SWITCH_STAND_CARD'; slot: RecipeSlot; anchor: StandAnchorRect }
  | { type: 'TAP_LOCKED_TABLE'; tableIndex: number }
  | {
      type: 'APPLY_FOCUS_TARGET';
      section: CourtyardSectionAlias;
      rowIndex: number;
      openStandCard?: boolean;
      anchor?: StandAnchorRect;
    }
  | { type: 'SET_PANEL_EXPANDED'; expanded: boolean }
  | { type: 'SET_SUB_TAB'; subTab: CourtyardSubTab }
  | { type: 'SELECT_SLOT'; slot: RecipeSlot }
  | { type: 'CLEAR_TABLE_FOCUS' }
  | { type: 'CLEAR_CREW_FOCUS' }
  | { type: 'TIP_COLLECTED' }
  | { type: 'ROOM_HIDDEN'; preserveOfferer?: boolean }
  | { type: 'OPEN_OFFERER'; offerId: string }
  | { type: 'CLOSE_OFFERER' };

function clampRecipeSlotFromRow(rowIndex: number): RecipeSlot {
  const clamped = Math.max(1, Math.min(6, Math.floor(rowIndex) + 1));
  return clamped as RecipeSlot;
}

export function courtyardUiReducer(
  state: CourtyardUiState,
  action: CourtyardUiAction,
): CourtyardUiState {
  switch (action.type) {
    case 'TAP_STAND':
      return {
        ...state,
        selectedSlot: action.slot,
        standCardSlot: action.slot,
        standCardAnchor: action.anchor,
        focusedTableIndex: null,
      };
    case 'CLOSE_STAND_CARD':
      if (state.standCardSlot === null && state.standCardAnchor === null) return state;
      return {
        ...state,
        standCardSlot: null,
        standCardAnchor: null,
      };
    case 'SWITCH_STAND_CARD':
      return {
        ...state,
        selectedSlot: action.slot,
        standCardSlot: action.slot,
        standCardAnchor: action.anchor,
      };
    case 'TAP_LOCKED_TABLE': {
      const tableIndex = Math.max(0, Math.min(3, Math.floor(action.tableIndex)));
      return {
        ...state,
        standCardSlot: null,
        standCardAnchor: null,
        panelExpanded: true,
        subTab: 'hall',
        focusedTableIndex: tableIndex,
        focusedCrewIndex: null,
      };
    }
    case 'APPLY_FOCUS_TARGET': {
      const section = normalizeCourtyardSection(action.section);
      if (section === 'upgrades') {
        return { ...state, panelExpanded: true, subTab: section, standCardSlot: null,
          standCardAnchor: null, focusedTableIndex: null, focusedCrewIndex: null };
      }
      if (section === 'stands' && action.openStandCard) {
        const slot = clampRecipeSlotFromRow(action.rowIndex);
        const slotIdx = (slot - 1) as RecipeSlotIndex;
        return {
          ...state,
          selectedSlot: slot,
          standCardSlot: slot,
          standCardAnchor: action.anchor ?? computeFallbackStandAnchor(slotIdx, 375, 460, 0),
          focusedTableIndex: null,
          focusedCrewIndex: null,
        };
      }
      if (section === 'stands') {
        const slot = clampRecipeSlotFromRow(action.rowIndex);
        return {
          ...state,
          standCardSlot: null,
          standCardAnchor: null,
          panelExpanded: true,
          subTab: 'stands',
          selectedSlot: slot,
          focusedTableIndex: null,
          focusedCrewIndex: null,
        };
      }
      if (section === 'hall') {
        const tableIndex = Math.max(0, Math.min(3, Math.floor(action.rowIndex)));
        return {
          ...state,
          standCardSlot: null,
          standCardAnchor: null,
          panelExpanded: true,
          subTab: 'hall',
          focusedTableIndex: tableIndex,
          focusedCrewIndex: null,
        };
      }
      const crewIndex = Math.max(0, Math.min(1, Math.floor(action.rowIndex)));
      return {
        ...state,
        standCardSlot: null,
        standCardAnchor: null,
        panelExpanded: true,
        subTab: 'crew',
        focusedTableIndex: null,
        focusedCrewIndex: crewIndex,
      };
    }
    case 'SET_PANEL_EXPANDED':
      if (action.expanded) {
        return {
          ...state,
          panelExpanded: true,
          standCardSlot: null,
          standCardAnchor: null,
        };
      }
      return {
        ...state,
        panelExpanded: false,
      };
    case 'SET_SUB_TAB':
      return {
        ...state,
        subTab: action.subTab,
        focusedTableIndex: action.subTab === 'hall' ? state.focusedTableIndex : null,
        focusedCrewIndex: action.subTab === 'crew' ? state.focusedCrewIndex : null,
      };
    case 'SELECT_SLOT':
      return {
        ...state,
        selectedSlot: action.slot,
      };
    case 'CLEAR_TABLE_FOCUS':
      return state.focusedTableIndex === null ? state : { ...state, focusedTableIndex: null };
    case 'CLEAR_CREW_FOCUS':
      return state.focusedCrewIndex === null ? state : { ...state, focusedCrewIndex: null };
    case 'TIP_COLLECTED':
      return state.firstTipCollected ? state : { ...state, firstTipCollected: true };
    case 'ROOM_HIDDEN':
      return {
        ...state,
        standCardSlot: null,
        standCardAnchor: null,
        activeOfferId: action.preserveOfferer ? state.activeOfferId : null,
      };
    case 'OPEN_OFFERER':
      return {
        ...state,
        standCardSlot: null,
        standCardAnchor: null,
        activeOfferId: action.offerId,
      };
    case 'CLOSE_OFFERER':
      return state.activeOfferId === null ? state : { ...state, activeOfferId: null };
  }
}

export function BusinessesScreen({
  selectedSlot,
  onSelectSlot,
  compact,
  roomVisible = true,
  focusedTableIndex,
  onClearFocusedTable,
  subTab,
  onSubTabChange,
  reducedMotion,
  focusTarget,
  onClearFocusTarget,
  onOpenOfferer,
  onRoomInteractableChange,
}: BusinessesScreenProps) {
  const systemReducedMotion = useReducedMotion();
  const [ui, dispatch] = useReducer(
    courtyardUiReducer,
    subTab ?? 'upgrades',
    createInitialCourtyardUiState,
  );
  const [roomSize, setRoomSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [visibleBounds, setVisibleBounds] = useState<RoomVisibleBounds | null>(null);
  const lastFocusRequestIdRef = useRef<number | null>(null);

  const activeSlot = selectedSlot ?? ui.selectedSlot;
  const activeTable = focusedTableIndex === undefined ? ui.focusedTableIndex : focusedTableIndex;
  const activeSubTab = subTab ?? ui.subTab;

  const currentOfferId = useGameStore((s) => s.service.activeOffer?.offerId);
  const activeWindow = useActiveWindow();
  const wantLocalOfferer = Boolean(
    !onOpenOfferer && ui.activeOfferId && ui.activeOfferId === currentOfferId,
  );
  const offererSlotActive = useWindowSlot('offer', wantLocalOfferer);

  const effectiveRoomW =
    visibleBounds && visibleBounds.width > 0 ? visibleBounds.width : roomSize.w;
  const effectiveRoomH =
    visibleBounds && visibleBounds.height > 0 ? visibleBounds.height : roomSize.h;
  const effectiveScrollY = visibleBounds ? visibleBounds.scrollY : 0;
  const effectiveContentH =
    visibleBounds && visibleBounds.contentHeight > 0
      ? visibleBounds.contentHeight
      : effectiveRoomH;

  useEffect(() => {
    analytics.track('screen_view', { screen: 'courtyard' });
  }, []);

  useEffect(() => {
    if (!roomVisible) {
      const preserveOfferer = activeWindow === 'offer' || activeWindow === 'ad';
      dispatch({ type: 'ROOM_HIDDEN', preserveOfferer });
    }
  }, [roomVisible, activeWindow]);

  const roomInteractable = visibleBounds
    ? Boolean(roomVisible && visibleBounds.interactable)
    : Boolean(roomVisible);

  useEffect(() => {
    onRoomInteractableChange?.(roomInteractable);
  }, [roomInteractable, onRoomInteractableChange]);

  useEffect(() => {
    if (focusedTableIndex !== undefined && focusedTableIndex !== null) {
      dispatch({ type: 'TAP_LOCKED_TABLE', tableIndex: focusedTableIndex });
    }
  }, [focusedTableIndex]);

  useEffect(() => {
    if (!focusTarget) return;
    if (lastFocusRequestIdRef.current === focusTarget.requestId) return;
    lastFocusRequestIdRef.current = focusTarget.requestId;

    const normalized = normalizeCourtyardSection(focusTarget.section);
    const slotIdx = Math.max(0, Math.min(5, Math.floor(focusTarget.rowIndex))) as RecipeSlotIndex;
    const anchor =
      normalized === 'stands' && focusTarget.openStandCard
        ? computeFallbackStandAnchor(
            slotIdx,
            effectiveRoomW > 0 ? effectiveRoomW : 375,
            effectiveRoomH > 0 ? effectiveRoomH : 460,
            effectiveScrollY,
            effectiveContentH > 0 ? effectiveContentH : undefined,
          )
        : undefined;

    dispatch({
      type: 'APPLY_FOCUS_TARGET',
      section: focusTarget.section,
      rowIndex: focusTarget.rowIndex,
      openStandCard: focusTarget.openStandCard,
      anchor,
    });

    if (normalized === 'stands') {
      onSelectSlot?.((slotIdx + 1) as RecipeSlot);
    }
    if (!focusTarget.openStandCard) {
      onSubTabChange?.(normalized);
    }
    onClearFocusTarget?.();
  }, [
    focusTarget,
    effectiveRoomW,
    effectiveRoomH,
    effectiveScrollY,
    effectiveContentH,
    onSelectSlot,
    onSubTabChange,
    onClearFocusTarget,
  ]);

  const onRoomLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setRoomSize((prev) =>
      Math.abs(prev.w - width) < 1 && Math.abs(prev.h - height) < 1
        ? prev
        : { w: width, h: height },
    );
  }, []);

  const handleVisibleBoundsChange = useCallback((bounds: RoomVisibleBounds) => {
    setVisibleBounds((prev) => {
      if (
        prev &&
        Math.abs(prev.width - bounds.width) < 0.5 &&
        Math.abs(prev.height - bounds.height) < 0.5 &&
        Math.abs(prev.scrollY - bounds.scrollY) < 0.5 &&
        Math.abs(prev.contentHeight - bounds.contentHeight) < 0.5 &&
        prev.canScroll === bounds.canScroll &&
        prev.ready === bounds.ready &&
        prev.interactable === bounds.interactable
      ) {
        return prev;
      }
      return bounds;
    });
  }, []);

  const handleRecipeSlotTap = useCallback(
    (slotIndex: RecipeSlotIndex, anchor?: StandAnchorRect) => {
      const slot = (slotIndex + 1) as RecipeSlot;
      const resolvedAnchor = anchor
        ? adjustStandAnchorForScroll(anchor, effectiveScrollY, effectiveRoomW, effectiveRoomH)
        : computeFallbackStandAnchor(
            slotIndex,
            effectiveRoomW,
            effectiveRoomH,
            effectiveScrollY,
            effectiveContentH,
          );
      dispatch({ type: 'TAP_STAND', slot, anchor: resolvedAnchor });
      onClearFocusedTable?.();
      onSelectSlot?.(slot);
    },
    [effectiveRoomW, effectiveRoomH, effectiveScrollY, effectiveContentH, onClearFocusedTable, onSelectSlot],
  );

  const handleOffererTap = useCallback(
    (id: string) => {
      dispatch({ type: 'CLOSE_STAND_CARD' });
      if (onOpenOfferer) {
        onOpenOfferer(id);
      } else {
        dispatch({ type: 'OPEN_OFFERER', offerId: id });
      }
    },
    [onOpenOfferer],
  );

  const callbacks = useMemo<RoomCallbacks>(
    () => ({
      onStartService: () => {
        const state = useGameStore.getState();
        if (state.startService()) {
          haptic('success');
          AccessibilityInfo.announceForAccessibility('Servis başladı.');
          analytics.track('first_production_started', {
            city_index: state.cityIndex,
            source: 'room',
          });
        }
      },
      onRecipeSlotTap: handleRecipeSlotTap,
      onInstallMachine: (slot, index) => {
        if (useGameStore.getState().installMachine(slot, index)) {
          haptic('success');
          AccessibilityInfo.announceForAccessibility(`${index + 1}. makine kuruldu.`);
        }
      },
      onPrioritizeOrder: (orderId: string) => {
        useGameStore.getState().prioritizeOrder(orderId);
      },
      onCollectTips: (tableIndex: TableIndex, tipIds: string[]) => {
        const res = useGameStore.getState().collectTips(tableIndex, tipIds);
        if (res.collectedCount > 0 || res.cashAwarded > 0) {
          dispatch({ type: 'TIP_COLLECTED' });
        }
      },
      onOffererTap: handleOffererTap,
    }),
    [handleRecipeSlotTap, handleOffererTap],
  );

  const clearTable = useCallback(() => {
    dispatch({ type: 'CLEAR_TABLE_FOCUS' });
    onClearFocusedTable?.();
  }, [onClearFocusedTable]);

  const clearCrew = useCallback(() => {
    dispatch({ type: 'CLEAR_CREW_FOCUS' });
  }, []);

  const closeStandCard = useCallback(() => {
    dispatch({ type: 'CLOSE_STAND_CARD' });
  }, []);

  const handleSwitchStandSlot = useCallback(
    (nextSlot: RecipeSlot) => {
      const idx = (nextSlot - 1) as RecipeSlotIndex;
      const nextAnchor = computeFallbackStandAnchor(
        idx,
        effectiveRoomW,
        effectiveRoomH,
        effectiveScrollY,
        effectiveContentH,
      );
      dispatch({ type: 'SWITCH_STAND_CARD', slot: nextSlot, anchor: nextAnchor });
      onSelectSlot?.(nextSlot);
    },
    [effectiveRoomW, effectiveRoomH, effectiveScrollY, effectiveContentH, onSelectSlot],
  );

  const handleNavigateHall = useCallback(
    (tableIndex: number) => {
      dispatch({ type: 'TAP_LOCKED_TABLE', tableIndex });
      onSubTabChange?.('hall');
    },
    [onSubTabChange],
  );

  const handleExpandedChange = useCallback((expanded: boolean) => {
    dispatch({ type: 'SET_PANEL_EXPANDED', expanded });
  }, []);

  const handleSubTabChange = useCallback(
    (nextTab: CourtyardSubTab) => {
      dispatch({ type: 'SET_SUB_TAB', subTab: nextTab });
      onSubTabChange?.(nextTab);
      if (nextTab !== 'hall') {
        onClearFocusedTable?.();
      }
    },
    [onSubTabChange, onClearFocusedTable],
  );

  const handleSelectPanelSlot = useCallback(
    (nextSlot: RecipeSlot) => {
      dispatch({ type: 'SELECT_SLOT', slot: nextSlot });
      onSelectSlot?.(nextSlot);
    },
    [onSelectSlot],
  );

  const liveStandAnchor = useMemo(
    () =>
      ui.standCardAnchor
        ? adjustStandAnchorForScroll(
            ui.standCardAnchor,
            effectiveScrollY,
            effectiveRoomW,
            effectiveRoomH,
          )
        : null,
    [ui.standCardAnchor, effectiveScrollY, effectiveRoomW, effectiveRoomH],
  );

  return (
    <View
      style={styles.sceneRoot}
      importantForAccessibility={roomVisible ? 'auto' : 'no-hide-descendants'}
      pointerEvents={roomVisible ? 'auto' : 'none'}
    >
      <View style={styles.room} onLayout={onRoomLayout}>
        <LiveRoom
          callbacks={callbacks}
          selectedRecipeSlot={(activeSlot - 1) as RecipeSlotIndex}
          visible={roomVisible}
          reducedMotion={reducedMotion ?? systemReducedMotion}
          onVisibleBoundsChange={handleVisibleBoundsChange}
        />

        {ui.standCardSlot !== null &&
        liveStandAnchor !== null &&
        roomVisible &&
        effectiveRoomW > 0 &&
        effectiveRoomH > 0 ? (
          <StandCard
            key={ui.standCardSlot}
            slot={ui.standCardSlot}
            anchor={liveStandAnchor}
            containerW={effectiveRoomW}
            containerH={effectiveRoomH}
            compact={compact}
            onClose={closeStandCard}
            onSwitchSlot={handleSwitchStandSlot}
            onNavigateHall={handleNavigateHall}
          />
        ) : null}
      </View>

      <CourtyardPanel
        compact={compact}
        expanded={ui.panelExpanded}
        onExpandedChange={handleExpandedChange}
        subTab={activeSubTab}
        onSubTabChange={handleSubTabChange}
        selectedSlot={activeSlot}
        onSelectSlot={handleSelectPanelSlot}
        focusedTableIndex={activeTable}
        onClearFocusedTable={clearTable}
        focusedCrewIndex={ui.focusedCrewIndex}
        onClearFocusedCrew={clearCrew}
        showFirstTipHint={!ui.firstTipCollected}
      />

      {wantLocalOfferer ? (
        <OffererModal
          visible={offererSlotActive}
          onClose={() => dispatch({ type: 'CLOSE_OFFERER' })}
        />
      ) : null}
    </View>
  );
}

const pauseUpdates = () => () => {};

function LiveRoom(props: React.ComponentProps<typeof RoomV3>) {
  const state = React.useSyncExternalStore(
    props.visible ? useGameStore.subscribe : pauseUpdates,
    useGameStore.getState,
    useGameStore.getInitialState,
  );
  const view = useMemo(() => selectRoomView(state, undefined, FULL_CONTENT_CONFIG), [state]);
  return <RoomV3 {...props} view={view} />;
}

type NamedStyleMap<T> = { [K in keyof T]: ViewStyle };

const createStyles = <T extends NamedStyleMap<T>>(s: T): T =>
  typeof StyleSheet?.create === 'function' ? StyleSheet.create(s) : s;

const styles = createStyles({
  sceneRoot: { flex: 1 },
  room: { flex: 1, minHeight: 0, position: 'relative' },
});
