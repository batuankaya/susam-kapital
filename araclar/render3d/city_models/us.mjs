// New York · Brooklyn (US) city module — Susam Kapital Wave 2. Contract: tartisma/100_notlar/Sonnet-7.md (SOZLESME v1).
import * as THREE from 'three';
import { PALETTE, matte, metal, ceramic, glass, makeContactShadow, makeCanvasTexture } from '../palette.mjs';

export const CITY = 'us';

const DISH_SPEC = { kind: 'food', cell: [256, 256], foot: [128, 128], density: 8, yawDeg: 35, pitchDeg: 40, paddingFrac: 0.09 };
const STATION_SPEC = { kind: 'room_prop', cell: [112, 104], foot: [56, 92], density: 2, pitchDeg: 40, yawDeg: 0, paddingFrac: 0.08 }; // same centred fit as TR stations (bottom margin >= 4 px)

export const MODEL_SPECS = {
  room_us_bg: { kind: 'room_bg', cell: [750, 920], foot: [0, 0], density: 2 },
};
for (let i = 1; i <= 6; i++) {
  MODEL_SPECS[`food_us_${i}`] = { ...DISH_SPEC };
  MODEL_SPECS[`station_us_${i}`] = { ...STATION_SPEC };
}

export const RECIPES = [
  { slot: 0, name: 'Pretzel', iconKey: 'food_pretzel', dishKey: 'dish.us.0', dishModel: 'food_us_1', equipKey: 'equip.us.0', equipModel: 'station_us_1', silhouette: 'buyuk dugumlu pretzel halkasi, tuz taneleri', palette: 'parlak kahve, beyaz tuz, kirmizi kareli kagit' },
  { slot: 1, name: 'Krem peynirli bagel', iconKey: 'food_bagel', dishKey: 'dish.us.1', dishModel: 'food_us_2', equipKey: 'equip.us.1', equipModel: 'station_us_2', silhouette: 'ortasi delik halka, krem peynir ve somon', palette: 'ten kahve, beyaz, somon pembe' },
  { slot: 2, name: 'Hot dog', iconKey: 'food_hot_dog', dishKey: 'dish.us.2', dishModel: 'food_us_3', equipKey: 'equip.us.2', equipModel: 'station_us_3', silhouette: 'uzun ekmek icinde sosis, hardal zikzagi', palette: 'ekmek bali, sosis kirmizisi, hardal sari' },
  { slot: 3, name: 'Dilim pizza', iconKey: 'food_pizza_slice', dishKey: 'dish.us.3', dishModel: 'food_us_4', equipKey: 'equip.us.3', equipModel: 'station_us_4', silhouette: 'ucgen dilim, kalin kenar, pepperoni daireleri', palette: 'peynir turuncusu, pepperoni kirmizisi' },
  { slot: 4, name: 'Cheeseburger', iconKey: 'food_cheeseburger', dishKey: 'dish.us.4', dishModel: 'food_us_5', equipKey: 'equip.us.4', equipModel: 'station_us_5', silhouette: 'uzun katmanli kubbe ekmek, sarkan peynir, patates', palette: 'ekmek bali, yesil, sari peynir, kahve' },
  { slot: 5, name: 'Füme etli pastrami sandviç', iconKey: 'food_pastrami', dishKey: 'dish.us.5', dishModel: 'food_us_6', equipKey: 'equip.us.5', equipModel: 'station_us_6', silhouette: 'cavdar ekmegi arasinda kalin bordo et, tursu', palette: 'bordo, cavdar kahvesi, tursu yesili' },
];

// ---------------------------------------------------------------- helpers

// Palette-bound colour helpers: read the ACTIVE A/B preset at render time (palette.mjs setPalettePreset).
const hexStr = (n) => '#' + new THREE.Color(n).getHexString();
/** Blend a fixed base colour toward a live PALETTE key (stone / terracotta / light ...). */
function pal(base, key, t) {
  const c = new THREE.Color(base).lerp(new THREE.Color(PALETTE[key]), t);
  return '#' + c.getHexString();
}
function put(g, mesh, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  mesh.position.set(x, y, z);
  mesh.rotation.set(mesh.rotation.x + rx, mesh.rotation.y + ry, mesh.rotation.z + rz);
  g.add(mesh);
  return mesh;
}
const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
const cyl = (rt, rb, h, mat, seg = 24) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
const ball = (r, mat, sx = 1, sy = 1, sz = 1, seg = 14) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 4)), mat);
  m.scale.set(sx, sy, sz);
  return m;
};
const dome = (r, mat, sx = 1, sy = 1, sz = 1) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  m.scale.set(sx, sy, sz);
  return m;
};
const torus = (R, r, mat, seg = 28, flat = true) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 12, seg), mat);
  if (flat) m.rotation.x = Math.PI / 2;
  return m;
};
const shade = (g, rx, rz, o = 0.15) => g.add(makeContactShadow(rx, rz, o));
function checkerTex(a = '#d23a2c', b = '#fff7e8', n = 6) {
  return makeCanvasTexture(128, 128, (c, w, h) => {
    const s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { c.fillStyle = (x + y) % 2 ? a : b; c.fillRect(x * s, y * s, s, s); }
  });
}
function paper(g, w = 0.86, d = 0.7) {
  const m = matte(0xffffff, { map: checkerTex(), roughness: 0.9 });
  put(g, box(w, 0.025, d, m), 0, 0.0125, 0, 0, 0.12, 0);
  return 0.025;
}

// ---------------------------------------------------------------- dishes
function pretzelParts(g, scale, y0, matBody, matSalt, tube) {
  const V = (x, z, m) => new THREE.Vector3(x * scale, y0 + tube * m, z * scale);
  const ringPts = [[-0.3, -0.12], [-0.34, 0.08], [-0.2, 0.26], [0, 0.32], [0.2, 0.26], [0.34, 0.08], [0.3, -0.12]].map(([x, z]) => V(x, z, 1));
  const tailA = [[-0.3, -0.12, 1], [-0.12, -0.3, 1.2], [0.05, -0.2, 2.0], [0.22, -0.05, 1.3], [0.31, 0.06, 1.1]].map(([x, z, m]) => V(x, z, m));
  const tailB = [[0.3, -0.12, 1.9], [0.12, -0.3, 2.1], [-0.05, -0.2, 1.5], [-0.22, -0.05, 1.3], [-0.31, 0.06, 1.1]].map(([x, z, m]) => V(x, z, m));
  const curves = [ringPts, tailA, tailB].map((p) => new THREE.CatmullRomCurve3(p));
  for (const c of curves) g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 48, tube, 12, false), matBody));
  curves.forEach((c, k) => {
    for (let i = 0; i < 14; i++) {
      const p = c.getPoint((i + 0.5) / 14);
      put(g, box(tube * 0.55, tube * 0.3, tube * 0.3, matSalt), p.x, p.y + tube * 0.92, p.z, 0, i * 0.9 + k, 0);
    }
  });
}
function buildPretzel() {
  const g = new THREE.Group();
  paper(g);
  pretzelParts(g, 1.18, 0.025, matte(0x9a4f1c, { roughness: 0.32 }), matte(0xfffdf5, { roughness: 0.35 }), 0.058);
  return g;
}

function seedBagelTop(g, R, y, mat) {
  for (let i = 0; i < 20; i++) {
    const a = i * 0.99;
    put(g, ball(0.011, mat, 1.5, 0.7, 1, 6), Math.cos(a) * (R + (i % 3 - 1) * 0.03), y, Math.sin(a) * (R + (i % 3 - 1) * 0.03), 0, a, 0);
  }
}
function buildBagel() {
  const g = new THREE.Group();
  put(g, cyl(0.42, 0.3, 0.04, ceramic(0xfdfcf8), 40), 0, 0.02);
  put(g, torus(0.4, 0.014, ceramic(0x2f6fa8), 40), 0, 0.038);
  const crust = matte(0xcf9344, { roughness: 0.5 });
  const crumb = matte(0xefd3a0, { roughness: 0.7 });
  // bottom half
  const bot = torus(0.19, 0.085, crust);
  bot.scale.set(1, 1, 0.55);
  put(g, bot, -0.08, 0.1, 0.06);
  put(g, torus(0.19, 0.07, crumb), -0.08, 0.15, 0.06).scale.set(1, 1, 0.3);
  // cream cheese
  const cheese = matte(0xfffbf0, { roughness: 0.3 });
  const cc = torus(0.19, 0.06, cheese);
  cc.scale.set(1, 1, 0.55);
  put(g, cc, -0.08, 0.185, 0.06);
  put(g, ball(0.07, cheese, 1.3, 0.7, 1), -0.14, 0.24, 0.1);
  // salmon
  const lox = matte(0xf08a6e, { roughness: 0.3 });
  const lox2 = matte(0xf6a68c, { roughness: 0.3 });
  put(g, box(0.2, 0.014, 0.08, lox), -0.02, 0.255, 0.04, 0.1, 0.4, 0.1);
  put(g, box(0.16, 0.014, 0.07, lox2), -0.12, 0.27, 0.0, 0.1, -0.3, -0.1);
  for (let k = 0; k < 4; k++) put(g, ball(0.017, matte(0x5a7a3a), 1, 1, 1, 8), -0.18 + k * 0.05, 0.285, 0.1 + (k % 2) * 0.03);
  // top half leaning on the right
  const top = new THREE.Group();
  const t = torus(0.19, 0.085, crust);
  t.scale.set(1, 1, 0.55);
  put(top, t, 0, 0, 0);
  seedBagelTop(top, 0.19, 0.06, matte(0xfdf7e4));
  top.position.set(0.2, 0.17, -0.1);
  top.rotation.set(0.7, 0.1, -0.1);
  g.add(top);
  return g;
}

function buildHotDog() {
  const g = new THREE.Group();
  // red/white striped cardboard boat
  put(g, box(0.92, 0.03, 0.4, matte(0xc9302c)), 0, 0.015);
  for (const s of [-1, 1]) {
    put(g, box(0.92, 0.1, 0.03, matte(0xc9302c)), 0, 0.075, s * 0.19, s * 0.25, 0, 0);
    for (let k = -3; k <= 3; k++) put(g, box(0.06, 0.1, 0.031, matte(0xfff4df)), k * 0.13, 0.075, s * 0.19 + s * 0.0, s * 0.25, 0, 0);
  }
  const bun = matte(0xe9b565, { roughness: 0.55 });
  const bunIn = matte(0xf7dba5, { roughness: 0.7 });
  const mkBun = (z, rz) => {
    const o = new THREE.Group();
    put(o, cyl(0.1, 0.1, 0.62, bun, 18), 0, 0, 0, 0, 0, Math.PI / 2);
    put(o, ball(0.1, bun, 1, 1, 1, 14), -0.31, 0, 0);
    put(o, ball(0.1, bun, 1, 1, 1, 14), 0.31, 0, 0);
    o.position.set(0, 0.17, z);
    o.rotation.x = rz;
    return o;
  };
  g.add(mkBun(-0.06, -0.55));
  g.add(mkBun(0.07, 0.55));
  put(g, cyl(0.065, 0.065, 0.74, matte(0xa5372a, { roughness: 0.3 }), 18), 0, 0.24, 0, 0, 0, Math.PI / 2);
  put(g, ball(0.065, matte(0xa5372a, { roughness: 0.3 }), 1, 1, 1), -0.37, 0.24, 0);
  put(g, ball(0.065, matte(0xa5372a, { roughness: 0.3 }), 1, 1, 1), 0.37, 0.24, 0);
  // mustard & ketchup zigzag
  for (let k = 0; k < 9; k++) {
    put(g, box(0.07, 0.016, 0.02, matte(0xf6c726, { roughness: 0.25 })), -0.3 + k * 0.075, 0.315, (k % 2 ? 0.03 : -0.03), 0, k % 2 ? 0.7 : -0.7, 0);
    if (k % 2 === 0) put(g, box(0.05, 0.014, 0.018, matte(0xd32b1f, { roughness: 0.25 })), -0.26 + k * 0.075, 0.325, (k % 4 ? 0.05 : -0.05), 0, 0.4, 0);
  }
  return g;
}

function buildPizza() {
  const g = new THREE.Group();
  // paper plate
  put(g, cyl(0.37, 0.28, 0.03, matte(0xfffdf7, { roughness: 0.8 }), 40), 0, 0.015);
  put(g, torus(0.35, 0.014, matte(0xc9302c), 40), 0, 0.03);
  const shape = new THREE.Shape();
  shape.moveTo(-0.3, 0.2); shape.lineTo(0.3, 0.2); shape.lineTo(0, -0.34); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2 });
  geo.rotateX(Math.PI / 2);
  const slice = new THREE.Group();
  const cheese = new THREE.Mesh(geo, matte(0xf1a93a, { roughness: 0.3 }));
  slice.add(put(new THREE.Group(), cheese, 0, 0.05, 0));
  // sauce rim peeking at edge strips
  put(slice, box(0.62, 0.012, 0.03, matte(0xb53a1a)), 0, 0.058, 0.2);
  put(slice, cyl(0.036, 0.036, 0.54, matte(0xd9983f, { roughness: 0.5 }), 14), 0, 0.075, 0.23, 0, 0, Math.PI / 2);
  const pep = matte(0xb2231b, { roughness: 0.3 });
  for (const [x, z, r] of [[-0.15, 0.1, 0.06], [0.14, 0.1, 0.06], [0.0, -0.02, 0.065], [-0.05, -0.18, 0.05], [0.1, 0.18, 0.04]]) {
    put(slice, cyl(r, r, 0.018, pep, 16), x, 0.082, z);
    put(slice, cyl(r * 0.35, r * 0.35, 0.02, matte(0x7e1712), 10), x + r * 0.2, 0.084, z - r * 0.2);
  }
  put(slice, ball(0.035, matte(0x3f9a3d), 1.8, 0.2, 1), -0.02, 0.088, 0.14, 0, 0.5, 0);
  slice.position.set(0, 0.03, 0.02);
  slice.scale.set(1.22, 1.22, 1.22);
  slice.rotation.y = 0.1;
  g.add(slice);
  return g;
}

function buildCheeseburger() {
  const g = new THREE.Group();
  paper(g, 0.9, 0.72);
  const bun = matte(0xe0a04f, { roughness: 0.5 });
  const b = new THREE.Group();
  put(b, cyl(0.25, 0.24, 0.07, bun, 28), 0, 0.035);
  put(b, cyl(0.285, 0.285, 0.07, matte(0x6a3a1c, { roughness: 0.65 }), 28), 0, 0.105);
  // cheese slice with drooping corners
  put(b, box(0.5, 0.012, 0.5, matte(0xf8c21f, { roughness: 0.3 })), 0, 0.15, 0, 0, Math.PI / 4, 0);
  for (const [x, z, rx, rz] of [[0.2, 0.2, 0.6, -0.6], [-0.2, -0.2, -0.6, 0.6]]) put(b, box(0.14, 0.012, 0.14, matte(0xf8c21f)), x, 0.13, z, rx, Math.PI / 4, rz);
  put(b, cyl(0.26, 0.26, 0.03, matte(0xc9301f, { roughness: 0.3 }), 24), 0, 0.17);
  const lettuce = torus(0.255, 0.034, matte(0x5bb446, { roughness: 0.5 }), 36);
  put(b, lettuce, 0, 0.2);
  put(b, torus(0.22, 0.028, matte(0x7fcf5a, { roughness: 0.5 }), 36), 0, 0.215);
  put(b, dome(0.275, bun, 1, 0.78, 1), 0, 0.225);
  const sesame = matte(0xfffbe8);
  for (let i = 0; i < 16; i++) { const a = i * 2.4; const rr = 0.05 + (i % 4) * 0.045; put(b, ball(0.012, sesame, 1.6, 0.6, 1, 6), Math.cos(a) * rr, 0.225 + 0.21 * Math.sqrt(Math.max(0, 1 - (rr / 0.275) ** 2)) - 0.005, Math.sin(a) * rr, 0, a, 0); }
  b.position.set(-0.12, 0.03, 0.0);
  g.add(b);
  // fries carton
  put(g, box(0.18, 0.12, 0.12, matte(0xc9302c)), 0.33, 0.085, -0.1, 0, 0.3, 0);
  for (let i = 0; i < 7; i++) put(g, box(0.026, 0.2, 0.026, matte(0xf1c53f, { roughness: 0.5 })), 0.27 + i * 0.02, 0.2, -0.13 + (i % 3) * 0.035, (i - 3) * 0.06, 0.3, (i - 3) * 0.05);
  return g;
}

function buildPastrami() {
  const g = new THREE.Group();
  put(g, box(0.9, 0.04, 0.62, matte(PALETTE.woodLight)), 0, 0.02);
  put(g, box(0.76, 0.012, 0.5, matte(0xfdfbf4)), 0, 0.046, 0, 0, 0.05, 0);
  const rye = matte(0xa5683a, { roughness: 0.75 });
  const ryeIn = matte(0xe0b786, { roughness: 0.8 });
  const meatA = matte(0x7c2a2d, { roughness: 0.35 });
  const meatB = matte(0x9b3a38, { roughness: 0.35 });
  const edge = matte(0x3b1a1a, { roughness: 0.4 });
  const sw = new THREE.Group();
  put(sw, box(0.56, 0.07, 0.36, rye), 0, 0.035);
  put(sw, box(0.5, 0.012, 0.3, ryeIn), 0, 0.074);
  for (let i = 0; i < 5; i++) {
    const w = 0.6 - (i % 2) * 0.04;
    put(sw, box(w, 0.045, 0.34 + (i % 3) * 0.02, i % 2 ? meatA : meatB), (i % 2 ? 0.01 : -0.01), 0.1 + i * 0.045, (i - 2) * 0.01);
    put(sw, box(w + 0.002, 0.012, 0.35, edge), 0, 0.118 + i * 0.045, 0);
  }
  put(sw, box(0.5, 0.012, 0.03, matte(0xf1c726, { roughness: 0.3 })), 0, 0.34, 0.14);
  put(sw, box(0.56, 0.07, 0.36, rye), 0, 0.37);
  put(sw, ball(0.285, rye, 1, 0.25, 0.65), 0, 0.405);
  for (let i = 0; i < 10; i++) put(sw, ball(0.01, matte(0xe8d3a8), 1.6, 0.7, 1, 6), -0.22 + i * 0.05, 0.435, -0.06 + (i % 3) * 0.06);
  sw.position.set(-0.12, 0.05, 0);
  sw.rotation.y = 0.12;
  g.add(sw);
  // dill pickle spear
  const pick = matte(0x6fa22d, { roughness: 0.35 });
  put(g, cyl(0.05, 0.05, 0.34, pick, 10), 0.33, 0.09, 0.14, 0.1, 0.5, 1.4);
  put(g, cyl(0.045, 0.045, 0.34, matte(0x84b53a), 10), 0.3, 0.09, 0.02, 0.1, 0.4, 1.4);
  for (let k = 0; k < 6; k++) put(g, ball(0.012, matte(0x4f7a1f), 1, 1, 1, 6), 0.2 + k * 0.05, 0.14, 0.12 + (k % 2) * 0.02);
  return g;
}

// ---------------------------------------------------------------- stations
const brick = () => PALETTE.terracotta;
function stationBase(front = brick()) {
  const g = new THREE.Group();
  put(g, box(0.72, 0.06, 0.25, matte(0x2d3035)), 0, 0.03);
  put(g, box(0.74, 0.3, 0.26, matte(front, { roughness: 0.9 })), 0, 0.2);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) put(g, box(0.1, 0.012, 0.012, matte(0xe0c9a6)), -0.28 + k * 0.14 + (r % 2) * 0.07, 0.1 + r * 0.07, 0.135);
  put(g, box(0.78, 0.05, 0.3, metal(0xcfd6de, { roughness: 0.3 })), 0, 0.375);
  for (const sx of [-0.35, 0.35]) put(g, box(0.05, 0.3, 0.27, metal(0x555c66, { roughness: 0.4 })), sx, 0.2, 0);
  shade(g, 0.4, 0.14);
  return g;
}
const TOP = 0.4;
const steel = () => metal(0xc3cad2, { roughness: 0.3 });

function stationPretzel() {
  const g = stationBase();
  const brass = metal(PALETTE.brass);
  put(g, box(0.5, 0.26, 0.22, glass(PALETTE.glass, 0.3)), -0.08, TOP + 0.135);
  for (const x of [-0.33, 0.17]) for (const z of [-0.11, 0.11]) put(g, cyl(0.01, 0.01, 0.27, brass, 6), x, TOP + 0.135, z);
  put(g, box(0.52, 0.02, 0.24, brass), -0.08, TOP + 0.27);
  for (let i = 0; i < 3; i++) put(g, new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 8, 18), matte(0x9a4f1c, { roughness: 0.32 })), -0.2 + i * 0.12, TOP + 0.04 + (i % 2) * 0.1, 0, 0, 0, 0);
  for (let i = 0; i < 3; i++) put(g, new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 8, 18), matte(0xa85a24, { roughness: 0.32 })), -0.14 + i * 0.12, TOP + 0.16, 0.0);
  put(g, box(0.5, 0.012, 0.22, brass), -0.08, TOP + 0.115);
  put(g, box(0.08, 0.1, 0.08, matte(0xfdf7e8)), 0.29, TOP + 0.05, 0.05);
  put(g, box(0.01, 0.07, 0.07, matte(0xc9302c)), 0.33, TOP + 0.05, 0.05);
  return g;
}
function stationBagel() {
  const g = stationBase(0x8f3f26);
  put(g, cyl(0.012, 0.012, 0.3, steel(), 8), -0.2, TOP + 0.15);
  put(g, cyl(0.07, 0.07, 0.02, steel(), 16), -0.2, TOP + 0.01);
  for (let i = 0; i < 5; i++) put(g, new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.028, 8, 18), matte(i % 2 ? 0xcf9344 : 0xdba557, { roughness: 0.5 })), -0.2, TOP + 0.04 + i * 0.05, 0, Math.PI / 2, 0, 0);
  put(g, box(0.2, 0.13, 0.15, steel()), 0.1, TOP + 0.065);
  put(g, box(0.15, 0.012, 0.025, matte(0x23262b)), 0.1, TOP + 0.135, -0.03);
  put(g, box(0.15, 0.012, 0.025, matte(0x23262b)), 0.1, TOP + 0.135, 0.03);
  put(g, box(0.03, 0.03, 0.02, matte(0xc9302c)), 0.17, TOP + 0.08, 0.08);
  put(g, cyl(0.06, 0.055, 0.07, matte(0xfdf7e8), 16), 0.3, TOP + 0.035, 0.03);
  put(g, cyl(0.062, 0.062, 0.02, matte(0x2f6fa8), 16), 0.3, TOP + 0.075, 0.03);
  return g;
}
function stationHotDog() {
  const g = stationBase(0xa63a2a);
  put(g, box(0.48, 0.06, 0.22, steel()), -0.05, TOP + 0.03);
  for (let i = 0; i < 4; i++) {
    put(g, cyl(0.022, 0.022, 0.46, metal(0x9aa1a8), 10), -0.05, TOP + 0.075, -0.08 + i * 0.055, 0, 0, Math.PI / 2);
    if (i % 2 === 0) put(g, cyl(0.03, 0.03, 0.34, matte(0xa5372a, { roughness: 0.3 }), 12), -0.05 + (i - 1) * 0.02, TOP + 0.1, -0.08 + i * 0.055, 0, 0, Math.PI / 2);
    else put(g, cyl(0.03, 0.03, 0.3, matte(0xc4552f, { roughness: 0.3 }), 12), -0.05 + i * 0.01, TOP + 0.1, -0.08 + i * 0.055, 0, 0, Math.PI / 2);
  }
  put(g, box(0.5, 0.03, 0.24, glass(0xf6c35a, 0.35)), -0.05, TOP + 0.27);
  for (const x of [-0.3, 0.2]) put(g, cyl(0.01, 0.01, 0.2, steel(), 6), x, TOP + 0.17, -0.1);
  put(g, cyl(0.026, 0.03, 0.13, matte(0xf6c726), 10), 0.3, TOP + 0.065, 0.04);
  put(g, cyl(0.026, 0.03, 0.13, matte(0xd32b1f), 10), 0.34, TOP + 0.065, 0.0);
  return g;
}
function stationPizza() {
  const g = stationBase(0x8f3f26);
  const br = matte(0xa9482a, { roughness: 0.9 });
  put(g, box(0.4, 0.1, 0.24, br), -0.1, TOP + 0.05);
  put(g, dome(0.2, br, 1, 0.95, 1.1), -0.1, TOP + 0.1);
  put(g, box(0.16, 0.1, 0.05, matte(0x1f1410)), -0.1, TOP + 0.14, 0.12);
  put(g, dome(0.08, matte(0x1f1410), 1, 0.9, 0.6), -0.1, TOP + 0.185, 0.115);
  put(g, box(0.1, 0.03, 0.03, matte(0xff8a2a)), -0.1, TOP + 0.1, 0.135);
  put(g, cyl(0.065, 0.065, 0.012, matte(PALETTE.woodLight), 18), 0.25, TOP + 0.01, 0.07);
  put(g, box(0.02, 0.012, 0.17, matte(PALETTE.woodDark)), 0.25, TOP + 0.012, -0.08);
  for (let i = 0; i < 3; i++) put(g, box(0.12, 0.03, 0.12, matte(0xfdf7e8)), 0.26, TOP + 0.015 + i * 0.03, -0.04, 0, 0.1 * i, 0);
  put(g, box(0.125, 0.004, 0.125, matte(0xc9302c)), 0.26, TOP + 0.092, -0.04);
  return g;
}
function stationBurger() {
  const g = stationBase(0x2c4a63);
  put(g, box(0.5, 0.03, 0.24, matte(0x26292e, { roughness: 0.35 })), -0.04, TOP + 0.015);
  put(g, box(0.5, 0.05, 0.02, steel()), -0.04, TOP + 0.04, -0.12);
  for (const [x, z] of [[-0.2, 0.0], [-0.06, 0.05], [0.08, -0.02]]) {
    put(g, cyl(0.05, 0.05, 0.022, matte(0x6a3a1c, { roughness: 0.6 }), 16), x, TOP + 0.042, z);
    put(g, cyl(0.045, 0.045, 0.01, matte(0x4a2410), 16), x, TOP + 0.056, z);
  }
  put(g, box(0.1, 0.012, 0.09, steel()), 0.1, TOP + 0.04, 0.1, 0, 0.5, 0);
  put(g, box(0.02, 0.02, 0.15, matte(PALETTE.woodDark)), 0.16, TOP + 0.05, 0.16, 0, 0.5, 0);
  put(g, cyl(0.028, 0.032, 0.14, matte(0xd32b1f), 10), 0.29, TOP + 0.07, -0.04);
  put(g, cyl(0.028, 0.032, 0.14, matte(0xf6c726), 10), 0.33, TOP + 0.07, 0.04);
  return g;
}
function stationPastrami() {
  const g = stationBase(0x5a2a2c);
  put(g, box(0.26, 0.08, 0.2, matte(0xc9302c)), 0.12, TOP + 0.04);
  put(g, cyl(0.09, 0.09, 0.02, steel(), 24), 0.12, TOP + 0.14, 0.04, Math.PI / 2, 0, 0);
  put(g, box(0.03, 0.12, 0.05, steel()), 0.12, TOP + 0.1, -0.06);
  put(g, box(0.12, 0.1, 0.14, matte(0x7c2a2d, { roughness: 0.35 })), -0.14, TOP + 0.05);
  put(g, box(0.126, 0.012, 0.146, matte(0x3b1a1a)), -0.14, TOP + 0.103);
  put(g, box(0.2, 0.04, 0.14, matte(0x7c2a2d, { roughness: 0.35 })), -0.17, TOP + 0.02, 0.0).scale.set(1, 0.4, 1);
  for (let i = 0; i < 4; i++) put(g, box(0.1, 0.006, 0.12, matte(0x9b3a38)), 0.28, TOP + 0.01 + i * 0.008, -0.02, 0, 0.2 * i, 0);
  put(g, cyl(0.04, 0.04, 0.12, matte(0xf1e6cf), 12), 0.3, TOP + 0.06, 0.1, 0, 0, Math.PI / 2);
  put(g, cyl(0.02, 0.02, 0.1, matte(0x6fa22d, { roughness: 0.4 }), 8), -0.32, TOP + 0.06, 0.06);
  return g;
}

const BUILDERS = {
  food_us_1: buildPretzel, food_us_2: buildBagel, food_us_3: buildHotDog,
  food_us_4: buildPizza, food_us_5: buildCheeseburger, food_us_6: buildPastrami,
  station_us_1: stationPretzel, station_us_2: stationBagel, station_us_3: stationHotDog,
  station_us_4: stationPizza, station_us_5: stationBurger, station_us_6: stationPastrami,
};

export function createModel(modelId) {
  const fn = BUILDERS[modelId];
  if (!fn) throw new Error(`us: unknown model id ${modelId}`);
  const g = fn();
  g.name = modelId;
  return g;
}

// ---------------------------------------------------------------- room background (750 x 920, 2D canvas)
export function renderRoomBg(canvas) {
  const W = canvas.width || 750;
  const H = canvas.height || 920;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, W, H);
  let seed = 41;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // ---- brick wall 0..220
  c.fillStyle = pal('#e0c9a6', 'stone', 0.35); c.fillRect(0, 0, W, 220);
  const brickCols = [pal('#b5502f', 'terracotta', 0.6), pal('#a64628', 'terracotta', 0.6), pal('#c05c36', 'terracotta', 0.6), pal('#b04c2c', 'terracotta', 0.6), pal('#bb5733', 'terracotta', 0.6)];
  for (let y = 14, r = 0; y < 160; y += 14, r++) {
    for (let x = -((r % 2) * 20); x < W; x += 40) {
      c.fillStyle = brickCols[Math.floor(rnd() * brickCols.length)];
      c.fillRect(x + 1.5, y + 1.5, 37, 11);
      c.fillStyle = 'rgba(255,230,190,0.14)'; c.fillRect(x + 3, y + 2, 34, 2);
    }
  }
  c.fillStyle = '#2f2824'; c.fillRect(0, 0, W, 12);
  c.fillStyle = '#4a3d36'; c.fillRect(0, 12, W, 4);
  // steel-framed grid windows in the free band (y 22..96), warm glass
  for (const wx of [150, 375, 600]) {
    const x0 = wx - 70, y0 = 24, ww = 140, hh = 74;
    c.fillStyle = '#2b2f36'; c.fillRect(x0 - 5, y0 - 5, ww + 10, hh + 10);
    const gg = c.createLinearGradient(0, y0, 0, y0 + hh);
    gg.addColorStop(0, pal('#ffe7ae', 'light', 0.7)); gg.addColorStop(1, pal('#f7c870', 'light', 0.5));
    c.fillStyle = gg; c.fillRect(x0, y0, ww, hh);
    c.fillStyle = '#2b2f36';
    for (let i = 1; i < 5; i++) c.fillRect(x0 + (ww / 5) * i - 1.5, y0, 3, hh);
    for (let i = 1; i < 3; i++) c.fillRect(x0, y0 + (hh / 3) * i - 1.5, ww, 3);
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(x0 + 6, y0 + 6, 30, hh - 12);
    c.fillStyle = '#d9d2c4'; c.fillRect(x0 - 8, y0 + hh + 5, ww + 16, 6);
  }
  // brick pizza-oven arch relief on the far left edge, steel pipe on far right
  c.fillStyle = pal('#8f3f26', 'terracotta', 0.4); c.beginPath(); c.moveTo(4, 100); c.lineTo(4, 62); c.arc(28, 62, 24, Math.PI, 0); c.lineTo(52, 100); c.closePath(); c.fill();
  c.fillStyle = '#1f1410'; c.beginPath(); c.moveTo(14, 100); c.lineTo(14, 70); c.arc(28, 70, 14, Math.PI, 0); c.lineTo(42, 100); c.closePath(); c.fill();
  c.fillStyle = pal('#ff8a2a', 'copper', 0.5); c.beginPath(); c.moveTo(20, 100); c.lineTo(20, 80); c.arc(28, 80, 8, Math.PI, 0); c.lineTo(36, 100); c.closePath(); c.fill();
  c.fillStyle = '#9aa1a8'; c.fillRect(728, 17, 10, 140); c.fillStyle = '#c3cad2'; c.fillRect(730, 17, 3, 140);
  // white subway-tile dado (y 150..212) with green cap
  c.fillStyle = '#c9c1b2'; c.fillRect(0, 152, W, 60);
  for (let y = 154, r = 0; y < 212; y += 14, r++) for (let x = -((r % 2) * 20); x < W; x += 40) { c.fillStyle = '#f3ede0'; c.fillRect(x + 1.5, y + 1, 37, 11); }
  c.fillStyle = '#2c6e63'; c.fillRect(0, 148, W, 6);
  c.fillStyle = '#2f2824'; c.fillRect(0, 210, W, 3);
  c.fillStyle = pal('#e2cfa9', 'stoneDark', 0.4); c.fillRect(0, 213, W, 7);

  // ---- kitchen strip 220..420: cream / sand checker
  c.fillStyle = pal('#c9b48f', 'stoneDark', 0.4); c.fillRect(0, 220, W, 200);
  for (let y = 220, r = 0; y < 420; y += 50, r++) for (let x = 0, k = 0; x < W; x += 50, k++) {
    c.fillStyle = (r + k) % 2 ? pal('#ecdcbe', 'stone', 0.4) : pal('#dfcba6', 'stone', 0.4);
    c.fillRect(x + 2, y + 2, 46, 46);
    c.fillStyle = 'rgba(255,250,240,0.2)'; c.fillRect(x + 4, y + 4, 42, 3);
  }
  // ---- service corridor 420..530: steel grate (walkable), diamond lines
  c.fillStyle = '#8d949b'; c.fillRect(0, 420, W, 110);
  for (let x = 0; x < W; x += 15) { c.fillStyle = (x / 15) % 2 ? '#b3b9bf' : '#a3aab1'; c.fillRect(x + 1, 424, 13, 102); }
  c.strokeStyle = 'rgba(43,47,54,0.35)'; c.lineWidth = 2;
  for (let y = 436; y < 526; y += 22) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  c.fillStyle = '#2b2f36'; c.fillRect(0, 420, W, 5); c.fillRect(0, 525, W, 5);
  c.fillStyle = '#f2c14a'; for (let x = 0; x < W; x += 36) c.fillRect(x, 427, 18, 3);

  // ---- dining 530..920: hex mosaic
  c.fillStyle = pal('#c8b392', 'stoneDark', 0.4); c.fillRect(0, 530, W, H - 530);
  const hr = 15;
  const hw = hr * Math.sqrt(3);
  const hexCols = [pal('#efe2c7', 'stone', 0.4), pal('#e9dab9', 'stone', 0.4), pal('#f3e8d0', 'stone', 0.4), pal('#e4d3b0', 'stone', 0.4)];
  const hex = (cx, cy, fill) => {
    c.fillStyle = fill; c.beginPath();
    for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; const px = cx + (hr - 1.6) * Math.cos(a); const py = cy + (hr - 1.6) * Math.sin(a); if (i) c.lineTo(px, py); else c.moveTo(px, py); }
    c.closePath(); c.fill();
  };
  for (let row = 0, y = 534; y < H + hr; row++, y += hr * 1.5) {
    for (let x = (row % 2) * (hw / 2) - hw; x < W + hw; x += hw) {
      const inBorder = x > 40 && x < W - 40 && y > 540 && y < 872 && !(x > 74 && x < W - 74 && y > 566 && y < 846);
      let f = hexCols[Math.floor(rnd() * hexCols.length)];
      if (inBorder) f = rnd() < 0.5 ? pal('#c9744a', 'terracotta', 0.6) : '#3b8a84';
      else if (rnd() < 0.03) f = pal('#d98d5f', 'terracotta', 0.4);
      hex(x, y, f);
    }
  }
  // dark steel drain grate strip kept to the far margins only
  for (const gx of [8, W - 20]) { c.fillStyle = '#4a4f57'; c.fillRect(gx, 560, 12, 300); c.fillStyle = '#9aa1a8'; for (let y = 566; y < 856; y += 12) c.fillRect(gx + 1, y, 10, 3); }
  // entrance threshold at aisle x = 375 with steel mat
  const dx = 375, dw = 178, dy = H - 56;
  c.fillStyle = '#2b2f36'; c.beginPath(); c.roundRect(dx - dw / 2 - 12, dy - 10, dw + 24, 70, 10); c.fill();
  c.fillStyle = '#b3b9bf'; c.beginPath(); c.roundRect(dx - dw / 2, dy, dw, 60, 6); c.fill();
  c.fillStyle = '#8d949b'; for (let x = dx - dw / 2 + 6; x < dx + dw / 2 - 6; x += 12) c.fillRect(x, dy + 6, 5, 48);
  c.fillStyle = pal('#c9302c', 'terracotta', 0.5); c.fillRect(dx - dw / 2 + 12, dy + 3, dw - 24, 3);
}
