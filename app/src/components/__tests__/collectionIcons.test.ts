/// <reference types="node" />
/**
 * #7 İkon zinciri: gerçek katalog (9 giysi + 3 pet) -> arayüz anahtarı (head -> hat) -> ICON_SOURCES -> statik PNG.
 * Kaynaksız / yüklenemeyen / soluk ikonlar ayrı sınıflandırılır; yedek görüntü başarı sayılmaz.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';

import {
  ICON_MAX_RETRIES,
  iconLoadReducer,
  iconNeedsFallback,
  initialIconLoadState,
  isIconRealSuccess,
  resolveTur3Icon,
  resolveRecipeIcon,
  parseFoodIconKey,
  foodIconKey,
  iconEventApplies,
  bindTur3IconSources,
  getTur3IconSource,
  MAX_TUR3_ICON_PT,
} from '../tur3Icons';
import { ALL_36_RECIPES, COLLECTION_ITEMS, TUR3_CITIES } from '../tur3Contract';

const ASSET_DIR = path.resolve(__dirname, '../../../assets/tur3');
const SOURCES_TS = path.join(ASSET_DIR, 'sources.ts');

// Metro require() zinciri node'da yok: sources.ts dosyasını gerçekten okuyup aynı anahtar -> dosya eşlemesini kurarız.
function parseIconSourceFiles(): Record<string, string> {
  const text = fs.readFileSync(SOURCES_TS, 'utf8');
  const block = text.slice(text.indexOf('export const ICON_SOURCES'));
  const out: Record<string, string> = {};
  const re = /['"]?([\w.]+)['"]?\s*:\s*ATLAS_SOURCES\[['"]([\w.]+)['"]\]/g;
  const atlas: Record<string, string> = {};
  const are = /['"]([\w.]+)['"]\s*:\s*require\(['"]\.\/([\w.]+\.png)['"]\)/g;
  const ids = /^\s*([\w]+)\s*:\s*require\(['"]\.\/([\w.]+\.png)['"]\)/gm;
  let m: RegExpExecArray | null;
  while ((m = are.exec(text))) atlas[m[1]] = m[2];
  while ((m = ids.exec(text))) atlas[m[1]] = m[2];
  while ((m = re.exec(block))) out[m[1]] = atlas[m[2]];
  return out;
}

const FILES = parseIconSourceFiles();

jest.mock('../art', () => ({ BUSINESS_ART: {} }));
jest.mock('../../../assets/tur3/sources', () => {
  const fsx = require('fs') as typeof import('fs');
  const p = require('path') as typeof import('path');
  const text = fsx.readFileSync(p.resolve(__dirname, '../../../assets/tur3/sources.ts'), 'utf8');
  const sources: Record<string, number> = {};
  let n = 1;
  const re = /['"]?(item_[\w]+)['"]?\s*:\s*require\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) sources[m[1]] = n++;
  return { ICON_SOURCES: sources };
});

interface Png {
  w: number;
  h: number;
  rgba: Uint8Array;
}

function decodePng(file: string): Png {
  const buf = fs.readFileSync(file);
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  let off = 8;
  let w = 0;
  let h = 0;
  let bit = 0;
  let ctype = 0;
  const idat: Buffer[] = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      bit = data[8];
      ctype = data[9];
    } else if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  expect([bit, ctype]).toEqual([8, 6]); // 8-bit RGBA
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? out[y * stride + x - 4] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? out[(y - 1) * stride + x - 4] : 0;
      let v = line[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a);
        const pb = Math.abs(pp - b);
        const pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 255;
    }
  }
  return { w, h, rgba: out };
}

function stats(png: Png) {
  let opaque = 0;
  let minX = png.w;
  let minY = png.h;
  let maxX = -1;
  let maxY = -1;
  let n = 0;
  let sum = 0;
  let sum2 = 0;
  for (let y = 0; y < png.h; y++) {
    for (let x = 0; x < png.w; x++) {
      const i = (y * png.w + x) * 4;
      const a = png.rgba[i + 3];
      if (a > 16) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      if (a > 200) {
        opaque += 1;
        const l = 0.2126 * png.rgba[i] + 0.7152 * png.rgba[i + 1] + 0.0722 * png.rgba[i + 2];
        n += 1;
        sum += l;
        sum2 += l * l;
      }
    }
  }
  const mean = n ? sum / n : 0;
  const sd = n ? Math.sqrt(Math.max(0, sum2 / n - mean * mean)) : 0;
  return {
    opaqueFrac: opaque / (png.w * png.h),
    bbox: { minX, minY, maxX, maxY },
    lumaSd: sd,
  };
}

describe('ikon zinciri: katalog -> anahtar -> ICON_SOURCES -> statik PNG', () => {
  it('katalog 9 giysi + 3 pet = 12 eşya, benzersiz ikon anahtarı', () => {
    expect(COLLECTION_ITEMS).toHaveLength(12);
    expect(COLLECTION_ITEMS.filter((i) => i.slot === 'pet')).toHaveLength(3);
    expect(COLLECTION_ITEMS.filter((i) => i.slot !== 'pet')).toHaveLength(9);
    expect(new Set(COLLECTION_ITEMS.map((i) => i.iconKey)).size).toBe(12);
  });

  it('head -> hat dönüşümü ve diğer kimlikler sources.ts anahtarına çözülür (12/12)', () => {
    for (const item of COLLECTION_ITEMS) {
      const res = resolveTur3Icon(item.iconKey);
      expect(res.key).toBe(item.iconKey.replace(/^item\.head\./, 'item_hat_').replace(/^item\.(apron|shoes|pet)\./, 'item_$1_'));
      expect(res.origin).toBe('static');
      expect(res.source).not.toBeNull();
      expect(getTur3IconSource(item.iconKey)).toBe(res.source);
    }
    expect(resolveTur3Icon('item.head.susam').key).toBe('item_hat_susam');
    expect(resolveTur3Icon('item.apron.lale').key).toBe('item_apron_lale');
    expect(resolveTur3Icon('item.shoes.bogaz').key).toBe('item_shoes_bogaz');
    expect(resolveTur3Icon('item.pet.marti').key).toBe('item_pet_marti');
  });

  it('kaynaksız anahtar `missing` olarak ayrılır (yüklenemeyenden farklı)', () => {
    const res = resolveTur3Icon('item.head.yok');
    expect(res).toMatchObject({ origin: 'missing', source: null });
    const st = initialIconLoadState(res);
    expect(st.status).toBe('missing');
    expect(iconNeedsFallback(st)).toBe(true);
    expect(isIconRealSuccess(st)).toBe(false);
  });

  it.each(COLLECTION_ITEMS.map((i) => [i.iconKey, i.id] as const))(
    '%s (%s): ICON_SOURCES -> gerçek 256x256 PNG, soluk değil, 44 pt kutuya tamamen sığar',
    (iconKey) => {
      const key = resolveTur3Icon(iconKey).key;
      const file = FILES[key];
      expect(file).toBe(`${key}.png`);
      const full = path.join(ASSET_DIR, file);
      expect(fs.existsSync(full)).toBe(true);
      const png = decodePng(full);
      expect([png.w, png.h]).toEqual([256, 256]);
      const s = stats(png);
      // Boş/şeffaf değil.
      expect(s.opaqueFrac).toBeGreaterThan(0.08);
      // Soluk (yıkanmış, tek ton) değil: opak piksellerde belirgin parlaklık farkı.
      expect(s.lumaSd).toBeGreaterThan(18);
      // Tamamı görünür: içerik kenara değmez (contain ile kırpılma yok).
      expect(s.bbox.minX).toBeGreaterThan(0);
      expect(s.bbox.minY).toBeGreaterThan(0);
      expect(s.bbox.maxX).toBeLessThan(255);
      expect(s.bbox.maxY).toBeLessThan(255);
    },
  );

  it('44 pt kutu 80 pt tavanının altında; 256 px kaynak @3x için yeterli', () => {
    expect(44).toBeLessThanOrEqual(MAX_TUR3_ICON_PT);
    expect(44 * 3).toBeLessThanOrEqual(256);
  });
});

describe('ikon yükleme durum makinesi', () => {
  const res = resolveTur3Icon('item.head.susam');
  const other = resolveTur3Icon('item.pet.tekir');

  it('onLoad = tek gerçek başarı; yedek başarı sayılmaz', () => {
    let s = initialIconLoadState(res);
    expect(s.status).toBe('loading');
    expect(isIconRealSuccess(s)).toBe(false);
    s = iconLoadReducer(s, { type: 'loaded' });
    expect(isIconRealSuccess(s)).toBe(true);
    expect(iconNeedsFallback(s)).toBe(false);
  });

  it('hata: sınırlı yeniden deneme sonra okunur yedek (başarı değil)', () => {
    let s = initialIconLoadState(res);
    for (let i = 1; i <= ICON_MAX_RETRIES; i++) {
      s = iconLoadReducer(s, { type: 'error' });
      expect(s.status).toBe('loading');
      expect(s.retries).toBe(i);
    }
    s = iconLoadReducer(s, { type: 'error' });
    expect(s.status).toBe('failed');
    expect(s.retries).toBe(ICON_MAX_RETRIES); // sonsuz döngü yok
    expect(iconNeedsFallback(s)).toBe(true);
    expect(isIconRealSuccess(s)).toBe(false);
    // Başarısızdan sonraki gecikmiş hata/yük olayları durumu bozmaz.
    expect(iconLoadReducer(s, { type: 'error' })).toBe(s);
  });

  it('yeniden denemede yük gelirse başarı', () => {
    let s = iconLoadReducer(initialIconLoadState(res), { type: 'error' });
    s = iconLoadReducer(s, { type: 'loaded' });
    expect(isIconRealSuccess(s)).toBe(true);
  });

  it('kaynak değişince eski hata temizlenir', () => {
    let s = initialIconLoadState(res);
    for (let i = 0; i <= ICON_MAX_RETRIES; i++) s = iconLoadReducer(s, { type: 'error' });
    expect(s.status).toBe('failed');
    s = iconLoadReducer(s, { type: 'source_changed', resolution: other });
    expect(s).toEqual({ key: other.key, source: other.source, status: 'loading', retries: 0 });
    // Aynı kaynakla source_changed (yeniden render) ilerlemeyi sıfırlamaz.
    const mid = iconLoadReducer(s, { type: 'error' });
    expect(iconLoadReducer(mid, { type: 'source_changed', resolution: other })).toBe(mid);
  });

  it('kilit/soluklaştırma hata değildir: durum yalnız yüke bağlıdır', () => {
    const s = iconLoadReducer(initialIconLoadState(res), { type: 'loaded' });
    expect(iconNeedsFallback(s)).toBe(false);
  });
});

describe('ikon: aynı anahtarda yeni kaynak, geç eski hata, head -> hat', () => {
  const real = resolveTur3Icon('item.head.susam');

  it('head -> hat: 9 giysi ve 3 dost gerçek kaynağa bağlanır', () => {
    for (const item of COLLECTION_ITEMS) {
      const r = resolveTur3Icon(item.iconKey);
      expect(r.origin).toBe('static');
      expect(r.key).toBe(item.slot === 'head' ? item.iconKey.replace('.head.', '.hat.').replace('item.', 'item_').replace('.', '_') : item.iconKey.replace('item.', 'item_').replace('.', '_'));
    }
    expect(resolveTur3Icon('item.head.lale').key).toBe('item_hat_lale');
  });

  it('aynı anahtarda yeni kaynak gelince eski hata silinir', () => {
    let s = initialIconLoadState(real);
    for (let i = 0; i <= ICON_MAX_RETRIES; i++) s = iconLoadReducer(s, { type: 'error', for: real });
    expect(s.status).toBe('failed');
    const fresh = { ...real, source: 9999 as unknown as typeof real.source };
    s = iconLoadReducer(s, { type: 'source_changed', resolution: fresh });
    expect(s.status).toBe('loading');
    expect(s.retries).toBe(0);
    expect(s.source).toBe(9999);
  });

  it('geç gelen ESKİ kaynağın hatası yeni kaynağı bozmaz', () => {
    const fresh = { ...real, source: 4242 as unknown as typeof real.source };
    let s = initialIconLoadState(fresh);
    s = iconLoadReducer(s, { type: 'error', for: real }); // eski kaynaktan geç hata
    expect(s.status).toBe('loading');
    expect(s.retries).toBe(0);
    s = iconLoadReducer(s, { type: 'loaded', for: real });
    expect(s.status).toBe('loading'); // eski yük de başarı sayılmaz
    s = iconLoadReducer(s, { type: 'loaded', for: fresh });
    expect(isIconRealSuccess(s)).toBe(true);
    expect(iconEventApplies(s, real)).toBe(false);
  });

  it('yeniden yükleme: başarısızdan sonra aynı kaynakla source_changed hatayı SİLMEZ, yeni kaynak siler', () => {
    let s = initialIconLoadState(real);
    for (let i = 0; i <= ICON_MAX_RETRIES; i++) s = iconLoadReducer(s, { type: 'error', for: real });
    expect(iconLoadReducer(s, { type: 'source_changed', resolution: real })).toBe(s);
  });
});

describe('yemek simgesi: şehir ve tarifle doğru kaynak (99)', () => {
  afterEach(() => bindTur3IconSources(jest.requireMock('../../../assets/tur3/sources').ICON_SOURCES));

  it('36 tarifin anahtarı kendi şehir ve sıra bilgisini taşır', () => {
    expect(ALL_36_RECIPES).toHaveLength(36);
    for (const city of TUR3_CITIES) {
      for (const r of city.recipes) {
        const p = parseFoodIconKey(r.iconKey);
        expect(p).not.toBeNull();
        expect(p!.cityIndex).toBe(city.index);
        expect(r.iconKey).toBe(foodIconKey(city.index, p!.slug));
      }
      expect(new Set(city.recipes.map((r) => r.iconKey)).size).toBe(6);
    }
  });

  it('kaynak yalnız kendi şehrinin tarifine bağlanır; başka şehre düşmez', () => {
    const jp = TUR3_CITIES[1].recipes[0];
    const tr = TUR3_CITIES[0].recipes[0];
    bindTur3IconSources({ [jp.iconKey]: 101 as never, [tr.iconKey]: 100 as never });
    expect(jp.iconKey.startsWith('food.1.')).toBe(true);
    expect(resolveRecipeIcon(jp).source).toBe(101);
    expect(resolveRecipeIcon(tr).source).toBe(100);
    // Kaynağı olmayan tarif okunur yedeğe düşer; Türkiye tabağına DEĞİL.
    const second = TUR3_CITIES[1].recipes[1];
    expect(resolveRecipeIcon(second)).toMatchObject({ source: null, origin: 'missing' });
  });

  it('şehri uyuşmayan anahtar kaynak döndürmez', () => {
    bindTur3IconSources({ 'food.0.simit': 100 as never });
    expect(resolveRecipeIcon({ cityIndex: 3, iconKey: 'food.0.simit' }).origin).toBe('missing');
    expect(resolveRecipeIcon({ cityIndex: 0, iconKey: 'bozuk' }).origin).toBe('missing');
  });
});
