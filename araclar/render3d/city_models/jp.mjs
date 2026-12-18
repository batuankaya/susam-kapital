// Osaka · Namba (JP) city module — Susam Kapital Wave 2. Contract: tartisma/100_notlar/Sonnet-7.md (SOZLESME v1).
// Models are centred on (0,0,0), base on y = 0. Dishes ~0.8 wide, stations <= 0.78 wide.
import * as THREE from 'three';
import { PALETTE, matte, metal, ceramic, makeContactShadow } from '../palette.mjs';

export const CITY = 'jp';

const DISH_SPEC = { kind: 'food', cell: [256, 256], foot: [128, 128], density: 8, yawDeg: 35, pitchDeg: 40, paddingFrac: 0.09 };
const STATION_SPEC = { kind: 'room_prop', cell: [112, 104], foot: [56, 92], density: 2, pitchDeg: 40, yawDeg: 0, paddingFrac: 0.08 }; // same centred fit as TR stations (bottom margin >= 4 px)

export const MODEL_SPECS = {
  room_jp_bg: { kind: 'room_bg', cell: [750, 920], foot: [0, 0], density: 2 },
};
for (let i = 1; i <= 6; i++) {
  MODEL_SPECS[`food_jp_${i}`] = { ...DISH_SPEC };
  MODEL_SPECS[`station_jp_${i}`] = { ...STATION_SPEC };
}

export const RECIPES = [
  { slot: 0, name: 'Onigiri', iconKey: 'food_onigiri', dishKey: 'dish.jp.0', dishModel: 'food_jp_1', equipKey: 'equip.jp.0', equipModel: 'station_jp_1', silhouette: 'iki ucgen pirinc topu, siyah nori bandi', palette: 'beyaz, siyah, kirmizi ume' },
  { slot: 1, name: 'Takoyaki', iconKey: 'food_takoyaki', dishKey: 'dish.jp.1', dishModel: 'food_jp_2', equipKey: 'equip.jp.1', equipModel: 'station_jp_2', silhouette: 'ahsap tekne uzerinde alti yuvarlak top', palette: 'altin kahve, beyaz mayo, yesil nori' },
  { slot: 2, name: 'Gyoza', iconKey: 'food_gyoza', dishKey: 'dish.jp.2', dishModel: 'food_jp_3', equipKey: 'equip.jp.2', equipModel: 'station_jp_3', silhouette: 'oval tabakta yelpaze dizili hilal mantilar', palette: 'krem, altin taban, kirmizi aci yag' },
  { slot: 3, name: 'Kitsune udon', iconKey: 'food_kitsune_udon', dishKey: 'dish.jp.3', dishModel: 'food_jp_4', equipKey: 'equip.jp.3', equipModel: 'station_jp_4', silhouette: 'derin kirmizi kase, ustte iki ucgen aburaage', palette: 'kirmizi lak, amber, kahverengi tofu' },
  { slot: 4, name: 'Okonomiyaki', iconKey: 'food_okonomiyaki', dishKey: 'dish.jp.4', dishModel: 'food_jp_5', equipKey: 'equip.jp.4', equipModel: 'station_jp_5', silhouette: 'demir plakada kalin yassi kek, mayo ormesi', palette: 'koyu sos kahvesi, beyaz mayo, yesil' },
  { slot: 5, name: 'Tonkatsu', iconKey: 'food_tonkatsu', dishKey: 'dish.jp.5', dishModel: 'food_jp_6', equipKey: 'equip.jp.5', equipModel: 'station_jp_6', silhouette: 'dikdortgen tabakta dilimli kotlet, lahana yigini', palette: 'altin, acik yesil, limon' },
];

// ---------------------------------------------------------------- helpers

// Palette-bound colour helpers: read the ACTIVE A/B preset at render time (palette.mjs setPalettePreset).
const hexStr = (n) => '#' + new THREE.Color(n).getHexString();
/** Blend a fixed base colour toward a live PALETTE key (stone / terracotta / light ...). */
function pal(base, key, t) {
  const c = new THREE.Color(base).lerp(new THREE.Color(PALETTE[key]), t);
  return '#' + c.getHexString();
}
const col = (h) => new THREE.Color(h);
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
const torus = (R, r, mat, seg = 28) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 10, seg), mat);
  m.rotation.x = Math.PI / 2;
  return m;
};
function plate(g, { r = 0.4, h = 0.05, color = PALETTE.creamLight, rim = PALETTE.ink, sx = 1, sz = 1 } = {}) {
  const base = cyl(r, r * 0.66, h, ceramic(color), 40);
  base.scale.set(sx, 1, sz);
  put(g, base, 0, h / 2);
  const ring = torus(r * 0.97, 0.016, ceramic(rim), 40);
  ring.scale.set(sx, sz, 1);
  put(g, ring, 0, h * 0.98);
  return h;
}
const shade = (g, rx, rz, o = 0.15) => g.add(makeContactShadow(rx, rz, o));

// ---------------------------------------------------------------- dishes
function buildOnigiri() {
  const g = new THREE.Group();
  const top = plate(g, { r: 0.42, color: 0x39445a, rim: PALETTE.brass, h: 0.05 });
  const rice = matte(0xfffdf6, { roughness: 0.62 });
  const nori = matte(0x141a14, { roughness: 0.45 });
  const make = (x, z, ry, ume) => {
    const o = new THREE.Group();
    const body = cyl(0.2, 0.22, 0.2, rice, 3);
    body.rotation.y = Math.PI / 2;
    put(o, body, 0, 0.1);
    const roundTop = ball(0.14, rice, 1.2, 0.6, 1.0);
    put(o, roundTop, 0, 0.21);
    const band = cyl(0.205, 0.225, 0.1, nori, 3);
    band.rotation.y = Math.PI / 2;
    put(o, band, 0.0, 0.05);
    if (ume) put(o, ball(0.04, matte(0xc9242a, { roughness: 0.4 }), 1, 0.7, 1), 0, 0.3, 0.02);
    else for (let s = 0; s < 6; s++) put(o, ball(0.012, matte(0x222222)), -0.05 + s * 0.02, 0.29, 0.03 * (s % 2 ? 1 : -1));
    o.position.set(x, top, z);
    o.rotation.y = ry;
    g.add(o);
  };
  make(-0.17, 0.02, 0.35, true);
  make(0.17, -0.04, -0.25, false);
  // takuan pickle slices
  for (let i = 0; i < 3; i++) put(g, cyl(0.05, 0.05, 0.02, matte(0xf1d23c)), -0.06 + i * 0.06, top + 0.012 + i * 0.012, 0.26, 0.15, 0, 0.1);
  return g;
}

function buildTakoyaki() {
  const g = new THREE.Group();
  const wood = matte(0xd9b27c);
  put(g, box(0.86, 0.05, 0.56, wood), 0, 0.025);
  put(g, box(0.86, 0.055, 0.035, matte(PALETTE.woodLight)), 0, 0.06, 0.27);
  put(g, box(0.86, 0.055, 0.035, matte(PALETTE.woodLight)), 0, 0.06, -0.27);
  put(g, box(0.035, 0.055, 0.5, matte(PALETTE.woodLight)), 0.415, 0.06, 0);
  put(g, box(0.035, 0.055, 0.5, matte(PALETTE.woodLight)), -0.415, 0.06, 0);
  const ballMat = matte(0xb9732f, { roughness: 0.5 });
  const dark = matte(0x3b1d0e, { roughness: 0.3 });
  const mayo = matte(0xfff6dc, { roughness: 0.3 });
  const nori = matte(0x2f7a3a);
  const bonito = matte(0xe6b787);
  let n = 0;
  for (const z of [-0.14, 0.14]) {
    for (const x of [-0.26, 0, 0.26]) {
      put(g, ball(0.125, ballMat), x, 0.17, z);
      const sauce = ball(0.11, dark, 1, 0.45, 1);
      put(g, sauce, x, 0.235, z);
      put(g, box(0.17, 0.012, 0.022, mayo), x, 0.275, z - 0.02, 0, 0.5 + n * 0.3, 0);
      put(g, box(0.17, 0.012, 0.022, mayo), x, 0.28, z + 0.03, 0, -0.5, 0);
      put(g, box(0.035, 0.01, 0.03, nori), x + 0.05, 0.29, z + 0.04, 0, 0.5, 0);
      put(g, box(0.03, 0.012, 0.012, bonito), x - 0.04, 0.3, z, 0.3, n, 0.2);
      put(g, box(0.03, 0.012, 0.012, bonito), x - 0.02, 0.31, z + 0.03, 0.2, n + 1, 0.4);
      n++;
    }
  }
  put(g, cyl(0.006, 0.006, 0.3, matte(0xe8d3a8), 6), 0.3, 0.35, 0.02, 0, 0, 1.2);
  return g;
}

function buildGyoza() {
  const g = new THREE.Group();
  const top = plate(g, { r: 0.4, color: 0xf3ead6, rim: PALETTE.cini, sx: 1.08, sz: 0.88 });
  const skin = matte(0xf6e0b4, { roughness: 0.5 });
  const crisp = matte(0xc4812d, { roughness: 0.45 });
  for (let i = 0; i < 5; i++) {
    const a = -0.5 + i * 0.25;
    const o = new THREE.Group();
    const body = ball(0.15, skin, 1.0, 0.5, 0.55, 16);
    put(o, body, 0, 0.045, 0);
    put(o, ball(0.15, crisp, 1.02, 0.14, 0.52, 14), 0, 0.01, 0.0);
    for (let k = 0; k < 6; k++) put(o, box(0.012, 0.03, 0.05, skin), -0.09 + k * 0.036, 0.11 - Math.abs(k - 2.5) * 0.004, 0.015, 0.1, 0, 0);
    o.position.set(-0.28 + i * 0.13, top + 0.004, 0.12 + Math.sin(i * 0.9) * 0.02 - 0.02);
    o.rotation.y = 1.5708 + a * 0.5;
    o.scale.set(0.75, 1, 0.75);
    g.add(o);
  }
  // soy dipping dish with chili oil
  const dish = cyl(0.1, 0.07, 0.05, ceramic(0xf5f5f0), 20);
  put(g, dish, 0.27, top + 0.02, -0.17);
  put(g, cyl(0.082, 0.082, 0.006, matte(0x2a1409, { roughness: 0.15 }), 20), 0.27, top + 0.046, -0.17);
  put(g, ball(0.02, matte(0xd9261c), 1.4, 0.2, 1), 0.285, top + 0.052, -0.16);
  for (let k = 0; k < 4; k++) put(g, cyl(0.012, 0.012, 0.03, matte(0x4fa840), 6), -0.1 + k * 0.025, top + 0.12 + 0.002 * k, -0.17 + k * 0.01, 0, 0, 1.5);
  return g;
}

function buildKitsuneUdon() {
  const g = new THREE.Group();
  const red = ceramic(0xb12a24, { roughness: 0.3 });
  put(g, cyl(0.2, 0.17, 0.03, matte(0x3a1c10), 28), 0, 0.015);
  put(g, cyl(0.4, 0.2, 0.28, red, 36), 0, 0.17);
  put(g, torus(0.395, 0.022, ceramic(0xe8b24a), 36), 0, 0.31);
  const inner = cyl(0.37, 0.37, 0.01, matte(0xd49236, { roughness: 0.2 }), 36);
  put(g, inner, 0, 0.29);
  // noodles
  const nood = matte(0xfaf0d6, { roughness: 0.5 });
  for (let i = 0; i < 4; i++) {
    const t = torus(0.17 + i * 0.03, 0.028, nood, 28);
    t.scale.set(1, 1, 1.0);
    put(g, t, 0, 0.3 + i * 0.012, 0);
  }
  put(g, ball(0.2, nood, 1, 0.3, 1), 0, 0.31, 0);
  // aburaage triangles
  const tofu = matte(0xb4691d, { roughness: 0.55 });
  const tofuLight = matte(0xd89a45, { roughness: 0.5 });
  for (const [x, z, r] of [[-0.12, 0.06, 0.3], [0.1, -0.06, 0.9]]) {
    const o = new THREE.Group();
    const t = cyl(0.17, 0.17, 0.07, tofu, 3);
    put(o, t, 0, 0.035);
    put(o, cyl(0.15, 0.15, 0.012, tofuLight, 3), 0, 0.075);
    o.position.set(x, 0.33, z);
    o.rotation.y = r;
    g.add(o);
  }
  // narutomaki
  put(g, cyl(0.055, 0.055, 0.025, matte(0xfdf5ee), 18), 0.22, 0.335, 0.17);
  put(g, torus(0.03, 0.006, matte(0xf06a85), 14), 0.22, 0.351, 0.17);
  // scallion
  for (let k = 0; k < 6; k++) put(g, cyl(0.018, 0.018, 0.012, matte(0x4fa840), 8), -0.22 + k * 0.024, 0.37 + (k % 2) * 0.004, -0.16 + k * 0.012, 0, 0, 0);
  // chopsticks
  put(g, cyl(0.008, 0.008, 0.6, matte(PALETTE.woodLight), 6), 0.05, 0.43, 0.36, 0, 0.4, 1.45);
  put(g, cyl(0.008, 0.008, 0.6, matte(PALETTE.woodLight), 6), 0.09, 0.43, 0.36, 0, 0.38, 1.45);
  return g;
}

function buildOkonomiyaki() {
  const g = new THREE.Group();
  const iron = metal(0x30343a, { roughness: 0.5 });
  put(g, cyl(0.42, 0.4, 0.045, iron, 40), 0, 0.022);
  put(g, box(0.34, 0.03, 0.06, matte(PALETTE.woodDark)), 0.52, 0.03, 0.0);
  const cake = cyl(0.33, 0.35, 0.12, matte(0x6e3416, { roughness: 0.28 }), 40);
  put(g, cake, 0, 0.105);
  put(g, cyl(0.32, 0.32, 0.01, matte(0x4b2210, { roughness: 0.2 }), 40), 0, 0.168);
  const mayo = matte(0xfff3d2, { roughness: 0.3 });
  for (let i = -3; i <= 3; i++) {
    put(g, box(0.56 - Math.abs(i) * 0.03, 0.012, 0.018, mayo), 0, 0.18, i * 0.075, 0, 0.55, 0);
    put(g, box(0.56 - Math.abs(i) * 0.03, 0.012, 0.018, mayo), 0, 0.184, i * 0.075, 0, -0.55, 0);
  }
  const green = matte(0x3f9a3d);
  const ginger = matte(0xd32d36);
  const bonito = matte(0xe8bf93);
  for (let k = 0; k < 14; k++) {
    const a = k * 2.399;
    const rr = 0.05 + (k % 5) * 0.045;
    put(g, box(0.03, 0.01, 0.014, k % 3 ? green : bonito), Math.cos(a) * rr, 0.2, Math.sin(a) * rr, 0.2, a, 0.1);
  }
  put(g, box(0.1, 0.014, 0.025, ginger), -0.18, 0.195, 0.12, 0, 0.7, 0);
  // spatula
  put(g, box(0.1, 0.012, 0.15, metal(PALETTE.silver)), -0.52, 0.04, -0.18, 0, 0.5, 0);
  put(g, box(0.03, 0.03, 0.22, matte(PALETTE.woodDark)), -0.46, 0.05, 0.0, 0, 0.5, 0);
  return g;
}

function buildTonkatsu() {
  const g = new THREE.Group();
  put(g, box(0.9, 0.04, 0.62, ceramic(0xf7f1e3)), 0, 0.02);
  put(g, box(0.9, 0.012, 0.62, ceramic(0x2d4a63)), 0, 0.012);
  put(g, box(0.86, 0.02, 0.58, ceramic(0xf7f1e3)), 0, 0.045);
  const crumb = matte(0xd9902f, { roughness: 0.72 });
  const crumbDk = matte(0xb36d1a, { roughness: 0.72 });
  const meat = matte(0xf7e1c4, { roughness: 0.7 });
  for (let i = 0; i < 5; i++) {
    const o = new THREE.Group();
    put(o, box(0.13, 0.16, 0.3, crumb), 0, 0.08);
    put(o, box(0.132, 0.01, 0.302, crumbDk), 0, 0.165);
    put(o, box(0.115, 0.13, 0.012, meat), 0, 0.08, 0.152);
    put(o, box(0.1, 0.005, 0.26, meat), 0, 0.168);
    o.position.set(-0.14 + i * 0.125, 0.055, 0.12);
    o.rotation.set(-0.12, 0, 0);
    g.add(o);
  }
  // shredded cabbage
  const cab = [matte(0xa9d86e), matte(0xdff0b8), matte(0x84c34e)];
  for (let k = 0; k < 14; k++) {
    const a = k * 1.7;
    put(g, ball(0.075 + (k % 3) * 0.01, cab[k % 3], 1, 0.9, 1), -0.2 + Math.cos(a) * 0.1 + (k % 2) * 0.04, 0.1 + (k > 8 ? 0.07 : 0.02) + (k % 3) * 0.015, -0.18 + Math.sin(a) * 0.07);
  }
  put(g, ball(0.06, matte(0xe5c53a), 1.2, 0.6, 0.8), 0.06, 0.1, -0.17);
  put(g, ball(0.045, matte(0xd33a2c), 1, 0.7, 1), 0.2, 0.1, -0.17);
  // lemon wedge
  put(g, ball(0.06, matte(0xf2d146), 1.4, 0.6, 0.8), 0.32, 0.085, -0.2, 0, 0.5, 0);
  put(g, cyl(0.07, 0.07, 0.04, ceramic(0x2b1a12), 18), 0.33, 0.08, 0.08);
  put(g, cyl(0.055, 0.055, 0.008, matte(0x2a1005, { roughness: 0.15 }), 18), 0.33, 0.102, 0.08);
  return g;
}

// ---------------------------------------------------------------- stations
function stationBase(cloth = 0x2b3a67, top = PALETTE.stone) {
  const g = new THREE.Group();
  put(g, box(0.72, 0.06, 0.25, matte(PALETTE.inkDark)), 0, 0.03);
  put(g, box(0.74, 0.3, 0.26, matte(PALETTE.woodLight)), 0, 0.2);
  put(g, box(0.58, 0.2, 0.03, matte(cloth, { roughness: 0.9 })), 0, 0.2, 0.125);
  for (let k = 0; k < 4; k++) put(g, box(0.1, 0.012, 0.032, matte(0xf4efe4)), -0.21 + k * 0.14, 0.24, 0.128);
  for (const sx of [-0.33, 0.33]) put(g, box(0.06, 0.3, 0.27, matte(PALETTE.woodDark)), sx, 0.2, 0);
  put(g, box(0.78, 0.05, 0.3, matte(top, { roughness: 0.6 })), 0, 0.375);
  shade(g, 0.4, 0.14);
  return g;
}
const TOP = 0.4;

function stationOnigiri() {
  const g = stationBase(0x2b3a67);
  const wood = matte(0xc99a62);
  put(g, cyl(0.15, 0.13, 0.18, wood, 24), -0.17, TOP + 0.09, 0);
  put(g, torus(0.15, 0.012, metal(PALETTE.brass), 24), -0.17, TOP + 0.1);
  put(g, torus(0.15, 0.012, metal(PALETTE.brass), 24), -0.17, TOP + 0.04);
  put(g, ball(0.13, matte(0xfffdf4), 1, 0.55, 1), -0.17, TOP + 0.19);
  for (let i = 0; i < 3; i++) put(g, box(0.1, 0.012, 0.13, matte(0x141a14)), 0.1 + i * 0.002, TOP + 0.01 + i * 0.012, 0.03);
  for (const [x, z, r] of [[0.1, -0.05, 0.3], [0.24, 0.0, -0.3]]) {
    const t = cyl(0.07, 0.075, 0.08, matte(0xfffdf4), 3);
    put(g, t, x, TOP + 0.04 + 0.04, z, 0, r + 1.57, 0);
    put(g, cyl(0.072, 0.077, 0.035, matte(0x141a14), 3), x, TOP + 0.075, z, 0, r + 1.57, 0);
  }
  put(g, box(0.02, 0.2, 0.02, matte(PALETTE.woodDark)), 0.31, TOP + 0.1, -0.1);
  return g;
}
function stationTakoyaki() {
  const g = stationBase(0xa23330);
  const iron = metal(0x2c2f35, { roughness: 0.5 });
  put(g, box(0.46, 0.05, 0.24, iron), -0.05, TOP + 0.025);
  const ballMat = matte(0xc98134, { roughness: 0.5 });
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
    put(g, ball(0.052, c % 2 ? ballMat : matte(0xe0a24d), 1, 0.85, 1), -0.19 + c * 0.093, TOP + 0.075, -0.05 + r * 0.095);
  }
  put(g, box(0.16, 0.03, 0.03, matte(PALETTE.woodDark)), 0.26, TOP + 0.04, 0.0);
  put(g, box(0.18, 0.035, 0.06, matte(0xc7392b)), 0.0, TOP + 0.06, 0.12);
  put(g, cyl(0.006, 0.006, 0.2, matte(PALETTE.silver), 6), 0.3, TOP + 0.12, 0.05, 0, 0, 0.9);
  put(g, cyl(0.006, 0.006, 0.2, matte(PALETTE.silver), 6), 0.33, TOP + 0.12, 0.05, 0, 0, 0.8);
  // red lantern
  put(g, ball(0.09, matte(0xd63a2e), 0.9, 1.1, 0.9), 0.28, TOP + 0.45, -0.07);
  put(g, cyl(0.05, 0.05, 0.02, matte(0x1c1c1c), 12), 0.28, TOP + 0.55, -0.07);
  put(g, cyl(0.05, 0.05, 0.02, matte(0x1c1c1c), 12), 0.28, TOP + 0.35, -0.07);
  put(g, cyl(0.008, 0.008, 0.3, matte(0x1c1c1c), 6), 0.28, TOP + 0.25, -0.07);
  return g;
}
function stationGyoza() {
  const g = stationBase(0x3d6a5a);
  put(g, box(0.5, 0.035, 0.24, metal(0x9aa1a8, { roughness: 0.4 })), -0.08, TOP + 0.018);
  const skin = matte(0xf2dcae);
  for (let i = 0; i < 5; i++) put(g, ball(0.045, skin, 1.3, 0.55, 0.8), -0.25 + i * 0.075, TOP + 0.05, -0.04, 0, 0, 0);
  for (let i = 0; i < 4; i++) put(g, ball(0.045, skin, 1.3, 0.55, 0.8), -0.21 + i * 0.075, TOP + 0.05, 0.06);
  const bam = matte(0xd9b46b);
  put(g, cyl(0.12, 0.12, 0.08, bam, 24), 0.27, TOP + 0.04, 0.02);
  put(g, cyl(0.12, 0.12, 0.08, bam, 24), 0.27, TOP + 0.12, 0.02);
  put(g, cyl(0.045, 0.12, 0.07, bam, 24), 0.27, TOP + 0.19, 0.02);
  for (let k = 0; k < 3; k++) put(g, ball(0.04 + k * 0.008, matte(0xffffff, { transparent: true, opacity: 0.55 }), 1, 1, 1, 10), 0.27 + k * 0.01, TOP + 0.28 + k * 0.07, 0.02);
  put(g, box(0.15, 0.012, 0.09, metal(PALETTE.silver)), -0.18, TOP + 0.045, -0.12, 0, 0.3, 0);
  return g;
}
function stationUdon() {
  const g = stationBase(0x2b3a67);
  const steel = metal(0xbfc6cc, { roughness: 0.35 });
  put(g, cyl(0.17, 0.17, 0.22, steel, 28), -0.14, TOP + 0.11);
  put(g, torus(0.17, 0.014, steel, 28), -0.14, TOP + 0.22);
  put(g, cyl(0.15, 0.15, 0.01, matte(0xeed9a0), 28), -0.14, TOP + 0.2);
  put(g, box(0.08, 0.025, 0.03, matte(PALETTE.woodDark)), -0.35, TOP + 0.18, 0);
  put(g, box(0.08, 0.025, 0.03, matte(PALETTE.woodDark)), 0.07, TOP + 0.18, 0);
  for (let k = 0; k < 4; k++) put(g, ball(0.05 + k * 0.012, matte(0xffffff, { transparent: true, opacity: 0.5 }), 1, 1, 1, 10), -0.14 + (k % 2) * 0.03, TOP + 0.3 + k * 0.07, 0);
  // wooden strainer basket
  put(g, cyl(0.075, 0.06, 0.06, matte(PALETTE.woodLight), 16), 0.22, TOP + 0.03, 0.02);
  put(g, box(0.26, 0.02, 0.025, matte(PALETTE.woodDark)), 0.34, TOP + 0.06, 0.02);
  // red bowls
  put(g, cyl(0.065, 0.04, 0.05, ceramic(0xb12a24), 16), 0.17, TOP + 0.025, -0.08);
  // noren strip
  put(g, box(0.5, 0.1, 0.01, matte(0x2b3a67, { roughness: 0.95 })), 0.0, TOP + 0.55, -0.1);
  put(g, cyl(0.01, 0.01, 0.56, matte(PALETTE.woodDark), 6), 0, TOP + 0.61, -0.1, 0, 0, 1.5708);
  return g;
}
function stationOkonomiyaki() {
  const g = stationBase(0x6b3b24);
  put(g, box(0.5, 0.03, 0.24, metal(0x30343a, { roughness: 0.45 })), -0.05, TOP + 0.016);
  put(g, cyl(0.1, 0.1, 0.045, matte(0x6e3416, { roughness: 0.3 }), 24), -0.12, TOP + 0.05);
  put(g, cyl(0.09, 0.09, 0.008, matte(0xfff3d2), 24), -0.12, TOP + 0.077);
  put(g, cyl(0.07, 0.07, 0.03, matte(0xc4812d), 24), 0.08, TOP + 0.045, 0.03);
  put(g, box(0.13, 0.012, 0.09, metal(PALETTE.silver)), 0.0, TOP + 0.045, 0.14, 0, 0.3, 0);
  put(g, box(0.02, 0.02, 0.18, matte(PALETTE.woodDark)), 0.02, TOP + 0.05, 0.2, 0, 0.3, 0);
  put(g, cyl(0.075, 0.06, 0.09, ceramic(0xf6efe0), 20), 0.29, TOP + 0.045, 0.0);
  put(g, cyl(0.062, 0.062, 0.006, matte(0xe0b25a), 20), 0.29, TOP + 0.092);
  put(g, cyl(0.03, 0.035, 0.12, matte(0x3b1d0e), 12), 0.29, TOP + 0.06, -0.1);
  put(g, cyl(0.012, 0.012, 0.03, matte(0xd63a2e), 8), 0.29, TOP + 0.14, -0.1);
  return g;
}
function stationTonkatsu() {
  const g = stationBase(0x7a2a2a);
  const steel = metal(0xbfc6cc, { roughness: 0.35 });
  put(g, box(0.3, 0.12, 0.22, steel), -0.2, TOP + 0.06);
  put(g, box(0.26, 0.012, 0.18, matte(0xe9a53b, { roughness: 0.15 })), -0.2, TOP + 0.122);
  put(g, box(0.1, 0.02, 0.025, matte(0xc7392b)), -0.05, TOP + 0.13, 0.0);
  put(g, box(0.2, 0.012, 0.14, metal(0x77808a)), -0.22, TOP + 0.135, -0.02);
  put(g, box(0.26, 0.04, 0.17, matte(0xf2e8d0)), 0.2, TOP + 0.02, 0.0);
  put(g, box(0.15, 0.04, 0.1, matte(0xd9902f)), 0.2, TOP + 0.06, 0.0);
  for (let k = 0; k < 3; k++) put(g, box(0.05, 0.05, 0.1, matte(0xd9902f)), 0.15 + k * 0.05, TOP + 0.1, 0.01);
  put(g, cyl(0.04, 0.04, 0.05, ceramic(0x2b1a12), 14), 0.29, TOP + 0.025, 0.12);
  return g;
}

const BUILDERS = {
  food_jp_1: buildOnigiri, food_jp_2: buildTakoyaki, food_jp_3: buildGyoza,
  food_jp_4: buildKitsuneUdon, food_jp_5: buildOkonomiyaki, food_jp_6: buildTonkatsu,
  station_jp_1: stationOnigiri, station_jp_2: stationTakoyaki, station_jp_3: stationGyoza,
  station_jp_4: stationUdon, station_jp_5: stationOkonomiyaki, station_jp_6: stationTonkatsu,
};

export function createModel(modelId) {
  const fn = BUILDERS[modelId];
  if (!fn) throw new Error(`jp: unknown model id ${modelId}`);
  const g = fn();
  g.name = modelId;
  if (modelId.startsWith('food_')) {
    // dishes: soft contact shadow is baked by the studio; keep floor flat
  }
  return g;
}

// ---------------------------------------------------------------- room background (750 x 920, 2D canvas)
export function renderRoomBg(canvas) {
  const W = canvas.width || 750;
  const H = canvas.height || 920;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, W, H);

  // ---- wall 0..220
  const wg = c.createLinearGradient(0, 0, 0, 220);
  wg.addColorStop(0, pal('#f2e4c8', 'stone', 0.3)); wg.addColorStop(1, pal('#ead6b2', 'stone', 0.3));
  c.fillStyle = wg; c.fillRect(0, 0, W, 220);
  c.fillStyle = '#6e4529'; c.fillRect(0, 0, W, 12);
  c.fillStyle = '#9c6844'; c.fillRect(0, 12, W, 5);
  // wooden kōshi lattice band (y 20..150), stations overlay below y~100
  c.fillStyle = pal('#e1c99c', 'stone', 0.5); c.fillRect(0, 20, W, 132);
  c.fillStyle = '#b07a48';
  for (let x = 0; x < W; x += 15) c.fillRect(x, 20, 5, 132);
  for (const y of [20, 62, 104, 146]) c.fillRect(0, y, W, 6);
  c.fillStyle = 'rgba(88,38,25,0.16)';
  for (let x = 0; x < W; x += 15) c.fillRect(x + 5, 20, 2, 132);
  // wainscot
  c.fillStyle = '#8a5a35'; c.fillRect(0, 152, W, 60);
  c.fillStyle = '#a56f40';
  for (let x = 0; x < W; x += 50) c.fillRect(x + 2, 158, 46, 48);
  c.fillStyle = '#5a3a22'; c.fillRect(0, 152, W, 5); c.fillRect(0, 206, W, 6);
  c.fillStyle = pal('#e2cfa9', 'stoneDark', 0.4); c.fillRect(0, 212, W, 8);
  // red paper lanterns on the wall edges only
  for (const lx of [26, 724]) {
    c.fillStyle = '#2b2118'; c.fillRect(lx - 3, 17, 6, 12);
    c.fillStyle = pal('#d63a2e', 'terracotta', 0.7);
    c.beginPath(); c.ellipse(lx, 52, 18, 24, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = pal('#9d2219', 'terracotta', 0.3); c.lineWidth = 2;
    for (const dy of [-10, 0, 10]) { c.beginPath(); c.ellipse(lx, 52 + dy, 18, 4, 0, 0, Math.PI); c.stroke(); }
    c.fillStyle = '#2b2118'; c.fillRect(lx - 9, 27, 18, 5); c.fillRect(lx - 9, 72, 18, 5);
    c.fillStyle = pal('#ffd384', 'light', 1); c.beginPath(); c.arc(lx - 6, 48, 3, 0, Math.PI * 2); c.fill();
  }
  // indigo noren short curtains between lattice, top band only
  for (const nx of [190, 560]) {
    c.fillStyle = '#2c3c6b'; c.fillRect(nx - 45, 17, 90, 22);
    c.fillStyle = '#f4efe4'; c.fillRect(nx - 5, 22, 10, 12);
    c.fillStyle = '#1c274a'; c.fillRect(nx - 1, 17, 2, 22);
  }

  // ---- floor tiles helper
  const tiles = (y0, y1, size, a, b, grout) => {
    c.fillStyle = grout; c.fillRect(0, y0, W, y1 - y0);
    for (let y = y0, r = 0; y < y1; y += size, r++) {
      for (let x = 0, k = 0; x < W; x += size, k++) {
        c.fillStyle = (r + k) % 2 ? a : b;
        c.fillRect(x + 2, y + 2, size - 4, Math.min(size, y1 - y) - 4);
        c.fillStyle = 'rgba(255,250,240,0.2)'; c.fillRect(x + 4, y + 4, size - 8, 3);
      }
    }
  };
  // kitchen strip 220..420 (warm grey tile)
  tiles(220, 420, 50, pal('#d9cfbf', 'stone', 0.4), pal('#cfc4b2', 'stone', 0.4), pal('#b8a98f', 'stoneDark', 0.4));
  // service corridor 420..530 (hinoki planks)
  c.fillStyle = pal('#e4c897', 'stone', 0.6); c.fillRect(0, 420, W, 110);
  for (let x = 0; x < W; x += 75) { c.fillStyle = (x / 75) % 2 ? pal('#e8cf9f', 'stone', 0.6) : pal('#dfc08c', 'stone', 0.6); c.fillRect(x + 1, 424, 73, 102); }
  c.fillStyle = '#6e4529'; c.fillRect(0, 420, W, 5); c.fillRect(0, 525, W, 5);
  // dining 530..920 (warm grey grid)
  tiles(530, H, 75, pal('#d6ccba', 'stone', 0.4), pal('#cdc2ae', 'stone', 0.4), pal('#b5a58a', 'stoneDark', 0.4));
  // inlaid wood + red frame around the 2x2 dining
  c.strokeStyle = '#6e4529'; c.lineWidth = 10; c.strokeRect(64, 552, W - 128, 308);
  c.strokeStyle = pal('#c9423a', 'terracotta', 0.8); c.lineWidth = 3; c.strokeRect(74, 562, W - 148, 288);
  // takoyaki mould motif: round wells in both side margins only
  for (const mx of [28, W - 28]) for (let y = 560; y < 900; y += 44) {
    c.fillStyle = '#9d8a6b'; c.beginPath(); c.arc(mx, y, 15, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#b8a58a'; c.beginPath(); c.arc(mx, y - 2, 11, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,248,230,0.35)'; c.beginPath(); c.arc(mx - 4, y - 6, 4, 0, Math.PI * 2); c.fill();
  }
  // entrance threshold, centred on the aisle (x = 375)
  const dx = 375, dw = 178, dy = H - 56;
  c.fillStyle = '#7a5130'; c.beginPath(); c.roundRect(dx - dw / 2 - 12, dy - 10, dw + 24, 70, 12); c.fill();
  c.fillStyle = pal('#e4c897', 'stone', 0.6); c.beginPath(); c.roundRect(dx - dw / 2, dy, dw, 60, 8); c.fill();
  c.fillStyle = pal('#c9423a', 'terracotta', 0.8); c.fillRect(dx - dw / 2 + 12, dy + 10, dw - 24, 5);
  c.fillStyle = '#2c3c6b'; c.fillRect(dx - dw / 2 + 12, dy + 19, dw - 24, 5);
}
