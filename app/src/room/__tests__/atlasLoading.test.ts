import { Image } from 'react-native';
import { Skia } from '@shopify/react-native-skia';
import { ATLAS_MANIFEST, FILE_SOURCES } from '../../../assets/tur3/sources';
import {
  DEFAULT_TUR3_MANIFEST,
  DEFAULT_TUR3_SOURCES,
  bindTur3Assets,
  defaultLoadSkiaAsset,
  getActiveTur3Assets,
  resetTur3Assets,
} from '../tur3AtlasLoader';
import type { AtlasEntry, AtlasManifestV1, AtlasSourceMap } from '../atlasContract';
import {
  EMPTY_ATLAS_SOURCES,
  PLACEHOLDER_MANIFEST_V1,
  inferSheetCols,
} from '../atlasContract';
import {
  DEFAULT_MAX_CONCURRENT,
  DEFAULT_RECOVERY_COOLDOWN_MS,
  DEFAULT_RETRY_DELAYS_MS,
  ROOM_ASSET_SLOT_IDS,
  RoomAssetLoaderController,
  formatRoomAssetDiagnostics,
  resolveRoomAssetPlan,
  type AssetLoadMeta,
  type DecodedImageLike,
  type RoomAssetDiagnosticEvent,
  type RoomAssetSlotId,
} from '../roomAssetState';
import {
  BYTES_PER_MIB,
  CATEGORY_BUDGET_MIB,
  TOTAL_IMAGE_BUDGET_MIB,
  classifyAtlasMemoryCategory,
  computeImageMemoryBytes,
} from '../../services/memoryBudget';
import type { RoomEquippedView } from '../v3Contract';
import { getCountryTheme } from '../themes';

// ---------------------------------------------------------------------------
// Jest Mocks (Node testEnvironment has no PNG transformer or Skia runtime)
// ---------------------------------------------------------------------------

jest.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
  Image: {
    resolveAssetSource: jest.fn(),
  },
  Platform: {
    OS: 'ios',
    select: jest.fn((spec: Record<string, unknown>) => ('ios' in spec ? spec.ios : spec.default)),
  },
}));

jest.mock('@shopify/react-native-skia', () => ({
  Skia: {
    Data: {
      fromURI: jest.fn(),
    },
    Image: {
      MakeImageFromEncoded: jest.fn(),
    },
  },
}));

jest.mock('../../../assets/tur3/sources', () => {
  const manifest = require('../../../assets/tur3/manifest.json') as {
    version: 1;
    atlases: Record<string, { file: string }>;
  };
  const fileSources: Record<string, number> = {};
  const atlasSources: Record<string, number> = {};
  let nextId = 1001;
  for (const [key, entry] of Object.entries(manifest.atlases)) {
    if (!(entry.file in fileSources)) {
      fileSources[entry.file] = nextId++;
    }
    atlasSources[key] = fileSources[entry.file];
  }
  return {
    ATLAS_MANIFEST: manifest,
    ATLAS_SOURCES: atlasSources,
    FILE_SOURCES: fileSources,
    ICON_SOURCES: atlasSources,
    ATLAS_KEYS: Object.keys(atlasSources),
    getAtlasSource: (key: string) => atlasSources[key],
    getAtlasEntry: (key: string) => manifest.atlases[key],
    default: fileSources,
  };
});

// ---------------------------------------------------------------------------
// Test Helpers
// ---------------------------------------------------------------------------

const REAL_MANIFEST = ATLAS_MANIFEST as unknown as AtlasManifestV1;
const REAL_SOURCES: AtlasSourceMap = FILE_SOURCES;

const UNEQUIPPED: RoomEquippedView = {
  hat: null,
  apron: null,
  shoes: null,
  pet: null,
};

const FULL_EQUIPPED: RoomEquippedView = {
  hat: 'susam',
  apron: 'lale',
  shoes: 'bogaz',
  pet: 'serce',
};

interface MockImage extends DecodedImageLike {
  readonly id: string;
  readonly dispose: jest.Mock<void, []>;
}

function makeMockImage(id: string, width = 128, height = 128): MockImage {
  return {
    id,
    width: () => width,
    height: () => height,
    dispose: jest.fn(),
  };
}

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: Error) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(turns = 8): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve();
  }
}

function computeManifestSheetDims(entry: AtlasEntry): { width: number; height: number } {
  const cols = inferSheetCols(entry);
  let maxEndRow = entry.dirs.length;
  for (const clip of Object.values(entry.clips)) {
    const endRow = clip.row + entry.dirs.length;
    if (endRow > maxEndRow) {
      maxEndRow = endRow;
    }
  }
  return {
    width: cols * entry.cell[0],
    height: maxEndRow * entry.cell[1],
  };
}

function makeManifestLoader(
  manifest: AtlasManifestV1,
  dimOverrides: Readonly<Record<string, readonly [number, number]>> = {},
) {
  const images = new Map<string, MockImage>();
  const loader = jest.fn(async (_sourceId: number, meta: AssetLoadMeta): Promise<MockImage> => {
    const override = dimOverrides[meta.atlasKey];
    let width = 128;
    let height = 128;
    if (override) {
      [width, height] = override;
    } else {
      const entry = manifest.atlases[meta.atlasKey];
      if (entry) {
        const dims = computeManifestSheetDims(entry);
        width = dims.width;
        height = dims.height;
      }
    }
    const img = makeMockImage(`${meta.atlasKey}#${meta.attempt}`, width, height);
    images.set(`${meta.slotId}:${meta.atlasKey}`, img);
    return img;
  });
  return { loader, images };
}

// Manifest-derived expectations (no hard-coded set sizes): every slot is applicable except
// the 7 optional equipped-gear slots (hat/apron/shoes x2 + pet) when nothing is equipped.
const UNEQUIPPED_GEAR_SLOT_COUNT = 7;
const TOTAL_SLOT_COUNT = ROOM_ASSET_SLOT_IDS.length;
const APPLICABLE_UNEQUIPPED = TOTAL_SLOT_COUNT - UNEQUIPPED_GEAR_SLOT_COUNT;
const CITY_INDEXES = [0, 1, 2, 3, 4, 5] as const;
const TR_CITY = 0;
const JP_CITY = 2;
const countryOf = (cityIndex: number): string => getCountryTheme(cityIndex).countryCode;
const bgKeyOf = (cityIndex: number): string => `room.${countryOf(cityIndex)}.bg`;
const equipKeyOf = (cityIndex: number, i: number): string => `equip.${countryOf(cityIndex)}.${i}`;
const dishKeyOf = (cityIndex: number, i: number): string => `dish.${countryOf(cityIndex)}.${i}`;
/** Atlas keys a city needs for its own ground + equip + dish slots. */
function cityLocalKeys(cityIndex: number): string[] {
  const keys = [bgKeyOf(cityIndex)];
  for (let i = 0; i < 6; i++) keys.push(equipKeyOf(cityIndex, i), dishKeyOf(cityIndex, i));
  return keys;
}

beforeEach(() => {
  resetTur3Assets();
});

afterEach(() => {
  jest.useRealTimers();
  resetTur3Assets();
});

// ---------------------------------------------------------------------------
// 1. Empty start & explicit test inputs
// ---------------------------------------------------------------------------

describe('1. Empty start & explicit test inputs', () => {
  it('marks all required keys as missing_source with missing_static_source for EMPTY_ATLAS_SOURCES', () => {
    const loader = jest.fn(async () => makeMockImage('never'));
    const controller = new RoomAssetLoaderController<MockImage>({ loader });

    controller.updatePlan(REAL_MANIFEST, EMPTY_ATLAS_SOURCES, 0, UNEQUIPPED);
    const snap = controller.getSnapshot();

    expect(loader).not.toHaveBeenCalled();
    expect(snap.summary.totalApplicableCount).toBe(APPLICABLE_UNEQUIPPED);
    expect(snap.summary.missingSourceCount).toBe(APPLICABLE_UNEQUIPPED);
    expect(snap.summary.loadedCount).toBe(0);
    expect(snap.summary.loadingCount).toBe(0);
    expect(snap.summary.failedCount).toBe(0);
    expect(snap.summary.notApplicableCount).toBe(UNEQUIPPED_GEAR_SLOT_COUNT);
    expect(snap.summary.canRetry).toBe(false);
    expect(snap.summary.isDegraded).toBe(true);
    expect(snap.summary.isReady).toBe(false);
    expect(snap.summary.missingSourceKeys).toHaveLength(APPLICABLE_UNEQUIPPED);

    for (const slotId of ROOM_ASSET_SLOT_IDS) {
      const slot = snap.slots[slotId];
      if (
        slotId === 'chefHat' ||
        slotId === 'chefApron' ||
        slotId === 'chefShoes' ||
        slotId === 'waiterHat' ||
        slotId === 'waiterApron' ||
        slotId === 'waiterShoes' ||
        slotId === 'pet'
      ) {
        expect(slot.status).toBe('not_applicable');
        expect(slot.reason).toBe('unequipped');
      } else {
        // Walk sheets are in the manifest now, so they are required like every other slot.
        expect(slot.status).toBe('missing_source');
        expect(slot.reason).toBe('missing_static_source');
      }
    }

    controller.destroy();
  });

  it('honors bindTur3Assets explicit overrides and restores static defaults via resetTur3Assets', () => {
    const initial = getActiveTur3Assets();
    expect(initial.manifest).toBe(DEFAULT_TUR3_MANIFEST);
    expect(initial.sources).toBe(DEFAULT_TUR3_SOURCES);
    expect(Object.keys(initial.sources).length).toBeGreaterThan(0);

    bindTur3Assets(PLACEHOLDER_MANIFEST_V1, EMPTY_ATLAS_SOURCES);
    const overridden = getActiveTur3Assets();
    expect(overridden.manifest).toBe(PLACEHOLDER_MANIFEST_V1);
    expect(overridden.sources).toBe(EMPTY_ATLAS_SOURCES);

    resetTur3Assets();
    const restored = getActiveTur3Assets();
    expect(restored.manifest).toBe(DEFAULT_TUR3_MANIFEST);
    expect(restored.sources).toBe(DEFAULT_TUR3_SOURCES);
    expect(Object.keys(restored.sources)).toEqual(Object.keys(REAL_SOURCES));
  });
});

// ---------------------------------------------------------------------------
// 2. Module reload / Fast Refresh independence
// ---------------------------------------------------------------------------

describe('2. Module reload / Fast Refresh independence', () => {
  it('returns full ATLAS_MANIFEST & FILE_SOURCES on isolated import without importing RoomV3', () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const isolatedLoader = require('../tur3AtlasLoader') as typeof import('../tur3AtlasLoader');
      const active = isolatedLoader.getActiveTur3Assets();
      expect(active.manifest.version).toBe(1);
      expect(Object.keys(active.manifest.atlases)).toEqual(Object.keys(REAL_MANIFEST.atlases));
      expect(Object.keys(active.sources)).toEqual(Object.keys(REAL_SOURCES));
      expect(Object.keys(active.sources).length).toBeGreaterThan(50);
    });
  });

  it('starts cleanly with built-in defaults in a fresh isolateModules after bindTur3Assets override', () => {
    bindTur3Assets(PLACEHOLDER_MANIFEST_V1, EMPTY_ATLAS_SOURCES);
    expect(getActiveTur3Assets().sources).toBe(EMPTY_ATLAS_SOURCES);

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const freshLoader = require('../tur3AtlasLoader') as typeof import('../tur3AtlasLoader');
      const active = freshLoader.getActiveTur3Assets();
      expect(active.manifest).toBe(freshLoader.DEFAULT_TUR3_MANIFEST);
      expect(active.sources).toBe(freshLoader.DEFAULT_TUR3_SOURCES);
      expect(active.sources).not.toEqual({});
      expect(Object.keys(active.sources)).toEqual(Object.keys(REAL_SOURCES));
    });
  });
});

// ---------------------------------------------------------------------------
// 3. 4-way status distinction & advanced cities
// ---------------------------------------------------------------------------

describe('3. 4-way status distinction & advanced cities', () => {
  it('loads every applicable slot (incl. customer walk sheets) cleanly in Kadıköy (cityIndex 0) and marks only the 7 unequipped gear slots not_applicable', async () => {
    const { loader } = makeManifestLoader(REAL_MANIFEST);
    const controller = new RoomAssetLoaderController<MockImage>({ loader });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 0, UNEQUIPPED);
    await flushMicrotasks(20);

    const snap = controller.getSnapshot();
    expect(snap.summary.totalApplicableCount).toBe(APPLICABLE_UNEQUIPPED);
    expect(snap.summary.loadedCount).toBe(APPLICABLE_UNEQUIPPED);
    expect(snap.summary.notApplicableCount).toBe(UNEQUIPPED_GEAR_SLOT_COUNT);
    expect(snap.summary.loadingCount).toBe(0);
    expect(snap.summary.failedCount).toBe(0);
    expect(snap.summary.missingSourceCount).toBe(0);
    expect(snap.summary.isReady).toBe(true);
    expect(snap.summary.isDegraded).toBe(false);

    expect(snap.bg).not.toBeNull();
    expect(snap.slots.bg.resolvedKey).toBe('room.tr.bg');
    expect(snap.slots.bg.usedSharedFallback).toBe(false);
    expect(snap.slots.bg.reason).toBe('none');
    expect(snap.equip.every((img) => img !== null)).toBe(true);
    expect(snap.dishes.every((img) => img !== null)).toBe(true);
    expect(snap.waiter).not.toBeNull();
    expect(snap.chef).not.toBeNull();
    expect(snap.customer).not.toBeNull();
    expect(snap.offerer).not.toBeNull();
    expect(snap.customerWalk).not.toBeNull();
    expect(snap.customer2Walk).not.toBeNull();
    expect(snap.slots.customerWalk.status).toBe('loaded');
    expect(snap.slots.customerWalk.resolvedKey).toBe('customer.walk');
    expect(snap.slots.customer2Walk.status).toBe('loaded');
    expect(snap.slots.customer2Walk.resolvedKey).toBe('customer_2.walk');

    for (const id of [
      'chefHat',
      'chefApron',
      'chefShoes',
      'waiterHat',
      'waiterApron',
      'waiterShoes',
      'pet',
    ] as const) {
      expect(snap.slots[id].status).toBe('not_applicable');
      expect(snap.slots[id].reason).toBe('unequipped');
    }

    controller.destroy();
  });

  it('gives every city its own ground, equip and dish art (no shared TR ground) with zero errors', async () => {
    for (const cityIndex of CITY_INDEXES) {
      // The manifest must really carry this city's own content.
      for (const key of cityLocalKeys(cityIndex)) {
        expect(REAL_MANIFEST.atlases[key]).toBeDefined();
      }

      const { loader } = makeManifestLoader(REAL_MANIFEST);
      const controller = new RoomAssetLoaderController<MockImage>({ loader });

      controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, cityIndex, UNEQUIPPED);
      await flushMicrotasks(20);

      const snap = controller.getSnapshot();
      expect(snap.slots.bg.status).toBe('loaded');
      expect(snap.slots.bg.requestedKey).toBe(bgKeyOf(cityIndex));
      expect(snap.slots.bg.resolvedKey).toBe(bgKeyOf(cityIndex));
      expect(snap.slots.bg.usedSharedFallback).toBe(false);
      expect(snap.slots.bg.reason).toBe('none');
      expect(snap.bg).not.toBeNull();

      for (let i = 0; i < 6; i++) {
        const equipSlot = snap.slots[`equip.${i}` as RoomAssetSlotId];
        const dishSlot = snap.slots[`dish.${i}` as RoomAssetSlotId];
        expect(equipSlot.status).toBe('loaded');
        expect(equipSlot.resolvedKey).toBe(equipKeyOf(cityIndex, i));
        expect(equipSlot.reason).toBe('none');
        expect(dishSlot.status).toBe('loaded');
        expect(dishSlot.resolvedKey).toBe(dishKeyOf(cityIndex, i));
        expect(dishSlot.reason).toBe('none');
        expect(snap.equip[i]).not.toBeNull();
        expect(snap.dishes[i]).not.toBeNull();
      }

      expect(snap.summary.totalApplicableCount).toBe(APPLICABLE_UNEQUIPPED);
      expect(snap.summary.loadedCount).toBe(APPLICABLE_UNEQUIPPED);
      expect(snap.summary.notApplicableCount).toBe(UNEQUIPPED_GEAR_SLOT_COUNT);
      expect(snap.summary.failedCount).toBe(0);
      expect(snap.summary.missingSourceCount).toBe(0);
      expect(snap.summary.canRetry).toBe(false);
      expect(snap.summary.isDegraded).toBe(false);
      expect(snap.summary.isReady).toBe(true);
      expect(loader).toHaveBeenCalledTimes(APPLICABLE_UNEQUIPPED);

      controller.destroy();
    }
  });

  it('falls back to the shared TR ground and marks equip/dish city_content_unavailable only when a city has no own art in the manifest', async () => {
    // Fixture: strip jp's own ground, equip and dish entries from the manifest.
    const jpKeys = new Set(cityLocalKeys(JP_CITY));
    const atlases = Object.fromEntries(
      Object.entries(REAL_MANIFEST.atlases).filter(([key]) => !jpKeys.has(key)),
    );
    const strippedManifest: AtlasManifestV1 = { version: 1, atlases };

    const { loader } = makeManifestLoader(strippedManifest);
    const controller = new RoomAssetLoaderController<MockImage>({ loader });
    controller.updatePlan(strippedManifest, REAL_SOURCES, JP_CITY, UNEQUIPPED);
    await flushMicrotasks(20);

    const snap = controller.getSnapshot();
    expect(snap.slots.bg.status).toBe('loaded');
    expect(snap.slots.bg.requestedKey).toBe('room.jp.bg');
    expect(snap.slots.bg.resolvedKey).toBe('room.tr.bg');
    expect(snap.slots.bg.usedSharedFallback).toBe(true);
    expect(snap.slots.bg.reason).toBe('shared_tr_ground');
    for (let i = 0; i < 6; i++) {
      const equipSlot = snap.slots[`equip.${i}` as RoomAssetSlotId];
      const dishSlot = snap.slots[`dish.${i}` as RoomAssetSlotId];
      expect(equipSlot.status).toBe('not_applicable');
      expect(equipSlot.reason).toBe('city_content_unavailable');
      expect(dishSlot.status).toBe('not_applicable');
      expect(dishSlot.reason).toBe('city_content_unavailable');
      expect(snap.equip[i]).toBeNull();
      expect(snap.dishes[i]).toBeNull();
    }
    expect(snap.summary.isReady).toBe(true);
    expect(snap.summary.isDegraded).toBe(false);
    expect(snap.summary.totalApplicableCount).toBe(APPLICABLE_UNEQUIPPED - 12);
    expect(snap.summary.missingSourceCount).toBe(0);

    controller.destroy();
  });

  it('switching tr -> jp re-fetches only the city-local slots (bg, equip, dish) and reuses every shared slot', async () => {
    const { loader } = makeManifestLoader(REAL_MANIFEST);
    const controller = new RoomAssetLoaderController<MockImage>({ loader });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, TR_CITY, UNEQUIPPED);
    await flushMicrotasks(20);

    const trSnap = controller.getSnapshot();
    const trBgImage = trSnap.bg;
    const trWaiter = trSnap.waiter;
    const trWalk = trSnap.customerWalk;
    expect(trBgImage).not.toBeNull();
    expect(trSnap.slots.bg.attempts).toBe(1);
    expect(loader).toHaveBeenCalledTimes(APPLICABLE_UNEQUIPPED);

    // Slots whose request key changes between the two plans are exactly the ones re-fetched.
    const trPlan = resolveRoomAssetPlan(REAL_MANIFEST, REAL_SOURCES, TR_CITY, UNEQUIPPED);
    const jpPlan = resolveRoomAssetPlan(REAL_MANIFEST, REAL_SOURCES, JP_CITY, UNEQUIPPED);
    const changedSlots = ROOM_ASSET_SLOT_IDS.filter(
      (id) => jpPlan[id].requestKey !== trPlan[id].requestKey,
    );
    expect([...changedSlots].sort()).toEqual(
      ['bg', ...[0, 1, 2, 3, 4, 5].flatMap((i) => [`equip.${i}`, `dish.${i}`])].sort(),
    );

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, JP_CITY, UNEQUIPPED);
    await flushMicrotasks(20);

    const jpSnap = controller.getSnapshot();
    expect(loader).toHaveBeenCalledTimes(APPLICABLE_UNEQUIPPED + changedSlots.length);
    const refetchedKeys = loader.mock.calls
      .slice(APPLICABLE_UNEQUIPPED)
      .map(([, meta]) => meta.atlasKey)
      .sort();
    expect(refetchedKeys).toEqual(cityLocalKeys(JP_CITY).sort());

    // Shared slots keep their decoded image untouched.
    expect(jpSnap.waiter).toBe(trWaiter);
    expect(jpSnap.customerWalk).toBe(trWalk);

    // City-local slots now point at jp's own art.
    expect(jpSnap.bg).not.toBeNull();
    expect(jpSnap.bg).not.toBe(trBgImage);
    expect(jpSnap.slots.bg.status).toBe('loaded');
    expect(jpSnap.slots.bg.requestedKey).toBe('room.jp.bg');
    expect(jpSnap.slots.bg.resolvedKey).toBe('room.jp.bg');
    expect(jpSnap.slots.bg.usedSharedFallback).toBe(false);
    expect(jpSnap.slots.bg.reason).toBe('none');
    for (let i = 0; i < 6; i++) {
      expect(jpSnap.slots[`equip.${i}` as RoomAssetSlotId].resolvedKey).toBe(equipKeyOf(JP_CITY, i));
      expect(jpSnap.slots[`dish.${i}` as RoomAssetSlotId].resolvedKey).toBe(dishKeyOf(JP_CITY, i));
      expect(jpSnap.equip[i]).not.toBeNull();
      expect(jpSnap.dishes[i]).not.toBeNull();
    }
    expect(jpSnap.summary.isReady).toBe(true);
    expect(jpSnap.summary.loadedCount).toBe(APPLICABLE_UNEQUIPPED);

    controller.destroy();
  });

  it('distinguishes missing_manifest_entry vs missing_static_source accurately', () => {
    const { waiter: _removedWaiter, ...restAtlases } = REAL_MANIFEST.atlases;
    const partialManifest: AtlasManifestV1 = {
      version: 1,
      atlases: restAtlases,
    };
    const { 'prop_table.png': _removedTableSource, ...partialSources } = REAL_SOURCES;

    const plan = resolveRoomAssetPlan(partialManifest, partialSources, 0, UNEQUIPPED);
    expect(plan.waiter.initialStatus).toBe('missing_source');
    expect(plan.waiter.reason).toBe('missing_manifest_entry');
    expect(plan.table.initialStatus).toBe('missing_source');
    expect(plan.table.reason).toBe('missing_static_source');

    const controller = new RoomAssetLoaderController<MockImage>({
      loader: async () => makeMockImage('ok'),
    });
    controller.updatePlan(partialManifest, partialSources, 0, UNEQUIPPED);
    const snap = controller.getSnapshot();

    expect(snap.slots.waiter.status).toBe('missing_source');
    expect(snap.slots.waiter.reason).toBe('missing_manifest_entry');
    expect(snap.slots.table.status).toBe('missing_source');
    expect(snap.slots.table.reason).toBe('missing_static_source');
    expect(snap.summary.missingSourceCount).toBe(2);
    expect(snap.summary.missingSourceKeys).toEqual(expect.arrayContaining(['waiter', 'prop.table']));
    expect(snap.summary.isDegraded).toBe(true);
    expect(snap.summary.canRetry).toBe(false);

    controller.destroy();
  });

  it('reports status loading and isReady false while loads are in-flight', async () => {
    const pending = new Map<string, Deferred<MockImage>>();
    const controller = new RoomAssetLoaderController<MockImage>({
      loader: (_sourceId, meta) => {
        const d = createDeferred<MockImage>();
        pending.set(meta.slotId, d);
        return d.promise;
      },
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, UNEQUIPPED);
    const loadingSnap = controller.getSnapshot();

    expect(loadingSnap.summary.isReady).toBe(false);
    expect(loadingSnap.summary.loadingCount).toBe(APPLICABLE_UNEQUIPPED);
    expect(loadingSnap.slots.bg.status).toBe('loading');
    expect(loadingSnap.slots.waiter.status).toBe('loading');
    expect(loadingSnap.summary.loadingKeys).toContain('waiter');

    while (pending.size > 0) {
      const batch = Array.from(pending.entries());
      pending.clear();
      for (const [slotId, d] of batch) {
        d.resolve(makeMockImage(slotId));
      }
      await flushMicrotasks(15);
    }

    const readySnap = controller.getSnapshot();
    expect(readySnap.summary.loadingCount).toBe(0);
    expect(readySnap.summary.isReady).toBe(true);

    controller.destroy();
  });
});

// ---------------------------------------------------------------------------
// 4. Delayed / failing sources, bounded retries, zero infinite loops
// ---------------------------------------------------------------------------

describe('4. Delayed / failing sources, bounded retries, zero infinite loops', () => {
  it('retries only failed slots (waiter & room.tr.bg) across transient failures without re-fetching loaded slots', async () => {
    jest.useFakeTimers();

    const attemptByKey = new Map<string, number>();
    const events: RoomAssetDiagnosticEvent[] = [];
    const controller = new RoomAssetLoaderController<MockImage>({
      retryDelaysMs: DEFAULT_RETRY_DELAYS_MS,
      onDiagnostic: (ev) => events.push(ev),
      loader: async (_sourceId, meta) => {
        const next = (attemptByKey.get(meta.atlasKey) ?? 0) + 1;
        attemptByKey.set(meta.atlasKey, next);
        if ((meta.atlasKey === 'waiter' || meta.atlasKey === 'room.tr.bg') && next <= 2) {
          throw new Error(`transient-${meta.atlasKey}-${next}`);
        }
        return makeMockImage(`${meta.atlasKey}@${next}`);
      },
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 0, UNEQUIPPED);
    await flushMicrotasks(25);

    const midSnap = controller.getSnapshot();
    expect(midSnap.summary.loadedCount).toBe(APPLICABLE_UNEQUIPPED - 2);
    expect(midSnap.summary.loadingCount).toBe(2);
    expect(midSnap.slots.waiter.attempts).toBe(1);
    expect(midSnap.slots.bg.attempts).toBe(1);
    expect(midSnap.slots.chef.attempts).toBe(1);

    // Retry attempt 2 after 400ms
    jest.advanceTimersByTime(400);
    await flushMicrotasks(15);
    const snap2 = controller.getSnapshot();
    expect(snap2.slots.waiter.attempts).toBe(2);
    expect(snap2.slots.bg.attempts).toBe(2);
    expect(snap2.slots.chef.attempts).toBe(1);

    // Retry attempt 3 after 1200ms -> succeeds
    jest.advanceTimersByTime(1200);
    await flushMicrotasks(15);
    const finalSnap = controller.getSnapshot();

    expect(finalSnap.summary.isReady).toBe(true);
    expect(finalSnap.summary.isDegraded).toBe(false);
    expect(finalSnap.summary.loadedCount).toBe(APPLICABLE_UNEQUIPPED);
    expect(finalSnap.slots.waiter.attempts).toBe(3);
    expect(finalSnap.slots.bg.attempts).toBe(3);
    expect(finalSnap.slots.chef.attempts).toBe(1);
    expect(finalSnap.waiter?.id).toBe('waiter@3');
    expect(finalSnap.bg?.id).toBe('room.tr.bg@3');

    const retryEvents = events.filter((e) => e.type === 'slot_retry_scheduled');
    expect(retryEvents).toHaveLength(4);
    expect(attemptByKey.get('chef')).toBe(1);

    controller.destroy();
  });

  it('executes strictly maxAttempts with [400, 1200, 3000] delays then stops forever (0 loads after 120,000 ms)', async () => {
    jest.useFakeTimers();

    const scheduledDelays: number[] = [];
    const loader = jest.fn(async (_sourceId: number, meta: AssetLoadMeta): Promise<MockImage> => {
      if (meta.atlasKey === 'waiter') {
        throw new Error('permanent network error');
      }
      return makeMockImage(meta.atlasKey);
    });

    const controller = new RoomAssetLoaderController<MockImage>({
      retryDelaysMs: DEFAULT_RETRY_DELAYS_MS,
      onDiagnostic: (ev) => {
        if (ev.type === 'slot_retry_scheduled' && ev.atlasKey === 'waiter') {
          scheduledDelays.push(ev.delayMs);
        }
      },
      loader,
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, UNEQUIPPED);
    await flushMicrotasks(20);
    expect(controller.getSnapshot().slots.waiter.attempts).toBe(1);

    jest.advanceTimersByTime(400);
    await flushMicrotasks(10);
    expect(controller.getSnapshot().slots.waiter.attempts).toBe(2);

    jest.advanceTimersByTime(1200);
    await flushMicrotasks(10);
    expect(controller.getSnapshot().slots.waiter.attempts).toBe(3);

    jest.advanceTimersByTime(3000);
    await flushMicrotasks(10);

    const failedSnap = controller.getSnapshot();
    expect(scheduledDelays).toEqual([400, 1200, 3000]);
    expect(failedSnap.slots.waiter.attempts).toBe(4);
    expect(failedSnap.slots.waiter.maxAttempts).toBe(4);
    expect(failedSnap.slots.waiter.status).toBe('failed');
    expect(failedSnap.slots.waiter.lastError).toBe('permanent network error');
    expect(failedSnap.summary.canRetry).toBe(true);
    expect(failedSnap.summary.isDegraded).toBe(true);
    expect(failedSnap.summary.isReady).toBe(false);
    expect(failedSnap.summary.failedKeys).toEqual(['waiter']);

    const callCountAtFailure = loader.mock.calls.length;
    jest.advanceTimersByTime(120_000);
    await flushMicrotasks(10);
    expect(loader).toHaveBeenCalledTimes(callCountAtFailure);

    controller.destroy();
  });

  it('treats null and 0x0 images as load failures and disposes every 0x0 image', async () => {
    jest.useFakeTimers();

    const zeroImages: MockImage[] = [];
    const controller = new RoomAssetLoaderController<MockImage>({
      retryDelaysMs: [100],
      loader: async (_sourceId, meta) => {
        if (meta.atlasKey === 'waiter') {
          return null;
        }
        if (meta.atlasKey === 'chef') {
          const zero = makeMockImage(`zero-${meta.attempt}`, 0, 0);
          zeroImages.push(zero);
          return zero;
        }
        return makeMockImage(meta.atlasKey);
      },
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, UNEQUIPPED);
    await flushMicrotasks(20);

    jest.advanceTimersByTime(100);
    await flushMicrotasks(10);

    const snap = controller.getSnapshot();
    expect(snap.slots.waiter.status).toBe('failed');
    expect(snap.slots.waiter.lastError).toContain('Empty image');
    expect(snap.slots.chef.status).toBe('failed');
    expect(snap.slots.chef.lastError).toContain('Invalid 0x0 image');
    expect(zeroImages).toHaveLength(2);
    for (const img of zeroImages) {
      expect(img.dispose).toHaveBeenCalledTimes(1);
    }

    controller.destroy();
  });
});

// ---------------------------------------------------------------------------
// 5. Recovery when source succeeds again (NO reload needed!)
// ---------------------------------------------------------------------------

describe('5. Recovery when source succeeds again', () => {
  async function setupFailedController(shouldFailRef: { fail: boolean }) {
    const loader = jest.fn(async (_sourceId: number, meta: AssetLoadMeta): Promise<MockImage> => {
      if (shouldFailRef.fail && (meta.atlasKey === 'waiter' || meta.atlasKey === bgKeyOf(JP_CITY))) {
        throw new Error('offline');
      }
      return makeMockImage(`${meta.atlasKey}#recovered`);
    });

    const controller = new RoomAssetLoaderController<MockImage>({
      retryDelaysMs: [100],
      recoveryCooldownMs: DEFAULT_RECOVERY_COOLDOWN_MS,
      loader,
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, UNEQUIPPED);
    await flushMicrotasks(20);
    jest.advanceTimersByTime(100);
    await flushMicrotasks(10);

    const failedSnap = controller.getSnapshot();
    expect(failedSnap.summary.failedCount).toBe(2);
    expect(failedSnap.summary.isDegraded).toBe(true);
    expect(failedSnap.summary.generation).toBe(0);

    return { controller, loader };
  }

  it.each(['manual', 'foreground', 'visible', 'online'] as const)(
    'recovers only failed slots via retryFailed(%s) without re-fetching loaded slots',
    async (trigger) => {
      jest.useFakeTimers();
      jest.setSystemTime(10_000);

      const state = { fail: true };
      const { controller, loader } = await setupFailedController(state);
      const callsBeforeRecovery = loader.mock.calls.length;

      state.fail = false;
      const didTrigger = controller.retryFailed(trigger);
      expect(didTrigger).toBe(true);
      await flushMicrotasks(15);

      const recoveredSnap = controller.getSnapshot();
      expect(loader).toHaveBeenCalledTimes(callsBeforeRecovery + 2);
      const retriedKeys = loader.mock.calls
        .slice(callsBeforeRecovery)
        .map(([, meta]) => meta.atlasKey)
        .sort();
      expect(retriedKeys).toEqual([bgKeyOf(JP_CITY), 'waiter'].sort());

      expect(recoveredSnap.summary.isReady).toBe(true);
      expect(recoveredSnap.summary.isDegraded).toBe(false);
      expect(recoveredSnap.summary.failedCount).toBe(0);
      expect(recoveredSnap.summary.generation).toBe(1);
      expect(recoveredSnap.waiter?.id).toBe('waiter#recovered');
      expect(recoveredSnap.bg?.id).toBe(`${bgKeyOf(JP_CITY)}#recovered`);

      controller.destroy();
    },
  );

  it('respects recoveryCooldownMs for auto triggers while manual always executes immediately', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(5_000);

    const state = { fail: true };
    const { controller } = await setupFailedController(state);

    // First auto-recovery at t=5000 succeeds
    expect(controller.retryFailed('foreground')).toBe(true);
    await flushMicrotasks(10);
    jest.advanceTimersByTime(100);
    await flushMicrotasks(10);
    expect(controller.getSnapshot().summary.generation).toBe(1);

    // Within 2000ms cooldown (t=5500): auto triggers return false
    jest.advanceTimersByTime(400);
    expect(controller.retryFailed('visible')).toBe(false);
    expect(controller.retryFailed('online')).toBe(false);
    expect(controller.getSnapshot().summary.generation).toBe(1);

    // Manual trigger inside cooldown executes immediately
    state.fail = false;
    expect(controller.retryFailed('manual')).toBe(true);
    await flushMicrotasks(15);
    expect(controller.getSnapshot().summary.generation).toBe(2);
    expect(controller.getSnapshot().summary.isReady).toBe(true);

    // Re-test cooldown expiry after another failure cycle using a fresh controller
    const state2 = { fail: true };
    const { controller: ctrl2 } = await setupFailedController(state2);
    expect(ctrl2.retryFailed('foreground')).toBe(true);
    await flushMicrotasks(10);
    jest.advanceTimersByTime(100);
    await flushMicrotasks(10);
    expect(ctrl2.retryFailed('online')).toBe(false);
    jest.advanceTimersByTime(DEFAULT_RECOVERY_COOLDOWN_MS);
    state2.fail = false;
    expect(ctrl2.retryFailed('online')).toBe(true);
    await flushMicrotasks(15);
    expect(ctrl2.getSnapshot().summary.isReady).toBe(true);

    controller.destroy();
    ctrl2.destroy();
  });
});

// ---------------------------------------------------------------------------
// 6. Rapid equipment swaps, rapid city switches & stale-response guard
// ---------------------------------------------------------------------------

describe('6. Rapid equipment swaps, rapid city switches & stale-response guard', () => {
  it('keeps Lale hat when Susam -> Lale swap resolves out of order and disposes late Susam images', async () => {
    const susamWaiterDeferred = createDeferred<MockImage>();
    const susamChefDeferred = createDeferred<MockImage>();
    const susamWaiterImg = makeMockImage('waiter.hat.susam');
    const susamChefImg = makeMockImage('chef.hat.susam');
    const laleWaiterImg = makeMockImage('waiter.hat.lale');
    const laleChefImg = makeMockImage('chef.hat.lale');

    const controller = new RoomAssetLoaderController<MockImage>({
      loader: (_sourceId, meta) => {
        if (meta.atlasKey === 'waiter.hat.susam') return susamWaiterDeferred.promise;
        if (meta.atlasKey === 'chef.hat.susam') return susamChefDeferred.promise;
        if (meta.atlasKey === 'waiter.hat.lale') return Promise.resolve(laleWaiterImg);
        if (meta.atlasKey === 'chef.hat.lale') return Promise.resolve(laleChefImg);
        return Promise.resolve(makeMockImage(meta.atlasKey));
      },
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, {
      hat: 'susam',
      apron: null,
      shoes: null,
      pet: null,
    });
    await flushMicrotasks(10);

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, {
      hat: 'lale',
      apron: null,
      shoes: null,
      pet: null,
    });
    await flushMicrotasks(15);

    expect(controller.getSnapshot().waiterHat).toBe(laleWaiterImg);
    expect(controller.getSnapshot().chefHat).toBe(laleChefImg);

    // Late Susam responses arrive after Lale
    susamWaiterDeferred.resolve(susamWaiterImg);
    susamChefDeferred.resolve(susamChefImg);
    await flushMicrotasks(10);

    const finalSnap = controller.getSnapshot();
    expect(finalSnap.waiterHat).toBe(laleWaiterImg);
    expect(finalSnap.chefHat).toBe(laleChefImg);
    expect(susamWaiterImg.dispose).toHaveBeenCalledTimes(1);
    expect(susamChefImg.dispose).toHaveBeenCalledTimes(1);
    expect(laleWaiterImg.dispose).not.toHaveBeenCalled();
    expect(laleChefImg.dispose).not.toHaveBeenCalled();

    controller.destroy();
  });

  it('clears hat immediately on unequip (hat: null) and disposes late resolving hat images', async () => {
    const susamWaiterDeferred = createDeferred<MockImage>();
    const susamChefDeferred = createDeferred<MockImage>();
    const lateWaiterImg = makeMockImage('late-waiter-hat');
    const lateChefImg = makeMockImage('late-chef-hat');

    const controller = new RoomAssetLoaderController<MockImage>({
      loader: (_sourceId, meta) => {
        if (meta.atlasKey === 'waiter.hat.susam') return susamWaiterDeferred.promise;
        if (meta.atlasKey === 'chef.hat.susam') return susamChefDeferred.promise;
        return Promise.resolve(makeMockImage(meta.atlasKey));
      },
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, {
      hat: 'susam',
      apron: null,
      shoes: null,
      pet: null,
    });
    await flushMicrotasks(10);

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, UNEQUIPPED);
    const unequippedSnap = controller.getSnapshot();
    expect(unequippedSnap.waiterHat).toBeNull();
    expect(unequippedSnap.chefHat).toBeNull();
    expect(unequippedSnap.slots.waiterHat.status).toBe('not_applicable');
    expect(unequippedSnap.slots.waiterHat.reason).toBe('unequipped');
    expect(unequippedSnap.slots.chefHat.status).toBe('not_applicable');

    susamWaiterDeferred.resolve(lateWaiterImg);
    susamChefDeferred.resolve(lateChefImg);
    await flushMicrotasks(10);

    const afterLateSnap = controller.getSnapshot();
    expect(afterLateSnap.waiterHat).toBeNull();
    expect(afterLateSnap.chefHat).toBeNull();
    expect(lateWaiterImg.dispose).toHaveBeenCalledTimes(1);
    expect(lateChefImg.dispose).toHaveBeenCalledTimes(1);

    controller.destroy();
  });

  it('handles pet swap serce -> tekir -> null with at most 1 active pet and disposes stale pets', async () => {
    const serceDeferred = createDeferred<MockImage>();
    const tekirDeferred = createDeferred<MockImage>();
    const serceImg = makeMockImage('pet.serce');
    const tekirImg = makeMockImage('pet.tekir');

    const controller = new RoomAssetLoaderController<MockImage>({
      loader: (_sourceId, meta) => {
        if (meta.atlasKey === 'pet.serce') return serceDeferred.promise;
        if (meta.atlasKey === 'pet.tekir') return tekirDeferred.promise;
        return Promise.resolve(makeMockImage(meta.atlasKey));
      },
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, { ...UNEQUIPPED, pet: 'serce' });
    await flushMicrotasks(10);

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, { ...UNEQUIPPED, pet: 'tekir' });
    await flushMicrotasks(10);

    // Resolve tekir first: only 1 pet active
    tekirDeferred.resolve(tekirImg);
    await flushMicrotasks(10);
    expect(controller.getSnapshot().pet).toBe(tekirImg);
    expect(controller.getSnapshot().memoryEstimate.activeKeys.filter((k) => k.startsWith('pet.'))).toEqual([
      'pet.tekir',
    ]);

    // Late serce resolves -> disposed & ignored
    serceDeferred.resolve(serceImg);
    await flushMicrotasks(10);
    expect(controller.getSnapshot().pet).toBe(tekirImg);
    expect(serceImg.dispose).toHaveBeenCalledTimes(1);

    // Swap to null -> pet cleared
    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, UNEQUIPPED);
    expect(controller.getSnapshot().pet).toBeNull();
    expect(controller.getSnapshot().slots.pet.status).toBe('not_applicable');

    controller.destroy();
  });

  it('disposes late dish.tr.0 after rapid city switch 0 (tr) -> 2 (jp) and keeps jp dish.0 from its own key', async () => {
    const dish0Deferred = createDeferred<MockImage>();
    const lateDish0Img = makeMockImage('dish.tr.0-late');

    const controller = new RoomAssetLoaderController<MockImage>({
      loader: (_sourceId, meta) => {
        if (meta.atlasKey === dishKeyOf(TR_CITY, 0)) return dish0Deferred.promise;
        return Promise.resolve(makeMockImage(meta.atlasKey));
      },
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, TR_CITY, UNEQUIPPED);
    await flushMicrotasks(15);

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, JP_CITY, UNEQUIPPED);
    await flushMicrotasks(15);

    // jp's own dish.0 is loaded; the stale tr dish.0 is still in flight.
    expect(controller.getSnapshot().slots['dish.0'].resolvedKey).toBe(dishKeyOf(JP_CITY, 0));
    expect(controller.getSnapshot().slots['dish.0'].status).toBe('loaded');
    const jpDish0 = controller.getSnapshot().dishes[0];
    expect((jpDish0 as MockImage).id).toBe(dishKeyOf(JP_CITY, 0));

    dish0Deferred.resolve(lateDish0Img);
    await flushMicrotasks(10);

    // The late tr image is dropped and disposed; it never replaces jp's dish.
    expect(controller.getSnapshot().dishes[0]).toBe(jpDish0);
    expect(lateDish0Img.dispose).toHaveBeenCalledTimes(1);

    controller.destroy();
  });
});

// ---------------------------------------------------------------------------
// 7. Component unmount / controller destroy safety
// ---------------------------------------------------------------------------

describe('7. Component unmount / controller destroy safety', () => {
  it('disposes late in-flight images, clears retry timers, and stops notifying subscribers after destroy()', async () => {
    jest.useFakeTimers();

    const waiterDeferred = createDeferred<MockImage>();
    const lateWaiterImg = makeMockImage('late-after-destroy');
    let chefCalls = 0;

    const loader = jest.fn((_sourceId: number, meta: AssetLoadMeta): Promise<MockImage> => {
      if (meta.atlasKey === 'waiter') return waiterDeferred.promise;
      if (meta.atlasKey === 'chef') {
        chefCalls += 1;
        return Promise.reject(new Error('chef-temp-fail'));
      }
      return Promise.resolve(makeMockImage(meta.atlasKey));
    });

    const controller = new RoomAssetLoaderController<MockImage>({
      retryDelaysMs: [500, 1000],
      loader,
    });
    const listener = jest.fn();
    controller.subscribe(listener);

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, UNEQUIPPED);
    await flushMicrotasks(15);

    expect(chefCalls).toBe(1);
    const listenerCallsBeforeDestroy = listener.mock.calls.length;
    const loaderCallsBeforeDestroy = loader.mock.calls.length;

    controller.destroy();
    expect(controller.isDisposed()).toBe(true);

    // Late in-flight resolution must dispose image and not notify subscribers
    waiterDeferred.resolve(lateWaiterImg);
    await flushMicrotasks(10);
    expect(lateWaiterImg.dispose).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(listenerCallsBeforeDestroy);

    // Scheduled retry timer for chef must not fire after destroy
    jest.advanceTimersByTime(60_000);
    await flushMicrotasks(10);
    expect(loader).toHaveBeenCalledTimes(loaderCallsBeforeDestroy);
    expect(listener).toHaveBeenCalledTimes(listenerCallsBeforeDestroy);

    // Post-destroy mutations are no-ops
    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 0, FULL_EQUIPPED);
    expect(controller.retryFailed('manual')).toBe(false);
    expect(loader).toHaveBeenCalledTimes(loaderCallsBeforeDestroy);
  });
});

// ---------------------------------------------------------------------------
// 8. No per-render loading & bounded concurrency
// ---------------------------------------------------------------------------

describe('8. No per-render loading & bounded concurrency', () => {
  it('triggers 0 extra loads and 0 notifications on repeated updatePlan calls with unchanged inputs', async () => {
    const { loader } = makeManifestLoader(REAL_MANIFEST);
    const controller = new RoomAssetLoaderController<MockImage>({ loader });
    const listener = jest.fn();
    controller.subscribe(listener);

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 0, {
      hat: 'susam',
      apron: null,
      shoes: null,
      pet: 'serce',
    });
    await flushMicrotasks(25);

    const callsAfterInitial = loader.mock.calls.length;
    const notificationsAfterInitial = listener.mock.calls.length;

    for (let i = 0; i < 10; i++) {
      // Fresh object identity with identical equipped values (simulating React re-renders)
      controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 0, {
        hat: 'susam',
        apron: null,
        shoes: null,
        pet: 'serce',
      });
    }
    await flushMicrotasks(10);

    expect(loader).toHaveBeenCalledTimes(callsAfterInitial);
    expect(listener).toHaveBeenCalledTimes(notificationsAfterInitial);

    controller.destroy();
  });

  it('enforces bounded concurrency (peak in-flight <= maxConcurrent = 6 across all applicable slots)', async () => {
    let inFlight = 0;
    let peakInFlight = 0;
    const queue: { key: string; deferred: Deferred<MockImage> }[] = [];

    const controller = new RoomAssetLoaderController<MockImage>({
      maxConcurrent: DEFAULT_MAX_CONCURRENT,
      loader: (_sourceId, meta) => {
        inFlight += 1;
        if (inFlight > peakInFlight) {
          peakInFlight = inFlight;
        }
        const deferred = createDeferred<MockImage>();
        queue.push({ key: meta.atlasKey, deferred });
        return deferred.promise.finally(() => {
          inFlight -= 1;
        });
      },
    });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 0, UNEQUIPPED);
    await flushMicrotasks(5);

    expect(DEFAULT_MAX_CONCURRENT).toBe(6);
    expect(inFlight).toBe(6);
    expect(peakInFlight).toBe(6);
    expect(queue).toHaveLength(6);

    while (queue.length > 0) {
      const batch = queue.splice(0, queue.length);
      for (const item of batch) {
        item.deferred.resolve(makeMockImage(item.key));
      }
      await flushMicrotasks(10);
      expect(inFlight).toBeLessThanOrEqual(6);
    }

    const snap = controller.getSnapshot();
    expect(snap.summary.loadedCount).toBe(APPLICABLE_UNEQUIPPED);
    expect(snap.summary.isReady).toBe(true);
    expect(peakInFlight).toBe(6);

    controller.destroy();
  });
});

// ---------------------------------------------------------------------------
// 9. Memory budget parity with verify.mjs & partial-room scope labeling
// ---------------------------------------------------------------------------

describe('9. Memory budget parity with verify.mjs & partial-room scope labeling', () => {
  it('verifies dish.0..5 belong to roomAndProps / room_props (never ui) and partial-room scope flags with real manifest.json', async () => {
    const { loader } = makeManifestLoader(REAL_MANIFEST);
    const controller = new RoomAssetLoaderController<MockImage>({ loader });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 0, FULL_EQUIPPED);
    await flushMicrotasks(30);

    const snap = controller.getSnapshot();
    expect(snap.summary.loadedCount).toBe(TOTAL_SLOT_COUNT);
    expect(snap.summary.isReady).toBe(true);

    // Verify dish.0..5 category
    for (let i = 0; i < 6; i++) {
      expect(snap.slots[`dish.${i}` as RoomAssetSlotId].category).toBe('roomAndProps');
      expect(classifyAtlasMemoryCategory(`dish.tr.${i}`)).toBe('room_props');
    }

    expect(snap.memoryReport.byCategory.ui).toBe(0);
    expect(snap.memoryEstimate.byCategoryBytes.ui).toBe(0);
    expect(snap.memoryEstimate.scope).toBe('room_partial_rgba_estimate');
    expect(snap.memoryEstimate.isPartialRoomEstimate).toBe(true);
    expect(snap.memoryEstimate.isDevicePeakMeasurement).toBe(false);
    expect(snap.memoryEstimate.includesUiTextures).toBe(false);

    expect(snap.memoryReport.withinTotalBudget).toBe(true);
    expect(snap.memoryEstimate.withinTotalBudget).toBe(true);
    expect(snap.memoryEstimate.withinCategoryBudgets).toBe(true);
    expect(snap.memoryEstimate.withinAllBudgets).toBe(true);

    controller.destroy();
  });

  it('stays strictly within 36 / 10 / 12 / 64 MiB for Neon-5 8-direction target dimensions with full equipped set', async () => {
    const neon5TargetDims: Record<string, readonly [number, number]> = {
      waiter: [1792, 1024],
      'waiter.hat.susam': [1792, 1024],
      'waiter.apron.lale': [1792, 1024],
      'waiter.shoes.bogaz': [1792, 1024],
      chef: [768, 512],
      'chef.hat.susam': [768, 512],
      'chef.apron.lale': [768, 512],
      'chef.shoes.bogaz': [768, 512],
      customer: [256, 512],
      offerer: [512, 2048],
      'pet.serce': [512, 2048],
    };

    const { loader } = makeManifestLoader(REAL_MANIFEST, neon5TargetDims);
    const controller = new RoomAssetLoaderController<MockImage>({ loader });

    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 0, FULL_EQUIPPED);
    await flushMicrotasks(30);

    const snap = controller.getSnapshot();
    expect(snap.summary.loadedCount).toBe(TOTAL_SLOT_COUNT);

    // Exact category byte checks:
    // crew_gear: 4 * (1792*1024*4) + 4 * (768*512*4) = 34 MiB
    expect(snap.memoryEstimate.byCategoryBytes.crew_gear).toBe(34 * BYTES_PER_MIB);
    expect(snap.memoryEstimate.byCategoryBytes.crew_gear).toBeLessThanOrEqual(
      CATEGORY_BUDGET_MIB.crew_gear * BYTES_PER_MIB,
    );
    // customer_offer_pet: 256*512*4 + 512*2048*4 + 512*2048*4 = 9 MiB (customer_2 included),
    // plus the two customer walk sheets, which keep their manifest-derived dimensions.
    const walkSheetBytes = ['customer.walk', 'customer_2.walk']
      .map((key) => computeManifestSheetDims(REAL_MANIFEST.atlases[key]))
      .reduce((sum, d) => sum + d.width * d.height * 4, 0);
    expect(snap.memoryEstimate.byCategoryBytes.customer_offer_pet).toBe(
      9 * BYTES_PER_MIB + walkSheetBytes,
    );
    expect(snap.memoryEstimate.byCategoryBytes.customer_offer_pet).toBeLessThanOrEqual(
      CATEGORY_BUDGET_MIB.customer_offer_pet * BYTES_PER_MIB,
    );
    // room_props <= 12 MiB, ui === 0
    expect(snap.memoryEstimate.byCategoryBytes.room_props).toBeLessThanOrEqual(
      CATEGORY_BUDGET_MIB.room_props * BYTES_PER_MIB,
    );
    expect(snap.memoryEstimate.byCategoryBytes.ui).toBe(0);
    expect(snap.memoryEstimate.totalBytes).toBeLessThanOrEqual(TOTAL_IMAGE_BUDGET_MIB * BYTES_PER_MIB);
    expect(snap.memoryEstimate.withinAllBudgets).toBe(true);
    expect(snap.memoryReport.withinTotalBudget).toBe(true);
    expect(snap.memoryEstimate.oversizedKeys).toEqual([]);

    controller.destroy();
  });

  it('matches verify.mjs classifyAtlasMemoryCategory for every prefix, uses W*H*4, and flags >2048px PNGs', async () => {
    // Prefix parity with araclar/render3d/verify.mjs
    expect(classifyAtlasMemoryCategory('waiter')).toBe('crew_gear');
    expect(classifyAtlasMemoryCategory('waiter.hat.susam')).toBe('crew_gear');
    expect(classifyAtlasMemoryCategory('chef')).toBe('crew_gear');
    expect(classifyAtlasMemoryCategory('chef.apron.bogaz')).toBe('crew_gear');
    expect(classifyAtlasMemoryCategory('customer')).toBe('customer_offer_pet');
    expect(classifyAtlasMemoryCategory('customer_2')).toBe('customer_offer_pet');
    expect(classifyAtlasMemoryCategory('offerer')).toBe('customer_offer_pet');
    expect(classifyAtlasMemoryCategory('pet.serce')).toBe('customer_offer_pet');
    expect(classifyAtlasMemoryCategory('room.tr.bg')).toBe('room_props');
    expect(classifyAtlasMemoryCategory('prop.table')).toBe('room_props');
    expect(classifyAtlasMemoryCategory('equip.tr.0')).toBe('room_props');
    expect(classifyAtlasMemoryCategory('dish.tr.0')).toBe('room_props');
    expect(classifyAtlasMemoryCategory('icon.lock')).toBe('room_props');
    expect(classifyAtlasMemoryCategory('crate.copper.closed')).toBe('ui');
    expect(classifyAtlasMemoryCategory('key.copper')).toBe('ui');
    expect(classifyAtlasMemoryCategory('item_hat_susam')).toBe('ui');

    // RGBA8888 W * H * 4 accounting
    expect(computeImageMemoryBytes(256, 512)).toBe(256 * 512 * 4);
    expect(computeImageMemoryBytes(0, 512)).toBe(0);
    expect(computeImageMemoryBytes(-10, 512)).toBe(0);
    expect(computeImageMemoryBytes(Number.NaN, 512)).toBe(0);

    // >2048px PNG flags oversizedKeys & withinTotalBudget === false
    const { loader } = makeManifestLoader(REAL_MANIFEST, {
      waiter: [2049, 1024],
    });
    const controller = new RoomAssetLoaderController<MockImage>({ loader });
    controller.updatePlan(REAL_MANIFEST, REAL_SOURCES, 2, UNEQUIPPED);
    await flushMicrotasks(15);

    const snap = controller.getSnapshot();
    expect(snap.memoryEstimate.oversizedKeys).toEqual(['waiter']);
    expect(snap.memoryReport.oversizedPngKeys).toEqual(['waiter']);
    expect(snap.memoryEstimate.withinTotalBudget).toBe(false);
    expect(snap.memoryReport.withinTotalBudget).toBe(false);

    controller.destroy();
  });
});

// ---------------------------------------------------------------------------
// 10. defaultLoadSkiaAsset & formatRoomAssetDiagnostics
// ---------------------------------------------------------------------------

describe('10. defaultLoadSkiaAsset & formatRoomAssetDiagnostics', () => {
  const sampleMeta: AssetLoadMeta = {
    slotId: 'waiter',
    atlasKey: 'waiter',
    file: 'waiter.png',
    attempt: 1,
    maxAttempts: 4,
  };

  it('defaultLoadSkiaAsset decodes image and always disposes SkData in finally on success and failure', async () => {
    const resolveAssetSourceMock = Image.resolveAssetSource as jest.Mock;
    const fromUriMock = Skia.Data.fromURI as jest.Mock;
    const makeImageMock = Skia.Image.MakeImageFromEncoded as jest.Mock;

    // Success path
    const dataDispose = jest.fn();
    const decodedImg = makeMockImage('decoded-waiter', 512, 512);
    resolveAssetSourceMock.mockReturnValue({ uri: 'file:///bundle/waiter.png' });
    fromUriMock.mockResolvedValue({ dispose: dataDispose });
    makeImageMock.mockReturnValue(decodedImg);

    const loaded = await defaultLoadSkiaAsset(1001, sampleMeta);
    expect(loaded).toBe(decodedImg);
    expect(resolveAssetSourceMock).toHaveBeenCalledWith(1001);
    expect(fromUriMock).toHaveBeenCalledWith('file:///bundle/waiter.png');
    expect(dataDispose).toHaveBeenCalledTimes(1);

    // Decode throws -> SkData.dispose still runs in finally
    const throwingDataDispose = jest.fn();
    fromUriMock.mockResolvedValue({ dispose: throwingDataDispose });
    makeImageMock.mockImplementation(() => {
      throw new Error('corrupt png');
    });

    await expect(defaultLoadSkiaAsset(1001, sampleMeta)).rejects.toThrow('corrupt png');
    expect(throwingDataDispose).toHaveBeenCalledTimes(1);

    // Null decode -> SkData.dispose runs and throws
    const nullDecodeDispose = jest.fn();
    fromUriMock.mockResolvedValue({ dispose: nullDecodeDispose });
    makeImageMock.mockReturnValue(null);
    await expect(defaultLoadSkiaAsset(1001, sampleMeta)).rejects.toThrow(
      'Failed to decode SkImage for waiter',
    );
    expect(nullDecodeDispose).toHaveBeenCalledTimes(1);

    // 0x0 decoded image -> img.dispose + data.dispose run and throw
    const zeroDispose = jest.fn();
    const zeroDataDispose = jest.fn();
    fromUriMock.mockResolvedValue({ dispose: zeroDataDispose });
    makeImageMock.mockReturnValue({
      width: () => 0,
      height: () => 0,
      dispose: zeroDispose,
    });
    await expect(defaultLoadSkiaAsset(1001, sampleMeta)).rejects.toThrow(
      'Invalid 0x0 SkImage for waiter',
    );
    expect(zeroDispose).toHaveBeenCalledTimes(1);
    expect(zeroDataDispose).toHaveBeenCalledTimes(1);

    // Empty SkData
    fromUriMock.mockResolvedValue(null);
    await expect(defaultLoadSkiaAsset(1001, sampleMeta)).rejects.toThrow(
      'Empty SkData from URI for waiter',
    );

    // Missing URI
    resolveAssetSourceMock.mockReturnValue(undefined);
    await expect(defaultLoadSkiaAsset(1001, sampleMeta)).rejects.toThrow(
      'Unresolved asset URI for waiter',
    );
  });

  it('formatRoomAssetDiagnostics formats compact and includeAllLoaded outputs with counts, scope, attempts, dims, and errors', async () => {
    jest.useFakeTimers();

    const { 'prop_table.png': _missingTable, ...sourcesWithoutTable } = REAL_SOURCES;
    let waiterCalls = 0;

    const controller = new RoomAssetLoaderController<MockImage>({
      retryDelaysMs: [100],
      loader: async (_sourceId, meta) => {
        if (meta.atlasKey === 'waiter') {
          waiterCalls += 1;
          if (waiterCalls === 1) {
            throw new Error('flaky');
          }
          return makeMockImage('waiter-ok', 512, 256);
        }
        if (meta.atlasKey === 'chef') {
          throw new Error('chef-boom');
        }
        return makeMockImage(meta.atlasKey, 128, 128);
      },
    });

    controller.updatePlan(REAL_MANIFEST, sourcesWithoutTable, 2, UNEQUIPPED);
    await flushMicrotasks(20);
    jest.advanceTimersByTime(100);
    await flushMicrotasks(15);

    const snap = controller.getSnapshot();
    const compact = formatRoomAssetDiagnostics(snap);
    expect(compact).toContain(`loaded=${APPLICABLE_UNEQUIPPED - 2}/${APPLICABLE_UNEQUIPPED}`);
    expect(compact).toContain('loading=0');
    expect(compact).toContain('failed=1');
    expect(compact).toContain('missing=1');
    expect(compact).toContain(`na=${UNEQUIPPED_GEAR_SLOT_COUNT}`);
    expect(compact).toContain('gen=0');
    expect(compact).toContain('(room_partial_rgba_estimate)');
    // Retried slot (attempts > 1), failed slot, and missing slot appear in compact output
    expect(compact).toContain('waiter[loaded 2/2 512x256]');
    expect(compact).toContain('chef[failed 2/2 0x0 err=chef-boom]');
    expect(compact).toContain('prop.table[missing_source 0/2 0x0]');
    // 1-attempt loaded slots are omitted in compact mode
    expect(compact).not.toContain('customer[loaded');

    const verbose = formatRoomAssetDiagnostics(snap, { includeAllLoaded: true });
    expect(verbose).toContain('customer[loaded 1/2 128x128]');
    expect(verbose).toContain('room.jp.bg[loaded 1/2 128x128]');

    controller.destroy();
  });
});
