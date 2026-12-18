// São Paulo · Bixiga (BR) city module — Susam Kapital Wave 2. Contract: Sonnet-7 SOZLESME v1.
// Models are centered on (0,0,0), base on y = 0. Dishes ~0.76-0.84 wide, stations <= 0.74 wide (x: [-0.37, +0.37]).
import * as THREE from 'three';
import { PALETTE, matte, metal, ceramic, glass, makeContactShadow, makeCanvasTexture } from '../palette.mjs';

export const CITY = 'br';

// Palette A + Sao Paulo Bixiga warm accents (no cold grey washes)
const BR_COLORS = {
  stoneHoney: 0xf3c47b,
  grout: 0xdeaa64,
  terracotta: 0xda5734,
  terracottaWarm: 0xce5b31,
  terracottaDeep: 0xa13f1b,
  woodWarm: 0xaf5426,
  woodLight: 0xc78d42,
  woodBoard: 0xb4743c,
  woodDark: 0x7b3b1c,
  copper: 0xe37932,
  brass: 0xd99e36,
  warmLight: 0xffd384,
  shadowBrown: 0x582619,
  cream: 0xfff3d6,
  plasterCream: 0xf6e9d2,
  inkDark: 0x351b19,
  emerald: 0x23855e,
  emeraldLight: 0x359e72,
  emeraldDeep: 0x186245,
  ochreGold: 0xe8a632,
  concreteWarm: 0xe8d8be,
  earthenwareDark: 0x2a2424,
  silverWarm: 0xd6cfc2,
  ironWarm: 0x3a322f,
};

const DISH_SPEC = {
  kind: 'food',
  cell: [256, 256],
  foot: [128, 128],
  density: 8,
  yawDeg: 35,
  pitchDeg: 40,
  paddingFrac: 0.09,
};

const STATION_SPEC = {
  kind: 'room_prop',
  cell: [112, 104],
  foot: [56, 92],
  density: 2,
  pitchDeg: 40,
  yawDeg: 0,
  paddingFrac: 0.08,
};

export const MODEL_SPECS = {
  room_br_bg: { kind: 'room_bg', cell: [750, 920], foot: [0, 0], density: 2 },
  station_br_1: { ...STATION_SPEC },
  station_br_2: { ...STATION_SPEC },
  station_br_3: { ...STATION_SPEC },
  station_br_4: { ...STATION_SPEC },
  station_br_5: { ...STATION_SPEC },
  station_br_6: { ...STATION_SPEC },
  food_br_1: { ...DISH_SPEC },
  food_br_2: { ...DISH_SPEC },
  food_br_3: { ...DISH_SPEC },
  food_br_4: { ...DISH_SPEC },
  food_br_5: { ...DISH_SPEC },
  food_br_6: { ...DISH_SPEC },
};

export const RECIPES = [
  {
    slot: 0,
    name: 'Pão de queijo',
    iconKey: 'food_pao_de_queijo',
    dishKey: 'dish.br.0',
    dishModel: 'food_br_1',
    equipKey: 'equip.br.0',
    equipModel: 'station_br_1',
    silhouette: 'hasır sepette yeşil-krem kareli peçete üstünde 6 kabarık peynir topu',
    palette: 'altın fildişi, kızarmış bal kahvesi, zümrüt yeşil, krem',
  },
  {
    slot: 1,
    name: 'Coxinha',
    iconKey: 'food_coxinha',
    dishKey: 'dish.br.1',
    dishModel: 'food_br_2',
    equipKey: 'equip.br.1',
    equipModel: 'station_br_2',
    silhouette: 'zümrüt kenarlı tabakta 3 sivri damla kroket, limon dilimi ve biber sosu',
    palette: 'altın amber, zümrüt yeşil, canlı yeşil misket limonu, kırmızı sos',
  },
  {
    slot: 2,
    name: 'Pastel de queijo',
    iconKey: 'food_pastel_de_queijo',
    dishKey: 'dish.br.2',
    dishModel: 'food_br_3',
    equipKey: 'equip.br.2',
    equipModel: 'station_br_3',
    silhouette: 'yeşil kâğıtlı tepside tırtıklı dikdörtgen kabarcıklı börek, erimiş peynir köşesi',
    palette: 'altın kızartma sarısı, zümrüt yeşil, krem peynir, kırmızı vinagrete',
  },
  {
    slot: 3,
    name: 'Tapioca com coco',
    iconKey: 'food_tapioca',
    dishKey: 'dish.br.3',
    dishModel: 'food_br_4',
    equipKey: 'equip.br.3',
    equipModel: 'station_br_4',
    silhouette: 'terakota tabakta kar beyazı yarım ay krep, hindistan cevizi ve karamel şeritleri',
    palette: 'kar beyazı, yanık terakota, altın karamel, canlı nane yeşili',
  },
  {
    slot: 4,
    name: 'Bauru',
    iconKey: 'food_bauru',
    dishKey: 'dish.br.4',
    dishModel: 'food_br_5',
    equipKey: 'equip.br.4',
    equipModel: 'station_br_5',
    silhouette: 'ahşap tahtada çapraz kesilmiş katmanlı iki yarım sandviç',
    palette: 'çıtır ekmek altın kahve, rozbif, erimiş sarı peynir, kırmızı domates, yeşil turşu',
  },
  {
    slot: 5,
    name: 'Feijoada',
    iconKey: 'food_feijoada',
    dishKey: 'dish.br.5',
    dishModel: 'food_br_6',
    equipKey: 'equip.br.5',
    equipModel: 'station_br_6',
    silhouette: 'ahşap tepside siyah toprak güveç, beyaz pilav tepeciği, yeşil couve ve portakal dilimleri',
    palette: 'parlak siyah toprak güveç, siyah fasulye, beyaz pilav, zümrüt lahana, parlak turuncu',
  },
];

// Keep reference so palette export contract stays verified even in headless Node validation
void makeCanvasTexture;

// ---------------------------------------------------------------- Geometry helpers
function put(g, mesh, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  mesh.position.set(x, y, z);
  if (rx) mesh.rotation.x += rx;
  if (ry) mesh.rotation.y += ry;
  if (rz) mesh.rotation.z += rz;
  g.add(mesh);
  return mesh;
}

const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
const cyl = (rt, rb, h, mat, seg = 24, hSeg = 1, open = false, tStart = 0, tLen = Math.PI * 2) =>
  new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, hSeg, open, tStart, tLen), mat);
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

function makePlate(g, { r = 0.4, h = 0.048, color = BR_COLORS.cream, rim = BR_COLORS.emerald } = {}) {
  put(g, cyl(r, r * 0.68, h, ceramic(color), 40), 0, h / 2);
  put(g, torus(r * 0.96, 0.017, ceramic(rim), 40), 0, h * 0.96);
  return h;
}

// ---------------------------------------------------------------- 6 DISTINCT 3D DISHES
function buildPaoDeQueijo() {
  const g = new THREE.Group();
  const cane = matte(BR_COLORS.woodLight, { roughness: 0.78 });
  const caneDark = matte(0x9a6528, { roughness: 0.82 });

  // Woven cane bread basket
  put(g, cyl(0.37, 0.27, 0.14, cane, 24), 0, 0.07);
  put(g, cyl(0.34, 0.25, 0.12, caneDark, 24), 0, 0.085);
  put(g, torus(0.365, 0.022, cane, 28), 0, 0.14);
  put(g, torus(0.315, 0.015, caneDark, 28), 0, 0.075);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    put(g, box(0.018, 0.12, 0.016, caneDark), Math.cos(a) * 0.32, 0.08, Math.sin(a) * 0.32, 0, -a, -0.35);
  }

  // Emerald-and-cream checkered napkin liner
  const napGreen = matte(0x228858, { roughness: 0.9 });
  const napCream = matte(BR_COLORS.cream, { roughness: 0.9 });
  put(g, cyl(0.33, 0.24, 0.03, napGreen, 20), 0, 0.13);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    put(g, box(0.16, 0.014, 0.14, i % 2 === 0 ? napGreen : napCream), Math.cos(a) * 0.31, 0.145, Math.sin(a) * 0.31, 0.22, -a, 0.15);
  }
  for (let r = -1; r <= 1; r++) {
    for (let c = -1; c <= 1; c++) {
      if ((r + c) % 2 === 0) {
        put(g, box(0.085, 0.015, 0.085, napCream), r * 0.11, 0.143, c * 0.11);
      }
    }
  }

  // 6 puffed round golden-ivory cheese buns (4 base + 2 top)
  const dough = matte(0xf2ca6e, { roughness: 0.64 });
  const crustTop = matte(0xd18b2e, { roughness: 0.56 });
  const speck = matte(0xb86d1c, { roughness: 0.7 });
  const buns = [
    [-0.14, 0.20, -0.11, 0.115],
    [0.14, 0.20, -0.11, 0.112],
    [-0.13, 0.20, 0.13, 0.115],
    [0.14, 0.20, 0.12, 0.11],
    [-0.07, 0.325, 0.01, 0.112],
    [0.09, 0.33, -0.01, 0.114],
  ];
  buns.forEach(([x, y, z, r], idx) => {
    const bun = new THREE.Group();
    put(bun, ball(r, dough, 1.06, 0.88, 1.02, 16), 0, 0);
    put(bun, ball(r * 0.76, crustTop, 1.05, 0.46, 0.98, 14), 0, r * 0.54);
    put(bun, ball(0.016, speck, 1.2, 0.6, 1), r * 0.3, r * 0.76, -r * 0.2);
    put(bun, ball(0.014, speck, 1, 0.6, 1.3), -r * 0.28, r * 0.72, r * 0.25);
    bun.position.set(x, y, z);
    bun.rotation.set((idx % 2 ? 0.08 : -0.06), idx * 0.7, (idx % 3 ? -0.05 : 0.07));
    g.add(bun);
  });

  return g;
}

function buildCoxinha() {
  const g = new THREE.Group();
  const top = makePlate(g, { r: 0.41, color: BR_COLORS.cream, rim: BR_COLORS.emerald });

  // Sculpted teardrop LatheGeometry for iconic Brazilian coxinha
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.068, 0.008),
    new THREE.Vector2(0.112, 0.055),
    new THREE.Vector2(0.115, 0.112),
    new THREE.Vector2(0.09, 0.175),
    new THREE.Vector2(0.05, 0.238),
    new THREE.Vector2(0.02, 0.285),
    new THREE.Vector2(0.0, 0.305),
  ];
  const latheGeo = new THREE.LatheGeometry(pts, 24);
  const crust = matte(0xce7a24, { roughness: 0.66 });
  const crustLight = matte(0xe2983a, { roughness: 0.62 });

  const makeTeardrop = (mat) => {
    const m = new THREE.Group();
    put(m, new THREE.Mesh(latheGeo, mat), 0, 0, 0);
    // Subtle breaded crumb nodules
    for (let k = 0; k < 5; k++) {
      const a = k * 1.25;
      put(m, ball(0.014, crustLight, 1.2, 0.8, 1), Math.cos(a) * 0.09, 0.1 + k * 0.015, Math.sin(a) * 0.09);
    }
    return m;
  };

  // Two standing upright, one tilted horizontally in front to read at any small size
  const c1 = makeTeardrop(crust);
  c1.position.set(-0.14, top, -0.08);
  c1.rotation.set(0.05, 0.2, -0.06);
  g.add(c1);

  const c2 = makeTeardrop(crustLight);
  c2.position.set(0.11, top, -0.1);
  c2.rotation.set(-0.08, -0.4, 0.08);
  g.add(c2);

  const c3 = makeTeardrop(crust);
  c3.position.set(-0.15, top + 0.108, 0.15);
  c3.rotation.set(0.15, 0.15, -1.36);
  g.add(c3);

  // Bright green lime wedge
  const limeRind = matte(0x3a8d28, { roughness: 0.55 });
  const limePulp = matte(0xbbe86a, { roughness: 0.4 });
  const lime = new THREE.Group();
  put(lime, cyl(0.075, 0.075, 0.045, limeRind, 14, 1, false, 0, Math.PI), 0, 0, 0, Math.PI / 2, Math.PI / 2, 0);
  put(lime, box(0.138, 0.04, 0.012, limePulp), 0, 0.02, 0);
  lime.position.set(0.21, top + 0.032, 0.13);
  lime.rotation.set(0.25, -0.45, 0.18);
  g.add(lime);

  // Tiny red pepper sauce ramekin
  put(g, cyl(0.078, 0.06, 0.052, ceramic(BR_COLORS.cream), 18), 0.23, top + 0.026, -0.06);
  put(g, cyl(0.065, 0.065, 0.008, matte(0xd92b22, { roughness: 0.2 }), 18), 0.23, top + 0.05, -0.06);

  return g;
}

function buildPastelDeQueijo() {
  const g = new THREE.Group();
  const trayWood = matte(BR_COLORS.woodWarm, { roughness: 0.72 });
  const paper = matte(0x228858, { roughness: 0.88 });

  // Green-lined rectangular street-fair tray
  put(g, box(0.84, 0.038, 0.58, trayWood), 0, 0.019);
  put(g, box(0.84, 0.032, 0.032, matte(BR_COLORS.woodLight)), 0, 0.05, 0.274);
  put(g, box(0.84, 0.032, 0.032, matte(BR_COLORS.woodLight)), 0, 0.05, -0.274);
  put(g, box(0.032, 0.032, 0.52, matte(BR_COLORS.woodLight)), 0.404, 0.05, 0);
  put(g, box(0.032, 0.032, 0.52, matte(BR_COLORS.woodLight)), -0.404, 0.05, 0);
  put(g, box(0.76, 0.014, 0.5, paper), 0, 0.044);

  // Large puffy blistered rectangular pastel pillow
  const pastry = matte(0xe4a63b, { roughness: 0.52 });
  const pastryRim = matte(0xce8a26, { roughness: 0.58 });
  const cheese = matte(0xfff6d6, { roughness: 0.25 });

  const pastel = new THREE.Group();
  // Crimped rectangular base flange
  put(pastel, box(0.64, 0.026, 0.36, pastryRim), 0, 0.014);
  for (let i = -6; i <= 6; i++) {
    put(pastel, box(0.022, 0.034, 0.032, pastry), i * 0.048, 0.02, 0.165);
    put(pastel, box(0.022, 0.034, 0.032, pastry), i * 0.048, 0.02, -0.165);
  }
  for (let j = -3; j <= 3; j++) {
    put(pastel, box(0.032, 0.034, 0.022, pastry), -0.305, 0.02, j * 0.045);
    put(pastel, box(0.032, 0.034, 0.022, pastry), 0.305, 0.02, j * 0.045);
  }
  // Puffy fried pillow body + blisters
  put(pastel, ball(0.24, pastry, 1.15, 0.42, 0.62, 18), -0.02, 0.072, 0);
  put(pastel, ball(0.055, pastry, 1.2, 0.55, 0.9, 12), -0.12, 0.145, -0.03);
  put(pastel, ball(0.045, pastryRim, 1.1, 0.6, 1.0, 10), 0.05, 0.15, 0.04);
  put(pastel, ball(0.036, pastry, 1.0, 0.65, 1.0, 10), -0.02, 0.142, 0.07);

  // Parted right corner revealing stretchy melted cheese
  put(pastel, ball(0.075, cheese, 1.1, 0.58, 0.85, 14), 0.21, 0.078, 0.04);
  put(pastel, box(0.11, 0.036, 0.065, cheese), 0.23, 0.052, 0.06, 0, -0.25, -0.2);

  pastel.position.set(-0.04, 0.052, 0.02);
  pastel.rotation.y = -0.12;
  g.add(pastel);

  // Tiny cup of vivid red-and-green vinagrete salsa
  put(g, cyl(0.076, 0.058, 0.068, ceramic(BR_COLORS.cream), 18), 0.28, 0.085, -0.15);
  put(g, cyl(0.064, 0.064, 0.01, matte(0xdfb895, { roughness: 0.3 }), 18), 0.28, 0.115, -0.15);
  const redBit = matte(0xdf2c22);
  const grnBit = matte(0x3d9e38);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05;
    put(g, box(0.024, 0.022, 0.024, k % 2 ? redBit : grnBit), 0.28 + Math.cos(a) * 0.028, 0.128, -0.15 + Math.sin(a) * 0.028, 0.2, a, 0.1);
  }

  return g;
}

function buildTapiocaComCoco() {
  const g = new THREE.Group();
  const top = makePlate(g, { r: 0.4, color: BR_COLORS.terracottaWarm, rim: BR_COLORS.terracottaDeep });

  const whiteCrepe = matte(0xfaf7f0, { roughness: 0.72 });
  const pearlWhite = matte(0xffffff, { roughness: 0.42 });
  const caramel = matte(0xe5a73b, { roughness: 0.22 });
  const mint = matte(0x2e9446, { roughness: 0.55 });

  // Folded half-moon cassava crepe
  const crepe = new THREE.Group();
  const halfDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.032, 28, 1, false, 0, Math.PI),
    whiteCrepe
  );
  put(crepe, halfDisc, 0, 0.016, 0, 0, -Math.PI / 2, 0);
  // Folded upper half-moon dome
  const upperHalf = new THREE.Mesh(
    new THREE.SphereGeometry(0.275, 22, 12, 0, Math.PI, 0, Math.PI / 2),
    whiteCrepe
  );
  upperHalf.scale.set(1, 0.38, 1);
  put(crepe, upperHalf, 0, 0.032, 0, 0, -Math.PI / 2, 0);

  // Subtle cassava pearl texture bumps along crest
  for (let i = 0; i < 8; i++) {
    const a = -1.2 + i * 0.34;
    put(crepe, ball(0.014, pearlWhite, 1.2, 0.6, 1), Math.cos(a) * 0.14, 0.118, Math.sin(a) * 0.14);
  }

  // Overflowing fluffy snow-white grated coconut along the straight open seam
  for (let i = -4; i <= 4; i++) {
    put(crepe, ball(0.042 + (Math.abs(i) % 2) * 0.01, pearlWhite, 1.1, 0.85, 0.9, 10), i * 0.05, 0.052, 0.055 + (i % 2) * 0.018);
  }
  for (let i = -3; i <= 3; i++) {
    put(crepe, box(0.038, 0.014, 0.016, pearlWhite), i * 0.06, 0.042, 0.11, 0.2, i * 0.5, 0.1);
  }

  // Glossy golden-caramel condensed milk drizzle ribbons
  for (let i = -2; i <= 2; i++) {
    put(crepe, box(0.16 - Math.abs(i) * 0.02, 0.012, 0.02, caramel), i * 0.065, 0.128, -0.05, 0.08, 0.42, 0);
    put(crepe, box(0.14 - Math.abs(i) * 0.015, 0.012, 0.018, caramel), i * 0.065 + 0.02, 0.13, -0.03, -0.05, -0.45, 0);
  }

  // Vivid green mint sprig crown
  put(crepe, ball(0.035, mint, 1.5, 0.25, 0.85, 10), 0.03, 0.145, -0.04, 0.2, 0.4, 0.2);
  put(crepe, ball(0.032, mint, 1.5, 0.25, 0.85, 10), -0.02, 0.145, -0.02, 0.2, -0.5, -0.2);

  crepe.position.set(0, top, 0.02);
  crepe.rotation.y = 0.25;
  g.add(crepe);

  return g;
}

function buildBauru() {
  const g = new THREE.Group();
  const board = matte(BR_COLORS.woodBoard, { roughness: 0.72 });
  const boardEdge = matte(BR_COLORS.woodDark, { roughness: 0.78 });

  // Rounded warm wood serving board
  put(g, cyl(0.37, 0.37, 0.042, board, 32), -0.03, 0.021, 0);
  put(g, torus(0.365, 0.012, boardEdge, 32), -0.03, 0.038, 0);
  put(g, box(0.16, 0.034, 0.11, board), 0.36, 0.018, 0.02);

  // Sao Paulo pao frances crusty oval sandwich cut diagonally & stacked slightly
  const crust = matte(0xd89a48, { roughness: 0.65 });
  const crumb = matte(0xf5e2b8, { roughness: 0.75 });
  const beef = matte(0x8a3929, { roughness: 0.65 });
  const cheese = matte(0xf7d046, { roughness: 0.28 });
  const tomato = matte(0xdf2c22, { roughness: 0.32 });
  const pickle = matte(0x3d8e3c, { roughness: 0.42 });

  const makeHalf = () => {
    const h = new THREE.Group();
    // Bottom bread half
    put(h, ball(0.15, crust, 1.15, 0.36, 0.85, 14), 0, 0.036, 0);
    put(h, box(0.24, 0.022, 0.16, crumb), 0, 0.056, 0);
    // Roast beef layer
    put(h, box(0.24, 0.036, 0.17, beef), 0, 0.084, 0.01);
    put(h, box(0.22, 0.024, 0.16, beef), 0.01, 0.106, -0.01);
    // Overflowing melted yellow cheese
    put(h, box(0.25, 0.022, 0.18, cheese), 0, 0.125, 0.015);
    put(h, ball(0.036, cheese, 1.2, 0.7, 0.9, 10), -0.07, 0.11, 0.095);
    put(h, ball(0.034, cheese, 1.1, 0.7, 0.9, 10), 0.06, 0.108, 0.095);
    // Bright-red tomato slices
    put(h, cyl(0.055, 0.055, 0.02, tomato, 16), -0.055, 0.145, 0.025);
    put(h, cyl(0.055, 0.055, 0.02, tomato, 16), 0.055, 0.145, 0.025);
    // Emerald pickle slices
    put(h, cyl(0.038, 0.038, 0.016, pickle, 14), -0.01, 0.16, 0.045);
    put(h, cyl(0.035, 0.035, 0.016, pickle, 14), 0.08, 0.158, 0.035);
    // Crusty top bread cap with score slash
    put(h, ball(0.155, crust, 1.15, 0.44, 0.86, 14), 0, 0.195, 0);
    put(h, box(0.16, 0.018, 0.032, crumb), 0, 0.248, 0.01, 0, 0.2, 0);
    return h;
  };

  const b1 = makeHalf();
  b1.position.set(-0.11, 0.04, 0.09);
  b1.rotation.set(0.04, 0.38, 0);
  g.add(b1);

  const b2 = makeHalf();
  b2.position.set(0.07, 0.13, -0.08);
  b2.rotation.set(0.18, -0.32, -0.14);
  g.add(b2);

  return g;
}

function buildFeijoada() {
  const g = new THREE.Group();
  const wood = matte(0x9a5c2e, { roughness: 0.74 });
  const woodRim = matte(BR_COLORS.woodDark, { roughness: 0.78 });

  // Warm wooden platter
  put(g, box(0.84, 0.036, 0.62, wood), 0, 0.018);
  put(g, box(0.86, 0.016, 0.64, woodRim), 0, 0.008);

  // Glossy black clay stew pot (panela de barro) on left-back
  const clayPot = ceramic(0x282324, { roughness: 0.28, metalness: 0.08 });
  const stew = matte(0x3b2420, { roughness: 0.35 });
  const bean = matte(0x241513, { roughness: 0.25 });
  const sausage = matte(0x8c3828, { roughness: 0.45 });

  const pot = new THREE.Group();
  put(pot, cyl(0.19, 0.15, 0.18, clayPot, 28), 0, 0.09);
  put(pot, torus(0.188, 0.016, clayPot, 28), 0, 0.18);
  put(pot, torus(0.04, 0.012, clayPot, 14), -0.19, 0.14, 0);
  put(pot, torus(0.04, 0.012, clayPot, 14), 0.19, 0.14, 0);
  put(pot, cyl(0.172, 0.172, 0.012, stew, 24), 0, 0.172);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    put(pot, ball(0.022, bean, 1.3, 0.7, 0.9, 8), Math.cos(a) * 0.08, 0.182, Math.sin(a) * 0.08);
  }
  put(pot, cyl(0.034, 0.034, 0.018, sausage, 12), -0.04, 0.184, 0.03, 0.2, 0.3, 0.1);
  put(pot, cyl(0.032, 0.032, 0.018, sausage, 12), 0.05, 0.184, -0.03, -0.15, 0.4, 0.2);
  pot.position.set(-0.17, 0.036, -0.06);
  g.add(pot);

  // Fluffy white rice mound
  const rice = matte(0xfaf7f2, { roughness: 0.65 });
  put(g, ball(0.125, rice, 1.05, 0.62, 1.0, 16), 0.19, 0.114, -0.1);
  put(g, ball(0.09, rice, 1.0, 0.7, 1.0, 12), 0.19, 0.155, -0.1);

  // Bright emerald shredded couve greens
  const couve = matte(0x2c8e46, { roughness: 0.6 });
  for (let k = 0; k < 8; k++) {
    const a = k * 0.85;
    put(g, box(0.085, 0.018, 0.028, couve), 0.2 + Math.cos(a) * 0.045, 0.065 + (k % 3) * 0.015, 0.12 + Math.sin(a) * 0.04, 0.15, a, 0.1);
  }

  // Golden toasted farofa mound
  const farofa = matte(0xe8be5e, { roughness: 0.85 });
  put(g, ball(0.09, farofa, 1.15, 0.58, 0.95, 14), -0.15, 0.064, 0.18);

  // 2 vivid bright-orange half-wheel slices
  const orangeSkin = matte(0xf48c1d, { roughness: 0.45 });
  const orangePulp = matte(0xffa733, { roughness: 0.35 });
  for (let i = 0; i < 2; i++) {
    const sl = new THREE.Group();
    put(sl, cyl(0.068, 0.068, 0.022, orangeSkin, 16, 1, false, 0, Math.PI), 0, 0, 0, Math.PI / 2, Math.PI / 2, 0);
    put(sl, cyl(0.056, 0.056, 0.024, orangePulp, 16, 1, false, 0, Math.PI), 0, 0, 0, Math.PI / 2, Math.PI / 2, 0);
    sl.position.set(0.02 + i * 0.08, 0.042, 0.19 - i * 0.02);
    sl.rotation.set(-0.35, 0.25 + i * 0.25, 0);
    g.add(sl);
  }

  return g;
}

// ---------------------------------------------------------------- 6 DISTINCT 3D EQUIPMENT STATIONS
// Strict bounding box rule:
// Counter base: x [-0.37, +0.37], y [0, 0.41], z [-0.16, +0.08].
// Upper equipment: x [-0.35, +0.35], y [0.41, 0.74], z [-0.15, +0.07].
const TOP = 0.41;

function stationBase({ panelColor = BR_COLORS.emerald, trimColor = BR_COLORS.terracottaWarm, topColor = BR_COLORS.plasterCream } = {}) {
  const g = new THREE.Group();
  put(g, box(0.70, 0.05, 0.22, matte(BR_COLORS.inkDark)), 0, 0.025, -0.04);
  put(g, box(0.72, 0.31, 0.22, matte(BR_COLORS.woodWarm)), 0, 0.205, -0.04);
  put(g, box(0.724, 0.02, 0.228, matte(PALETTE.stone)), 0, 0.058, -0.04);
  // Decorative Bixiga hydraulic tile front panel
  put(g, box(0.56, 0.20, 0.02, ceramic(panelColor)), 0, 0.205, 0.065);
  for (let k = -1; k <= 1; k++) {
    put(g, box(0.11, 0.11, 0.022, ceramic(BR_COLORS.ochreGold)), k * 0.16, 0.205, 0.066, 0, 0, Math.PI / 4);
    put(g, box(0.05, 0.05, 0.024, ceramic(BR_COLORS.cream)), k * 0.16, 0.205, 0.067);
  }
  for (const sx of [-0.33, 0.33]) {
    put(g, box(0.06, 0.31, 0.23, matte(trimColor)), sx, 0.205, -0.04);
  }
  // Top counter slab y: 0.36..0.41
  put(g, box(0.74, 0.05, 0.24, matte(topColor, { roughness: 0.55 })), 0, 0.385, -0.04);
  const cs = makeContactShadow(0.35, 0.075, 0.14);
  cs.position.z = -0.03;
  g.add(cs);
  return g;
}

function stationPaoDeQueijo() {
  const g = stationBase({ panelColor: BR_COLORS.emerald, trimColor: BR_COLORS.terracottaWarm });
  const terracotta = matte(BR_COLORS.terracottaWarm, { roughness: 0.72 });
  const brass = metal(BR_COLORS.brass);
  const iron = metal(BR_COLORS.ironWarm);

  // Padaria pastry deck oven on left
  put(g, box(0.36, 0.29, 0.20, terracotta), -0.14, TOP + 0.145, -0.05);
  put(g, box(0.38, 0.03, 0.22, matte(BR_COLORS.woodDark)), -0.14, TOP + 0.30, -0.05);
  // Glowing amber window + brass frame
  put(g, box(0.25, 0.13, 0.02, brass), -0.14, TOP + 0.16, 0.052);
  put(g, box(0.21, 0.095, 0.022, matte(PALETTE.light, { emissive: 0xffb340, emissiveIntensity: 0.4 })), -0.14, TOP + 0.16, 0.054);
  // Mini cheese buns baking inside window + brass handle + dial
  for (let i = -1; i <= 1; i++) {
    put(g, ball(0.026, matte(0xf2ca6e), 1, 0.8, 0.7, 10), -0.14 + i * 0.065, TOP + 0.135, 0.058);
  }
  put(g, box(0.18, 0.016, 0.024, iron), -0.14, TOP + 0.075, 0.058);
  put(g, cyl(0.022, 0.022, 0.018, brass, 12), -0.02, TOP + 0.25, 0.052, Math.PI / 2, 0, 0);

  // Aluminum sheet pan of puffed golden cheese buns on right
  put(g, box(0.23, 0.016, 0.17, metal(BR_COLORS.silverWarm)), 0.20, TOP + 0.008, -0.02);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      put(g, ball(0.028, matte(0xf2ca6e), 1, 0.88, 1, 10), 0.13 + c * 0.068, TOP + 0.036, -0.065 + r * 0.08);
    }
  }
  return g;
}

function stationCoxinha() {
  const g = stationBase({ panelColor: BR_COLORS.ochreGold, trimColor: BR_COLORS.emerald });
  const brass = metal(BR_COLORS.brass);
  const vitrineGlass = glass(0xfff1d2, 0.35);

  // Heated lanchonete display showcase (estufa)
  put(g, box(0.46, 0.035, 0.20, matte(BR_COLORS.terracottaWarm)), 0.04, TOP + 0.018, -0.04);
  // Brass corner posts & top frame
  for (const sx of [-0.18, 0.26]) {
    put(g, box(0.022, 0.28, 0.022, brass), sx, TOP + 0.16, -0.13);
    put(g, box(0.022, 0.25, 0.022, brass), sx, TOP + 0.145, 0.05);
  }
  put(g, box(0.46, 0.024, 0.18, brass), 0.04, TOP + 0.30, -0.04);

  // Two golden-lit shelf trays with teardrop coxinhas
  for (const sy of [TOP + 0.075, TOP + 0.185]) {
    put(g, box(0.40, 0.014, 0.15, metal(BR_COLORS.silverWarm)), 0.04, sy, -0.04);
    for (let i = 0; i < 4; i++) {
      put(g, cyl(0.006, 0.032, 0.068, matte(0xd68428), 12), -0.11 + i * 0.10, sy + 0.04, -0.04);
    }
  }
  // Slanted glass front panel + side panes
  put(g, box(0.42, 0.25, 0.01, vitrineGlass), 0.04, TOP + 0.16, 0.048, -0.12, 0, 0);
  put(g, box(0.01, 0.25, 0.16, vitrineGlass), -0.18, TOP + 0.16, -0.04);
  put(g, box(0.01, 0.25, 0.16, vitrineGlass), 0.26, TOP + 0.16, -0.04);

  // Red pimenta sauce bottle on left counter
  put(g, cyl(0.028, 0.032, 0.11, matte(0xd92b22), 14), -0.28, TOP + 0.055, -0.01);
  put(g, cyl(0.012, 0.016, 0.035, matte(BR_COLORS.cream), 10), -0.28, TOP + 0.125, -0.01);
  return g;
}

function stationPastel() {
  const g = stationBase({ panelColor: BR_COLORS.emerald, trimColor: BR_COLORS.ochreGold });
  const steel = metal(BR_COLORS.silverWarm);

  // Rectangular oil tacho fryer on left
  put(g, box(0.36, 0.14, 0.20, steel), -0.15, TOP + 0.07, -0.04);
  put(g, box(0.32, 0.015, 0.16, matte(0xe5a232, { roughness: 0.18 })), -0.15, TOP + 0.142, -0.04);
  // Two crisp pastel pillows frying in oil
  put(g, box(0.11, 0.028, 0.07, matte(0xe4a63b)), -0.21, TOP + 0.15, -0.04, 0, 0.18, 0.08);
  put(g, box(0.11, 0.028, 0.07, matte(0xd99228)), -0.08, TOP + 0.15, -0.03, 0, -0.15, -0.05);

  // Upright wire skimmer leaning against fryer
  put(g, torus(0.055, 0.008, steel, 16), -0.04, TOP + 0.21, -0.08, 0.3, 0, 0);
  put(g, cyl(0.008, 0.008, 0.22, matte(BR_COLORS.woodDark), 8), 0.02, TOP + 0.26, -0.08, 0, 0, -0.35);

  // Slanted stainless draining rack with golden stacked pastel pillows on right
  put(g, box(0.24, 0.02, 0.18, steel), 0.20, TOP + 0.03, -0.03, 0, 0, 0.18);
  put(g, box(0.02, 0.12, 0.16, steel), 0.31, TOP + 0.06, -0.03);
  for (let i = 0; i < 3; i++) {
    put(g, box(0.14, 0.034, 0.095, matte(0xe4a63b)), 0.20, TOP + 0.055 + i * 0.038, -0.03, 0, 0.08 * (i - 1), 0.12);
  }
  return g;
}

function stationTapioca() {
  const g = stationBase({ panelColor: BR_COLORS.terracottaWarm, trimColor: BR_COLORS.ochreGold });
  const iron = metal(BR_COLORS.ironWarm);
  const steel = metal(BR_COLORS.silverWarm);

  // Round flat cast-iron crepe griddle (frigideira) + snow-white cassava circle
  put(g, cyl(0.135, 0.135, 0.04, iron, 28), -0.15, TOP + 0.02, -0.04);
  put(g, box(0.12, 0.022, 0.028, matte(BR_COLORS.woodDark)), -0.29, TOP + 0.03, -0.04);
  put(g, cyl(0.115, 0.115, 0.012, matte(0xfaf7f0), 28), -0.15, TOP + 0.045, -0.04);
  // Wooden T-spreader (rodo) resting on edge
  put(g, box(0.09, 0.014, 0.016, matte(BR_COLORS.woodLight)), -0.12, TOP + 0.058, 0.0);
  put(g, cyl(0.006, 0.006, 0.13, matte(BR_COLORS.woodLight), 8), -0.12, TOP + 0.095, 0.0, 0.5, 0, 0);

  // Stainless flour sieve (peneira)
  put(g, cyl(0.085, 0.075, 0.07, steel, 20), 0.11, TOP + 0.035, -0.05);
  put(g, cyl(0.075, 0.075, 0.01, matte(0xfaf7f0), 18), 0.11, TOP + 0.06, -0.05);

  // White coconut bowl & golden-caramel squeeze bottle
  put(g, cyl(0.075, 0.055, 0.065, ceramic(BR_COLORS.terracottaWarm), 18), 0.25, TOP + 0.032, 0.01);
  put(g, ball(0.065, matte(0xffffff), 1, 0.55, 1, 12), 0.25, TOP + 0.072, 0.01);
  put(g, cyl(0.03, 0.034, 0.15, matte(0xe5a73b), 14), 0.26, TOP + 0.075, -0.09);
  put(g, cyl(0.004, 0.016, 0.045, matte(BR_COLORS.cream), 10), 0.26, TOP + 0.17, -0.09);
  return g;
}

function stationBauru() {
  const g = stationBase({ panelColor: BR_COLORS.emerald, trimColor: BR_COLORS.terracottaWarm });
  const iron = metal(BR_COLORS.ironWarm);
  const steel = metal(BR_COLORS.silverWarm);

  // Paulista flat-top chapa sandwich press grill on left
  put(g, box(0.36, 0.048, 0.20, iron), -0.15, TOP + 0.024, -0.04);
  // Two toasted Bauru sandwiches searing on the plate
  for (const sx of [-0.23, -0.08]) {
    put(g, box(0.11, 0.048, 0.085, matte(0xd89a48)), sx, TOP + 0.07, -0.03);
    put(g, box(0.112, 0.014, 0.088, matte(0xf7d046)), sx, TOP + 0.07, -0.03);
  }
  // Hinged upper press lid slightly raised
  put(g, box(0.32, 0.032, 0.17, steel), -0.15, TOP + 0.155, -0.06, -0.32, 0, 0);
  put(g, box(0.18, 0.024, 0.032, matte(BR_COLORS.woodDark)), -0.15, TOP + 0.135, 0.045);

  // Small stainless bain-marie melted cheese pot with ladle
  put(g, cyl(0.085, 0.075, 0.10, steel, 20), 0.14, TOP + 0.05, -0.05);
  put(g, cyl(0.075, 0.075, 0.01, matte(0xf7d046), 18), 0.14, TOP + 0.098, -0.05);
  put(g, cyl(0.007, 0.007, 0.14, steel, 8), 0.16, TOP + 0.145, -0.05, 0, 0, -0.32);

  // Crusty pao frances rolls in small side basket
  put(g, cyl(0.075, 0.06, 0.055, matte(BR_COLORS.woodLight), 14), 0.28, TOP + 0.028, 0.01);
  put(g, ball(0.042, matte(0xd89a48), 1.3, 0.7, 0.85, 10), 0.27, TOP + 0.068, 0.01, 0.2, 0.4, 0.2);
  put(g, ball(0.04, matte(0xe2a854), 1.3, 0.7, 0.85, 10), 0.29, TOP + 0.082, -0.02, -0.1, -0.3, -0.2);
  return g;
}

function stationFeijoada() {
  const g = stationBase({ panelColor: BR_COLORS.ochreGold, trimColor: BR_COLORS.terracottaDeep });
  const clayPot = ceramic(0x282324, { roughness: 0.28, metalness: 0.08 });
  const tile = ceramic(BR_COLORS.terracottaWarm);

  // Tiled stove burner base + heavy black clay feijoada cauldron
  put(g, box(0.32, 0.06, 0.20, tile), -0.14, TOP + 0.03, -0.04);
  put(g, cyl(0.125, 0.102, 0.16, clayPot, 24), -0.14, TOP + 0.14, -0.04);
  put(g, torus(0.125, 0.012, clayPot, 24), -0.14, TOP + 0.22, -0.04);
  put(g, cyl(0.114, 0.114, 0.01, matte(0x3b2420), 20), -0.14, TOP + 0.215, -0.04);
  // Clay lid tilted slightly ajar
  put(g, cyl(0.03, 0.118, 0.045, clayPot, 20), -0.17, TOP + 0.245, -0.06, 0.22, 0, 0.35);
  // Wooden spoon sticking out
  put(g, cyl(0.009, 0.009, 0.18, matte(BR_COLORS.woodLight), 8), -0.07, TOP + 0.255, -0.02, 0, 0, -0.45);

  // Copper farofa bowl
  put(g, cyl(0.085, 0.06, 0.07, metal(BR_COLORS.copper), 20), 0.17, TOP + 0.035, -0.05);
  put(g, ball(0.072, matte(0xe8be5e), 1, 0.55, 1, 12), 0.17, TOP + 0.072, -0.05);

  // Bright orange halves
  for (const [ox, oz] of [[0.27, 0.02], [0.30, -0.07]]) {
    put(g, ball(0.044, matte(0xf48c1d), 1, 0.85, 1, 12), ox, TOP + 0.036, oz);
    put(g, cyl(0.038, 0.038, 0.012, matte(0xffa733), 14), ox, TOP + 0.068, oz);
  }
  return g;
}

const BUILDERS = {
  food_br_1: buildPaoDeQueijo,
  food_br_2: buildCoxinha,
  food_br_3: buildPastelDeQueijo,
  food_br_4: buildTapiocaComCoco,
  food_br_5: buildBauru,
  food_br_6: buildFeijoada,
  station_br_1: stationPaoDeQueijo,
  station_br_2: stationCoxinha,
  station_br_3: stationPastel,
  station_br_4: stationTapioca,
  station_br_5: stationBauru,
  station_br_6: stationFeijoada,
};

export function createModel(modelId) {
  const fn = BUILDERS[modelId];
  if (!fn) throw new Error(`br: unknown model id ${modelId}`);
  const group = fn();
  group.name = modelId;
  return group;
}

// ---------------------------------------------------------------- Room background (750 x 920, 100% opaque 2D canvas)
const hexStr = (n) => '#' + n.toString(16).padStart(6, '0');
const rgbaStr = (n, a) => `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;

export function renderRoomBg(canvas, renderer) {
  void renderer;
  const W = canvas.width || 750;
  const H = canvas.height || 920;
  const ctx = canvas.getContext('2d');
  const stoneHex = hexStr(PALETTE.stone);
  const terraHex = hexStr(PALETTE.terracotta);
  const lightHex = hexStr(PALETTE.light);

  // 100% opaque warm base first — zero transparent pixels guaranteed
  ctx.fillStyle = '#F6E9D2';
  ctx.fillRect(0, 0, W, H);

  // ---- Back wall (y: 0..220): warm sunlit cream-ochre Bixiga plaster
  const wallGrad = ctx.createLinearGradient(0, 0, 0, 220);
  wallGrad.addColorStop(0, '#F8ECD6');
  wallGrad.addColorStop(1, '#EEDBB9');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, W, 220);

  // 3 classic Sao Paulo colonial arched wall panels at x = 125, 375, 625
  // Keep y: 50..95 clean & low-contrast behind recipe labels
  for (const cx of [125, 375, 625]) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - 82, 146);
    ctx.lineTo(cx - 82, 76);
    ctx.arc(cx, 76, 82, Math.PI, 0, false);
    ctx.lineTo(cx + 82, 146);
    ctx.closePath();
    ctx.fillStyle = '#F2E2C5';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#DEAA64';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - 72, 142);
    ctx.lineTo(cx - 72, 78);
    ctx.arc(cx, 78, 72, Math.PI, 0, false);
    ctx.lineTo(cx + 72, 142);
    ctx.closePath();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(175, 84, 38, 0.35)';
    ctx.stroke();
    ctx.restore();
  }

  // Terracotta-and-ochre molding cornice (y: 0..22), drawn after arches so arches tuck cleanly underneath
  ctx.fillStyle = terraHex;
  ctx.fillRect(0, 0, W, 11);
  ctx.fillStyle = '#E8A632';
  ctx.fillRect(0, 11, W, 6);
  ctx.fillStyle = '#AF5426';
  ctx.fillRect(0, 17, W, 3);
  ctx.fillStyle = 'rgba(88, 38, 25, 0.22)';
  ctx.fillRect(0, 20, W, 2);

  // Warm brass globe sconces at x = 250, 500, y = 44..72
  for (const sx of [250, 500]) {
    ctx.fillStyle = rgbaStr(PALETTE.light, 0.28);
    ctx.beginPath();
    ctx.arc(sx, 56, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#AF5426';
    ctx.fillRect(sx - 5, 42, 10, 6);
    ctx.fillStyle = '#E37932';
    ctx.fillRect(sx - 2, 48, 4, 8);
    ctx.fillStyle = lightHex;
    ctx.beginPath();
    ctx.arc(sx, 60, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFF3D6';
    ctx.beginPath();
    ctx.arc(sx - 2, 58, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dado rail (y: 148..152)
  ctx.fillStyle = '#AF5426';
  ctx.fillRect(0, 147, W, 5);

  // Emerald-jade & golden-ochre geometric ladrilho hidraulico wainscot (y: 152..214)
  ctx.fillStyle = '#FFF3D6';
  ctx.fillRect(0, 152, W, 62);
  const tileSize = 31;
  for (let tx = 0; tx < W; tx += tileSize) {
    for (let row = 0; row < 2; row++) {
      const ty = 152 + row * tileSize;
      const mx = tx + tileSize / 2;
      const my = ty + tileSize / 2;
      ctx.fillStyle = '#DEAA64';
      ctx.fillRect(tx, ty, tileSize, tileSize);
      ctx.fillStyle = (Math.floor(tx / tileSize) + row) % 2 === 0 ? '#23855E' : '#186245';
      ctx.fillRect(tx + 1, ty + 1, tileSize - 2, tileSize - 2);

      // Golden-ochre & cream diamond star motif
      ctx.fillStyle = '#E8A632';
      ctx.beginPath();
      ctx.moveTo(mx, ty + 3);
      ctx.lineTo(tx + tileSize - 3, my);
      ctx.lineTo(mx, ty + tileSize - 3);
      ctx.lineTo(tx + 3, my);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFF3D6';
      ctx.beginPath();
      ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#CE5B31';
      ctx.beginPath();
      ctx.arc(mx, my, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Warm stone baseboard (y: 214..220)
  ctx.fillStyle = terraHex;
  ctx.fillRect(0, 214, W, 6);

  // ---- Rear kitchen strip (y: 220..420): warm glazed cream & sage-emerald checkered tiles
  const kSize = 50;
  ctx.fillStyle = '#DEAA64';
  ctx.fillRect(0, 220, W, 200);
  for (let y = 220, r = 0; y < 420; y += kSize, r++) {
    for (let x = 0, c = 0; x < W; x += kSize, c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#F4E5C8' : '#CFE0CB';
      ctx.fillRect(x + 2, y + 2, kSize - 4, kSize - 4);
      ctx.fillStyle = 'rgba(255, 243, 214, 0.35)';
      ctx.fillRect(x + 4, y + 4, kSize - 8, 3);
    }
  }

  // ---- Service corridor (y: 420..530): warm cream-stone runner + hydraulic border bands
  const corrGrad = ctx.createLinearGradient(0, 420, 0, 530);
  corrGrad.addColorStop(0, '#F1DFC0');
  corrGrad.addColorStop(0.5, '#F5E7CE');
  corrGrad.addColorStop(1, '#EBD6B1');
  ctx.fillStyle = corrGrad;
  ctx.fillRect(0, 420, W, 110);

  for (let x = 0; x < W; x += 75) {
    ctx.fillStyle = 'rgba(207, 175, 130, 0.45)';
    ctx.fillRect(x, 426, 2, 98);
  }
  for (const by of [420, 522]) {
    for (let x = 0; x < W; x += 16) {
      ctx.fillStyle = (x / 16) % 2 === 0 ? '#23855E' : '#E8A632';
      ctx.fillRect(x, by, 16, 8);
    }
    ctx.fillStyle = '#AF5426';
    ctx.fillRect(0, by === 420 ? 428 : 520, W, 2);
  }

  // ---- Dining courtyard (y: 530..920): calm warm sunlit polished concrete slabs
  ctx.fillStyle = '#CFAF82';
  ctx.fillRect(0, 530, W, H - 530);
  const slabW = 75;
  const slabH = 78;
  for (let y = 530, r = 0; y < H; y += slabH, r++) {
    for (let x = 0, c = 0; x < W; x += slabW, c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#EBDCB8' : '#E3D2AC';
      ctx.fillRect(x + 1, y + 1, slabW - 2, Math.min(slabH, H - y) - 2);
    }
  }

  // Inlaid emerald-and-gold ladrilho hidraulico perimeter border (x: 64..686, y: 552..860)
  // Leaves all 4 table centers (164,546), (586,546), (164,800), (586,800) completely calm
  ctx.strokeStyle = '#23855E';
  ctx.lineWidth = 10;
  ctx.strokeRect(64, 552, 622, 308);
  ctx.strokeStyle = '#E8A632';
  ctx.lineWidth = 3;
  ctx.strokeRect(72, 560, 606, 292);
  ctx.strokeStyle = '#CE5B31';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(58, 558, 634, 304);

  for (const [rx, ry] of [[64, 552], [686, 552], [64, 860], [686, 860]]) {
    ctx.fillStyle = '#E8A632';
    ctx.beginPath();
    ctx.arc(rx, ry, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#23855E';
    ctx.beginPath();
    ctx.arc(rx, ry, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---- Side margin decorations ONLY in x < 54 and x > 696 (y: 560..840)
  for (const side of ['left', 'right']) {
    const px = side === 'left' ? 27 : W - 27;
    const dir = side === 'left' ? 1 : -1;
    for (const py of [595, 705, 815]) {
      // Warm shadow under terracotta planter
      ctx.fillStyle = 'rgba(88, 38, 25, 0.2)';
      ctx.beginPath();
      ctx.ellipse(px + 2 * dir, py + 15, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Terracotta planter
      ctx.fillStyle = '#CE5B31';
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#AF5426';
      ctx.beginPath();
      ctx.arc(px, py, 11, 0, Math.PI * 2);
      ctx.fill();

      // Tropical monstera / fern leaves staying strictly inside margin (< 54px from edge)
      const leaves = [
        [-0.9, '#186245'],
        [-0.3, '#23855E'],
        [0.4, '#359E72'],
        [1.0, '#23855E'],
      ];
      for (const [ang, col] of leaves) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(0, -10, 6, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#58B348';
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- Doorway threshold centered at x = 375 (x: 290..460, y: 864..920)
  const dx = 290;
  const dw = 170;
  const dy = 864;
  const dh = 56;
  ctx.fillStyle = '#CE5B31';
  ctx.fillRect(dx, dy, dw, dh);
  ctx.fillStyle = stoneHex;
  ctx.fillRect(dx + 6, dy + 6, dw - 12, dh - 6);
  ctx.fillStyle = '#23855E';
  ctx.fillRect(dx + 12, dy + 12, dw - 24, 8);
  ctx.fillStyle = '#E8A632';
  for (let tx = dx + 14; tx < dx + dw - 16; tx += 16) {
    ctx.fillRect(tx, dy + 13, 8, 6);
  }
  ctx.fillStyle = '#FFF3D6';
  ctx.fillRect(dx + 16, dy + 24, dw - 32, dh - 26);
  ctx.fillStyle = '#23855E';
  ctx.fillRect(dx + 22, dy + 36, dw - 44, 4);

  // ---- Subtle warm wall-base drop shadow & warm top-left sunlight gradient
  const shadowGrad = ctx.createLinearGradient(0, 220, 0, 248);
  shadowGrad.addColorStop(0, 'rgba(88, 38, 25, 0.18)');
  shadowGrad.addColorStop(1, 'rgba(88, 38, 25, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(0, 220, W, 28);

  const sunGrad = ctx.createRadialGradient(80, 60, 20, 140, 140, 620);
  sunGrad.addColorStop(0, rgbaStr(PALETTE.light, 0.16));
  sunGrad.addColorStop(1, rgbaStr(PALETTE.light, 0));
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, W, H);
}
