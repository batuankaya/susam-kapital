/**
 * Procedural city-themed architectural floor trim & central runner inlays.
 *
 * Pure TypeScript (no React or Skia imports). Generates closed filled SVG paths
 * grouped into 5-6 (color, opacity) layers per (cityIndex, size) and memoized
 * across all 30 combinations (6 cities x 5 sizes).
 *
 * World coordinate bounds (375 x 700):
 * - Left architectural border:   x in [0, 26],     y in [435, 682]
 * - Right architectural border:  x in [349, 375],  y in [435, 682]
 * - Central floor inlay runner:  x in [173, 202],  y in [461, 645]
 */

import { getCountryTheme, PALETTE } from './themes';

export interface RestaurantTrimPath {
  readonly d: string;
  readonly color: string;
  readonly opacity: number;
}

const WORLD_WIDTH = 375;
const CITY_COUNT = 6;
const MIN_SIZE = 2;
const MAX_SIZE = 6;
const RUNNER_CX = 187.5;

interface SizeLayout {
  readonly sideWidth: number;
  readonly sideY0: number;
  readonly sideY1: number;
  readonly sidePad: number;
  readonly sideMotifs: number;
  readonly sideMotifR: number;
  readonly sideCx: number;
  readonly runnerHalfW: number;
  readonly runnerY0: number;
  readonly runnerY1: number;
  readonly runnerPad: number;
  readonly runnerMotifs: number;
  readonly runnerMotifR: number;
}

const SIZE_LAYOUTS: readonly SizeLayout[] = [
  // size = 2
  {
    sideWidth: 12,
    sideY0: 468,
    sideY1: 648,
    sidePad: 20,
    sideMotifs: 3,
    sideMotifR: 3.6,
    sideCx: 6.0,
    runnerHalfW: 5.5,
    runnerY0: 508,
    runnerY1: 598,
    runnerPad: 16,
    runnerMotifs: 2,
    runnerMotifR: 3.2,
  },
  // size = 3
  {
    sideWidth: 16,
    sideY0: 454,
    sideY1: 662,
    sidePad: 20,
    sideMotifs: 4,
    sideMotifR: 4.8,
    sideCx: 8.2,
    runnerHalfW: 7.5,
    runnerY0: 490,
    runnerY1: 616,
    runnerPad: 22,
    runnerMotifs: 3,
    runnerMotifR: 4.2,
  },
  // size = 4
  {
    sideWidth: 20,
    sideY0: 444,
    sideY1: 672,
    sidePad: 20,
    sideMotifs: 5,
    sideMotifR: 5.8,
    sideCx: 10.2,
    runnerHalfW: 10.5,
    runnerY0: 478,
    runnerY1: 628,
    runnerPad: 22,
    runnerMotifs: 4,
    runnerMotifR: 5.2,
  },
  // size = 5
  {
    sideWidth: 24,
    sideY0: 438,
    sideY1: 678,
    sidePad: 22,
    sideMotifs: 6,
    sideMotifR: 6.6,
    sideCx: 12.0,
    runnerHalfW: 12.5,
    runnerY0: 466,
    runnerY1: 640,
    runnerPad: 24,
    runnerMotifs: 5,
    runnerMotifR: 5.8,
  },
  // size = 6
  {
    sideWidth: 26,
    sideY0: 435,
    sideY1: 682,
    sidePad: 24,
    sideMotifs: 7,
    sideMotifR: 7.2,
    sideCx: 13.0,
    runnerHalfW: 14.5,
    runnerY0: 461,
    runnerY1: 645,
    runnerPad: 25,
    runnerMotifs: 6,
    runnerMotifR: 6.5,
  },
];

const TRIM_CACHE: (readonly RestaurantTrimPath[] | undefined)[] = new Array<
  readonly RestaurantTrimPath[] | undefined
>(CITY_COUNT * (MAX_SIZE - MIN_SIZE + 1));

function clampInt(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  if (value >= max) return max;
  if (value <= min) return min;
  return Math.floor(value);
}

/** Format coordinate to 1 decimal place without -0. */
function r(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return String(rounded === 0 ? 0 : rounded);
}

function pt(x: number, y: number): string {
  return `${r(x)} ${r(y)}`;
}

function polyPath(points: readonly (readonly [number, number])[]): string {
  if (points.length < 3) return '';
  const parts = [`M ${pt(points[0][0], points[0][1])}`];
  for (let i = 1; i < points.length; i++) {
    parts.push(`L ${pt(points[i][0], points[i][1])}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

function rectPath(x: number, y: number, w: number, h: number): string {
  if (w <= 0 || h <= 0) return '';
  return `M ${pt(x, y)} L ${pt(x + w, y)} L ${pt(x + w, y + h)} L ${pt(x, y + h)} Z`;
}

function diamondPath(cx: number, cy: number, rx: number, ry: number): string {
  return polyPath([
    [cx, cy - ry],
    [cx + rx, cy],
    [cx, cy + ry],
    [cx - rx, cy],
  ]);
}

function octagonPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  bevel = 0.44,
): string {
  const kx = rx * bevel;
  const ky = ry * bevel;
  return polyPath([
    [cx - kx, cy - ry],
    [cx + kx, cy - ry],
    [cx + rx, cy - ky],
    [cx + rx, cy + ky],
    [cx + kx, cy + ry],
    [cx - kx, cy + ry],
    [cx - rx, cy + ky],
    [cx - rx, cy - ky],
  ]);
}

function star8Path(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    const rad = i % 2 === 0 ? outerR : innerR;
    pts.push([cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad]);
  }
  return polyPath(pts);
}

/** 12-vertex cross or Art Deco stepped ziggurat (w1 > w2, h1 > h2). */
function steppedDecoPath(
  cx: number,
  cy: number,
  w1: number,
  h1: number,
  w2: number,
  h2: number,
): string {
  return polyPath([
    [cx - w2, cy - h1],
    [cx + w2, cy - h1],
    [cx + w2, cy - h2],
    [cx + w1, cy - h2],
    [cx + w1, cy + h2],
    [cx + w2, cy + h2],
    [cx + w2, cy + h1],
    [cx - w2, cy + h1],
    [cx - w2, cy + h2],
    [cx - w1, cy + h2],
    [cx - w1, cy - h2],
    [cx - w2, cy - h2],
  ]);
}

/** Vertical chevron pointing up (-1) or down (+1). */
function vChevronPath(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  thickness: number,
  dir: -1 | 1,
): string {
  if (dir === -1) {
    return polyPath([
      [cx, cy - halfH],
      [cx + halfW, cy + halfH - thickness],
      [cx + halfW, cy + halfH],
      [cx, cy - halfH + thickness],
      [cx - halfW, cy + halfH],
      [cx - halfW, cy + halfH - thickness],
    ]);
  }
  return polyPath([
    [cx, cy + halfH],
    [cx + halfW, cy - halfH + thickness],
    [cx + halfW, cy - halfH],
    [cx, cy + halfH - thickness],
    [cx - halfW, cy - halfH],
    [cx - halfW, cy - halfH + thickness],
  ]);
}

/** Horizontal chevron pointing right (+1) or left (-1). */
function hChevronPath(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  thickness: number,
  dir: 1 | -1,
): string {
  return polyPath([
    [cx + dir * halfW, cy],
    [cx - dir * (halfW - thickness), cy + halfH],
    [cx - dir * halfW, cy + halfH],
    [cx + dir * (halfW - thickness), cy],
    [cx - dir * halfW, cy - halfH],
    [cx - dir * (halfW - thickness), cy - halfH],
  ]);
}

/** 4-petal Moorish quatrefoil; all control points stay inside [cx-rx, cx+rx] x [cy-ry, cy+ry]. */
function quatrefoilPath(cx: number, cy: number, rx: number, ry: number): string {
  const px = rx * 0.36;
  const py = ry * 0.36;
  const kx = rx * 0.56;
  const ky = ry * 0.56;
  return [
    `M ${pt(cx - px, cy - py)}`,
    `Q ${pt(cx - kx, cy - ry)} ${pt(cx, cy - ry)}`,
    `Q ${pt(cx + kx, cy - ry)} ${pt(cx + px, cy - py)}`,
    `Q ${pt(cx + rx, cy - ky)} ${pt(cx + rx, cy)}`,
    `Q ${pt(cx + rx, cy + ky)} ${pt(cx + px, cy + py)}`,
    `Q ${pt(cx + kx, cy + ry)} ${pt(cx, cy + ry)}`,
    `Q ${pt(cx - kx, cy + ry)} ${pt(cx - px, cy + py)}`,
    `Q ${pt(cx - rx, cy + ky)} ${pt(cx - rx, cy)}`,
    `Q ${pt(cx - rx, cy - ky)} ${pt(cx - px, cy - py)}`,
    'Z',
  ].join(' ');
}

/** Pointed Ottoman/Moorish ogee arch projecting horizontally from edgeX by reach*dir. */
function ogeeArchPath(
  edgeX: number,
  cy: number,
  reach: number,
  halfH: number,
  dir: 1 | -1,
): string {
  const tipX = edgeX + dir * reach;
  const c1X = edgeX + dir * reach * 0.65;
  const c2X = edgeX + dir * reach * 0.45;
  return [
    `M ${pt(edgeX, cy - halfH)}`,
    `C ${pt(c1X, cy - halfH * 0.85)} ${pt(c2X, cy - halfH * 0.18)} ${pt(tipX, cy)}`,
    `C ${pt(c2X, cy + halfH * 0.18)} ${pt(c1X, cy + halfH * 0.85)} ${pt(edgeX, cy + halfH)}`,
    'Z',
  ].join(' ');
}

/** Seigaiha fan crest projecting horizontally from edgeX by reach*dir. */
function seigaihaFanPath(
  edgeX: number,
  cy: number,
  reach: number,
  halfH: number,
  dir: 1 | -1,
): string {
  const tipX = edgeX + dir * reach;
  return [
    `M ${pt(edgeX, cy - halfH)}`,
    `Q ${pt(tipX, cy - halfH * 0.85)} ${pt(tipX, cy)}`,
    `Q ${pt(tipX, cy + halfH * 0.85)} ${pt(edgeX, cy + halfH)}`,
    'Z',
  ].join(' ');
}

/** Tropical almond/leaf tile; control points stay within [cx-rx, cx+rx] x [cy-ry, cy+ry]. */
function leafTilePath(cx: number, cy: number, rx: number, ry: number): string {
  return [
    `M ${pt(cx, cy - ry)}`,
    `Q ${pt(cx + rx, cy)} ${pt(cx, cy + ry)}`,
    `Q ${pt(cx - rx, cy)} ${pt(cx, cy - ry)}`,
    'Z',
  ].join(' ');
}

/** Vertical undulating mosaic wave ribbon; all control points lie within cx +/- (width/2 + amp). */
function waveRibbonPath(
  cx: number,
  y0: number,
  y1: number,
  width: number,
  amp: number,
  halfWaves: number,
  mirrorSign: 1 | -1 = 1,
): string {
  const hw = width * 0.5;
  const dy = (y1 - y0) / halfWaves;
  const leftX = cx - hw;
  const rightX = cx + hw;
  const segs: string[] = [`M ${pt(leftX, y0)}`];

  for (let i = 0; i < halfWaves; i++) {
    const yA = y0 + i * dy;
    const yB = yA + dy;
    const dir = (i % 2 === 0 ? 1 : -1) * mirrorSign;
    const ctrlX = leftX + dir * amp;
    segs.push(`C ${pt(ctrlX, yA + dy * 0.32)} ${pt(ctrlX, yA + dy * 0.68)} ${pt(leftX, yB)}`);
  }

  segs.push(`L ${pt(rightX, y1)}`);

  for (let i = halfWaves - 1; i >= 0; i--) {
    const yA = y0 + i * dy;
    const yB = yA + dy;
    const dir = (i % 2 === 0 ? 1 : -1) * mirrorSign;
    const ctrlX = rightX + dir * amp;
    segs.push(`C ${pt(ctrlX, yB - dy * 0.32)} ${pt(ctrlX, yB - dy * 0.68)} ${pt(rightX, yA)}`);
  }

  segs.push('Z');
  return segs.join(' ');
}

// --- Symmetric placement helpers ---

function pushMirroredRect(
  out: string[],
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const left = rectPath(x, y, w, h);
  const right = rectPath(WORLD_WIDTH - x - w, y, w, h);
  if (left) out.push(left);
  if (right) out.push(right);
}

function pushMirroredPair(out: string[], cx: number, build: (x: number) => string): void {
  const left = build(cx);
  const right = build(WORLD_WIDTH - cx);
  if (left) out.push(left);
  if (right) out.push(right);
}

function pushMirroredDirectional(
  out: string[],
  edgeX: number,
  build: (x: number, dir: 1 | -1) => string,
): void {
  const left = build(edgeX, 1);
  const right = build(WORLD_WIDTH - edgeX, -1);
  if (left) out.push(left);
  if (right) out.push(right);
}

function motifCenters(y0: number, y1: number, pad: number, count: number): number[] {
  const start = y0 + pad;
  const end = y1 - pad;
  if (count <= 1) return [(start + end) * 0.5];
  const step = (end - start) / (count - 1);
  const ys: number[] = [];
  for (let i = 0; i < count; i++) {
    ys.push(start + i * step);
  }
  return ys;
}

function midpoints(ys: readonly number[]): number[] {
  const mids: number[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    mids.push((ys[i] + ys[i + 1]) * 0.5);
  }
  return mids;
}

/** Shared architectural side rails scaling from slim (size 2) to double-framed (size 6). */
function addSideRails(out: string[], size: number, layout: SizeLayout): void {
  const { sideWidth, sideY0, sideY1 } = layout;
  const span = sideY1 - sideY0;
  const outerRailW = size === 2 ? 1.5 : size <= 4 ? 1.9 : 2.3;
  pushMirroredRect(out, 0, sideY0, outerRailW, span);

  if (size >= 3) {
    const innerW = size <= 4 ? 1.0 : 1.3;
    pushMirroredRect(out, sideWidth - innerW, sideY0, innerW, span);
  }

  if (size === 6) {
    // Double frame lines keeping clear of sideCx +/- sideMotifR ([5.8, 20.2])
    pushMirroredRect(out, 3.2, sideY0 + 3, 0.8, span - 6);
    pushMirroredRect(out, sideWidth - 3.6, sideY0 + 3, 0.8, span - 6);
  }
}

/** Shared runner side rails & minimal spine progression across sizes 2..6. */
function addRunnerFrame(out: string[], size: number, layout: SizeLayout): void {
  const { runnerHalfW, runnerY0, runnerY1 } = layout;
  const span = runnerY1 - runnerY0;

  if (size <= 3) {
    // Subtle center spine & delicate top/bottom end ticks
    out.push(rectPath(RUNNER_CX - 0.5, runnerY0, 1.0, span));
    out.push(rectPath(RUNNER_CX - runnerHalfW, runnerY0, runnerHalfW * 2, 1.1));
    out.push(rectPath(RUNNER_CX - runnerHalfW, runnerY1 - 1.1, runnerHalfW * 2, 1.1));
    return;
  }

  const railW = size >= 5 ? 1.2 : 1.0;
  out.push(rectPath(RUNNER_CX - runnerHalfW, runnerY0, railW, span));
  out.push(rectPath(RUNNER_CX + runnerHalfW - railW, runnerY0, railW, span));

  if (size === 6) {
    // Grand double-framed runner rails
    out.push(rectPath(RUNNER_CX - runnerHalfW + 2.2, runnerY0 + 3, 0.8, span - 6));
    out.push(rectPath(RUNNER_CX + runnerHalfW - 3.0, runnerY0 + 3, 0.8, span - 6));
  }
}

/** Top & bottom runner end-cap bars/diamonds for sizes 5..6. */
function addRunnerEndCaps(
  out: string[],
  size: number,
  layout: SizeLayout,
  ornate = false,
): void {
  if (size < 5) return;
  const { runnerHalfW, runnerY0, runnerY1 } = layout;
  const capW = runnerHalfW - 2.6;
  out.push(rectPath(RUNNER_CX - capW, runnerY0, capW * 2, 1.4));
  out.push(rectPath(RUNNER_CX - capW, runnerY1 - 1.4, capW * 2, 1.4));
  if (size === 6 || ornate) {
    out.push(diamondPath(RUNNER_CX, runnerY0 + 5.2, 3.6, 2.8));
    out.push(diamondPath(RUNNER_CX, runnerY1 - 5.2, 3.6, 2.8));
  }
}

interface LayerBuckets {
  sideBase: string[];
  sidePrimary: string[];
  sideAccent: string[];
  sideHighlight: string[];
  runnerPrimary: string[];
  runnerAccent: string[];
}

function emptyBuckets(): LayerBuckets {
  return {
    sideBase: [],
    sidePrimary: [],
    sideAccent: [],
    sideHighlight: [],
    runnerPrimary: [],
    runnerAccent: [],
  };
}

function finalizeLayers(
  specs: readonly { color: string; opacity: number; subpaths: readonly string[] }[],
): readonly RestaurantTrimPath[] {
  const grouped: { color: string; opacity: number; parts: string[] }[] = [];

  for (const spec of specs) {
    const valid = spec.subpaths.filter((s) => s.length > 0);
    if (valid.length === 0) continue;
    const existing = grouped.find(
      (g) => g.color === spec.color && g.opacity === spec.opacity,
    );
    if (existing) {
      existing.parts.push(...valid);
    } else {
      grouped.push({ color: spec.color, opacity: spec.opacity, parts: [...valid] });
    }
  }

  return grouped.map((g) => ({
    d: g.parts.join(' '),
    color: g.color,
    opacity: g.opacity,
  }));
}

// --- City 0: İstanbul · Kadıköy (Iznik çini rosettes, ogee arches, kilim runner) ---

function buildIstanbul(size: number, layout: SizeLayout): readonly RestaurantTrimPath[] {
  const theme = getCountryTheme(0);
  const b = emptyBuckets();
  const sideYs = motifCenters(layout.sideY0, layout.sideY1, layout.sidePad, layout.sideMotifs);
  const sideMids = midpoints(sideYs);
  const runYs = motifCenters(layout.runnerY0, layout.runnerY1, layout.runnerPad, layout.runnerMotifs);

  addSideRails(b.sideBase, size, layout);

  // Scalloped ogee arch niches along the inner edge
  if (size >= 3) {
    const archEdge = layout.sideWidth - (size === 6 ? 3.2 : 2.6);
    const archReach = size === 6 ? 3.2 : 2.6;
    const archHalfH = size >= 5 ? 8.5 : 7.5;
    for (const y of sideYs) {
      pushMirroredDirectional(b.sideBase, archEdge, (ex, dir) =>
        ogeeArchPath(ex, y, archReach, archHalfH, dir),
      );
    }
  }

  // Primary Ottoman 8-point Iznik star rosettes
  for (const y of sideYs) {
    pushMirroredPair(b.sidePrimary, layout.sideCx, (x) =>
      star8Path(x, y, layout.sideMotifR, layout.sideMotifR * 0.48),
    );
  }

  // Secondary copper diamond inlays + corner finials
  for (const y of sideMids) {
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      diamondPath(x, y, layout.sideMotifR * 0.44, layout.sideMotifR * 0.58),
    );
  }
  if (size >= 5) {
    const topY = layout.sideY0 + 5.5;
    const botY = layout.sideY1 - 5.5;
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) => diamondPath(x, topY, 3.8, 3.6));
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) => diamondPath(x, botY, 3.8, 3.6));
  }

  // Warm cream inner star highlights (sizes 3..6)
  if (size >= 3) {
    for (const y of sideYs) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, y, layout.sideMotifR * 0.36, layout.sideMotifR * 0.36),
      );
    }
    if (size === 6) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, layout.sideY0 + 5.5, 1.5, 1.5),
      );
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, layout.sideY1 - 5.5, 1.5, 1.5),
      );
    }
  }

  // Kilim diamond-medallion central runner
  addRunnerFrame(b.runnerPrimary, size, layout);
  for (const y of runYs) {
    b.runnerPrimary.push(diamondPath(RUNNER_CX, y, layout.runnerMotifR, layout.runnerMotifR * 1.15));
  }
  for (const y of runYs) {
    b.runnerAccent.push(
      diamondPath(RUNNER_CX, y, layout.runnerMotifR * 0.46, layout.runnerMotifR * 0.54),
    );
  }
  addRunnerEndCaps(b.runnerAccent, size, layout, true);

  return finalizeLayers([
    { color: theme.borderAccent, opacity: 0.26, subpaths: b.sideBase },
    { color: theme.borderAccent, opacity: 0.42, subpaths: b.sidePrimary },
    { color: theme.hoodAccent, opacity: 0.36, subpaths: b.sideAccent },
    { color: theme.wallColor, opacity: 0.4, subpaths: b.sideHighlight },
    { color: theme.borderAccent, opacity: 0.18, subpaths: b.runnerPrimary },
    { color: theme.hoodAccent, opacity: 0.22, subpaths: b.runnerAccent },
  ]);
}

// --- City 1: New York · Brooklyn (Brownstone & Art Deco chevrons / subway bands) ---

function buildNewYork(size: number, layout: SizeLayout): readonly RestaurantTrimPath[] {
  const theme = getCountryTheme(1);
  const b = emptyBuckets();
  const sideYs = motifCenters(layout.sideY0, layout.sideY1, layout.sidePad, layout.sideMotifs);
  const sideMids = midpoints(sideYs);
  const runYs = motifCenters(layout.runnerY0, layout.runnerY1, layout.runnerPad, layout.runnerMotifs);

  addSideRails(b.sideBase, size, layout);

  // Subway-tile offset masonry blocks along the outer rail
  if (size >= 3) {
    const brickX = size === 6 ? 4.3 : size === 5 ? 2.6 : 2.1;
    const brickW = size >= 5 ? 1.2 : 1.1;
    for (let i = 0; i < sideYs.length; i++) {
      const y = sideYs[i];
      pushMirroredRect(b.sideBase, brickX, y - 5.5, brickW, 4.5);
      pushMirroredRect(b.sideBase, brickX, y + 1.0, brickW, 4.5);
    }
  }

  // Primary Art Deco stepped ziggurats + inward chevrons
  for (const y of sideYs) {
    const rad = layout.sideMotifR;
    pushMirroredPair(b.sidePrimary, layout.sideCx, (x) =>
      steppedDecoPath(x, y, rad, rad * 0.9, rad * 0.48, rad * 0.45),
    );
  }
  if (size >= 4) {
    for (const y of sideMids) {
      pushMirroredDirectional(b.sidePrimary, layout.sideCx, (x, dir) =>
        hChevronPath(x, y, layout.sideMotifR * 0.65, 4.2, 1.8, dir),
      );
    }
  }

  // Warm brownstone brick inlays & stepped corner caps
  for (const y of sideMids) {
    const bw = layout.sideMotifR * 0.48;
    pushMirroredRect(b.sideAccent, layout.sideCx - bw, y - 1.4, bw * 2, 2.8);
  }
  if (size >= 5) {
    const topY = layout.sideY0 + 5.5;
    const botY = layout.sideY1 - 5.5;
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      steppedDecoPath(x, topY, 4.6, 3.6, 2.2, 1.8),
    );
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      steppedDecoPath(x, botY, 4.6, 3.6, 2.2, 1.8),
    );
  }

  // Brushed steel / cream Deco inner bars & highlight pins (sizes 3..6)
  if (size >= 3) {
    for (const y of sideYs) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, y, layout.sideMotifR * 0.3, layout.sideMotifR * 0.4),
      );
    }
    if (size === 6) {
      pushMirroredRect(b.sideHighlight, layout.sideCx - 1.2, layout.sideY0 + 4.2, 2.4, 2.6);
      pushMirroredRect(b.sideHighlight, layout.sideCx - 1.2, layout.sideY1 - 6.8, 2.4, 2.6);
    }
  }

  // Sleek Deco double-rail chevron/diamond runner
  addRunnerFrame(b.runnerPrimary, size, layout);
  for (let i = 0; i < runYs.length; i++) {
    const y = runYs[i];
    const dir: -1 | 1 = i < runYs.length * 0.5 ? -1 : 1;
    b.runnerPrimary.push(
      vChevronPath(RUNNER_CX, y, layout.runnerMotifR, layout.runnerMotifR * 0.9, 2.1, dir),
    );
    b.runnerAccent.push(
      diamondPath(RUNNER_CX, y + dir * 1.4, layout.runnerMotifR * 0.34, layout.runnerMotifR * 0.42),
    );
  }
  addRunnerEndCaps(b.runnerAccent, size, layout, false);

  return finalizeLayers([
    { color: theme.borderAccent, opacity: 0.28, subpaths: b.sideBase },
    { color: theme.borderAccent, opacity: 0.44, subpaths: b.sidePrimary },
    { color: theme.wallColor, opacity: 0.34, subpaths: b.sideAccent },
    { color: PALETTE.cream, opacity: 0.34, subpaths: b.sideHighlight },
    { color: theme.borderAccent, opacity: 0.19, subpaths: b.runnerPrimary },
    { color: theme.wallColor, opacity: 0.22, subpaths: b.runnerAccent },
  ]);
}

// --- City 2: Osaka · Namba (Indigo tatami heri, kumiko lattice & seigaiha crests) ---

function buildOsaka(size: number, layout: SizeLayout): readonly RestaurantTrimPath[] {
  const theme = getCountryTheme(2);
  const b = emptyBuckets();
  const sideYs = motifCenters(layout.sideY0, layout.sideY1, layout.sidePad, layout.sideMotifs);
  const sideMids = midpoints(sideYs);
  const runYs = motifCenters(layout.runnerY0, layout.runnerY1, layout.runnerPad, layout.runnerMotifs);

  addSideRails(b.sideBase, size, layout);

  // Seigaiha scalloped fan crests along the inner edge
  if (size >= 3) {
    const fanEdge = layout.sideWidth - (size === 6 ? 3.2 : 2.6);
    const fanReach = size === 6 ? 3.2 : 2.6;
    const fanHalfH = size >= 5 ? 8.2 : 7.0;
    for (const y of sideYs) {
      pushMirroredDirectional(b.sideBase, fanEdge, (ex, dir) =>
        seigaihaFanPath(ex, y, fanReach, fanHalfH, dir),
      );
    }
  }

  // Kansai kumiko cedar bar-lattice crosses
  for (const y of sideYs) {
    const rad = layout.sideMotifR;
    pushMirroredPair(b.sidePrimary, layout.sideCx, (x) =>
      steppedDecoPath(x, y, rad, rad, rad * 0.24, rad * 0.24),
    );
  }

  // Indigo diamond-in-frame & corner joinery brackets
  for (const y of sideMids) {
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      diamondPath(x, y, layout.sideMotifR * 0.45, layout.sideMotifR * 0.45),
    );
  }
  if (size >= 5) {
    const topY = layout.sideY0 + 5.5;
    const botY = layout.sideY1 - 5.5;
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      steppedDecoPath(x, topY, 4.4, 3.4, 1.4, 1.4),
    );
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      steppedDecoPath(x, botY, 4.4, 3.4, 1.4, 1.4),
    );
  }

  // Washi cream inner seigaiha arcs & kumiko center squares (sizes 3..6)
  if (size >= 3) {
    for (const y of sideYs) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        rectPath(x - 1.2, y - 1.2, 2.4, 2.4),
      );
    }
    if (size === 6) {
      for (const y of sideYs) {
        pushMirroredDirectional(b.sideHighlight, layout.sideWidth - 3.2, (ex, dir) =>
          seigaihaFanPath(ex, y, 1.8, 4.4, dir),
        );
      }
    }
  }

  // Serene stepping-stone & diamond-crest central runner
  addRunnerFrame(b.runnerPrimary, size, layout);
  for (const y of runYs) {
    b.runnerPrimary.push(
      octagonPath(RUNNER_CX, y, layout.runnerMotifR, layout.runnerMotifR * 0.9, 0.35),
    );
    b.runnerAccent.push(
      diamondPath(RUNNER_CX, y, layout.runnerMotifR * 0.42, layout.runnerMotifR * 0.42),
    );
  }
  addRunnerEndCaps(b.runnerAccent, size, layout, false);

  return finalizeLayers([
    { color: theme.borderAccent, opacity: 0.28, subpaths: b.sideBase },
    { color: theme.hoodAccent, opacity: 0.38, subpaths: b.sidePrimary },
    { color: theme.borderAccent, opacity: 0.42, subpaths: b.sideAccent },
    { color: theme.wallColor, opacity: 0.4, subpaths: b.sideHighlight },
    { color: theme.hoodAccent, opacity: 0.18, subpaths: b.runnerPrimary },
    { color: theme.borderAccent, opacity: 0.21, subpaths: b.runnerAccent },
  ]);
}

// --- City 3: Berlin · Kreuzberg (Gründerzeit octagonal terrazzo & Jugendstil runner) ---

function buildBerlin(size: number, layout: SizeLayout): readonly RestaurantTrimPath[] {
  const theme = getCountryTheme(3);
  const b = emptyBuckets();
  const sideYs = motifCenters(layout.sideY0, layout.sideY1, layout.sidePad, layout.sideMotifs);
  const sideMids = midpoints(sideYs);
  const runYs = motifCenters(layout.runnerY0, layout.runnerY1, layout.runnerPad, layout.runnerMotifs);

  addSideRails(b.sideBase, size, layout);

  if (size >= 4) {
    // Stepped Gründerzeit vestibule brackets
    const bracketX = size === 6 ? 4.3 : 2.6;
    const bracketW = size === 6 ? 1.1 : 1.3;
    for (const y of sideYs) {
      pushMirroredRect(b.sideBase, bracketX, y - 6.0, bracketW, 2.0);
      pushMirroredRect(b.sideBase, bracketX, y + 4.0, bracketW, 2.0);
    }
  }

  // Octagonal terrazzo tiles
  for (const y of sideYs) {
    pushMirroredPair(b.sidePrimary, layout.sideCx, (x) =>
      octagonPath(x, y, layout.sideMotifR * 0.92, layout.sideMotifR * 0.98, 0.45),
    );
  }

  // Checkerboard warm bronze diamond cabochons between octagons
  for (const y of sideMids) {
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      diamondPath(x, y, layout.sideMotifR * 0.48, layout.sideMotifR * 0.54),
    );
  }
  if (size >= 5) {
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      octagonPath(x, layout.sideY0 + 5.5, 4.2, 3.6, 0.45),
    );
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      octagonPath(x, layout.sideY1 - 5.5, 4.2, 3.6, 0.45),
    );
  }

  // Altbau cream inner terrazzo highlights (sizes 3..6)
  if (size >= 3) {
    for (const y of sideYs) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, y, layout.sideMotifR * 0.34, layout.sideMotifR * 0.38),
      );
    }
    if (size === 6) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, layout.sideY0 + 5.5, 1.6, 1.4),
      );
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, layout.sideY1 - 5.5, 1.6, 1.4),
      );
    }
  }

  // Jugendstil stepped-bar & lozenge runner
  addRunnerFrame(b.runnerPrimary, size, layout);
  for (const y of runYs) {
    b.runnerPrimary.push(
      octagonPath(RUNNER_CX, y, layout.runnerMotifR * 0.9, layout.runnerMotifR * 1.15, 0.44),
    );
    b.runnerAccent.push(
      diamondPath(RUNNER_CX, y, layout.runnerMotifR * 0.42, layout.runnerMotifR * 0.56),
    );
  }
  addRunnerEndCaps(b.runnerAccent, size, layout, true);

  return finalizeLayers([
    { color: theme.borderAccent, opacity: 0.27, subpaths: b.sideBase },
    { color: theme.borderAccent, opacity: 0.42, subpaths: b.sidePrimary },
    { color: theme.hoodAccent, opacity: 0.36, subpaths: b.sideAccent },
    { color: theme.wallColor, opacity: 0.4, subpaths: b.sideHighlight },
    { color: theme.borderAccent, opacity: 0.18, subpaths: b.runnerPrimary },
    { color: theme.hoodAccent, opacity: 0.22, subpaths: b.runnerAccent },
  ]);
}

// --- City 4: Madrid · La Latina (Azulejo cobalt & terracotta Moorish quatrefoils) ---

function buildMadrid(size: number, layout: SizeLayout): readonly RestaurantTrimPath[] {
  const theme = getCountryTheme(4);
  const b = emptyBuckets();
  const sideYs = motifCenters(layout.sideY0, layout.sideY1, layout.sidePad, layout.sideMotifs);
  const sideMids = midpoints(sideYs);
  const runYs = motifCenters(layout.runnerY0, layout.runnerY1, layout.runnerPad, layout.runnerMotifs);

  addSideRails(b.sideBase, size, layout);

  // Arched tile niches along the inner rail
  if (size >= 3) {
    const archEdge = layout.sideWidth - (size === 6 ? 3.2 : 2.6);
    const archReach = size === 6 ? 3.2 : 2.6;
    const archHalfH = size >= 5 ? 8.0 : 6.8;
    for (const y of sideYs) {
      pushMirroredDirectional(b.sideBase, archEdge, (ex, dir) =>
        ogeeArchPath(ex, y, archReach, archHalfH, dir),
      );
    }
  }

  // 4-petal Moorish quatrefoils
  for (const y of sideYs) {
    pushMirroredPair(b.sidePrimary, layout.sideCx, (x) =>
      quatrefoilPath(x, y, layout.sideMotifR, layout.sideMotifR),
    );
  }

  // Terracotta petal-diamonds between quatrefoils + arched finials
  for (const y of sideMids) {
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      diamondPath(x, y, layout.sideMotifR * 0.46, layout.sideMotifR * 0.46),
    );
  }
  if (size >= 5) {
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      quatrefoilPath(x, layout.sideY0 + 5.5, 4.0, 3.6),
    );
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      quatrefoilPath(x, layout.sideY1 - 5.5, 4.0, 3.6),
    );
  }

  // Whitewash limestone quatrefoil centers (sizes 3..6)
  if (size >= 3) {
    for (const y of sideYs) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, y, layout.sideMotifR * 0.3, layout.sideMotifR * 0.3),
      );
    }
    if (size === 6) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, layout.sideY0 + 5.5, 1.4, 1.4),
      );
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, layout.sideY1 - 5.5, 1.4, 1.4),
      );
    }
  }

  // Courtyard petal-tile runner
  addRunnerFrame(b.runnerPrimary, size, layout);
  for (const y of runYs) {
    b.runnerPrimary.push(
      size === 2
        ? diamondPath(RUNNER_CX, y, layout.runnerMotifR, layout.runnerMotifR)
        : quatrefoilPath(RUNNER_CX, y, layout.runnerMotifR, layout.runnerMotifR),
    );
    b.runnerAccent.push(
      diamondPath(RUNNER_CX, y, layout.runnerMotifR * 0.36, layout.runnerMotifR * 0.36),
    );
  }
  addRunnerEndCaps(b.runnerAccent, size, layout, true);

  return finalizeLayers([
    { color: theme.borderAccent, opacity: 0.26, subpaths: b.sideBase },
    { color: theme.borderAccent, opacity: 0.42, subpaths: b.sidePrimary },
    { color: theme.hoodAccent, opacity: 0.36, subpaths: b.sideAccent },
    { color: theme.wallColor, opacity: 0.4, subpaths: b.sideHighlight },
    { color: theme.borderAccent, opacity: 0.18, subpaths: b.runnerPrimary },
    { color: theme.hoodAccent, opacity: 0.21, subpaths: b.runnerAccent },
  ]);
}

// --- City 5: São Paulo · Bixiga (Calçadão wave ribbons & tropical diamond-leaf tiles) ---

function buildSaoPaulo(size: number, layout: SizeLayout): readonly RestaurantTrimPath[] {
  const theme = getCountryTheme(5);
  const b = emptyBuckets();
  const sideYs = motifCenters(layout.sideY0, layout.sideY1, layout.sidePad, layout.sideMotifs);
  const sideMids = midpoints(sideYs);
  const runYs = motifCenters(layout.runnerY0, layout.runnerY1, layout.runnerPad, layout.runnerMotifs);

  addSideRails(b.sideBase, size, layout);

  // Flowing Paulista calçadão wave ribbon down the border
  const waveWidth = 1.4 + (size - 2) * 0.3;
  const waveAmp = 2.4 + (size - 2) * 0.55;
  const sideWaves = Math.max(4, layout.sideMotifs * 2);
  pushMirroredPair(b.sideBase, layout.sideCx, (x) => {
    const mirrorSign: 1 | -1 = x < WORLD_WIDTH * 0.5 ? 1 : -1;
    return waveRibbonPath(
      x,
      layout.sideY0 + 10,
      layout.sideY1 - 10,
      waveWidth,
      waveAmp,
      sideWaves,
      mirrorSign,
    );
  });

  // Tropical emerald diamond-leaf tiles along the wave
  for (const y of sideYs) {
    pushMirroredPair(b.sidePrimary, layout.sideCx, (x) =>
      leafTilePath(x, y, layout.sideMotifR * 0.78, layout.sideMotifR * 1.05),
    );
  }

  // Marigold diamond/sunburst accents between leaves + corner finials
  for (const y of sideMids) {
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      diamondPath(x, y, layout.sideMotifR * 0.44, layout.sideMotifR * 0.54),
    );
  }
  if (size >= 5) {
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      star8Path(x, layout.sideY0 + 5.5, 4.0, 2.0),
    );
    pushMirroredPair(b.sideAccent, layout.sideCx, (x) =>
      star8Path(x, layout.sideY1 - 5.5, 4.0, 2.0),
    );
  }

  // Pale calçadão stone leaf-vein highlights (sizes 3..6)
  if (size >= 3) {
    for (const y of sideYs) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, y, layout.sideMotifR * 0.28, layout.sideMotifR * 0.44),
      );
    }
    if (size === 6) {
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, layout.sideY0 + 5.5, 1.4, 1.4),
      );
      pushMirroredPair(b.sideHighlight, layout.sideCx, (x) =>
        diamondPath(x, layout.sideY1 - 5.5, 1.4, 1.4),
      );
    }
  }

  // Undulating central wave-ribbon & marigold sunburst runner
  addRunnerFrame(b.runnerPrimary, size, layout);
  const runWaveW = 1.4 + (size - 2) * 0.25;
  const runWaveAmp = 2.6 + (size - 2) * 0.8;
  b.runnerPrimary.push(
    waveRibbonPath(
      RUNNER_CX,
      layout.runnerY0 + 8,
      layout.runnerY1 - 8,
      runWaveW,
      runWaveAmp,
      Math.max(4, layout.runnerMotifs * 2),
      1,
    ),
  );
  for (const y of runYs) {
    b.runnerAccent.push(
      size >= 4
        ? star8Path(RUNNER_CX, y, layout.runnerMotifR * 0.72, layout.runnerMotifR * 0.36)
        : leafTilePath(RUNNER_CX, y, layout.runnerMotifR * 0.6, layout.runnerMotifR * 0.8),
    );
  }
  addRunnerEndCaps(b.runnerAccent, size, layout, true);

  return finalizeLayers([
    { color: theme.borderAccent, opacity: 0.26, subpaths: b.sideBase },
    { color: theme.borderAccent, opacity: 0.42, subpaths: b.sidePrimary },
    { color: theme.hoodAccent, opacity: 0.38, subpaths: b.sideAccent },
    { color: theme.wallColor, opacity: 0.4, subpaths: b.sideHighlight },
    { color: theme.borderAccent, opacity: 0.18, subpaths: b.runnerPrimary },
    { color: theme.hoodAccent, opacity: 0.22, subpaths: b.runnerAccent },
  ]);
}

type CityTrimBuilder = (size: number, layout: SizeLayout) => readonly RestaurantTrimPath[];

const CITY_BUILDERS: readonly CityTrimBuilder[] = [
  buildIstanbul,
  buildNewYork,
  buildOsaka,
  buildBerlin,
  buildMadrid,
  buildSaoPaulo,
];

/**
 * Returns 5-6 grouped closed SVG paths for the city's architectural side borders
 * and central floor runner, scaled by restaurant size (2..6) and memoized.
 */
export function restaurantTrim(
  cityIndex: number,
  size: number,
): readonly { d: string; color: string; opacity: number }[] {
  const clampedCity = clampInt(cityIndex, 0, CITY_COUNT - 1);
  const clampedSize = clampInt(size, MIN_SIZE, MAX_SIZE);
  const cacheIdx = clampedCity * (MAX_SIZE - MIN_SIZE + 1) + (clampedSize - MIN_SIZE);

  const cached = TRIM_CACHE[cacheIdx];
  if (cached !== undefined) {
    return cached;
  }

  const layout = SIZE_LAYOUTS[clampedSize - MIN_SIZE];
  const result = CITY_BUILDERS[clampedCity](clampedSize, layout);
  TRIM_CACHE[cacheIdx] = result;
  return result;
}
