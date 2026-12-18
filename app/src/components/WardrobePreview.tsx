/**
 * Gardırop önizlemesi (98, 101 R5).
 *
 * - Varsayılan: üç çeyrek (SE) garson ve yanında takılı dost. Garson/Şef seçimi, oklarla mevcut yön
 *   (garson 8, şef 2). Otomatik dönüş yok. Yalnız görünürken idle; azaltılmış harekette sabit kare.
 * - Seçim anında önizlenir; YALNIZ "Tak" kayda geçer (bu bileşen kayda yazmaz). "Önizleme" ve "Takılı"
 *   etiketleri ayrı.
 * - Şapka, önlük, ayakkabı ve dost, canlı adaptör anlık görüntüsünden (`equipped`) okunur.
 * - Doku/kare çözümü ENJEKTE edilir (`layerSource`, `renderLayer`): tek doku sahibi Sonnet-5, kare çözümü
 *   Neon-4 (gövdeyle aynı `resolveAtlasFrame`). Bu dosya ikinci doku sahibi olmaz ve sayfa yüklemez.
 *   Kaynak yoksa gerçek parça simgeleri (statik PNG) gösterilir; boş kare yok.
 * - Aynı anda yalnız gösterilen rol için ve yalnız değişen parça istenir. Eski parça, yenisi hazır olana
 *   kadar ekranda kalır; geç gelen eski sonuç yok sayılır.
 */
import React, { useEffect, useMemo, useReducer, useSyncExternalStore } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CLOTHING_DRAW_ORDER,
  FACING_DIRS_8,
  clothingAtlasKey,
  type ActorRole,
  type ClothingSlot,
  type FacingDir,
} from '../room/atlasContract';
import { colors, radius } from './theme';
import { useReducedMotion } from './ui';
import {
  COLLECTION_ITEM_MAP,
  type CollectionSlot,
  type Tur3CollectionItemConfig,
} from './tur3Contract';
import { resolveTur3Icon } from './tur3Icons';
import { shouldRenderSprites } from './wardrobeLayers';

// ---------------------------------------------------------------------------
// Saf mantık
// ---------------------------------------------------------------------------

/** Üç çeyrek varsayılan bakış (garson 8 yönlü, şef 2 yönlü; ikisinde de SE var). */
export const DEFAULT_PREVIEW_DIR: FacingDir = 'SE';
export const DEFAULT_PREVIEW_ROLE: ActorRole = 'waiter';

/** Rolün mevcut yönleri (manifest: waiter 8, chef 2). Sıra manifest satır sırasıdır. */
export function previewDirections(role: ActorRole): readonly FacingDir[] {
  return role === 'waiter' ? FACING_DIRS_8 : (['SE', 'SW'] as const);
}

/** Oklarla bir adım; otomatik dönüş yok. Mevcut yön dışına çıkılmaz, uçta sarar. */
export function stepPreviewDirection(role: ActorRole, dir: FacingDir, delta: 1 | -1): FacingDir {
  const dirs = previewDirections(role);
  const i = Math.max(0, dirs.indexOf(dir));
  return dirs[(i + delta + dirs.length) % dirs.length];
}

/** Rol değişince yön yeni rolde yoksa en yakın mevcut yön (SE varsayılan). */
export function clampDirectionForRole(role: ActorRole, dir: FacingDir): FacingDir {
  const dirs = previewDirections(role);
  return dirs.includes(dir) ? dir : DEFAULT_PREVIEW_DIR;
}

const SLOT_TO_CLOTHING: Record<Exclude<CollectionSlot, 'pet'>, ClothingSlot> = {
  head: 'hat',
  apron: 'apron',
  shoes: 'shoes',
};

/** Eşya kimliği -> atlas parça adı (`item.head.lale` -> `lale`). */
export function itemAtlasPart(item: Tur3CollectionItemConfig): string {
  return item.iconKey.split('.')[2] ?? '';
}

export type PreviewSelection = Partial<Record<CollectionSlot, string | null>>;
export type EquippedMap = Record<CollectionSlot, string | null>;

/** Önizleme seçimi takılıyı geçersiz kılar; seçilmemiş yuva takılıdan okunur. */
export function effectiveLoadout(equipped: EquippedMap, preview: PreviewSelection): EquippedMap {
  const out = { ...equipped };
  (Object.keys(preview) as CollectionSlot[]).forEach((slot) => {
    const v = preview[slot];
    if (v !== undefined) out[slot] = v;
  });
  return out;
}

export interface PreviewLayerKeys {
  body: string;
  /** Çizim sırası: ayakkabı, önlük, şapka. Boş yuva null. */
  clothing: Record<ClothingSlot, string | null>;
  pet: string | null;
}

/** Atlas anahtarları (`waiter`, `waiter.hat.susam`, `pet.serce`). Bilinmeyen eşya null (sessiz uydurma yok). */
export function previewLayerKeys(role: ActorRole, loadout: EquippedMap): PreviewLayerKeys {
  const clothing = { hat: null, apron: null, shoes: null } as Record<ClothingSlot, string | null>;
  (Object.keys(SLOT_TO_CLOTHING) as (keyof typeof SLOT_TO_CLOTHING)[]).forEach((slot) => {
    const id = loadout[slot];
    const item = id ? COLLECTION_ITEM_MAP[id] : undefined;
    if (item && item.slot === slot) {
      clothing[SLOT_TO_CLOTHING[slot]] = clothingAtlasKey(role, SLOT_TO_CLOTHING[slot], itemAtlasPart(item) as never);
    }
  });
  const petItem = loadout.pet ? COLLECTION_ITEM_MAP[loadout.pet] : undefined;
  return {
    body: role,
    clothing,
    pet: petItem && petItem.slot === 'pet' ? `pet.${itemAtlasPart(petItem)}` : null,
  };
}

/** Çizim sırasıyla tüm anahtarlar (gövde, ayakkabı, önlük, şapka, dost). */
export function orderedLayerKeys(keys: PreviewLayerKeys): string[] {
  const out = [keys.body];
  CLOTHING_DRAW_ORDER.forEach((s) => {
    const k = keys.clothing[s];
    if (k) out.push(k);
  });
  if (keys.pet) out.push(keys.pet);
  return out;
}

/** Yeni anahtar kümesinde olup eskide olmayanlar = yalnız değişen parça istenir. */
export function changedLayerKeys(prev: readonly string[], next: readonly string[]): string[] {
  const had = new Set(prev);
  return next.filter((k) => !had.has(k));
}

export interface PreviewState {
  role: ActorRole;
  dir: FacingDir;
  /** Henüz kayda geçmemiş önizleme seçimi. */
  preview: PreviewSelection;
}

export type PreviewEvent =
  | { type: 'role'; role: ActorRole }
  | { type: 'turn'; delta: 1 | -1 }
  | { type: 'select'; slot: CollectionSlot; itemId: string | null }
  /** İptal: tek yuva (`slot`) ya da tümü. */
  | { type: 'cancel'; slot?: CollectionSlot }
  /** Kayıt değişti: önizleme takılıyla aynıysa temizlenir. */
  | { type: 'equipped'; equipped: EquippedMap };

export function initialPreviewState(): PreviewState {
  return { role: DEFAULT_PREVIEW_ROLE, dir: DEFAULT_PREVIEW_DIR, preview: {} };
}

export function previewReducer(state: PreviewState, ev: PreviewEvent): PreviewState {
  switch (ev.type) {
    case 'role':
      return state.role === ev.role
        ? state
        : { ...state, role: ev.role, dir: clampDirectionForRole(ev.role, state.dir) };
    case 'turn':
      return { ...state, dir: stepPreviewDirection(state.role, state.dir, ev.delta) };
    case 'select':
      return { ...state, preview: { ...state.preview, [ev.slot]: ev.itemId } };
    case 'cancel': {
      if (!ev.slot) return Object.keys(state.preview).length ? { ...state, preview: {} } : state;
      if (!(ev.slot in state.preview)) return state;
      const next = { ...state.preview };
      delete next[ev.slot];
      return { ...state, preview: next };
    }
    case 'equipped': {
      const next: PreviewSelection = {};
      let changed = false;
      (Object.keys(state.preview) as CollectionSlot[]).forEach((slot) => {
        if (state.preview[slot] === ev.equipped[slot]) changed = true;
        else next[slot] = state.preview[slot];
      });
      return changed ? { ...state, preview: next } : state;
    }
  }
}

/** Seçili (önizlenen) ama kayda geçmemiş mi? Etiket ayrımı: "Önizleme" ≠ "Takılı". */
export function itemPreviewLabel(
  slot: CollectionSlot,
  itemId: string,
  equipped: EquippedMap,
  preview: PreviewSelection,
): 'Takılı' | 'Önizleme' | null {
  const previewed = preview[slot] === itemId;
  if (previewed && equipped[slot] !== itemId) return 'Önizleme';
  if (equipped[slot] === itemId && (preview[slot] === undefined || preview[slot] === itemId)) return 'Takılı';
  return null;
}

// ---------------------------------------------------------------------------
// Katman izleyici: yalnız değişen parça istenir, geç eski sonuç yok sayılır, eski kare kalır.
// ---------------------------------------------------------------------------

export type LayerStatus = 'loading' | 'ready' | 'failed';

export interface LayerResult {
  status: 'ready' | 'failed';
  /** Doku sahibinin verdiği opak tutamaç (çizimci yorumlar). */
  texture?: unknown;
}

/** Doku sahibi (Sonnet-5) tarafından sağlanır. Dönen fonksiyon kullanım sonudur (bırakma). */
export interface WardrobeLayerSource {
  request(atlasKey: string, onResult: (r: LayerResult) => void): () => void;
}

export interface LayerTracker {
  setWanted(keys: readonly string[]): void;
  getStatus(key: string): LayerStatus | null;
  getTexture(key: string): unknown;
  /** Hâlâ `wanted` içinde olmayan anahtar için çözülmüş bir kare var mı (eski kare korunur). */
  retry(key: string): void;
  /** İstenen anahtarlar için çizilecek kümeyi verir; hazır olmayan yuvada son gösterilen korunur (boş kare yok). */
  display(wanted: PreviewLayerKeys): PreviewLayerKeys;
  subscribe(l: () => void): () => void;
  version(): number;
  dispose(): void;
  /** Yapılan toplam doku isteği sayısı (test/ölçüm). */
  requestCount(): number;
}

export function createLayerTracker(source: WardrobeLayerSource): LayerTracker {
  interface Entry {
    status: LayerStatus;
    texture?: unknown;
    release: (() => void) | null;
    /** İstek nesli: geç gelen eski cevap bununla ayıklanır. */
    gen: number;
  }
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let wanted = new Set<string>();
  let genSeq = 0;
  let requests = 0;
  let ver = 0;
  let disposed = false;
  let lastShown: PreviewLayerKeys | null = null;
  const emit = () => {
    ver += 1;
    listeners.forEach((l) => l());
  };

  const start = (key: string) => {
    const gen = ++genSeq;
    const entry: Entry = { status: 'loading', release: null, gen };
    entries.set(key, entry);
    requests += 1;
    const release = source.request(key, (r) => {
      const cur = entries.get(key);
      if (disposed || !cur || cur.gen !== gen) return; // geç eski sonuç
      cur.status = r.status;
      cur.texture = r.status === 'ready' ? r.texture : undefined;
      emit();
    });
    if (entries.get(key)?.gen === gen) entry.release = release;
    else release(); // istek beklerken düşürüldü
  };

  return {
    setWanted(keys) {
      if (disposed) return;
      wanted = new Set(keys);
      keys.forEach((k) => {
        const e = entries.get(k);
        if (!e) start(k);
      });
      // Gerekmeyen ve YENİSİ hazır olanlar bırakılır. Henüz hazır değilse (geçiş) eski kare korunur.
      const allReady = keys.every((k) => entries.get(k)?.status === 'ready' || entries.get(k)?.status === 'failed');
      if (allReady) {
        [...entries.keys()].forEach((k) => {
          if (!wanted.has(k)) {
            entries.get(k)?.release?.();
            entries.delete(k);
          }
        });
      }
      emit();
    },
    getStatus: (key) => entries.get(key)?.status ?? null,
    display(w) {
      lastShown = resolveDisplayKeys(w, (k) => entries.get(k)?.status ?? null, lastShown);
      return lastShown;
    },
    getTexture: (key) => entries.get(key)?.texture,
    retry(key) {
      const e = entries.get(key);
      if (!e || e.status !== 'failed') return;
      e.release?.();
      start(key);
      emit();
    },
    subscribe(l) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    version: () => ver,
    requestCount: () => requests,
    dispose() {
      disposed = true;
      entries.forEach((e) => e.release?.());
      entries.clear();
      listeners.clear();
    },
  };
}

/**
 * Yuva başına gösterilecek anahtar: istenen hazırsa o; değilse son gösterilen (boş kare yok).
 * `shown` önceki çıktıdır. Hiçbiri hazır değilse null.
 */
export function resolveDisplayKeys(
  wanted: PreviewLayerKeys,
  statusOf: (key: string) => LayerStatus | null,
  shown: PreviewLayerKeys | null,
): PreviewLayerKeys {
  const pick = (want: string | null, was: string | null): string | null => {
    if (want === null) return null; // boş yuva: çıkarıldı
    if (statusOf(want) === 'ready') return want;
    if (was && statusOf(was) === 'ready') return was;
    return null;
  };
  return {
    body: pick(wanted.body, shown?.body ?? null) ?? wanted.body,
    clothing: {
      hat: pick(wanted.clothing.hat, shown?.clothing.hat ?? null),
      apron: pick(wanted.clothing.apron, shown?.clothing.apron ?? null),
      shoes: pick(wanted.clothing.shoes, shown?.clothing.shoes ?? null),
    },
    pet: pick(wanted.pet, shown?.pet ?? null),
  };
}

// ---------------------------------------------------------------------------
// Bileşen
// ---------------------------------------------------------------------------

export interface WardrobeLayerDrawArgs {
  atlasKey: string;
  role: ActorRole;
  dir: FacingDir;
  /** Aynı karede tüm katmanlar için ortak geçen süre (sn); azaltılmış harekette 0. */
  elapsedSec: number;
  texture: unknown;
}

export interface WardrobePreviewProps {
  equipped: EquippedMap;
  preview: PreviewSelection;
  role: ActorRole;
  dir: FacingDir;
  onRole(role: ActorRole): void;
  onTurn(delta: 1 | -1): void;
  /** Gardırop sekmesi görünür mü: değilse idle zamanlayıcısı çalışmaz. */
  active?: boolean;
  layerSource?: WardrobeLayerSource;
  /** Canlı çizim (Skia vb.) — doku sahibinin kareyle birlikte verdiği çizimci. */
  renderLayer?(args: WardrobeLayerDrawArgs): React.ReactNode;
  /** Idle kare hızı (garson 3, şef 6). */
  idleFps?: number;
}

const STAGE = 112;

function PartChip({ label, item }: { label: string; item: Tur3CollectionItemConfig | null }) {
  const res = item ? resolveTur3Icon(item.iconKey) : null;
  return (
    <View style={styles.chip} accessible accessibilityLabel={`${label}: ${item ? item.name : 'boş'}`}>
      <View style={styles.chipBox}>
        {res?.source ? (
          <Image source={res.source} style={styles.chipImg} resizeMode="contain" accessibilityIgnoresInvertColors />
        ) : (
          <Text style={styles.chipEmpty}>{item ? item.setName[0] : '–'}</Text>
        )}
      </View>
      <Text style={styles.chipLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function WardrobePreview(props: WardrobePreviewProps) {
  const { equipped, preview, role, dir, onRole, onTurn, active = true, layerSource, renderLayer } = props;
  const reduced = useReducedMotion();
  const loadout = useMemo(() => effectiveLoadout(equipped, preview), [equipped, preview]);
  const wanted = useMemo(() => previewLayerKeys(role, loadout), [role, loadout]);

  const tracker = useMemo(() => (layerSource ? createLayerTracker(layerSource) : null), [layerSource]);
  useEffect(() => () => tracker?.dispose(), [tracker]);
  const wantedList = useMemo(() => orderedLayerKeys(wanted), [wanted]);
  useEffect(() => {
    tracker?.setWanted(wantedList);
  }, [tracker, wantedList]);
  useSyncExternalStore(
    (l) => (tracker ? tracker.subscribe(l) : () => undefined),
    () => (tracker ? tracker.version() : 0),
    () => 0,
  );

  const shown = tracker ? tracker.display(wanted) : null;

  // Yalnız görünürken ve hareket serbestse idle ilerler.
  const [elapsed, bump] = useReducer((n: number) => n + 1, 0);
  const fps = props.idleFps ?? (role === 'waiter' ? 3 : 6);
  useEffect(() => {
    if (!active || reduced || !tracker) return undefined;
    const t = setInterval(bump, Math.round(1000 / fps));
    return () => clearInterval(t);
  }, [active, reduced, tracker, fps]);
  const elapsedSec = reduced ? 0 : elapsed / fps;

  const failedKeys = tracker ? wantedList.filter((k) => tracker.getStatus(k) === 'failed') : [];
  const loading = tracker ? wantedList.some((k) => tracker.getStatus(k) !== 'ready' && tracker.getStatus(k) !== 'failed') : false;

  const itemOf = (id: string | null) => (id ? (COLLECTION_ITEM_MAP[id] ?? null) : null);

  const dirs = previewDirections(role);
  const dirIndex = dirs.indexOf(dir);

  return (
    <View style={styles.root} accessibilityLabel="Karakter önizlemesi">
      <View style={styles.roleRow} accessibilityRole="tablist">
        {(['waiter', 'chef'] as const).map((r) => (
          <Pressable
            key={r}
            accessibilityRole="tab"
            accessibilityState={{ selected: role === r }}
            style={[styles.roleBtn, role === r && styles.roleBtnActive]}
            onPress={() => onRole(r)}
          >
            <Text style={[styles.roleText, role === r && styles.roleTextActive]}>{r === 'waiter' ? 'Garson' : 'Şef'}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.stageRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sola döndür"
          style={styles.arrow}
          onPress={() => onTurn(-1)}
        >
          <Text style={styles.arrowText}>‹</Text>
        </Pressable>
        <View style={styles.stage} accessible accessibilityLabel={`${role === 'waiter' ? 'Garson' : 'Şef'}, yön ${dirIndex + 1}/${dirs.length}`}>
          {tracker && shown && renderLayer && shouldRenderSprites(tracker, shown, true) ? (
            <>
              {[shown.body, ...CLOTHING_DRAW_ORDER.map((s) => shown.clothing[s]), shown.pet].map((k, i) =>
                k && tracker.getStatus(k) === 'ready' ? (
                  <View key={`${k}:${i}`} style={StyleSheet.absoluteFill} pointerEvents="none">
                    {renderLayer({ atlasKey: k, role, dir, elapsedSec, texture: tracker.getTexture(k) })}
                  </View>
                ) : null,
              )}
            </>
          ) : (
            <View style={styles.partsRow}>
              <PartChip label="Şapka" item={itemOf(loadout.head)} />
              <PartChip label="Önlük" item={itemOf(loadout.apron)} />
              <PartChip label="Ayakkabı" item={itemOf(loadout.shoes)} />
              <PartChip label="Dost" item={itemOf(loadout.pet)} />
            </View>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sağa döndür"
          style={styles.arrow}
          onPress={() => onTurn(1)}
        >
          <Text style={styles.arrowText}>›</Text>
        </Pressable>
      </View>

      <Text style={styles.status} accessibilityLiveRegion="polite">
        {failedKeys.length > 0
          ? 'Önizleme yüklenemedi. Kayıt etkilenmedi.'
          : loading
            ? 'Önizleme hazırlanıyor…'
            : Object.keys(preview).length > 0
              ? 'Önizleme: kayda geçmedi. "Tak" ile kaydedilir.'
              : ' '}
      </Text>
      {failedKeys.length > 0 ? (
        <Pressable accessibilityRole="button" style={styles.retry} onPress={() => failedKeys.forEach((k) => tracker?.retry(k))}>
          <Text style={styles.retryText}>Tekrar dene</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 6, alignItems: 'center' },
  roleRow: { flexDirection: 'row', gap: 8 },
  roleBtn: {
    minHeight: 44,
    minWidth: 88,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  roleBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  roleText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  roleTextActive: { color: colors.onPrimary, fontWeight: '800' },
  stageRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stage: {
    width: STAGE * 2,
    height: STAGE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 28, lineHeight: 30, fontWeight: '800', color: colors.text },
  partsRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 6 },
  chip: { alignItems: 'center', width: 48 },
  chipBox: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  chipImg: { width: 40, height: 40 },
  chipEmpty: { fontSize: 16, fontWeight: '800', color: colors.textMuted },
  chipLabel: { fontSize: 10, lineHeight: 12, fontWeight: '700', color: colors.textMuted },
  status: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.textMuted, textAlign: 'center' },
  retry: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  retryText: { fontSize: 13, fontWeight: '800', color: colors.primary },
});
