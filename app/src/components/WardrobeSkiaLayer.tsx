/**
 * Gardırop önizlemesinin Skia bağlantısı: doku sahibi `room/tur3AtlasLoader` (acquireRoomImage ->
 * sharedRoomImages). Burada yükleyici yok; yalnız kiralama ve çizim.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Group, Image as SkImageNode, rect, type SkImage } from '@shopify/react-native-skia';
import { acquireRoomImage, getActiveTur3Assets } from '../room/tur3AtlasLoader';
import type { WardrobeLayerDrawArgs, WardrobeLayerSource } from './WardrobePreview';
import { createWardrobeLayerSource, wardrobeLayerPlacement } from './wardrobeLayers';

export const defaultWardrobeLayerSource: WardrobeLayerSource = createWardrobeLayerSource(
  (key) => acquireRoomImage(key) as never,
);

function WardrobeSkiaLayer({ args }: { args: WardrobeLayerDrawArgs }) {
  const image = args.texture as SkImage | undefined;
  if (!image) return null;
  const p = wardrobeLayerPlacement(getActiveTur3Assets().manifest, args, image.width());
  if (!p) return null;
  const { entry, frame, scale } = p;
  const density = (entry.density > 0 ? entry.density : 2) / scale;
  const destX = p.x - frame.footWorldX * scale;
  const destY = p.y - frame.footWorldY * scale;
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Group clip={rect(destX, destY, frame.worldW * scale, frame.worldH * scale)}>
        <SkImageNode
          image={image}
          x={destX - frame.srcX / density}
          y={destY - frame.srcY / density}
          width={image.width() / density}
          height={image.height() / density}
          fit="fill"
        />
      </Group>
    </Canvas>
  );
}

export function renderWardrobeSkiaLayer(args: WardrobeLayerDrawArgs): React.ReactNode {
  return <WardrobeSkiaLayer args={args} />;
}
