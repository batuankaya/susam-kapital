// Shared Susam Kapital palette, lighting, and material helpers for Three.js 0.187 offline rendering.
import * as THREE from 'three';

export const PALETTE = {
  cream: 0xfff3d6,     // Kireç kremi #FFF3D6
  creamLight: 0xfffdf0,
  creamDark: 0xf0dec0,
  cini: 0x006d68,      // Çini #006D68
  ciniLight: 0x008c91,
  ciniDark: 0x004d49,
  copper: 0xe37932,    // Bakır #E37932
  copperLight: 0xf0944e,
  copperDark: 0xb8561e,
  sesame: 0xffb51b,    // Susam #FFB51B
  sesameLight: 0xffd384,
  sesameDark: 0xd48e0e,
  ink: 0x351b19,       // Kahve mürekkep #351B19
  inkLight: 0x582619,
  inkDark: 0x261210,
  tulipRed: 0xdd402b,  // Lale accent #DD402B
  tulipCream: 0xfffdf0,
  wood: 0xaf5426,
  woodDark: 0x7d3917,
  woodLight: 0xc9733c,
  stone: 0xf3c47b,
  stoneDark: 0xdeaa64,
  stoneLight: 0xf9dca3,
  grout: 0xdeaa64,
  terracotta: 0xda5734,
  light: 0xffd384,
  amberLight: 0xffd384,
  shadow: 0x582619,
  menu: 0xfff3d6,
  text: 0x351b19,
  cta: 0xffb51b,
  tip: 0x137344,
  success: 0x137344,
  error: 0xae3027,
  pistachio: 0x6aa84f,
  parsley: 0x3b7a37,
  tomato: 0xc73b2b,
  lemon: 0xf2d146,
  yogurt: 0xfaf7f0,
  meat: 0x7c462b,
  meatDark: 0x572e1a,
  mussel: 0x232d3b,
  brass: 0xe09f2d,
  gold: 0xffb51b,
  silver: 0xd6d3ce,
  glass: 0xe4f1ef,
  white: 0xfffdf0,
  clothLocked: 0xccaa83,
  clothStripe: 0xb5926b,
  chefWhite: 0xfffdf0,
  chefFular: 0xdd402b,
  waiterVest: 0x008c91,
  waiterPants: 0x203555,
  waiterSash: 0xffb51b,
  customer1Skin: 0xf3b57e,
  customer1Hair: 0x663721,
  customer2Skin: 0x965335,
  customer2Hair: 0x302022,
  offererPurple: 0x6a2e7a,
};

// --- Warm production palette A / comparison palette B (97). B differs from A only in stone, terracotta, light. ---
export const PALETTE_PRESETS = Object.freeze({
  A: Object.freeze({
    stone: 0xf3c47b,
    stoneDark: 0xdeaa64,
    grout: 0xdeaa64,
    terracotta: 0xda5734,
    wood: 0xaf5426,
    copper: 0xe37932,
    light: 0xffd384,
    amberLight: 0xffd384,
    shadow: 0x582619,
    cream: 0xfff3d6,
    menu: 0xfff3d6,
    text: 0x351b19,
    cta: 0xffb51b,
    cini: 0x006d68,
    tip: 0x137344,
    success: 0x137344,
    error: 0xae3027,
    clothLocked: 0xccaa83,
  }),
  B: Object.freeze({
    stone: 0xffda96,
    stoneDark: 0xdeaa64,
    grout: 0xdeaa64,
    terracotta: 0xef6538,
    wood: 0xaf5426,
    copper: 0xe37932,
    light: 0xffe1a6,
    amberLight: 0xffe1a6,
    shadow: 0x582619,
    cream: 0xfff3d6,
    menu: 0xfff3d6,
    text: 0x351b19,
    cta: 0xffb51b,
    cini: 0x006d68,
    tip: 0x137344,
    success: 0x137344,
    error: 0xae3027,
    clothLocked: 0xccaa83,
  }),
});
export const PALETTE_SETS = PALETTE_PRESETS;
export const SHADOW_OPACITY = 0.2;
let activePreset = 'A';
const paletteListeners = new Set();

export const getPalettePreset = () => activePreset;

export function onPaletteChange(fn) {
  if (typeof fn !== 'function') throw new TypeError('onPaletteChange listener must be a function');
  paletteListeners.add(fn);
  return () => {
    paletteListeners.delete(fn);
  };
}

export function getPaletteHex(key) {
  if (!(key in PALETTE) || typeof PALETTE[key] !== 'number') {
    throw new Error(`unknown palette key ${key}`);
  }
  return `#${PALETTE[key].toString(16).padStart(6, '0')}`;
}

export function setPalettePreset(preset = 'A') {
  if (!PALETTE_PRESETS[preset]) throw new Error(`unknown palette preset ${preset}`);
  activePreset = preset;
  Object.assign(PALETTE, PALETTE_PRESETS[preset]);
  for (const fn of paletteListeners) {
    fn(preset);
  }
  return preset;
}
setPalettePreset('A');

/** Hareketli sıra (satır sırası): E, SE, S, SW, W, NW, N, NE. Ekranda E sağ, S aşağı, W sol, N yukarı. */
export const DIRS_8 = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
export const ALL_DIRS = DIRS_8;
/** Yön -> ekran açısı (derece, y aşağı, saat yönü): E=0, SE=45, S=90 ... NE=315. */
export const DIR_SCREEN_DEG = { E: 0, SE: 45, S: 90, SW: 135, W: 180, NW: 225, N: 270, NE: 315 };
export const PITCH_DEG = 40;

/**
 * Yaw (derece) such that a model whose FRONT axis is local +Z has the projection of its forward
 * vector on screen at exactly the wanted screen angle for the given camera pitch.
 * Ground vector (fx, fz) projects to screen (fx, fz * sin(pitch)) with y down, so
 * fx = cos(phi), fz = sin(phi) / sin(pitch), yaw = atan2(fx, fz).
 * (Three.js rotation.y = yaw maps local +Z to (sin yaw, 0, cos yaw).)
 */
export function dirYawDeg(dir, pitchDeg = PITCH_DEG) {
  const phi = (DIR_SCREEN_DEG[dir] * Math.PI) / 180;
  const sp = Math.sin((pitchDeg * Math.PI) / 180);
  const fx = Math.cos(phi);
  const fz = Math.sin(phi) / sp;
  const yaw = (Math.atan2(Math.abs(fx) < 1e-12 ? 0 : fx, Math.abs(fz) < 1e-12 ? 0 : fz) * 180) / Math.PI;
  return (yaw + 360) % 360;
}

export const DIR_YAW_DEG = Object.fromEntries(DIRS_8.map((d) => [d, dirYawDeg(d)]));

/** Screen angle (deg, 0..360, y down) of a world ground vector seen by the calibrated camera. */
export function screenAngleOfGround(fx, fz, pitchDeg = PITCH_DEG) {
  const sp = Math.sin((pitchDeg * Math.PI) / 180);
  const a = (Math.atan2(fz * sp, fx) * 180) / Math.PI;
  return (a + 360) % 360;
}

// ---------------------------------------------------------------------------
// Atlas grid helpers shared by the page renderer, render.mjs and verify.mjs, so that all three
// use the SAME physical row/column: row = clip.row + dirIndex, col = (clip.colStart ?? 0) + frame.
// ---------------------------------------------------------------------------
export const clipColStart = (clip) => clip.colStart ?? 0;

/** Physical cell of (clip, dirIndex, frame). */
export function physicalCell(clip, dirIndex, frame) {
  return { row: clip.row + dirIndex, col: clipColStart(clip) + frame };
}

/** Real column/row count of an atlas from its clips (cols may be forced by the job/entry). */
export function atlasGrid(clips, dirCount, forcedCols) {
  let rows = 0;
  let cols = 1;
  for (const c of clips) {
    if (c.aliasOnly) continue;
    rows = Math.max(rows, c.row + dirCount);
    cols = Math.max(cols, clipColStart(c) + c.frames);
  }
  return { rows, cols: forcedCols ?? cols };
}

/** Returns an array of error strings: bounds overflow, overlapping clips, bad numbers. */
export function validateClipLayout(name, clips, dirCount, cols, rows) {
  const errors = [];
  const seen = new Map();
  for (const c of clips) {
    if (c.aliasOnly) continue;
    if (![c.row, c.frames, c.fps].every(Number.isInteger) || c.frames < 1 || c.row < 0 || clipColStart(c) < 0) {
      errors.push(`${name}.${c.name}: invalid row/colStart/frames/fps`);
      continue;
    }
    if (clipColStart(c) + c.frames > cols) {
      errors.push(`${name}.${c.name}: colStart ${clipColStart(c)} + frames ${c.frames} exceeds cols ${cols}`);
    }
    if (c.row + dirCount > rows) {
      errors.push(`${name}.${c.name}: row ${c.row} + ${dirCount} dirs exceeds rows ${rows}`);
    }
    for (let d = 0; d < dirCount; d++) {
      for (let f = 0; f < c.frames; f++) {
        const { row, col } = physicalCell(c, d, f);
        const k = `${row},${col}`;
        if (seen.has(k)) errors.push(`${name}: cell (${row},${col}) used by both ${seen.get(k)} and ${c.name}`);
        else seen.set(k, c.name);
      }
    }
  }
  return errors;
}

/** Standard matte material matching Astra's warm matte miniature style. */
export function matte(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.84,
    metalness: 0.04,
    ...extra,
  });
}

/** Satin/metallic material for copper hoods, brass trim, keys, trays. */
export function metal(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.38,
    metalness: 0.42,
    ...extra,
  });
}

/** Glazed ceramic material for çini tiles & plates. */
export function ceramic(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.45,
    metalness: 0.06,
    ...extra,
  });
}

/** Semi-transparent glass for bakery vitrines. */
export function glass(color = PALETTE.glass, opacity = 0.36) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.18,
    metalness: 0.1,
    transparent: true,
    opacity,
    depthWrite: false,
  });
}

/** Warm top-left key light + warm right fill light + subtle rim light. */
export function setupStudioScene(presetOrOptions) {
  const preset = typeof presetOrOptions === 'string' ? presetOrOptions : presetOrOptions?.palette;
  if (preset) setPalettePreset(preset);
  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xfff4de, 0xb8865c, 1.38);
  scene.add(hemi);

  // Key light from the upper left (shadows fall to the lower right), warm amber from the palette.
  const key = new THREE.DirectionalLight(PALETTE.light, 2.15);
  key.position.set(-5.5, 8.5, 5.5);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xffe9cc, 0.78);
  fill.position.set(6.5, 4.2, 2.2);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xfff0d4, 0.42);
  rim.position.set(-2.0, 4.0, -6.5);
  scene.add(rim);

  return scene;
}

/**
 * Calibrated fixed 3/4 orthographic camera (40 deg pitch) that projects world (0,0,0)
 * onto exact pixel (footX, footY) inside a (cellW x cellH) frame.
 */
export function makeCalibratedCamera({
  cellW = 128,
  cellH = 128,
  footX = 64,
  footY = 108,
  viewH = 1.06,
  pitchDeg = 40,
}) {
  const pitch = THREE.MathUtils.degToRad(pitchDeg);
  const aspect = cellW / cellH;
  const halfH = viewH / 2;
  const halfW = halfH * aspect;

  // NDC for world (0,0,0) to land at (footX, footY)
  const ndcX = (2 * footX) / cellW - 1;
  const ndcY = 1 - (2 * footY) / cellH;

  // Projecting (0,0,0) onto camera up (0, cos(p), -sin(p)):
  // v_cam = -targetY * cos(p) = ndcY * halfH  =>  targetY = -ndcY * halfH / cos(p)
  const targetX = -ndcX * halfW;
  const targetY = (-ndcY * halfH) / Math.cos(pitch);

  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.01, 100);
  const dist = 12;
  cam.position.set(targetX, targetY + Math.sin(pitch) * dist, Math.cos(pitch) * dist);
  cam.lookAt(targetX, targetY, 0);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

/** Project a 3D world position to integer [x, y] pixel coordinates inside cellW x cellH. */
export function projectToCell(worldPos, cam, cellW, cellH) {
  const v = worldPos.clone().project(cam);
  const x = Math.round(((v.x + 1) * 0.5) * cellW);
  const y = Math.round(((1 - v.y) * 0.5) * cellH);
  return [x, y];
}

/** Subtle contact shadow disc baked ONLY onto static furniture/props (never moving characters). */
export function makeContactShadow(rx, rz, opacity = SHADOW_OPACITY, y = 0.003) {
  const geo = new THREE.CircleGeometry(1, 32);
  geo.rotateX(-Math.PI / 2);
  geo.scale(rx, 1, rz);
  const mat = new THREE.MeshBasicMaterial({
    color: PALETTE.shadow,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  return mesh;
}

/** Create a clean procedural striped/patterned CanvasTexture. */
export function makeCanvasTexture(width, height, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
