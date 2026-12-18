import {
  SharedImageStore,
  type SharedImageSpec,
  type DecodedImageLike,
} from '../sharedRoomImages';
import {
  BYTES_PER_MIB,
  EXTRA_CHEF_LAYER_BYTES,
  EXTRA_WAITER_LAYER_BYTES,
  GUEST_TARGET_BYTES,
  GUEST_WALK_SHEETS_BYTES,
  ImageBudgetLedger,
  estimateAtlasEntryBytes,
} from '../../services/memoryBudget';
import type { AtlasEntry, AtlasManifestV1 } from '../atlasContract';
import {
  RoomAssetLoaderController,
  ROOM_ASSET_SLOT_IDS,
  type AssetLoadMeta,
} from '../roomAssetState';
import { computeRoomContentMetrics, clampRoomScroll, degradedMessage } from '../roomAssetState';
import type { RoomEquippedView } from '../v3Contract';

/* eslint-disable @typescript-eslint/no-require-imports */
declare const __dirname: string;
// No @types/node in this project: minimal typed access for reading PNG headers / the manifest.
const fs = require('fs') as {
  readFileSync(p: string, enc?: string): any;
  existsSync(p: string): boolean;
};
const path = require('path') as { join(...parts: string[]): string };

class Img implements DecodedImageLike {
  disposed = false;
  constructor(
    readonly key: string,
    private readonly w = 64,
    private readonly h = 64,
  ) {}
  width() {
    return this.w;
  }
  height() {
    return this.h;
  }
  dispose() {
    this.disposed = true;
  }
}

const flush = async (n = 10) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};

function spec(key: string, over: Partial<SharedImageSpec> = {}): SharedImageSpec {
  return {
    key,
    sourceId: 1,
    file: `${key}.png`,
    category: 'room_props',
    estimatedBytes: 64 * 64 * 4,
    priority: 2,
    ...over,
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('shared store: lifetime', () => {
  it('shares one decoded image per key and never disposes while leased', async () => {
    const loader = jest.fn(async (_id: number, m: { atlasKey: string }) => new Img(m.atlasKey));
    const store = new SharedImageStore<Img>({ loader });
    const a = store.acquire(spec('waiter.hat.susam'));
    const b = store.acquire(spec('waiter.hat.susam'));
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    const img = a.getState().image!;
    expect(b.getState().image).toBe(img);

    a.release();
    jest.advanceTimersByTime(60_000);
    expect(img.disposed).toBe(false); // b still leases it
    expect(b.getState().image).toBe(img);

    b.release();
    expect(img.disposed).toBe(false); // retained during grace
    jest.advanceTimersByTime(1_500);
    expect(img.disposed).toBe(true);
    expect(store.getSnapshot().decodedBytes).toBe(0);
    store.destroy();
  });

  it('re-acquire within grace reuses the image (no second decode)', async () => {
    const loader = jest.fn(async (_id: number, m: { atlasKey: string }) => new Img(m.atlasKey));
    const store = new SharedImageStore<Img>({ loader });
    const a = store.acquire(spec('k'));
    await flush();
    const img = a.getState().image;
    a.release();
    jest.advanceTimersByTime(500);
    const b = store.acquire(spec('k'));
    jest.advanceTimersByTime(5_000);
    expect(b.getState().image).toBe(img);
    expect(img!.disposed).toBe(false);
    expect(loader).toHaveBeenCalledTimes(1);
    store.destroy();
  });

  it('discards the late result of a cancelled request and never publishes it', async () => {
    let resolveFirst!: (i: Img) => void;
    const imgs: Img[] = [];
    const loader = jest.fn(
      (_id: number, m: { atlasKey: string }) =>
        new Promise<Img>((res) => {
          if (imgs.length === 0) resolveFirst = res as (i: Img) => void;
          const i = new Img(m.atlasKey);
          imgs.push(i);
          if (imgs.length > 1) res(i);
        }),
    );
    const store = new SharedImageStore<Img>({ loader });
    const old = store.acquire(spec('hat.susam'));
    old.release(); // user switched before it finished
    const next = store.acquire(spec('hat.lale'));
    await flush();
    expect(next.getState().status).toBe('loaded');
    resolveFirst(imgs[0]);
    await flush();
    expect(imgs[0].disposed).toBe(true);
    expect(store.getSnapshot().decodedBytes).toBe(64 * 64 * 4);
    store.destroy();
  });

  it('20 rapid selections: only the last stays; 30 s later tracked bytes equal the final set', async () => {
    const loader = jest.fn(async (_id: number, m: { atlasKey: string }) => new Img(m.atlasKey, 128, 128));
    const store = new SharedImageStore<Img>({ loader });
    const base = store.acquire(spec('waiter.hat.susam', { estimatedBytes: 128 * 128 * 4 }));
    await flush();
    let last = base;
    for (let i = 0; i < 20; i++) {
      const next = store.acquire(spec(i % 2 ? 'waiter.hat.susam' : 'waiter.hat.lale', { estimatedBytes: 128 * 128 * 4 }));
      last.release();
      last = next;
      await flush(3);
    }
    await flush();
    jest.advanceTimersByTime(30_000);
    const snap = store.getSnapshot();
    expect(snap.decodedBytes).toBeLessThanOrEqual(128 * 128 * 4);
    expect(snap.retainedCount).toBe(0);
    expect(last.getState().status).toBe('loaded');
    store.destroy();
  });
});

describe('shared store: bounded loader', () => {
  it('retries 4 times with 400/1200/3000 ms then fails; generation changes on retryFailed', async () => {
    const calls: number[] = [];
    const loader = jest.fn(async () => {
      calls.push(Date.now());
      throw new Error('Failed to decode SkImage');
    });
    const store = new SharedImageStore<Img>({ loader });
    const lease = store.acquire(spec('x'));
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(399);
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await flush();
    expect(loader).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(1200);
    await flush();
    expect(loader).toHaveBeenCalledTimes(3);
    jest.advanceTimersByTime(3000);
    await flush();
    expect(loader).toHaveBeenCalledTimes(4);
    const st = lease.getState();
    expect(st.status).toBe('failed');
    expect(st.failureKind).toBe('decode');
    jest.advanceTimersByTime(120_000);
    await flush();
    expect(loader).toHaveBeenCalledTimes(4);
    const gen = st.generation;
    store.retryFailed();
    await flush();
    expect(loader).toHaveBeenCalledTimes(5);
    expect(lease.getState().generation).toBeGreaterThan(gen);
    store.destroy();
  });

  it('after six hung requests the queue advances and late answers never overwrite or pile up', async () => {
    const hung: ((i: Img) => void)[] = [];
    const loader = jest.fn(
      (_id: number, m: { atlasKey: string }) =>
        new Promise<Img>((res) => {
          if (m.atlasKey.startsWith('hung')) hung.push(res);
          else res(new Img(m.atlasKey));
        }),
    );
    const store = new SharedImageStore<Img>({ loader, retryDelaysMs: [], attemptTimeoutMs: 1000 });
    const hungLeases = Array.from({ length: 6 }, (_, i) => store.acquire(spec(`hung${i}`, { priority: 0 })));
    const ok = store.acquire(spec('ok', { priority: 3 }));
    await flush();
    expect(ok.getState().status).toBe('loading');
    expect(store.getSnapshot().activeCalls).toBe(6);
    jest.advanceTimersByTime(1000);
    await flush();
    expect(ok.getState().status).toBe('loaded'); // advanced past hung calls
    expect(hungLeases.every((l) => l.getState().failureKind === 'timeout')).toBe(true);
    expect(hungLeases.every((l) => l.getState().status === 'failed')).toBe(true);
    const snap = store.getSnapshot();
    expect(snap.abandonedCalls).toBe(6);
    expect(snap.activeCalls + snap.abandonedCalls).toBeLessThanOrEqual(12);
    // Late answers are discarded.
    const lateImgs = hung.map((_, i) => new Img(`hung${i}`));
    hung.forEach((res, i) => res(lateImgs[i]));
    await flush();
    expect(lateImgs.every((i) => i.disposed)).toBe(true);
    expect(hungLeases.every((l) => l.getState().image === null)).toBe(true);
    expect(store.getSnapshot().abandonedCalls).toBe(0);
    store.destroy();
  });

  it('never exceeds six active calls', async () => {
    let active = 0;
    let peak = 0;
    const loader = jest.fn(async (_id: number, m: { atlasKey: string }) => {
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      await Promise.resolve();
      active--;
      return new Img(m.atlasKey);
    });
    const store = new SharedImageStore<Img>({ loader });
    for (let i = 0; i < 20; i++) store.acquire(spec(`k${i}`));
    await flush(40);
    expect(peak).toBe(6);
    store.destroy();
  });

  it('loads by priority: ground, crew, guests first', async () => {
    const order: string[] = [];
    const loader = jest.fn(async (_id: number, m: { atlasKey: string }) => {
      order.push(m.atlasKey);
      return new Img(m.atlasKey);
    });
    const store = new SharedImageStore<Img>({ loader, maxConcurrent: 1 });
    store.acquire(spec('first-in-line', { priority: 4 })); // launches immediately (idle store)
    store.acquire(spec('locked', { priority: 4 }));
    store.acquire(spec('customer', { priority: 2 }));
    store.acquire(spec('crew', { priority: 1 }));
    store.acquire(spec('ground', { priority: 0 }));
    await flush(30);
    expect(order.slice(1)).toEqual(['ground', 'crew', 'customer', 'locked']);
    store.destroy();
  });
});

describe('budget', () => {
  it('reserves before decoding and waits instead of stacking over the category cap', async () => {
    const MiB = BYTES_PER_MIB;
    const ledger = new ImageBudgetLedger();
    const loader = jest.fn(async (_id: number, m: { atlasKey: string }) => new Img(m.atlasKey, 1792, 1024)); // 7 MiB
    const store = new SharedImageStore<Img>({ loader, ledger });
    const crew = (k: string) => spec(k, { category: 'crew_gear', estimatedBytes: 7 * MiB });
    const leases = ['a', 'b', 'c', 'd', 'e'].map((k) => store.acquire(crew(k))); // 35 MiB
    await flush();
    expect(ledger.snapshot().byCategory.crew_gear).toBe(35 * MiB);
    const extra = store.acquire(crew('f')); // 42 > 36: must not load, not stack
    await flush();
    expect(extra.getState().phase).toBe('blocked_budget');
    expect(loader).toHaveBeenCalledTimes(5);
    leases[0].release(); // old layer ends use -> grace -> then new is reserved
    jest.advanceTimersByTime(1_500);
    await flush();
    expect(extra.getState().status).toBe('loaded');
    expect(ledger.snapshot().byCategory.crew_gear).toBeLessThanOrEqual(36 * MiB);
    expect(store.canReserve('crew_gear', 7 * MiB)).toBe(false);
    store.destroy();
  });

  it('evicts unleased retained images before blocking a new request', async () => {
    const MiB = BYTES_PER_MIB;
    const loader = jest.fn(async (_id: number, m: { atlasKey: string }) => new Img(m.atlasKey, 1792, 1024));
    const store = new SharedImageStore<Img>({ loader });
    const crew = (k: string) => spec(k, { category: 'crew_gear', estimatedBytes: 7 * MiB });
    const ls = ['a', 'b', 'c', 'd', 'e'].map((k) => store.acquire(crew(k)));
    await flush();
    const aImg = ls[0].getState().image!;
    ls[0].release(); // retained during grace
    const f = store.acquire(crew('f'));
    await flush();
    expect(aImg.disposed).toBe(true); // evicted, not leaked
    expect(f.getState().status).toBe('loaded');
    store.destroy();
  });

  it('constants: guest target 9.78125 MiB, walk sheets 819,200 B, extra layers 7 / 1.5 MiB', () => {
    expect(GUEST_WALK_SHEETS_BYTES).toBe(819_200);
    expect(GUEST_TARGET_BYTES / BYTES_PER_MIB).toBe(9.78125);
    expect(EXTRA_WAITER_LAYER_BYTES / BYTES_PER_MIB).toBe(7);
    expect(EXTRA_CHEF_LAYER_BYTES / BYTES_PER_MIB).toBe(1.5);
  });

  it('estimates match real PNG headers for the live manifest and the walking sheets', () => {
    const dir = path.join(__dirname, '../../../assets/tur3');
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) as AtlasManifestV1;
    let checked = 0;
    for (const [key, entry] of Object.entries(manifest.atlases)) {
      const file = path.join(dir, entry.file);
      if (!fs.existsSync(file)) continue;
      const buf = fs.readFileSync(file);
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      expect({ key, bytes: estimateAtlasEntryBytes(entry) }).toEqual({ key, bytes: w * h * 4 });
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    const walk: AtlasEntry = {
      file: 'customer.walk.png',
      cell: [80, 80],
      foot: [40, 70],
      density: 2,
      dirs: ['SE', 'NE', 'NW', 'SW'],
      cols: 4,
      clips: { walk: { row: 0, frames: 4, fps: 8, loop: true } },
    };
    expect(estimateAtlasEntryBytes(walk)).toBe(409_600);
    const guests = ['customer', 'customer_2', 'offerer', 'pet.serce'].reduce(
      (n, k) => n + estimateAtlasEntryBytes(manifest.atlases[k]),
      0,
    );
    expect((guests + 2 * estimateAtlasEntryBytes(walk)) / BYTES_PER_MIB).toBe(9.78125);
  });
});

describe('controller on the shared store', () => {
  const EQ0: RoomEquippedView = { hat: null, apron: null, shoes: null, pet: null };
  const manifest: AtlasManifestV1 = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../../../assets/tur3/manifest.json'), 'utf8'),
  ) as AtlasManifestV1;
  const sources: Record<string, number> = {};
  let id = 1;
  for (const e of Object.values(manifest.atlases)) if (!(e.file in sources)) sources[e.file] = id++;

  const sizes = (key: string): [number, number] => {
    const e = manifest.atlases[key];
    const b = estimateAtlasEntryBytes(e) / 4;
    return [e.cell[0] * (e.cols ?? 1), b / (e.cell[0] * (e.cols ?? 1))];
  };
  const loaderOf = (log: string[]) => async (_s: number, m: AssetLoadMeta) => {
    log.push(m.atlasKey);
    const [w, h] = sizes(m.atlasKey);
    return new Img(m.atlasKey, w, h);
  };

  it('binds customer_2 and both customer walk sheets from the manifest; nothing is degraded', async () => {
    const log: string[] = [];
    const c = new RoomAssetLoaderController<Img>({ loader: loaderOf(log) });
    c.updatePlan(manifest, sources, 0, EQ0);
    await flush(40);
    const snap = c.getSnapshot();
    expect(snap.customer2).not.toBeNull();
    expect(snap.slots.customer2.resolvedKey).toBe('customer_2');
    expect(snap.slots.customerWalk.status).toBe('loaded');
    expect(snap.slots.customerWalk.resolvedKey).toBe('customer.walk');
    expect(snap.slots.customer2Walk.status).toBe('loaded');
    expect(snap.slots.customer2Walk.resolvedKey).toBe('customer_2.walk');
    expect(snap.summary.isDegraded).toBe(false);
    expect(snap.summary.coreReady).toBe(true);
    expect(snap.summary.phase).toBe('complete');
    expect(ROOM_ASSET_SLOT_IDS.length).toBe(34);
    c.destroy();
  });

  it('loads ground, crew, guests and the open product before locked art', async () => {
    const log: string[] = [];
    const c = new RoomAssetLoaderController<Img>({ loader: loaderOf(log), maxConcurrent: 1 });
    c.updatePlan(manifest, sources, 0, EQ0, { openRecipeSlots: [0] });
    await flush(80);
    expect(log[0]).toBe('room.tr.bg');
    expect(log.slice(1, 3).sort()).toEqual(['chef', 'waiter']);
    expect(log.indexOf('equip.tr.0')).toBeLessThan(log.indexOf('equip.tr.3'));
    expect(log.indexOf('customer')).toBeLessThan(log.indexOf('prop.table_locked'));
    c.destroy();
  });

  it('keeps the old outfit layer until the new one loads when visible; no stacking when hidden', async () => {
    const log: string[] = [];
    const c = new RoomAssetLoaderController<Img>({ loader: loaderOf(log) });
    c.updatePlan(manifest, sources, 0, { ...EQ0, hat: 'susam' });
    await flush(60);
    const susam = c.getSnapshot().waiterHat!;
    c.updatePlan(manifest, sources, 0, { ...EQ0, hat: 'lale' });
    // visible: previous layer still shown (no empty frame) while new request is in flight
    expect(c.getSnapshot().waiterHat).toBe(susam);
    await flush(60);
    const lale = c.getSnapshot().waiterHat!;
    expect(lale).not.toBe(susam);
    expect(c.hasHeldLayer('waiterHat')).toBe(false);
    jest.advanceTimersByTime(2_000);
    expect(susam.disposed).toBe(true);
    expect(lale.disposed).toBe(false);

    c.setVisible(false);
    c.updatePlan(manifest, sources, 0, { ...EQ0, hat: 'bogaz' });
    expect(c.hasHeldLayer('waiterHat')).toBe(false);
    expect(c.getSnapshot().waiterHat).toBeNull();
    c.destroy();
  });

  it('city change releases the old city before reserving the new one (single active city)', async () => {
    const log: string[] = [];
    const c = new RoomAssetLoaderController<Img>({ loader: loaderOf(log) });
    c.updatePlan(manifest, sources, 0, EQ0);
    await flush(60);
    const equipTr = c.getSnapshot().equip[0]!;
    c.updatePlan(manifest, sources, 2, EQ0);
    jest.advanceTimersByTime(2_000);
    await flush(20);
    expect(equipTr.disposed).toBe(true);
    const snap = c.getSnapshot();
    // jp has its own equip/dish art now: the old city's images are released, jp's are loaded.
    expect(snap.slots['equip.0'].resolvedKey).toBe('equip.jp.0');
    expect(snap.slots['equip.0'].status).toBe('loaded');
    expect(snap.equip[0]).not.toBe(equipTr);
    expect(snap.summary.contentUnavailableCount).toBe(0);
    expect(snap.summary.isDegraded).toBe(false);
    c.destroy();
  });

  it('distinguishes hung, decode-failed, missing and content-less slots; probe recovers a running session', async () => {
    let healthy = false;
    const loader = async (_s: number, m: AssetLoadMeta): Promise<Img> => {
      if (m.atlasKey === 'chef') {
        if (!healthy) return new Promise<Img>(() => {}); // never answers
      }
      if (m.atlasKey === 'waiter' && !healthy) throw new Error('Failed to decode SkImage');
      const [w, h] = sizes(m.atlasKey);
      return new Img(m.atlasKey, w, h);
    };
    const { table: _omit, ...rest } = sources as Record<string, number>;
    void _omit;
    const noTable = { ...rest } as Record<string, number>;
    delete noTable['prop_table.png'];
    const c = new RoomAssetLoaderController<Img>({
      loader,
      attemptTimeoutMs: 1000,
      recoveryProbeDelaysMs: [15_000, 30_000, 60_000],
      recoveryCooldownMs: 0,
    });
    // Fixture: jp has no own dish.0 art in the manifest -> content-less slot.
    const { 'dish.jp.0': _jpDish, ...atlasesNoJpDish } = manifest.atlases;
    void _jpDish;
    const manifestNoJpDish: AtlasManifestV1 = { ...manifest, atlases: atlasesNoJpDish };
    c.updatePlan(manifestNoJpDish, noTable, 2, EQ0);
    for (let i = 0; i < 12; i++) {
      jest.advanceTimersByTime(1_500);
      await flush(10);
    }
    let snap = c.getSnapshot();
    expect(snap.slots.waiter.failureKind).toBe('decode');
    expect(snap.slots.chef.failureKind).toBe('timeout');
    expect(snap.slots.table.status).toBe('missing_source');
    expect(snap.slots['dish.0'].reason).toBe('city_content_unavailable');
    expect(snap.summary.hungCount).toBe(1);
    expect(snap.summary.decodeFailedCount).toBe(1);
    expect(snap.summary.isReady).toBe(false);
    healthy = true;
    for (let i = 0; i < 20; i++) {
      jest.advanceTimersByTime(3_000);
      await flush(15);
    }
    snap = c.getSnapshot();
    expect(snap.slots.waiter.status).toBe('loaded');
    expect(snap.slots.chef.status).toBe('loaded');
    c.destroy();
  });
});

describe('room bounds helpers', () => {
  it('fits by width; no scroll when content fits; scroll range on short screens', () => {
    expect(computeRoomContentMetrics(375, 720).canScroll).toBe(false);
    const se = computeRoomContentMetrics(375, 355);
    expect(se.canScroll).toBe(true);
    expect(se.contentHeight).toBeCloseTo(700, 5);
    expect(se.maxScrollY).toBeCloseTo(345, 5);
    expect(clampRoomScroll(500, se.maxScrollY)).toBeCloseTo(345, 5);
    expect(clampRoomScroll(-3, se.maxScrollY)).toBe(0);
    expect(clampRoomScroll(NaN, se.maxScrollY)).toBe(0);
  });

  it('degraded messages separate hung, decode and missing', () => {
    const base = { failedCount: 1, hungCount: 0, decodeFailedCount: 1 } as never;
    expect(degradedMessage(base)).toContain('yüklenemedi');
    expect(degradedMessage({ failedCount: 1, hungCount: 1, decodeFailedCount: 0 } as never)).toContain('geç yanıt');
    expect(degradedMessage({ failedCount: 0, hungCount: 0, decodeFailedCount: 0 } as never)).toContain('Eksik');
  });
});
