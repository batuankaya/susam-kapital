// Berlin, Kreuzberg (DE) city module — Susam Kapital Wave 2. Contract: tartisma/100_notlar/Sonnet-7.md (SOZLESME v1).
// Models are centred on (0,0,0), base on y = 0. Dishes ~0.76-0.84 wide, station base <= 0.74 wide (z: -0.16..+0.08).
import * as THREE from 'three';
import { PALETTE, matte, metal, ceramic, glass, makeContactShadow, makeCanvasTexture } from '../palette.mjs';

export const CITY = 'de';

// Palette A + Kreuzberg warm accents (zero cold grey/teal washes)
const C = {
  honeyStone: 0xf3c47b,
  grout: 0xdeaa64,
  terracotta: 0xda5734,
  warmBrick: 0xc25634,
  warmWood: 0xaf5426,
  woodDark: 0x6e361b,
  beechWood: 0xba7a42,
  copper: 0xe37932,
  warmLight: 0xffd384,
  shadowBrown: 0x582619,
  cream: 0xfff3d6,
  terrazzo: 0xf0dec0,
  darkInk: 0x351b19,
  pineGreen: 0x2e6f5b,
  pineLight: 0x458b6f,
  brass: 0xdfa842,
  castIron: 0x2e3036,
  slate: 0x3b3d44,
  steel: 0xc9cfd4,
};

const DISH_SPEC = { kind: 'food', cell: [256, 256], foot: [128, 128], density: 8, yawDeg: 35, pitchDeg: 40, paddingFrac: 0.09 };
const STATION_SPEC = { kind: 'room_prop', cell: [112, 104], foot: [56, 92], density: 2, pitchDeg: 40, yawDeg: 0, paddingFrac: 0.08 };

export const MODEL_SPECS = {
  room_de_bg: { kind: 'room_bg', cell: [750, 920], foot: [0, 0], density: 2 },
  station_de_1: { ...STATION_SPEC },
  station_de_2: { ...STATION_SPEC },
  station_de_3: { ...STATION_SPEC },
  station_de_4: { ...STATION_SPEC },
  station_de_5: { ...STATION_SPEC },
  station_de_6: { ...STATION_SPEC },
  food_de_1: { ...DISH_SPEC },
  food_de_2: { ...DISH_SPEC },
  food_de_3: { ...DISH_SPEC },
  food_de_4: { ...DISH_SPEC },
  food_de_5: { ...DISH_SPEC },
  food_de_6: { ...DISH_SPEC },
};

export const RECIPES = [
  {
    slot: 0,
    name: 'Brezel',
    iconKey: 'food_brezel',
    dishKey: 'dish.de.0',
    dishModel: 'food_de_1',
    equipKey: 'equip.de.0',
    equipModel: 'station_de_1',
    silhouette: 'çam yeşili kenarlı krem tabakta düğümlü koyu maun Brezel, beyaz tuz kristalleri ve tereyağı topu',
    palette: 'koyu maun #8E4B1E, krem #FFF3D6, çam yeşili #2E6F5B, parlak beyaz tuz',
  },
  {
    slot: 1,
    name: 'Kartoffelpuffer',
    iconKey: 'food_kartoffelpuffer',
    dishKey: 'dish.de.1',
    dishModel: 'food_de_2',
    equipKey: 'equip.de.1',
    equipModel: 'station_de_2',
    silhouette: 'koyu kenarlı tabakta üst üste üç altın kızarmış patates mücveri ve elma püresi kâsesi',
    palette: 'altın amber #DF9F38, açık altın elma püresi #F2E085, yakut kızılcık, koyu arduvaz kenar',
  },
  {
    slot: 2,
    name: 'Currywurst',
    iconKey: 'food_currywurst',
    dishKey: 'dish.de.2',
    dishModel: 'food_de_3',
    equipKey: 'equip.de.2',
    equipModel: 'station_de_3',
    silhouette: 'beyaz dikdörtgen Imbiss kayığında parlak kırmızı köri soslu sosis dilimleri, sarı köri, patates ve iki ahşap çatal',
    palette: 'parlak kırmızı sos #CC2D1F, altın köri #F4BE2C, beyaz kayık #FAF4E8, altın patates',
  },
  {
    slot: 3,
    name: 'Frikadelle',
    iconKey: 'food_frikadelle',
    dishKey: 'dish.de.3',
    dishModel: 'food_de_4',
    equipKey: 'equip.de.3',
    equipModel: 'station_de_4',
    silhouette: 'yuvarlatılmış kayın tahtada yarım ekmek üstü kalın köfte, parlak sarı hardal girdabı ve iki yeşil turşu dilimi',
    palette: 'karamelize kahverengi #6E3A20, parlak sarı hardal #F5CC30, zümrüt turşu #3B8E3E, kayın #BA7A42',
  },
  {
    slot: 4,
    name: 'Käsespätzle',
    iconKey: 'food_kasespatzle',
    dishKey: 'dish.de.4',
    dishModel: 'food_de_5',
    equipKey: 'equip.de.4',
    equipModel: 'station_de_5',
    silhouette: 'uzun saplı siyah döküm tavada yüksek sarı erimiş peynirli erişte ve çıtır karamelize soğan tepesi',
    palette: 'koyu döküm #2B2F36, parlak peynir sarısı #F7D34F, kehribar soğan #9E511B, yeşil frenk soğanı',
  },
  {
    slot: 5,
    name: 'Sauerbraten',
    iconKey: 'food_sauerbraten',
    dishKey: 'dish.de.5',
    dishModel: 'food_de_6',
    equipKey: 'equip.de.5',
    equipModel: 'station_de_6',
    silhouette: 'oval tabakta soslu üç koyu rosto dilimi, iki büyük beyaz patates köftesi (Klöße) ve mor kırmızı lahana (Rotkohl)',
    palette: 'koyu rosto #5B281B, fildişi Klöße #F4E9CC, derin mor lahana #8C2358, pirinç kenar #DFA842',
  },
];

// ---------------------------------------------------------------- geometry helpers
function put(g, mesh, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  mesh.position.set(x, y, z);
  if (rx) mesh.rotation.x += rx;
  if (ry) mesh.rotation.y += ry;
  if (rz) mesh.rotation.z += rz;
  g.add(mesh);
  return mesh;
}
const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
const cyl = (rt, rb, h, mat, seg = 24) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
const ball = (r, mat, sx = 1, sy = 1, sz = 1, seg = 16) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg - 4)), mat);
  m.scale.set(sx, sy, sz);
  return m;
};
const torus = (R, r, mat, seg = 32) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 12, seg), mat);
  m.rotation.x = Math.PI / 2;
  return m;
};

function safeCanvasTex(w, h, drawFn) {
  if (typeof document === 'undefined') return null;
  try {
    return makeCanvasTexture(w, h, drawFn);
  } catch {
    return null;
  }
}

function roundPlate(g, { r = 0.4, h = 0.05, body = C.cream, rim = C.pineGreen, sx = 1, sz = 1 } = {}) {
  const base = cyl(r, r * 0.68, h, ceramic(body), 40);
  base.scale.set(sx, 1, sz);
  put(g, base, 0, h * 0.5);
  const ring = torus(r * 0.96, 0.017, ceramic(rim), 40);
  ring.scale.set(sx, sz, 1);
  put(g, ring, 0, h * 0.96);
  return h;
}

function makePretzelMesh(scale = 1, matMain, matBelly) {
  const grp = new THREE.Group();
  // Closed classic 3D Brezel loop in XZ plane with clean lifted crossover twist
  const pts = [
    new THREE.Vector3(0, 0.032, 0.19),     // thick belly center front
    new THREE.Vector3(0.16, 0.028, 0.14),  // right belly curve
    new THREE.Vector3(0.24, 0.014, 0.01),  // right ear outer
    new THREE.Vector3(0.19, 0.012, -0.15), // right top lobe
    new THREE.Vector3(0.06, 0.022, -0.13), // right upper arm in
    new THREE.Vector3(0.0, 0.056, -0.02),  // crossover upper twist
    new THREE.Vector3(-0.07, 0.024, 0.08), // left arm down
    new THREE.Vector3(-0.18, 0.014, 0.02), // left loop outer
    new THREE.Vector3(-0.22, 0.014, -0.12),// left top lobe
    new THREE.Vector3(-0.08, 0.014, -0.18),// top-left inner
    new THREE.Vector3(0.0, 0.014, -0.05),  // crossover under twist
    new THREE.Vector3(0.09, 0.02, 0.07),   // right arm down
    new THREE.Vector3(0.18, 0.016, 0.04),  // inner right bridge
    new THREE.Vector3(0.09, 0.024, -0.14), // right top return
    new THREE.Vector3(-0.02, 0.014, -0.04),// second twist pass
  ];
  // Use clean symmetric heart-knot curve for unmistakable silhouette
  const knotPts = [
    new THREE.Vector3(0.0, 0.042, 0.205),   // bottom belly apex
    new THREE.Vector3(0.165, 0.036, 0.165), // bottom-right curve
    new THREE.Vector3(0.255, 0.026, 0.03),  // right cheek
    new THREE.Vector3(0.215, 0.02, -0.125), // top-right lobe
    new THREE.Vector3(0.085, 0.028, -0.145),// top-right inner
    new THREE.Vector3(0.0, 0.056, -0.035),  // twist center (over)
    new THREE.Vector3(-0.09, 0.028, 0.065), // left arm descending
    new THREE.Vector3(-0.145, 0.02, -0.03), // left inner tuck
    new THREE.Vector3(-0.215, 0.02, -0.125),// top-left lobe
    new THREE.Vector3(-0.255, 0.026, 0.03), // left cheek
    new THREE.Vector3(-0.165, 0.036, 0.165),// bottom-left curve
  ];
  const curve = new THREE.CatmullRomCurve3(knotPts, true, 'catmullrom', 0.45);
  const tubeGeo = new THREE.TubeGeometry(curve, 96, 0.046, 14, true);
  grp.add(new THREE.Mesh(tubeGeo, matMain));

  // Crossed arm bridge tucked cleanly on top for authentic double-twist knot look
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.145, 0.024, -0.115),
    new THREE.Vector3(-0.045, 0.058, -0.035),
    new THREE.Vector3(0.065, 0.062, 0.025),
    new THREE.Vector3(0.165, 0.035, 0.12),
  ]);
  grp.add(new THREE.Mesh(new THREE.TubeGeometry(armCurve, 32, 0.033, 10, false), matMain));

  // Plump belly bolster with golden score slash
  const belly = ball(0.072, matBelly || matMain, 1.85, 0.72, 0.85, 16);
  put(grp, belly, 0, 0.046, 0.195);
  put(grp, box(0.14, 0.016, 0.026, matte(0xd9964a, { roughness: 0.55 })), 0, 0.088, 0.195, -0.18, 0.06, 0);

  grp.scale.setScalar(scale);
  return grp;
}

// ---------------------------------------------------------------- 6 DISTINCT 3D DISHES
function buildBrezel() {
  const g = new THREE.Group();
  const top = roundPlate(g, { r: 0.4, h: 0.052, body: C.cream, rim: C.pineGreen });

  const lyeCrust = matte(0x8e4b1e, { roughness: 0.34 });
  const lyeBelly = matte(0x7c3e16, { roughness: 0.36 });
  const pretzel = makePretzelMesh(1.16, lyeCrust, lyeBelly);
  put(g, pretzel, -0.02, top + 0.008, -0.01, 0.04, 0.08, 0);

  // Bright coarse salt crystals
  const saltMat = matte(0xfffdf7, { roughness: 0.25 });
  const saltCoords = [
    [-0.08, 0.098, 0.21], [0.02, 0.102, 0.23], [0.11, 0.092, 0.19],
    [-0.22, 0.082, 0.06], [0.22, 0.082, 0.04], [-0.18, 0.078, -0.14],
    [0.18, 0.078, -0.14], [0.01, 0.112, -0.02], [-0.07, 0.095, -0.05],
    [0.09, 0.096, 0.06],
  ];
  for (let i = 0; i < saltCoords.length; i++) {
    const [sx, sy, sz] = saltCoords[i];
    put(g, box(0.022, 0.018, 0.022, saltMat), sx, top + sy, sz, i * 0.4, i * 0.7, 0.3);
  }

  // Curled golden butter pat + green chive dot
  const butter = matte(0xf6d55c, { roughness: 0.38 });
  put(g, cyl(0.055, 0.062, 0.038, butter, 18), 0.19, top + 0.02, 0.21, 0.1, 0, -0.08);
  put(g, torus(0.042, 0.014, butter, 18), 0.19, top + 0.046, 0.21, 0.2, 0, 0.1);
  put(g, cyl(0.014, 0.014, 0.012, matte(0x4b993e), 8), 0.19, top + 0.062, 0.21);
  return g;
}

function buildKartoffelpuffer() {
  const g = new THREE.Group();
  const top = roundPlate(g, { r: 0.41, h: 0.05, body: 0xf4e6ca, rim: C.castIron });

  const pancakeTex = safeCanvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#df9f38';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 180; i++) {
      const a = (i * 1.618) % 1;
      const x = ((i * 73) % w);
      const y = ((i * 41) % h);
      ctx.fillStyle = i % 3 === 0 ? '#b26b1d' : (i % 3 === 1 ? '#f2c15a' : '#8f4c12');
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a * Math.PI);
      ctx.fillRect(-7, -1.5, 14, 3);
      ctx.restore();
    }
  });
  const cakeMat = matte(0xdf9f38, { roughness: 0.62, map: pancakeTex });
  const crispEdge = matte(0xb36c1c, { roughness: 0.68 });

  // 3 shingled overlapping potato pancakes
  const placements = [
    [-0.14, 0.025, 0.12, 0.06, 0.0, -0.14],
    [-0.03, 0.062, -0.09, -0.12, 0.2, 0.08],
    [0.06, 0.098, 0.09, 0.1, -0.15, 0.16],
  ];
  for (const [px, py, pz, rx, ry, rz] of placements) {
    const p = new THREE.Group();
    put(p, cyl(0.185, 0.195, 0.038, cakeMat, 22), 0, 0.019);
    put(p, torus(0.185, 0.015, crispEdge, 22), 0, 0.02);
    // shredded potato edge flecks
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2;
      put(p, box(0.035, 0.016, 0.016, crispEdge), Math.cos(ang) * 0.185, 0.024, Math.sin(ang) * 0.185, 0, ang, 0.1);
    }
    p.position.set(px, top + py, pz);
    p.rotation.set(rx, ry, rz);
    g.add(p);
  }

  // Side applesauce ramekin
  const ramX = 0.23;
  const ramZ = -0.14;
  put(g, cyl(0.125, 0.095, 0.075, ceramic(C.cream), 24), ramX, top + 0.037, ramZ);
  put(g, torus(0.122, 0.012, ceramic(C.terracotta), 24), ramX, top + 0.074, ramZ);
  put(g, cyl(0.106, 0.106, 0.014, matte(0xf2e085, { roughness: 0.28 }), 24), ramX, top + 0.072, ramZ);
  // Ruby cranberry garnish + herb leaf
  put(g, ball(0.026, matte(0xc82d32, { roughness: 0.3 })), ramX - 0.015, top + 0.092, ramZ + 0.01);
  put(g, ball(0.022, matte(0xb51f26, { roughness: 0.3 })), ramX + 0.018, top + 0.088, ramZ - 0.012);
  put(g, ball(0.028, matte(0x3e8e41), 1.3, 0.3, 0.7), ramX + 0.025, top + 0.09, ramZ + 0.025, 0.2, 0.6, 0);
  return g;
}

function buildCurrywurst() {
  const g = new THREE.Group();
  // Crisp white Berlin Imbiss cardboard boat
  const paper = matte(0xfaf4e8, { roughness: 0.78 });
  const stripe = matte(0xda5734, { roughness: 0.65 });
  put(g, box(0.76, 0.03, 0.42, paper), 0, 0.015);
  // Tapered flared walls
  put(g, box(0.8, 0.095, 0.024, paper), 0, 0.06, 0.215, 0.22, 0, 0);
  put(g, box(0.8, 0.095, 0.024, paper), 0, 0.06, -0.215, -0.22, 0, 0);
  put(g, box(0.024, 0.095, 0.45, paper), -0.39, 0.06, 0, 0, 0, 0.22);
  put(g, box(0.024, 0.095, 0.45, paper), 0.39, 0.06, 0, 0, 0, -0.22);
  put(g, box(0.79, 0.016, 0.028, stripe), 0, 0.098, 0.225, 0.22, 0, 0);

  // Crispy golden fries tucked on right end
  const fryMat = matte(0xf3c242, { roughness: 0.58 });
  for (let i = 0; i < 9; i++) {
    const fx = 0.21 + (i % 3) * 0.05;
    const fz = -0.11 + Math.floor(i / 3) * 0.1;
    put(g, box(0.036, 0.036, 0.19, fryMat), fx, 0.075 + (i % 2) * 0.025, fz, 0.15 - (i % 3) * 0.08, 0.35 + i * 0.18, 0.12);
  }

  // Glossy crimson-rust curry sauce pool
  const sauce = matte(0xcc2d1f, { roughness: 0.24 });
  put(g, box(0.46, 0.024, 0.32, sauce), -0.12, 0.045, 0);

  // 7 angled thick sausage medallions bathed in sauce
  const skin = matte(0xb85233, { roughness: 0.45 });
  const cut = matte(0xf0c6a8, { roughness: 0.52 });
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Group();
    put(m, cyl(0.068, 0.068, 0.062, skin, 18), 0, 0);
    put(m, cyl(0.058, 0.058, 0.065, cut, 18), 0, 0);
    // Sauce glaze cap
    put(m, ball(0.052, sauce, 1.1, 0.42, 1.0, 12), 0, 0.034, 0);
    m.position.set(-0.29 + i * 0.066, 0.095 + (i % 2) * 0.012, (i % 2 ? 0.035 : -0.035));
    m.rotation.set(0.55, 0.22, -0.45);
    g.add(m);
  }

  // Bright golden curry powder dusting
  const curryDust = matte(0xf4be2c, { roughness: 0.72 });
  for (let k = 0; k < 14; k++) {
    put(g, ball(0.015 + (k % 3) * 0.004, curryDust, 1.3, 0.4, 1.1, 8), -0.3 + k * 0.032, 0.145 + (k % 2) * 0.012, Math.sin(k * 1.9) * 0.09);
  }

  // Two protruding wooden mini Pommes forks
  const woodFork = matte(0xe6c68e, { roughness: 0.65 });
  for (const [fx, fz, rz, rx] of [[-0.08, -0.04, -0.42, -0.25], [0.24, 0.04, 0.35, 0.2]]) {
    const f = new THREE.Group();
    put(f, box(0.022, 0.22, 0.01, woodFork), 0, 0.11, 0);
    put(f, box(0.007, 0.06, 0.01, woodFork), -0.008, -0.02, 0);
    put(f, box(0.007, 0.06, 0.01, woodFork), 0.008, -0.02, 0);
    f.position.set(fx, 0.15, fz);
    f.rotation.set(rx, 0.2, rz);
    g.add(f);
  }
  return g;
}

function buildFrikadelle() {
  const g = new THREE.Group();
  // Rounded-corner warm beechwood cutting board
  const boardMat = matte(C.beechWood, { roughness: 0.62 });
  const edgeMat = matte(0x8f5628, { roughness: 0.65 });
  put(g, box(0.68, 0.048, 0.56, boardMat), 0, 0.024);
  for (const [cx, cz] of [[-0.34, -0.22], [-0.34, 0.22], [0.34, -0.22], [0.34, 0.22]]) {
    put(g, cyl(0.06, 0.06, 0.048, boardMat, 16), cx, 0.024, cz);
  }
  put(g, box(0.68, 0.048, 0.44, boardMat), 0, 0.024);
  put(g, box(0.56, 0.048, 0.56, boardMat), 0, 0.024);
  put(g, box(0.14, 0.04, 0.12, edgeMat), -0.4, 0.02, 0); // handle tab

  const top = 0.048;
  // Halved crusty Brötchen roll beneath
  const crust = matte(0xd99b4e, { roughness: 0.55 });
  const crumb = matte(0xf7e9c8, { roughness: 0.78 });
  put(g, ball(0.22, crust, 1.12, 0.36, 0.92, 20), -0.06, top + 0.032, 0.02);
  put(g, cyl(0.21, 0.21, 0.02, crumb, 24), -0.06, top + 0.068, 0.02);

  // Plump seared caramelized dark-brown Frikadelle meatball
  const meat = matte(0x6e3a20, { roughness: 0.52 });
  const sear = matte(0x451f10, { roughness: 0.62 });
  put(g, ball(0.195, meat, 1.06, 0.58, 0.96, 22), -0.05, top + 0.155, 0.02);
  for (let i = -1; i <= 1; i++) {
    put(g, box(0.24, 0.014, 0.02, sear), -0.05, top + 0.255, 0.02 + i * 0.065, 0, 0.35, 0);
  }

  // Vibrant bright-yellow mustard swirl on top + side puddle
  const mustard = matte(0xf5cc30, { roughness: 0.3 });
  const swirlPts = [];
  for (let t = 0; t <= 16; t++) {
    const a = t * 0.62;
    const r = 0.015 + t * 0.0085;
    swirlPts.push(new THREE.Vector3(-0.05 + Math.cos(a) * r, top + 0.268 - r * 0.18, 0.02 + Math.sin(a) * r));
  }
  const swirlCurve = new THREE.CatmullRomCurve3(swirlPts);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(swirlCurve, 44, 0.019, 10, false), mustard));
  put(g, cyl(0.085, 0.095, 0.018, mustard, 20), 0.22, top + 0.012, -0.14);

  // Two crisp emerald-green dill pickle coins
  const pickleSkin = matte(0x3b8e3e, { roughness: 0.45 });
  const pickleCore = matte(0xa5d97b, { roughness: 0.5 });
  for (const [px, pz, rz] of [[0.23, 0.12, 0.14], [0.17, 0.2, -0.12]]) {
    const p = new THREE.Group();
    put(p, cyl(0.075, 0.075, 0.024, pickleSkin, 18), 0, 0.012);
    put(p, cyl(0.058, 0.058, 0.026, pickleCore, 18), 0, 0.012);
    p.position.set(px, top + 0.002, pz);
    p.rotation.z = rz;
    g.add(p);
  }
  return g;
}

function buildKasespatzle() {
  const g = new THREE.Group();
  // Round dark cast-iron mini skillet with protruding side handle
  const iron = metal(0x2b2f36, { roughness: 0.52, metalness: 0.48 });
  put(g, cyl(0.32, 0.29, 0.03, iron, 36), -0.05, 0.015);
  put(g, cyl(0.35, 0.32, 0.105, iron, 36), -0.05, 0.068);
  put(g, torus(0.345, 0.018, iron, 36), -0.05, 0.12);
  // Protruding handle
  put(g, box(0.28, 0.03, 0.055, iron), 0.42, 0.115, 0.0, 0, 0, 0.12);
  put(g, cyl(0.028, 0.024, 0.18, matte(C.warmWood), 12), 0.51, 0.128, 0.0, 0, 0, 1.45);

  // Creamy golden-yellow melted cheese spätzle mound
  const cheese = matte(0xf7d34f, { roughness: 0.26 });
  const noodle = matte(0xfce68a, { roughness: 0.35 });
  put(g, ball(0.28, cheese, 1.05, 0.38, 1.05, 22), -0.05, 0.138, 0);
  // Curved noodle bumps & melted cheese strings
  for (let k = 0; k < 14; k++) {
    const a = k * 2.1;
    const rr = 0.08 + (k % 4) * 0.05;
    put(g, ball(0.052, k % 2 ? noodle : cheese, 1.6, 0.55, 0.72, 10), -0.05 + Math.cos(a) * rr, 0.155 + (k % 3) * 0.022, Math.sin(a) * rr, 0.2, a, 0.1);
  }

  // High crispy amber-brown fried onion crown (Röstzwiebeln)
  const onionA = matte(0x9e511b, { roughness: 0.58 });
  const onionB = matte(0xc46e29, { roughness: 0.55 });
  for (let i = 0; i < 12; i++) {
    const a = i * 1.9;
    const rr = (i % 3) * 0.045;
    const ring = torus(0.048, 0.014, i % 2 ? onionA : onionB, 14);
    put(g, ring, -0.05 + Math.cos(a) * rr, 0.245 + (i % 4) * 0.024, Math.sin(a) * rr, 0.45 * Math.sin(a), a, 0.35);
  }

  // Bright green chopped chives
  const chive = matte(0x479e3f, { roughness: 0.5 });
  for (let k = 0; k < 10; k++) {
    const a = k * 2.4;
    const rr = 0.06 + (k % 4) * 0.055;
    put(g, cyl(0.012, 0.012, 0.012, chive, 8), -0.05 + Math.cos(a) * rr, 0.21 + (k < 4 ? 0.09 : 0.01), Math.sin(a) * rr, 0.3, a, 0.2);
  }
  return g;
}

function buildSauerbraten() {
  const g = new THREE.Group();
  // Oval warm stoneware platter (width ~0.83, depth ~0.62)
  const top = roundPlate(g, { r: 0.37, h: 0.052, body: C.cream, rim: C.brass, sx: 1.12, sz: 0.84 });

  // Rich glossy dark gravy pool
  const gravy = matte(0x4b1f14, { roughness: 0.16 });
  const pool = cyl(0.29, 0.29, 0.01, gravy, 32);
  pool.scale.set(1.06, 1, 0.78);
  put(g, pool, -0.02, top + 0.004, 0.02);

  // 3 thick overlapping dark mahogany braised roast beef slices
  const beef = matte(0x5b281b, { roughness: 0.48 });
  const beefEdge = matte(0x3b170e, { roughness: 0.55 });
  for (let i = 0; i < 3; i++) {
    const sl = new THREE.Group();
    put(sl, box(0.11, 0.18, 0.25, beef), 0, 0.09);
    put(sl, box(0.114, 0.025, 0.254, beefEdge), 0, 0.17);
    put(sl, box(0.095, 0.02, 0.21, gravy), 0, 0.185);
    sl.position.set(-0.2 + i * 0.095, top + 0.005, 0.07);
    sl.rotation.set(-0.25, 0.18, -0.22);
    g.add(sl);
  }

  // 2 large plump ivory potato dumplings (Klöße)
  const dumpling = matte(0xf4e9cc, { roughness: 0.48 });
  const crouton = matte(0xc98a3e, { roughness: 0.65 });
  for (const [kx, kz, r] of [[0.18, 0.09, 0.105], [0.22, -0.1, 0.095]]) {
    put(g, ball(r, dumpling, 1.05, 0.92, 1.05, 20), kx, top + r * 0.84, kz);
    put(g, box(0.028, 0.022, 0.028, crouton), kx, top + r * 1.72, kz, 0.2, 0.6, 0.1);
  }

  // Vivid deep-magenta braised red cabbage mound (Rotkohl)
  const rotkohlA = matte(0x8c2358, { roughness: 0.52 });
  const rotkohlB = matte(0xb03874, { roughness: 0.45 });
  put(g, ball(0.145, rotkohlA, 1.15, 0.72, 0.95, 18), -0.11, top + 0.082, -0.14);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.1;
    put(g, ball(0.055, k % 2 ? rotkohlB : rotkohlA, 1.3, 0.55, 0.85, 10), -0.11 + Math.cos(a) * 0.06, top + 0.125 + (k % 2) * 0.025, -0.14 + Math.sin(a) * 0.05, 0.2, a, 0.1);
  }
  return g;
}

// ---------------------------------------------------------------- 6 DISTINCT EQUIPMENT STATIONS
// Counter base strict bbox: x [-0.37..+0.37], z [-0.16..+0.08], y [0..0.41].
// Upper equipment sits strictly within y [0.41..0.74], x [-0.35..+0.35], z [-0.15..+0.07].
const TOP = 0.41;

function stationBase({ front = C.pineGreen, slab = C.cream, trim = C.brass, tiled = false } = {}) {
  const g = new THREE.Group();
  // Dark ink plinth + warm stone base molding (reads PALETTE.stone dynamically for A/B)
  put(g, box(0.7, 0.05, 0.22, matte(C.darkInk)), 0, 0.025, -0.04);
  // Main cabinet body
  put(g, box(0.7, 0.31, 0.21, matte(C.warmWood)), 0, 0.205, -0.045);
  put(g, box(0.71, 0.02, 0.224, matte(PALETTE.stone)), 0, 0.058, -0.04);
  // Front decorative panel
  put(g, box(0.6, 0.24, 0.025, tiled ? ceramic(front) : matte(front, { roughness: 0.72 })), 0, 0.205, 0.058);
  if (tiled) {
    for (let x = -0.22; x <= 0.22; x += 0.11) {
      put(g, box(0.012, 0.24, 0.028, matte(C.grout)), x, 0.205, 0.06);
    }
    put(g, box(0.6, 0.012, 0.028, matte(C.grout)), 0, 0.205, 0.06);
  } else {
    put(g, box(0.56, 0.018, 0.028, metal(trim)), 0, 0.285, 0.06);
  }
  // Side walnut/wood pilasters (total width = 0.74 -> x [-0.37..+0.37])
  for (const sx of [-0.34, 0.34]) {
    put(g, box(0.06, 0.31, 0.225, matte(C.woodDark)), sx, 0.205, -0.04);
  }
  // Counter top slab (y: 0.36..0.41, z: -0.16..+0.08)
  put(g, box(0.74, 0.05, 0.24, ceramic(slab)), 0, 0.385, -0.04);
  put(g, box(0.742, 0.012, 0.242, metal(trim)), 0, 0.365, -0.04);
  const sh = makeContactShadow(0.35, 0.075, 0.14);
  sh.position.z = -0.03;
  g.add(sh);
  return g;
}

function stationBrezel() {
  const g = stationBase({ front: C.pineGreen, slab: C.cream, trim: C.brass, tiled: true });
  // Brass-framed warm bakery deck oven on left-center
  const ovenX = -0.09;
  put(g, box(0.4, 0.29, 0.19, matte(C.warmBrick)), ovenX, TOP + 0.145, -0.04);
  put(g, box(0.41, 0.03, 0.2, metal(C.brass)), ovenX, TOP + 0.295, -0.04);
  // Glowing amber arched hearth window
  put(g, box(0.28, 0.15, 0.02, metal(C.brass)), ovenX, TOP + 0.15, 0.055);
  put(g, box(0.24, 0.11, 0.025, new THREE.MeshBasicMaterial({ color: PALETTE.light })), ovenX, TOP + 0.15, 0.058);
  put(g, box(0.24, 0.05, 0.028, matte(PALETTE.terracotta)), ovenX, TOP + 0.125, 0.06);
  // Mini pretzel inside oven glow
  put(g, torus(0.038, 0.011, matte(0x8e4b1e)), ovenX, TOP + 0.165, 0.068, Math.PI / 2, 0, 0);

  // Upright wooden pretzel peg stand on right
  const standX = 0.23;
  put(g, cyl(0.08, 0.09, 0.025, matte(C.beechWood), 16), standX, TOP + 0.012, -0.02);
  put(g, cyl(0.016, 0.02, 0.29, matte(C.warmWood), 12), standX, TOP + 0.16, -0.02);
  put(g, cyl(0.01, 0.01, 0.14, matte(C.beechWood), 10), standX, TOP + 0.25, -0.02, 0, 0, Math.PI / 2);
  put(g, cyl(0.01, 0.01, 0.12, matte(C.beechWood), 10), standX, TOP + 0.16, -0.02, 0, 0, Math.PI / 2);
  // 2 hanging mini pretzels
  const pMat = matte(0x8e4b1e, { roughness: 0.36 });
  for (const [px, py] of [[standX - 0.055, TOP + 0.23], [standX + 0.055, TOP + 0.145]]) {
    const mini = makePretzelMesh(0.24, pMat, pMat);
    put(g, mini, px, py, 0.01, Math.PI / 2, 0, 0);
  }
  return g;
}

function stationKartoffelpuffer() {
  const g = stationBase({ front: C.warmBrick, slab: C.terrazzo, trim: C.brass, tiled: true });
  const iron = metal(C.castIron, { roughness: 0.5, metalness: 0.45 });
  // Heavy black cast-iron flat skillet griddle
  put(g, box(0.44, 0.05, 0.19, iron), -0.1, TOP + 0.025, -0.04);
  put(g, box(0.4, 0.015, 0.16, matte(0x1f2126)), -0.1, TOP + 0.054, -0.04);
  // 3 sizzling golden potato pancakes
  const cake = matte(0xdf9f38, { roughness: 0.58 });
  for (const [cx, cz] of [[-0.22, -0.06], [-0.09, -0.01], [0.03, -0.06]]) {
    put(g, cyl(0.062, 0.066, 0.024, cake, 16), cx, TOP + 0.072, cz);
  }
  // Brass slotted spatula leaning on right edge of griddle
  put(g, box(0.065, 0.01, 0.08, metal(C.steel)), 0.05, TOP + 0.072, -0.015, -0.25, 0.2, 0);
  put(g, box(0.02, 0.014, 0.12, matte(C.warmWood)), 0.065, TOP + 0.105, 0.02, -0.5, 0.2, 0);

  // Ceramic applesauce crock on right
  put(g, cyl(0.095, 0.08, 0.12, ceramic(C.cream), 20), 0.23, TOP + 0.06, -0.03);
  put(g, torus(0.092, 0.01, ceramic(PALETTE.terracotta), 20), 0.23, TOP + 0.12, -0.03);
  put(g, cyl(0.08, 0.08, 0.01, matte(0xf2e085), 20), 0.23, TOP + 0.118, -0.03);
  // Wooden spoon handle in crock
  put(g, cyl(0.01, 0.01, 0.14, matte(C.beechWood), 8), 0.26, TOP + 0.16, -0.03, 0, 0, -0.4);
  return g;
}

function stationCurrywurst() {
  const g = stationBase({ front: C.cream, slab: C.terrazzo, trim: PALETTE.terracotta, tiled: false });
  const steel = metal(C.steel, { roughness: 0.34, metalness: 0.55 });
  // Stainless Imbiss sausage roller-grill on left
  put(g, box(0.35, 0.075, 0.19, steel), -0.15, TOP + 0.038, -0.04);
  for (let i = 0; i < 4; i++) {
    put(g, cyl(0.012, 0.012, 0.31, steel, 10), -0.15, TOP + 0.085, -0.1 + i * 0.04, 0, 0, Math.PI / 2);
  }
  const wurst = matte(0xb85233, { roughness: 0.44 });
  for (let i = 0; i < 3; i++) {
    put(g, cyl(0.02, 0.02, 0.14, wurst, 12), -0.24 + i * 0.09, TOP + 0.105, -0.04, Math.PI / 2, 0.12, 0);
  }

  // Upright lever currywurst cutter in center-right
  put(g, box(0.08, 0.13, 0.12, steel), 0.09, TOP + 0.065, -0.04);
  put(g, box(0.022, 0.18, 0.025, matte(C.castIron)), 0.09, TOP + 0.18, -0.08, 0.28, 0, 0);
  put(g, cyl(0.02, 0.02, 0.055, matte(0xcc2d1f), 10), 0.09, TOP + 0.27, -0.105);

  // Bright red curry sauce pot + yellow curry shaker on right
  put(g, cyl(0.08, 0.072, 0.11, ceramic(0xcc2d1f), 20), 0.24, TOP + 0.055, -0.06);
  put(g, cyl(0.068, 0.068, 0.01, matte(0x9b1a12), 18), 0.24, TOP + 0.112, -0.06);
  put(g, cyl(0.034, 0.036, 0.1, metal(0xf4be2c), 14), 0.26, TOP + 0.05, 0.035);
  put(g, cyl(0.036, 0.036, 0.018, steel, 14), 0.26, TOP + 0.105, 0.035);
  return g;
}

function stationFrikadelle() {
  const g = stationBase({ front: C.beechWood, slab: C.cream, trim: C.pineGreen, tiled: false });
  const iron = metal(C.castIron, { roughness: 0.5, metalness: 0.45 });
  // Cast-iron searing pan on left
  put(g, cyl(0.13, 0.12, 0.055, iron, 24), -0.14, TOP + 0.03, -0.04);
  put(g, box(0.14, 0.022, 0.03, matte(C.warmWood)), 0.03, TOP + 0.055, -0.04, 0, 0, 0.1);
  // 3 plump seared meatballs
  const meat = matte(0x6e3a20, { roughness: 0.5 });
  for (const [mx, mz] of [[-0.19, -0.06], [-0.09, -0.05], [-0.14, 0.01]]) {
    put(g, ball(0.042, meat, 1.05, 0.68, 1.0, 14), mx, TOP + 0.072, mz);
  }

  // Iconic yellow stoneware mustard crock (Senftopf)
  put(g, cyl(0.068, 0.062, 0.125, ceramic(0xf5cc30), 18), 0.13, TOP + 0.062, -0.04);
  put(g, cyl(0.072, 0.072, 0.022, matte(C.woodDark), 18), 0.13, TOP + 0.13, -0.04);
  put(g, cyl(0.009, 0.009, 0.1, matte(C.beechWood), 8), 0.15, TOP + 0.17, -0.04, 0, 0, -0.35);

  // Green glass pickle jar on right
  put(g, cyl(0.062, 0.062, 0.13, glass(0x88c999, 0.52), 18), 0.27, TOP + 0.065, -0.03);
  put(g, cyl(0.048, 0.048, 0.09, matte(0x3b8e3e), 14), 0.27, TOP + 0.055, -0.03);
  put(g, cyl(0.064, 0.064, 0.022, metal(C.brass), 18), 0.27, TOP + 0.138, -0.03);
  return g;
}

function stationKasespatzle() {
  const g = stationBase({ front: C.pineGreen, slab: C.terrazzo, trim: C.brass, tiled: true });
  const steel = metal(C.steel, { roughness: 0.34, metalness: 0.52 });
  // Deep stainless spätzle boiling pot
  put(g, cyl(0.125, 0.115, 0.18, steel, 24), -0.14, TOP + 0.09, -0.04);
  put(g, torus(0.125, 0.011, steel, 24), -0.14, TOP + 0.18, -0.04);
  put(g, cyl(0.112, 0.112, 0.01, matte(0xf5df88), 22), -0.14, TOP + 0.175, -0.04);
  // Perforated steel Spätzlehobel press across rim
  put(g, box(0.25, 0.016, 0.085, steel), -0.14, TOP + 0.198, -0.04);
  put(g, box(0.09, 0.045, 0.075, metal(0x9ea5ad)), -0.17, TOP + 0.228, -0.04);

  // Golden Alpine cheese wedge in center-right
  const cheese = matte(0xf7d34f, { roughness: 0.42 });
  put(g, cyl(0.085, 0.09, 0.08, cheese, 3), 0.12, TOP + 0.04, -0.04, 0, 0.4, 0);

  // Small copper fried-onion pan on right
  const copper = metal(C.copper, { roughness: 0.35, metalness: 0.55 });
  put(g, cyl(0.095, 0.085, 0.055, copper, 20), 0.25, TOP + 0.028, 0.0);
  put(g, ball(0.07, matte(0x9e511b), 1.0, 0.55, 1.0, 12), 0.25, TOP + 0.065, 0.0);
  put(g, box(0.09, 0.018, 0.022, metal(C.brass)), 0.32, TOP + 0.05, 0.02, 0, -0.4, 0.15);
  return g;
}

function stationSauerbraten() {
  const g = stationBase({ front: C.warmBrick, slab: C.cream, trim: C.brass, tiled: true });
  // Burner grate + oval enameled terracotta-copper Dutch oven (Bräter)
  put(g, box(0.32, 0.022, 0.19, metal(C.castIron)), -0.14, TOP + 0.011, -0.04);
  const brater = ceramic(PALETTE.terracotta, { roughness: 0.32 });
  const pot = cyl(0.135, 0.12, 0.14, brater, 24);
  pot.scale.set(1.22, 1, 0.78);
  put(g, pot, -0.14, TOP + 0.09, -0.04);
  const lid = cyl(0.115, 0.138, 0.04, ceramic(C.copper), 24);
  lid.scale.set(1.22, 1, 0.78);
  put(g, lid, -0.14, TOP + 0.18, -0.04);
  put(g, ball(0.024, metal(C.brass)), -0.14, TOP + 0.215, -0.04);
  // Brass ladle resting beside Bräter
  put(g, cyl(0.008, 0.008, 0.18, metal(C.brass), 8), 0.02, TOP + 0.12, 0.02, 0.3, 0, -0.45);

  // Side pot of vivid magenta Rotkohl
  put(g, cyl(0.085, 0.075, 0.1, metal(C.castIron), 20), 0.19, TOP + 0.05, -0.06);
  put(g, ball(0.072, matte(0x8c2358), 1.0, 0.65, 1.0, 14), 0.19, TOP + 0.105, -0.06);

  // Cream gravy boat in front-right
  const boat = cyl(0.058, 0.042, 0.055, ceramic(C.cream), 16);
  boat.scale.set(1.3, 1, 0.85);
  put(g, boat, 0.24, TOP + 0.028, 0.03);
  const gravyTop = cyl(0.048, 0.048, 0.008, matte(0x5b281b, { roughness: 0.2 }), 16);
  gravyTop.scale.set(1.25, 1, 0.8);
  put(g, gravyTop, 0.24, TOP + 0.056, 0.03);
  return g;
}

const BUILDERS = {
  food_de_1: buildBrezel,
  food_de_2: buildKartoffelpuffer,
  food_de_3: buildCurrywurst,
  food_de_4: buildFrikadelle,
  food_de_5: buildKasespatzle,
  food_de_6: buildSauerbraten,
  station_de_1: stationBrezel,
  station_de_2: stationKartoffelpuffer,
  station_de_3: stationCurrywurst,
  station_de_4: stationFrikadelle,
  station_de_5: stationKasespatzle,
  station_de_6: stationSauerbraten,
};

export function createModel(modelId) {
  const fn = BUILDERS[modelId];
  if (!fn) throw new Error(`de: unknown model id ${modelId}`);
  const g = fn();
  g.name = modelId;
  return g;
}

// ---------------------------------------------------------------- room background (750 x 920, 2D canvas, 100% opaque)
const hexStr = (n) => '#' + n.toString(16).padStart(6, '0');
const rgbaStr = (n, a) => `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;

export function renderRoomBg(canvas, _renderer) {
  const W = canvas.width || 750;
  const H = canvas.height || 920;
  const c = canvas.getContext('2d');
  const stoneHex = hexStr(PALETTE.stone);
  const terraHex = hexStr(PALETTE.terracotta);
  const lightHex = hexStr(PALETTE.light);

  // 100% opaque base fill first (zero transparent pixels)
  c.fillStyle = '#FFF3D6';
  c.fillRect(0, 0, W, H);

  // ---- 1. Back wall (y: 0..220)
  const wallGrad = c.createLinearGradient(0, 0, 0, 220);
  wallGrad.addColorStop(0, '#FFF3D6');
  wallGrad.addColorStop(1, '#F5E1B8');
  c.fillStyle = wallGrad;
  c.fillRect(0, 0, W, 220);

  // Warm terracotta-brick cornice (y: 0..24)
  c.fillStyle = '#DEAA64';
  c.fillRect(0, 0, W, 24);
  for (let row = 0; row < 2; row++) {
    const by = row * 12;
    const offset = row % 2 ? 24 : 0;
    for (let bx = -offset; bx < W; bx += 48) {
      c.fillStyle = (Math.floor((bx + offset) / 48) + row) % 2 ? '#C25634' : terraHex;
      c.fillRect(bx + 2, by + 2, 44, 9);
    }
  }
  c.fillStyle = '#AF5426';
  c.fillRect(0, 24, W, 4);

  // 3 subtle Berlin-Altbau arched transom recesses (x: 125, 375, 625) — calm behind y: 50..95 badges
  for (const ax of [125, 375, 625]) {
    c.save();
    c.fillStyle = '#EED4A4';
    c.beginPath();
    c.arc(ax, 78, 66, Math.PI, 0);
    c.lineTo(ax + 66, 144);
    c.lineTo(ax - 66, 144);
    c.closePath();
    c.fill();

    c.fillStyle = '#FBF0D9';
    c.beginPath();
    c.arc(ax, 80, 56, Math.PI, 0);
    c.lineTo(ax + 56, 140);
    c.lineTo(ax - 56, 140);
    c.closePath();
    c.fill();

    c.strokeStyle = '#DEAA64';
    c.lineWidth = 2;
    c.strokeRect(ax - 56, 98, 112, 42);
    c.beginPath();
    c.moveTo(ax, 98);
    c.lineTo(ax, 140);
    c.stroke();
    c.restore();
  }

  // Subtle warm copper wall sconces at x: 250, 500, y: 44..72
  for (const sx of [250, 500]) {
    const glow = c.createRadialGradient(sx, 56, 2, sx, 56, 22);
    glow.addColorStop(0, rgbaStr(PALETTE.light, 0.55));
    glow.addColorStop(1, rgbaStr(PALETTE.light, 0));
    c.fillStyle = glow;
    c.beginPath();
    c.arc(sx, 56, 22, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#E37932';
    c.fillRect(sx - 5, 62, 10, 10);
    c.fillStyle = '#DFA842';
    c.fillRect(sx - 8, 59, 16, 4);
    c.fillStyle = lightHex;
    c.beginPath();
    c.arc(sx, 52, 7, 0, Math.PI * 2);
    c.fill();
  }

  // Glossy deep pine-green glazed subway-tile dado (y: 152..214) + brass trim rail
  c.fillStyle = '#DFA842';
  c.fillRect(0, 147, W, 5);
  c.fillStyle = '#AF5426';
  c.fillRect(0, 151, W, 2);

  c.fillStyle = '#DEAA64';
  c.fillRect(0, 153, W, 61);
  const tileH = 20;
  const tileW = 50;
  for (let row = 0; row < 3; row++) {
    const ty = 153 + row * tileH;
    const shift = row % 2 ? tileW / 2 : 0;
    for (let tx = -shift; tx < W; tx += tileW) {
      c.fillStyle = (Math.floor((tx + shift) / tileW) + row) % 3 === 0 ? '#27614F' : '#2E6F5B';
      c.fillRect(tx + 1.5, ty + 1.5, tileW - 3, tileH - 3);
      c.fillStyle = 'rgba(255, 243, 214, 0.16)';
      c.fillRect(tx + 3, ty + 3, tileW - 6, 3);
    }
  }
  c.fillStyle = '#DFA842';
  c.fillRect(0, 212, W, 4);
  c.fillStyle = stoneHex;
  c.fillRect(0, 216, W, 4);

  // ---- 2. Rear kitchen strip (y: 220..420) — warm biscuit & ochre glazed checkerboard
  c.fillStyle = '#DEAA64';
  c.fillRect(0, 220, W, 200);
  const kSize = 50;
  for (let y = 220, r = 0; y < 420; y += kSize, r++) {
    for (let x = 0, k = 0; x < W; x += kSize, k++) {
      c.fillStyle = (r + k) % 2 ? '#E8C180' : '#F4DFB8';
      c.fillRect(x + 2, y + 2, kSize - 4, kSize - 4);
      c.fillStyle = 'rgba(255, 243, 214, 0.25)';
      c.fillRect(x + 4, y + 4, kSize - 8, 3);
    }
  }
  // Warm amber hearth light bounce across rear kitchen
  const hearth = c.createRadialGradient(375, 290, 30, 375, 310, 320);
  hearth.addColorStop(0, rgbaStr(PALETTE.light, 0.24));
  hearth.addColorStop(1, rgbaStr(PALETTE.light, 0));
  c.fillStyle = hearth;
  c.fillRect(0, 220, W, 200);

  // ---- 3. Service corridor (y: 420..530) — warm cream terrazzo runner + pine & brass bands
  c.fillStyle = '#F6E6C6';
  c.fillRect(0, 420, W, 110);
  // Deterministic seeded terrazzo chips on corridor
  const chipCols = [terraHex, '#DFA842', '#2E6F5B', '#AF5426'];
  for (let i = 0; i < 160; i++) {
    const cx = (i * 97 + 19) % W;
    const cy = 430 + ((i * 53 + 11) % 90);
    c.fillStyle = chipCols[i % chipCols.length];
    c.globalAlpha = 0.28;
    c.fillRect(cx, cy, 4 + (i % 3), 3 + (i % 2));
  }
  c.globalAlpha = 1;
  // Bounded by pine-green & brass accent bands (y: 420..426 and y: 524..530)
  c.fillStyle = '#2E6F5B';
  c.fillRect(0, 420, W, 4);
  c.fillRect(0, 526, W, 4);
  c.fillStyle = '#DFA842';
  c.fillRect(0, 424, W, 2);
  c.fillRect(0, 524, W, 2);

  // ---- 4. Dining courtyard (y: 530..920) — calm warm honey-cream terrazzo pavers
  c.fillStyle = '#DEAA64';
  c.fillRect(0, 530, W, H - 530);
  const pSize = 75;
  for (let y = 530, r = 0; y < H; y += pSize, r++) {
    for (let x = 0, k = 0; x < W; x += pSize, k++) {
      c.fillStyle = (r + k) % 2 ? '#F0DEC0' : '#EBD4AE';
      c.fillRect(x + 1.5, y + 1.5, pSize - 3, Math.min(pSize, H - y) - 3);
    }
  }
  // Fine deterministic terrazzo speckles across courtyard (kept light so table centers stay calm)
  for (let i = 0; i < 420; i++) {
    const tx = (i * 131 + 29) % W;
    const ty = 534 + ((i * 79 + 17) % (H - 538));
    c.fillStyle = chipCols[i % chipCols.length];
    c.globalAlpha = 0.18;
    c.fillRect(tx, ty, 3 + (i % 3), 2 + (i % 3));
  }
  c.globalAlpha = 1;

  // Subtle inlaid pine-green & cream border framing dining area (x: 64..686, y: 552..860)
  c.strokeStyle = '#2E6F5B';
  c.lineWidth = 7;
  c.strokeRect(64, 552, 622, 308);
  c.strokeStyle = '#FFF3D6';
  c.lineWidth = 2;
  c.strokeRect(70, 558, 610, 296);

  // ---- 5. Doorway threshold centered at x = 375 (x: 290..460, y: 864..920)
  c.fillStyle = '#AF5426';
  c.fillRect(286, 860, 178, 60);
  c.fillStyle = stoneHex;
  c.fillRect(290, 864, 170, 56);
  c.strokeStyle = '#DFA842';
  c.lineWidth = 3;
  c.strokeRect(298, 871, 154, 42);
  c.fillStyle = '#2E6F5B';
  c.fillRect(308, 879, 134, 4);
  c.fillRect(308, 901, 134, 4);

  // ---- 6. Side decorations ONLY in x < 54 and x > 696 (y: 560..840)
  const drawSidePlanter = (px, py) => {
    c.fillStyle = '#582619';
    c.fillRect(px - 14, py - 14, 28, 28);
    c.fillStyle = '#C25634';
    c.fillRect(px - 16, py - 16, 32, 32);
    c.fillStyle = '#582619';
    c.fillRect(px - 12, py - 12, 24, 24);
    const leaves = [
      [-6, -6, 9, '#2E6F5B'],
      [7, -4, 8, '#3B8269'],
      [-3, 7, 8, '#2E6F5B'],
      [5, 6, 7, '#4F9872'],
      [0, 0, 7, '#5BA678'],
    ];
    for (const [dx, dy, rad, colHex] of leaves) {
      c.fillStyle = colHex;
      c.beginPath();
      c.arc(px + dx, py + dy, rad, 0, Math.PI * 2);
      c.fill();
    }
  };
  for (const py of [590, 705, 815]) {
    drawSidePlanter(26, py);
    drawSidePlanter(724, py);
  }

  // ---- 7. Subtle warm top-left sunlight gradient + soft wall-base shadow
  const sun = c.createLinearGradient(0, 0, 520, 620);
  sun.addColorStop(0, rgbaStr(PALETTE.light, 0.14));
  sun.addColorStop(1, rgbaStr(PALETTE.light, 0));
  c.fillStyle = sun;
  c.fillRect(0, 0, W, H);

  const wallShadow = c.createLinearGradient(0, 220, 0, 250);
  wallShadow.addColorStop(0, 'rgba(88, 38, 25, 0.18)');
  wallShadow.addColorStop(1, 'rgba(88, 38, 25, 0)');
  c.fillStyle = wallShadow;
  c.fillRect(0, 220, W, 30);
}
