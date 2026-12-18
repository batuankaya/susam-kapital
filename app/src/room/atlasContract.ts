/**
 * Frozen Atlas Contract v1 (79_astra_3d_karar.md §Dondurulmuş atlas sözleşmesi · v1).
 *
 * Neon-5 publishes `app/assets/tur3/manifest.json` and `app/assets/tur3/sources.ts`
 * matching these exact shapes. Until those land, this module provides the complete
 * v1 contract types, pure frame/anchor math, memory budget checker (64 MiB limit),
 * and a local placeholder manifest so Neon-2 can build, render, and test immediately.
 */

export type FacingDir4 = 'SE' | 'NE' | 'NW' | 'SW';
export type FacingDir8 = 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'N' | 'NE';
export type FacingDir = FacingDir8;

export const FACING_DIRS_8: readonly FacingDir[] = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
export const FACING_DIRS_4: readonly FacingDir4[] = ['SE', 'NE', 'NW', 'SW'];
export const FACING_DIRS: readonly FacingDir4[] = FACING_DIRS_4;

export interface AtlasClipDef {
  row: number;
  colStart?: number;
  frames: number;
  fps: number;
  loop: boolean;
}

/** Cell-local anchor pixel coordinates [x, y], or null for empty/unused frames. */
export type AnchorPoint = readonly [number, number] | null;

export interface AtlasEntry {
  /** Path relative to app/assets/tur3/ root (no density suffix). */
  file: string;
  /** [cellWidthPx, cellHeightPx] in PNG pixels. */
  cell: readonly [number, number];
  /** [footX, footY] in cell pixels from top-left. */
  foot: readonly [number, number];
  /** Pixels per logical world unit (2 for @2x). */
  density: number;
  /** Row direction ordering. Statics use ['SE']. */
  dirs: readonly FacingDir[];
  /** Animation clips keyed by clip name (e.g. 'idle', 'walk', 'carry', 'cook', 'still'). */
  clips: Readonly<Record<string, AtlasClipDef>>;
  /**
   * Optional per-frame anchors. Index = row * sheetCols + col.
   * Mandatory: 'tray' for waiter carry, 'hand' for chef cook.
   */
  anchors?: Readonly<Record<string, readonly AnchorPoint[]>>;
  /** Optional explicit sheet columns count; inferred from image width / cell[0] or max clip frames when omitted. */
  cols?: number;
}

export interface AtlasManifestV1 {
  version: 1;
  atlases: Readonly<Record<string, AtlasEntry>>;
}

/** Static require() map from manifest `file` key to Metro asset module ID. */
export type AtlasSourceMap = Readonly<Record<string, number>>;

export type ActorRole = 'chef' | 'waiter';
export type ClothingSlot = 'hat' | 'apron' | 'shoes';
export type ClothingSetId = 'susam' | 'lale' | 'bogaz';
export type PetId = 'serce' | 'tekir' | 'marti';
export type CustomerVariantId = 'customer' | 'customer_2';
export type CustomerWalkAtlasKey = 'customer.walk' | 'customer_2.walk';

export const CUSTOMER_VARIANTS: readonly CustomerVariantId[] = ['customer', 'customer_2'] as const;
export const CUSTOMER_WALK_ATLAS_KEYS: readonly CustomerWalkAtlasKey[] = [
  'customer.walk',
  'customer_2.walk',
] as const;

/** FNV-1a 32-bit unsigned hash for deterministic customer variant selection. */
export function hashStableString(input: string): number {
  'worklet';
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministically pick between `'customer'` and `'customer_2'` from seed, orderId, or seatId. */
export function selectCustomerVariant(
  customerSeed?: number | null,
  orderId?: string | null,
  seatId?: number,
): CustomerVariantId {
  'worklet';
  if (typeof customerSeed === 'number' && Number.isFinite(customerSeed)) {
    return Math.abs(Math.trunc(customerSeed)) % 2 === 1 ? 'customer_2' : 'customer';
  }
  if (typeof orderId === 'string' && orderId.length > 0) {
    return hashStableString(orderId) % 2 === 1 ? 'customer_2' : 'customer';
  }
  if (typeof seatId === 'number' && Number.isFinite(seatId)) {
    return Math.abs(Math.trunc(seatId)) % 2 === 1 ? 'customer_2' : 'customer';
  }
  return 'customer';
}

/** Map a customer variant to its dedicated walk atlas key. */
export function customerWalkAtlasKey(variant: CustomerVariantId): CustomerWalkAtlasKey {
  'worklet';
  return variant === 'customer_2' ? 'customer_2.walk' : 'customer.walk';
}

export interface ResolvedCustomerAtlasEntry {
  atlasKey: string;
  entry: AtlasEntry;
  clipName: 'walk' | 'sit';
  usedWalkFallback: boolean;
}

/**
 * Resolve a customer's atlas entry and clip for walking vs seated state.
 * Falls back gracefully to the seated variant (or `'customer'`) when walk atlases are absent.
 */
export function resolveCustomerAtlasEntry(
  manifest: AtlasManifestV1,
  variant: CustomerVariantId,
  walking: boolean,
): ResolvedCustomerAtlasEntry | null {
  'worklet';
  const atlases = manifest.atlases;
  if (walking) {
    const walkKey = customerWalkAtlasKey(variant);
    const walkEntry = atlases[walkKey];
    if (walkEntry) {
      return {
        atlasKey: walkKey,
        entry: walkEntry,
        clipName: 'walk',
        usedWalkFallback: false,
      };
    }
  }

  const seatedKey = atlases[variant] ? variant : 'customer';
  const seatedEntry = atlases[seatedKey];
  if (!seatedEntry) {
    return null;
  }
  return {
    atlasKey: seatedKey,
    entry: seatedEntry,
    clipName: 'sit',
    usedWalkFallback: walking,
  };
}

/** Clothing layer draw order over the base character sprite. */
export const CLOTHING_DRAW_ORDER: readonly ClothingSlot[] = ['shoes', 'apron', 'hat'];

/** Canonical v1 clothing atlas key: `rol.yuva.parça` (e.g. `waiter.apron.lale`). */
export function clothingAtlasKey(
  role: ActorRole,
  slot: ClothingSlot,
  piece: ClothingSetId,
): string {
  'worklet';
  return `${role}.${slot}.${piece}`;
}

/**
 * Returns true iff an atlas entry explicitly provides all 8 facing directions.
 * Used to keep legacy 4-dir manifests on 4-dir vector mapping until verified 8-dir assets land.
 */
export function hasEightDirAtlas(entry: AtlasEntry | undefined): boolean {
  'worklet';
  if (!entry) return false;
  for (let i = 0; i < FACING_DIRS_8.length; i++) {
    let found = false;
    for (let j = 0; j < entry.dirs.length; j++) {
      if (entry.dirs[j] === FACING_DIRS_8[i]) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

/**
 * Legacy 4-direction quadrant mapping (screen quadrants: SE, NE, NW, SW).
 */
export function vectorToDir4(dx: number, dy: number, fallback: FacingDir = 'SE'): FacingDir {
  'worklet';
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4)) {
    return fallback;
  }
  if (dx >= 0 && dy >= 0) return 'SE';
  if (dx >= 0 && dy < 0) return 'NE';
  if (dx < 0 && dy < 0) return 'NW';
  return 'SW';
}

/**
 * Convert a 2D movement vector (world space, +x right, +y down) into one of the
 * 8 facing directions without mirroring. 22.5° boundaries break ties clockwise.
 */
export function vectorToDir8(dx: number, dy: number, fallback: FacingDir = 'SE'): FacingDir {
  'worklet';
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6)) {
    return fallback;
  }
  const twoPi = Math.PI * 2;
  const norm = ((Math.atan2(dy, dx) % twoPi) + twoPi) % twoPi;
  const idx = Math.floor((norm + Math.PI / 8) / (Math.PI / 4) + 1e-12) % 8;
  return FACING_DIRS_8[idx];
}

/**
 * Convert a 2D movement vector into an 8-dir or 4-dir facing direction.
 */
export function vectorToDir(
  dx: number,
  dy: number,
  fallback: FacingDir = 'SE',
  mode: '8' | '4' = '8',
): FacingDir {
  'worklet';
  return mode === '4' ? vectorToDir4(dx, dy, fallback) : vectorToDir8(dx, dy, fallback);
}

/**
 * Resolve the row offset index for `dir` within `dirs`.
 * Falls back to the angularly nearest direction (clockwise tie-break) when `dir` is absent.
 */
export function resolveDirIndex(dirs: readonly FacingDir[], dir: FacingDir): number {
  'worklet';
  if (dirs.length <= 1) return 0;
  for (let i = 0; i < dirs.length; i++) {
    if (dirs[i] === dir) return i;
  }

  let targetIdx = -1;
  for (let i = 0; i < FACING_DIRS_8.length; i++) {
    if (FACING_DIRS_8[i] === dir) {
      targetIdx = i;
      break;
    }
  }
  if (targetIdx < 0) return 0;

  let bestIdx = 0;
  let bestDist = 999;
  let bestCw = 999;
  for (let i = 0; i < dirs.length; i++) {
    let candIdx = -1;
    for (let j = 0; j < FACING_DIRS_8.length; j++) {
      if (FACING_DIRS_8[j] === dirs[i]) {
        candIdx = j;
        break;
      }
    }
    if (candIdx < 0) continue;
    const cw = (((candIdx - targetIdx) % 8) + 8) % 8;
    const dist = Math.min(cw, 8 - cw);
    if (dist < bestDist || (dist === bestDist && cw < bestCw)) {
      bestDist = dist;
      bestCw = cw;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export interface ResolvedAtlasFrame {
  row: number;
  col: number;
  srcX: number;
  srcY: number;
  srcW: number;
  srcH: number;
  /** Logical world width = cell[0] / density. */
  worldW: number;
  /** Logical world height = cell[1] / density. */
  worldH: number;
  /** Foot offset from top-left in logical world units. */
  footWorldX: number;
  footWorldY: number;
  /** Flat frame index into anchor arrays: row * sheetCols + col. */
  anchorIndex: number;
  sheetCols: number;
}

/** Compute sheet column count from decoded image width, explicit entry.cols, or max clip span. */
export function inferSheetCols(entry: AtlasEntry, imageWidthPx?: number): number {
  'worklet';
  if (imageWidthPx !== undefined && imageWidthPx > 0 && entry.cell[0] > 0) {
    return Math.max(1, Math.floor(imageWidthPx / entry.cell[0]));
  }
  if (entry.cols !== undefined && entry.cols > 0) {
    return Math.floor(entry.cols);
  }
  let maxCols = 1;
  const clipKeys = Object.keys(entry.clips);
  for (let i = 0; i < clipKeys.length; i++) {
    const clip = entry.clips[clipKeys[i]];
    const start = clip.colStart !== undefined && clip.colStart > 0 ? Math.floor(clip.colStart) : 0;
    const end = start + clip.frames;
    if (end > maxCols) maxCols = end;
  }
  return maxCols;
}

/**
 * Deterministic v1 atlas frame lookup from active elapsed seconds.
 * - row = clip.row + resolveDirIndex(entry.dirs, dir)
 * - col = colStart + (floor(max(0, elapsedSec) * fps) % frames, or clamped if non-looping)
 */
export function resolveAtlasFrame(
  entry: AtlasEntry,
  clipName: string,
  dir: FacingDir,
  elapsedSec: number,
  imageWidthPx?: number,
): ResolvedAtlasFrame {
  'worklet';
  const clip: AtlasClipDef =
    entry.clips[clipName] ??
    entry.clips.idle ??
    entry.clips.still ??
    { row: 0, frames: 1, fps: 1, loop: false };

  const dirIdx = resolveDirIndex(entry.dirs, dir);
  const row = clip.row + dirIdx;
  const safeSec = elapsedSec > 0 && Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const rawFrame = Math.floor(safeSec * Math.max(0, clip.fps));
  const frames = Math.max(1, clip.frames);
  const colStart =
    clip.colStart !== undefined && Number.isFinite(clip.colStart) && clip.colStart >= 0
      ? Math.floor(clip.colStart)
      : 0;
  const localFrame = clip.loop ? rawFrame % frames : Math.min(frames - 1, rawFrame);
  const col = colStart + localFrame;

  const cellW = entry.cell[0];
  const cellH = entry.cell[1];
  const density = Number.isFinite(entry.density) && entry.density > 0 ? entry.density : 2;
  const sheetCols = inferSheetCols(entry, imageWidthPx);

  return {
    row,
    col,
    srcX: col * cellW,
    srcY: row * cellH,
    srcW: cellW,
    srcH: cellH,
    worldW: cellW / density,
    worldH: cellH / density,
    footWorldX: entry.foot[0] / density,
    footWorldY: entry.foot[1] / density,
    anchorIndex: row * sheetCols + col,
    sheetCols,
  };
}

export interface StrictAtlasFrameResult {
  readonly frame: ResolvedAtlasFrame;
  readonly requestedClip: string;
  readonly resolvedClip: string;
  readonly requestedDir: FacingDir;
  readonly resolvedDir: FacingDir;
  readonly usedClipFallback: boolean;
  readonly usedDirFallback: boolean;
}

/**
 * Strict atlas frame lookup that reports whether clip or direction fallback occurred.
 * Used for verifying real manifests with zero silent fallback.
 */
export function resolveAtlasFrameStrict(
  entry: AtlasEntry,
  clipName: string,
  dir: FacingDir,
  elapsedSec: number,
  imageWidthPx?: number,
): StrictAtlasFrameResult {
  'worklet';
  const hasExactClip = Object.prototype.hasOwnProperty.call(entry.clips, clipName);
  const resolvedClip = hasExactClip
    ? clipName
    : entry.clips.idle
      ? 'idle'
      : entry.clips.still
        ? 'still'
        : '__fallback__';
  const dirIdx = resolveDirIndex(entry.dirs, dir);
  const resolvedDir = entry.dirs[dirIdx] ?? dir;
  let hasExactDir = false;
  for (let i = 0; i < entry.dirs.length; i++) {
    if (entry.dirs[i] === dir) {
      hasExactDir = true;
      break;
    }
  }
  const frame = resolveAtlasFrame(entry, clipName, dir, elapsedSec, imageWidthPx);
  return {
    frame,
    requestedClip: clipName,
    resolvedClip,
    requestedDir: dir,
    resolvedDir,
    usedClipFallback: !hasExactClip,
    usedDirFallback: !hasExactDir,
  };
}

export interface ActorLayerFrame {
  readonly slot: 'body' | ClothingSlot;
  readonly atlasKey: string;
  readonly entry: AtlasEntry;
  readonly frame: ResolvedAtlasFrame;
  readonly sharedWithBody: boolean;
}

/** Returns true when two atlas entries share identical geometry, dirs, and clip timing for `clipName`. */
export function areAtlasLayoutsCompatible(
  a: AtlasEntry,
  b: AtlasEntry,
  clipName: string,
): boolean {
  'worklet';
  if (a.cell[0] !== b.cell[0] || a.cell[1] !== b.cell[1]) return false;
  if (a.foot[0] !== b.foot[0] || a.foot[1] !== b.foot[1]) return false;
  if ((a.density ?? 2) !== (b.density ?? 2)) return false;
  if (inferSheetCols(a) !== inferSheetCols(b)) return false;
  if (a.dirs.length !== b.dirs.length) return false;
  for (let i = 0; i < a.dirs.length; i++) {
    if (a.dirs[i] !== b.dirs[i]) return false;
  }
  const clipA = a.clips[clipName];
  const clipB = b.clips[clipName];
  if (!clipA || !clipB) return false;
  return (
    clipA.row === clipB.row &&
    (clipA.colStart ?? 0) === (clipB.colStart ?? 0) &&
    clipA.frames === clipB.frames &&
    clipA.fps === clipB.fps &&
    clipA.loop === clipB.loop
  );
}

/**
 * Resolve base body frame plus equipped clothing layer frames in draw order.
 * Shared between `RoomCanvasV3` and `WardrobePreview`.
 */
export function resolveActorLayeredFrames(
  manifest: AtlasManifestV1,
  role: ActorRole,
  clipName: string,
  dir: FacingDir,
  elapsedSec: number,
  equipped?: Partial<Record<ClothingSlot, ClothingSetId | null>>,
  imageWidths?: Partial<Record<string, number>>,
): readonly ActorLayerFrame[] {
  const bodyEntry = manifest.atlases[role];
  if (!bodyEntry) return [];
  const bodyFrame = resolveAtlasFrame(bodyEntry, clipName, dir, elapsedSec, imageWidths?.[role]);
  const out: ActorLayerFrame[] = [
    {
      slot: 'body',
      atlasKey: role,
      entry: bodyEntry,
      frame: bodyFrame,
      sharedWithBody: true,
    },
  ];
  for (let i = 0; i < CLOTHING_DRAW_ORDER.length; i++) {
    const slot = CLOTHING_DRAW_ORDER[i];
    const piece = equipped?.[slot] ?? null;
    if (!piece) continue;
    const atlasKey = clothingAtlasKey(role, slot, piece);
    const clothEntry = manifest.atlases[atlasKey] ?? bodyEntry;
    const sharedWithBody =
      clothEntry === bodyEntry || areAtlasLayoutsCompatible(bodyEntry, clothEntry, clipName);
    const frame = sharedWithBody
      ? bodyFrame
      : resolveAtlasFrame(clothEntry, clipName, dir, elapsedSec, imageWidths?.[atlasKey]);
    out.push({
      slot,
      atlasKey,
      entry: clothEntry,
      frame,
      sharedWithBody,
    });
  }
  return out;
}

/**
 * Resolve an anchor point in cell pixels for the given resolved frame.
 * Returns null if the anchor table or cell entry is missing/null.
 */
export function resolveAtlasAnchorPx(
  entry: AtlasEntry,
  anchorName: string,
  frame: ResolvedAtlasFrame,
): readonly [number, number] | null {
  'worklet';
  const list = entry.anchors?.[anchorName];
  if (!list) return null;
  if (frame.anchorIndex < 0 || frame.anchorIndex >= list.length) return null;
  return list[frame.anchorIndex] ?? null;
}

/** Convert a cell-local anchor pixel [ax, ay] to logical world coordinates given actor foot (worldX, worldY). */
export function anchorPxToWorld(
  actorFootX: number,
  actorFootY: number,
  entry: AtlasEntry,
  anchorPx: readonly [number, number],
): { x: number; y: number } {
  'worklet';
  const density = Number.isFinite(entry.density) && entry.density > 0 ? entry.density : 2;
  return {
    x: actorFootX + (anchorPx[0] - entry.foot[0]) / density,
    y: actorFootY + (anchorPx[1] - entry.foot[1]) / density,
  };
}

/** Fallback tray anchor offset (in world units from actor foot) when PNG anchors are unavailable. */
export function fallbackTrayOffsetWorld(dir: FacingDir): { dx: number; dy: number } {
  'worklet';
  switch (dir) {
    case 'E':
      return { dx: 12, dy: -24 };
    case 'SE':
      return { dx: 11, dy: -22 };
    case 'S':
      return { dx: 0, dy: -20 };
    case 'SW':
      return { dx: -11, dy: -22 };
    case 'W':
      return { dx: -12, dy: -24 };
    case 'NW':
      return { dx: -11, dy: -26 };
    case 'N':
      return { dx: 0, dy: -28 };
    case 'NE':
      return { dx: 11, dy: -26 };
  }
}

/** Fallback chef hand anchor offset (in world units from chef foot) when PNG anchors are unavailable. */
export function fallbackHandOffsetWorld(dir: FacingDir): { dx: number; dy: number } {
  'worklet';
  switch (dir) {
    case 'E':
      return { dx: 10, dy: -20 };
    case 'SE':
      return { dx: 8, dy: -18 };
    case 'S':
      return { dx: 0, dy: -16 };
    case 'SW':
      return { dx: -8, dy: -18 };
    case 'W':
      return { dx: -10, dy: -20 };
    case 'NW':
      return { dx: -8, dy: -22 };
    case 'N':
      return { dx: 0, dy: -23 };
    case 'NE':
      return { dx: 8, dy: -22 };
  }
}

export interface FallbackHumanFacingCue {
  readonly showBack: boolean;
  readonly hairDx: number;
  readonly faceDx: number;
  readonly eyeSpread: number;
  readonly handDx: number;
}

/** Pure 8-dir facing cues for the procedural human fallback silhouette (zero mirroring). */
export function getFallbackHumanFacingCue(dir: FacingDir): FallbackHumanFacingCue {
  'worklet';
  switch (dir) {
    case 'E':
      return { showBack: false, hairDx: 0, faceDx: 5, eyeSpread: 1.5, handDx: 10 };
    case 'SE':
      return { showBack: false, hairDx: 0, faceDx: 3.5, eyeSpread: 2.5, handDx: 9 };
    case 'S':
      return { showBack: false, hairDx: 0, faceDx: 0, eyeSpread: 2.5, handDx: 0 };
    case 'SW':
      return { showBack: false, hairDx: 0, faceDx: -3.5, eyeSpread: 2.5, handDx: -9 };
    case 'W':
      return { showBack: false, hairDx: 0, faceDx: -5, eyeSpread: 1.5, handDx: -10 };
    case 'NW':
      return { showBack: true, hairDx: -2, faceDx: -3.5, eyeSpread: 2.5, handDx: -9 };
    case 'N':
      return { showBack: true, hairDx: 0, faceDx: 0, eyeSpread: 2.5, handDx: 0 };
    case 'NE':
      return { showBack: true, hairDx: 2, faceDx: 3.5, eyeSpread: 2.5, handDx: 9 };
  }
}

export interface FallbackPetFacingCue {
  readonly showBack: boolean;
  readonly headDx: number;
  readonly headDy: number;
  readonly eyeDx: number;
  readonly twoEyes: boolean;
}

/** Pure 8-dir facing cues for the procedural pet fallback silhouette (zero mirroring). */
export function getFallbackPetFacingCue(dir: FacingDir): FallbackPetFacingCue {
  'worklet';
  switch (dir) {
    case 'E':
      return { showBack: false, headDx: 6, headDy: 0, eyeDx: 2.2, twoEyes: false };
    case 'SE':
      return { showBack: false, headDx: 4.5, headDy: 1.5, eyeDx: 1.8, twoEyes: false };
    case 'S':
      return { showBack: false, headDx: 0, headDy: 2.5, eyeDx: 1.8, twoEyes: true };
    case 'SW':
      return { showBack: false, headDx: -4.5, headDy: 1.5, eyeDx: -1.8, twoEyes: false };
    case 'W':
      return { showBack: false, headDx: -6, headDy: 0, eyeDx: -2.2, twoEyes: false };
    case 'NW':
      return { showBack: true, headDx: -4.5, headDy: -1.5, eyeDx: 0, twoEyes: false };
    case 'N':
      return { showBack: true, headDx: 0, headDy: -2, eyeDx: 0, twoEyes: false };
    case 'NE':
      return { showBack: true, headDx: 4.5, headDy: -1.5, eyeDx: 0, twoEyes: false };
  }
}

// ---------------------------------------------------------------------------
// Memory Budget Accounting (79 §Görüntü ve ölçek: 64 MiB decoded cap)
// ---------------------------------------------------------------------------

export const MAX_PNG_DIM_PX = 2048;
export const MEMORY_BUDGET_BYTES = {
  total: 64 * 1024 * 1024,
  staffAndGear: 36 * 1024 * 1024,
  guestsOffererPet: 10 * 1024 * 1024,
  roomAndProps: 12 * 1024 * 1024,
  ui: 6 * 1024 * 1024,
} as const;

export type MemoryCategory = 'staffAndGear' | 'guestsOffererPet' | 'roomAndProps' | 'ui';

export interface DecodedTextureStat {
  key: string;
  category: MemoryCategory;
  widthPx: number;
  heightPx: number;
}

export interface MemoryBudgetReport {
  totalBytes: number;
  byCategory: Record<MemoryCategory, number>;
  withinTotalBudget: boolean;
  oversizedPngKeys: string[];
}

/** Decoded RGBA8888 texture memory: width * height * 4 bytes. */
export function estimateTextureBytes(widthPx: number, heightPx: number): number {
  return Math.max(0, Math.round(widthPx)) * Math.max(0, Math.round(heightPx)) * 4;
}

export function evaluateMemoryBudget(textures: readonly DecodedTextureStat[]): MemoryBudgetReport {
  const byCategory: Record<MemoryCategory, number> = {
    staffAndGear: 0,
    guestsOffererPet: 0,
    roomAndProps: 0,
    ui: 0,
  };
  const oversizedPngKeys: string[] = [];
  let totalBytes = 0;

  for (const t of textures) {
    if (t.widthPx > MAX_PNG_DIM_PX || t.heightPx > MAX_PNG_DIM_PX) {
      oversizedPngKeys.push(t.key);
    }
    const bytes = estimateTextureBytes(t.widthPx, t.heightPx);
    byCategory[t.category] += bytes;
    totalBytes += bytes;
  }

  return {
    totalBytes,
    byCategory,
    withinTotalBudget: totalBytes <= MEMORY_BUDGET_BYTES.total && oversizedPngKeys.length === 0,
    oversizedPngKeys,
  };
}

// ---------------------------------------------------------------------------
// Local Placeholder Manifest v1 (replaced when Neon-5 lands app/assets/tur3/)
// ---------------------------------------------------------------------------

function makeStaticEntry(
  file: string,
  cellW: number,
  cellH: number,
  footX: number,
  footY: number,
  density = 2,
): AtlasEntry {
  return {
    file,
    cell: [cellW, cellH],
    foot: [footX, footY],
    density,
    dirs: ['SE'],
    clips: {
      still: { row: 0, frames: 1, fps: 1, loop: false },
    },
    cols: 1,
  };
}

function makeCharacterClips(
  clips: Readonly<Record<string, AtlasClipDef>>,
  file: string,
  cols: number,
  anchors?: Readonly<Record<string, readonly AnchorPoint[]>>,
): AtlasEntry {
  return {
    file,
    cell: [128, 128],
    foot: [64, 108],
    density: 2,
    dirs: FACING_DIRS,
    clips,
    cols,
    anchors,
  };
}

function buildLinearAnchors(
  rows: number,
  cols: number,
  startRow: number,
  frameCount: number,
  perDirPx: readonly (readonly [number, number])[],
): AnchorPoint[] {
  const out: AnchorPoint[] = new Array(rows * cols).fill(null);
  for (let d = 0; d < perDirPx.length; d++) {
    const r = startRow + d;
    for (let c = 0; c < frameCount; c++) {
      out[r * cols + c] = perDirPx[d];
    }
  }
  return out;
}

const WAITER_CLIPS: Readonly<Record<string, AtlasClipDef>> = {
  idle: { row: 0, frames: 4, fps: 6, loop: true },
  walk: { row: 4, frames: 6, fps: 10, loop: true },
  carry: { row: 8, frames: 6, fps: 10, loop: true },
};

/**
 * Chef sheet (101/102 P0.1): 4 dirs [SE, NE, NW, SW], 8 columns, clips packed from row 0.
 * Physical row = clip.row + dirs.indexOf(dir). Col 0 idle, cols 1-4 walk, cols 5-7 cook.
 */
export const CHEF_DIRS: readonly FacingDir4[] = FACING_DIRS_4;
export const CHEF_SHEET_COLS = 8;
const CHEF_CLIPS: Readonly<Record<string, AtlasClipDef>> = {
  idle: { row: 0, colStart: 0, frames: 1, fps: 1, loop: true },
  walk: { row: 0, colStart: 1, frames: 4, fps: 8, loop: true },
  cook: { row: 0, colStart: 5, frames: 3, fps: 6, loop: true },
};

/** Cook-frame hand anchors (cell px) per dir row [SE, NE, NW, SW], 3 cook frames each (cols 5-7). */
const CHEF_COOK_HAND_PX: readonly (readonly (readonly [number, number])[])[] = [
  [[61, 99], [72, 93], [72, 94]],
  [[84, 81], [71, 78], [71, 79]],
  [[67, 72], [56, 79], [56, 79]],
  [[44, 89], [57, 94], [57, 94]],
];

function buildChefHandAnchors(): AnchorPoint[] {
  const out: AnchorPoint[] = new Array(CHEF_DIRS.length * CHEF_SHEET_COLS).fill(null);
  for (let d = 0; d < CHEF_COOK_HAND_PX.length; d++) {
    for (let f = 0; f < CHEF_COOK_HAND_PX[d].length; f++) {
      out[d * CHEF_SHEET_COLS + 5 + f] = CHEF_COOK_HAND_PX[d][f];
    }
  }
  return out;
}

function makeChefEntry(file: string, withAnchors: boolean): AtlasEntry {
  return {
    file,
    cell: [128, 128],
    foot: [64, 108],
    density: 2,
    dirs: CHEF_DIRS,
    cols: CHEF_SHEET_COLS,
    clips: CHEF_CLIPS,
    ...(withAnchors ? { anchors: { hand: buildChefHandAnchors() } } : {}),
  };
}

const CUSTOMER_CLIPS: Readonly<Record<string, AtlasClipDef>> = {
  idle: { row: 0, frames: 4, fps: 5, loop: true },
  walk: { row: 4, frames: 6, fps: 9, loop: true },
  sit: { row: 8, frames: 2, fps: 2, loop: true },
};

const OFFERER_CLIPS: Readonly<Record<string, AtlasClipDef>> = {
  walk: { row: 0, frames: 6, fps: 9, loop: true },
  wave: { row: 4, frames: 4, fps: 6, loop: true },
};

const PET_CLIPS: Readonly<Record<string, AtlasClipDef>> = {
  idle: { row: 0, frames: 4, fps: 5, loop: true },
  follow: { row: 4, frames: 6, fps: 10, loop: true },
};

const WAITER_TRAY_ANCHORS = buildLinearAnchors(12, 6, 8, 6, [
  [84, 66], // SE
  [84, 58], // NE
  [44, 58], // NW
  [44, 66], // SW
]);

function buildClothingEntries(): Record<string, AtlasEntry> {
  const entries: Record<string, AtlasEntry> = {};
  const sets: readonly ClothingSetId[] = ['susam', 'lale', 'bogaz'];
  const slots: readonly ClothingSlot[] = ['hat', 'apron', 'shoes'];
  for (const setId of sets) {
    for (const slot of slots) {
      const waiterKey = clothingAtlasKey('waiter', slot, setId);
      entries[waiterKey] = makeCharacterClips(WAITER_CLIPS, `${waiterKey}.png`, 6);
      const chefKey = clothingAtlasKey('chef', slot, setId);
      entries[chefKey] = makeChefEntry(`${chefKey}.png`, false);
    }
  }
  return entries;
}

/**
 * TEMP_CONTRACT: Local v1 placeholder manifest strictly matching 79_astra_3d_karar.md.
 * Replaced automatically once Neon-5 publishes `app/assets/tur3/manifest.json` + `sources.ts`.
 */
export const PLACEHOLDER_MANIFEST_V1: AtlasManifestV1 = {
  version: 1,
  atlases: {
    // Background (750x920 @2x -> 375x460 world, origin top-left)
    'room.tr.bg': makeStaticEntry('room_tr_bg.png', 750, 920, 0, 0, 2),
    // Furniture & props (base center foot)
    'prop.table': makeStaticEntry('prop_table.png', 160, 108, 80, 74, 2),
    'prop.table_locked': makeStaticEntry('prop_table_locked.png', 160, 108, 80, 74, 2),
    'prop.chair_back': makeStaticEntry('prop_chair_back.png', 72, 84, 36, 68, 2),
    'prop.chair_front': makeStaticEntry('prop_chair_front.png', 72, 84, 36, 68, 2),
    'prop.counter_front': makeStaticEntry('prop_counter_front.png', 660, 88, 330, 76, 2),
    'prop.shelf': makeStaticEntry('prop_shelf.png', 580, 56, 290, 44, 2),
    'prop.slot_locked': makeStaticEntry('prop_slot_locked.png', 112, 104, 56, 92, 2),
    // Turkey 6 recipe equipment slots
    'equip.tr.0': makeStaticEntry('equip_tr_0.png', 112, 104, 56, 92, 2),
    'equip.tr.1': makeStaticEntry('equip_tr_1.png', 112, 104, 56, 92, 2),
    'equip.tr.2': makeStaticEntry('equip_tr_2.png', 112, 104, 56, 92, 2),
    'equip.tr.3': makeStaticEntry('equip_tr_3.png', 112, 104, 56, 92, 2),
    'equip.tr.4': makeStaticEntry('equip_tr_4.png', 112, 104, 56, 92, 2),
    'equip.tr.5': makeStaticEntry('equip_tr_5.png', 112, 104, 56, 92, 2),
    // Dish icons (256x256 centered)
    'dish.tr.0': makeStaticEntry('dish_tr_0.png', 256, 256, 128, 128, 8),
    'dish.tr.1': makeStaticEntry('dish_tr_1.png', 256, 256, 128, 128, 8),
    'dish.tr.2': makeStaticEntry('dish_tr_2.png', 256, 256, 128, 128, 8),
    'dish.tr.3': makeStaticEntry('dish_tr_3.png', 256, 256, 128, 128, 8),
    'dish.tr.4': makeStaticEntry('dish_tr_4.png', 256, 256, 128, 128, 8),
    'dish.tr.5': makeStaticEntry('dish_tr_5.png', 256, 256, 128, 128, 8),
    // Shared UI icons
    'icon.lock': makeStaticEntry('icon_lock.png', 128, 128, 64, 64, 4),
    'icon.tip': makeStaticEntry('icon_tip.png', 128, 128, 64, 64, 4),
    // Staff, guests, offerer, pets
    waiter: makeCharacterClips(WAITER_CLIPS, 'waiter.png', 6, { tray: WAITER_TRAY_ANCHORS }),
    chef: makeChefEntry('chef.png', true),
    customer: makeCharacterClips(CUSTOMER_CLIPS, 'customer.png', 6),
    offerer: makeCharacterClips(OFFERER_CLIPS, 'offerer.png', 6),
    'pet.serce': makeCharacterClips(PET_CLIPS, 'pet_serce.png', 6),
    'pet.tekir': makeCharacterClips(PET_CLIPS, 'pet_tekir.png', 6),
    'pet.marti': makeCharacterClips(PET_CLIPS, 'pet_marti.png', 6),
    ...buildClothingEntries(),
  },
};

/** Empty source map used when Neon-5 PNGs are not yet bound; triggers clean procedural Skia fallback. */
export const EMPTY_ATLAS_SOURCES: AtlasSourceMap = {};

/** Validate an external manifest object against the frozen v1 contract. */
export function isValidManifestV1(raw: unknown): raw is AtlasManifestV1 {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<AtlasManifestV1>;
  if (obj.version !== 1 || !obj.atlases || typeof obj.atlases !== 'object') return false;
  for (const key of Object.keys(obj.atlases)) {
    const e = obj.atlases[key];
    if (!e || typeof e.file !== 'string' || !Array.isArray(e.cell) || e.cell.length !== 2) {
      return false;
    }
    if (
      !Array.isArray(e.foot) ||
      e.foot.length !== 2 ||
      typeof e.density !== 'number' ||
      !Number.isFinite(e.density) ||
      e.density <= 0
    ) {
      return false;
    }
    if (!Array.isArray(e.dirs) || e.dirs.length === 0 || !e.clips || typeof e.clips !== 'object') {
      return false;
    }
    if (e.cols !== undefined && (typeof e.cols !== 'number' || !Number.isInteger(e.cols) || e.cols <= 0)) {
      return false;
    }
    for (const clipKey of Object.keys(e.clips)) {
      const clip = e.clips[clipKey];
      if (!clip || typeof clip !== 'object') return false;
      if (
        clip.colStart !== undefined &&
        (typeof clip.colStart !== 'number' || !Number.isInteger(clip.colStart) || clip.colStart < 0)
      ) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Create a deterministic 8-direction mock manifest matching the Neon-5 8-dir schema
 * (packed row-major clips with `colStart`/`cols`, 4-dir chef, 4-dir customer, 8-dir mobile actors).
 */
export function createMockManifest8Dir(): AtlasManifestV1 {
  const staticEntries: Record<string, AtlasEntry> = {};
  for (const [k, v] of Object.entries(PLACEHOLDER_MANIFEST_V1.atlases)) {
    if (
      k.startsWith('room.') ||
      k.startsWith('prop.') ||
      k.startsWith('equip.') ||
      k.startsWith('dish.') ||
      k.startsWith('icon.')
    ) {
      staticEntries[k] = v;
    }
  }

  const waiterClips: Readonly<Record<string, AtlasClipDef>> = {
    idle: { row: 0, colStart: 0, frames: 2, fps: 3, loop: true },
    walk: { row: 0, colStart: 2, frames: 6, fps: 10, loop: true },
    carry: { row: 0, colStart: 8, frames: 6, fps: 10, loop: true },
  };
  const waiterPerDirTrayPx: readonly (readonly [number, number])[] = [
    [86, 62], // E
    [84, 66], // SE
    [64, 68], // S
    [44, 66], // SW
    [42, 62], // W
    [44, 58], // NW
    [64, 56], // N
    [84, 58], // NE
  ];
  const waiterTrayAnchors: AnchorPoint[] = new Array(8 * 14).fill(null);
  for (let row = 0; row < 8; row++) {
    for (let col = 8; col < 14; col++) {
      waiterTrayAnchors[row * 14 + col] = waiterPerDirTrayPx[row];
    }
  }

  const customerClips: Readonly<Record<string, AtlasClipDef>> = {
    sit: { row: 0, frames: 2, fps: 2, loop: true },
  };

  const offererClips: Readonly<Record<string, AtlasClipDef>> = {
    walk: { row: 0, frames: 4, fps: 9, loop: true },
    wave: { row: 8, frames: 4, fps: 6, loop: true },
  };

  const petClips: Readonly<Record<string, AtlasClipDef>> = {
    idle: { row: 0, frames: 4, fps: 5, loop: true },
    follow: { row: 8, frames: 4, fps: 10, loop: true },
  };

  const clothingEntries: Record<string, AtlasEntry> = {};
  const sets: readonly ClothingSetId[] = ['susam', 'lale', 'bogaz'];
  const slots: readonly ClothingSlot[] = ['hat', 'apron', 'shoes'];
  for (const setId of sets) {
    for (const slot of slots) {
      const waiterKey = clothingAtlasKey('waiter', slot, setId);
      clothingEntries[waiterKey] = {
        file: `${waiterKey}.png`,
        cell: [128, 128],
        foot: [64, 108],
        density: 2,
        dirs: FACING_DIRS_8,
        cols: 14,
        clips: waiterClips,
      };
      const chefKey = clothingAtlasKey('chef', slot, setId);
      clothingEntries[chefKey] = makeChefEntry(`${chefKey}.png`, false);
    }
  }

  return {
    version: 1,
    atlases: {
      ...staticEntries,
      waiter: {
        file: 'waiter.png',
        cell: [128, 128],
        foot: [64, 108],
        density: 2,
        dirs: FACING_DIRS_8,
        cols: 14,
        clips: waiterClips,
        anchors: { tray: waiterTrayAnchors },
      },
      chef: makeChefEntry('chef.png', true),
      customer: {
        file: 'customer.png',
        cell: [128, 128],
        foot: [64, 108],
        density: 2,
        dirs: FACING_DIRS_4,
        cols: 2,
        clips: customerClips,
      },
      customer_2: {
        file: 'customer_2.png',
        cell: [128, 128],
        foot: [64, 108],
        density: 2,
        dirs: FACING_DIRS_4,
        cols: 2,
        clips: customerClips,
      },
      'customer.walk': {
        file: 'customer_walk.png',
        cell: [80, 80],
        foot: [40, 68],
        density: 1.25,
        dirs: FACING_DIRS_4,
        cols: 4,
        clips: { walk: { row: 0, colStart: 0, frames: 4, fps: 8, loop: true } },
      },
      'customer_2.walk': {
        file: 'customer_2_walk.png',
        cell: [80, 80],
        foot: [40, 68],
        density: 1.25,
        dirs: FACING_DIRS_4,
        cols: 4,
        clips: { walk: { row: 0, colStart: 0, frames: 4, fps: 8, loop: true } },
      },
      offerer: {
        file: 'offerer.png',
        cell: [128, 128],
        foot: [64, 108],
        density: 2,
        dirs: FACING_DIRS_8,
        cols: 4,
        clips: offererClips,
      },
      'pet.serce': {
        file: 'pet_serce.png',
        cell: [128, 128],
        foot: [64, 108],
        density: 2,
        dirs: FACING_DIRS_8,
        cols: 4,
        clips: petClips,
      },
      'pet.tekir': {
        file: 'pet_tekir.png',
        cell: [128, 128],
        foot: [64, 108],
        density: 2,
        dirs: FACING_DIRS_8,
        cols: 4,
        clips: petClips,
      },
      'pet.marti': {
        file: 'pet_marti.png',
        cell: [128, 128],
        foot: [64, 108],
        density: 2,
        dirs: FACING_DIRS_8,
        cols: 4,
        clips: petClips,
      },
      ...clothingEntries,
    },
  };
}

export const MOCK_MANIFEST_V1_8DIR: AtlasManifestV1 = createMockManifest8Dir();
