/**
 * Gardırop önizlemesi için saf (Skia/RN içermeyen) bağlantı mantığı.
 *
 * - `createWardrobeLayerSource`: `WardrobeLayerSource` sözleşmesini, tek doku sahibinin
 *   (`room/sharedRoomImages` kiralama arayüzü) üstüne kurar. İkinci bir yükleyici YOKTUR; her istek
 *   bir kiralama alır, dönen fonksiyon kiralamayı bırakır.
 * - `wardrobeLayerPlacement`: odadaki `resolveAtlasFrame` ile aynı kare çözümü (idle klibi, seçili yön),
 *   hücre 128 / yoğunluk 2 ve ayak çapası sözleşmesi; sahne içinde yerleşim.
 */
import {
  resolveAtlasFrame,
  type AtlasEntry,
  type AtlasManifestV1,
  type ResolvedAtlasFrame,
} from '../room/atlasContract';
import type { SharedImageLease } from '../room/sharedRoomImages';
import type {
  LayerResult,
  LayerTracker,
  PreviewLayerKeys,
  WardrobeLayerDrawArgs,
  WardrobeLayerSource,
} from './WardrobePreview';

export type LeaseAcquirer = (atlasKey: string) => SharedImageLease<unknown>;

/** Kiralama durumunu `LayerResult`'a çevirir; yalnız durum değişiminde bildirir. */
export function createWardrobeLayerSource(acquire: LeaseAcquirer): WardrobeLayerSource {
  return {
    request(atlasKey, onResult) {
      const lease = acquire(atlasKey);
      let last: LayerResult['status'] | null = null;
      let off = false;
      const sync = () => {
        if (off) return;
        const st = lease.getState();
        let next: LayerResult | null = null;
        if (st.status === 'loaded' && st.image) next = { status: 'ready', texture: st.image };
        else if (st.status === 'failed' || st.status === 'missing_source') next = { status: 'failed' };
        if (next && next.status !== last) {
          last = next.status;
          onResult(next);
        }
      };
      const unsub = lease.subscribe(sync);
      sync();
      return () => {
        off = true;
        unsub();
        lease.release();
      };
    },
  };
}

/** Sprite katmanları mı çizilecek (gövde hazır + çizimci var), yoksa statik parça simgeleri mi? */
export function shouldRenderSprites(
  tracker: Pick<LayerTracker, 'getStatus'> | null,
  shown: PreviewLayerKeys | null,
  hasRenderLayer: boolean,
): boolean {
  return !!tracker && !!shown && hasRenderLayer && tracker.getStatus(shown.body) === 'ready';
}

export const WARDROBE_STAGE_W = 224;
export const WARDROBE_STAGE_H = 112;
const BODY_SCALE = 1.6;
const PET_SCALE = 1.3;
const FOOT_Y = 100;
const BODY_X = 92;
const PET_X = 160;

export interface WardrobeLayerPlacement {
  entry: AtlasEntry;
  frame: ResolvedAtlasFrame;
  scale: number;
  /** Ayak noktası (sahne koordinatı). */
  x: number;
  y: number;
}

/** Katman için kare + yerleşim; manifestte yoksa null (sessiz uydurma yok). */
export function wardrobeLayerPlacement(
  manifest: AtlasManifestV1,
  args: Pick<WardrobeLayerDrawArgs, 'atlasKey' | 'dir' | 'elapsedSec'>,
  imageWidthPx?: number,
): WardrobeLayerPlacement | null {
  const entry = manifest.atlases[args.atlasKey];
  if (!entry) return null;
  const isPet = args.atlasKey.startsWith('pet.');
  const clip = entry.clips.idle ? 'idle' : 'still';
  const frame = resolveAtlasFrame(entry, clip, args.dir, args.elapsedSec, imageWidthPx);
  return {
    entry,
    frame,
    scale: isPet ? PET_SCALE : BODY_SCALE,
    x: isPet ? PET_X : BODY_X,
    y: FOOT_Y,
  };
}
