/**
 * Tur 3 Static Icon Lookup Adapter (Atlas Contract v1 — 79_astra_3d_karar.md).
 *
 * Neon-5 publishes `app/assets/tur3/manifest.json` and `app/assets/tur3/sources.ts`
 * mapping asset filenames to static `require(...)` calls.
 * Zero dynamic path resolution is used here. Until `sources.ts` is delivered by Neon-5,
 * UI icons fall back gracefully to existing static art (for Türkiye dishes) or
 * clean vector/monogram badges. Menu and collection icons are capped at 80 pt on @3x.
 */
import type { ImageSourcePropType } from 'react-native';
import type { BusinessId } from '../store/types';
import { BUSINESS_ART } from './art';
import { ICON_SOURCES } from '../../assets/tur3/sources';

/** Maximum rendered icon size in pt for 256x256 menu/collection icons on @3x screens (79). */
export const MAX_TUR3_ICON_PT = 80;

/** Frozen Atlas Contract v1 manifest schema (subset used by UI icons). */
export interface AtlasClipV1 {
  row: number;
  frames: number;
  fps: number;
  loop: boolean;
}

export interface AtlasEntryV1 {
  file: string;
  cell: readonly [number, number];
  foot: readonly [number, number];
  density: number;
  dirs: readonly string[];
  clips: Record<string, AtlasClipV1>;
  anchors?: Record<string, readonly (readonly [number, number] | null)[]>;
}

export interface AtlasManifestV1 {
  version: 1;
  atlases: Record<string, AtlasEntryV1>;
}

/** Static mapping registry that Neon-4/Neon-5 integration can bind to `assets/tur3/sources.ts`. */
let boundStaticSources: Readonly<Record<string, ImageSourcePropType>> =
  ICON_SOURCES as unknown as Readonly<Record<string, ImageSourcePropType>>;

/** Arayüz anahtarı -> sources.ts anahtarı (item.head.susam -> item_hat_susam). */
function normalizeIconKey(key: string): string {
  const m = /^item\.(head|hat|apron|shoes|pet)\.(\w+)$/.exec(key);
  if (m) return `item_${m[1] === 'head' ? 'hat' : m[1]}_${m[2]}`;
  return key;
}

export function bindTur3IconSources(sources: Readonly<Record<string, ImageSourcePropType>>): void {
  boundStaticSources = sources;
}

const TURKEY_FOOD_FALLBACK: Readonly<Record<string, BusinessId>> = {
  'food.0.simit': 'simit',
  'food.0.doner_durum': 'doner',
  'food.0.lahmacun': 'lahmacun',
  'food.0.baklava': 'baklava',
};

/**
 * Resolve a static icon source for any Tur 3 recipe, crate, key, or collection item.
 * Returns `null` if no static PNG is bound yet (callers render crisp vector/badge fallback).
 */
export function getTur3IconSource(iconKey: string): ImageSourcePropType | null {
  const key = normalizeIconKey(iconKey);
  if (key in boundStaticSources) {
    return boundStaticSources[key] ?? null;
  }
  const legacyBiz = TURKEY_FOOD_FALLBACK[iconKey];
  if (legacyBiz && BUSINESS_ART[legacyBiz]) {
    return BUSINESS_ART[legacyBiz] ?? null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Ikon durum makinesi (kaynaksiz / yuklenemeyen / soluk ayrimi, sinirli yeniden deneme)
// ---------------------------------------------------------------------------

/** Kaynak cozumleme sonucu: `static` = Atlas PNG, `legacy` = eski sanat, `missing` = kaynaksiz. */
export type Tur3IconOrigin = 'static' | 'legacy' | 'missing';

export interface Tur3IconResolution {
  /** sources.ts anahtari (normalize edilmis). */
  key: string;
  source: ImageSourcePropType | null;
  origin: Tur3IconOrigin;
}

export function resolveTur3Icon(iconKey: string): Tur3IconResolution {
  const key = normalizeIconKey(iconKey);
  if (key in boundStaticSources && boundStaticSources[key]) {
    return { key, source: boundStaticSources[key], origin: 'static' };
  }
  const legacyBiz = TURKEY_FOOD_FALLBACK[iconKey];
  if (legacyBiz && BUSINESS_ART[legacyBiz]) {
    return { key, source: BUSINESS_ART[legacyBiz] ?? null, origin: 'legacy' };
  }
  return { key, source: null, origin: 'missing' };
}

/** Image onError sonrasi en fazla bu kadar yeniden denenir; sonra okunur yedek gosterilir. */
export const ICON_MAX_RETRIES = 2;

/**
 * - `loading`: kaynak var, henuz yuklenmedi / yukleniyor.
 * - `loaded`: Image onLoad geldi (gercek ikon; tek basarili durum).
 * - `failed`: sinirli yeniden denemeden sonra da yuklenemedi (yedek gosterilir, BASARI DEGIL).
 * - `missing`: kaynak hic yok (yedek gosterilir, BASARI DEGIL).
 */
export type Tur3IconLoadStatus = 'loading' | 'loaded' | 'failed' | 'missing';

export interface Tur3IconLoadState {
  /** Durumun ait oldugu ikon anahtari; degisince durum sifirlanir. */
  key: string;
  /** Durumun ait oldugu kaynak kimligi: ayni anahtarda yeni kaynak gelirse eski hata silinir. */
  source: ImageSourcePropType | null;
  status: Tur3IconLoadStatus;
  /** Yapilan yeniden deneme sayisi (Image `key` olarak kullanilir, yeniden baglama saglar). */
  retries: number;
}

export function initialIconLoadState(res: Tur3IconResolution): Tur3IconLoadState {
  return { key: res.key, source: res.source, status: res.source ? 'loading' : 'missing', retries: 0 };
}

export type Tur3IconLoadEvent =
  | { type: 'source_changed'; resolution: Tur3IconResolution }
  | { type: 'loaded'; for?: Pick<Tur3IconResolution, 'key' | 'source'> }
  | { type: 'error'; for?: Pick<Tur3IconResolution, 'key' | 'source'> };

export function iconLoadReducer(state: Tur3IconLoadState, ev: Tur3IconLoadEvent): Tur3IconLoadState {
  switch (ev.type) {
    case 'source_changed':
      // Kaynak degisince eski hata temizlenir.
      // Anahtar VE kaynak aynıysa durum korunur; aynı anahtarda yeni kaynak (ör. eski hata sonrası sağlam PNG) sıfırlar.
      return state.key === ev.resolution.key && state.source === ev.resolution.source
        ? state
        : initialIconLoadState(ev.resolution);
    case 'loaded':
      if (ev.for && !iconEventApplies(state, ev.for)) return state;
      return state.status === 'missing' ? state : { ...state, status: 'loaded' };
    case 'error':
      if (ev.for && !iconEventApplies(state, ev.for)) return state;
      if (state.status === 'missing' || state.status === 'failed') return state;
      return state.retries < ICON_MAX_RETRIES
        ? { ...state, status: 'loading', retries: state.retries + 1 }
        : { ...state, status: 'failed' };
  }
}

/**
 * Gec gelen ESKI Image olayi (onError/onLoad) yeni kaynaga ait degilse yok sayilir.
 * `emittedFor` olayin uretildigi cozumleme; mevcut durumun anahtar/kaynagiyla eslesmezse durum degismez.
 */
export function iconEventApplies(
  state: Tur3IconLoadState,
  emittedFor: Pick<Tur3IconResolution, 'key' | 'source'>,
): boolean {
  return state.key === emittedFor.key && state.source === emittedFor.source;
}

/** Gercek PNG basariyla yuklendi mi? Yedek goruntu basari sayilmaz. */
export function isIconRealSuccess(state: Tur3IconLoadState): boolean {
  return state.status === 'loaded';
}

/** Yedek (monogram / vektor) gosterilmeli mi? */
export function iconNeedsFallback(state: Tur3IconLoadState): boolean {
  return state.status === 'failed' || state.status === 'missing';
}

/** Clamp requested UI icon dimension to Astra's 80 pt max for 256x256 icons (79). */
export function clampTur3IconSize(sizePt: number): number {
  if (!Number.isFinite(sizePt) || sizePt <= 0) return 32;
  return Math.min(MAX_TUR3_ICON_PT, Math.max(16, Math.round(sizePt)));
}

// ---------------------------------------------------------------------------
// Yemek simgesi: sehir + tarif -> dogru kaynak (99). Baska sehrin tabagi ASLA yedek olmaz.
// ---------------------------------------------------------------------------

/** `food.<sehir>.<slug>` anahtari (Tur3RecipeConfig.iconKey ile ayni bicim). */
export function foodIconKey(cityIndex: number, slug: string): string {
  return `food.${cityIndex}.${slug}`;
}

const FOOD_KEY_RE = /^food\.(\d+)\.([a-z0-9_]+)$/;

/** Anahtardan sehir ve tarif slug'ini ayirir; bicim bozuksa null. */
export function parseFoodIconKey(iconKey: string): { cityIndex: number; slug: string } | null {
  const m = FOOD_KEY_RE.exec(iconKey);
  return m ? { cityIndex: Number(m[1]), slug: m[2] } : null;
}

/**
 * Tarifin simgesini cozer. Anahtardaki sehir tarifin sehriyle uyusmazsa kaynak DONMEZ (yanlis sehir yok);
 * `missing` okunur yedek (sekil + ad degil, vektor) gerektirir.
 */
export function resolveRecipeIcon(recipe: { cityIndex: number; iconKey: string }): Tur3IconResolution {
  const parsed = parseFoodIconKey(recipe.iconKey);
  if (!parsed || parsed.cityIndex !== recipe.cityIndex) {
    return { key: recipe.iconKey, source: null, origin: 'missing' };
  }
  return resolveTur3Icon(recipe.iconKey);
}
