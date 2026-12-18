import { venueFor, venuePaths } from './venue';
import { restaurantTrim } from './restaurantTrim';
/**
 * Tur 3 Skia Sprite Player & Y-Sorted Scene Canvas (79_astra_3d_karar.md).
 *
 * - Scrollable orthographic room with a fixed logical width,
 *   centered without cropping; side margins filled with active country ground color.
 * - Four true facing directions (SE, NE, NW, SW) — NO horizontal mirroring.
 * - Linear texture filtering (@2x sources on @3x displays without second atlas).
 * - Strict Y-sort pass over `scene.drawList` with layered clothing, hire-order color tint,
 *   tray/hand anchors, pet follower, and crisp procedural fallbacks until PNGs land.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  BlendColor,
  Canvas,
  Circle,
  FilterMode,
  Group,
  Image as SkImageNode,
  LinearGradient,
  MipmapMode,
  Oval,
  Paint,
  Path,
  Rect,
  RoundedRect,
  Skia,
  rect,
  vec,
  type SkImage,
} from '@shopify/react-native-skia';
import {
  getFallbackHumanFacingCue,
  getFallbackPetFacingCue,
  resolveActorLayeredFrames,
  resolveAtlasFrame,
  resolveCustomerAtlasEntry,
  type ActorRole,
  type AtlasEntry,
  type AtlasManifestV1,
  type ClothingSlot,
  type CustomerVariantId,
  type FacingDir,
  type FallbackHumanFacingCue,
  type FallbackPetFacingCue,
  type PetId,
  type ResolvedAtlasFrame,
} from './atlasContract';
import { stationCapacity } from '../config/world';
import { formatCurrency } from '../engine/format';
import {
  CHEF_SCALE,
  KITCHEN_EXTENSION,
  machinePoint,
  COUNTER_WIDTH,
  RECIPE_SLOTS_V3,
  SHADOW_OVAL_H,
  SHADOW_OVAL_W,
  TABLES_V3,
  WAITER_SCALE,
  WORLD_H_V3,
  WORLD_W_V3,
  makeViewport,
  worldToScreenV3,
  type PtV3,
  type RoomViewport,
} from './roomLayout';
import type {
  ChairDrawItem,
  ChefDrawItem,
  CookingDishDrawItem,
  OffererDrawItem,
  PetDrawItem,
  PlateFlightDrawItem,
  StationRingItem,
  RecipeSlotDrawItem,
  RoomDrawItem,
  RoomSceneModel,
  SeatedGuestDrawItem,
  ShelfPlateDrawItem,
  TableDrawItem,
  TablePlateDrawItem,
  WaiterDrawItem,
  WalkingGuestDrawItem,
} from './roomEngine';
import {
  CLOTHING_SET_COLORS,
  CUSTOMER_OUTFIT_COLORS,
  HIRE_ORDER_TINTS,
  PALETTE,
  PET_COLORS,
  getCountryTheme,
  type CountryTheme,
} from './themes';
import type { LoadedTur3Images } from './tur3AtlasLoader';

export {
  getFallbackHumanFacingCue,
  getFallbackPetFacingCue,
  type FallbackHumanFacingCue,
  type FallbackPetFacingCue,
};

export interface RoomCanvasV3Props {
  width: number;
  height: number;
  scene: RoomSceneModel;
  manifest: AtlasManifestV1;
  images: LoadedTur3Images;
  viewport?: RoomViewport;
  reducedMotion?: boolean;
  cashTargetPt?: PtV3 | null;
}

// Seated frames include the legs and have nearly the same height as standing frames.
const SEATED_CUSTOMER_SCALE = 1.04;
const SHADOW_BATCH_COLOR = 'rgba(88, 38, 25, 0.20)';
const SUNLIGHT_COLORS = ['#FFE6A43D', '#FFE6A400', '#29344824'];
const WALL_SHADE_COLORS = ['#39231740', '#39231700'];

const LINEAR_SAMPLING = {
  filter: FilterMode.Linear,
  mipmap: MipmapMode.None,
};

/**
 * `srcATop` keeps the sprite's own alpha, so the tint never paints transparent pixels
 * (a softLight/srcOver-type blend over an empty layer filled the whole canvas with the tint color).
 */
function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Render a single cell from a v1 atlas PNG anchored at foot (x, y) in logical world units. */
function AtlasSprite({
  image,
  entry,
  frame,
  x,
  y,
  tintColor,
  scale = 1,
}: {
  image: SkImage;
  entry: AtlasEntry;
  frame: ResolvedAtlasFrame;
  x: number;
  y: number;
  tintColor?: string | null;
  scale?: number;
}) {
  const density = (entry.density > 0 ? entry.density : 2) / scale;
  const destX = x - frame.footWorldX * scale;
  const destY = y - frame.footWorldY * scale;
  const imgWorldW = image.width() / density;
  const imgWorldH = image.height() / density;
  const shiftX = -frame.srcX / density;
  const shiftY = -frame.srcY / density;

  const content = (
    <Group clip={rect(destX, destY, frame.worldW * scale, frame.worldH * scale)}>
      <SkImageNode
        image={image}
        x={destX + shiftX}
        y={destY + shiftY}
        width={imgWorldW}
        height={imgWorldH}
        fit="fill"
        sampling={LINEAR_SAMPLING}
      />
    </Group>
  );

  if (tintColor) {
    return (
      <Group
        layer={
          <Paint>
            <BlendColor color={withAlpha(tintColor, 0.3)} mode="srcATop" />
          </Paint>
        }
      >
        {content}
      </Group>
    );
  }
  return content;
}

/** Render a static v1 sprite (or dish icon) centered at its foot/anchor (x, y). */
const StaticSprite = React.memo(function StaticSprite({
  image,
  entry,
  x,
  y,
  scale = 1,
}: {
  image: SkImage;
  entry: AtlasEntry;
  x: number;
  y: number;
  scale?: number;
}) {
  const density = entry.density > 0 ? entry.density : 2;
  const w = (entry.cell[0] / density) * scale;
  const h = (entry.cell[1] / density) * scale;
  const fx = (entry.foot[0] / density) * scale;
  const fy = (entry.foot[1] / density) * scale;
  return (
    <SkImageNode
      image={image}
      x={x - fx}
      y={y - fy}
      width={w}
      height={h}
      fit="fill"
      sampling={LINEAR_SAMPLING}
    />
  );
});

/** Procedural fallback dish icon (matching active country's 6 dish palette swatches). */
function DishNode({
  x,
  y,
  size,
  recipeSlot,
  theme,
  image,
  entry,
  isPerfect,
}: {
  x: number;
  y: number;
  size: number;
  recipeSlot: number;
  theme: CountryTheme;
  image: SkImage | null;
  entry: AtlasEntry | undefined;
  isPerfect?: boolean;
}) {
  const color = theme.dishColors[recipeSlot % 6];
  if (image && entry) {
    const baseWorld = entry.cell[0] / (entry.density || 2);
    const scale = baseWorld > 0 ? size / baseWorld : 1;
    const ringR = size * 0.56;
    return (
      <Group>
        {isPerfect ? (
          <Circle cx={x} cy={y} r={ringR} color={PALETTE.cream} opacity={0.36} />
        ) : null}
        <StaticSprite image={image} entry={entry} x={x} y={y} scale={scale} />
        {isPerfect ? (
          <>
            <Circle
              cx={x}
              cy={y}
              r={ringR - 0.8}
              style="stroke"
              strokeWidth={1.1}
              color={PALETTE.cream}
              opacity={0.92}
            />
            <Circle
              cx={x}
              cy={y}
              r={ringR + 0.6}
              style="stroke"
              strokeWidth={2}
              color={PALETTE.sesame}
            />
          </>
        ) : null}
      </Group>
    );
  }
  const r = size * 0.48;
  return (
    <Group>
      {isPerfect ? (
        <Oval
          x={x - r - 2}
          y={y - r * 0.72 - 2}
          width={r * 2 + 4}
          height={r * 1.44 + 4}
          color={PALETTE.cream}
          opacity={0.5}
        />
      ) : null}
      <Oval x={x - r} y={y - r * 0.72} width={r * 2} height={r * 1.44} color="#FAF5EB" />
      {isPerfect ? (
        <>
          <Oval
            x={x - r + 1}
            y={y - r * 0.72 + 1}
            width={r * 2 - 2}
            height={r * 1.44 - 2}
            style="stroke"
            strokeWidth={1}
            color={PALETTE.cream}
            opacity={0.95}
          />
          <Oval
            x={x - r}
            y={y - r * 0.72}
            width={r * 2}
            height={r * 1.44}
            style="stroke"
            strokeWidth={2}
            color={PALETTE.sesame}
          />
        </>
      ) : (
        <Oval
          x={x - r}
          y={y - r * 0.72}
          width={r * 2}
          height={r * 1.44}
          style="stroke"
          strokeWidth={1.2}
          color={PALETTE.ink}
          opacity={0.45}
        />
      )}
      <Oval x={x - r * 0.66} y={y - r * 0.48} width={r * 1.32} height={r * 0.96} color={color} />
    </Group>
  );
}

/** Procedural 8-dir human silhouette fallback (true directional facing cues, zero mirroring). */
function FallbackHuman({
  x,
  y,
  dir,
  bodyColor,
  apronColor,
  hatColor,
  shoeColor,
  borderAccent,
  striped,
  seated,
  cooking,
  variant,
}: {
  x: number;
  y: number;
  dir: FacingDir;
  bodyColor: string;
  apronColor?: string;
  hatColor?: string | null;
  shoeColor?: string;
  borderAccent?: string;
  striped?: boolean;
  seated?: boolean;
  cooking?: boolean;
  variant?: CustomerVariantId;
}) {
  const cue = getFallbackHumanFacingCue(dir);
  const legH = seated ? 7 : 12;
  const torsoTop = seated ? y - 28 : y - 34;
  const headY = seated ? y - 36 : y - 42;
  const isCurly = variant === 'customer_2';
  const skinColor =
    variant === 'customer_2' ? '#8D583B' : variant === 'customer' ? '#F2C59E' : '#ECC49E';
  const hairColor =
    variant === 'customer_2' ? '#261A17' : variant === 'customer' ? '#7A4528' : '#4A392E';

  return (
    <Group>
      {/* Shoes */}
      <RoundedRect x={x - 9} y={y - 5} width={7} height={5} r={2} color={shoeColor ?? PALETTE.ink} />
      <RoundedRect x={x + 2} y={y - 5} width={7} height={5} r={2} color={shoeColor ?? PALETTE.ink} />
      {/* Legs */}
      <Rect x={x - 7} y={y - legH - 2} width={5} height={legH} color={PALETTE.ink} opacity={0.78} />
      <Rect x={x + 2} y={y - legH - 2} width={5} height={legH} color={PALETTE.ink} opacity={0.78} />
      {/* Torso */}
      <RoundedRect x={x - 11} y={torsoTop} width={22} height={22} r={7} color={bodyColor} />
      {striped ? (
        <>
          <Rect x={x - 6} y={torsoTop + 2} width={2.5} height={18} color={PALETTE.cream} opacity={0.85} />
          <Rect x={x + 3.5} y={torsoTop + 2} width={2.5} height={18} color={PALETTE.cream} opacity={0.85} />
        </>
      ) : null}
      {/* Apron & local border trim */}
      {apronColor ? (
        <>
          <RoundedRect x={x - 8} y={torsoTop + 5} width={16} height={16} r={3} color={apronColor} />
          {borderAccent ? (
            <Rect x={x - 8} y={torsoTop + 18} width={16} height={3} color={borderAccent} />
          ) : null}
        </>
      ) : null}
      {/* Outline */}
      <RoundedRect
        x={x - 11}
        y={torsoTop}
        width={22}
        height={22}
        r={7}
        style="stroke"
        strokeWidth={1.2}
        color={PALETTE.ink}
        opacity={0.4}
      />
      {/* Curly back silhouette halo for customer_2 */}
      {isCurly ? (
        <>
          <Circle cx={x - 7} cy={headY - 6} r={4.5} color={hairColor} />
          <Circle cx={x} cy={headY - 8.5} r={5} color={hairColor} />
          <Circle cx={x + 7} cy={headY - 6} r={4.5} color={hairColor} />
        </>
      ) : null}
      {/* Head */}
      <Circle cx={x} cy={headY} r={10} color={skinColor} />
      <Circle
        cx={x}
        cy={headY}
        r={10}
        style="stroke"
        strokeWidth={1.1}
        color={PALETTE.ink}
        opacity={0.35}
      />
      {/* Facing direction cue (eyes for S/SE/SW/E/W; hair/back for N/NE/NW) */}
      {!cue.showBack ? (
        <>
          {variant === 'customer' ? (
            <RoundedRect x={x - 9} y={headY - 10} width={18} height={6} r={3.5} color={hairColor} />
          ) : null}
          {isCurly ? (
            <>
              <Circle cx={x - 5} cy={headY - 7.5} r={3.2} color={hairColor} />
              <Circle cx={x} cy={headY - 8.5} r={3.4} color={hairColor} />
              <Circle cx={x + 5} cy={headY - 7.5} r={3.2} color={hairColor} />
            </>
          ) : null}
          <Circle cx={x + cue.faceDx - cue.eyeSpread} cy={headY + 1} r={1.4} color={PALETTE.ink} />
          <Circle cx={x + cue.faceDx + cue.eyeSpread} cy={headY + 1} r={1.4} color={PALETTE.ink} />
        </>
      ) : isCurly ? (
        <>
          <Circle cx={x + cue.hairDx} cy={headY - 2} r={8.5} color={hairColor} />
          <Circle cx={x - 5 + cue.hairDx} cy={headY - 6} r={4} color={hairColor} />
          <Circle cx={x + 5 + cue.hairDx} cy={headY - 6} r={4} color={hairColor} />
        </>
      ) : (
        <RoundedRect x={x - 8 + cue.hairDx} y={headY - 8} width={16} height={10} r={5} color={hairColor} />
      )}
      {/* Hat / Toque */}
      {hatColor ? (
        <>
          <RoundedRect x={x - 9} y={headY - 17} width={18} height={10} r={4} color={hatColor} />
          <Rect x={x - 10} y={headY - 9} width={20} height={3} color={borderAccent ?? PALETTE.cini} />
        </>
      ) : null}
      {/* Active cooking hand indicator */}
      {cooking ? (
        <Circle cx={x + cue.handDx} cy={torsoTop + 13} r={3.5} color={skinColor} />
      ) : null}
    </Group>
  );
}

/** Procedural fallback pet (sparrow / tabby / seagull) with 8-dir orientation. */
function FallbackPet({ x, y, dir, petId }: { x: number; y: number; dir: FacingDir; petId: PetId }) {
  const colors = PET_COLORS[petId];
  const cue = getFallbackPetFacingCue(dir);
  const headX = x + cue.headDx;
  const headY = y - 14 + cue.headDy;
  return (
    <Group>
      <Oval x={x - 9} y={y - 13} width={18} height={12} color={colors.body} />
      <Circle cx={headX} cy={headY} r={5.5} color={colors.body} />
      {!cue.showBack ? (
        cue.twoEyes ? (
          <>
            <Circle cx={headX - cue.eyeDx} cy={headY} r={1.2} color={PALETTE.ink} />
            <Circle cx={headX + cue.eyeDx} cy={headY} r={1.2} color={PALETTE.ink} />
          </>
        ) : (
          <Circle cx={headX + cue.eyeDx} cy={headY} r={1.3} color={PALETTE.ink} />
        )
      ) : null}
      {petId === 'tekir' ? (
        <>
          <Rect x={x - 4} y={y - 11} width={2} height={7} color={colors.accent} />
          <Rect x={x + 1} y={y - 11} width={2} height={7} color={colors.accent} />
        </>
      ) : (
        <Oval x={x - 5} y={y - 10} width={10} height={5} color={colors.accent} />
      )}
    </Group>
  );
}

/** Background courtyard, back wall, çini border, stone oven, copper hood, and Susam sign. */
const RoomBackground = React.memo(function RoomBackground({
  theme,
  bgImage,
  bgEntry,
}: {
  theme: CountryTheme;
  bgImage: SkImage | null;
  bgEntry: AtlasEntry | undefined;
}) {
  const tilePath = useMemo(() => {
    let d = '';
    const startY = 74;
    for (let x = 25; x < WORLD_W_V3; x += 38) {
      d += `M${x} ${startY}V${WORLD_H_V3}`;
    }
    for (let y = startY; y < WORLD_H_V3; y += 36) {
      d += `M0 ${y}H${WORLD_W_V3}`;
    }
    return Skia.Path.MakeFromSVGString(d);
  }, []);

  if (bgImage && bgEntry) {
    // Keep each city's original entrance and wall at their native scale.
    // Tile a strip of the original floor between them for the new workbenches.
    const backdrop = (y: number) => (
      <SkImageNode image={bgImage} x={0} y={y} width={WORLD_W_V3}
        height={WORLD_H_V3 - KITCHEN_EXTENSION} fit="fill" sampling={LINEAR_SAMPLING} />
    );
    return (
      <Group>
        {backdrop(0)}
        {[0, 1, 2].map(i => (
          <Group key={i} clip={rect(0, 111 + 80 * i, WORLD_W_V3, 81)}>
            {backdrop(80 * i)}
          </Group>
        ))}
        <Group clip={rect(0, 111 + KITCHEN_EXTENSION, WORLD_W_V3, WORLD_H_V3)}>
          {backdrop(KITCHEN_EXTENSION)}
        </Group>
      </Group>
    );
  }

  return (
    <Group>
      {/* Stone courtyard floor */}
      <Rect x={0} y={0} width={WORLD_W_V3} height={WORLD_H_V3} color={theme.groundColor} />
      {tilePath ? (
        <Path path={tilePath} style="stroke" strokeWidth={1} color={theme.tileLineColor} opacity={0.55} />
      ) : null}

      {/* Back kitchen wall */}
      <Rect x={0} y={0} width={WORLD_W_V3} height={72} color={theme.wallColor} />
      {/* Local çini / country border band */}
      <Rect x={0} y={64} width={WORLD_W_V3} height={8} color={theme.borderAccent} />
      <Rect x={0} y={62} width={WORLD_W_V3} height={2} color={PALETTE.sesame} opacity={0.85} />

      {/* Back kitchen floor slab */}
      <Rect x={8} y={72} width={WORLD_W_V3 - 16} height={82} color="#EFE3CD" opacity={0.65} />

      {/* Copper range hood & stone oven arch accent */}
      <RoundedRect x={128} y={6} width={119} height={22} r={8} color={theme.hoodAccent} />
      <RoundedRect
        x={128}
        y={6}
        width={119}
        height={22}
        r={8}
        style="stroke"
        strokeWidth={1.5}
        color={PALETTE.ink}
        opacity={0.35}
      />
      {/* Signature sesame ring logo (79 §Görüntü ve ölçek) */}
      <Circle cx={187.5} cy={17} r={7.5} style="stroke" strokeWidth={3} color={PALETTE.sesame} />

      {/* Service corridor subtle runner */}
      <Rect x={14} y={168} width={WORLD_W_V3 - 28} height={34} color={PALETTE.cream} opacity={0.28} />

      {/* Courtyard doorway mat at bottom center */}
      <RoundedRect x={152} y={444} width={71} height={16} r={5} color={theme.borderAccent} opacity={0.8} />
      <RoundedRect x={158} y={447} width={59} height={10} r={3} color={PALETTE.cream} opacity={0.85} />
    </Group>
  );
});

/** Memoized static room backdrop: margin fill, background courtyard/wall, and directional lighting. */
const StaticRoomBackdrop = React.memo(function StaticRoomBackdrop({
  width,
  height,
  restaurantSize,
  vp,
  theme,
  bgImage,
  bgEntry,
}: {
  width: number;
  height: number;
  restaurantSize: number;
  vp: RoomViewport;
  theme: CountryTheme;
  bgImage: SkImage | null;
  bgEntry: AtlasEntry | undefined;
}) {
  const worldTransform = useMemo(
    () => [{ translateX: vp.offsetX }, { translateY: vp.offsetY }, { scale: vp.scale }],
    [vp.offsetX, vp.offsetY, vp.scale],
  );
  const scenery = useMemo(() => venuePaths(theme.cityIndex, restaurantSize).map(part => ({
    color: part.color, path: Skia.Path.MakeFromSVGString(part.d),
  })), [theme.cityIndex, restaurantSize]);
  const trim = useMemo(() => restaurantTrim(theme.cityIndex, restaurantSize).map(part => ({
    ...part, path: Skia.Path.MakeFromSVGString(part.d),
  })), [theme.cityIndex, restaurantSize]);
  const lightVectors = useMemo(
    () => ({
      sunStart: vec(0, 0),
      sunEnd: vec(375, 360),
      shadeStart: vec(0, 35),
      shadeEnd: vec(0, 52),
    }),
    [],
  );

  return (
    <Group>
      {/* Side margin fill matching courtyard ground color (79: SE ~289pt world width) */}
      <Rect x={0} y={0} width={width} height={height} color={theme.groundColor} />

      <Group transform={worldTransform}>
        {/* 1. Background wall & stone courtyard */}
        <Group transform={[{ translateY: WORLD_H_V3 }, { scaleY: -1 }]}>
          {restaurantSize === 5 && <RoomBackground theme={theme} bgImage={bgImage} bgEntry={bgEntry} />}
        </Group>
        <Group clip={rect(0, 0, WORLD_W_V3, WORLD_H_V3)}>
          {scenery.map(part => part.path ? (
            <Path key={part.color} path={part.path} color={part.color} />
          ) : null)}
        </Group>
        <Group transform={[{ translateY: WORLD_H_V3 }, { scaleY: -1 }]}>

        {trim.map((part, i) => part.path ? (
          <Path key={i} path={part.path} color={part.color} opacity={part.opacity} />
        ) : null)}
        </Group>
        {/* Warm light from the left and contact shade below the tiled wall. */}
        <Rect x={0} y={0} width={WORLD_W_V3} height={WORLD_H_V3}>
          <LinearGradient
            start={lightVectors.sunStart}
            end={lightVectors.sunEnd}
            colors={SUNLIGHT_COLORS}
          />
        </Rect>
        <Rect x={0} y={35} width={WORLD_W_V3} height={17}>
          <LinearGradient
            start={lightVectors.shadeStart}
            end={lightVectors.shadeEnd}
            colors={WALL_SHADE_COLORS}
          />
        </Rect>
      </Group>
    </Group>
  );
});

export function RoomCanvasV3({
  width,
  height,
  scene,
  manifest,
  images,
  viewport,
  reducedMotion,
}: RoomCanvasV3Props) {
  const vp = useMemo(() => viewport ?? makeViewport(width, height), [viewport, width, height]);
  const effectiveReducedMotion = reducedMotion ?? scene.reducedMotion;
  const theme = useMemo(() => getCountryTheme(scene.cityIndex), [scene.cityIndex]);
  const cc = theme.countryCode;
  const venue = venueFor(scene.restaurantSize);
  const bgEntry = manifest.atlases[`room.${cc}.bg`] ?? manifest.atlases['room.tr.bg'];

  const worldTransform = useMemo(
    () => [{ translateX: vp.offsetX }, { translateY: vp.offsetY }, { scale: vp.scale }],
    [vp.offsetX, vp.offsetY, vp.scale],
  );

  const masteryStarPath = useMemo(
    () =>
      Skia.Path.MakeFromSVGString(
        'M 0 -3.8 L 1.1 -1.3 L 3.8 -1.1 L 1.6 0.7 L 2.3 3.4 L 0 1.9 L -2.3 3.4 L -1.6 0.7 L -3.8 -1.1 L -1.1 -1.3 Z',
      ),
    [],
  );

  // Batch all same-depth ground shadows into a single SkPath draw call (96 §5 M4).
  const shadowsPath = useMemo(() => {
    if (scene.shadows.length === 0) return null;
    const builder = Skia.PathBuilder.Make();
    for (let i = 0; i < scene.shadows.length; i++) {
      const sh = scene.shadows[i];
      const sw = SHADOW_OVAL_W * sh.scale;
      const shH = SHADOW_OVAL_H * sh.scale;
      builder.addOval(rect(sh.x - sw / 2, sh.y - shH / 2, sw, shH));
    }
    return builder.build();
  }, [scene.shadows]);

  const renderDrawItem = (item: RoomDrawItem) => {
    switch (item.kind) {
      case 'recipeSlot':
        return renderRecipeSlot(item);
      case 'chef':
        return renderChef(item);
      case 'counterFront':
        return renderCounterFront(item.x, item.y);
      case 'cookingDish':
        return renderCookingDish(item);
      case 'shelfBase':
        return renderShelfBase(item.x, item.y);
      case 'shelfPlate':
        return renderShelfPlate(item);
      case 'plateFlight':
        return renderPlateFlight(item);
      case 'chair':
        return renderChair(item);
      case 'seatedGuest':
        return renderSeatedGuest(item);
      case 'walking_guest':
        return renderWalkingGuest(item);
      case 'table':
        return renderTable(item);
      case 'tablePlate':
        return renderTablePlate(item);
      case 'waiter':
        return renderWaiter(item);
      case 'pet':
        return renderPet(item);
      case 'offerer':
        return renderOfferer(item);
    }
  };

  const renderRecipeSlot = (item: RecipeSlotDrawItem) => {
    const img = item.unlocked ? images.equip[item.slotIndex] : images.slotLocked;
    const entry = manifest.atlases[item.unlocked ? `equip.${cc}.${item.slotIndex}` : 'prop.slot_locked'];
    const count = Math.max(1, Math.min(item.machines + 1, stationCapacity(item.level)));
    const edge = item.maxed ? PALETTE.sesame : item.unlocked ? theme.hoodAccent : PALETTE.drapeFold;
    const {x, y} = item;
    const left = x - (count === 1 || (count === 2 && item.slotIndex % 2 === 1) ? 28 : 77);
    const width = 56 + (count - 1) * 49;
    return (
      <Group key={item.stableId}>
        <RoundedRect x={left-1} y={y-34} width={width+2} height={46} r={9} color={PALETTE.shadow} opacity={0.16} />
        <RoundedRect x={left} y={y-43} width={width} height={50} r={8} color={PALETTE.woodDark} />
        <RoundedRect x={left} y={y-47} width={width} height={49} r={8} color={edge} />
        <RoundedRect x={left+2} y={y-45} width={width-4} height={44} r={7} color={item.unlocked ? venue.cloth : PALETTE.drapeCloth} />
        {[0,1,2].slice(0, count).map(index => {
          const m = machinePoint(item.slotIndex, index);
          const boxed = item.unlocked && index >= item.machines && index < count;
          return (
            <Group key={index} transform={[{ translateX: m.x }, { translateY: y }]}>
              <RoundedRect x={-22} y={-41} width={44} height={37} r={5} color={PALETTE.woodDark} opacity={0.13} />
              {boxed ? (
                <Group>
                  <RoundedRect x={-20} y={-40} width={40} height={37} r={4} color={PALETTE.woodDark} />
                  <RoundedRect x={-18} y={-38} width={36} height={32} r={3} color={PALETTE.copper} />
                  {[-34,-25,-16].map(top => <Rect key={top} x={-16} y={top} width={32} height={7} color={PALETTE.stoneFloor} />)}
                  <Rect x={-4} y={-38} width={8} height={32} color={PALETTE.woodDark} />
                  <Circle cx={0} cy={-22} r={10} color={PALETTE.cini} />
                  <Rect x={-6} y={-23.5} width={12} height={3} color={PALETTE.cream} />
                  <Rect x={-1.5} y={-28} width={3} height={12} color={PALETTE.cream} />
                </Group>
              ) : img && entry ? (
                <StaticSprite image={img} entry={entry} x={0} y={-3} scale={item.unlocked ? 0.85 : 0.68} />
              ) : (
                <RoundedRect x={-16} y={-34} width={32} height={26} r={5} color={item.unlocked ? theme.dishColors[item.slotIndex] : PALETTE.drapeFold} />
              )}
            </Group>
          );
        })}
        {item.maxed && masteryStarPath ? (
          <Group transform={[{ translateX: x + 67 }, { translateY: y - 43 }]}>
            <Circle cx={0} cy={0} r={6} color={PALETTE.woodDark} />
            <Path path={masteryStarPath} color={PALETTE.sesame} />
          </Group>
        ) : null}
      </Group>
    );
  };

  const renderActorLayers = (
    role: ActorRole,
    stableId: string,
    x: number,
    y: number,
    scale: number,
    clip: string,
    dir: FacingDir,
    elapsedSec: number,
    bodyImage: SkImage,
    layerImages: Record<ClothingSlot, SkImage | null>,
    tintColor: string | null,
  ) => {
    const layers = resolveActorLayeredFrames(
      manifest,
      role,
      clip,
      dir,
      elapsedSec,
      scene.equipped,
    );
    return layers.map((layer) => {
      const img = layer.slot === 'body' ? bodyImage : layerImages[layer.slot];
      if (!img) return null;
      return (
        <AtlasSprite
          key={layer.slot === 'body' ? `${stableId}_body` : `${stableId}_${layer.slot}`}
          scale={scale}
          image={img}
          entry={layer.entry}
          frame={layer.frame}
          x={x}
          y={y}
          tintColor={layer.slot === 'body' ? tintColor : undefined}
        />
      );
    });
  };

  const renderChef = (item: ChefDrawItem) => {
    const entry = manifest.atlases.chef;
    const tint = HIRE_ORDER_TINTS[Math.max(0, item.hireOrder - 1) % HIRE_ORDER_TINTS.length];
    const eq = scene.equipped;

    if (images.chef && entry && item.frame) {
      return (
        <Group key={item.stableId}>
          {renderActorLayers(
            'chef',
            item.stableId,
            item.x,
            item.y,
            CHEF_SCALE,
            item.clip,
            item.dir,
            item.elapsedSec,
            images.chef,
            {
              shoes: images.chefShoes,
              apron: images.chefApron,
              hat: images.chefHat,
            },
            tint,
          )}
        </Group>
      );
    }

    return (
      <Group key={item.stableId}>
        <FallbackHuman
          x={item.x}
          y={item.y}
          dir={item.dir}
          bodyColor={tint ?? '#F7F3EB'}
          apronColor={eq.apron ? CLOTHING_SET_COLORS[eq.apron] : '#FFFFFF'}
          hatColor={eq.hat ? CLOTHING_SET_COLORS[eq.hat] : '#FFFFFF'}
          shoeColor={eq.shoes ? CLOTHING_SET_COLORS[eq.shoes] : PALETTE.ink}
          borderAccent={theme.borderAccent}
          cooking={item.clip === 'cook'}
        />
      </Group>
    );
  };

  const renderCounterFront = (x: number, y: number) => {
    if (scene.restaurantSize === 2) {
      return (
        <Group key="street_cart">
          <RoundedRect x={x-144} y={y-18} width={288} height={36} r={7} color={PALETTE.woodDark} />
          <RoundedRect x={x-140} y={y-14} width={280} height={28} r={5} color={theme.borderAccent} />
          {[-112,112].map(dx => (
            <Group key={dx}>
              <Circle cx={x+dx} cy={y+15} r={14} color={PALETTE.ink} />
              <Circle cx={x+dx} cy={y+15} r={10} color={PALETTE.woodWarm} />
              <Circle cx={x+dx} cy={y+15} r={5} color={PALETTE.sesame} />
            </Group>
          ))}
          {Array.from({length: 19}, (_, i) => (
            <RoundedRect key={i} x={x-142.5+i*15} y={y-5} width={15} height={14} r={4}
              color={i%2 ? PALETTE.cream : theme.hoodAccent} />
          ))}
          <RoundedRect x={x-150} y={y-27} width={300} height={22} r={6} color={PALETTE.cream} />
        </Group>
      );
    }
    if (scene.restaurantSize !== 5) {
      const deluxe = scene.restaurantSize === 6;
      return (
        <Group key="venue_counter">
          <RoundedRect x={10} y={y-19} width={355} height={37} r={10} color="#2F181544" />
          <RoundedRect x={12} y={y-20} width={351} height={32} r={9} color={venue.wood} />
          {Array.from({length: 12}, (_, i) => (
            <RoundedRect key={i} x={17+i*28.5} y={y-4} width={25} height={13} r={2}
              color={deluxe ? '#446070' : venue.accent} />
          ))}
          <RoundedRect x={7} y={y-30} width={361} height={29} r={9} color={deluxe ? '#DDA94C' : venue.wood} />
          <RoundedRect x={7} y={y-31} width={361} height={25} r={8} color={venue.top} />
          <RoundedRect x={13} y={y-30} width={349} height={3} r={1} color="#FFFFFF99" />
          {deluxe && <Rect x={16} y={y+6} width={343} height={2} color={venue.cloth} />}
        </Group>
      );
    }
    const entry = manifest.atlases['prop.counter_front'];
    if (images.counterFront && entry) {
      return (
        <Group key="counter_front">
          <RoundedRect x={x - 143} y={y - 8} width={286} height={17} r={8} color="#42261542" />
          <StaticSprite image={images.counterFront} entry={entry} x={x} y={y} scale={1.22} />
        </Group>
      );
    }
    const left = x - COUNTER_WIDTH / 2;
    return (
      <Group key="counter_front">
        <RoundedRect x={left} y={y - 26} width={COUNTER_WIDTH} height={26} r={6} color={PALETTE.woodWarm} />
        <Rect x={left + 4} y={y - 26} width={COUNTER_WIDTH - 8} height={6} color={PALETTE.cream} opacity={0.85} />
        <Rect x={left + 6} y={y - 10} width={COUNTER_WIDTH - 12} height={4} color={theme.borderAccent} opacity={0.8} />
        <RoundedRect
          x={left}
          y={y - 26}
          width={COUNTER_WIDTH}
          height={26}
          r={6}
          style="stroke"
          strokeWidth={1.5}
          color={PALETTE.woodDark}
        />
      </Group>
    );
  };

  // 102 P0.2: the dish lives on the station surface; progress is the ring above the station.
  const renderCookingDish = (item: CookingDishDrawItem) => (
    <Group key={item.stableId}>
      <DishNode
        x={item.x}
        y={item.y}
        size={item.size * (0.7 + 0.3 * item.progress)}
        recipeSlot={item.recipeSlot}
        theme={theme}
        image={images.dishes[item.recipeSlot]}
        entry={manifest.atlases[`dish.${cc}.${item.recipeSlot}`]}
        isPerfect={item.isPerfect}
      />
    </Group>
  );

  const renderPlateFlight = (item: PlateFlightDrawItem) => (
    <Group key={item.stableId}>
      <DishNode
        x={item.x}
        y={item.y}
        size={19}
        recipeSlot={item.recipeSlot}
        theme={theme}
        image={images.dishes[item.recipeSlot]}
        entry={manifest.atlases[`dish.${cc}.${item.recipeSlot}`]}
        isPerfect={item.isPerfect}
      />
    </Group>
  );

  const renderStationRing = (ring: StationRingItem) => {
    const arcRect = rect(ring.x - ring.r, ring.y - ring.r, ring.r * 2, ring.r * 2);
    const sweep = Math.max(0, Math.min(1, ring.progress)) * 360;
    const stroke = ring.r > 7 ? 3.2 : 2.4;
    const arc =
      sweep > 0.5
        ? Skia.PathBuilder.Make().addArc(arcRect, -90, sweep >= 359.5 ? 359.5 : sweep).build()
        : null;
    return (
      <Group key={ring.id}>
        <Circle cx={ring.x} cy={ring.y} r={ring.r + stroke * 0.5 + 0.8} color={PALETTE.ink} opacity={0.28} />
        <Circle cx={ring.x} cy={ring.y} r={ring.r} style="stroke" strokeWidth={stroke} color={PALETTE.cream} opacity={0.9} />
        {arc ? (
          <Path path={arc} style="stroke" strokeWidth={stroke} strokeCap="round" color={PALETTE.sesame} />
        ) : null}
      </Group>
    );
  };

  const renderShelfBase = (x: number, y: number) => {
    if (scene.restaurantSize !== 5) return null;
    const entry = manifest.atlases['prop.shelf'];
    if (images.shelf && entry) {
      return <StaticSprite key="shelf_base" scale={1.22} image={images.shelf} entry={entry} x={x} y={y} />;
    }
    const w = 290;
    return (
      <Group key="shelf_base">
        <RoundedRect x={x - w / 2} y={y - 16} width={w} height={14} r={4} color={PALETTE.cream} />
        <RoundedRect
          x={x - w / 2}
          y={y - 16}
          width={w}
          height={14}
          r={4}
          style="stroke"
          strokeWidth={1.3}
          color={theme.hoodAccent}
        />
      </Group>
    );
  };

  const renderShelfPlate = (item: ShelfPlateDrawItem) => (
    <Group key={item.stableId}>
      <DishNode
        x={item.x}
        y={item.y}
        size={19}
        recipeSlot={item.recipeSlot}
        theme={theme}
        image={images.dishes[item.recipeSlot]}
        entry={manifest.atlases[`dish.${cc}.${item.recipeSlot}`]}
        isPerfect={item.isPerfect}
      />
    </Group>
  );

  const renderChair = (item: ChairDrawItem) => {
    if (scene.restaurantSize !== 5) {
      const x = item.x;
      const y = item.y + (item.isFront ? 3 : 0);
      const r = scene.restaurantSize === 4 ? 12 : 5;
      return (
        <Group key={item.stableId}>
          <Oval x={x-17} y={y-6} width={34} height={10} color="#44241644" />
          <RoundedRect x={x-14} y={y-14} width={28} height={14} r={r} color={venue.wood} />
          <RoundedRect x={x-13} y={y-16} width={26} height={12} r={r} color={venue.accent} />
          <RoundedRect x={x-10} y={y-14} width={20} height={3} r={1} color="#FFFFFF55" />
        </Group>
      );
    }
    const img = item.isFront ? images.chairFront : images.chairBack;
    const entry = manifest.atlases[item.isFront ? 'prop.chair_front' : 'prop.chair_back'];
    if (img && entry) {
      return <StaticSprite key={item.stableId} image={img} entry={entry} x={item.x} y={item.y} />;
    }
    return (
      <Group key={item.stableId}>
        {/* Built-in chair contact shadow (79: seated guests rely on chair shadow alone) */}
        <Oval
          x={item.x - 13}
          y={item.y - 4}
          width={26}
          height={10}
          color={PALETTE.shadow}
          opacity={PALETTE.shadowOpacity}
        />
        {item.isFront ? (
          /* Front chair backrest occluding front guest's lower back */
          <>
            <RoundedRect x={item.x - 11} y={item.y - 22} width={22} height={18} r={4} color={PALETTE.woodWarm} />
            <RoundedRect
              x={item.x - 11}
              y={item.y - 22}
              width={22}
              height={18}
              r={4}
              style="stroke"
              strokeWidth={1.3}
              color={PALETTE.woodDark}
            />
          </>
        ) : (
          /* Back chair behind back guest */
          <>
            <RoundedRect x={item.x - 11} y={item.y - 26} width={22} height={22} r={4} color={PALETTE.woodDark} />
            <RoundedRect x={item.x - 10} y={item.y - 12} width={20} height={8} r={3} color={PALETTE.woodWarm} />
          </>
        )}
      </Group>
    );
  };

  const renderSeatedGuest = (item: SeatedGuestDrawItem) => {
    const resolved = resolveCustomerAtlasEntry(manifest, item.variant, false);
    const guestImage =
      item.variant === 'customer_2' ? (images.customer2 ?? images.customer) : images.customer;
    if (guestImage && resolved && item.frame) {
      return (
        <AtlasSprite
          key={item.stableId}
          image={guestImage}
          scale={SEATED_CUSTOMER_SCALE}
          entry={resolved.entry}
          frame={item.frame}
          x={item.x}
          y={item.y}
        />
      );
    }
    const outfit = CUSTOMER_OUTFIT_COLORS[item.outfitVariant % CUSTOMER_OUTFIT_COLORS.length];
    return (
      <Group key={item.stableId}>
        <FallbackHuman
          x={item.x}
          y={item.y}
          dir={item.dir}
          bodyColor={outfit}
          apronColor={outfit}
          borderAccent={theme.borderAccent}
          variant={item.variant}
          seated
        />
      </Group>
    );
  };

  const renderWalkingGuest = (item: WalkingGuestDrawItem) => {
    const resolved = resolveCustomerAtlasEntry(manifest, item.variant, true);
    let spriteImage: SkImage | null = null;
    let spriteEntry: AtlasEntry | undefined;
    let spriteClip: 'walk' | 'sit' = resolved?.clipName ?? item.clipName;

    if (resolved) {
      if (resolved.atlasKey === 'customer.walk') {
        if (images.customerWalk) {
          spriteImage = images.customerWalk;
          spriteEntry = resolved.entry;
          spriteClip = resolved.clipName;
        } else if (images.customer) {
          const seated = resolveCustomerAtlasEntry(manifest, item.variant, false);
          if (seated) {
            spriteImage = images.customer;
            spriteEntry = seated.entry;
            spriteClip = 'sit';
          }
        }
      } else if (resolved.atlasKey === 'customer_2.walk') {
        if (images.customer2Walk) {
          spriteImage = images.customer2Walk;
          spriteEntry = resolved.entry;
          spriteClip = resolved.clipName;
        } else {
          const fallbackSeatedImg = images.customer2 ?? images.customer;
          if (fallbackSeatedImg) {
            const seated = resolveCustomerAtlasEntry(
              manifest,
              images.customer2 ? item.variant : 'customer',
              false,
            );
            if (seated) {
              spriteImage = fallbackSeatedImg;
              spriteEntry = seated.entry;
              spriteClip = 'sit';
            }
          }
        }
      } else {
        const seatedImg =
          resolved.atlasKey === 'customer_2'
            ? (images.customer2 ?? images.customer)
            : images.customer;
        if (seatedImg) {
          spriteImage = seatedImg;
          spriteEntry = resolved.entry;
          spriteClip = resolved.clipName;
        }
      }
    }

    if (spriteImage && spriteEntry) {
      const frame = resolveAtlasFrame(spriteEntry, spriteClip, item.dir, item.animSec);
      return (
        <AtlasSprite
          key={item.stableId}
          image={spriteImage}
          scale={spriteClip === 'sit' ? SEATED_CUSTOMER_SCALE : WAITER_SCALE}
          entry={spriteEntry}
          frame={frame}
          x={item.x}
          y={item.y}
        />
      );
    }

    const outfit =
      CUSTOMER_OUTFIT_COLORS[Math.abs(item.customerSeed) % CUSTOMER_OUTFIT_COLORS.length];
    return (
      <Group key={item.stableId}>
        <FallbackHuman
          x={item.x}
          y={item.y}
          dir={item.dir}
          bodyColor={outfit}
          apronColor={outfit}
          borderAccent={theme.borderAccent}
          variant={item.variant}
        />
      </Group>
    );
  };

  const renderTable = (item: TableDrawItem) => {
    if (scene.restaurantSize !== 5) {
      const {x,y} = item;
      const r = venue.radius;
      const picnic = scene.restaurantSize === 2;
      const deluxe = scene.restaurantSize === 6;
      return (
        <Group key={item.stableId} transform={[{translateX:x},{translateY:y}]}>
              <Oval x={-38} y={-1} width={78} height={21} color="#45271840" />
              {[-27,21].map(dx => <RoundedRect key={dx} x={dx} y={-8} width={6} height={24} r={2} color={venue.wood} />)}
              <RoundedRect x={-40} y={-27} width={80} height={40} r={r} color={venue.wood} />
              <RoundedRect x={-40} y={-33} width={80} height={40} r={r} color={venue.top} />
              <RoundedRect x={-38} y={-31} width={76} height={36} r={r} color={deluxe ? venue.cloth : '#FFFFFF77'}
                style="stroke" strokeWidth={1.6} />
              {picnic && [-23,-13,-3].map(dy => <Rect key={dy} x={-40} y={dy} width={80} height={1.5} color="#AE5F33" />)}
              <Rect x={-8} y={-33} width={16} height={42} color={venue.accent} />
              <Circle cx={0} cy={-12} r={5} color={venue.cloth} />
              <Circle cx={0} cy={-14} r={3} color={theme.borderAccent} />
        </Group>
      );
    }
    const img = images.table;
    const entry = manifest.atlases['prop.table'];
    if (img && entry) {
      return <StaticSprite key={item.stableId} image={img} entry={entry} x={item.x} y={item.y + 5} scale={1.32} />;
    }
    const def = TABLES_V3[item.tableIndex];
    const w = def.width;
    const h = def.height;
    return (
      <Group key={item.stableId}>
        {/* Fixed table contact shadow */}
        <Oval
          x={item.x - w / 2 + 4}
          y={item.y + 4}
          width={w - 8}
          height={16}
          color={PALETTE.shadow}
          opacity={PALETTE.shadowOpacity}
        />
            {/* Table body/pedestal */}
            <RoundedRect x={item.x - w / 2 + 8} y={item.y - 2} width={w - 16} height={18} r={4} color={PALETTE.woodDark} />
            {/* Tabletop */}
            <RoundedRect x={item.x - w / 2} y={item.y - h / 2 - 4} width={w} height={h - 4} r={8} color={PALETTE.woodWarm} />
            {/* Subtle cloth runner */}
            <RoundedRect
              x={item.x - w / 2 + 12}
              y={item.y - h / 2 - 2}
              width={w - 24}
              height={h - 8}
              r={4}
              color={PALETTE.cream}
              opacity={0.75}
            />
            <RoundedRect
              x={item.x - w / 2}
              y={item.y - h / 2 - 4}
              width={w}
              height={h - 4}
              r={8}
              style="stroke"
              strokeWidth={1.5}
              color={PALETTE.woodDark}
            />
      </Group>
    );
  };

  const renderTablePlate = (item: TablePlateDrawItem) => (
    <Group key={item.stableId}>
      <DishNode
        x={item.x}
        y={item.y}
        size={28}
        recipeSlot={item.recipeSlot}
        theme={theme}
        image={images.dishes[item.recipeSlot]}
        entry={manifest.atlases[`dish.${cc}.${item.recipeSlot}`]}
        isPerfect={item.isPerfect}
      />
    </Group>
  );

  const renderWaiter = (item: WaiterDrawItem) => {
    const entry = manifest.atlases.waiter;
    const tint = HIRE_ORDER_TINTS[Math.max(0, item.hireOrder - 1) % HIRE_ORDER_TINTS.length];
    const eq = scene.equipped;

    const dishOverlay =
      item.carryingRecipeSlot !== null && item.trayPt ? (
        <DishNode
          x={item.trayPt.x}
          y={item.trayPt.y}
          size={18}
          recipeSlot={item.carryingRecipeSlot}
          theme={theme}
          image={images.dishes[item.carryingRecipeSlot]}
          entry={manifest.atlases[`dish.${cc}.${item.carryingRecipeSlot}`]}
          isPerfect={item.carryingIsPerfect}
        />
      ) : null;

    if (images.waiter && entry && item.frame) {
      return (
        <Group key={item.stableId}>
          {renderActorLayers(
            'waiter',
            item.stableId,
            item.x,
            item.y,
            WAITER_SCALE,
            item.clip,
            item.dir,
            item.elapsedSec,
            images.waiter,
            {
              shoes: images.waiterShoes,
              apron: images.waiterApron,
              hat: images.waiterHat,
            },
            tint,
          )}
          {dishOverlay}
        </Group>
      );
    }

    return (
      <Group key={item.stableId}>
        <FallbackHuman
          x={item.x}
          y={item.y}
          dir={item.dir}
          bodyColor={tint ?? PALETTE.waiterVest}
          apronColor={eq.apron ? CLOTHING_SET_COLORS[eq.apron] : PALETTE.cream}
          hatColor={eq.hat ? CLOTHING_SET_COLORS[eq.hat] : null}
          shoeColor={eq.shoes ? CLOTHING_SET_COLORS[eq.shoes] : PALETTE.ink}
          borderAccent={theme.borderAccent}
        />
        {dishOverlay}
      </Group>
    );
  };

  const renderPet = (item: PetDrawItem) => {
    const entry = manifest.atlases[`pet.${item.petId}`];
    if (images.pet && entry && item.frame) {
      return (
        <AtlasSprite
          key={item.stableId}
          image={images.pet}
          entry={entry}
          frame={item.frame}
          x={item.x}
          y={item.y}
        />
      );
    }
    return (
      <Group key={item.stableId}>
        <FallbackPet x={item.x} y={item.y} dir={item.dir} petId={item.petId} />
      </Group>
    );
  };

  const renderOfferer = (item: OffererDrawItem) => {
    const entry = manifest.atlases.offerer;
    if (images.offerer && entry && item.frame) {
      return (
        <AtlasSprite
          key={item.stableId}
          image={images.offerer}
          entry={entry}
          frame={item.frame}
          x={item.x}
          y={item.y}
        />
      );
    }
    return (
      <Group key={item.stableId}>
        <FallbackHuman
          x={item.x}
          y={item.y}
          dir={item.dir}
          bodyColor={PALETTE.copper}
          striped
          hatColor={PALETTE.sesame}
          borderAccent={PALETTE.ink}
        />
      </Group>
    );
  };

  const hasFeedbackOverlay =
    scene.deliveryPopups.length > 0 || scene.standMilestones.length > 0;
  const badgeBoxW = 108;

  return (
    <View style={{ width, height }} pointerEvents="none">
      <Canvas style={{ width, height }} pointerEvents="none">
        <StaticRoomBackdrop
          restaurantSize={scene.restaurantSize}
          width={width}
          height={height}
          vp={vp}
          theme={theme}
          bgImage={images.bg}
          bgEntry={bgEntry}
        />

        <Group transform={worldTransform}>
          {/* 2. Batched ground shadows for mobile actors only (single Path draw call) */}
          {shadowsPath ? <Path path={shadowsPath} color={SHADOW_BATCH_COLOR} /> : null}

          {/* 3. Unified Y-sorted draw pass */}
          {scene.drawList.map(renderDrawItem)}

          {/* 3b. Station progress rings above chef caps (canvas ignores touches; the stand target stays tappable) */}
          {scene.stationRings.map(renderStationRing)}

          {/* 4. World-space delivery cash flight & stand milestone rings above scene */}
          {scene.deliveryPopups.map((p) => {
            if (!p.fliesToCash) return null;
            const dx = p.startPt.x - p.x;
            const dy = p.startPt.y - p.y;
            const dist = Math.hypot(dx, dy);
            const trailLen = !effectiveReducedMotion && dist > 1 ? Math.min(8, dist * 0.35) : 0;
            const tx = dist > 1 ? (dx / dist) * trailLen : 0;
            const ty = dist > 1 ? (dy / dist) * trailLen : 0;
            return (
              <Group key={`flight_${p.deliveryId}`}>
                {trailLen > 0 ? (
                  <Circle
                    cx={p.x + tx}
                    cy={p.y + ty}
                    r={3.2}
                    color={PALETTE.sesame}
                    opacity={p.opacity * 0.42}
                  />
                ) : null}
                <Circle
                  cx={p.x}
                  cy={p.y}
                  r={7.5}
                  color={PALETTE.sesame}
                  opacity={p.opacity * 0.95}
                />
                <Circle
                  cx={p.x}
                  cy={p.y}
                  r={7.5}
                  style="stroke"
                  strokeWidth={1.2}
                  color={PALETTE.ink}
                  opacity={p.opacity * 0.45}
                />
                <Circle
                  cx={p.x - 1.8}
                  cy={p.y - 1.8}
                  r={3.2}
                  color={PALETTE.cream}
                  opacity={p.opacity * 0.85}
                />
              </Group>
            );
          })}

          {scene.standMilestones.map((m) => {
            const slotLayout = RECIPE_SLOTS_V3[m.slotIndex] ?? RECIPE_SLOTS_V3[0];
            const cx = slotLayout.x;
            const cy = slotLayout.y - 22;
            const ringR = effectiveReducedMotion ? 26 : 22 + m.progress * 8;
            const ringColor = m.threshold === 25 ? PALETTE.sesame : PALETTE.copper;
            return (
              <Group key={`ring_${m.id}`}>
                <Circle
                  cx={cx}
                  cy={cy}
                  r={ringR}
                  style="stroke"
                  strokeWidth={2.5}
                  color={ringColor}
                  opacity={m.opacity * 0.85}
                />
                {m.threshold === 25 ? (
                  <Circle
                    cx={cx}
                    cy={cy}
                    r={ringR - 3}
                    style="stroke"
                    strokeWidth={1.2}
                    color={PALETTE.cream}
                    opacity={m.opacity * 0.8}
                  />
                ) : null}
              </Group>
            );
          })}
        </Group>
      </Canvas>

      {hasFeedbackOverlay ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {scene.deliveryPopups.map((p) => {
            const pt = worldToScreenV3(vp, { x: p.x, y: p.y });
            const maxLeft = Math.max(4, width - badgeBoxW - 4);
            const left = Math.max(4, Math.min(maxLeft, pt.x - badgeBoxW / 2));
            const maxTop = Math.max(4, height - 28);
            const top = Math.max(4, Math.min(maxTop, pt.y - (p.fliesToCash ? 30 : 14)));
            const label = p.isPerfect
              ? `+${formatCurrency(p.amount)} ★`
              : `+${formatCurrency(p.amount)}`;
            return (
              <View
                key={`popup_${p.deliveryId}`}
                style={[styles.feedbackAnchor, { left, top, width: badgeBoxW, opacity: p.opacity }]}
              >
                <View
                  style={[
                    styles.feedbackBadge,
                    p.isPerfect ? styles.perfectBadgeBorder : styles.defaultBadgeBorder,
                  ]}
                >
                  <Text style={styles.feedbackText} numberOfLines={1}>
                    {label}
                  </Text>
                </View>
              </View>
            );
          })}

          {scene.standMilestones.map((m) => {
            const pt = worldToScreenV3(vp, { x: m.x, y: m.y });
            const maxLeft = Math.max(4, width - badgeBoxW - 4);
            const left = Math.max(4, Math.min(maxLeft, pt.x - badgeBoxW / 2));
            const maxTop = Math.max(4, height - 26);
            const top = Math.max(4, Math.min(maxTop, pt.y - 12));
            const label = m.threshold === 25 ? 'Ustalık 25' : 'Sev. 10';
            return (
              <View
                key={`milestone_${m.id}`}
                style={[styles.feedbackAnchor, { left, top, width: badgeBoxW, opacity: m.opacity }]}
              >
                <View
                  style={[
                    styles.feedbackBadge,
                    m.threshold === 25 ? styles.perfectBadgeBorder : styles.copperBadgeBorder,
                  ]}
                >
                  <Text style={styles.feedbackText} numberOfLines={1}>
                    {label}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  feedbackAnchor: {
    position: 'absolute',
    alignItems: 'center',
  },
  feedbackBadge: {
    backgroundColor: PALETTE.cream,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9,
  },
  defaultBadgeBorder: {
    borderWidth: 1,
    borderColor: 'rgba(53, 27, 25, 0.35)',
  },
  copperBadgeBorder: {
    borderWidth: 1.8,
    borderColor: PALETTE.copper,
  },
  perfectBadgeBorder: {
    borderWidth: 1.8,
    borderColor: PALETTE.sesame,
  },
  feedbackText: {
    color: PALETTE.ink,
    fontSize: 11.5,
    fontWeight: '800',
  },
});
