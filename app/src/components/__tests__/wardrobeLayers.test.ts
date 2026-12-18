/* eslint-disable import/first */
/**
 * Gardırop 3D bağlantısı: layerSource verilince statik simge yerine sprite katmanlarına gidilir;
 * kiralama bırakılır; kare çözümü odayla aynı (idle, foot anchor, 128/density 2).
 */
jest.mock('react-native', () => ({
  Platform: { select: (o: Record<string, unknown>) => o.default ?? o.ios, OS: 'ios' },
  Image: 'Image',
  Pressable: 'Pressable',
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
  Text: 'Text',
  View: 'View',
}));
jest.mock('../tur3Icons', () => ({
  resolveTur3Icon: (key: string) => ({ key, source: null, origin: 'missing' }),
}));
jest.mock('../ui', () => ({ useReducedMotion: () => false }));
import { createLayerTracker, orderedLayerKeys, previewLayerKeys, type EquippedMap } from '../WardrobePreview';
import { createWardrobeLayerSource, shouldRenderSprites, wardrobeLayerPlacement } from '../wardrobeLayers';
import { DEFAULT_TUR3_MANIFEST } from '../../room/tur3AtlasLoader';
import type { SharedImageLease, SharedImageState } from '../../room/sharedRoomImages';

jest.mock('../../room/tur3AtlasLoader', () => ({
  DEFAULT_TUR3_MANIFEST: jest.requireActual('../../../assets/tur3/manifest.json'),
}));

const EMPTY: EquippedMap = { head: null, apron: null, shoes: null, pet: null };

function fakeLease() {
  let state: SharedImageState<unknown> = {
    status: 'loading', image: null, phase: 'queued', failureKind: 'none',
    generation: 0, attempts: 0, maxAttempts: 4, lastError: null, bytes: 0,
  };
  const subs = new Set<() => void>();
  const released: string[] = [];
  const acquired: string[] = [];
  const acquire = (key: string): SharedImageLease<unknown> => {
    acquired.push(key);
    return {
      key,
      getState: () => state,
      subscribe: (l) => { subs.add(l); return () => subs.delete(l); },
      release: () => { released.push(key); },
    };
  };
  const set = (patch: Partial<SharedImageState<unknown>>) => {
    state = { ...state, ...patch };
    subs.forEach((l) => l());
  };
  return { acquire, set, released, acquired };
}

describe('gardırop layerSource', () => {
  it('layerSource ile gövde hazır olunca sprite katmanlarına geçer, öncesinde simgeler', () => {
    const f = fakeLease();
    const tracker = createLayerTracker(createWardrobeLayerSource(f.acquire));
    const keys = previewLayerKeys('waiter', { ...EMPTY, head: 'item.head.lale' });
    tracker.setWanted(orderedLayerKeys(keys));
    expect(f.acquired[0]).toBe('waiter');
    expect(shouldRenderSprites(tracker, tracker.display(keys), true)).toBe(false);
    f.set({ status: 'loaded', image: { id: 1 } });
    expect(tracker.getStatus('waiter')).toBe('ready');
    expect(tracker.getTexture('waiter')).toEqual({ id: 1 });
    expect(shouldRenderSprites(tracker, tracker.display(keys), true)).toBe(true);
    expect(shouldRenderSprites(null, null, true)).toBe(false); // layerSource yok: statik simge
    expect(shouldRenderSprites(tracker, tracker.display(keys), false)).toBe(false); // çizimci yok
  });

  it('başarısız/eksik kaynak failed olur; dispose kiralamaları bırakır', () => {
    const f = fakeLease();
    const tracker = createLayerTracker(createWardrobeLayerSource(f.acquire));
    tracker.setWanted(['waiter']);
    f.set({ status: 'missing_source' });
    expect(tracker.getStatus('waiter')).toBe('failed');
    tracker.dispose();
    expect(f.released).toEqual(['waiter']);
  });
});

describe('wardrobeLayerPlacement', () => {
  const manifest = DEFAULT_TUR3_MANIFEST;
  it('idle klibi + seçili yön; foot anchor ve 128/density 2', () => {
    const p = wardrobeLayerPlacement(manifest, { atlasKey: 'waiter', dir: 'SE', elapsedSec: 0 })!;
    expect(p.frame.row).toBe(1); // dirs[1] = SE
    expect(p.frame.col).toBe(0);
    expect(p.frame.worldW).toBe(64);
    expect(p.frame.footWorldX).toBe(32);
    expect(p.frame.footWorldY).toBe(54);
    const later = wardrobeLayerPlacement(manifest, { atlasKey: 'waiter', dir: 'SE', elapsedSec: 0.4 })!;
    expect(later.frame.col).toBe(1); // idle 2 kare, 3 fps
  });
  it('giysi katmanı gövdeyle aynı kareyi, dost yan konumu kullanır; bilinmeyen null', () => {
    const body = wardrobeLayerPlacement(manifest, { atlasKey: 'waiter', dir: 'SW', elapsedSec: 0.4 })!;
    const hat = wardrobeLayerPlacement(manifest, { atlasKey: 'waiter.hat.lale', dir: 'SW', elapsedSec: 0.4 })!;
    expect([hat.frame.row, hat.frame.col]).toEqual([body.frame.row, body.frame.col]);
    const pet = wardrobeLayerPlacement(manifest, { atlasKey: 'pet.serce', dir: 'SE', elapsedSec: 0 })!;
    expect(pet.x).toBeGreaterThan(body.x);
    expect(wardrobeLayerPlacement(manifest, { atlasKey: 'waiter.hat.yok', dir: 'SE', elapsedSec: 0 })).toBeNull();
  });
});
