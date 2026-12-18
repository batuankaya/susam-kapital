// Madrid · La Latina (ES) city module — Susam Kapital Wave 2. Contract: tartisma/100_notlar/Sonnet-7.md (SOZLESME v1).
// Palette A warm stone/terracotta/copper + La Latina cobalt Talavera & ochre accents (zero cold grey washes).
// Models centred on (0,0,0), base on y = 0. Dishes ~0.78–0.84 wide; stations strictly within x:[-0.37,0.37], y:[0,0.74], z:[-0.16,0.08].
import * as THREE from 'three';
import { PALETTE, matte, metal, ceramic, glass, makeContactShadow } from '../palette.mjs';

export const CITY = 'es';

export const ES_COLORS = {
  // Palette A core warm tones
  honeyStone: 0xf3c47b,
  grout: 0xdeaa64,
  terracotta: 0xda5734,
  warmWood: 0xaf5426,
  copper: 0xe37932,
  warmLight: 0xffd384,
  deepShadow: 0x582619,
  cream: 0xfff3d6,
  darkInk: 0x351b19,
  // La Latina Madrid accents
  clayTile: 0xd99d6c,
  clayGlaze: 0xc8643b,
  talaveraBlue: 0x24639a,
  talaveraLight: 0x3b80ba,
  ochre: 0xe8a838,
  oliveWood: 0x9e6334,
  oliveWoodDark: 0x73431e,
  ivoryStucco: 0xf7e8d0,
  wroughtIron: 0x332928,
  // Culinary accents
  churroGold: 0xd88e2e,
  churroCrust: 0xb96f1b,
  chocolate: 0x3a1d12,
  tomatoRed: 0xdc2e23,
  bravaRed: 0xd93b1a,
  alioli: 0xfff8e6,
  tortillaGold: 0xf3c33e,
  tortillaPotato: 0xfce8a2,
  calamariGold: 0xf2d48e,
  baguetteGold: 0xd99d4a,
  lemonYellow: 0xf6dc3c,
  chickpea: 0xe8ca7e,
  chorizoRed: 0xc82a1e,
  cabbageGreen: 0x4e9a3d,
  herbGreen: 0x3fa03c,
  oliveOil: 0xd9a828,
};

const DISH_SPEC = { kind: 'food', cell: [256, 256], foot: [128, 128], density: 8, yawDeg: 35, pitchDeg: 40, paddingFrac: 0.09 };
const STATION_SPEC = { kind: 'room_prop', cell: [112, 104], foot: [56, 92], density: 2, pitchDeg: 40, yawDeg: 0, paddingFrac: 0.08 };

export const MODEL_SPECS = {
  room_es_bg: { kind: 'room_bg', cell: [750, 920], foot: [0, 0], density: 2 },
  station_es_1: { ...STATION_SPEC },
  station_es_2: { ...STATION_SPEC },
  station_es_3: { ...STATION_SPEC },
  station_es_4: { ...STATION_SPEC },
  station_es_5: { ...STATION_SPEC },
  station_es_6: { ...STATION_SPEC },
  food_es_1: { ...DISH_SPEC },
  food_es_2: { ...DISH_SPEC },
  food_es_3: { ...DISH_SPEC },
  food_es_4: { ...DISH_SPEC },
  food_es_5: { ...DISH_SPEC },
  food_es_6: { ...DISH_SPEC },
};

export const RECIPES = [
  {
    slot: 0,
    name: 'Churros',
    iconKey: 'food_churros',
    dishKey: 'dish.es.0',
    dishModel: 'food_es_1',
    equipKey: 'equip.es.0',
    equipModel: 'station_es_1',
    silhouette: 'oval krem-kobalt tabakta yelpaze yivli altın churro çubukları ve kulplu koyu çikolata fincanı',
    palette: 'altın tarçın, koyu çikolata, krem, Talavera kobalt mavi',
  },
  {
    slot: 1,
    name: 'Pan con tomate',
    iconKey: 'food_pan_con_tomate',
    dishKey: 'dish.es.1',
    dishModel: 'food_es_2',
    equipKey: 'equip.es.1',
    equipModel: 'station_es_2',
    silhouette: 'saplı zeytin ağacı tapas tahtasında iki kalın kızarmış ekmek dilimi ve yakut domates püresi',
    palette: 'zeytin ağacı kahvesi, yakut domates kırmızısı, altın zeytinyağı, yeşil yaprak',
  },
  {
    slot: 2,
    name: 'Patatas bravas',
    iconKey: 'food_patatas_bravas',
    dishKey: 'dish.es.2',
    dishModel: 'food_es_3',
    equipKey: 'equip.es.2',
    equipModel: 'station_es_3',
    silhouette: 'yuvarlak terrakota cazuela kâsesinde küp patates tepesi, kırmızı-beyaz çift sos şeridi ve iki kürdan',
    palette: 'terrakota kil, altın patates, turuncu-kırmızı brava sos, fildişi alioli',
  },
  {
    slot: 3,
    name: 'Tortilla española',
    iconKey: 'food_tortilla',
    dishKey: 'dish.es.3',
    dishModel: 'food_es_4',
    equipKey: 'equip.es.3',
    equipModel: 'station_es_4',
    silhouette: 'kobalt mavi Talavera tabakta yüksek kalın sarı üçgen omlet dilimi ve yeşil biber şeridi',
    palette: 'Talavera kobalt mavi, parlak altın yumurta sarısı, krem patates kesiti, yeşil biber',
  },
  {
    slot: 4,
    name: 'Bocadillo de calamares',
    iconKey: 'food_bocadillo',
    dishKey: 'dish.es.4',
    dishModel: 'food_es_5',
    equipKey: 'equip.es.4',
    equipModel: 'station_es_5',
    silhouette: 'mavi kareli tapas kâğıdı üstünde çapraz çıtır baget, taşan kalamar halkaları ve sarı limon dilimi',
    palette: 'altın baget, fildişi-altın kalamar halkaları, parlak sarı limon, mavi-beyaz kâğıt',
  },
  {
    slot: 5,
    name: 'Cocido madrileño',
    iconKey: 'food_cocido',
    dishKey: 'dish.es.5',
    dishModel: 'food_es_6',
    equipKey: 'equip.es.5',
    equipModel: 'station_es_6',
    silhouette: 'iki kulplu derin toprak güveç tenceresi içinde amber et suyu, nohut, kırmızı chorizo ve yeşil lahana',
    palette: 'sırlı kahverengi kil, amber et suyu, nohut beji, kızıl chorizo, yeşil lahana',
  },
];

// ---------------------------------------------------------------------------
// Geometry & placement helpers
// ---------------------------------------------------------------------------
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
const torus = (R, r, mat, seg = 28) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 10, seg), mat);
  m.rotation.x = Math.PI / 2;
  return m;
};

/** Create a crisp extruded triangular pie wedge centered cleanly around (0, 0, 0) in XZ with base at y = 0. */
function makeTriWedgeGeo(length, width, height) {
  const shape = new THREE.Shape();
  shape.moveTo(-length * 0.45, 0);
  shape.lineTo(length * 0.55, width * 0.5);
  shape.lineTo(length * 0.55, -width * 0.5);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const yMin = geo.boundingBox.min.y;
  geo.translate(0, -yMin, 0);
  return geo;
}

/** Build a ridged churro cylinder aligned along X. */
function makeChurroStick(length, radius, sugar = true) {
  const stick = new THREE.Group();
  const doughMat = matte(ES_COLORS.churroGold, { roughness: 0.62 });
  const ridgeMat = matte(ES_COLORS.churroCrust, { roughness: 0.68 });
  const sugarMat = matte(0xfff9ee, { roughness: 0.45 });

  const core = cyl(radius, radius * 0.96, length, doughMat, 8);
  core.rotation.z = Math.PI / 2;
  stick.add(core);

  for (let r = 0; r < 6; r++) {
    const a = (r / 6) * Math.PI * 2;
    const ridge = box(length * 0.96, radius * 0.34, radius * 0.34, ridgeMat);
    ridge.position.set(0, Math.sin(a) * radius * 0.86, Math.cos(a) * radius * 0.86);
    ridge.rotation.x = a;
    stick.add(ridge);
  }

  if (sugar) {
    for (let s = 0; s < 5; s++) {
      const sx = -length * 0.34 + s * length * 0.17;
      const sz = (s % 2 === 0 ? 1 : -1) * radius * 0.42;
      put(stick, ball(0.01, sugarMat, 1, 0.7, 1, 6), sx, radius * 0.95, sz);
    }
  }
  return stick;
}

// ---------------------------------------------------------------------------
// 6 Distinct 3D Dishes (food_es_1 .. food_es_6)
// ---------------------------------------------------------------------------

/** 1. Churros — Oval cream-cobalt dish, diagonal fan of 5 ridged churros + looped porra + chocolate mug. */
function buildChurros() {
  const g = new THREE.Group();
  const creamCer = ceramic(ES_COLORS.cream, { roughness: 0.36 });
  const cobaltCer = ceramic(ES_COLORS.talaveraBlue, { roughness: 0.34 });

  // Oval dish
  const base = cyl(0.41, 0.29, 0.048, creamCer, 36);
  base.scale.set(1.12, 1, 0.86);
  put(g, base, 0, 0.024, 0);

  const rim = torus(0.395, 0.018, cobaltCer, 40);
  rim.scale.set(1.12, 0.86, 1);
  put(g, rim, 0, 0.048, 0);

  const innerLine = torus(0.32, 0.008, ceramic(ES_COLORS.ochre), 36);
  innerLine.scale.set(1.1, 0.84, 1);
  put(g, innerLine, 0, 0.047, 0);

  // Diagonal fan of 5 churros on left/center
  const fanConfigs = [
    [-0.12, 0.082, 0.12, 0.04, 0.36, 0.12],
    [-0.08, 0.092, 0.04, 0.02, 0.22, 0.15],
    [-0.04, 0.105, -0.04, 0.0, 0.08, 0.18],
    [-0.09, 0.145, 0.05, -0.03, 0.3, 0.24],
    [-0.03, 0.158, -0.02, -0.04, 0.14, 0.27],
  ];
  for (const [x, y, z, rx, ry, rz] of fanConfigs) {
    const ch = makeChurroStick(0.44, 0.032, true);
    put(g, ch, x, y, z, rx, ry, rz);
  }

  // Looped golden porra on front-right
  const porra = new THREE.Mesh(
    new THREE.TorusGeometry(0.105, 0.029, 10, 24),
    matte(ES_COLORS.churroGold, { roughness: 0.6 }),
  );
  porra.rotation.set(Math.PI / 2 - 0.16, 0.2, 0.1);
  put(g, porra, -0.15, 0.095, -0.11);

  // Chocolate dipping mug (back-right)
  const mugX = 0.22;
  const mugZ = -0.04;
  put(g, cyl(0.115, 0.095, 0.19, ceramic(ES_COLORS.ivoryStucco, { roughness: 0.32 }), 28), mugX, 0.142, mugZ);
  put(g, torus(0.114, 0.011, ceramic(ES_COLORS.terracotta), 24), mugX, 0.236, mugZ);
  put(g, torus(0.104, 0.006, cobaltCer, 24), mugX, 0.175, mugZ);
  // Glossy thick Spanish chocolate inside mug
  put(g, cyl(0.102, 0.102, 0.012, matte(ES_COLORS.chocolate, { roughness: 0.14, metalness: 0.06 }), 24), mugX, 0.232, mugZ);
  // Mug handle
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.015, 8, 18, Math.PI),
    ceramic(ES_COLORS.ivoryStucco),
  );
  handle.rotation.z = -Math.PI / 2;
  put(g, handle, mugX + 0.112, 0.15, mugZ);

  return g;
}

/** 2. Pan con tomate — Olive wood board, 2 thick toasted bread slices, ruby tomato pulp, olive oil & herbs. */
function buildPanConTomate() {
  const g = new THREE.Group();
  const wood = matte(ES_COLORS.oliveWood, { roughness: 0.68 });
  const woodEdge = matte(ES_COLORS.oliveWoodDark, { roughness: 0.72 });

  // Olive-wood tapas board with handle
  put(g, box(0.72, 0.044, 0.54, wood), -0.04, 0.022, 0);
  put(g, box(0.73, 0.022, 0.55, woodEdge), -0.04, 0.011, 0);
  put(g, box(0.15, 0.034, 0.13, wood), 0.38, 0.022, 0);
  put(g, cyl(0.02, 0.02, 0.04, matte(ES_COLORS.deepShadow), 12), 0.42, 0.022, 0);

  const crustMat = matte(0xc58237, { roughness: 0.74 });
  const crumbMat = matte(0xf5dfad, { roughness: 0.78 });
  const tomatoMat = matte(ES_COLORS.tomatoRed, { roughness: 0.26 });
  const tomatoDarkMat = matte(0xb62018, { roughness: 0.3 });
  const oilMat = matte(ES_COLORS.oliveOil, { roughness: 0.12 });
  const saltMat = matte(0xfffdf8, { roughness: 0.4 });
  const herbMat = matte(ES_COLORS.herbGreen, { roughness: 0.52 });

  const addBreadSlice = (bx, by, bz, ry, rz) => {
    const slice = new THREE.Group();
    put(slice, box(0.32, 0.072, 0.36, crustMat), 0, 0.036, 0);
    put(slice, box(0.285, 0.068, 0.325, crumbMat), 0, 0.044, 0);
    // Vivid grated tomato layer
    put(slice, box(0.255, 0.028, 0.29, tomatoMat), 0, 0.086, 0);
    for (let k = 0; k < 5; k++) {
      const px = -0.07 + (k % 3) * 0.07;
      const pz = -0.07 + Math.floor(k / 2) * 0.09;
      put(slice, ball(0.056, k % 2 === 0 ? tomatoMat : tomatoDarkMat, 1.2, 0.48, 1.1, 12), px, 0.098, pz);
    }
    // Olive oil sheen droplets + sea salt flakes
    put(slice, ball(0.028, oilMat, 1.3, 0.3, 1.1, 10), -0.04, 0.115, 0.05);
    put(slice, ball(0.022, oilMat, 1.1, 0.3, 1.2, 10), 0.06, 0.114, -0.05);
    for (const [sx, sz] of [[-0.06, -0.04], [0.02, 0.06], [0.07, 0.01], [-0.01, -0.08]]) {
      put(slice, box(0.014, 0.01, 0.014, saltMat), sx, 0.121, sz, 0.2, 0.4, 0.1);
    }
    // Bright green basil/herb leaf pair
    put(slice, ball(0.034, herbMat, 1.4, 0.25, 0.7, 10), 0.01, 0.126, 0.0, 0.15, 0.6, 0.1);
    put(slice, ball(0.028, herbMat, 1.3, 0.25, 0.65, 10), -0.02, 0.124, 0.03, -0.1, -0.5, 0.1);

    put(g, slice, bx, by, bz, 0, ry, rz);
  };

  addBreadSlice(-0.18, 0.044, 0.04, 0.18, 0.04);
  addBreadSlice(0.11, 0.068, -0.04, -0.22, -0.18);

  // Garlic clove accent on board corner
  put(g, ball(0.032, matte(0xf5ead2, { roughness: 0.55 }), 1.2, 0.85, 0.9, 10), -0.32, 0.068, -0.19);
  return g;
}

/** 3. Patatas bravas — Glazed terracotta cazuela heaped with golden potato cubes, brava & alioli ribbons, 2 picks. */
function buildPatatasBravas() {
  const g = new THREE.Group();
  const clay = ceramic(ES_COLORS.clayGlaze, { roughness: 0.38 });
  const clayDark = matte(0x8c361a, { roughness: 0.65 });
  const rimMat = ceramic(ES_COLORS.terracotta, { roughness: 0.36 });

  // Terracotta cazuela bowl
  put(g, cyl(0.39, 0.3, 0.15, clay, 36), 0, 0.075, 0);
  put(g, torus(0.385, 0.024, rimMat, 36), 0, 0.152, 0);
  put(g, cyl(0.355, 0.355, 0.016, clayDark, 32), 0, 0.135, 0);

  // Mound of irregular golden fried potato cubes
  const potA = matte(0xe8b145, { roughness: 0.64 });
  const potB = matte(0xdf9e32, { roughness: 0.68 });
  const potC = matte(0xf2c45e, { roughness: 0.6 });
  const cubes = [
    [-0.16, 0.175, 0.11, 0.13, 0.11, 0.12, 0.3, 0.5, 0.2],
    [0.0, 0.175, 0.16, 0.12, 0.1, 0.12, -0.2, 0.9, 0.1],
    [0.16, 0.175, 0.08, 0.12, 0.11, 0.11, 0.1, 0.2, -0.3],
    [-0.18, 0.175, -0.08, 0.12, 0.11, 0.12, 0.4, -0.3, 0.1],
    [0.02, 0.175, -0.15, 0.13, 0.1, 0.12, -0.3, 0.6, 0.2],
    [0.18, 0.175, -0.1, 0.12, 0.11, 0.11, 0.2, -0.7, -0.2],
    [-0.08, 0.255, 0.06, 0.12, 0.11, 0.11, 0.35, 0.4, -0.25],
    [0.09, 0.255, 0.04, 0.12, 0.11, 0.11, -0.25, 0.8, 0.3],
    [-0.04, 0.255, -0.08, 0.12, 0.11, 0.12, 0.2, -0.5, 0.35],
    [0.07, 0.26, -0.07, 0.11, 0.1, 0.11, -0.35, 0.3, -0.2],
    [0.0, 0.325, 0.0, 0.12, 0.1, 0.11, 0.25, 0.7, 0.15],
  ];
  cubes.forEach(([x, y, z, w, h, d, rx, ry, rz], idx) => {
    const m = idx % 3 === 0 ? potA : idx % 3 === 1 ? potB : potC;
    put(g, box(w, h, d, m), x, y, z, rx, ry, rz);
  });

  // Dramatic smoky orange-red salsa brava ribbons + creamy ivory alioli ribbons
  const bravaMat = matte(ES_COLORS.bravaRed, { roughness: 0.24 });
  const alioliMat = matte(ES_COLORS.alioli, { roughness: 0.26 });

  for (let i = -2; i <= 2; i++) {
    put(g, box(0.42 - Math.abs(i) * 0.07, 0.024, 0.036, bravaMat), i * 0.03, 0.34 - Math.abs(i) * 0.035, i * 0.055, 0.15 * i, 0.45, 0.1);
    put(g, box(0.38 - Math.abs(i) * 0.06, 0.022, 0.03, alioliMat), -i * 0.025, 0.355 - Math.abs(i) * 0.035, i * 0.045, -0.12 * i, -0.5, 0.1);
  }
  put(g, ball(0.055, bravaMat, 1.3, 0.55, 1.1, 12), -0.04, 0.37, 0.02);
  put(g, ball(0.045, alioliMat, 1.2, 0.55, 1.1, 12), 0.05, 0.375, -0.02);

  // Two angled wooden tapas cocktail picks
  const pickMat = matte(0xebd29e, { roughness: 0.65 });
  put(g, cyl(0.007, 0.005, 0.24, pickMat, 8), -0.09, 0.41, 0.08, 0.25, 0.1, 0.32);
  put(g, cyl(0.007, 0.005, 0.24, pickMat, 8), 0.12, 0.405, -0.05, -0.2, -0.1, -0.28);

  return g;
}

/** 4. Tortilla española — Cobalt Talavera plate, tall golden triangular omelette wedge, potato cross-section & green pepper. */
function buildTortilla() {
  const g = new THREE.Group();
  const cobalt = ceramic(ES_COLORS.talaveraBlue, { roughness: 0.3 });
  const whiteCer = ceramic(ES_COLORS.ivoryStucco, { roughness: 0.34 });
  const goldCer = ceramic(ES_COLORS.ochre, { roughness: 0.32 });

  // Cobalt-blue Talavera ceramic plate with white/gold rim motif
  put(g, cyl(0.41, 0.27, 0.046, cobalt, 40), 0, 0.023, 0);
  put(g, torus(0.395, 0.02, whiteCer, 40), 0, 0.048, 0);
  put(g, torus(0.34, 0.01, goldCer, 36), 0, 0.047, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    put(g, ball(0.018, cobalt, 1.2, 0.5, 1.2, 8), Math.cos(a) * 0.39, 0.06, Math.sin(a) * 0.39);
  }

  // Tall, thick golden-yellow triangular wedge of Spanish potato omelette
  const wedgeGroup = new THREE.Group();
  const eggMat = matte(ES_COLORS.tortillaGold, { roughness: 0.48 });
  const crustMat = matte(0xd99e24, { roughness: 0.56 });
  const potatoSliceMat = matte(ES_COLORS.tortillaPotato, { roughness: 0.55 });

  const wedgeGeo = makeTriWedgeGeo(0.56, 0.48, 0.2);
  const wedgeMesh = new THREE.Mesh(wedgeGeo, eggMat);
  wedgeGroup.add(wedgeMesh);

  // Golden toasted top & curved back crust cap
  const topGeo = makeTriWedgeGeo(0.54, 0.46, 0.025);
  const topMesh = new THREE.Mesh(topGeo, crustMat);
  topMesh.position.y = 0.2;
  wedgeGroup.add(topMesh);

  // Visible layered pale-gold potato slices along the two cut faces (normals pointing toward +/-Z slanted edges)
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const frac = 0.22 + k * 0.16;
      const lx = -0.25 + frac * 0.56;
      const lz = side * (frac * 0.24);
      const ly = 0.055 + (k % 2) * 0.065;
      const pat = box(0.08, 0.026, 0.018, potatoSliceMat);
      pat.position.set(lx, ly, lz);
      pat.rotation.y = side * -0.4;
      wedgeGroup.add(pat);
    }
  }

  // Bright green pimiento pepper strip + red pimiento accent on top
  put(wedgeGroup, box(0.24, 0.024, 0.052, matte(ES_COLORS.herbGreen, { roughness: 0.42 })), 0.08, 0.238, 0.0, 0, 0.15, 0);
  put(wedgeGroup, ball(0.026, matte(ES_COLORS.tomatoRed, { roughness: 0.35 }), 1.4, 0.55, 0.9, 10), 0.18, 0.24, 0.06, 0, 0.3, 0);

  put(g, wedgeGroup, -0.02, 0.048, 0.02, 0, -0.28, 0);
  return g;
}

/** 5. Bocadillo de calamares — Blue-checked wax paper, split golden baguette overflowing with calamari rings + lemon wedge. */
function buildBocadillo() {
  const g = new THREE.Group();

  // Blue-checked tapas wax paper base
  const paperMat = matte(0xfaf5ea, { roughness: 0.72 });
  const checkMat = matte(ES_COLORS.talaveraBlue, { roughness: 0.75 });
  const paper = new THREE.Group();
  put(paper, box(0.74, 0.016, 0.62, paperMat), 0, 0.008, 0);
  for (let i = -3; i <= 3; i++) {
    put(paper, box(0.742, 0.017, 0.026, checkMat), 0, 0.009, i * 0.088);
    put(paper, box(0.026, 0.017, 0.622, checkMat), i * 0.105, 0.009, 0);
  }
  put(g, paper, 0, 0, 0, 0, 0.16, 0);

  // Split crusty golden baguette angled diagonally
  const sub = new THREE.Group();
  const crust = matte(ES_COLORS.baguetteGold, { roughness: 0.68 });
  const slash = matte(0xa96d24, { roughness: 0.72 });
  const crumb = matte(0xf7e5bc, { roughness: 0.76 });

  // Lower baguette half
  put(sub, cyl(0.115, 0.115, 0.64, crust, 16), 0, 0.08, 0.015, 0, 0, Math.PI / 2);
  put(sub, ball(0.115, crust, 1.15, 0.92, 0.95, 14), -0.32, 0.08, 0.015);
  put(sub, ball(0.115, crust, 1.15, 0.92, 0.95, 14), 0.32, 0.08, 0.015);
  put(sub, box(0.6, 0.04, 0.18, crumb), 0, 0.125, 0.015);

  // Upper hinged baguette half (tilted open to reveal overflowing calamari)
  const topHalf = new THREE.Group();
  put(topHalf, cyl(0.11, 0.11, 0.62, crust, 16), 0, 0.04, 0, 0, 0, Math.PI / 2);
  put(topHalf, ball(0.11, crust, 1.15, 0.85, 0.92, 14), -0.31, 0.04, 0);
  put(topHalf, ball(0.11, crust, 1.15, 0.85, 0.92, 14), 0.31, 0.04, 0);
  for (let s = -2; s <= 2; s++) {
    put(topHalf, box(0.032, 0.025, 0.16, slash), s * 0.11, 0.135, 0, 0, 0.45, 0);
  }
  put(sub, topHalf, 0, 0.21, -0.055, -0.42, 0, 0);

  // Crispy golden-ivory fried calamari rings overflowing along the seam
  const calMatA = matte(ES_COLORS.calamariGold, { roughness: 0.64 });
  const calMatB = matte(0xe2b860, { roughness: 0.66 });
  const rings = [
    [-0.22, 0.165, 0.085, 0.3, 0.2, 0.2],
    [-0.12, 0.185, 0.095, -0.25, 0.5, 0.1],
    [-0.02, 0.175, 0.105, 0.4, -0.2, 0.3],
    [0.09, 0.19, 0.088, -0.35, 0.3, -0.2],
    [0.2, 0.168, 0.092, 0.2, -0.4, 0.25],
    [-0.07, 0.225, 0.055, 0.5, 0.1, -0.2],
    [0.06, 0.228, 0.058, -0.4, 0.2, 0.35],
    [-0.17, 0.14, 0.13, 0.7, 0.2, 0.1],
    [0.15, 0.145, 0.128, 0.65, -0.3, 0.15],
  ];
  rings.forEach(([x, y, z, rx, ry, rz], i) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.056, 0.022, 9, 18),
      i % 2 === 0 ? calMatA : calMatB,
    );
    put(sub, ring, x, y, z, Math.PI / 2 + rx, ry, rz);
  });

  put(g, sub, -0.02, 0.053, -0.02, 0, -0.36, 0);

  // Bright yellow lemon wedge beside the baguette
  const lemon = new THREE.Group();
  put(lemon, cyl(0.085, 0.085, 0.055, matte(ES_COLORS.lemonYellow, { roughness: 0.42 }), 16), 0, 0.028, 0, 0.3, 0, 0.4);
  put(lemon, cyl(0.072, 0.072, 0.06, matte(0xfff6be, { roughness: 0.4 }), 14), 0, 0.03, 0, 0.3, 0, 0.4);
  put(g, lemon, 0.26, 0.055, 0.2, 0, 0.5, 0);

  return g;
}

/** 6. Cocido madrileño — Deep two-handled clay olla pot brimming with broth, chickpeas, crimson chorizo & green cabbage. */
function buildCocido() {
  const g = new THREE.Group();
  const potClay = ceramic(0x9e4424, { roughness: 0.44 });
  const potRim = ceramic(0xbd5933, { roughness: 0.4 });
  const handleClay = matte(0x823519, { roughness: 0.56 });

  // Deep two-handled olla de barro
  put(g, cyl(0.24, 0.2, 0.04, handleClay, 28), 0, 0.02, 0);
  put(g, cyl(0.35, 0.25, 0.25, potClay, 36), 0, 0.155, 0);
  put(g, torus(0.355, 0.026, potRim, 36), 0, 0.282, 0);

  // Two arched loop handles on left & right
  for (const side of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 10, 18, Math.PI), handleClay);
    h.rotation.z = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    put(g, h, side * 0.34, 0.2, 0);
  }

  // Rich amber broth surface
  put(g, cyl(0.33, 0.33, 0.015, matte(0xc67828, { roughness: 0.15, metalness: 0.05 }), 32), 0, 0.268, 0);

  // Plump golden-beige chickpeas (garbanzos)
  const garbanzoMat = matte(ES_COLORS.chickpea, { roughness: 0.55 });
  const garbanzoCoords = [
    [-0.18, 0.285, 0.06], [-0.14, 0.288, 0.12], [-0.21, 0.285, -0.02],
    [-0.11, 0.29, 0.02], [-0.16, 0.286, -0.09], [-0.07, 0.288, 0.15],
    [0.02, 0.285, 0.19], [-0.04, 0.292, 0.09], [0.16, 0.285, 0.12],
    [0.21, 0.286, 0.03], [0.11, 0.288, 0.17],
  ];
  for (const [cx, cy, cz] of garbanzoCoords) {
    put(g, ball(0.028, garbanzoMat, 1.1, 0.9, 1.0, 10), cx, cy, cz);
  }

  // 3 bright crimson smoky chorizo coins
  const chorizoMat = matte(ES_COLORS.chorizoRed, { roughness: 0.36 });
  const fatMat = matte(0xf3d4b8, { roughness: 0.45 });
  for (const [x, y, z, rx, rz] of [
    [0.07, 0.295, -0.02, 0.25, -0.15],
    [0.16, 0.292, -0.09, -0.2, 0.2],
    [-0.02, 0.3, -0.13, 0.15, 0.25],
  ]) {
    const coin = new THREE.Group();
    put(coin, cyl(0.068, 0.068, 0.038, chorizoMat, 18), 0, 0, 0);
    put(coin, ball(0.012, fatMat, 1, 0.4, 1, 6), 0.015, 0.02, 0.01);
    put(coin, ball(0.01, fatMat, 1, 0.4, 1, 6), -0.02, 0.02, -0.015);
    put(g, coin, x, y, z, rx, 0.2, rz);
  }

  // Dark morcilla coin
  put(g, cyl(0.06, 0.06, 0.036, matte(0x3d1d1a, { roughness: 0.38 }), 16), -0.15, 0.294, -0.12, 0.15, 0, -0.2);

  // Fresh green cabbage ribbons (repollo)
  const cabA = matte(ES_COLORS.cabbageGreen, { roughness: 0.5 });
  const cabB = matte(0x74b855, { roughness: 0.52 });
  put(g, ball(0.078, cabA, 1.35, 0.48, 0.9, 12), 0.02, 0.298, 0.07, 0.1, 0.4, 0.15);
  put(g, ball(0.068, cabB, 1.25, 0.45, 0.85, 12), 0.09, 0.305, 0.09, -0.15, -0.3, -0.1);
  put(g, ball(0.062, cabA, 1.15, 0.5, 0.8, 10), -0.04, 0.305, 0.02, 0.2, 0.9, 0);

  // Wooden stew spoon resting on rim
  put(g, cyl(0.009, 0.008, 0.34, matte(ES_COLORS.oliveWood), 8), -0.22, 0.345, 0.14, 0.55, 0.2, 0.5);

  return g;
}

// ---------------------------------------------------------------------------
// 6 Distinct 3D Equipment Stations (station_es_1 .. station_es_6)
// STRICT BOUNDING BOX: x in [-0.37, +0.37], y in [0, 0.74], z in [-0.16, +0.08]
// ---------------------------------------------------------------------------
const TOP_Y = 0.41;

function esStationBase(accent = ES_COLORS.talaveraBlue, topColor = ES_COLORS.ivoryStucco) {
  const g = new THREE.Group();
  // Grounded contact shadow strictly inside z:[-0.105, +0.045]
  g.add(makeContactShadow(0.35, 0.075, 0.14, 0.003).translateZ(-0.03));

  // Plinth & stucco body: width 0.72, depth 0.23 at z = -0.04 -> z in [-0.155, +0.075]
  put(g, box(0.71, 0.06, 0.22, matte(ES_COLORS.deepShadow)), 0, 0.03, -0.04);
  put(g, box(0.72, 0.3, 0.22, matte(ES_COLORS.ivoryStucco, { roughness: 0.78 })), 0, 0.21, -0.04);
  put(g, box(0.724, 0.02, 0.228, matte(PALETTE.stone)), 0, 0.066, -0.04);
  // Warm olive-wood side pilasters
  for (const sx of [-0.33, 0.33]) {
    put(g, box(0.06, 0.3, 0.23, matte(ES_COLORS.warmWood, { roughness: 0.7 })), sx, 0.21, -0.04);
  }
  // Talavera cobalt / ochre front tile apron (front face at z = +0.072)
  put(g, box(0.56, 0.19, 0.012, ceramic(accent, { roughness: 0.42 })), 0, 0.21, 0.072);
  for (let k = -2; k <= 2; k++) {
    put(g, box(0.065, 0.065, 0.015, ceramic(ES_COLORS.ochre)), k * 0.11, 0.21, 0.073, 0, 0, Math.PI / 4);
  }
  // Top counter slab: width 0.74 (x:-0.37..+0.37), depth 0.24 at z=-0.04 (z:-0.16..+0.08), y:0.36..0.41
  put(g, box(0.74, 0.05, 0.24, ceramic(topColor, { roughness: 0.48 })), 0, 0.385, -0.04);
  return g;
}

/** 1. Churrería station — Copper oil frying pan + churro spiral + brass extruder arm + chocolate warmer pot. */
function stationChurros() {
  const g = esStationBase(ES_COLORS.talaveraBlue, ES_COLORS.ivoryStucco);
  const copperMat = metal(ES_COLORS.copper, { roughness: 0.34, metalness: 0.52 });
  const brassMat = metal(ES_COLORS.ochre, { roughness: 0.32, metalness: 0.5 });

  // Wide oval copper frying pan centered at (-0.11, TOP_Y, -0.04), z within [-0.145, +0.065]
  const pan = cyl(0.11, 0.095, 0.08, copperMat, 28);
  pan.scale.set(1.48, 1, 0.92);
  put(g, pan, -0.11, TOP_Y + 0.04, -0.04);
  const panRim = torus(0.11, 0.011, brassMat, 28);
  panRim.scale.set(1.48, 0.92, 1);
  put(g, panRim, -0.11, TOP_Y + 0.082, -0.04);

  // Golden oil + coiled churro spiral inside pan
  const oil = cyl(0.1, 0.1, 0.01, matte(0xe5a232, { roughness: 0.16 }), 24);
  oil.scale.set(1.42, 1, 0.88);
  put(g, oil, -0.11, TOP_Y + 0.076, -0.04);
  const spiral = torus(0.065, 0.018, matte(ES_COLORS.churroGold), 24);
  spiral.scale.set(1.35, 0.85, 1);
  put(g, spiral, -0.11, TOP_Y + 0.09, -0.04);
  const spiralIn = torus(0.032, 0.016, matte(ES_COLORS.churroGold), 18);
  spiralIn.scale.set(1.35, 0.85, 1);
  put(g, spiralIn, -0.11, TOP_Y + 0.092, -0.04);

  // Upright brass churrera extruder arm on left (x: -0.31, y: TOP_Y .. 0.72)
  put(g, cyl(0.02, 0.024, 0.28, brassMat, 14), -0.3, TOP_Y + 0.14, -0.07);
  put(g, box(0.14, 0.025, 0.03, brassMat), -0.24, TOP_Y + 0.27, -0.07);
  put(g, cyl(0.032, 0.022, 0.09, copperMat, 14), -0.18, TOP_Y + 0.22, -0.07);
  put(g, torus(0.038, 0.008, metal(ES_COLORS.wroughtIron), 16), -0.3, TOP_Y + 0.29, -0.07);

  // Dark chocolate warmer pot on right (x: +0.23, z: -0.04)
  put(g, cyl(0.085, 0.075, 0.14, ceramic(PALETTE.terracotta), 22), 0.23, TOP_Y + 0.07, -0.04);
  put(g, cyl(0.074, 0.074, 0.012, matte(ES_COLORS.chocolate, { roughness: 0.15 }), 20), 0.23, TOP_Y + 0.142, -0.04);
  put(g, cyl(0.008, 0.008, 0.14, brassMat, 8), 0.26, TOP_Y + 0.18, -0.05, 0.1, 0, -0.35);
  return g;
}

/** 2. Pan con tomate station — Rustic bread grill + terracotta tomato bowl + glass olive oil cruet. */
function stationPanConTomate() {
  const g = esStationBase(ES_COLORS.clayGlaze, ES_COLORS.cream);
  const ironMat = metal(ES_COLORS.wroughtIron, { roughness: 0.5 });

  // Slanted bread toaster grill (x: -0.17, z: -0.04)
  put(g, box(0.26, 0.035, 0.18, ironMat), -0.17, TOP_Y + 0.018, -0.04);
  for (let i = -3; i <= 3; i++) {
    put(g, box(0.24, 0.012, 0.01, metal(0x6e5a4d)), -0.17, TOP_Y + 0.04, -0.04 + i * 0.024);
  }
  // Two toasted country bread slices resting on grill
  for (const [bx, rz] of [[-0.22, 0.18], [-0.11, -0.14]]) {
    put(g, box(0.095, 0.042, 0.12, matte(0xc58237)), bx, TOP_Y + 0.068, -0.04, 0.12, 0.1, rz);
    put(g, box(0.08, 0.032, 0.105, matte(0xf5dfad)), bx, TOP_Y + 0.076, -0.04, 0.12, 0.1, rz);
  }

  // Terracotta bowl full of bright red tomatoes (x: +0.08, z: -0.03)
  put(g, cyl(0.09, 0.065, 0.075, ceramic(ES_COLORS.terracotta), 22), 0.08, TOP_Y + 0.038, -0.03);
  for (const [tx, ty, tz] of [
    [0.05, TOP_Y + 0.085, -0.05],
    [0.11, TOP_Y + 0.085, -0.04],
    [0.08, TOP_Y + 0.085, 0.01],
    [0.08, TOP_Y + 0.118, -0.03],
  ]) {
    put(g, ball(0.034, matte(ES_COLORS.tomatoRed, { roughness: 0.3 }), 1.05, 0.9, 1.05, 12), tx, ty, tz);
    put(g, ball(0.01, matte(ES_COLORS.herbGreen), 1, 0.5, 1, 6), tx, ty + 0.03, tz);
  }

  // Slender glass olive-oil cruet (aceitera) on right (x: +0.26, z: -0.04)
  put(g, cyl(0.032, 0.048, 0.16, glass(0xeef5d8, 0.45), 18), 0.26, TOP_Y + 0.08, -0.04);
  put(g, cyl(0.025, 0.039, 0.1, matte(ES_COLORS.oliveOil, { roughness: 0.18 }), 16), 0.26, TOP_Y + 0.055, -0.04);
  put(g, cyl(0.014, 0.018, 0.055, metal(ES_COLORS.copper), 12), 0.26, TOP_Y + 0.185, -0.04);
  put(g, cyl(0.005, 0.007, 0.06, metal(ES_COLORS.copper), 8), 0.295, TOP_Y + 0.195, -0.04, 0, 0, -0.95);
  return g;
}

/** 3. Patatas bravas station — Tapas fryer + lifted potato basket + red brava squeeze bottle + alioli mortar. */
function stationPatatasBravas() {
  const g = esStationBase(PALETTE.terracotta, ES_COLORS.ivoryStucco);
  const steelMat = metal(0xbcc2c9, { roughness: 0.34, metalness: 0.48 });

  // Tapas fryer vat (x: -0.17, z: -0.04)
  put(g, box(0.26, 0.12, 0.19, steelMat), -0.17, TOP_Y + 0.06, -0.04);
  put(g, box(0.22, 0.01, 0.15, matte(0xe5a232, { roughness: 0.18 })), -0.17, TOP_Y + 0.121, -0.04);

  // Lifted wire basket full of golden potato cubes
  put(g, box(0.19, 0.08, 0.13, metal(0x7c828a, { roughness: 0.42 })), -0.17, TOP_Y + 0.16, -0.04);
  for (let i = 0; i < 6; i++) {
    put(
      g,
      box(0.048, 0.045, 0.045, matte(i % 2 ? 0xe8b145 : 0xdf9e32)),
      -0.22 + (i % 3) * 0.05,
      TOP_Y + 0.205 + (i > 2 ? 0.02 : 0),
      -0.065 + Math.floor(i / 3) * 0.05,
      0.2,
      i * 0.4,
      0.1,
    );
  }
  // Red heat-safe basket handle pointing right (stays inside x:[-0.35, +0.35])
  put(g, box(0.11, 0.018, 0.024, matte(ES_COLORS.bravaRed)), -0.03, TOP_Y + 0.19, -0.04, 0, 0, 0.2);

  // Red brava squeeze bottle (x: +0.08, z: -0.06)
  put(g, cyl(0.036, 0.038, 0.15, matte(ES_COLORS.bravaRed, { roughness: 0.35 }), 16), 0.08, TOP_Y + 0.075, -0.06);
  put(g, cyl(0.008, 0.028, 0.05, matte(ES_COLORS.bravaRed), 12), 0.08, TOP_Y + 0.175, -0.06);

  // Ceramic alioli mortar & pestle (x: +0.23, z: -0.02)
  put(g, cyl(0.082, 0.058, 0.085, ceramic(ES_COLORS.cream), 20), 0.23, TOP_Y + 0.043, -0.02);
  put(g, cyl(0.07, 0.07, 0.014, matte(ES_COLORS.alioli), 18), 0.23, TOP_Y + 0.082, -0.02);
  put(g, cyl(0.015, 0.022, 0.16, matte(ES_COLORS.oliveWood), 12), 0.25, TOP_Y + 0.13, -0.03, 0.15, 0, -0.45);
  return g;
}

/** 4. Tortilla española station — Gas hob + wide twin-handle steel tortillera pan + upright Talavera flip plate. */
function stationTortilla() {
  const g = esStationBase(ES_COLORS.talaveraBlue, ES_COLORS.ivoryStucco);
  const ironMat = metal(ES_COLORS.wroughtIron, { roughness: 0.52 });
  const steelMat = metal(0xc5ccd4, { roughness: 0.32, metalness: 0.5 });

  // Cast-iron gas hob (x: -0.12, z: -0.04)
  put(g, box(0.31, 0.042, 0.19, ironMat), -0.12, TOP_Y + 0.021, -0.04);
  put(g, torus(0.082, 0.01, matte(ES_COLORS.terracotta, { roughness: 0.3 }), 20), -0.12, TOP_Y + 0.045, -0.04);

  // Twin-handle steel tortillera pan holding round golden tortilla
  const pan = cyl(0.112, 0.095, 0.055, steelMat, 28);
  pan.scale.set(1.22, 1, 0.9);
  put(g, pan, -0.12, TOP_Y + 0.075, -0.04);
  for (const sx of [-0.27, 0.03]) {
    put(g, torus(0.028, 0.008, metal(ES_COLORS.ochre), 14), sx, TOP_Y + 0.095, -0.04);
  }
  const tort = cyl(0.104, 0.104, 0.042, matte(ES_COLORS.tortillaGold, { roughness: 0.5 }), 26);
  tort.scale.set(1.18, 1, 0.86);
  put(g, tort, -0.12, TOP_Y + 0.106, -0.04);
  put(g, box(0.09, 0.014, 0.025, matte(ES_COLORS.herbGreen)), -0.12, TOP_Y + 0.13, -0.04, 0, 0.4, 0);

  // Leaning cobalt Talavera flip plate (plato vuelve-tortillas) on right (x: +0.22, z: -0.04)
  put(g, box(0.12, 0.025, 0.12, matte(ES_COLORS.warmWood)), 0.22, TOP_Y + 0.012, -0.04);
  const flipPlate = new THREE.Group();
  put(flipPlate, cyl(0.105, 0.075, 0.022, ceramic(ES_COLORS.talaveraBlue), 26), 0, 0, 0, Math.PI / 2, 0, 0);
  put(flipPlate, torus(0.098, 0.01, ceramic(ES_COLORS.ivoryStucco), 24), 0, 0, 0.012, Math.PI / 2, 0, 0);
  put(g, flipPlate, 0.22, TOP_Y + 0.12, -0.04, -0.22, -0.35, 0);
  return g;
}

/** 5. Bocadillo de calamares station — Calamari fryer rack + woven baguette basket + lemon bowl. */
function stationBocadillo() {
  const g = esStationBase(ES_COLORS.talaveraLight, ES_COLORS.cream);
  const steelMat = metal(0xc0c6cc, { roughness: 0.34, metalness: 0.48 });

  // Calamari fryer vat & draining wire rack (x: -0.16, z: -0.04)
  put(g, box(0.27, 0.11, 0.18, steelMat), -0.16, TOP_Y + 0.055, -0.04);
  put(g, box(0.24, 0.012, 0.15, metal(0x7c828a)), -0.16, TOP_Y + 0.118, -0.04);
  // Heaped golden fried calamari rings on draining rack
  const ringMat = matte(ES_COLORS.calamariGold, { roughness: 0.62 });
  for (let i = 0; i < 7; i++) {
    const rx = -0.24 + (i % 4) * 0.052;
    const rz = -0.07 + Math.floor(i / 4) * 0.065;
    const ry = TOP_Y + 0.135 + (i % 2) * 0.018;
    put(g, torus(0.026, 0.01, ringMat, 14), rx, ry, rz, 0.25 * (i % 3 - 1), 0.4 * i, 0.1);
  }

  // Woven baguette basket with upright golden baguettes (x: +0.1, z: -0.04)
  put(g, cyl(0.082, 0.068, 0.12, matte(ES_COLORS.clayTile, { roughness: 0.8 }), 18), 0.1, TOP_Y + 0.06, -0.04);
  put(g, torus(0.082, 0.01, matte(ES_COLORS.warmWood), 18), 0.1, TOP_Y + 0.12, -0.04);
  for (const [bx, bz, rx, rz] of [
    [0.075, -0.05, 0.1, 0.14],
    [0.115, -0.02, -0.08, -0.12],
    [0.105, -0.065, 0.12, -0.05],
  ]) {
    put(g, cyl(0.024, 0.024, 0.21, matte(ES_COLORS.baguetteGold), 12), bx, TOP_Y + 0.15, bz, rx, 0, rz);
  }

  // Terracotta lemon bowl (x: +0.27, z: -0.03)
  put(g, cyl(0.065, 0.046, 0.055, ceramic(ES_COLORS.terracotta), 16), 0.27, TOP_Y + 0.028, -0.03);
  for (const [lx, ly, lz] of [
    [0.25, TOP_Y + 0.065, -0.04],
    [0.29, TOP_Y + 0.065, -0.02],
    [0.27, TOP_Y + 0.09, -0.03],
  ]) {
    put(g, ball(0.025, matte(ES_COLORS.lemonYellow, { roughness: 0.42 }), 1.25, 0.9, 0.9, 10), lx, ly, lz);
  }
  return g;
}

/** 6. Cocido madrileño station — Tiled stove burner + simmering clay olla cauldron + chickpea bowl & chorizo stand. */
function stationCocido() {
  const g = esStationBase(ES_COLORS.warmWood, ES_COLORS.ivoryStucco);

  // Tiled stove burner pad (x: -0.14, z: -0.04)
  put(g, box(0.28, 0.055, 0.19, ceramic(PALETTE.terracotta)), -0.14, TOP_Y + 0.028, -0.04);
  // Wide clay olla cauldron
  const pot = cyl(0.112, 0.088, 0.165, ceramic(0x9e4424), 24);
  pot.scale.set(1.14, 1, 0.92);
  put(g, pot, -0.14, TOP_Y + 0.135, -0.04);
  const potRim = torus(0.112, 0.013, ceramic(0xbd5933), 24);
  potRim.scale.set(1.14, 0.92, 1);
  put(g, potRim, -0.14, TOP_Y + 0.22, -0.04);
  // Broth + toppings + copper ladle
  const broth = cyl(0.1, 0.1, 0.01, matte(0xc67828, { roughness: 0.18 }), 22);
  broth.scale.set(1.1, 1, 0.88);
  put(g, broth, -0.14, TOP_Y + 0.214, -0.04);
  put(g, cyl(0.026, 0.026, 0.02, matte(ES_COLORS.chorizoRed), 12), -0.11, TOP_Y + 0.225, -0.04);
  put(g, ball(0.026, matte(ES_COLORS.cabbageGreen), 1.3, 0.5, 0.9, 8), -0.17, TOP_Y + 0.225, -0.03);
  put(g, cyl(0.007, 0.007, 0.16, metal(ES_COLORS.copper), 8), -0.09, TOP_Y + 0.26, -0.04, 0.1, 0, -0.45);

  // Ceramic chickpea bowl (x: +0.11, z: -0.02)
  put(g, cyl(0.068, 0.048, 0.06, ceramic(ES_COLORS.cream), 18), 0.11, TOP_Y + 0.03, -0.02);
  for (let k = 0; k < 5; k++) {
    put(
      g,
      ball(0.018, matte(ES_COLORS.chickpea), 1.1, 0.9, 1, 8),
      0.088 + (k % 3) * 0.022,
      TOP_Y + 0.065 + (k > 2 ? 0.018 : 0),
      -0.035 + Math.floor(k / 3) * 0.03,
    );
  }

  // Hanging red chorizo stand on right (x: +0.26, z: -0.05)
  const woodDark = matte(ES_COLORS.oliveWoodDark);
  put(g, box(0.11, 0.02, 0.1, woodDark), 0.26, TOP_Y + 0.01, -0.05);
  put(g, cyl(0.012, 0.014, 0.25, woodDark, 10), 0.26, TOP_Y + 0.135, -0.08);
  put(g, box(0.11, 0.018, 0.02, woodDark), 0.26, TOP_Y + 0.26, -0.05);
  for (const cx of [0.23, 0.29]) {
    put(g, cyl(0.018, 0.018, 0.11, matte(ES_COLORS.chorizoRed, { roughness: 0.36 }), 12), cx, TOP_Y + 0.18, -0.045);
    put(g, ball(0.018, matte(ES_COLORS.chorizoRed), 1, 0.9, 1, 10), cx, TOP_Y + 0.125, -0.045);
  }
  return g;
}

const BUILDERS = {
  food_es_1: buildChurros,
  food_es_2: buildPanConTomate,
  food_es_3: buildPatatasBravas,
  food_es_4: buildTortilla,
  food_es_5: buildBocadillo,
  food_es_6: buildCocido,
  station_es_1: stationChurros,
  station_es_2: stationPanConTomate,
  station_es_3: stationPatatasBravas,
  station_es_4: stationTortilla,
  station_es_5: stationBocadillo,
  station_es_6: stationCocido,
};

export function createModel(modelId) {
  const fn = BUILDERS[modelId];
  if (!fn) throw new Error(`es: unknown model id ${modelId}`);
  const g = fn();
  g.name = modelId;
  return g;
}

// ---------------------------------------------------------------------------
// Room Background: Madrid, La Latina (750 x 920, 100% opaque 2D canvas)
// Safe zones preserved:
//   - Back wall: y 0..220 (y 50..95 kept calm behind recipe labels)
//   - Kitchen strip: y 220..420
//   - Service corridor: y 420..530
//   - Dining courtyard: y 530..920 (table centers (164,546), (586,546), (164,800), (586,800) calm)
//   - Doorway threshold: x 290..460, y 864..920 (centered x = 375)
//   - Side decorations strictly inside x < 54 and x > 696
// ---------------------------------------------------------------------------
const hexStr = (n) => '#' + n.toString(16).padStart(6, '0');
const rgbaStr = (n, a) => `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;

export function renderRoomBg(canvas, _renderer) {
  const W = canvas.width || 750;
  const H = canvas.height || 920;
  const ctx = canvas.getContext('2d');
  const stoneHex = hexStr(PALETTE.stone);
  const terraHex = hexStr(PALETTE.terracotta);
  const lightHex = hexStr(PALETTE.light);

  // 1) 100% opaque warm stone base across entire canvas (zero transparent pixels)
  ctx.fillStyle = '#E7BD8F';
  ctx.fillRect(0, 0, W, H);

  // ---- Back Wall (y: 0..220) ----
  const wallGrad = ctx.createLinearGradient(0, 0, 0, 220);
  wallGrad.addColorStop(0, '#F7E8D0');
  wallGrad.addColorStop(0.55, '#F3DFBE');
  wallGrad.addColorStop(1, '#ECD1A7');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, W, 220);

  // 3 Soft Spanish plaster arches (x = 125, 375, 625) — subtle contrast so y:50..95 stays calm
  for (const ax of [125, 375, 625]) {
    ctx.fillStyle = 'rgba(217, 157, 108, 0.16)';
    ctx.beginPath();
    ctx.arc(ax, 108, 76, Math.PI, 0);
    ctx.lineTo(ax + 76, 152);
    ctx.lineTo(ax - 76, 152);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 243, 214, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ax, 108, 76, Math.PI, 0);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(175, 84, 38, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ax, 108, 79, Math.PI, 0);
    ctx.stroke();
  }

  // Scalloped terracotta roof-tile cornice (y: 0..22)
  ctx.fillStyle = '#AF5426';
  ctx.fillRect(0, 0, W, 16);
  const tileW = 25;
  for (let x = 0; x < W; x += tileW) {
    ctx.fillStyle = (x / tileW) % 2 === 0 ? terraHex : '#C8643B';
    ctx.beginPath();
    ctx.roundRect(x + 1, 0, tileW - 2, 18, [0, 0, 10, 10]);
    ctx.fill();
    ctx.fillStyle = rgbaStr(PALETTE.light, 0.35);
    ctx.fillRect(x + 4, 2, tileW - 8, 4);
  }
  ctx.fillStyle = '#FFF3D6';
  ctx.fillRect(0, 18, W, 4);

  // Wrought-iron & amber glass lantern sconces at x: 250, 500 (between arches)
  for (const lx of [250, 500]) {
    ctx.fillStyle = '#332928';
    ctx.fillRect(lx - 2, 22, 4, 14);
    ctx.fillRect(lx - 10, 34, 20, 4);
    // Warm amber glow halo
    const glow = ctx.createRadialGradient(lx, 50, 3, lx, 50, 26);
    glow.addColorStop(0, rgbaStr(PALETTE.light, 0.55));
    glow.addColorStop(1, rgbaStr(PALETTE.light, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, 50, 26, 0, Math.PI * 2);
    ctx.fill();
    // Lantern glass & frame
    ctx.fillStyle = lightHex;
    ctx.beginPath();
    ctx.roundRect(lx - 8, 38, 16, 22, 4);
    ctx.fill();
    ctx.strokeStyle = '#332928';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lx - 8, 38, 16, 22);
    ctx.fillStyle = '#332928';
    ctx.fillRect(lx - 5, 60, 10, 4);
  }

  // Talavera cobalt-blue & golden-ochre ceramic azulejo wainscot (y: 148..220)
  ctx.fillStyle = '#9E6334';
  ctx.fillRect(0, 148, W, 5);
  ctx.fillStyle = '#F7E8D0';
  ctx.fillRect(0, 153, W, 61);
  const azSize = 30;
  for (let x = 0; x < W; x += azSize) {
    for (let r = 0; r < 2; r++) {
      const y = 153 + r * azSize;
      ctx.fillStyle = '#FFF3D6';
      ctx.fillRect(x + 1, y + 1, azSize - 2, azSize - 2);
      ctx.strokeStyle = '#24639A';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 3, y + 3, azSize - 6, azSize - 6);
      // Center rosette motif
      const cx = x + azSize * 0.5;
      const cy = y + azSize * 0.5;
      ctx.fillStyle = '#24639A';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 8);
      ctx.lineTo(cx + 8, cy);
      ctx.lineTo(cx, cy + 8);
      ctx.lineTo(cx - 8, cy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#E8A838';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#C8643B';
  ctx.fillRect(0, 214, W, 6);

  // ---- Rear Kitchen Strip (y: 220..420) ----
  ctx.fillStyle = '#DEAA64';
  ctx.fillRect(0, 220, W, 200);
  const kSize = 50;
  for (let ty = 220, r = 0; ty < 420; ty += kSize, r++) {
    for (let tx = 0, c = 0; tx < W; tx += kSize, c++) {
      const alt = (r + c) % 2 === 0;
      ctx.fillStyle = alt ? '#F3DFBE' : '#E7C091';
      ctx.fillRect(tx + 2, ty + 2, kSize - 4, kSize - 4);
      ctx.fillStyle = 'rgba(255, 243, 214, 0.35)';
      ctx.fillRect(tx + 4, ty + 4, kSize - 8, 4);
    }
  }

  // ---- Service Corridor (y: 420..530) ----
  ctx.fillStyle = '#DEAA64';
  ctx.fillRect(0, 420, W, 110);
  for (let tx = 0, c = 0; tx < W; tx += 75, c++) {
    ctx.fillStyle = c % 2 === 0 ? stoneHex : '#EBB86B';
    ctx.fillRect(tx + 2, 427, 71, 96);
    ctx.fillStyle = 'rgba(255, 243, 214, 0.26)';
    ctx.fillRect(tx + 4, 429, 67, 5);
  }
  // Talavera cobalt & ochre runner border lines (y: 420..426 & 524..530)
  for (const sy of [420, 524]) {
    ctx.fillStyle = '#24639A';
    ctx.fillRect(0, sy, W, 6);
    for (let x = 10; x < W; x += 24) {
      ctx.fillStyle = '#E8A838';
      ctx.fillRect(x, sy + 1.5, 10, 3);
    }
  }

  // ---- Dining Courtyard (y: 530..920) ----
  ctx.fillStyle = '#C78F5F'; // warm honey-terracotta grout
  ctx.fillRect(0, 530, W, H - 530);

  const pavers = ['#E7BD8F', '#DFB07E', '#ECBF92', '#E3B685'];
  const rowH = 48;
  const colW = 75;
  let seed = 41;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let r = 0; r < 9; r++) {
    const py = 530 + r * rowH;
    const off = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= 10; c++) {
      const px = c * colW + off;
      ctx.fillStyle = pavers[Math.floor(rand() * pavers.length)];
      ctx.beginPath();
      ctx.roundRect(px + 2.5, py + 2.5, colW - 5, rowH - 5, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 243, 214, 0.25)';
      ctx.fillRect(px + 6, py + 5, colW - 12, 4);
    }
  }

  // Inlaid Talavera cobalt & cream perimeter border framing 2x2 dining area (x: 64..686, y: 552..860)
  const bx = 64;
  const by = 552;
  const bw = 622;
  const bh = 308;
  ctx.strokeStyle = '#FFF3D6';
  ctx.lineWidth = 16;
  ctx.strokeRect(bx, by, bw, bh);
  ctx.strokeStyle = '#24639A';
  ctx.lineWidth = 8;
  ctx.strokeRect(bx, by, bw, bh);

  // Ochre & cream diamond inlays along perimeter border
  const step = 31;
  ctx.fillStyle = '#E8A838';
  for (let x = bx; x <= bx + bw; x += step) {
    for (const y of [by, by + bh]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x + 4, y);
      ctx.lineTo(x, y + 4);
      ctx.lineTo(x - 4, y);
      ctx.closePath();
      ctx.fill();
    }
  }
  for (let y = by + step; y < by + bh; y += step) {
    for (const x of [bx, bx + bw]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x + 4, y);
      ctx.lineTo(x, y + 4);
      ctx.lineTo(x - 4, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // ---- Doorway Threshold centered at x = 375 (x: 290..460, y: 864..920) ----
  const dx = 375;
  const dw = 170;
  const dy = 864;
  ctx.fillStyle = '#C8643B';
  ctx.beginPath();
  ctx.roundRect(dx - dw / 2 - 10, dy - 6, dw + 20, 68, 12);
  ctx.fill();
  ctx.fillStyle = '#F7E8D0';
  ctx.beginPath();
  ctx.roundRect(dx - dw / 2, dy, dw, 60, 8);
  ctx.fill();
  ctx.fillStyle = '#24639A';
  ctx.fillRect(dx - dw / 2 + 12, dy + 8, dw - 24, 5);
  ctx.fillStyle = '#E8A838';
  ctx.fillRect(dx - dw / 2 + 12, dy + 16, dw - 24, 4);

  // ---- Side Patio Flowerpots (STRICTLY inside x < 54 and x > 696, y: 560..840) ----
  const drawPlanter = (px, py) => {
    // Terracotta pot
    ctx.fillStyle = '#582619';
    ctx.beginPath();
    ctx.ellipse(px + 2, py + 12, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#C8643B';
    ctx.beginPath();
    ctx.roundRect(px - 14, py - 6, 28, 20, 6);
    ctx.fill();
    ctx.fillStyle = terraHex;
    ctx.beginPath();
    ctx.roundRect(px - 16, py - 10, 32, 7, 3);
    ctx.fill();
    // Warm olive & rosemary foliage
    const leaves = [
      [px - 8, py - 14, 7, '#4F7239'],
      [px + 8, py - 14, 7, '#6A8E4E'],
      [px, py - 19, 8, '#84A862'],
      [px - 4, py - 10, 6, '#6A8E4E'],
      [px + 4, py - 11, 6, '#4F7239'],
    ];
    for (const [lx, ly, lr, lc] of leaves) {
      ctx.fillStyle = lc;
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  for (const py of [590, 710, 830]) {
    drawPlanter(26, py);
    drawPlanter(724, py);
  }

  // ---- Warm Top-Left Sunlight & Soft Wall-Base Shadow ----
  const sun = ctx.createLinearGradient(0, 0, W * 0.75, H * 0.65);
  sun.addColorStop(0, rgbaStr(PALETTE.light, 0.16));
  sun.addColorStop(1, rgbaStr(PALETTE.light, 0));
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);

  const wallShadow = ctx.createLinearGradient(0, 220, 0, 244);
  wallShadow.addColorStop(0, 'rgba(88, 38, 25, 0.18)');
  wallShadow.addColorStop(1, 'rgba(88, 38, 25, 0)');
  ctx.fillStyle = wallShadow;
  ctx.fillRect(0, 220, W, 24);
}
