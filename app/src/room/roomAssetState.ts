/**
 * Pure TypeScript room asset state machine, slot planner, bounded retry queue,
 * and memory diagnostics (zero react-native or Skia runtime imports).
 */

import { WORLD_H_V3 as ROOM_WORLD_H } from './roomLayout';
import {
  clothingAtlasKey,
  evaluateMemoryBudget,
  type AtlasManifestV1,
  type AtlasSourceMap,
  type DecodedTextureStat,
  type MemoryBudgetReport,
  type MemoryCategory,
} from './atlasContract';
import { getCountryTheme } from './themes';
import type { RoomEquippedView } from './v3Contract';
import {
  computeImageMemoryBytes,
  estimateAtlasEntryBytes,
  evaluateDecodedTextureBudget,
  fromAtlasMemoryCategory,
  type MemoryBudgetSnapshot,
  type TrackedImageResource,
} from '../services/memoryBudget';
import {
  SharedImageStore,
  type DecodedImageLike as SharedDecodedImageLike,
  type SharedImageFailureKind,
  type SharedImageLease,
  type SharedImagePhase,
  type SharedImageStoreSnapshot,
} from './sharedRoomImages';

export const ROOM_ASSET_SLOT_IDS = [
  'bg',
  'table',
  'tableLocked',
  'chairBack',
  'chairFront',
  'counterFront',
  'shelf',
  'slotLocked',
  'equip.0',
  'equip.1',
  'equip.2',
  'equip.3',
  'equip.4',
  'equip.5',
  'dish.0',
  'dish.1',
  'dish.2',
  'dish.3',
  'dish.4',
  'dish.5',
  'waiter',
  'chef',
  'customer',
  'customer2',
  'customerWalk',
  'customer2Walk',
  'offerer',
  'chefHat',
  'chefApron',
  'chefShoes',
  'waiterHat',
  'waiterApron',
  'waiterShoes',
  'pet',
] as const;

export type RoomAssetSlotId = (typeof ROOM_ASSET_SLOT_IDS)[number];

export type RoomAssetSlotStatus =
  | 'not_applicable'
  | 'missing_source'
  | 'loading'
  | 'loaded'
  | 'failed';

export type RoomAssetUnavailableReason =
  | 'none'
  | 'unequipped'
  | 'city_content_unavailable'
  | 'shared_tr_ground'
  | 'missing_manifest_entry'
  | 'missing_static_source'
  | 'optional_not_in_manifest';

export type DecodedImageLike = SharedDecodedImageLike;

export interface RoomAssetSlotPlan {
  readonly slotId: RoomAssetSlotId;
  readonly category: MemoryCategory;
  readonly requestedKey: string | null;
  readonly resolvedKey: string | null;
  readonly file: string | null;
  readonly sourceId: number | null;
  readonly initialStatus: 'not_applicable' | 'missing_source' | 'loading';
  readonly reason: RoomAssetUnavailableReason;
  readonly usedSharedFallback: boolean;
  readonly requestKey: string | null;
  /** Pre-decode RGBA estimate reserved before decoding. */
  readonly estimatedBytes: number;
  /** 0 ground, 1 crew, 2 guests + open product, 3 props/walk, 4 locked/layers/offerer, 5 pet. */
  readonly priority: number;
}

type BasePlan = Omit<RoomAssetSlotPlan, 'estimatedBytes' | 'priority'>;

export interface RoomAssetPlanHints {
  /** Recipe slot indexes that are open (unlocked); defaults to [0]. */
  readonly openRecipeSlots?: readonly number[];
}

export interface RoomAssetSlotDiagnostic {
  readonly slotId: RoomAssetSlotId;
  readonly category: MemoryCategory;
  readonly requestedKey: string | null;
  readonly resolvedKey: string | null;
  readonly file: string | null;
  readonly status: RoomAssetSlotStatus;
  readonly reason: RoomAssetUnavailableReason;
  readonly usedSharedFallback: boolean;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly lastError: string | null;
  readonly failureKind: SharedImageFailureKind;
  readonly phase: SharedImagePhase | 'none';
  readonly generation: number;
  readonly priority: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly bytes: number;
}

export interface RoomAssetSummary {
  readonly totalApplicableCount: number;
  readonly loadedCount: number;
  readonly loadingCount: number;
  readonly failedCount: number;
  readonly missingSourceCount: number;
  readonly notApplicableCount: number;
  readonly failedKeys: readonly string[];
  readonly missingSourceKeys: readonly string[];
  readonly loadingKeys: readonly string[];
  readonly canRetry: boolean;
  readonly isDegraded: boolean;
  readonly isReady: boolean;
  readonly generation: number;
  /** Slots whose last attempt timed out / the loader stalled (suspended, not decode errors). */
  readonly hungCount: number;
  readonly decodeFailedCount: number;
  /** Slots intentionally empty because the city has no such content (never degraded). */
  readonly contentUnavailableCount: number;
  /** Ground, crew, guests and open products settled with real images (priority <= 2). */
  readonly coreTotalCount: number;
  readonly coreLoadedCount: number;
  readonly coreReady: boolean;
  readonly phase: 'idle' | 'core_loading' | 'core_ready' | 'complete';
  readonly startedAtMs: number | null;
  readonly coreReadyAtMs: number | null;
  readonly allReadyAtMs: number | null;
}

export interface RoomAssetControllerSnapshot<TImage extends DecodedImageLike> {
  readonly bg: TImage | null;
  readonly table: TImage | null;
  readonly tableLocked: TImage | null;
  readonly chairBack: TImage | null;
  readonly chairFront: TImage | null;
  readonly counterFront: TImage | null;
  readonly shelf: TImage | null;
  readonly slotLocked: TImage | null;
  readonly equip: readonly (TImage | null)[];
  readonly dishes: readonly (TImage | null)[];
  readonly waiter: TImage | null;
  readonly chef: TImage | null;
  readonly customer: TImage | null;
  readonly customer2: TImage | null;
  readonly customerWalk: TImage | null;
  readonly customer2Walk: TImage | null;
  readonly offerer: TImage | null;
  readonly chefHat: TImage | null;
  readonly chefApron: TImage | null;
  readonly chefShoes: TImage | null;
  readonly waiterHat: TImage | null;
  readonly waiterApron: TImage | null;
  readonly waiterShoes: TImage | null;
  readonly pet: TImage | null;
  readonly slots: Readonly<Record<RoomAssetSlotId, RoomAssetSlotDiagnostic>>;
  readonly summary: RoomAssetSummary;
  readonly memoryReport: MemoryBudgetReport;
  readonly memoryEstimate: MemoryBudgetSnapshot;
  readonly sharedStore: SharedImageStoreSnapshot;
}

export interface AssetLoadMeta {
  readonly slotId: RoomAssetSlotId;
  readonly atlasKey: string;
  readonly file: string;
  readonly attempt: number;
  readonly maxAttempts: number;
}

export type AssetLoaderFn<TImage extends DecodedImageLike> = (
  sourceId: number,
  meta: AssetLoadMeta,
) => Promise<TImage | null>;

export type RetryTrigger = 'manual' | 'foreground' | 'visible' | 'online' | 'probe';

export type RoomAssetDiagnosticEvent =
  | {
      readonly type: 'slot_loaded';
      readonly slotId: RoomAssetSlotId;
      readonly atlasKey: string;
      readonly attempt: number;
      readonly widthPx: number;
      readonly heightPx: number;
    }
  | {
      readonly type: 'slot_retry_scheduled';
      readonly slotId: RoomAssetSlotId;
      readonly atlasKey: string;
      readonly attempt: number;
      readonly delayMs: number;
      readonly error: string;
    }
  | {
      readonly type: 'slot_failed';
      readonly slotId: RoomAssetSlotId;
      readonly atlasKey: string;
      readonly attempts: number;
      readonly error: string;
    }
  | {
      readonly type: 'recovery_triggered';
      readonly trigger: RetryTrigger;
      readonly retriedSlots: readonly RoomAssetSlotId[];
      readonly generation: number;
    };

export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [400, 1200, 3000];
export const DEFAULT_MAX_CONCURRENT = 6;
export const DEFAULT_RECOVERY_COOLDOWN_MS = 2000;
export const DEFAULT_ATTEMPT_TIMEOUT_MS = 10_000;
export const CORE_PRIORITY_MAX = 2;
/** Bounded recovery probes while degraded and visible (running session, no network module). */
export const RECOVERY_PROBE_DELAYS_MS: readonly number[] = [15_000, 30_000, 60_000];

export type TimerHandle = ReturnType<typeof setTimeout>;

export interface RoomAssetLoaderControllerOptions<TImage extends DecodedImageLike> {
  loader: AssetLoaderFn<TImage>;
  retryDelaysMs?: readonly number[];
  maxConcurrent?: number;
  recoveryCooldownMs?: number;
  /** Bounded probe delays while degraded and visible; empty (default) disables probing. */
  recoveryProbeDelaysMs?: readonly number[];
  now?: () => number;
  setTimer?: (fn: () => void, delayMs: number) => TimerHandle;
  clearTimer?: (handle: TimerHandle) => void;
  onDiagnostic?: (event: RoomAssetDiagnosticEvent) => void;
  /** Share an existing store (wardrobe + room use one decoded image). Default: private store. */
  store?: SharedImageStore<TImage>;
  attemptTimeoutMs?: number;
  releaseGraceMs?: number;
}

const EQUIP_SLOT_IDS = [
  'equip.0',
  'equip.1',
  'equip.2',
  'equip.3',
  'equip.4',
  'equip.5',
] as const;

const DISH_SLOT_IDS = [
  'dish.0',
  'dish.1',
  'dish.2',
  'dish.3',
  'dish.4',
  'dish.5',
] as const;

const CORE_SLOT_DEFS: readonly {
  slotId: RoomAssetSlotId;
  category: MemoryCategory;
  atlasKey: string;
}[] = [
  { slotId: 'table', category: 'roomAndProps', atlasKey: 'prop.table' },
  { slotId: 'tableLocked', category: 'roomAndProps', atlasKey: 'prop.table_locked' },
  { slotId: 'chairBack', category: 'roomAndProps', atlasKey: 'prop.chair_back' },
  { slotId: 'chairFront', category: 'roomAndProps', atlasKey: 'prop.chair_front' },
  { slotId: 'counterFront', category: 'roomAndProps', atlasKey: 'prop.counter_front' },
  { slotId: 'shelf', category: 'roomAndProps', atlasKey: 'prop.shelf' },
  { slotId: 'slotLocked', category: 'roomAndProps', atlasKey: 'prop.slot_locked' },
  { slotId: 'waiter', category: 'staffAndGear', atlasKey: 'waiter' },
  { slotId: 'chef', category: 'staffAndGear', atlasKey: 'chef' },
  { slotId: 'customer', category: 'guestsOffererPet', atlasKey: 'customer' },
  { slotId: 'customer2', category: 'guestsOffererPet', atlasKey: 'customer_2' },
  { slotId: 'offerer', category: 'guestsOffererPet', atlasKey: 'offerer' },
];

function isValidSourceId(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Optional atlases: absent manifest entry is not an error (art not produced yet). */
const OPTIONAL_ATLAS_DEFS: readonly {
  slotId: RoomAssetSlotId;
  category: MemoryCategory;
  atlasKey: string;
}[] = [
  { slotId: 'customerWalk', category: 'guestsOffererPet', atlasKey: 'customer.walk' },
  { slotId: 'customer2Walk', category: 'guestsOffererPet', atlasKey: 'customer_2.walk' },
];

function makeRequestKey(resolvedKey: string, file: string, sourceId: number): string {
  return `${resolvedKey}|${file}|${sourceId}`;
}

function resolveRequiredAtlasPlan(
  slotId: RoomAssetSlotId,
  category: MemoryCategory,
  requestedKey: string,
  manifest: AtlasManifestV1,
  sources: AtlasSourceMap,
): BasePlan {
  const entry = manifest.atlases[requestedKey];
  if (!entry) {
    return {
      slotId,
      category,
      requestedKey,
      resolvedKey: null,
      file: null,
      sourceId: null,
      initialStatus: 'missing_source',
      reason: 'missing_manifest_entry',
      usedSharedFallback: false,
      requestKey: null,
    };
  }
  const sourceId = sources[entry.file];
  if (!isValidSourceId(sourceId)) {
    return {
      slotId,
      category,
      requestedKey,
      resolvedKey: requestedKey,
      file: entry.file,
      sourceId: null,
      initialStatus: 'missing_source',
      reason: 'missing_static_source',
      usedSharedFallback: false,
      requestKey: null,
    };
  }
  return {
    slotId,
    category,
    requestedKey,
    resolvedKey: requestedKey,
    file: entry.file,
    sourceId,
    initialStatus: 'loading',
    reason: 'none',
    usedSharedFallback: false,
    requestKey: makeRequestKey(requestedKey, entry.file, sourceId),
  };
}

function resolveBgPlan(
  cc: string,
  manifest: AtlasManifestV1,
  sources: AtlasSourceMap,
): BasePlan {
  const requestedKey = `room.${cc}.bg`;
  const directEntry = manifest.atlases[requestedKey];
  if (directEntry) {
    const sourceId = sources[directEntry.file];
    if (!isValidSourceId(sourceId)) {
      return {
        slotId: 'bg',
        category: 'roomAndProps',
        requestedKey,
        resolvedKey: requestedKey,
        file: directEntry.file,
        sourceId: null,
        initialStatus: 'missing_source',
        reason: 'missing_static_source',
        usedSharedFallback: false,
        requestKey: null,
      };
    }
    return {
      slotId: 'bg',
      category: 'roomAndProps',
      requestedKey,
      resolvedKey: requestedKey,
      file: directEntry.file,
      sourceId,
      initialStatus: 'loading',
      reason: 'none',
      usedSharedFallback: false,
      requestKey: makeRequestKey(requestedKey, directEntry.file, sourceId),
    };
  }

  const fallbackKey = 'room.tr.bg';
  const fallbackEntry = cc !== 'tr' ? manifest.atlases[fallbackKey] : undefined;
  if (fallbackEntry) {
    const sourceId = sources[fallbackEntry.file];
    if (!isValidSourceId(sourceId)) {
      return {
        slotId: 'bg',
        category: 'roomAndProps',
        requestedKey,
        resolvedKey: fallbackKey,
        file: fallbackEntry.file,
        sourceId: null,
        initialStatus: 'missing_source',
        reason: 'missing_static_source',
        usedSharedFallback: true,
        requestKey: null,
      };
    }
    return {
      slotId: 'bg',
      category: 'roomAndProps',
      requestedKey,
      resolvedKey: fallbackKey,
      file: fallbackEntry.file,
      sourceId,
      initialStatus: 'loading',
      reason: 'shared_tr_ground',
      usedSharedFallback: true,
      requestKey: makeRequestKey(fallbackKey, fallbackEntry.file, sourceId),
    };
  }

  return {
    slotId: 'bg',
    category: 'roomAndProps',
    requestedKey,
    resolvedKey: null,
    file: null,
    sourceId: null,
    initialStatus: 'missing_source',
    reason: 'missing_manifest_entry',
    usedSharedFallback: false,
    requestKey: null,
  };
}

function resolveCityLocalPlan(
  slotId: RoomAssetSlotId,
  requestedKey: string,
  cc: string,
  manifest: AtlasManifestV1,
  sources: AtlasSourceMap,
): BasePlan {
  const entry = manifest.atlases[requestedKey];
  if (!entry) {
    if (cc === 'tr') {
      return {
        slotId,
        category: 'roomAndProps',
        requestedKey,
        resolvedKey: null,
        file: null,
        sourceId: null,
        initialStatus: 'missing_source',
        reason: 'missing_manifest_entry',
        usedSharedFallback: false,
        requestKey: null,
      };
    }
    return {
      slotId,
      category: 'roomAndProps',
      requestedKey,
      resolvedKey: null,
      file: null,
      sourceId: null,
      initialStatus: 'not_applicable',
      reason: 'city_content_unavailable',
      usedSharedFallback: false,
      requestKey: null,
    };
  }

  const sourceId = sources[entry.file];
  if (!isValidSourceId(sourceId)) {
    return {
      slotId,
      category: 'roomAndProps',
      requestedKey,
      resolvedKey: requestedKey,
      file: entry.file,
      sourceId: null,
      initialStatus: 'missing_source',
      reason: 'missing_static_source',
      usedSharedFallback: false,
      requestKey: null,
    };
  }

  return {
    slotId,
    category: 'roomAndProps',
    requestedKey,
    resolvedKey: requestedKey,
    file: entry.file,
    sourceId,
    initialStatus: 'loading',
    reason: 'none',
    usedSharedFallback: false,
    requestKey: makeRequestKey(requestedKey, entry.file, sourceId),
  };
}

function resolveOptionalEquippedPlan(
  slotId: RoomAssetSlotId,
  category: MemoryCategory,
  requestedKey: string | null,
  manifest: AtlasManifestV1,
  sources: AtlasSourceMap,
): BasePlan {
  if (!requestedKey) {
    return {
      slotId,
      category,
      requestedKey: null,
      resolvedKey: null,
      file: null,
      sourceId: null,
      initialStatus: 'not_applicable',
      reason: 'unequipped',
      usedSharedFallback: false,
      requestKey: null,
    };
  }
  return resolveRequiredAtlasPlan(slotId, category, requestedKey, manifest, sources);
}

/** Resolve the full 34-slot room asset plan for the active city and equipped gear. */
export function resolveRoomAssetPlan(
  manifest: AtlasManifestV1,
  sources: AtlasSourceMap,
  cityIndex: number,
  equipped: RoomEquippedView,
  hints?: RoomAssetPlanHints,
): Record<RoomAssetSlotId, RoomAssetSlotPlan> {
  const cc = getCountryTheme(cityIndex).countryCode;
  const plan = {} as Record<RoomAssetSlotId, BasePlan>;

  plan.bg = resolveBgPlan(cc, manifest, sources);

  for (const def of CORE_SLOT_DEFS) {
    plan[def.slotId] = resolveRequiredAtlasPlan(
      def.slotId,
      def.category,
      def.atlasKey,
      manifest,
      sources,
    );
  }

  for (const def of OPTIONAL_ATLAS_DEFS) {
    plan[def.slotId] = manifest.atlases[def.atlasKey]
      ? resolveRequiredAtlasPlan(def.slotId, def.category, def.atlasKey, manifest, sources)
      : {
          slotId: def.slotId,
          category: def.category,
          requestedKey: def.atlasKey,
          resolvedKey: null,
          file: null,
          sourceId: null,
          initialStatus: 'not_applicable',
          reason: 'optional_not_in_manifest',
          usedSharedFallback: false,
          requestKey: null,
        };
  }

  for (let i = 0; i < EQUIP_SLOT_IDS.length; i++) {
    const slotId = EQUIP_SLOT_IDS[i];
    plan[slotId] = resolveCityLocalPlan(slotId, `equip.${cc}.${i}`, cc, manifest, sources);
  }

  for (let i = 0; i < DISH_SLOT_IDS.length; i++) {
    const slotId = DISH_SLOT_IDS[i];
    plan[slotId] = resolveCityLocalPlan(slotId, `dish.${cc}.${i}`, cc, manifest, sources);
  }

  plan.chefHat = resolveOptionalEquippedPlan(
    'chefHat',
    'staffAndGear',
    equipped.hat ? clothingAtlasKey('chef', 'hat', equipped.hat) : null,
    manifest,
    sources,
  );
  plan.chefApron = resolveOptionalEquippedPlan(
    'chefApron',
    'staffAndGear',
    equipped.apron ? clothingAtlasKey('chef', 'apron', equipped.apron) : null,
    manifest,
    sources,
  );
  plan.chefShoes = resolveOptionalEquippedPlan(
    'chefShoes',
    'staffAndGear',
    equipped.shoes ? clothingAtlasKey('chef', 'shoes', equipped.shoes) : null,
    manifest,
    sources,
  );
  plan.waiterHat = resolveOptionalEquippedPlan(
    'waiterHat',
    'staffAndGear',
    equipped.hat ? clothingAtlasKey('waiter', 'hat', equipped.hat) : null,
    manifest,
    sources,
  );
  plan.waiterApron = resolveOptionalEquippedPlan(
    'waiterApron',
    'staffAndGear',
    equipped.apron ? clothingAtlasKey('waiter', 'apron', equipped.apron) : null,
    manifest,
    sources,
  );
  plan.waiterShoes = resolveOptionalEquippedPlan(
    'waiterShoes',
    'staffAndGear',
    equipped.shoes ? clothingAtlasKey('waiter', 'shoes', equipped.shoes) : null,
    manifest,
    sources,
  );
  plan.pet = resolveOptionalEquippedPlan(
    'pet',
    'guestsOffererPet',
    equipped.pet ? `pet.${equipped.pet}` : null,
    manifest,
    sources,
  );

  const open = new Set(hints?.openRecipeSlots ?? [0]);
  const out = {} as Record<RoomAssetSlotId, RoomAssetSlotPlan>;
  for (const slotId of ROOM_ASSET_SLOT_IDS) {
    const base = plan[slotId];
    const entry = base.resolvedKey ? manifest.atlases[base.resolvedKey] : undefined;
    out[slotId] = {
      ...base,
      estimatedBytes: entry ? estimateAtlasEntryBytes(entry) : 0,
      priority: slotPriority(slotId, open),
    };
  }
  return out;
}

/** Load order: ground, crew, guests + open product first; everything else queued behind. */
export function slotPriority(
  slotId: RoomAssetSlotId,
  openRecipeSlots: ReadonlySet<number>,
): number {
  switch (slotId) {
    case 'bg':
      return 0;
    case 'waiter':
    case 'chef':
      return 1;
    case 'customer':
    case 'customer2':
      return 2;
    case 'table':
    case 'chairBack':
    case 'chairFront':
    case 'counterFront':
    case 'shelf':
    case 'customerWalk':
    case 'customer2Walk':
      return 3;
    case 'pet':
      return 5;
    default:
      break;
  }
  const m = /^(equip|dish)\.(\d)$/.exec(slotId);
  if (m) return openRecipeSlots.has(Number(m[2])) ? 2 : 4;
  return 4;
}

const HOLDABLE_SLOTS: ReadonlySet<RoomAssetSlotId> = new Set<RoomAssetSlotId>([
  'chefHat',
  'chefApron',
  'chefShoes',
  'waiterHat',
  'waiterApron',
  'waiterShoes',
  'pet',
]);

function makePlaceholderPlan(slotId: RoomAssetSlotId): RoomAssetSlotPlan {
  const category: MemoryCategory = /^(waiter|chef)/.test(slotId)
    ? 'staffAndGear'
    : /^(customer|offerer|pet)/.test(slotId)
      ? 'guestsOffererPet'
      : 'roomAndProps';
  return {
    slotId,
    category,
    requestedKey: null,
    resolvedKey: null,
    file: null,
    sourceId: null,
    initialStatus: 'not_applicable',
    reason: 'none',
    usedSharedFallback: false,
    requestKey: null,
    estimatedBytes: 0,
    priority: 4,
  };
}

interface InternalSlotState<TImage extends DecodedImageLike> {
  readonly slotId: RoomAssetSlotId;
  plan: RoomAssetSlotPlan;
  lease: SharedImageLease<TImage> | null;
  unsubscribe: (() => void) | null;
  /** Previous layer kept visible until the new one loads (only when budget allows and room is visible). */
  held: SharedImageLease<TImage> | null;
  reportedLoaded: boolean;
  reportedFailed: boolean;
  reportedRetryAttempt: number;
}

export class RoomAssetLoaderController<TImage extends DecodedImageLike> {
  private readonly store: SharedImageStore<TImage>;
  private readonly ownsStore: boolean;
  private readonly retryDelaysMs: readonly number[];
  private readonly maxAttempts: number;
  private readonly recoveryCooldownMs: number;
  private readonly probeDelaysMs: readonly number[];
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, delayMs: number) => TimerHandle;
  private readonly clearTimer: (handle: TimerHandle) => void;
  private readonly onDiagnostic?: (event: RoomAssetDiagnosticEvent) => void;

  private readonly slots: Record<RoomAssetSlotId, InternalSlotState<TImage>>;
  private generation = 0;
  private lastAutoRecoveryAt: number | null = null;
  private disposed = false;
  private initialized = false;
  private visible = true;
  private updating = false;
  private probeIndex = 0;
  private probeTimer: TimerHandle | null = null;
  private startedAtMs: number | null = null;
  private coreReadyAtMs: number | null = null;
  private allReadyAtMs: number | null = null;
  private subscribers = new Set<() => void>();
  private cachedSnapshot: RoomAssetControllerSnapshot<TImage> | null = null;

  constructor(options: RoomAssetLoaderControllerOptions<TImage>) {
    this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this.maxAttempts = this.retryDelaysMs.length + 1;
    this.recoveryCooldownMs = Math.max(
      0,
      options.recoveryCooldownMs ?? DEFAULT_RECOVERY_COOLDOWN_MS,
    );
    this.probeDelaysMs = options.recoveryProbeDelaysMs ?? [];
    this.now = options.now ?? (() => Date.now());
    this.setTimer = options.setTimer ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => globalThis.clearTimeout(handle));
    this.onDiagnostic = options.onDiagnostic;

    const slots = {} as Record<RoomAssetSlotId, InternalSlotState<TImage>>;
    for (const slotId of ROOM_ASSET_SLOT_IDS) {
      slots[slotId] = {
        slotId,
        plan: makePlaceholderPlan(slotId),
        lease: null,
        unsubscribe: null,
        held: null,
        reportedLoaded: false,
        reportedFailed: false,
        reportedRetryAttempt: 0,
      };
    }
    this.slots = slots;

    if (options.store) {
      this.store = options.store;
      this.ownsStore = false;
    } else {
      this.ownsStore = true;
      this.store = new SharedImageStore<TImage>({
        loader: (sourceId, meta) => {
          const slotId = this.slotIdForKey(meta.atlasKey);
          return options.loader(sourceId, { ...meta, slotId });
        },
        retryDelaysMs: this.retryDelaysMs,
        maxConcurrent: Math.max(1, options.maxConcurrent ?? DEFAULT_MAX_CONCURRENT),
        attemptTimeoutMs: options.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS,
        releaseGraceMs: options.releaseGraceMs,
        setTimer: this.setTimer,
        clearTimer: this.clearTimer,
      });
    }
  }

  private slotIdForKey(key: string): RoomAssetSlotId {
    for (const id of ROOM_ASSET_SLOT_IDS) {
      const plan = this.slots[id].plan;
      if (plan.resolvedKey === key && plan.initialStatus === 'loading') return id;
    }
    return 'bg';
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  getStore(): SharedImageStore<TImage> {
    return this.store;
  }

  subscribe(listener: () => void): () => void {
    if (this.disposed) return () => {};
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  /** Room visibility: hidden rooms never keep a previous layer alongside the new one. */
  setVisible(visible: boolean): void {
    if (this.disposed || this.visible === visible) return;
    this.visible = visible;
    if (!visible) {
      let any = false;
      for (const id of ROOM_ASSET_SLOT_IDS) {
        if (this.releaseHeld(this.slots[id])) any = true;
      }
      if (any) this.changed();
      this.clearProbe();
    } else {
      this.scheduleProbe();
    }
  }

  updatePlan(
    manifest: AtlasManifestV1,
    sources: AtlasSourceMap,
    cityIndex: number,
    equipped: RoomEquippedView,
    hints?: RoomAssetPlanHints,
  ): void {
    if (this.disposed) return;

    const nextPlans = resolveRoomAssetPlan(manifest, sources, cityIndex, equipped, hints);
    const changedSlots: InternalSlotState<TImage>[] = [];
    let anyChanged = false;

    this.updating = true;
    if (this.startedAtMs === null) this.startedAtMs = this.now();

    // Pass 1: release everything that changed (old city / old outfit) BEFORE reserving new bytes.
    for (const slotId of ROOM_ASSET_SLOT_IDS) {
      const slot = this.slots[slotId];
      const newPlan = nextPlans[slotId];
      const sameSourceLoading =
        this.initialized &&
        newPlan.initialStatus === 'loading' &&
        slot.plan.initialStatus === 'loading' &&
        newPlan.requestKey !== null &&
        newPlan.requestKey === slot.plan.requestKey;

      if (sameSourceLoading) {
        if (
          newPlan.requestedKey !== slot.plan.requestedKey ||
          newPlan.reason !== slot.plan.reason ||
          newPlan.usedSharedFallback !== slot.plan.usedSharedFallback ||
          newPlan.priority !== slot.plan.priority
        ) {
          slot.plan = newPlan;
          anyChanged = true;
        }
        continue;
      }

      const unchanged =
        this.initialized &&
        newPlan.requestKey === slot.plan.requestKey &&
        newPlan.initialStatus === slot.plan.initialStatus &&
        newPlan.reason === slot.plan.reason &&
        newPlan.requestedKey === slot.plan.requestedKey;
      if (unchanged) {
        if (newPlan.priority !== slot.plan.priority) slot.plan = newPlan;
        continue;
      }

      anyChanged = true;
      changedSlots.push(slot);
      const oldLease = slot.lease;
      const oldLoaded = oldLease?.getState().status === 'loaded';
      slot.unsubscribe?.();
      slot.unsubscribe = null;
      slot.lease = null;
      this.releaseHeld(slot);
      const holdOld =
        this.visible &&
        HOLDABLE_SLOTS.has(slot.slotId) &&
        newPlan.initialStatus === 'loading' &&
        oldLoaded &&
        oldLease !== null;
      if (holdOld) {
        slot.held = oldLease;
      } else {
        oldLease?.release();
      }
      slot.plan = newPlan;
      slot.reportedLoaded = false;
      slot.reportedFailed = false;
      slot.reportedRetryAttempt = 0;
    }

    // Pass 2: drop held layers that cannot be stacked within the budget, then acquire.
    for (const slot of changedSlots) {
      const plan = slot.plan;
      if (slot.held && plan.initialStatus === 'loading') {
        const fits = this.store.canReserve(
          fromAtlasMemoryCategory(plan.category),
          plan.estimatedBytes,
        );
        if (!fits) this.releaseHeld(slot);
      }
    }
    for (const slot of changedSlots) {
      this.acquireSlot(slot);
    }

    this.initialized = true;
    this.updating = false;

    if (!anyChanged) return;
    this.observeAll();
    this.changed();
    this.scheduleProbe();
  }

  /** Slots with lifetime / lease inspection for tests and diagnostics. */
  hasHeldLayer(slotId: RoomAssetSlotId): boolean {
    return this.slots[slotId].held !== null;
  }

  retryFailed(trigger: RetryTrigger = 'manual'): boolean {
    if (this.disposed) return false;

    const isManual = trigger === 'manual';
    const nowMs = this.now();
    if (
      !isManual &&
      this.lastAutoRecoveryAt !== null &&
      nowMs - this.lastAutoRecoveryAt < this.recoveryCooldownMs
    ) {
      return false;
    }

    const failedSlots: InternalSlotState<TImage>[] = [];
    for (const slotId of ROOM_ASSET_SLOT_IDS) {
      const slot = this.slots[slotId];
      if (slot.lease && slot.lease.getState().status === 'failed') failedSlots.push(slot);
    }
    if (failedSlots.length === 0) return false;

    if (!isManual) this.lastAutoRecoveryAt = nowMs;

    this.generation += 1;
    const retriedSlots: RoomAssetSlotId[] = failedSlots.map((s) => s.slotId);
    for (const slot of failedSlots) {
      slot.reportedFailed = false;
      slot.reportedRetryAttempt = 0;
    }
    this.updating = true;
    this.store.retryFailed();
    this.updating = false;

    this.emitDiagnostic({
      type: 'recovery_triggered',
      trigger,
      retriedSlots,
      generation: this.generation,
    });
    this.observeAll();
    this.changed();
    return true;
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearProbe();
    for (const slotId of ROOM_ASSET_SLOT_IDS) {
      const slot = this.slots[slotId];
      slot.unsubscribe?.();
      slot.unsubscribe = null;
      slot.lease?.release();
      slot.lease = null;
      slot.held?.release();
      slot.held = null;
    }
    if (this.ownsStore) this.store.destroy();
    this.subscribers.clear();
    this.cachedSnapshot = null;
  }

  // ------------------------------------------------------------------ internals

  private acquireSlot(slot: InternalSlotState<TImage>): void {
    const plan = slot.plan;
    if (
      plan.initialStatus !== 'loading' ||
      plan.sourceId === null ||
      plan.resolvedKey === null ||
      plan.file === null
    ) {
      return;
    }
    const lease = this.store.acquire({
      key: plan.resolvedKey,
      sourceId: plan.sourceId,
      file: plan.file,
      category: fromAtlasMemoryCategory(plan.category),
      estimatedBytes: plan.estimatedBytes,
      priority: plan.priority,
    });
    slot.lease = lease;
    slot.unsubscribe = lease.subscribe(() => this.onLeaseChange(slot, lease));
  }

  private releaseHeld(slot: InternalSlotState<TImage>): boolean {
    if (!slot.held) return false;
    slot.held.release();
    slot.held = null;
    return true;
  }

  private onLeaseChange(slot: InternalSlotState<TImage>, lease: SharedImageLease<TImage>): void {
    if (this.disposed || slot.lease !== lease || this.updating) return;
    this.observeSlot(slot);
    this.reconcileHeld(slot);
    this.changed();
  }

  /** Release the previous layer once the new one loaded, failed to fit, or failed outright. */
  private reconcileHeld(slot: InternalSlotState<TImage>): void {
    if (!slot.held || !slot.lease) return;
    const st = slot.lease.getState();
    if (st.status === 'loaded' || st.status === 'failed' || st.phase === 'blocked_budget') {
      const overBudget = st.status === 'failed' && st.failureKind === 'over_budget';
      this.releaseHeld(slot);
      if (overBudget) this.store.retryFailed();
    }
  }

  private observeAll(): void {
    for (const id of ROOM_ASSET_SLOT_IDS) {
      const slot = this.slots[id];
      if (slot.lease) {
        this.observeSlot(slot);
        this.reconcileHeld(slot);
      }
    }
  }

  private observeSlot(slot: InternalSlotState<TImage>): void {
    const lease = slot.lease;
    if (!lease) return;
    const st = lease.getState();
    const key = slot.plan.resolvedKey ?? slot.slotId;
    if (st.status === 'loaded' && !slot.reportedLoaded && st.image) {
      slot.reportedLoaded = true;
      this.emitDiagnostic({
        type: 'slot_loaded',
        slotId: slot.slotId,
        atlasKey: key,
        attempt: st.attempts,
        widthPx: st.image.width(),
        heightPx: st.image.height(),
      });
    } else if (
      st.status === 'loading' &&
      st.phase === 'retry_wait' &&
      st.attempts !== slot.reportedRetryAttempt
    ) {
      slot.reportedRetryAttempt = st.attempts;
      this.emitDiagnostic({
        type: 'slot_retry_scheduled',
        slotId: slot.slotId,
        atlasKey: key,
        attempt: st.attempts,
        delayMs: this.retryDelaysMs[Math.max(0, st.attempts - 1)] ?? 0,
        error: st.lastError ?? '',
      });
    } else if (st.status === 'failed' && !slot.reportedFailed) {
      slot.reportedFailed = true;
      this.emitDiagnostic({
        type: 'slot_failed',
        slotId: slot.slotId,
        atlasKey: key,
        attempts: st.attempts,
        error: st.lastError ?? '',
      });
    }
    const t = this.now();
    const snap = this.computeSummaryFlags();
    if (this.coreReadyAtMs === null && snap.coreReady) this.coreReadyAtMs = t;
    if (this.allReadyAtMs === null && snap.allReady) this.allReadyAtMs = t;
  }

  private computeSummaryFlags(): { coreReady: boolean; allReady: boolean } {
    let loading = 0;
    let failed = 0;
    let missing = 0;
    let coreLoading = 0;
    let coreTotal = 0;
    for (const id of ROOM_ASSET_SLOT_IDS) {
      const status = this.statusOf(this.slots[id]);
      if (status === 'not_applicable') continue;
      const core = this.slots[id].plan.priority <= CORE_PRIORITY_MAX;
      if (core) coreTotal += 1;
      if (status === 'loading') {
        loading += 1;
        if (core) coreLoading += 1;
      } else if (status === 'failed') failed += 1;
      else if (status === 'missing_source') missing += 1;
    }
    return {
      coreReady: this.initialized && coreTotal > 0 && coreLoading === 0,
      allReady: this.initialized && loading === 0 && failed === 0 && missing === 0,
    };
  }

  private statusOf(slot: InternalSlotState<TImage>): RoomAssetSlotStatus {
    if (slot.plan.initialStatus !== 'loading') return slot.plan.initialStatus;
    const st = slot.lease?.getState();
    if (!st) return 'loading';
    if (st.status === 'loaded') return 'loaded';
    if (st.status === 'failed') return 'failed';
    return 'loading';
  }

  private changed(): void {
    this.cachedSnapshot = null;
    this.notify();
  }

  // ------------------------------------------------------------------ recovery probe

  private clearProbe(): void {
    if (this.probeTimer !== null) {
      this.clearTimer(this.probeTimer);
      this.probeTimer = null;
    }
  }

  /** Bounded probe while degraded and visible: 15 / 30 / 60 s, then every 60 s. */
  private scheduleProbe(): void {
    if (this.disposed || this.probeDelaysMs.length === 0) return;
    if (!this.visible || this.probeTimer !== null) return;
    let hasFailed = false;
    for (const id of ROOM_ASSET_SLOT_IDS) {
      if (this.statusOf(this.slots[id]) === 'failed') {
        hasFailed = true;
        break;
      }
    }
    if (!hasFailed) {
      this.probeIndex = 0;
      return;
    }
    const delay =
      this.probeDelaysMs[Math.min(this.probeIndex, this.probeDelaysMs.length - 1)] ?? 60_000;
    this.probeTimer = this.setTimer(() => {
      this.probeTimer = null;
      if (this.disposed) return;
      this.probeIndex += 1;
      if (this.visible) this.retryFailed('probe');
      this.scheduleProbe();
    }, delay);
  }

  getSnapshot(): RoomAssetControllerSnapshot<TImage> {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    this.scheduleProbeIfNeeded();

    const slotDiagnostics = {} as Record<RoomAssetSlotId, RoomAssetSlotDiagnostic>;
    const stats: DecodedTextureStat[] = [];
    const budgetResources: Omit<TrackedImageResource, 'bytes'>[] = [];
    const images = {} as Record<RoomAssetSlotId, TImage | null>;

    let loadedCount = 0;
    let loadingCount = 0;
    let failedCount = 0;
    let missingSourceCount = 0;
    let notApplicableCount = 0;
    let hungCount = 0;
    let decodeFailedCount = 0;
    let contentUnavailableCount = 0;
    let coreTotal = 0;
    let coreLoaded = 0;
    let coreLoading = 0;
    const failedKeys: string[] = [];
    const missingSourceKeys: string[] = [];
    const loadingKeys: string[] = [];

    for (const slotId of ROOM_ASSET_SLOT_IDS) {
      const slot = this.slots[slotId];
      const st = slot.lease?.getState();
      const heldImg = slot.held?.getState().image ?? null;
      const own = st?.image ?? null;
      const img = own ?? heldImg;
      images[slotId] = img;
      const status = this.statusOf(slot);
      const widthPx = img ? img.width() : 0;
      const heightPx = img ? img.height() : 0;
      const bytes = img ? computeImageMemoryBytes(widthPx, heightPx) : 0;

      slotDiagnostics[slotId] = {
        slotId,
        category: slot.plan.category,
        requestedKey: slot.plan.requestedKey,
        resolvedKey: slot.plan.resolvedKey,
        file: slot.plan.file,
        status,
        reason: slot.plan.reason,
        usedSharedFallback: slot.plan.usedSharedFallback,
        attempts: st?.attempts ?? 0,
        maxAttempts: this.maxAttempts,
        lastError: st?.lastError ?? null,
        failureKind: st?.failureKind ?? 'none',
        phase: st ? st.phase : 'none',
        generation: st?.generation ?? 0,
        priority: slot.plan.priority,
        widthPx,
        heightPx,
        bytes,
      };

      const diagKey = slot.plan.resolvedKey ?? slot.plan.requestedKey ?? slotId;
      const core = slot.plan.priority <= CORE_PRIORITY_MAX && status !== 'not_applicable';
      if (core) coreTotal += 1;
      switch (status) {
        case 'loaded':
          loadedCount += 1;
          if (core) coreLoaded += 1;
          break;
        case 'loading':
          loadingCount += 1;
          loadingKeys.push(diagKey);
          if (core) coreLoading += 1;
          if (st && (st.failureKind === 'timeout' || st.failureKind === 'stalled')) hungCount += 1;
          break;
        case 'failed':
          failedCount += 1;
          failedKeys.push(diagKey);
          if (st && (st.failureKind === 'timeout' || st.failureKind === 'stalled')) hungCount += 1;
          else decodeFailedCount += 1;
          break;
        case 'missing_source':
          missingSourceCount += 1;
          missingSourceKeys.push(diagKey);
          break;
        case 'not_applicable':
          notApplicableCount += 1;
          if (slot.plan.reason === 'city_content_unavailable') contentUnavailableCount += 1;
          break;
      }

      if (img) {
        const memKey = slot.plan.resolvedKey ?? slotId;
        stats.push({ key: memKey, category: slot.plan.category, widthPx, heightPx });
        budgetResources.push({
          key: memKey,
          category: fromAtlasMemoryCategory(slot.plan.category),
          width: widthPx,
          height: heightPx,
        });
      }
      // A previous layer that is still held (own image shown) also counts: both are decoded.
      if (own && heldImg && slot.held) {
        const hw = heldImg.width();
        const hh = heldImg.height();
        stats.push({ key: `${slotId}.held`, category: slot.plan.category, widthPx: hw, heightPx: hh });
        budgetResources.push({
          key: `${slotId}.held`,
          category: fromAtlasMemoryCategory(slot.plan.category),
          width: hw,
          height: hh,
        });
      }
    }

    const totalApplicableCount = ROOM_ASSET_SLOT_IDS.length - notApplicableCount;
    const coreReady = this.initialized && coreTotal > 0 && coreLoading === 0;
    const allReady =
      this.initialized && loadingCount === 0 && failedCount === 0 && missingSourceCount === 0;
    const summary: RoomAssetSummary = {
      totalApplicableCount,
      loadedCount,
      loadingCount,
      failedCount,
      missingSourceCount,
      notApplicableCount,
      failedKeys,
      missingSourceKeys,
      loadingKeys,
      canRetry: failedCount > 0,
      isDegraded: failedCount > 0 || missingSourceCount > 0,
      isReady: allReady,
      generation: this.generation,
      hungCount,
      decodeFailedCount,
      contentUnavailableCount,
      coreTotalCount: coreTotal,
      coreLoadedCount: coreLoaded,
      coreReady,
      phase: !this.initialized
        ? 'idle'
        : allReady
          ? 'complete'
          : coreReady
            ? 'core_ready'
            : 'core_loading',
      startedAtMs: this.startedAtMs,
      coreReadyAtMs: this.coreReadyAtMs,
      allReadyAtMs: this.allReadyAtMs,
    };

    const snapshot: RoomAssetControllerSnapshot<TImage> = {
      bg: images.bg,
      table: images.table,
      tableLocked: images.tableLocked,
      chairBack: images.chairBack,
      chairFront: images.chairFront,
      counterFront: images.counterFront,
      shelf: images.shelf,
      slotLocked: images.slotLocked,
      equip: EQUIP_SLOT_IDS.map((id) => images[id]),
      dishes: DISH_SLOT_IDS.map((id) => images[id]),
      waiter: images.waiter,
      chef: images.chef,
      customer: images.customer,
      customer2: images.customer2,
      customerWalk: images.customerWalk,
      customer2Walk: images.customer2Walk,
      offerer: images.offerer,
      chefHat: images.chefHat,
      chefApron: images.chefApron,
      chefShoes: images.chefShoes,
      waiterHat: images.waiterHat,
      waiterApron: images.waiterApron,
      waiterShoes: images.waiterShoes,
      pet: images.pet,
      slots: slotDiagnostics,
      summary,
      memoryReport: evaluateMemoryBudget(stats),
      memoryEstimate: evaluateDecodedTextureBudget(budgetResources, 'room_partial_rgba_estimate'),
      sharedStore: this.store.getSnapshot(),
    };

    this.cachedSnapshot = snapshot;
    return snapshot;
  }

  private scheduleProbeIfNeeded(): void {
    if (this.probeTimer === null && this.probeDelaysMs.length > 0) this.scheduleProbe();
  }

  private emitDiagnostic(event: RoomAssetDiagnosticEvent): void {
    this.onDiagnostic?.(event);
  }

  private notify(): void {
    if (this.disposed) return;
    for (const listener of Array.from(this.subscribers)) {
      listener();
    }
  }
}

// ---------------------------------------------------------------------------
// Room window helpers (pure; used by RoomV3)
// ---------------------------------------------------------------------------

export const ROOM_WORLD_W = 375;
export { WORLD_H_V3 as ROOM_WORLD_H } from './roomLayout';
/** Vertical drag starts after this many pt and only when mostly vertical. */
export const ROOM_DRAG_THRESHOLD_PT = 8;

export interface RoomContentMetrics {
  contentHeight: number;
  maxScrollY: number;
  canScroll: boolean;
}

/** Fit by width (scale = w/375); content that is taller than the window scrolls vertically. */
export function computeRoomContentMetrics(width: number, height: number): RoomContentMetrics {
  if (!(width > 0) || !(height > 0)) return { contentHeight: Math.max(0, height), maxScrollY: 0, canScroll: false };
  const worldH = (width * ROOM_WORLD_H) / ROOM_WORLD_W;
  if (worldH <= height + 0.5) return { contentHeight: height, maxScrollY: 0, canScroll: false };
  return { contentHeight: worldH, maxScrollY: worldH - height, canScroll: true };
}

export function clampRoomScroll(scrollY: number, maxScrollY: number): number {
  if (!Number.isFinite(scrollY)) return 0;
  return Math.min(Math.max(0, scrollY), Math.max(0, maxScrollY));
}

/** Distinguishes hung, decode-failed and missing sources (never calls a fallback "loaded"). */
export function degradedMessage(summary: RoomAssetSummary): string {
  if (summary.failedCount > 0) {
    return summary.hungCount >= summary.decodeFailedCount && summary.hungCount > 0
      ? '3D görseller geç yanıt veriyor'
      : '3D görseller yüklenemedi';
  }
  return 'Eksik görsel kaynağı (yedek görünüm)';
}

/** Format a concise single-line diagnostic summary for logs and dev inspection. */
export function formatRoomAssetDiagnostics<TImage extends DecodedImageLike>(
  snapshot: Pick<RoomAssetControllerSnapshot<TImage>, 'summary' | 'slots' | 'memoryEstimate'>,
  options?: { includeAllLoaded?: boolean },
): string {
  const { summary, slots, memoryEstimate } = snapshot;
  const header =
    `loaded=${summary.loadedCount}/${summary.totalApplicableCount} ` +
    `loading=${summary.loadingCount} failed=${summary.failedCount} ` +
    `missing=${summary.missingSourceCount} na=${summary.notApplicableCount} ` +
    `gen=${summary.generation} ` +
    `mem=${memoryEstimate.totalMiB.toFixed(2)}/${memoryEstimate.budgetMiB}MiB (${memoryEstimate.scope})`;

  const includeAll = options?.includeAllLoaded === true;
  const details: string[] = [];
  for (const slotId of ROOM_ASSET_SLOT_IDS) {
    const d = slots[slotId];
    if (
      d.status === 'failed' ||
      d.status === 'missing_source' ||
      ((d.status === 'loaded' || d.status === 'loading') && (includeAll || d.attempts > 1))
    ) {
      const keyLabel = d.resolvedKey ?? d.requestedKey ?? d.slotId;
      const errPart = d.lastError ? ` err=${d.lastError}` : '';
      details.push(
        `${keyLabel}[${d.status} ${d.attempts}/${d.maxAttempts} ${d.widthPx}x${d.heightPx}${errPart}]`,
      );
    }
  }

  return details.length > 0 ? `${header} | ${details.join(', ')}` : header;
}
