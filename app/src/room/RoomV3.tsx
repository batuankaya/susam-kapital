/**
 * Tur 3 Live Restaurant Room Component (79_astra_3d_karar.md).
 *
 * Combines:
 * - Motor-anchored display clock (`useRoomV3Clock`)
 * - Pure deterministic scene evaluator (`evaluateRoomScene`)
 * - Skia v1 sprite player & Y-sort canvas (`RoomCanvasV3`)
 * - Non-overlapping >=44x44 pt touch & badge overlay (`RoomTouchLayerV3`)
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import type { AtlasManifestV1, AtlasSourceMap, MemoryBudgetReport } from './atlasContract';
import type { MemoryBudgetSnapshot } from '../services/memoryBudget';
import type { RoomView } from '../store/types';
import { createRoomVisualState, evaluateRoomScene } from './roomEngine';
import {
  ROOM_DRAG_THRESHOLD_PT,
  clampRoomScroll,
  computeRoomContentMetrics,
  degradedMessage,
  type RoomAssetSummary,
  type RoomContentMetrics,
} from './roomAssetState';
import { adaptRoomView, createAdapterMemo } from './roomViewAdapter';
import { RoomCanvasV3 } from './RoomCanvasV3';
import { RoomTouchLayerV3 } from './RoomTouchLayerV3';
import { getCountryTheme } from './themes';
import { getActiveTur3Assets, useTur3RoomImages, type LoadedTur3Images } from './tur3AtlasLoader';
import { useRoomV3Clock } from './useRoomV3Clock';
import type { RecipeSlotIndex, RoomCallbacks, RoomViewSnapshot } from './v3Contract';

export { ROOM_DRAG_THRESHOLD_PT, clampRoomScroll, computeRoomContentMetrics, degradedMessage };
export type { RoomContentMetrics };

/** Visible window onto the room content (single shared transform: draw + touch + cards). */
export interface RoomVisibleBounds {
  width: number;
  height: number;
  /** 0 .. contentHeight - height. Anchors in room-container coordinates map to screen by `y - scrollY`. */
  scrollY: number;
  contentHeight: number;
  canScroll: boolean;
  /** First real room: ground, crew, guests and open products settled (no fallback-as-loaded). */
  ready: boolean;
  /** Visible, laid out and not mid-drag. */
  interactable: boolean;
}

export interface RoomReadiness {
  ready: boolean;
  allLoaded: boolean;
  degraded: boolean;
  phase: RoomAssetSummary['phase'];
  hungCount: number;
  decodeFailedCount: number;
  missingSourceCount: number;
  contentUnavailableCount: number;
  startedAtMs: number | null;
  coreReadyAtMs: number | null;
  allReadyAtMs: number | null;
}

/** Vertical scroll state kept outside React render (single transform; no re-render while dragging). */
export class RoomScrollModel {
  readonly translate = new Animated.Value(0);
  scrollY = 0;
  private minScrollY = 0;
  private maxScrollY = 0;
  private canScroll = false;
  private start = 0;
  private lastLiveAt = 0;
  private onLive: ((y: number) => void) | null = null;
  private onDragState: ((dragging: boolean, y: number) => void) | null = null;
  readonly responder = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_e, g) =>
      this.canScroll &&
      Math.abs(g.dy) > ROOM_DRAG_THRESHOLD_PT &&
      Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      this.start = this.scrollY;
      this.onDragState?.(true, this.scrollY);
    },
    onPanResponderMove: (_e, g) => this.moveBy(-g.dy, Date.now()),
    onPanResponderRelease: () => this.onDragState?.(false, this.scrollY),
    onPanResponderTerminate: () => this.onDragState?.(false, this.scrollY),
  });

  configure(handlers: {
    onLive: (y: number) => void;
    onDragState: (dragging: boolean, y: number) => void;
  }): void {
    this.onLive = handlers.onLive;
    this.onDragState = handlers.onDragState;
  }

  /** Returns the clamped scroll offset for the new metrics. */
  setMetrics(m: RoomContentMetrics, topInset = 0): number {
    const min = Math.min(topInset, m.maxScrollY);
    if (this.minScrollY !== min) this.scrollY = min;
    this.minScrollY = min;
    this.maxScrollY = m.maxScrollY;
    this.canScroll = m.canScroll && min < m.maxScrollY;
    this.scrollY = clampRoomScroll(this.scrollY, m.maxScrollY);
    this.translate.setValue(-this.scrollY);
    return this.scrollY;
  }

  /** Move relative to the gesture start; clamped; live callback throttled to ~30 Hz. */
  moveBy(delta: number, nowMs: number): void {
    this.scrollY = Math.max(this.minScrollY, clampRoomScroll(this.start + delta, this.maxScrollY));
    this.translate.setValue(-this.scrollY);
    if (nowMs - this.lastLiveAt >= 33) {
      this.lastLiveAt = nowMs;
      this.onLive?.(this.scrollY);
    }
  }
}

export interface RoomV3Props {
  /** Engine view from `selectRoomView(state)`; preferred input. */
  view?: RoomView;
  /** Pre-adapted snapshot (mock scenarios / tests). Ignored when `view` is given. */
  snapshot?: RoomViewSnapshot;
  callbacks?: RoomCallbacks;
  selectedRecipeSlot?: RecipeSlotIndex;
  /** False while an overlay screen/modal covers the room: no visual clock, no scene evaluation, no redraw. */
  visible?: boolean;
  reducedMotion?: boolean;
  /** Optional explicit v1 manifest/sources override (defaults to active registered Tur 3 assets). */
  manifest?: AtlasManifestV1;
  sources?: AtlasSourceMap;
  /** Optional hook to inspect the partial room decoded RGBA texture estimate (not a full-app device peak). */
  onMemoryReport?: (report: MemoryBudgetReport) => void;
  /** Optional hook notified when room asset loading summary or partial memory estimate changes. */
  onAssetStateChange?: (summary: RoomAssetSummary, memoryEstimate: MemoryBudgetSnapshot) => void;
  /** Visible window, scroll offset and ready/interactable flags (stand cards follow `scrollY`). */
  onVisibleBoundsChange?: (bounds: RoomVisibleBounds) => void;
  /** First-real-room / fully-loaded signals for the host (Sonnet-8 `roomAssetsReady`). */
  onReadinessChange?: (readiness: RoomReadiness) => void;
}

export function RoomV3({
  view,
  snapshot: snapshotProp,
  callbacks,
  selectedRecipeSlot,
  visible = true,
  reducedMotion = false,
  manifest: manifestOverride,
  sources: sourcesOverride,
  onMemoryReport,
  onAssetStateChange,
  onVisibleBoundsChange,
  onReadinessChange,
}: RoomV3Props) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [adapterMemo] = useState(createAdapterMemo);
  const snapshot = useMemo<RoomViewSnapshot>(() => {
    if (view) return adaptRoomView(view, adapterMemo);
    if (snapshotProp) return snapshotProp;
    throw new Error('RoomV3 requires `view` or `snapshot`');
  }, [view, snapshotProp, adapterMemo]);
  const active = getActiveTur3Assets();
  const manifest = manifestOverride ?? active.manifest;
  const sources = sourcesOverride ?? active.sources;

  const openRecipeSlots = useMemo(
    () => snapshot.recipes.filter((r) => r.unlocked).map((r) => r.slotIndex as number),
    [snapshot.recipes],
  );
  const images = useTur3RoomImages(manifest, sources, snapshot.cityIndex, snapshot.equipped, {
    visible,
    openRecipeSlots,
  });

  const theme = useMemo(() => getCountryTheme(snapshot.cityIndex), [snapshot.cityIndex]);

  useEffect(() => {
    onMemoryReport?.(images.memoryReport);
  }, [images.memoryReport, onMemoryReport]);

  useEffect(() => {
    onAssetStateChange?.(images.summary, images.memoryEstimate);
  }, [images.summary, images.memoryEstimate, onAssetStateChange]);

  const summary = images.summary;
  useEffect(() => {
    onReadinessChange?.({
      ready: summary.coreReady,
      allLoaded: summary.isReady,
      degraded: summary.isDegraded,
      phase: summary.phase,
      hungCount: summary.hungCount,
      decodeFailedCount: summary.decodeFailedCount,
      missingSourceCount: summary.missingSourceCount,
      contentUnavailableCount: summary.contentUnavailableCount,
      startedAtMs: summary.startedAtMs,
      coreReadyAtMs: summary.coreReadyAtMs,
      allReadyAtMs: summary.allReadyAtMs,
    });
  }, [summary, onReadinessChange]);

  // ---- single vertical transform shared by draw + touch + cards ----
  const standCount = snapshot.recipes.reduce((n, r) => r.unlocked || r.unlockTile ? Math.max(n, r.slotIndex + 1) : n, 1);
  const metrics = useMemo(() => {
    const full = computeRoomContentMetrics(size.w, size.h);
    const unused = (3 - Math.ceil(standCount / 2)) * 103 * size.w / 375;
    const maxScrollY = Math.max(0, full.maxScrollY - unused);
    return { ...full, maxScrollY, canScroll: maxScrollY > 0 };
  }, [size.w, size.h, standCount]);
  const [model] = useState(() => new RoomScrollModel());

  useEffect(() => {
    const emit = (y: number, isDragging: boolean, live: boolean): void =>
      onVisibleBoundsChange?.({
        width: size.w,
        height: size.h,
        scrollY: y,
        contentHeight: metrics.contentHeight,
        canScroll: metrics.canScroll,
        ready: summary.coreReady,
        interactable: !live && !isDragging && visible && size.w > 0 && size.h > 0,
      });
    // Re-clamp when the window changes (rotation, panel resize); fitting content resets to 0.
    const y = model.setMetrics(metrics);
    model.configure({
      onLive: (v) => emit(v, true, true),
      onDragState: (d, v) => emit(v, d, false),
    });
    emit(y, false, false);
  }, [model, metrics, onVisibleBoundsChange, size.w, size.h, summary.coreReady, visible]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((p) =>
      Math.abs(p.w - width) < 1 && Math.abs(p.h - height) < 1 ? p : { w: width, h: height },
    );
  };

  const clockVisible = visible && snapshot.serviceStarted;

  return (
    <View style={[styles.room, { backgroundColor: theme.groundColor }]} onLayout={onLayout}>
      {size.w > 0 && size.h > 0 ? (
        <Animated.View
          style={{
            width: size.w,
            height: metrics.contentHeight,
            transform: [{ translateY: model.translate }],
          }}
          {...(metrics.canScroll ? model.responder.panHandlers : {})}
          testID="room-content"
        >
          <AnimatedRoom
            key={`${snapshot.cityIndex}-${snapshot.recipes.length}`}
            width={size.w}
            height={metrics.contentHeight}
            snapshot={snapshot}
            manifest={manifest}
            images={images}
            callbacks={callbacks}
            selectedRecipeSlot={selectedRecipeSlot}
            hidden={!visible}
            visible={clockVisible}
            reducedMotion={reducedMotion}
          />
        </Animated.View>
      ) : null}
      {images.summary.isDegraded ? (
        <View style={styles.degradedOverlay} pointerEvents="box-none">
          <View
            style={styles.degradedBanner}
            pointerEvents="auto"
            testID="room-asset-degraded-banner"
            accessibilityLiveRegion="polite"
          >
            <Text style={styles.degradedText}>{degradedMessage(images.summary)}</Text>
            {images.summary.failedCount > 0 ? (
              <Pressable
                onPress={images.retryFailed}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed ? styles.retryButtonPressed : null,
                ]}
                testID="room-asset-retry-button"
                accessibilityRole="button"
                accessibilityLabel="3D görselleri yeniden yükle"
                hitSlop={4}
              >
                <Text style={styles.retryButtonText}>Tekrar dene</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}


type AnimatedRoomProps = {
  width: number;
  height: number;
  snapshot: RoomViewSnapshot;
  manifest: AtlasManifestV1;
  images: LoadedTur3Images;
  callbacks?: RoomCallbacks;
  selectedRecipeSlot?: RecipeSlotIndex;
  hidden: boolean;
  visible: boolean;
  reducedMotion: boolean;
};

/**
 * Hidden rooms never re-render (no scene evaluation, no canvas/touch redraw). On the first visible
 * render every prop is compared again, so the returning frame uses the current snapshot and images.
 */
function areRoomPropsEqual(prev: AnimatedRoomProps, next: AnimatedRoomProps): boolean {
  if (next.hidden) return true;
  const keys = Object.keys(next) as (keyof AnimatedRoomProps)[];
  for (const k of keys) {
    if (prev[k] !== next[k]) return false;
  }
  return true;
}

const AnimatedRoom = React.memo(AnimatedRoomImpl, areRoomPropsEqual);

function AnimatedRoomImpl({
  width,
  height,
  snapshot,
  manifest,
  images,
  callbacks,
  selectedRecipeSlot,
  hidden,
  visible,
  reducedMotion,
}: {
  width: number;
  height: number;
  snapshot: RoomViewSnapshot;
  manifest: AtlasManifestV1;
  images: LoadedTur3Images;
  callbacks?: RoomCallbacks;
  selectedRecipeSlot?: RecipeSlotIndex;
  hidden: boolean;
  visible: boolean;
  reducedMotion: boolean;
}) {
  const displayActiveSec = useRoomV3Clock(snapshot.activeTimeSec, visible, reducedMotion);
  const [visualState] = useState(createRoomVisualState);
  const scene = useMemo(
    () => evaluateRoomScene(snapshot, displayActiveSec, manifest, { reducedMotion, visualState }),
    [snapshot, displayActiveSec, manifest, reducedMotion, visualState],
  );

  return (
    <>
      <RoomCanvasV3
        width={width}
        height={height}
        scene={scene}
        manifest={manifest}
        images={images}
      />
      <RoomTouchLayerV3
        width={width}
        height={height}
        snapshot={snapshot}
        scene={scene}
        selectedRecipeSlot={selectedRecipeSlot}
        callbacks={callbacks}
      />
    </>
  );
}

const styles = StyleSheet.create({
  room: {
    flex: 1,
    overflow: 'hidden',
  },
  degradedOverlay: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    alignItems: 'flex-start',
  },
  degradedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '88%',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(41, 52, 72, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(246, 232, 207, 0.25)',
  },
  degradedText: {
    color: '#F6E8CF',
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  retryButton: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#EDB44D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonPressed: {
    opacity: 0.85,
  },
  retryButtonText: {
    color: '#293448',
    fontSize: 12,
    fontWeight: '700',
  },
});
