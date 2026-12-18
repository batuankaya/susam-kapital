/* eslint-disable import/first */
/**
 * Gardırop önizlemesi (98, 101 R5): varsayılan poz, 8/2 yön, seçim/iptal/kayda geçme ayrımı,
 * yalnız değişen parça, hızlı değişim, geç eski sonuç ve eski kare koruması.
 * Saf mantık sınanır; RN/ui modülleri taklit edilir (render cihaz senaryosunda Claude'da).
 */
jest.mock('react-native', () => ({
  Platform: { select: (o: Record<string, unknown>) => o.default ?? o.ios, OS: 'ios' },
  Image: 'Image',
  Pressable: 'Pressable',
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
  Text: 'Text',
  View: 'View',
}));
jest.mock('../ui', () => ({ useReducedMotion: () => false }));
jest.mock('../tur3Icons', () => ({
  resolveTur3Icon: (key: string) => ({ key, source: null, origin: 'missing' }),
}));

import {
  changedLayerKeys,
  clampDirectionForRole,
  createLayerTracker,
  DEFAULT_PREVIEW_DIR,
  DEFAULT_PREVIEW_ROLE,
  effectiveLoadout,
  initialPreviewState,
  itemPreviewLabel,
  orderedLayerKeys,
  previewDirections,
  previewLayerKeys,
  previewReducer,
  resolveDisplayKeys,
  stepPreviewDirection,
  type EquippedMap,
  type LayerResult,
  type WardrobeLayerSource,
} from '../WardrobePreview';
import { COLLECTION_ITEMS } from '../tur3Contract';

const EMPTY: EquippedMap = { head: null, apron: null, shoes: null, pet: null };
const FULL: EquippedMap = { head: 'head_susam', apron: 'apron_lale', shoes: 'shoes_bogaz', pet: 'pet_tekir' };

function fakeSource() {
  const pending = new Map<string, ((r: LayerResult) => void)[]>();
  const released: string[] = [];
  const requested: string[] = [];
  const source: WardrobeLayerSource = {
    request(key, cb) {
      requested.push(key);
      const list = pending.get(key) ?? [];
      list.push(cb);
      pending.set(key, list);
      return () => released.push(key);
    },
  };
  const settle = (key: string, r: LayerResult, which = -1) => {
    const list = pending.get(key) ?? [];
    const cb = which < 0 ? list[list.length - 1] : list[which];
    cb?.(r);
  };
  return { source, requested, released, settle };
}

describe('varsayılan poz ve yönler', () => {
  it('üç çeyrek (SE) garson; garson 8, şef 2 yön', () => {
    const s = initialPreviewState();
    expect(s.role).toBe(DEFAULT_PREVIEW_ROLE);
    expect(s.role).toBe('waiter');
    expect(s.dir).toBe(DEFAULT_PREVIEW_DIR);
    expect(s.dir).toBe('SE');
    expect(previewDirections('waiter')).toHaveLength(8);
    expect(previewDirections('chef')).toEqual(['SE', 'SW']);
  });

  it('oklarla bir adım; otomatik dönüş yok; uçta sarar', () => {
    let s = initialPreviewState();
    for (let i = 0; i < 8; i++) s = previewReducer(s, { type: 'turn', delta: 1 });
    expect(s.dir).toBe('SE'); // 8 adım = tam tur
    expect(stepPreviewDirection('waiter', 'E', -1)).toBe('NE');
    expect(stepPreviewDirection('chef', 'SE', 1)).toBe('SW');
    expect(stepPreviewDirection('chef', 'SW', 1)).toBe('SE');
    // Zaman geçmesi (başka olay yok) yönü değiştirmez.
    expect(previewReducer(s, { type: 'equipped', equipped: EMPTY }).dir).toBe('SE');
  });

  it('şefe geçince mevcut olmayan yön SE olur', () => {
    let s = initialPreviewState();
    s = previewReducer(s, { type: 'turn', delta: 1 }); // S
    expect(s.dir).toBe('S');
    s = previewReducer(s, { type: 'role', role: 'chef' });
    expect(s.dir).toBe('SE');
    expect(clampDirectionForRole('chef', 'SW')).toBe('SW');
  });
});

describe('seçim anında önizleme, yalnız Tak kayda geçer', () => {
  it('seçim takılıyı değiştirmez; efektif yük önizlemeyi gösterir', () => {
    let s = initialPreviewState();
    s = previewReducer(s, { type: 'select', slot: 'head', itemId: 'head_lale' });
    expect(FULL.head).toBe('head_susam'); // takılı kayıt hiç değişmedi
    expect(effectiveLoadout(FULL, s.preview).head).toBe('head_lale');
    expect(effectiveLoadout(FULL, s.preview).apron).toBe('apron_lale');
    expect(itemPreviewLabel('head', 'head_lale', FULL, s.preview)).toBe('Önizleme');
    expect(itemPreviewLabel('head', 'head_susam', FULL, s.preview)).toBeNull(); // takılı ama önizleme başka
  });

  it('Önizleme ve Takılı etiketleri ayrı', () => {
    const p = { head: 'head_lale' } as const;
    expect(itemPreviewLabel('head', 'head_lale', FULL, p)).toBe('Önizleme');
    expect(itemPreviewLabel('apron', 'apron_lale', FULL, p)).toBe('Takılı');
    expect(itemPreviewLabel('shoes', 'shoes_susam', FULL, {})).toBeNull();
  });

  it('iptal: tek yuva veya tümü; sekme dönüşü tümünü atar', () => {
    let s = initialPreviewState();
    s = previewReducer(s, { type: 'select', slot: 'head', itemId: 'head_lale' });
    s = previewReducer(s, { type: 'select', slot: 'shoes', itemId: 'shoes_lale' });
    s = previewReducer(s, { type: 'cancel', slot: 'head' });
    expect(Object.keys(s.preview)).toEqual(['shoes']);
    s = previewReducer(s, { type: 'cancel' });
    expect(s.preview).toEqual({});
    expect(previewReducer(s, { type: 'cancel' })).toBe(s); // boşta no-op
  });

  it('Tak sonrası (takılı eşitlenince) önizleme temizlenir; başka yuva kalır', () => {
    let s = initialPreviewState();
    s = previewReducer(s, { type: 'select', slot: 'head', itemId: 'head_lale' });
    s = previewReducer(s, { type: 'select', slot: 'shoes', itemId: 'shoes_lale' });
    s = previewReducer(s, { type: 'equipped', equipped: { ...FULL, head: 'head_lale' } });
    expect(s.preview).toEqual({ shoes: 'shoes_lale' });
  });

  it('20 hızlı değişimde son seçim kazanır', () => {
    let s = initialPreviewState();
    const ids = COLLECTION_ITEMS.filter((i) => i.slot === 'head').map((i) => i.id);
    for (let i = 0; i < 20; i++) s = previewReducer(s, { type: 'select', slot: 'head', itemId: ids[i % ids.length] });
    expect(s.preview.head).toBe(ids[19 % ids.length]);
    expect(Object.keys(s.preview)).toHaveLength(1);
  });

  it('boş yuva (null) önizlemesi çıkarılmış görünümü verir', () => {
    expect(effectiveLoadout(FULL, { head: null }).head).toBeNull();
    expect(previewLayerKeys('waiter', effectiveLoadout(FULL, { head: null })).clothing.hat).toBeNull();
  });
});

describe('katman anahtarları ve yalnız değişen parça', () => {
  it('garson: gövde, ayakkabı, önlük, şapka, dost sırasıyla; şef ayrı anahtarlar', () => {
    const k = previewLayerKeys('waiter', FULL);
    expect(orderedLayerKeys(k)).toEqual([
      'waiter',
      'waiter.shoes.bogaz',
      'waiter.apron.lale',
      'waiter.hat.susam',
      'pet.tekir',
    ]);
    expect(orderedLayerKeys(previewLayerKeys('chef', FULL))[0]).toBe('chef');
    expect(orderedLayerKeys(previewLayerKeys('chef', EMPTY))).toEqual(['chef']);
  });

  it('tek parça değişince yalnız o parça istenir', () => {
    const a = orderedLayerKeys(previewLayerKeys('waiter', FULL));
    const b = orderedLayerKeys(previewLayerKeys('waiter', effectiveLoadout(FULL, { head: 'head_bogaz' })));
    expect(changedLayerKeys(a, b)).toEqual(['waiter.hat.bogaz']);
  });

  it('rol değişince yalnız yeni rolün anahtarları (eski rol istenmez)', () => {
    const a = orderedLayerKeys(previewLayerKeys('waiter', FULL));
    const b = orderedLayerKeys(previewLayerKeys('chef', FULL));
    expect(changedLayerKeys(a, b).every((k) => k.startsWith('chef') || k.startsWith('pet') === false)).toBe(true);
    expect(changedLayerKeys(a, b)).not.toContain('waiter');
  });
});

describe('katman izleyici: tek istek, eski kare, geç sonuç', () => {
  const keys = (head: string) => ['waiter', `waiter.hat.${head}`];

  it('aynı anahtar ikinci kez istenmez; kaldırılan hazır olunca bırakılır', () => {
    const f = fakeSource();
    const t = createLayerTracker(f.source);
    t.setWanted(keys('susam'));
    f.settle('waiter', { status: 'ready', texture: 1 });
    f.settle('waiter.hat.susam', { status: 'ready', texture: 2 });
    t.setWanted(keys('susam'));
    expect(f.requested).toEqual(['waiter', 'waiter.hat.susam']);
    t.setWanted(keys('lale'));
    expect(f.requested).toEqual(['waiter', 'waiter.hat.susam', 'waiter.hat.lale']); // yalnız değişen
    expect(f.released).toEqual([]); // yenisi hazır değil: eski tutulur
    f.settle('waiter.hat.lale', { status: 'ready', texture: 3 });
    t.setWanted(keys('lale'));
    expect(f.released).toEqual(['waiter.hat.susam']);
    t.dispose();
  });

  it('yeni parça yüklenirken eski kare ekranda kalır (boş kare yok)', () => {
    const f = fakeSource();
    const t = createLayerTracker(f.source);
    const want = (head: string) => previewLayerKeys('waiter', { ...EMPTY, head });
    t.setWanted(orderedLayerKeys(want('head_susam')));
    f.settle('waiter', { status: 'ready' });
    f.settle('waiter.hat.susam', { status: 'ready' });
    expect(t.display(want('head_susam')).clothing.hat).toBe('waiter.hat.susam');
    t.setWanted(orderedLayerKeys(want('head_lale')));
    expect(t.display(want('head_lale')).clothing.hat).toBe('waiter.hat.susam'); // eski kare
    f.settle('waiter.hat.lale', { status: 'ready' });
    expect(t.display(want('head_lale')).clothing.hat).toBe('waiter.hat.lale');
  });

  it('başarısız parça: eski kare korunur, yalnız açık tekrar yeniden ister', () => {
    const f = fakeSource();
    const t = createLayerTracker(f.source);
    t.setWanted(['waiter', 'waiter.hat.susam']);
    f.settle('waiter', { status: 'ready' });
    f.settle('waiter.hat.susam', { status: 'ready' });
    t.setWanted(['waiter', 'waiter.hat.lale']);
    f.settle('waiter.hat.lale', { status: 'failed' });
    expect(t.getStatus('waiter.hat.lale')).toBe('failed');
    t.setWanted(['waiter', 'waiter.hat.lale']);
    expect(f.requested.filter((k) => k === 'waiter.hat.lale')).toHaveLength(1); // otomatik döngü yok
    t.retry('waiter.hat.lale');
    expect(f.requested.filter((k) => k === 'waiter.hat.lale')).toHaveLength(2);
    f.settle('waiter.hat.lale', { status: 'ready' });
    expect(t.getStatus('waiter.hat.lale')).toBe('ready');
  });

  it('geç gelen eski hata yeniden denemenin sonucunu bozmaz', () => {
    const f = fakeSource();
    const t = createLayerTracker(f.source);
    t.setWanted(['waiter.hat.lale']);
    f.settle('waiter.hat.lale', { status: 'failed' }, 0);
    t.retry('waiter.hat.lale'); // 2. istek
    f.settle('waiter.hat.lale', { status: 'ready', texture: 7 }, 1);
    f.settle('waiter.hat.lale', { status: 'failed' }, 0); // geç eski hata
    expect(t.getStatus('waiter.hat.lale')).toBe('ready');
    expect(t.getTexture('waiter.hat.lale')).toBe(7);
  });

  it('20 hızlı değişim: son seçim doğru, bırakılan geç sonuç yok sayılır', () => {
    const f = fakeSource();
    const t = createLayerTracker(f.source);
    const heads = ['susam', 'lale', 'bogaz'];
    for (let i = 0; i < 20; i++) t.setWanted(['waiter', `waiter.hat.${heads[i % 3]}`]);
    const last = `waiter.hat.${heads[19 % 3]}`;
    // Her anahtar en çok bir kez istenmiş.
    expect(new Set(f.requested).size).toBe(f.requested.length);
    f.settle('waiter', { status: 'ready' });
    heads.forEach((h) => f.settle(`waiter.hat.${h}`, { status: 'ready' }));
    t.setWanted(['waiter', last]);
    const shown = t.display(previewLayerKeys('waiter', { ...EMPTY, head: 'head_lale' }));
    expect(shown.clothing.hat).toBe(last);
    expect(['waiter', last].every((k) => t.getStatus(k) === 'ready')).toBe(true);
    expect(f.released.sort()).toEqual(heads.map((h) => `waiter.hat.${h}`).filter((k) => k !== last).sort());
    t.dispose();
  });

  it('dispose sonrası gelen sonuç yok sayılır ve tüm kullanım bırakılır (tekrar açılış)', () => {
    const f = fakeSource();
    const t = createLayerTracker(f.source);
    t.setWanted(['waiter']);
    t.dispose();
    f.settle('waiter', { status: 'ready' });
    expect(f.released).toEqual(['waiter']);
    expect(t.getStatus('waiter')).toBeNull();
  });

  it('resolveDisplayKeys: istenen hazır değil ve eski yoksa null (parça simgesi yedeği devreye girer)', () => {
    const w = previewLayerKeys('waiter', FULL);
    const d = resolveDisplayKeys(w, () => 'loading', null);
    expect(d.clothing).toEqual({ hat: null, apron: null, shoes: null });
    expect(d.pet).toBeNull();
  });
});
