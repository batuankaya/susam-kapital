/**
 * Tur 3 Atlas Registry & On-Demand Skia Image Loader (79_astra_3d_karar.md).
 *
 * - Uses static require() maps only (no dynamic path resolution).
 * - Defaults directly to built-in `ATLAS_MANIFEST` and `FILE_SOURCES` (never empty defaults),
 *   while allowing explicit test/runtime overrides via `bindTur3Assets` / `resetTur3Assets`.
 * - Decodes textures via `Skia.Data.fromURI` + `Skia.Image.MakeImageFromEncoded` behind a
 *   bounded-concurrency, bounded-retry controller with foreground/visibility/online recovery.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Image } from 'react-native';
import { Skia, type SkImage } from '@shopify/react-native-skia';
import { ATLAS_MANIFEST, FILE_SOURCES } from '../../assets/tur3/sources';
import type { AtlasManifestV1, AtlasSourceMap, MemoryBudgetReport } from './atlasContract';
import {
  estimateAtlasEntryBytes,
  type MemoryBudgetSnapshot,
} from '../services/memoryBudget';
import { classifyAtlasMemoryCategory } from '../services/memoryBudget';
import {
  SharedImageStore,
  type SharedImageLease,
  type SharedImageState,
  type SharedImageStoreSnapshot,
} from './sharedRoomImages';
import type { RoomEquippedView } from './v3Contract';
import {
  formatRoomAssetDiagnostics,
  RoomAssetLoaderController,
  type AssetLoaderFn,
  type RoomAssetPlanHints,
  RECOVERY_PROBE_DELAYS_MS,
  type AssetLoadMeta,
  type RoomAssetControllerSnapshot,
  type RoomAssetSlotDiagnostic,
  type RoomAssetSlotId,
  type RoomAssetSummary,
} from './roomAssetState';

export const DEFAULT_TUR3_MANIFEST = ATLAS_MANIFEST as unknown as AtlasManifestV1;
export const DEFAULT_TUR3_SOURCES: AtlasSourceMap = FILE_SOURCES;

let overrideManifest: AtlasManifestV1 | null = null;
let overrideSources: AtlasSourceMap | null = null;

/**
 * Explicitly override active Tur 3 manifest/sources (e.g. in tests or custom bundles).
 */
export function bindTur3Assets(manifest: AtlasManifestV1, sources: AtlasSourceMap): void {
  overrideManifest = manifest;
  overrideSources = sources;
}

/**
 * Clear explicit Tur 3 asset overrides and return to the built-in static defaults.
 */
export function resetTur3Assets(): void {
  overrideManifest = null;
  overrideSources = null;
}

export function getActiveTur3Assets(): {
  manifest: AtlasManifestV1;
  sources: AtlasSourceMap;
} {
  return {
    manifest: overrideManifest ?? DEFAULT_TUR3_MANIFEST,
    sources: overrideSources ?? DEFAULT_TUR3_SOURCES,
  };
}

/**
 * Imperatively resolve, fetch, and decode a static Metro asset into an `SkImage`.
 * Disposes intermediate `SkData` and rejects invalid/0x0 images.
 */
export async function defaultLoadSkiaAsset(
  sourceId: number,
  meta: AssetLoadMeta,
): Promise<SkImage | null> {
  const resolved =
    typeof Image?.resolveAssetSource === 'function'
      ? Image.resolveAssetSource(sourceId)
      : undefined;
  const uri = resolved?.uri;
  if (!uri) {
    throw new Error(`Unresolved asset URI for ${meta.atlasKey}`);
  }

  const data = await Skia.Data.fromURI(uri);
  if (!data) {
    throw new Error(`Empty SkData from URI for ${meta.atlasKey}`);
  }

  let img: SkImage | null = null;
  try {
    img = Skia.Image.MakeImageFromEncoded(data);
  } finally {
    data.dispose?.();
  }

  if (!img) {
    throw new Error(`Failed to decode SkImage for ${meta.atlasKey}`);
  }

  const width = img.width();
  const height = img.height();
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    img.dispose?.();
    throw new Error(`Invalid 0x0 SkImage for ${meta.atlasKey}`);
  }

  return img;
}

let skiaStore: SharedImageStore<SkImage> | null = null;

/** Single app-wide decoded-image owner shared by the room and the wardrobe preview. */
export function getSharedSkiaImageStore(): SharedImageStore<SkImage> {
  if (!skiaStore) {
    skiaStore = new SharedImageStore<SkImage>({
      loader: (sourceId, meta) =>
        defaultLoadSkiaAsset(sourceId, { ...meta, slotId: 'bg' }),
    });
  }
  return skiaStore;
}

/** Test hook: drop the singleton (disposes everything it holds). */
export function resetSharedSkiaImageStoreForTests(): void {
  skiaStore?.destroy();
  skiaStore = null;
}

const MISSING_LEASE: SharedImageLease<SkImage> = {
  key: '',
  getState: () => ({
    status: 'missing_source',
    image: null,
    phase: 'terminal',
    failureKind: 'none',
    generation: 0,
    attempts: 0,
    maxAttempts: 4,
    lastError: 'Atlas key is not in the manifest or has no static source',
    bytes: 0,
  }),
  subscribe: () => () => {},
  release: () => {},
};

/**
 * Acquire (share) the decoded image for an atlas key. Caller MUST `release()` at end of use.
 * Unknown keys return a `missing_source` lease; a fallback glyph is NOT a completed load.
 */
export function acquireRoomImage(
  atlasKey: string,
  opts?: { priority?: number },
): SharedImageLease<SkImage> {
  const { manifest, sources } = getActiveTur3Assets();
  const entry = manifest.atlases[atlasKey];
  const sourceId = entry ? sources[entry.file] : undefined;
  if (!entry || typeof sourceId !== 'number' || !Number.isFinite(sourceId)) return MISSING_LEASE;
  return getSharedSkiaImageStore().acquire({
    key: atlasKey,
    sourceId,
    file: entry.file,
    category: classifyAtlasMemoryCategory(atlasKey),
    estimatedBytes: estimateAtlasEntryBytes(entry),
    priority: opts?.priority ?? 2,
  });
}

/** React binding: lease follows `atlasKey` (null = none) and is released on change/unmount. */
export function useRoomImageLease(atlasKey: string | null): SharedImageState<SkImage> {
  const lease = useMemo(() => (atlasKey ? acquireRoomImage(atlasKey) : null), [atlasKey]);
  useEffect(() => {
    return () => {
      lease?.release();
    };
  }, [lease]);
  const subscribe = useCallback(
    (cb: () => void) => (lease ? lease.subscribe(cb) : () => {}),
    [lease],
  );
  const getState = useCallback(
    () => (lease ? lease.getState() : IDLE_STATE),
    [lease],
  );
  return useSyncExternalStore(subscribe, getState, getState);
}

const IDLE_STATE: SharedImageState<SkImage> = {
  status: 'released',
  image: null,
  phase: 'terminal',
  failureKind: 'none',
  generation: 0,
  attempts: 0,
  maxAttempts: 4,
  lastError: null,
  bytes: 0,
};

export interface LoadedTur3Images {
  readonly bg: SkImage | null;
  readonly table: SkImage | null;
  readonly tableLocked: SkImage | null;
  readonly chairBack: SkImage | null;
  readonly chairFront: SkImage | null;
  readonly counterFront: SkImage | null;
  readonly shelf: SkImage | null;
  readonly slotLocked: SkImage | null;
  readonly equip: readonly (SkImage | null)[];
  readonly dishes: readonly (SkImage | null)[];
  readonly waiter: SkImage | null;
  readonly chef: SkImage | null;
  readonly customer: SkImage | null;
  readonly customer2: SkImage | null;
  readonly customerWalk: SkImage | null;
  readonly customer2Walk: SkImage | null;
  readonly offerer: SkImage | null;
  readonly chefHat: SkImage | null;
  readonly chefApron: SkImage | null;
  readonly chefShoes: SkImage | null;
  readonly waiterHat: SkImage | null;
  readonly waiterApron: SkImage | null;
  readonly waiterShoes: SkImage | null;
  readonly pet: SkImage | null;
  readonly memoryReport: MemoryBudgetReport;
  readonly slots: Readonly<Record<RoomAssetSlotId, RoomAssetSlotDiagnostic>>;
  readonly summary: RoomAssetSummary;
  readonly memoryEstimate: MemoryBudgetSnapshot;
  readonly sharedStore: SharedImageStoreSnapshot;
  readonly retryFailed: () => void;
}

export interface RoomAssetDiagnosticsSnapshot {
  readonly summary: RoomAssetSummary;
  readonly slots: Readonly<Record<RoomAssetSlotId, RoomAssetSlotDiagnostic>>;
  readonly memoryEstimate: MemoryBudgetSnapshot;
  readonly formatted: string;
}

let lastDevDiagnostics: RoomAssetDiagnosticsSnapshot | null = null;

/** Returns metadata-only diagnostics from the last room asset state update (never holds SkImages). */
export function getLastRoomAssetDiagnostics(): RoomAssetDiagnosticsSnapshot | null {
  return lastDevDiagnostics;
}

export interface UseTur3RoomImagesOptions {
  visible?: boolean;
  loader?: AssetLoaderFn<SkImage>;
  retryDelaysMs?: readonly number[];
  maxConcurrent?: number;
  recoveryCooldownMs?: number;
  /** Recipe slot indexes that are open (unlocked); loaded before locked product art. */
  openRecipeSlots?: readonly number[];
  /** Subscribe to a real connectivity-returned signal (e.g. NetInfo). Returns unsubscribe. */
  subscribeConnectivity?: (onOnline: () => void) => () => void;
}

type EventTargetLike = {
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

/**
 * Hook that loads only the Skia images needed for the active city & equipped gear.
 * Changing equipped gear or city automatically drops unused SkImage references.
 */
export function useTur3RoomImages(
  manifest: AtlasManifestV1,
  sources: AtlasSourceMap,
  cityIndex: number,
  equipped: RoomEquippedView,
  options?: UseTur3RoomImagesOptions,
): LoadedTur3Images {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const controllerRef = useRef<RoomAssetLoaderController<SkImage> | null>(null);

  const [snapshot, setSnapshot] = useState<RoomAssetControllerSnapshot<SkImage>>(() =>
    new RoomAssetLoaderController<SkImage>({ loader: defaultLoadSkiaAsset }).getSnapshot(),
  );

  // Create controller, subscribe to snapshots, and clean up on unmount (StrictMode-safe).
  useEffect(() => {
    const o = optionsRef.current;
    // Default: the app-wide shared store (wardrobe + room share one decoded image per key).
    const custom = !!(o?.loader || o?.retryDelaysMs || o?.maxConcurrent);
    const controller = new RoomAssetLoaderController<SkImage>({
      loader: o?.loader ?? defaultLoadSkiaAsset,
      retryDelaysMs: o?.retryDelaysMs,
      maxConcurrent: o?.maxConcurrent,
      recoveryCooldownMs: o?.recoveryCooldownMs,
      recoveryProbeDelaysMs: RECOVERY_PROBE_DELAYS_MS,
      store: custom ? undefined : getSharedSkiaImageStore(),
    });
    controller.setVisible(optionsRef.current?.visible ?? true);
    controllerRef.current = controller;
    setSnapshot(controller.getSnapshot());
    const unsubscribe = controller.subscribe(() => {
      setSnapshot(controller.getSnapshot());
    });
    return () => {
      unsubscribe();
      controller.destroy();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, []);

  const equippedHat = equipped.hat;
  const equippedApron = equipped.apron;
  const equippedShoes = equipped.shoes;
  const equippedPet = equipped.pet;
  const openSlotsSig = (options?.openRecipeSlots ?? [0]).join(',');

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || controller.isDisposed()) return;
    const hints: RoomAssetPlanHints = {
      openRecipeSlots: openSlotsSig === '' ? [] : openSlotsSig.split(',').map(Number),
    };
    controller.updatePlan(
      manifest,
      sources,
      cityIndex,
      { hat: equippedHat, apron: equippedApron, shoes: equippedShoes, pet: equippedPet },
      hints,
    );
  }, [
    manifest,
    sources,
    cityIndex,
    equippedHat,
    equippedApron,
    equippedShoes,
    equippedPet,
    openSlotsSig,
  ]);

  // Auto-retry failed slots when app returns to foreground.
  useEffect(() => {
    if (typeof AppState?.addEventListener !== 'function') return;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        controllerRef.current?.retryFailed('foreground');
      }
    });
    return () => {
      subscription?.remove?.();
    };
  }, []);

  // Auto-retry failed slots when room becomes visible again.
  const visible = options?.visible ?? true;
  const prevVisibleRef = useRef<boolean>(visible);
  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;
    controllerRef.current?.setVisible(visible);
    if (!wasVisible && visible) {
      controllerRef.current?.retryFailed('visible');
    }
  }, [visible]);

  // Auto-retry failed slots on browser/runtime online event if available.
  useEffect(() => {
    const onOnline = () => {
      controllerRef.current?.retryFailed('online');
    };
    const unsubscribeExternal = optionsRef.current?.subscribeConnectivity?.(onOnline);
    const target = globalThis as unknown as EventTargetLike;
    if (typeof target.addEventListener === 'function') target.addEventListener('online', onOnline);
    return () => {
      unsubscribeExternal?.();
      target.removeEventListener?.('online', onOnline);
    };
  }, []);

  // Update metadata-only diagnostics and log notable transitions in __DEV__.
  const devTransitionRef = useRef<{
    wasDegraded: boolean;
    lastDegradedSig: string | null;
    lastReadySig: string | null;
  }>({ wasDegraded: false, lastDegradedSig: null, lastReadySig: null });

  useEffect(() => {
    const formatted = formatRoomAssetDiagnostics(snapshot);
    lastDevDiagnostics = {
      summary: snapshot.summary,
      slots: snapshot.slots,
      memoryEstimate: snapshot.memoryEstimate,
      formatted,
    };

    if (snapshot.summary.loadingCount > 0 || snapshot.summary.totalApplicableCount === 0) {
      return;
    }

    const transition = devTransitionRef.current;
    if (snapshot.summary.isDegraded) {
      const sig = `${snapshot.summary.generation}|${snapshot.summary.failedKeys.join(',')}|${snapshot.summary.missingSourceKeys.join(',')}`;
      if (transition.lastDegradedSig !== sig) {
        transition.lastDegradedSig = sig;
        transition.lastReadySig = null;
        transition.wasDegraded = true;
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn(`[Tur3RoomAssets] Degraded: ${formatted}`);
        }
      }
    } else if (transition.wasDegraded) {
      transition.wasDegraded = false;
      transition.lastDegradedSig = null;
      const readySig = `${snapshot.summary.generation}|${snapshot.summary.loadedCount}|${snapshot.memoryEstimate.activeKeys.join(',')}`;
      transition.lastReadySig = readySig;
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.info(`[Tur3RoomAssets] Recovered: ${formatted}`);
      }
    } else if (snapshot.summary.isReady) {
      const readySig = `${snapshot.summary.generation}|${snapshot.summary.loadedCount}|${snapshot.memoryEstimate.activeKeys.join(',')}`;
      if (transition.lastReadySig !== readySig) {
        transition.lastReadySig = readySig;
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.info(`[Tur3RoomAssets] Ready: ${formatted}`);
        }
      }
    }
  }, [snapshot]);

  const retryFailed = useCallback(() => {
    controllerRef.current?.retryFailed('manual');
  }, []);

  return useMemo<LoadedTur3Images>(
    () => ({
      bg: snapshot.bg,
      table: snapshot.table,
      tableLocked: snapshot.tableLocked,
      chairBack: snapshot.chairBack,
      chairFront: snapshot.chairFront,
      counterFront: snapshot.counterFront,
      shelf: snapshot.shelf,
      slotLocked: snapshot.slotLocked,
      equip: snapshot.equip,
      dishes: snapshot.dishes,
      waiter: snapshot.waiter,
      chef: snapshot.chef,
      customer: snapshot.customer,
      customer2: snapshot.customer2,
      customerWalk: snapshot.customerWalk,
      customer2Walk: snapshot.customer2Walk,
      offerer: snapshot.offerer,
      chefHat: snapshot.chefHat,
      chefApron: snapshot.chefApron,
      chefShoes: snapshot.chefShoes,
      waiterHat: snapshot.waiterHat,
      waiterApron: snapshot.waiterApron,
      waiterShoes: snapshot.waiterShoes,
      pet: snapshot.pet,
      memoryReport: snapshot.memoryReport,
      slots: snapshot.slots,
      summary: snapshot.summary,
      memoryEstimate: snapshot.memoryEstimate,
      sharedStore: snapshot.sharedStore,
      retryFailed,
    }),
    [snapshot, retryFailed],
  );
}
