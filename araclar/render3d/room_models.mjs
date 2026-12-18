// Procedural Three.js 0.187 architectural room, furniture, station, crate, key & icon models
// for Susam Kapital (Kadikoy · Tur 3).
// Palette & style match 79_astra_3d_karar.md: warm matte miniature aesthetic, 40 deg orthographic.
import * as THREE from 'three';
import {
  PALETTE,
  SHADOW_OPACITY,
  onPaletteChange,
  setPalettePreset,
  getPaletteHex,
  matte,
  metal,
  ceramic,
  glass,
  makeContactShadow,
  makeCanvasTexture,
} from './palette.mjs';

export const ROOM_MODEL_SPECS = {
  room_tr_bg: {
    cell: [750, 920],
    foot: [0, 0],
    viewH: 460,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_bg',
    grounded: false,
  },
  oven_stone: {
    cell: [256, 256],
    foot: [128, 224],
    viewH: 1.92,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  sign_susam: {
    cell: [192, 128],
    foot: [96, 112],
    viewH: 0.96,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  station_locked: {
    cell: [128, 128],
    foot: [64, 112],
    viewH: 1.06,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  station_tr_1: {
    cell: [128, 128],
    foot: [64, 112],
    viewH: 1.06,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  station_tr_2: {
    cell: [128, 128],
    foot: [64, 112],
    viewH: 1.06,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  station_tr_3: {
    cell: [128, 128],
    foot: [64, 112],
    viewH: 1.06,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  station_tr_4: {
    cell: [128, 128],
    foot: [64, 112],
    viewH: 1.06,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  station_tr_5: {
    cell: [128, 128],
    foot: [64, 112],
    viewH: 1.06,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  station_tr_6: {
    cell: [128, 128],
    foot: [64, 112],
    viewH: 1.06,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  counter_prep: {
    cell: [640, 128],
    foot: [320, 112],
    viewH: 0.86,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  pass_shelf: {
    cell: [512, 128],
    foot: [256, 112],
    viewH: 0.84,
    pitchDeg: 40,
    yawDeg: 0,
    kind: 'room_prop',
    grounded: true,
  },
  table_open: {
    cell: [160, 128],
    foot: [80, 108],
    viewH: 0.88,
    pitchDeg: 40,
    yawDeg: 14,
    kind: 'room_prop',
    grounded: true,
  },
  table_locked: {
    cell: [160, 128],
    foot: [80, 108],
    viewH: 0.88,
    pitchDeg: 40,
    yawDeg: 14,
    kind: 'room_prop',
    grounded: true,
  },
  chair_back: {
    cell: [96, 96],
    foot: [48, 80],
    viewH: 0.82,
    pitchDeg: 40,
    yawDeg: 18,
    kind: 'room_prop',
    grounded: true,
  },
  chair_front: {
    cell: [96, 96],
    foot: [48, 80],
    viewH: 0.82,
    pitchDeg: 40,
    yawDeg: 18,
    kind: 'room_prop',
    grounded: true,
  },
  chair_front_backrest: {
    cell: [96, 96],
    foot: [48, 80],
    viewH: 0.82,
    pitchDeg: 40,
    yawDeg: 18,
    kind: 'room_prop',
    grounded: true,
  },
  icon_lock: {
    cell: [128, 128],
    foot: [64, 64],
    viewH: 0.9,
    pitchDeg: 40,
    yawDeg: 24,
    kind: 'room_prop',
    grounded: false,
    paddingFrac: 0.04,
  },
  icon_tip: {
    cell: [128, 128],
    foot: [64, 64],
    viewH: 0.9,
    pitchDeg: 40,
    yawDeg: 24,
    kind: 'room_prop',
    grounded: false,
    paddingFrac: 0.02,
  },
  crate_copper_closed: {
    cell: [256, 256],
    foot: [128, 128],
    viewH: 1.15,
    pitchDeg: 40,
    yawDeg: 28,
    kind: 'room_prop',
    grounded: false,
    paddingFrac: 0.06,
  },
  crate_copper_open: {
    cell: [256, 256],
    foot: [128, 128],
    viewH: 1.25,
    pitchDeg: 40,
    yawDeg: 28,
    kind: 'room_prop',
    grounded: false,
    paddingFrac: 0.04,
  },
  crate_cini_closed: {
    cell: [256, 256],
    foot: [128, 128],
    viewH: 1.15,
    pitchDeg: 40,
    yawDeg: 28,
    kind: 'room_prop',
    grounded: false,
    paddingFrac: 0.06,
  },
  crate_cini_open: {
    cell: [256, 256],
    foot: [128, 128],
    viewH: 1.25,
    pitchDeg: 40,
    yawDeg: 28,
    kind: 'room_prop',
    grounded: false,
    paddingFrac: 0.04,
  },
  key_copper: {
    cell: [128, 128],
    foot: [64, 64],
    viewH: 0.9,
    pitchDeg: 40,
    yawDeg: 18,
    kind: 'room_prop',
    grounded: false,
    paddingFrac: 0.04,
  },
  key_cini: {
    cell: [128, 128],
    foot: [64, 64],
    viewH: 0.9,
    pitchDeg: 40,
    yawDeg: 18,
    kind: 'room_prop',
    grounded: false,
    paddingFrac: 0.04,
  },
};

// ============================================================================
// SHARED PROCEDURAL TEXTURES & GEOMETRY HELPERS
// ============================================================================

const texCache = new Map();
onPaletteChange(() => texCache.clear());
function cachedTexture(key, width, height, drawFn) {
  if (texCache.has(key)) return texCache.get(key);
  const tex = makeCanvasTexture(width, height, drawFn);
  texCache.set(key, tex);
  return tex;
}

/** Convert numeric 0xRRGGBB or #RRGGBB string to normalized #rrggbb string. */
function toHexStr(c) {
  return typeof c === 'string' ? c : `#${(c >>> 0).toString(16).padStart(6, '0')}`;
}

/** Lighten (f > 0) or darken (f < 0) a #rrggbb hex color by factor f. */
function shadeHex(hexOrNum, f) {
  const hex = toHexStr(hexOrNum).replace('#', '');
  const n = parseInt(hex, 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  const adj = (ch) =>
    Math.max(0, Math.min(255, Math.round(f >= 0 ? ch + (255 - ch) * f : ch * (1 + f))));
  return `#${((1 << 24) | (adj(r) << 16) | (adj(g) << 8) | adj(b)).toString(16).slice(1)}`;
}

/** Blend two #rrggbb hex colors by t in [0, 1]. */
function mixHex(hexA, hexB, t) {
  const na = parseInt(toHexStr(hexA).replace('#', ''), 16);
  const nb = parseInt(toHexStr(hexB).replace('#', ''), 16);
  const ch = (shift) =>
    Math.round(((na >> shift) & 0xff) * (1 - t) + ((nb >> shift) & 0xff) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/** Create a beveled rounded-rectangle box centered in XZ, sitting with bottom at y=0. */
function makeRoundedBox(w, h, d, radius = 0.025, bevel = 0.008) {
  const hw = Math.max(0.005, w / 2 - bevel);
  const hd = Math.max(0.005, d / 2 - bevel);
  const r = Math.min(radius, hw * 0.85, hd * 0.85);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const depth = Math.max(0.004, h - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Repeating turquoise cini tile texture with geometric diamond & star motifs. */
function getCiniTileTexture(repeatX = 4, repeatY = 2) {
  const tex = cachedTexture('cini_tile_base', 256, 256, (ctx, w, h) => {
    const ciniHex = getPaletteHex('cini');
    const creamHex = getPaletteHex('cream');
    const ctaHex = getPaletteHex('cta');

    ctx.fillStyle = ciniHex;
    ctx.fillRect(0, 0, w, h);

    const cells = 2;
    const cw = w / cells;
    const ch = h / cells;
    for (let gy = 0; gy < cells; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        const x0 = gx * cw;
        const y0 = gy * ch;
        const cx = x0 + cw / 2;
        const cy = y0 + ch / 2;

        // Subtle glaze gradient
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cw * 0.7);
        grad.addColorStop(0, '#008C91');
        grad.addColorStop(1, '#004D49');
        ctx.fillStyle = grad;
        ctx.fillRect(x0 + 3, y0 + 3, cw - 6, ch - 6);

        // Cream border & grout line
        ctx.strokeStyle = creamHex;
        ctx.lineWidth = 3;
        ctx.strokeRect(x0 + 4, y0 + 4, cw - 8, ch - 8);

        // Geometric diamond motif
        ctx.fillStyle = creamHex;
        ctx.beginPath();
        ctx.moveTo(cx, cy - cw * 0.3);
        ctx.lineTo(cx + cw * 0.3, cy);
        ctx.lineTo(cx, cy + cw * 0.3);
        ctx.lineTo(cx - cw * 0.3, cy);
        ctx.closePath();
        ctx.fill();

        // Inner dark teal 8-point accent
        ctx.fillStyle = '#004D49';
        ctx.beginPath();
        ctx.moveTo(cx, cy - cw * 0.18);
        ctx.lineTo(cx + cw * 0.18, cy);
        ctx.lineTo(cx, cy + cw * 0.18);
        ctx.lineTo(cx - cw * 0.18, cy);
        ctx.closePath();
        ctx.fill();

        // Sesame-gold center dot
        ctx.fillStyle = ctaHex;
        ctx.beginPath();
        ctx.arc(cx, cy, cw * 0.065, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }).clone();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

/** Hammered copper texture with soft warm dimples. */
function getHammeredCopperTexture() {
  return cachedTexture('hammered_copper', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = getPaletteHex('copper');
    ctx.fillRect(0, 0, w, h);
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 240; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 6 + rnd() * 11;
      const light = rnd() > 0.5;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, light ? 'rgba(255, 211, 132, 0.30)' : 'rgba(125, 57, 23, 0.24)');
      g.addColorStop(1, 'rgba(227, 121, 50, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Woven linen cloth texture for locked stations & tables. */
function getLinenClothTexture() {
  return cachedTexture('linen_locked', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = getPaletteHex('clothLocked');
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#BC9A73';
    for (let y = 0; y < h; y += 16) {
      ctx.fillRect(0, y, w, 4);
    }
    ctx.fillStyle = 'rgba(255, 243, 214, 0.28)';
    for (let x = 0; x < w; x += 24) {
      ctx.fillRect(x, 0, 5, h);
    }
  });
}

/** Warm Kadikoy stone/brick masonry texture for the stone oven. */
function getBrickMasonryTexture() {
  return cachedTexture('brick_masonry', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = getPaletteHex('stoneDark');
    ctx.fillRect(0, 0, w, h);
    const rows = 8;
    const rh = h / rows;
    const cols = 4;
    const cw = w / cols;
    const terracotta = getPaletteHex('terracotta');
    const tones = [
      terracotta,
      shadeHex(terracotta, -0.1),
      getPaletteHex('copper'),
      getPaletteHex('wood'),
      getPaletteHex('stone'),
    ];
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        ctx.fillStyle = tones[(idx * 7 + r * 3) % tones.length];
        idx++;
        const bx = c * cw + off + 3;
        const by = r * rh + 3;
        ctx.beginPath();
        ctx.roundRect(bx, by, cw - 6, rh - 6, 4);
        ctx.fill();
      }
    }
  });
}

/** Sculpted golden sesame-ring emblem (braided gold ring + sesame seeds). */
function makeSesameEmblem(radius = 0.2, tube = 0.048, seedCount = 12) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube, 14, 28),
    metal(PALETTE.sesame, { roughness: 0.35, metalness: 0.38 })
  );
  g.add(ring);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.72, tube * 0.32, 10, 24),
    metal(PALETTE.brass, { roughness: 0.34, metalness: 0.45 })
  );
  g.add(innerRing);

  const seedMat = matte(PALETTE.creamLight, { roughness: 0.55 });
  const seedGeo = new THREE.SphereGeometry(tube * 0.42, 8, 6);
  seedGeo.scale(0.65, 1.25, 0.55);
  for (let i = 0; i < seedCount; i++) {
    const a = (i / seedCount) * Math.PI * 2;
    const seed = new THREE.Mesh(seedGeo, seedMat);
    seed.position.set(Math.cos(a) * radius, Math.sin(a) * radius, tube * 0.85);
    seed.rotation.z = a + 0.4;
    g.add(seed);
  }
  return g;
}

/** Build a single golden sesame simit ring. */
function makeSimitRing(radius = 0.068, tube = 0.02) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube, 10, 20),
    matte(PALETTE.sesameDark, { roughness: 0.65 })
  );
  ring.rotation.x = Math.PI / 2;
  g.add(ring);

  const glaze = new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube * 0.88, 8, 20),
    matte(PALETTE.sesame, { roughness: 0.58 })
  );
  glaze.rotation.x = Math.PI / 2;
  glaze.position.y = 0.004;
  g.add(glaze);

  const seedMat = matte(PALETTE.creamLight);
  const seedGeo = new THREE.SphereGeometry(tube * 0.32, 6, 5);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const s = new THREE.Mesh(seedGeo, seedMat);
    s.position.set(Math.cos(a) * radius, tube * 0.85, Math.sin(a) * radius);
    g.add(s);
  }
  return g;
}

/** 4-point sparkle star mesh for open crates & tip icon. */
function makeSparkleStar(size = 0.07, color = PALETTE.sesameLight) {
  const shape = new THREE.Shape();
  const inner = size * 0.28;
  shape.moveTo(0, size);
  shape.lineTo(inner, inner);
  shape.lineTo(size, 0);
  shape.lineTo(inner, -inner);
  shape.lineTo(0, -size);
  shape.lineTo(-inner, -inner);
  shape.lineTo(-size, 0);
  shape.lineTo(-inner, inner);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: size * 0.18,
    bevelEnabled: true,
    bevelSize: size * 0.04,
    bevelThickness: size * 0.04,
    bevelSegments: 1,
  });
  geo.center();
  return new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color })
  );
}

// ============================================================================
// ROOM BACKGROUND (750 x 920 Kadikoy Courtyard + Back Plaster/Cini Wall)
// ============================================================================

/**
 * Renders the 750x920 Kadikoy courtyard & wall backdrop into `canvas` via Three.js 0.187.
 * Top ~24% (y=0..220px): Kirec kremi #F6E8CF plaster wall, turquoise cini dado, warm pilasters & stone arches.
 * Lower ~76% (y=220..920px): Rear kitchen strip (220..420), service corridor (420..530),
 * sunlit Kadikoy stone courtyard with cini border (530..880) and arched stone entrance threshold (880..920).
 */
export function renderRoomTrBg(canvas, renderer, options = {}) {
  if (options?.palette) setPalettePreset(options.palette);

  const W = canvas.width || 750;
  const H = canvas.height || 920;

  const stoneHex = getPaletteHex('stone');
  const stoneDarkHex = getPaletteHex('stoneDark');
  const terracottaHex = getPaletteHex('terracotta');
  const creamHex = getPaletteHex('cream');
  const ciniHex = getPaletteHex('cini');
  const copperHex = getPaletteHex('copper');
  const woodHex = getPaletteHex('wood');
  const ctaHex = getPaletteHex('cta');

  // Build crisp architectural ground & wall textures
  const floorTex = makeCanvasTexture(W, 700, (ctx, fw, fh) => {
    // fh = 700 covers y = 220..920 of the 750x920 room
    // 1) Rear kitchen strip (local y: 0..200 -> screen y: 220..420)
    // Calm warm honey stone (stone slight light tone) with sparse subtle stoneDark grout lines
    ctx.fillStyle = shadeHex(stoneHex, 0.08);
    ctx.fillRect(0, 0, fw, 200);
    ctx.save();
    ctx.strokeStyle = stoneDarkHex;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.5;
    for (let ty = 66; ty < 200; ty += 66) {
      ctx.beginPath();
      ctx.moveTo(0, ty);
      ctx.lineTo(fw, ty);
      ctx.stroke();
    }
    for (let tx = 125; tx < fw; tx += 125) {
      ctx.beginPath();
      ctx.moveTo(tx, 0);
      ctx.lineTo(tx, 200);
      ctx.stroke();
    }
    ctx.restore();

    // 2) Central service corridor (local y: 200..310 -> screen y: 420..530)
    // Smooth calm lighter warm stone (stone + soft cream lift) with subtle thin stoneDark edge separators
    ctx.fillStyle = mixHex(stoneHex, creamHex, 0.34);
    ctx.fillRect(0, 200, fw, 110);
    ctx.fillStyle = stoneDarkHex;
    ctx.fillRect(0, 200, fw, 2);
    ctx.fillRect(0, 308, fw, 2);

    // 3) Front dining courtyard stone pavers (local y: 310..700 -> screen y: 530..920)
    // Calm honey bal tasi (PALETTE.stone) with sparse stoneDark grout joints and +-2-3% variation
    ctx.fillStyle = stoneHex;
    ctx.fillRect(0, 310, fw, fh - 310);

    const paverColors = [
      shadeHex(stoneHex, -0.025),
      stoneHex,
      shadeHex(stoneHex, 0.02),
      shadeHex(stoneHex, 0.03),
    ];
    const rowH = 65;
    const colW = 125;
    let seed = 17;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let r = 0; r < 6; r++) {
      const py = 310 + r * rowH;
      const offset = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= 6; c++) {
        const px = c * colW + offset;
        ctx.fillStyle = paverColors[Math.floor(rand() * paverColors.length)];
        ctx.fillRect(px + 1, py + 1, colW - 2, rowH - 2);
      }
    }
    // Sparse subtle stoneDark grout joints
    ctx.save();
    ctx.strokeStyle = stoneDarkHex;
    ctx.globalAlpha = 0.34;
    ctx.lineWidth = 1.5;
    for (let r = 1; r < 6; r++) {
      const py = 310 + r * rowH;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(fw, py);
      ctx.stroke();
    }
    for (let r = 0; r < 6; r++) {
      const py = 310 + r * rowH;
      const offset = (r % 2) * (colW * 0.5);
      for (let c = 0; c <= 6; c++) {
        const px = c * colW + offset;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, Math.min(fh, py + rowH));
        ctx.stroke();
      }
    }
    ctx.restore();

    // Edge-only cini ceramic border along outer left (0..34) and outer right (fw-34..fw) dining margins
    const stripW = 30;
    const drawEdgeCiniStrip = (xStart, innerEdgeX) => {
      ctx.fillStyle = ciniHex;
      ctx.fillRect(xStart, 310, stripW, fh - 310);
      ctx.fillStyle = creamHex;
      ctx.fillRect(innerEdgeX, 310, 2.5, fh - 310);

      const cx = xStart + stripW / 2;
      for (let y = 328; y < fh - 8; y += 32) {
        ctx.fillStyle = creamHex;
        ctx.beginPath();
        ctx.moveTo(cx, y - 5);
        ctx.lineTo(cx + 5, y);
        ctx.lineTo(cx, y + 5);
        ctx.lineTo(cx - 5, y);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = ctaHex;
        ctx.beginPath();
        ctx.arc(cx, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawEdgeCiniStrip(0, stripW);
    drawEdgeCiniStrip(fw - stripW, fw - stripW - 2.5);

    // Inviting arched stone doorway threshold centered at x = fw * 0.5 (x = 375)
    const dx = fw * 0.5;
    const dw = 176;
    const dy = fh - 56;
    ctx.fillStyle = stoneDarkHex;
    ctx.beginPath();
    ctx.roundRect(dx - dw / 2 - 10, dy - 8, dw + 20, 68, 12);
    ctx.fill();

    ctx.fillStyle = creamHex;
    ctx.beginPath();
    ctx.roundRect(dx - dw / 2, dy, dw, 60, 10);
    ctx.fill();

    // Thin copper & cini welcome accent strips
    ctx.fillStyle = copperHex;
    ctx.fillRect(dx - dw / 2 + 14, dy + 8, dw - 28, 4);
    ctx.fillStyle = ciniHex;
    ctx.fillRect(dx - dw / 2 + 14, dy + 15, dw - 28, 4);
  });

  const wallTex = makeCanvasTexture(W, 220, (ctx, ww, wh) => {
    // Warm #FFF3D6 lime-cream plaster wall (top 220px, no cold grays)
    const grad = ctx.createLinearGradient(0, 0, 0, wh);
    grad.addColorStop(0, shadeHex(creamHex, -0.04));
    grad.addColorStop(0.28, creamHex);
    grad.addColorStop(1, shadeHex(creamHex, -0.06));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ww, wh);

    // Terracotta tile eave cornice at very top (y: 0..16) with scalloped roof-tile ridges
    ctx.fillStyle = terracottaHex;
    ctx.fillRect(0, 0, ww, 11);
    const ridgeW = 20;
    for (let rx = 0; rx < ww + ridgeW; rx += ridgeW) {
      ctx.fillStyle = terracottaHex;
      ctx.beginPath();
      ctx.arc(rx + ridgeW * 0.5, 11, 5.5, 0, Math.PI, false);
      ctx.fill();
      ctx.strokeStyle = shadeHex(terracottaHex, -0.2);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(rx + ridgeW * 0.5, 11, 5.2, 0.15, Math.PI - 0.15, false);
      ctx.stroke();
    }

    // Three soft warm recessed stone arches across the plaster wall (x = 125, 375, 625)
    const archFill = mixHex(creamHex, stoneHex, 0.24);
    const archStroke = mixHex(creamHex, stoneDarkHex, 0.52);
    const archCenters = [125, 375, 625];
    for (const ax of archCenters) {
      ctx.fillStyle = archFill;
      ctx.beginPath();
      ctx.arc(ax, 94, 66, Math.PI, 0, false);
      ctx.lineTo(ax + 66, 164);
      ctx.lineTo(ax - 66, 164);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = archStroke;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(ax, 94, 66, Math.PI, 0, false);
      ctx.lineTo(ax + 66, 164);
      ctx.moveTo(ax - 66, 94);
      ctx.lineTo(ax - 66, 164);
      ctx.stroke();
    }

    // #006D68 cini ceramic wainscot / dado band along lower wall (y: 164..214)
    ctx.fillStyle = woodHex;
    ctx.fillRect(0, 159, ww, 5);
    ctx.fillStyle = ciniHex;
    ctx.fillRect(0, 164, ww, 50);
    ctx.fillStyle = stoneDarkHex;
    ctx.fillRect(0, 214, ww, 6);

    // Crisp geometric diamond tiles across dado
    const tw = 30;
    for (let x = 0; x < ww; x += tw) {
      ctx.strokeStyle = '#004D49';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, 167, tw - 4, 44);

      const cx = x + tw / 2;
      const cy = 189;
      ctx.fillStyle = creamHex;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11);
      ctx.lineTo(cx + 9, cy);
      ctx.lineTo(cx, cy + 11);
      ctx.lineTo(cx - 9, cy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = ctaHex;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Render in Three.js with gentle 3D pilasters, moldings, threshold steps & warm studio lights
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.cream);
  scene.add(new THREE.HemisphereLight(0xfff4de, 0xb8865c, 1.35));

  const key = new THREE.DirectionalLight(PALETTE.light, 1.15);
  key.position.set(-420, 520, 620);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xffe9cc, 0.52);
  fill.position.set(450, 220, 450);
  scene.add(fill);

  // Use straight orthographic projection spanning x: [-375, 375], y: [-460, 460]
  // where screen y=0..220 is top (world y: 460..240) and y=220..920 is floor (world y: 240..-460).
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 0.1, 2000);
  cam.position.set(0, 0, 500);
  cam.lookAt(0, 0, 0);

  // Floor plane (y_screen 220..920 => world y 240..-460, height 700, centered at y = -110)
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.9,
    metalness: 0.02,
  });
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(W + 4, 704), floorMat);
  floorMesh.position.set(0, -110, 0);
  scene.add(floorMesh);

  // Back wall plane (y_screen 0..220 => world y 460..240, height 220, centered at y = 350)
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const wallMesh = new THREE.Mesh(new THREE.PlaneGeometry(W + 4, 222), wallMat);
  wallMesh.position.set(0, 350, 2);
  scene.add(wallMesh);

  // Subtle 3D architectural reliefs: pilasters, dado cap ledge, floor step & entrance curb
  const pilasterMat = matte(PALETTE.cream, { roughness: 0.85 });
  const capMat = matte(PALETTE.wood, { roughness: 0.8 });
  for (const px of [-360, -125, 125, 360]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(22, 206, 14), pilasterMat);
    pil.position.set(px, 348, 8);
    scene.add(pil);

    const base = new THREE.Mesh(new THREE.BoxGeometry(28, 16, 18), matte(PALETTE.stoneDark));
    base.position.set(px, 248, 10);
    scene.add(base);
  }

  // Dado rail molding along wall
  const dadoRail = new THREE.Mesh(new THREE.BoxGeometry(W + 4, 6, 12), capMat);
  dadoRail.position.set(0, 302, 8);
  scene.add(dadoRail);

  // Subtle raised 3D stone threshold curbs centered at doorway x = 0 (screen x = 375)
  const curbL = new THREE.Mesh(new THREE.BoxGeometry(26, 56, 16), matte(PALETTE.stone));
  curbL.position.set(-96, -432, 8);
  const curbR = new THREE.Mesh(new THREE.BoxGeometry(26, 56, 16), matte(PALETTE.stone));
  curbR.position.set(96, -432, 8);
  scene.add(curbL, curbR);

  // Copper lantern sconces flanking center wall arch for warm Kadikoy evening glow
  for (const lx of [-125, 125]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(8, 14, 10), metal(PALETTE.text));
    bracket.position.set(lx, 368, 14);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(7, 5, 16, 6), metal(PALETTE.copper));
    lantern.position.set(lx, 378, 18);
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 4, 9, 6),
      new THREE.MeshBasicMaterial({ color: PALETTE.light })
    );
    glow.position.set(lx, 376, 19);
    scene.add(bracket, lantern, glow);
  }

  // Edge-only small terracotta potted olive/herb plants strictly in outer margins (x < 48 or x > 702)
  const potMat = matte(PALETTE.terracotta, { roughness: 0.82 });
  const soilMat = matte(PALETTE.text, { roughness: 0.9 });
  const leafDarkMat = matte(PALETTE.tip, { roughness: 0.82 });
  const leafWarmMat = matte(0x2e6e3e, { roughness: 0.82 });
  const plantShadowMat = new THREE.MeshBasicMaterial({
    color: PALETTE.shadow,
    transparent: true,
    opacity: SHADOW_OPACITY,
    depthWrite: false,
  });
  for (const [px, py] of [[-352, -75], [352, -75], [-352, -370], [352, -370]]) {
    const plant = new THREE.Group();
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(14, 16), plantShadowMat);
    shadow.position.set(2, -10, 0);
    plant.add(shadow);

    const pot = new THREE.Mesh(new THREE.CylinderGeometry(11, 8, 16, 12), potMat);
    pot.position.set(0, -2, 6);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 11.5, 3.5, 12), potMat);
    rim.position.set(0, 6.5, 6);
    const soil = new THREE.Mesh(new THREE.CircleGeometry(9.5, 10), soilMat);
    soil.rotation.x = -Math.PI / 2;
    soil.position.set(0, 8.3, 6);
    plant.add(pot, rim, soil);

    for (const [fx, fy, fz, fr, mat] of [
      [-6, 12, 5, 6.2, leafDarkMat],
      [6, 11, 7, 5.8, leafWarmMat],
      [0, 15, 6, 7.0, leafWarmMat],
      [-3, 18, 8, 5.2, leafDarkMat],
      [4, 17, 5, 5.0, leafDarkMat],
    ]) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(fr, 9, 7), mat);
      tuft.position.set(fx, fy, fz);
      plant.add(tuft);
    }

    plant.position.set(px, py, 4);
    scene.add(plant);
  }

  renderer.setSize(W, H, false);
  renderer.setClearColor(PALETTE.cream, 1);
  renderer.render(scene, cam);

  const ctx2d = canvas.getContext('2d');
  ctx2d.clearRect(0, 0, W, H);
  ctx2d.drawImage(renderer.domElement, 0, 0, W, H);
}

// ============================================================================
// 1. OVEN STONE (256x256, foot [128, 224])
// ============================================================================

function buildOvenStone() {
  const g = new THREE.Group();
  const brickMat = matte(PALETTE.white, { map: getBrickMasonryTexture(), roughness: 0.88 });
  const stoneMat = matte(PALETTE.stone, { roughness: 0.86 });
  const stoneLightMat = matte(PALETTE.stoneLight, { roughness: 0.84 });
  const copperMat = metal(PALETTE.white, { map: getHammeredCopperTexture(), roughness: 0.34, metalness: 0.45 });
  const brassMat = metal(PALETTE.brass, { roughness: 0.32, metalness: 0.5 });

  // Lower stone plinth with arched firewood storage nook
  const plinthBack = new THREE.Mesh(makeRoundedBox(1.16, 0.48, 0.54, 0.04, 0.015), stoneMat);
  plinthBack.position.z = -0.02;
  g.add(plinthBack);

  // Dark wood recess inside plinth
  const nookVoid = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.24), matte(PALETTE.inkDark));
  nookVoid.position.set(0, 0.19, 0.16);
  g.add(nookVoid);

  // Stacked firewood logs in nook
  const logGeo = new THREE.CylinderGeometry(0.042, 0.045, 0.24, 8);
  logGeo.rotateX(Math.PI / 2);
  const logMat = matte(PALETTE.woodDark);
  const cutMat = matte(PALETTE.woodLight);
  const logOffsets = [
    [-0.18, 0.09], [-0.09, 0.09], [0, 0.09], [0.09, 0.09], [0.18, 0.09],
    [-0.14, 0.165], [-0.045, 0.165], [0.05, 0.165], [0.14, 0.165],
    [-0.09, 0.24], [0, 0.24], [0.09, 0.24],
  ];
  for (const [lx, ly] of logOffsets) {
    const log = new THREE.Mesh(logGeo, logMat);
    log.position.set(lx, ly, 0.2);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.036, 8), cutMat);
    cap.position.set(lx, ly, 0.322);
    g.add(log, cap);
  }

  // Stone hearth counter slab at y=0.46..0.54
  const hearthSlab = new THREE.Mesh(makeRoundedBox(1.24, 0.09, 0.62, 0.04, 0.012), stoneLightMat);
  hearthSlab.position.set(0, 0.46, 0.02);
  g.add(hearthSlab);

  // Arched brick oven chamber body (y=0.54..1.08)
  const ovenBody = new THREE.Mesh(makeRoundedBox(1.06, 0.54, 0.5, 0.16, 0.02), brickMat);
  ovenBody.position.set(0, 0.54, -0.02);
  g.add(ovenBody);

  // Decorative brick arch frame around hearth mouth
  const archRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.048, 10, 18, Math.PI),
    matte(PALETTE.terracotta, { roughness: 0.78 })
  );
  archRing.position.set(0, 0.64, 0.24);
  g.add(archRing);

  // Recessed glowing amber hearth mouth
  const mouthBack = new THREE.Mesh(
    new THREE.CircleGeometry(0.21, 18, 0, Math.PI),
    new THREE.MeshBasicMaterial({ color: PALETTE.inkDark })
  );
  mouthBack.position.set(0, 0.64, 0.232);
  g.add(mouthBack);

  const fireGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 12, 10),
    new THREE.MeshBasicMaterial({ color: PALETTE.light })
  );
  fireGlow.scale.set(1.25, 0.72, 0.4);
  fireGlow.position.set(0, 0.65, 0.238);
  g.add(fireGlow);

  const emberCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.055, 0.06),
    new THREE.MeshBasicMaterial({ color: PALETTE.copperLight })
  );
  emberCore.position.set(0, 0.58, 0.24);
  g.add(emberCore);

  // Hearth mouth sill
  const sill = new THREE.Mesh(makeRoundedBox(0.56, 0.045, 0.14, 0.02, 0.008), stoneLightMat);
  sill.position.set(0, 0.55, 0.25);
  g.add(sill);

  // Iconic flared hammered copper exhaust hood (bakir davlumbaz) rising above!
  const hoodLip = new THREE.Mesh(makeRoundedBox(1.18, 0.055, 0.58, 0.05, 0.01), brassMat);
  hoodLip.position.set(0, 1.03, 0.01);
  g.add(hoodLip);

  const hoodSkirtGeo = new THREE.CylinderGeometry(0.24, 0.62, 0.34, 4);
  hoodSkirtGeo.rotateY(Math.PI / 4);
  hoodSkirtGeo.scale(1.18, 1, 0.62);
  const hoodSkirt = new THREE.Mesh(hoodSkirtGeo, copperMat);
  hoodSkirt.position.set(0, 1.24, -0.01);
  g.add(hoodSkirt);

  // Brass rivets along the front skirt lip
  const rivetGeo = new THREE.SphereGeometry(0.018, 8, 6);
  for (let i = -4; i <= 4; i++) {
    const rivet = new THREE.Mesh(rivetGeo, brassMat);
    rivet.position.set(i * 0.115, 1.058, 0.295);
    g.add(rivet);
  }

  // Copper flue collar & vertical chimney pipe
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.05, 16), brassMat);
  collar.position.set(0, 1.42, -0.02);
  g.add(collar);

  const flue = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.175, 0.24, 16), copperMat);
  flue.position.set(0, 1.54, -0.02);
  g.add(flue);

  const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.158, 0.02, 8, 18), brassMat);
  topRing.rotation.x = Math.PI / 2;
  topRing.position.set(0, 1.65, -0.02);
  g.add(topRing);

  g.add(makeContactShadow(0.62, 0.24, SHADOW_OPACITY));
  return g;
}

// ============================================================================
// 2. SIGN SUSAM (192x128, foot [96, 112])
// ============================================================================

function buildSignSusam() {
  const g = new THREE.Group();
  const brassMat = metal(PALETTE.brass, { roughness: 0.32, metalness: 0.48 });
  const inkMat = matte(PALETTE.ink, { roughness: 0.78 });
  const woodMat = matte(PALETTE.woodDark, { roughness: 0.82 });
  const ciniMat = ceramic(PALETTE.cini);

  // Brass outer frame plaque
  const frame = new THREE.Mesh(makeRoundedBox(1.26, 0.72, 0.08, 0.11, 0.016), brassMat);
  frame.position.set(0, 0.08, 0);
  g.add(frame);

  // Dark ink / walnut inner sign board
  const board = new THREE.Mesh(makeRoundedBox(1.14, 0.6, 0.075, 0.08, 0.012), inkMat);
  board.position.set(0, 0.14, 0.016);
  g.add(board);

  // Inner subtle warm wood bevel band
  const innerRim = new THREE.Mesh(makeRoundedBox(1.04, 0.5, 0.04, 0.06, 0.008), woodMat);
  innerRim.position.set(0, 0.19, 0.042);
  g.add(innerRim);

  // Central cream medallion disc behind sesame ring
  const med = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.025, 24), ceramic(PALETTE.creamLight));
  med.rotation.x = Math.PI / 2;
  med.position.set(0, 0.44, 0.056);
  g.add(med);

  // Sculpted golden sesame-ring emblem in the center
  const emblem = makeSesameEmblem(0.175, 0.04, 14);
  emblem.position.set(0, 0.44, 0.078);
  g.add(emblem);

  // Four turquoise cini corner diamond tiles
  const cornerGeo = new THREE.BoxGeometry(0.085, 0.085, 0.026);
  for (const cx of [-0.43, 0.43]) {
    for (const cy of [0.25, 0.63]) {
      const tile = new THREE.Mesh(cornerGeo, ciniMat);
      tile.position.set(cx, cy, 0.058);
      tile.rotation.z = Math.PI / 4;
      g.add(tile);

      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), brassMat);
      dot.position.set(cx, cy, 0.074);
      g.add(dot);
    }
  }

  // Two small brass mounting brackets at base
  for (const bx of [-0.36, 0.36]) {
    const footBrk = new THREE.Mesh(makeRoundedBox(0.09, 0.08, 0.1, 0.02, 0.008), brassMat);
    footBrk.position.set(bx, 0, 0);
    g.add(footBrk);
  }
  return g;
}

// ============================================================================
// 3..9. MODULAR RECIPE STATIONS (128x128, foot [64, 112])
// ============================================================================

/** Shared modular kitchen counter base (w=0.76, h=0.330, d=0.28). */
function makeStationCounterBase(accentColor = PALETTE.cini) {
  const g = new THREE.Group();
  const woodMat = matte(PALETTE.wood);
  const woodDarkMat = matte(PALETTE.woodDark);
  const topMat = matte(PALETTE.creamLight, { roughness: 0.65 });
  const ciniMat = ceramic(accentColor);

  // Dark plinth (y: 0..0.045)
  const plinth = new THREE.Mesh(makeRoundedBox(0.72, 0.045, 0.25, 0.02, 0.006), matte(PALETTE.ink));
  g.add(plinth);

  // Counter body (y: 0.042..0.287)
  const body = new THREE.Mesh(makeRoundedBox(0.74, 0.245, 0.26, 0.025, 0.008), woodMat);
  body.position.y = 0.042;
  g.add(body);

  // Front inset decorative cini/copper panel (height 0.155 at y = 0.082)
  const panel = new THREE.Mesh(
    makeRoundedBox(0.56, 0.155, 0.03, 0.018, 0.006),
    ciniMat
  );
  panel.position.set(0, 0.082, 0.12);
  g.add(panel);

  // Corner wooden stiles (height 0.245 at y = 0.165)
  for (const sx of [-0.33, 0.33]) {
    const stile = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.245, 0.27), woodDarkMat);
    stile.position.set(sx, 0.165, 0);
    g.add(stile);
  }

  // Cream countertop slab (height 0.048 at y = 0.282 => top at y = 0.330)
  const slab = new THREE.Mesh(makeRoundedBox(0.78, 0.048, 0.3, 0.025, 0.008), topMat);
  slab.position.y = 0.282;
  g.add(slab);

  g.add(makeContactShadow(0.39, 0.13, SHADOW_OPACITY));
  return g;
}

function buildStationLocked() {
  const g = new THREE.Group();
  const linenMat = matte(PALETTE.white, { map: getLinenClothTexture(), roughness: 0.92 });
  const cordMat = matte(PALETTE.woodDark, { roughness: 0.85 });

  // Subtle dark legs peeking at base
  for (const lx of [-0.29, 0.29]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.22), matte(PALETTE.ink));
    leg.position.set(lx, 0.04, 0);
    g.add(leg);
  }

  // Draped linen cover over the lowered counter
  const drape = new THREE.Mesh(makeRoundedBox(0.76, 0.335, 0.3, 0.07, 0.028), linenMat);
  drape.position.y = 0.045;
  g.add(drape);

  // Soft folded top gather
  const topFold = new THREE.Mesh(makeRoundedBox(0.68, 0.06, 0.24, 0.04, 0.015), linenMat);
  topFold.position.y = 0.355;
  g.add(topFold);

  // Tied hemp cord belt around the linen cover
  const cord = new THREE.Mesh(makeRoundedBox(0.785, 0.028, 0.32, 0.04, 0.008), cordMat);
  cord.position.y = 0.185;
  g.add(cord);

  // Small front knot & dangling cord ends
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), cordMat);
  knot.position.set(0, 0.20, 0.165);
  g.add(knot);
  for (const ang of [-0.35, 0.35]) {
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.007, 0.09, 6), cordMat);
    tail.position.set(Math.sin(ang) * 0.028, 0.155, 0.168);
    tail.rotation.z = ang;
    g.add(tail);
  }

  g.add(makeContactShadow(0.39, 0.13, SHADOW_OPACITY));
  return g;
}

function buildStationTr1Simit() {
  const g = makeStationCounterBase(PALETTE.cini);
  const topGroup = new THREE.Group();
  topGroup.position.y = -0.085;
  g.add(topGroup);
  const brassMat = metal(PALETTE.brass);
  const glassMat = glass(PALETTE.glass, 0.34);

  // Glass bakery showcase box on left-center (x=-0.08, y=0.415 -> 0.330)
  const caseBase = new THREE.Mesh(makeRoundedBox(0.46, 0.028, 0.24, 0.015, 0.005), brassMat);
  caseBase.position.set(-0.08, 0.415, 0);
  topGroup.add(caseBase);

  // Stacked golden simit rings inside showcase
  const simitCoords = [
    [-0.18, 0.455, 0.02], [-0.18, 0.495, 0.01], [-0.18, 0.535, 0.02],
    [0.01, 0.455, -0.01], [0.01, 0.495, 0], [0.01, 0.535, 0.01],
    [-0.08, 0.57, 0.02],
  ];
  for (const [sx, sy, sz] of simitCoords) {
    const s = makeSimitRing(0.068, 0.02);
    s.position.set(sx, sy, sz);
    topGroup.add(s);
  }

  // Brass corner posts & glass panes
  for (const px of [-0.3, 0.14]) {
    for (const pz of [-0.11, 0.11]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 8), brassMat);
      post.position.set(px, 0.54, pz);
      topGroup.add(post);
    }
  }
  const glassBox = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.22, 0.22), glassMat);
  glassBox.position.set(-0.08, 0.54, 0);
  topGroup.add(glassBox);

  const roof = new THREE.Mesh(makeRoundedBox(0.47, 0.024, 0.25, 0.015, 0.005), brassMat);
  roof.position.set(-0.08, 0.65, 0);
  topGroup.add(roof);

  // Brass tong stand on right side
  const standBase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.02, 12), brassMat);
  standBase.position.set(0.25, 0.425, 0.02);
  const standPole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 8), brassMat);
  standPole.position.set(0.25, 0.53, 0.02);
  const tongArm1 = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.14, 0.014), metal(PALETTE.silver));
  tongArm1.position.set(0.23, 0.56, 0.04);
  tongArm1.rotation.z = 0.22;
  const tongArm2 = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.14, 0.014), metal(PALETTE.silver));
  tongArm2.position.set(0.26, 0.56, 0.04);
  tongArm2.rotation.z = -0.18;
  topGroup.add(standBase, standPole, tongArm1, tongArm2);
  return g;
}

function buildStationTr2Midye() {
  const g = makeStationCounterBase(PALETTE.cini);
  const topGroup = new THREE.Group();
  topGroup.position.y = -0.085;
  g.add(topGroup);
  const copperMat = metal(PALETTE.white, { map: getHammeredCopperTexture(), roughness: 0.34, metalness: 0.45 });
  const musselMat = matte(PALETTE.mussel, { roughness: 0.42, metalness: 0.12 });
  const riceMat = matte(PALETTE.creamLight);
  const lemonMat = matte(PALETTE.lemon, { roughness: 0.55 });

  // Large gleaming round copper tray (sini)
  const sini = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.26, 0.045, 24), copperMat);
  sini.position.set(0, 0.435, 0);
  topGroup.add(sini);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.016, 10, 28), metal(PALETTE.copperLight));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 0.456, 0);
  topGroup.add(rim);

  // Mound of dark mussels with rice peek
  const musselGeo = new THREE.SphereGeometry(0.046, 10, 8);
  musselGeo.scale(1.45, 0.65, 0.85);
  const rows = [
    { y: 0.47, r: 0.18, n: 10 },
    { y: 0.515, r: 0.11, n: 6 },
    { y: 0.555, r: 0.04, n: 3 },
  ];
  for (const row of rows) {
    for (let i = 0; i < row.n; i++) {
      const a = (i / row.n) * Math.PI * 2 + row.y * 5;
      const mx = Math.cos(a) * row.r;
      const mz = Math.sin(a) * row.r * 0.72;
      const m = new THREE.Mesh(musselGeo, musselMat);
      m.position.set(mx, row.y, mz);
      m.rotation.set(0.25, a + 0.6, 0.2);
      topGroup.add(m);
      if (i % 2 === 0) {
        const rice = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), riceMat);
        rice.position.set(mx + 0.01, row.y + 0.018, mz + 0.01);
        topGroup.add(rice);
      }
    }
  }

  // Bright yellow lemon halves around rim
  const lemonGeo = new THREE.SphereGeometry(0.052, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  for (const [lx, lz, rot] of [[-0.21, 0.09, 0.3], [0.21, 0.08, -0.4], [0.02, -0.17, 0.2]]) {
    const lemon = new THREE.Mesh(lemonGeo, lemonMat);
    lemon.position.set(lx, 0.46, lz);
    lemon.rotation.set(Math.PI + 0.3, rot, 0.2);
    topGroup.add(lemon);
  }
  return g;
}

function buildStationTr3Doner() {
  const g = makeStationCounterBase(PALETTE.copper);
  const topGroup = new THREE.Group();
  topGroup.position.y = -0.085;
  g.add(topGroup);
  const steelMat = metal(PALETTE.silver, { roughness: 0.3, metalness: 0.55 });
  const copperMat = metal(PALETTE.copper);
  const meatMat = matte(PALETTE.meat, { roughness: 0.72 });
  const meatDarkMat = matte(PALETTE.meatDark, { roughness: 0.78 });

  // Rotisserie hood back & top housing
  const hoodBack = new THREE.Mesh(makeRoundedBox(0.36, 0.36, 0.12, 0.03, 0.008), steelMat);
  hoodBack.position.set(-0.08, 0.415, -0.07);
  topGroup.add(hoodBack);

  const hoodTop = new THREE.Mesh(makeRoundedBox(0.38, 0.055, 0.24, 0.03, 0.008), copperMat);
  hoodTop.position.set(-0.08, 0.76, -0.01);
  topGroup.add(hoodTop);

  // Glowing vertical heater elements on back wall of rotisserie
  const glowMat = new THREE.MeshBasicMaterial({ color: PALETTE.sesameLight });
  for (const gx of [-0.16, -0.08, 0.0]) {
    const heater = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.26, 0.015), glowMat);
    heater.position.set(gx, 0.6, -0.005);
    topGroup.add(heater);
  }

  // Carving drip tray & steel spit
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.024, 16), steelMat);
  tray.position.set(-0.08, 0.425, 0.04);
  const spit = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 8), steelMat);
  spit.position.set(-0.08, 0.59, 0.04);
  topGroup.add(tray, spit);

  // Upright spinning layered doner meat cone (doner sis)
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.055, 0.24, 16), meatMat);
  cone.position.set(-0.08, 0.58, 0.04);
  topGroup.add(cone);

  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(0.106 - i * 0.011, 0.1 - i * 0.011, 0.022, 16),
      i % 2 === 0 ? meatDarkMat : matte(PALETTE.copperDark)
    );
    ring.position.set(-0.08, 0.65 - i * 0.05, 0.04);
    topGroup.add(ring);
  }

  // Stack of flatbread wraps & carving knife on right
  for (let i = 0; i < 3; i++) {
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.016, 14), matte(PALETTE.creamLight));
    wrap.position.set(0.21, 0.423 + i * 0.018, 0.02);
    topGroup.add(wrap);
  }
  const knife = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.008, 0.18), steelMat);
  knife.position.set(0.21, 0.475, 0.03);
  knife.rotation.y = 0.35;
  topGroup.add(knife);
  return g;
}

function buildStationTr4Lahmacun() {
  const g = makeStationCounterBase(PALETTE.copper);
  const topGroup = new THREE.Group();
  topGroup.position.y = -0.085;
  g.add(topGroup);
  const doughMat = matte(PALETTE.creamLight, { roughness: 0.9 });
  const toppingMat = matte(PALETTE.tomato, { roughness: 0.78 });
  const woodMat = matte(PALETTE.woodLight);

  // Flour dusting patches on counter top
  const flour = new THREE.Mesh(
    new THREE.CircleGeometry(0.18, 16),
    matte(PALETTE.white, { transparent: true, opacity: 0.65 })
  );
  flour.rotation.x = -Math.PI / 2;
  flour.position.set(-0.1, 0.417, 0.01);
  topGroup.add(flour);

  // Rolled flatbread rounds (one plain, one with spiced meat topping)
  const dough1 = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.012, 18), doughMat);
  dough1.position.set(-0.12, 0.422, 0.03);
  topGroup.add(dough1);

  const meatSpread = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.008, 16), toppingMat);
  meatSpread.position.set(-0.12, 0.43, 0.03);
  topGroup.add(meatSpread);

  const dough2 = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.012, 16), doughMat);
  dough2.position.set(-0.22, 0.422, -0.05);
  topGroup.add(dough2);

  // Copper spiced meat bowl on right-back
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.06, 0.065, 14), metal(PALETTE.copper));
  bowl.position.set(0.16, 0.448, -0.04);
  const bowlFill = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), toppingMat);
  bowlFill.scale.set(1, 0.45, 1);
  bowlFill.position.set(0.16, 0.475, -0.04);
  topGroup.add(bowl, bowlFill);

  // Rolling pin (oklava)
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 10), woodMat);
  pin.rotation.z = Math.PI / 2;
  pin.rotation.y = 0.25;
  pin.position.set(0.14, 0.43, 0.08);
  topGroup.add(pin);

  // Long wooden oven peel (kurek) resting upright-angled on right side
  const peelGroup = new THREE.Group();
  const blade = new THREE.Mesh(makeRoundedBox(0.16, 0.016, 0.18, 0.04, 0.004), woodMat);
  blade.rotation.x = Math.PI / 2;
  blade.position.y = 0.09;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.34, 8), matte(PALETTE.wood));
  handle.position.y = 0.34;
  peelGroup.add(blade, handle);
  peelGroup.position.set(0.28, 0.34, -0.02);
  peelGroup.rotation.z = -0.22;
  peelGroup.rotation.x = 0.18;
  topGroup.add(peelGroup);
  return g;
}

function buildStationTr5Baklava() {
  const g = makeStationCounterBase(PALETTE.cini);
  const topGroup = new THREE.Group();
  topGroup.position.y = -0.085;
  g.add(topGroup);
  const brassMat = metal(PALETTE.brass, { roughness: 0.3, metalness: 0.5 });
  const glassMat = glass(PALETTE.glass, 0.34);

  // Ornate brass-framed glass display vitrine
  const base = new THREE.Mesh(makeRoundedBox(0.62, 0.03, 0.26, 0.02, 0.006), brassMat);
  base.position.set(0, 0.415, 0);
  topGroup.add(base);

  // Golden square tray of pistachio-topped baklava diamonds
  const tray = new THREE.Mesh(makeRoundedBox(0.48, 0.032, 0.2, 0.015, 0.004), metal(PALETTE.copperLight));
  tray.position.set(0, 0.445, 0);
  topGroup.add(tray);

  const pastryMat = matte(PALETTE.sesame, { roughness: 0.55 });
  const crustMat = matte(PALETTE.sesameLight, { roughness: 0.52 });
  const pistMat = matte(PALETTE.pistachio, { roughness: 0.72 });

  for (let ix = -2; ix <= 2; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      const piece = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.036, 0.048), pastryMat);
      piece.position.set(ix * 0.082, 0.478, iz * 0.054);
      piece.rotation.y = 0.18;
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.008, 0.044), crustMat);
      top.position.set(ix * 0.082, 0.498, iz * 0.054);
      top.rotation.y = 0.18;
      const pist = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 5), pistMat);
      pist.scale.set(1.2, 0.5, 1);
      pist.position.set(ix * 0.082, 0.504, iz * 0.054);
      topGroup.add(piece, top, pist);
    }
  }

  // Brass vitrine posts, glass enclosure, and stepped brass crest roof
  for (const px of [-0.29, 0.29]) {
    for (const pz of [-0.11, 0.11]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8), brassMat);
      post.position.set(px, 0.56, pz);
      topGroup.add(post);
    }
  }
  const glassPane = new THREE.Mesh(new THREE.BoxGeometry(0.57, 0.22, 0.22), glassMat);
  glassPane.position.set(0, 0.56, 0);
  topGroup.add(glassPane);

  const roof = new THREE.Mesh(makeRoundedBox(0.62, 0.035, 0.26, 0.02, 0.006), brassMat);
  roof.position.set(0, 0.675, 0);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), brassMat);
  finial.position.set(0, 0.72, 0);
  topGroup.add(roof, finial);
  return g;
}

function buildStationTr6Iskender() {
  const g = makeStationCounterBase(PALETTE.copper);
  const topGroup = new THREE.Group();
  topGroup.position.y = -0.085;
  g.add(topGroup);
  const copperMat = metal(PALETTE.white, { map: getHammeredCopperTexture(), roughness: 0.34, metalness: 0.45 });
  const brassMat = metal(PALETTE.brass);
  const inkMat = matte(PALETTE.inkDark);

  // Charcoal grate box on left
  const grateBox = new THREE.Mesh(makeRoundedBox(0.36, 0.055, 0.24, 0.02, 0.005), inkMat);
  grateBox.position.set(-0.14, 0.415, 0);
  topGroup.add(grateBox);

  // Glowing charcoal embers inside grate
  const glow = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.02, 0.18),
    new THREE.MeshBasicMaterial({ color: PALETTE.copperLight })
  );
  glow.position.set(-0.14, 0.458, 0);
  topGroup.add(glow);

  // Iron grill bars
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 6), inkMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(-0.14 + i * 0.044, 0.472, 0);
    topGroup.add(bar);
  }

  // Copper tomato sauce kettle (sosluk) on left-back of grate
  const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.075, 0.12, 16), copperMat);
  kettle.position.set(-0.2, 0.535, -0.02);
  const sauce = new THREE.Mesh(new THREE.CircleGeometry(0.078, 14), matte(PALETTE.tomato, { roughness: 0.35 }));
  sauce.rotation.x = -Math.PI / 2;
  sauce.position.set(-0.2, 0.596, -0.02);
  const kettleHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.12, 6), brassMat);
  kettleHandle.rotation.z = 1.25;
  kettleHandle.position.set(-0.3, 0.585, -0.02);
  topGroup.add(kettle, sauce, kettleHandle);

  // Small copper butter warmer pan (tereyagi soslugu) on front-center of grate
  const butterPan = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.055, 14), brassMat);
  butterPan.position.set(-0.04, 0.502, 0.04);
  const butter = new THREE.Mesh(new THREE.CircleGeometry(0.054, 12), matte(PALETTE.sesameLight, { roughness: 0.3 }));
  butter.rotation.x = -Math.PI / 2;
  butter.position.set(-0.04, 0.531, 0.04);
  const panHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), copperMat);
  panHandle.rotation.z = -1.2;
  panHandle.position.set(0.04, 0.53, 0.04);
  topGroup.add(butterPan, butter, panHandle);

  // Stacked gleaming copper serving platters on right side
  for (let i = 0; i < 4; i++) {
    const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.095, 0.02, 18), copperMat);
    platter.position.set(0.2, 0.425 + i * 0.022, 0);
    topGroup.add(platter);
  }
  return g;
}

// ============================================================================
// 10. COUNTER PREP (640x128, foot [320, 112])
// ============================================================================

function buildCounterPrep() {
  const g = new THREE.Group();
  const ciniTex = getCiniTileTexture(10, 2);
  const ciniPanelMat = ceramic(PALETTE.white, { map: ciniTex, roughness: 0.4 });
  const oakMat = matte(PALETTE.wood);
  const inkMat = matte(PALETTE.ink);
  const marbleMat = matte(PALETTE.creamLight, { roughness: 0.58 });
  const brassMat = metal(PALETTE.brass);

  // Dark ink base plinth (y: 0..0.04)
  const plinth = new THREE.Mesh(makeRoundedBox(3.16, 0.04, 0.19, 0.015, 0.005), inkMat);
  g.add(plinth);

  // Main counter body with cini tiled front (y: 0.04..0.23)
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.19, 0.21), ciniPanelMat);
  body.position.y = 0.135;
  g.add(body);

  // Warm wood pilasters dividing counter into 4 bays (y: 0.038..0.233)
  for (const px of [-1.54, -0.77, 0, 0.77, 1.54]) {
    const pil = new THREE.Mesh(makeRoundedBox(0.08, 0.195, 0.23, 0.015, 0.005), oakMat);
    pil.position.set(px, 0.038, 0);
    g.add(pil);
  }

  // Polished brass service rail along front
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 3.04, 12), brassMat);
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, 0.185, 0.125);
  g.add(rail);
  for (const bx of [-1.15, -0.38, 0.38, 1.15]) {
    const brk = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.036, 8), brassMat);
    brk.rotation.x = Math.PI / 2;
    brk.position.set(bx, 0.185, 0.108);
    g.add(brk);
  }

  // Smooth cream marble countertop slab (y: 0.225..0.270)
  const marble = new THREE.Mesh(makeRoundedBox(3.22, 0.045, 0.25, 0.025, 0.008), marbleMat);
  marble.position.y = 0.225;
  g.add(marble);

  g.add(makeContactShadow(1.62, 0.085, SHADOW_OPACITY));
  return g;
}

// ============================================================================
// 11. PASS SHELF (512x128, foot [256, 112]) — EMPTY top for Neon-2 plates
// ============================================================================

function buildPassShelf() {
  const g = new THREE.Group();
  const oakMat = matte(PALETTE.wood);
  const oakLightMat = matte(PALETTE.woodLight, { roughness: 0.72 });
  const ciniMat = ceramic(PALETTE.white, { map: getCiniTileTexture(8, 1), roughness: 0.42 });
  const copperMat = metal(PALETTE.copper);
  const inkMat = matte(PALETTE.ink);

  // Dark plinth (y: 0..0.038)
  const plinth = new THREE.Mesh(makeRoundedBox(2.64, 0.038, 0.18, 0.015, 0.005), inkMat);
  g.add(plinth);

  // Oak base cabinet (y: 0.035..0.207)
  const body = new THREE.Mesh(makeRoundedBox(2.62, 0.172, 0.21, 0.02, 0.006), oakMat);
  body.position.y = 0.035;
  g.add(body);

  // Turquoise cini front fascia band
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.095, 0.022), ciniMat);
  fascia.position.set(0, 0.13, 0.102);
  g.add(fascia);

  // Warm oak top shelf (y: 0.205..0.250, completely empty on top!)
  const shelfTop = new THREE.Mesh(makeRoundedBox(2.72, 0.045, 0.24, 0.024, 0.008), oakLightMat);
  shelfTop.position.y = 0.205;
  g.add(shelfTop);

  // Gleaming copper front edge trim rail
  const copperTrim = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.022, 0.024), copperMat);
  copperTrim.position.set(0, 0.23, 0.118);
  g.add(copperTrim);

  // 4 flat flush woven mat slot markers on top surface (no 3D plates!)
  const matSlotMat = matte(PALETTE.creamDark, { roughness: 0.9 });
  const slotRingMat = matte(PALETTE.ciniDark, { roughness: 0.85 });
  for (const sx of [-0.9, -0.3, 0.3, 0.9]) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.004, 20), matSlotMat);
    pad.scale.set(1.15, 1, 0.72);
    pad.position.set(sx, 0.251, 0);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.088, 0.102, 20), slotRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.scale.set(1.15, 0.72, 1);
    ring.position.set(sx, 0.253, 0);
    g.add(pad, ring);
  }

  g.add(makeContactShadow(1.36, 0.085, SHADOW_OPACITY));
  return g;
}

// ============================================================================
// 12 & 13. TABLE OPEN & TABLE LOCKED (160x128, foot [80, 108])
// ============================================================================

function buildTableOpen() {
  const g = new THREE.Group();
  const legMat = matte(PALETTE.ink, { roughness: 0.75 });
  const brassMat = metal(PALETTE.brass);
  const apronMat = matte(PALETTE.wood);
  const topMat = matte(PALETTE.creamLight, { roughness: 0.58 });
  const ciniMat = ceramic(PALETTE.white, { map: getCiniTileTexture(1, 1), roughness: 0.4 });

  // 4 sturdy tapered dark ink legs with brass tips (compact at floor for >= 6px bottom margin)
  const legGeo = new THREE.CylinderGeometry(0.026, 0.02, 0.34, 10);
  const tipGeo = new THREE.CylinderGeometry(0.021, 0.022, 0.032, 10);
  for (const lx of [-0.19, 0.19]) {
    for (const lz of [-0.095, 0.095]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, 0.17, lz);
      const tip = new THREE.Mesh(tipGeo, brassMat);
      tip.position.set(lx, 0.016, lz);
      g.add(leg, tip);
    }
  }

  // Cross stretchers
  for (const sz of [-0.095, 0.095]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.38, 8), legMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 0.14, sz);
    g.add(rail);
  }

  // Warm wood apron rim under tabletop
  const apron = new THREE.Mesh(makeRoundedBox(0.56, 0.05, 0.38, 0.06, 0.008), apronMat);
  apron.position.y = 0.31;
  g.add(apron);

  // Rounded-edge cream marble tabletop
  const tabletop = new THREE.Mesh(makeRoundedBox(0.64, 0.05, 0.46, 0.09, 0.012), topMat);
  tabletop.position.y = 0.35;
  g.add(tabletop);

  // Flush cini coaster inlay in center
  const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.006, 0.16), ciniMat);
  inlay.position.set(0, 0.401, 0);
  inlay.rotation.y = Math.PI / 4;
  g.add(inlay);

  g.add(makeContactShadow(0.25, 0.11, SHADOW_OPACITY));
  return g;
}

function buildTableLocked() {
  const g = new THREE.Group();
  const legMat = matte(PALETTE.ink);
  const linenMat = matte(PALETTE.white, { map: getLinenClothTexture(), roughness: 0.92 });
  const cordMat = matte(PALETTE.woodDark, { roughness: 0.85 });

  // Ink leg tips peeking cleanly at floor
  for (const lx of [-0.19, 0.19]) {
    for (const lz of [-0.095, 0.095]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.08, 10), legMat);
      leg.position.set(lx, 0.04, lz);
      g.add(leg);
    }
  }

  // Draped folded cream linen dust cover over tabletop & skirt
  const coverTop = new THREE.Mesh(makeRoundedBox(0.66, 0.08, 0.48, 0.1, 0.025), linenMat);
  coverTop.position.y = 0.33;
  g.add(coverTop);

  const skirt = new THREE.Mesh(makeRoundedBox(0.56, 0.27, 0.34, 0.08, 0.022), linenMat);
  skirt.position.y = 0.09;
  g.add(skirt);

  // Tied twine cord belt around skirt
  const cord = new THREE.Mesh(makeRoundedBox(0.585, 0.026, 0.365, 0.08, 0.007), cordMat);
  cord.position.y = 0.19;
  g.add(cord);

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), cordMat);
  knot.position.set(0, 0.205, 0.188);
  g.add(knot);

  g.add(makeContactShadow(0.25, 0.11, SHADOW_OPACITY));
  return g;
}

// ============================================================================
// 14, 15, 16. CHAIR BACK, CHAIR FRONT & CHAIR FRONT BACKREST (96x96, foot [48, 80])
// ============================================================================

function makeChairSeatBase(backrestSideZ = -0.11) {
  const g = new THREE.Group();
  const legMat = matte(PALETTE.ink, { roughness: 0.78 });
  const woodMat = matte(PALETTE.wood);
  const ciniMat = ceramic(PALETTE.cini);

  // 4 legs (compact floor footprint so maxZ <= 0.14 at yawDeg 18)
  const legGeo = new THREE.CylinderGeometry(0.017, 0.014, 0.22, 8);
  for (const lx of [-0.115, 0.115]) {
    for (const lz of [-0.1, 0.1]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, 0.11, lz);
      g.add(leg);
    }
  }

  // Stretcher bar
  const stretch = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 8), legMat);
  stretch.rotation.z = Math.PI / 2;
  stretch.position.set(0, 0.085, -backrestSideZ * 0.1);
  g.add(stretch);

  // Warm wooden seat frame
  const seatFrame = new THREE.Mesh(makeRoundedBox(0.3, 0.042, 0.27, 0.04, 0.008), woodMat);
  seatFrame.position.y = 0.21;
  g.add(seatFrame);

  // Cozy turquoise cini seat cushion
  const cushion = new THREE.Mesh(makeRoundedBox(0.24, 0.036, 0.21, 0.05, 0.012), ciniMat);
  cushion.position.set(0, 0.246, -backrestSideZ * 0.08);
  g.add(cushion);

  g.add(makeContactShadow(0.15, 0.12, SHADOW_OPACITY));
  return g;
}

function makeChairBackrestOnly(backrestZ = -0.115) {
  const g = new THREE.Group();
  const legMat = matte(PALETTE.ink, { roughness: 0.78 });
  const woodMat = matte(PALETTE.wood);
  const woodLightMat = matte(PALETTE.woodLight);

  // Two backrest stiles rising from seat level (y=0.23..0.52)
  for (const bx of [-0.115, 0.115]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.29, 8), legMat);
    post.position.set(bx, 0.375, backrestZ);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), woodMat);
    cap.position.set(bx, 0.52, backrestZ);
    g.add(post, cap);
  }

  // Top crest rail & mid slat
  const topRail = new THREE.Mesh(makeRoundedBox(0.27, 0.058, 0.036, 0.015, 0.006), woodMat);
  topRail.position.set(0, 0.455, backrestZ);
  const midSlat = new THREE.Mesh(makeRoundedBox(0.24, 0.036, 0.028, 0.01, 0.005), woodLightMat);
  midSlat.position.set(0, 0.35, backrestZ);
  g.add(topRail, midSlat);
  return g;
}

function buildChairBack() {
  const g = makeChairSeatBase(-0.11);
  const backrest = makeChairBackrestOnly(-0.112);
  g.add(backrest);
  return g;
}

function buildChairFront() {
  return makeChairSeatBase(0.11);
}

function buildChairFrontBackrest() {
  // Exact same backrestZ (+0.112) and camera coordinates as chair_front!
  return makeChairBackrestOnly(0.112);
}

// ============================================================================
// 17 & 18. ICON LOCK & ICON TIP (128x128, foot [64, 64], no shadow)
// ============================================================================

function buildIconLock() {
  const g = new THREE.Group();
  const goldMat = metal(PALETTE.gold, { roughness: 0.32, metalness: 0.48 });
  const brassMat = metal(PALETTE.brass, { roughness: 0.36, metalness: 0.46 });
  const inkMat = metal(PALETTE.ink, { roughness: 0.42, metalness: 0.38 });
  const darkInkMat = matte(PALETTE.inkDark);

  // Chunky rounded padlock body
  const body = new THREE.Mesh(makeRoundedBox(0.56, 0.48, 0.24, 0.09, 0.028), goldMat);
  g.add(body);

  // Recessed brass trim band around waist
  const band = new THREE.Mesh(makeRoundedBox(0.58, 0.09, 0.255, 0.08, 0.012), brassMat);
  band.position.y = 0.06;
  g.add(band);

  // Dark ink U-shackle arch rising from top
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.052, 12, 24, Math.PI), inkMat);
  shackle.position.set(0, 0.56, 0);
  g.add(shackle);

  for (const sx of [-0.165, 0.165]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.14, 12), inkMat);
    leg.position.set(sx, 0.5, 0);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.032, 12), brassMat);
    collar.position.set(sx, 0.48, 0);
    g.add(leg, collar);
  }

  // Front keyhole plate + recessed keyhole
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.025, 16), brassMat);
  plate.rotation.x = Math.PI / 2;
  plate.position.set(0, 0.23, 0.12);
  const khTop = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 12), darkInkMat);
  khTop.rotation.x = Math.PI / 2;
  khTop.position.set(0, 0.255, 0.125);
  const khSlot = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.085, 0.03), darkInkMat);
  khSlot.position.set(0, 0.205, 0.125);
  g.add(plate, khTop, khSlot);

  return g;
}

function buildIconTip() {
  const g = new THREE.Group();
  const copperMat = metal(PALETTE.white, { map: getHammeredCopperTexture(), roughness: 0.34, metalness: 0.45 });
  const brassMat = metal(PALETTE.brass);
  const goldMat = metal(PALETTE.gold, { roughness: 0.28, metalness: 0.52 });
  const sesameMat = metal(PALETTE.sesame, { roughness: 0.32, metalness: 0.48 });

  // Gleaming small copper tip saucer
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 0.085, 24), copperMat);
  saucer.position.y = 0.042;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.024, 10, 28), brassMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.082;
  g.add(saucer, rim);

  // Stacked & tumbled golden sesame coins
  const makeCoin = (x, y, z, rx = 0, rz = 0) => {
    const cg = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.032, 18), goldMat);
    const cRim = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.008, 6, 18), sesameMat);
    cRim.rotation.x = Math.PI / 2;
    cRim.position.y = 0.015;
    const emblem = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.011, 6, 14), brassMat);
    emblem.rotation.x = Math.PI / 2;
    emblem.position.y = 0.016;
    cg.add(disc, cRim, emblem);
    cg.position.set(x, y, z);
    cg.rotation.set(rx, 0.2, rz);
    return cg;
  };

  g.add(
    makeCoin(-0.1, 0.095, 0.03, 0.05, 0.04),
    makeCoin(-0.09, 0.13, 0.02, 0.03, -0.06),
    makeCoin(-0.1, 0.165, 0.03, -0.04, 0.05),
    makeCoin(0.11, 0.095, -0.02, -0.04, -0.05),
    makeCoin(0.1, 0.13, -0.01, 0.02, 0.04),
    makeCoin(0.01, 0.185, 0.07, 0.42, -0.22),
    makeCoin(0.12, 0.17, 0.06, -0.28, 0.35)
  );

  // Crisp golden sparkle star accent above-right
  const star = makeSparkleStar(0.085, PALETTE.sesameLight);
  star.position.set(0.26, 0.33, 0.05);
  g.add(star);

  return g;
}

// ============================================================================
// 19 & 20. CRATE COPPER CLOSED & OPEN (256x256, foot [128, 128], no shadow)
// ============================================================================

function makeCopperChestBody() {
  const g = new THREE.Group();
  const copperMat = metal(PALETTE.white, { map: getHammeredCopperTexture(), roughness: 0.34, metalness: 0.46 });
  const brassMat = metal(PALETTE.brass, { roughness: 0.3, metalness: 0.52 });
  const inkMat = matte(PALETTE.ink);

  // Dark ink corner feet
  for (const fx of [-0.35, 0.35]) {
    for (const fz of [-0.24, 0.24]) {
      const foot = new THREE.Mesh(makeRoundedBox(0.11, 0.055, 0.11, 0.02, 0.008), inkMat);
      foot.position.set(fx, 0, fz);
      g.add(foot);
    }
  }

  // Main copper chest lower box
  const body = new THREE.Mesh(makeRoundedBox(0.84, 0.38, 0.58, 0.05, 0.014), copperMat);
  body.position.y = 0.04;
  g.add(body);

  // Brass corner straps & bands
  for (const sx of [-0.28, 0.28]) {
    const strap = new THREE.Mesh(makeRoundedBox(0.075, 0.39, 0.61, 0.015, 0.006), brassMat);
    strap.position.set(sx, 0.038, 0);
    g.add(strap);
    for (const ry of [0.1, 0.23, 0.36]) {
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), brassMat);
      rivet.position.set(sx, ry, 0.308);
      g.add(rivet);
    }
  }

  // Horizontal brass rim collar at lid split
  const rim = new THREE.Mesh(makeRoundedBox(0.88, 0.05, 0.62, 0.04, 0.008), brassMat);
  rim.position.y = 0.39;
  g.add(rim);

  // Sesame-ring front clasp plate
  const claspPlate = new THREE.Mesh(makeRoundedBox(0.18, 0.18, 0.04, 0.03, 0.008), brassMat);
  claspPlate.position.set(0, 0.26, 0.29);
  g.add(claspPlate);

  const emblem = makeSesameEmblem(0.065, 0.018, 8);
  emblem.position.set(0, 0.35, 0.315);
  g.add(emblem);

  // Side brass ring handles
  for (const side of [-1, 1]) {
    const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.025, 12), brassMat);
    mount.rotation.z = Math.PI / 2;
    mount.position.set(side * 0.43, 0.24, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 8, 16), brassMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(side * 0.445, 0.19, 0);
    g.add(mount, ring);
  }
  return g;
}

function makeCopperChestLid() {
  const g = new THREE.Group();
  const copperMat = metal(PALETTE.white, { map: getHammeredCopperTexture(), roughness: 0.34, metalness: 0.46 });
  const brassMat = metal(PALETTE.brass, { roughness: 0.3, metalness: 0.52 });

  // Hinge pivot is at local (0, 0, 0) corresponding to rear top edge (0, 0.43, -0.29)
  const domeGeo = new THREE.CylinderGeometry(0.285, 0.285, 0.84, 16, 1, false, 0, Math.PI);
  domeGeo.rotateZ(Math.PI / 2);
  const dome = new THREE.Mesh(domeGeo, copperMat);
  dome.position.set(0, 0.02, 0.29);
  g.add(dome);

  const lidBase = new THREE.Mesh(makeRoundedBox(0.86, 0.055, 0.6, 0.04, 0.008), brassMat);
  lidBase.position.set(0, 0, 0.29);
  g.add(lidBase);

  // Arched brass straps over lid
  for (const sx of [-0.28, 0.28]) {
    const archStrap = new THREE.Mesh(new THREE.TorusGeometry(0.286, 0.036, 8, 18, Math.PI), brassMat);
    archStrap.rotation.y = Math.PI / 2;
    archStrap.position.set(sx, 0.02, 0.29);
    g.add(archStrap);
  }
  return g;
}

function buildCrateCopperClosed() {
  const g = makeCopperChestBody();
  const lid = makeCopperChestLid();
  lid.position.set(0, 0.42, -0.29);
  g.add(lid);
  return g;
}

function buildCrateCopperOpen() {
  const g = makeCopperChestBody();

  // Warm golden interior tray & amber treasure aura
  const goldGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.08, 0.5),
    new THREE.MeshBasicMaterial({ color: PALETTE.sesameLight })
  );
  goldGlow.position.set(0, 0.4, 0);
  g.add(goldGlow);

  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 16, 12),
    new THREE.MeshBasicMaterial({
      color: PALETTE.sesameLight,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  aura.scale.set(1.15, 0.85, 0.85);
  aura.position.set(0, 0.56, 0.02);
  g.add(aura);

  // Floating golden sparkle stars inside aura
  for (const [sx, sy, sz, ss] of [[-0.14, 0.62, 0.1, 0.055], [0.16, 0.68, 0.06, 0.065], [0.02, 0.78, -0.02, 0.048]]) {
    const star = makeSparkleStar(ss, PALETTE.white);
    star.position.set(sx, sy, sz);
    g.add(star);
  }

  // Lid hinged open ~105 degrees backward
  const lid = makeCopperChestLid();
  lid.position.set(0, 0.43, -0.29);
  lid.rotation.x = -THREE.MathUtils.degToRad(104);
  g.add(lid);
  return g;
}

// ============================================================================
// 21 & 22. CRATE CINI CLOSED & OPEN (256x256, foot [128, 128], no shadow)
// ============================================================================

function makeCiniChestFrame() {
  const g = new THREE.Group();
  const inkWoodMat = matte(PALETTE.ink, { roughness: 0.72 });
  const ciniTex = getCiniTileTexture(2, 1);
  const ciniPanelMat = ceramic(PALETTE.white, { map: ciniTex, roughness: 0.36 });
  const brassMat = metal(PALETTE.brass, { roughness: 0.3, metalness: 0.5 });

  // Corner feet
  for (const fx of [-0.36, 0.36]) {
    for (const fz of [-0.25, 0.25]) {
      const foot = new THREE.Mesh(makeRoundedBox(0.1, 0.055, 0.1, 0.02, 0.008), brassMat);
      foot.position.set(fx, 0, fz);
      g.add(foot);
    }
  }

  // Main wooden chest carcass
  const carcass = new THREE.Mesh(makeRoundedBox(0.84, 0.39, 0.58, 0.035, 0.012), inkWoodMat);
  carcass.position.y = 0.04;
  g.add(carcass);

  // Side glazed turquoise cini tile inlays
  for (const sx of [-0.42, 0.42]) {
    const sideTile = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.27, 0.44), ciniPanelMat);
    sideTile.position.set(sx, 0.23, 0);
    g.add(sideTile);
  }

  // Brass top trim rim
  const topRim = new THREE.Mesh(makeRoundedBox(0.88, 0.045, 0.62, 0.03, 0.008), brassMat);
  topRim.position.y = 0.41;
  g.add(topRim);

  return g;
}

function makeCiniDrawer() {
  const g = new THREE.Group();
  const ciniPanelMat = ceramic(PALETTE.white, { map: getCiniTileTexture(3, 1), roughness: 0.36 });
  const inkWoodMat = matte(PALETTE.ink);
  const brassMat = metal(PALETTE.brass);

  // Drawer tray box
  const tray = new THREE.Mesh(makeRoundedBox(0.68, 0.21, 0.46, 0.02, 0.006), inkWoodMat);
  tray.position.set(0, 0.12, 0.04);
  g.add(tray);

  // Ornate glazed cini front face
  const face = new THREE.Mesh(makeRoundedBox(0.72, 0.24, 0.05, 0.02, 0.008), ciniPanelMat);
  face.position.set(0, 0.11, 0.28);
  g.add(face);

  // Brass bail pull handle
  const esc = new THREE.Mesh(makeRoundedBox(0.14, 0.06, 0.02, 0.015, 0.004), brassMat);
  esc.position.set(0, 0.2, 0.31);
  const pull = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 16, Math.PI), brassMat);
  pull.rotation.x = Math.PI;
  pull.position.set(0, 0.22, 0.328);
  g.add(esc, pull);
  return g;
}

function makeCiniSteppedLid() {
  const g = new THREE.Group();
  const inkWoodMat = matte(PALETTE.ink);
  const ciniMat = ceramic(PALETTE.white, { map: getCiniTileTexture(3, 2), roughness: 0.35 });
  const brassMat = metal(PALETTE.brass);

  // Hinge pivot at (0, 0, 0) corresponding to rear rim (0, 0.45, -0.29)
  const tier1 = new THREE.Mesh(makeRoundedBox(0.84, 0.065, 0.58, 0.03, 0.01), inkWoodMat);
  tier1.position.set(0, 0, 0.29);
  const tier2 = new THREE.Mesh(makeRoundedBox(0.66, 0.06, 0.42, 0.03, 0.01), ciniMat);
  tier2.position.set(0, 0.06, 0.29);
  const knobBase = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.03, 12), brassMat);
  knobBase.position.set(0, 0.135, 0.29);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), brassMat);
  knob.position.set(0, 0.175, 0.29);
  g.add(tier1, tier2, knobBase, knob);
  return g;
}

function buildCrateCiniClosed() {
  const g = makeCiniChestFrame();
  const drawer = makeCiniDrawer();
  g.add(drawer);
  const lid = makeCiniSteppedLid();
  lid.position.set(0, 0.45, -0.29);
  g.add(lid);
  return g;
}

function buildCrateCiniOpen() {
  const g = makeCiniChestFrame();

  // Front drawer pulled halfway open revealing golden spice/treasure interior!
  const drawer = makeCiniDrawer();
  drawer.position.set(0, 0, 0.24);
  const drawerGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.06, 0.36),
    new THREE.MeshBasicMaterial({ color: PALETTE.sesameLight })
  );
  drawerGlow.position.set(0, 0.31, 0.14);
  drawer.add(drawerGlow);
  g.add(drawer);

  // Turquoise-and-gold treasure light radiating from under lifted lid
  const innerGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.74, 0.07, 0.48),
    new THREE.MeshBasicMaterial({ color: PALETTE.ciniLight })
  );
  innerGlow.position.set(0, 0.43, 0);
  g.add(innerGlow);

  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 14, 10),
    new THREE.MeshBasicMaterial({
      color: PALETTE.ciniLight,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    })
  );
  aura.scale.set(1.2, 0.75, 0.85);
  aura.position.set(0, 0.56, 0.06);
  g.add(aura);

  for (const [sx, sy, sz, c] of [
    [-0.15, 0.58, 0.16, PALETTE.sesameLight],
    [0.14, 0.62, 0.12, PALETTE.white],
    [0.02, 0.38, 0.42, PALETTE.sesameLight],
  ]) {
    const star = makeSparkleStar(0.055, c);
    star.position.set(sx, sy, sz);
    g.add(star);
  }

  // Top lid lifted ~36 degrees
  const lid = makeCiniSteppedLid();
  lid.position.set(0, 0.45, -0.29);
  lid.rotation.x = -THREE.MathUtils.degToRad(36);
  g.add(lid);
  return g;
}

// ============================================================================
// 23 & 24. KEY COPPER & KEY CINI (128x128, foot [64, 64], no shadow)
// ============================================================================

function buildKeyCopper() {
  const g = new THREE.Group();
  const keyRoot = new THREE.Group();
  const copperMat = metal(PALETTE.white, { map: getHammeredCopperTexture(), roughness: 0.32, metalness: 0.48 });
  const brassMat = metal(PALETTE.brass, { roughness: 0.28, metalness: 0.52 });

  // Bow: sculpted sesame-ring bow at top-left
  const bow = makeSesameEmblem(0.22, 0.056, 12);
  bow.position.set(0, 0.31, 0);
  keyRoot.add(bow);

  // Turned brass collar rings
  const collar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 14), brassMat);
  collar1.position.set(0, 0.06, 0);
  const collar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.035, 14), copperMat);
  collar2.position.set(0, 0.015, 0);
  keyRoot.add(collar1, collar2);

  // Sturdy copper barrel shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.46, 14), copperMat);
  shaft.position.set(0, -0.22, 0);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), brassMat);
  tip.position.set(0, -0.45, 0);
  keyRoot.add(shaft, tip);

  // Chunky notched key bit
  const tooth1 = new THREE.Mesh(makeRoundedBox(0.17, 0.065, 0.055, 0.015, 0.008), brassMat);
  tooth1.position.set(0.1, -0.42, 0);
  const tooth2 = new THREE.Mesh(makeRoundedBox(0.13, 0.055, 0.055, 0.015, 0.008), copperMat);
  tooth2.position.set(0.08, -0.32, 0);
  keyRoot.add(tooth1, tooth2);

  // Attractive ~35 deg diagonal tilt
  keyRoot.rotation.z = THREE.MathUtils.degToRad(-35);
  g.add(keyRoot);
  return g;
}

function buildKeyCini() {
  const g = new THREE.Group();
  const keyRoot = new THREE.Group();
  const goldMat = metal(PALETTE.gold, { roughness: 0.28, metalness: 0.52 });
  const ciniMat = ceramic(PALETTE.cini, { roughness: 0.34 });
  const ciniLightMat = ceramic(PALETTE.ciniLight, { roughness: 0.32 });

  // Diamond medallion bow: golden diamond frame with inlaid turquoise cini center
  const bowFrame = new THREE.Mesh(makeRoundedBox(0.35, 0.35, 0.072, 0.06, 0.016), goldMat);
  bowFrame.rotation.z = Math.PI / 4;
  bowFrame.position.set(0, 0.31, 0);
  keyRoot.add(bowFrame);

  const ciniInlay = new THREE.Mesh(makeRoundedBox(0.24, 0.24, 0.086, 0.04, 0.01), ciniMat);
  ciniInlay.rotation.z = Math.PI / 4;
  ciniInlay.position.set(0, 0.31, 0);
  keyRoot.add(ciniInlay);

  const centerStar = makeSparkleStar(0.075, PALETTE.creamLight);
  centerStar.position.set(0, 0.31, 0.046);
  keyRoot.add(centerStar);

  // Tiered gold & cini collar
  const collar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.04, 14), goldMat);
  collar1.position.set(0, 0.055, 0);
  const collar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.036, 14), ciniLightMat);
  collar2.position.set(0, 0.012, 0);
  keyRoot.add(collar1, collar2);

  // Gold shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.46, 14), goldMat);
  shaft.position.set(0, -0.22, 0);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), ciniMat);
  tip.position.set(0, -0.45, 0);
  keyRoot.add(shaft, tip);

  // Ornate double-notched gold bit with turquoise jewel dot
  const bit1 = new THREE.Mesh(makeRoundedBox(0.18, 0.065, 0.056, 0.015, 0.008), goldMat);
  bit1.position.set(0.1, -0.42, 0);
  const bit2 = new THREE.Mesh(makeRoundedBox(0.14, 0.055, 0.056, 0.015, 0.008), goldMat);
  bit2.position.set(0.085, -0.32, 0);
  const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), ciniLightMat);
  jewel.position.set(0.12, -0.39, 0.032);
  keyRoot.add(bit1, bit2, jewel);

  keyRoot.rotation.z = THREE.MathUtils.degToRad(-35);
  g.add(keyRoot);
  return g;
}

// ============================================================================
// MODEL REGISTRY
// ============================================================================

const BUILDERS = {
  oven_stone: buildOvenStone,
  sign_susam: buildSignSusam,
  station_locked: buildStationLocked,
  station_tr_1: buildStationTr1Simit,
  station_tr_2: buildStationTr2Midye,
  station_tr_3: buildStationTr3Doner,
  station_tr_4: buildStationTr4Lahmacun,
  station_tr_5: buildStationTr5Baklava,
  station_tr_6: buildStationTr6Iskender,
  counter_prep: buildCounterPrep,
  pass_shelf: buildPassShelf,
  table_open: buildTableOpen,
  table_locked: buildTableLocked,
  chair_back: buildChairBack,
  chair_front: buildChairFront,
  chair_front_backrest: buildChairFrontBackrest,
  icon_lock: buildIconLock,
  icon_tip: buildIconTip,
  crate_copper_closed: buildCrateCopperClosed,
  crate_copper_open: buildCrateCopperOpen,
  crate_cini_closed: buildCrateCiniClosed,
  crate_cini_open: buildCrateCiniOpen,
  key_copper: buildKeyCopper,
  key_cini: buildKeyCini,
};

/** Build and return a procedural Three.js Group for the given room prop/icon ID. */
export function createRoomModel(id) {
  const fn = BUILDERS[id];
  if (!fn) {
    throw new Error(`Unknown room model id: ${id}`);
  }
  const group = fn();
  group.name = id;
  return group;
}
