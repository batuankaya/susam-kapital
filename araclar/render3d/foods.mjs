// Procedural Three.js 0.187 Wave-1 Türkiye dish models for Susam Kapital.
// Centered around (0, 0, 0), base resting on y = 0, diameter ~0.78–0.86, height ~0.28–0.45.
import * as THREE from 'three';
import { PALETTE, matte, metal, ceramic, makeCanvasTexture } from './palette.mjs';
import { isCityModelId, createCityModel } from './city_models/index.mjs';

export const FOOD_IDS = [
  'food_tr_1',
  'food_tr_2',
  'food_tr_3',
  'food_tr_4',
  'food_tr_5',
  'food_tr_6',
];

// ============================================================================
// SHARED HELPERS
// ============================================================================

/** Round ceramic plate with foot ring, subtle çini rim pattern, and raised lip. */
function createCeramicPlate({
  radius = 0.405,
  height = 0.068,
  baseColor = PALETTE.creamLight,
  rimColor = PALETTE.cini,
  accentColor = PALETTE.copper,
  ovalX = 1.0,
  ovalZ = 1.0,
} = {}) {
  const g = new THREE.Group();

  const foot = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.62, radius * 0.56, height * 0.32, 32),
    ceramic(PALETTE.creamDark)
  );
  foot.position.y = height * 0.16;
  foot.scale.set(ovalX, 1, ovalZ);
  g.add(foot);

  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 0.64, height * 0.78, 36),
    ceramic(baseColor)
  );
  bowl.position.y = height * 0.58;
  bowl.scale.set(ovalX, 1, ovalZ);
  g.add(bowl);

  const ciniHex = '#' + new THREE.Color(rimColor).getHexString();
  const baseHex = '#' + new THREE.Color(baseColor).getHexString();
  const accentHex = '#' + new THREE.Color(accentColor).getHexString();

  const plateTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);

    // Outer çini border ring
    ctx.strokeStyle = ciniHex;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.435, 0, Math.PI * 2);
    ctx.stroke();

    // Fine inner accent ring
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.375, 0, Math.PI * 2);
    ctx.stroke();

    // Scalloped çini petal dots along the rim
    const dots = 16;
    ctx.fillStyle = baseHex;
    for (let i = 0; i < dots; i++) {
      const a = (i / dots) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * w * 0.435, cy + Math.sin(a) * w * 0.435, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  const topDisc = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.96, 36),
    ceramic(0xffffff, { map: plateTex })
  );
  topDisc.rotation.x = -Math.PI / 2;
  topDisc.position.y = height * 0.985;
  topDisc.scale.set(ovalX, ovalZ, 1);
  g.add(topDisc);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.975, 0.018, 10, 36),
    ceramic(rimColor)
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = height * 0.96;
  rim.scale.set(ovalX, ovalZ, 1);
  g.add(rim);

  return g;
}

/** Hammered copper Turkish sini/dish with rolled rim and dual brass-copper handles. */
function createHammeredCopperDish({
  radius = 0.40,
  height = 0.072,
  ovalX = 1.0,
  ovalZ = 1.0,
} = {}) {
  const g = new THREE.Group();

  const copperTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#bc603a';
    ctx.fillRect(0, 0, w, h);
    // Subtle hammered dimples
    for (let y = 8; y < h; y += 18) {
      for (let x = 8; x < w; x += 18) {
        const jx = x + ((y * 7) % 9) - 4;
        const jy = y + ((x * 5) % 9) - 4;
        ctx.fillStyle = (x + y) % 36 === 0 ? 'rgba(235, 155, 110, 0.25)' : 'rgba(110, 48, 24, 0.22)';
        ctx.beginPath();
        ctx.arc(jx, jy, 6.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.96, radius * 0.72, height * 0.85, 36),
    metal(0xffffff, { map: copperTex, roughness: 0.34, metalness: 0.48 })
  );
  base.position.y = height * 0.425;
  base.scale.set(ovalX, 1, ovalZ);
  g.add(base);

  const innerBed = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.89, radius * 0.85, height * 0.22, 32),
    metal(PALETTE.copperDark, { roughness: 0.42, metalness: 0.45 })
  );
  innerBed.position.y = height * 0.74;
  innerBed.scale.set(ovalX, 1, ovalZ);
  g.add(innerBed);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.96, 0.022, 10, 36),
    metal(PALETTE.copperLight, { roughness: 0.3, metalness: 0.52 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = height * 0.92;
  rim.scale.set(ovalX, ovalZ, 1);
  g.add(rim);

  // Two small loop handles
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.044, 0.011, 8, 16, Math.PI),
      metal(PALETTE.brass, { roughness: 0.32, metalness: 0.55 })
    );
    handle.rotation.z = side * (Math.PI / 2);
    handle.rotation.x = Math.PI * 0.12;
    handle.position.set(side * (radius * ovalX + 0.012), height * 0.98, 0);
    g.add(handle);
  }

  return g;
}

/** Juicy sculpted citrus lemon wedge with rind, pith, and segmented pulp. */
function createLemonWedge(scale = 1.0) {
  const g = new THREE.Group();

  const rindMat = matte(PALETTE.lemon, { roughness: 0.52 });
  const pithMat = matte(PALETTE.creamLight, { roughness: 0.75 });
  const pulpMat = matte(0xf7dc59, { roughness: 0.34 });

  // Outer curved lemon rind quarter-hull
  const wedgeShape = new THREE.Shape();
  wedgeShape.moveTo(0, 0);
  wedgeShape.absarc(0, 0, 0.088, -Math.PI * 0.38, Math.PI * 0.38, false);
  wedgeShape.closePath();

  const extrude = new THREE.ExtrudeGeometry(wedgeShape, {
    depth: 0.068,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 14,
  });
  extrude.center();

  const outer = new THREE.Mesh(extrude, rindMat);
  g.add(outer);

  // Inner pulp faces on both sides
  for (const sz of [-1, 1]) {
    const pith = new THREE.Mesh(
      new THREE.CircleGeometry(0.072, 14, -Math.PI * 0.36, Math.PI * 0.72),
      pithMat
    );
    pith.position.set(-0.012, 0, sz * 0.046);
    if (sz < 0) pith.rotation.y = Math.PI;
    g.add(pith);

    const pulp = new THREE.Mesh(
      new THREE.CircleGeometry(0.06, 14, -Math.PI * 0.34, Math.PI * 0.68),
      pulpMat
    );
    pulp.position.set(-0.012, 0, sz * 0.0475);
    if (sz < 0) pulp.rotation.y = Math.PI;
    g.add(pulp);
  }

  g.scale.setScalar(scale);
  return g;
}

/** Crisp sculpted cluster of fresh green parsley leaves. */
function createParsleyCluster(count = 4, spread = 0.032, scale = 1.0) {
  const g = new THREE.Group();
  const leafColors = [PALETTE.parsley, PALETTE.pistachio, 0x4b8f42];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.3;
    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 8, 6),
      matte(leafColors[i % leafColors.length], { roughness: 0.65 })
    );
    leaf.scale.set(1.25, 0.36, 0.88);
    leaf.position.set(
      Math.cos(a) * spread * 0.55,
      0.01 + (i % 2) * 0.008,
      Math.sin(a) * spread * 0.55
    );
    leaf.rotation.set(0.28, -a, (i % 2 === 0 ? 1 : -1) * 0.25);
    g.add(leaf);
  }
  g.scale.setScalar(scale);
  return g;
}

// ============================================================================
// DISH 1: SİMİT ('food_tr_1')
// ============================================================================

function buildSimit() {
  const g = new THREE.Group();
  g.name = 'food_tr_1_simit';

  // Warm cream & çini rimmed ceramic plate
  const plate = createCeramicPlate({
    radius: 0.405,
    height: 0.072,
    baseColor: PALETTE.creamLight,
    rimColor: PALETTE.cini,
    accentColor: PALETTE.copper,
  });
  g.add(plate);

  // Tilted simit holder so the braided torus faces camera at an appetizing angle
  const simitGroup = new THREE.Group();
  simitGroup.position.set(0, 0.172, 0.01);
  simitGroup.rotation.x = 0.2; // tilted slightly forward toward camera
  simitGroup.rotation.z = -0.05;
  g.add(simitGroup);

  const crustMat = matte(0xc57428, { roughness: 0.72 });
  const crustHighlightMat = matte(0xd68937, { roughness: 0.68 });
  const seedMat = matte(PALETTE.creamLight, { roughness: 0.65 });

  const majorR = 0.205;
  const twistR = 0.036;
  const tubeR = 0.052;
  const twists = 7;
  const steps = 84;

  // Build two intertwined closed helical strands for authentic braided simit
  for (let s = 0; s < 2; s++) {
    const phase = s * Math.PI;
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const theta = t * Math.PI * 2;
      const phi = t * Math.PI * 2 * twists + phase;
      const rc = majorR + twistR * Math.cos(phi);
      const yc = twistR * Math.sin(phi);
      pts.push(new THREE.Vector3(rc * Math.cos(theta), yc, rc * Math.sin(theta)));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const strandGeo = new THREE.TubeGeometry(curve, 96, tubeR, 10, true);
    const strand = new THREE.Mesh(strandGeo, s === 0 ? crustMat : crustHighlightMat);
    simitGroup.add(strand);

    // Generously dust oval cream sesame seeds on the upper/outer crust of each strand
    const seedCount = 38;
    const seedGeo = new THREE.SphereGeometry(0.012, 7, 5);
    seedGeo.scale(1.65, 0.52, 0.85);
    for (let j = 0; j < seedCount; j++) {
      const t = (j + s * 0.42) / seedCount;
      const theta = t * Math.PI * 2;
      const phi = t * Math.PI * 2 * twists + phase;
      const rc = majorR + twistR * Math.cos(phi);
      const yc = twistR * Math.sin(phi);
      // Only place seeds on the top/outer visible crust
      const upBias = Math.sin(phi);
      if (upBias < -0.35) continue;

      const radialDir = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
      const normal = new THREE.Vector3(
        radialDir.x * 0.45 * ((j % 3) - 1),
        0.92,
        radialDir.z * 0.45 * ((j % 3) - 1)
      ).normalize();

      const seed = new THREE.Mesh(seedGeo, seedMat);
      seed.position
        .set(rc * Math.cos(theta), yc, rc * Math.sin(theta))
        .addScaledVector(normal, tubeR * 0.94);
      seed.rotation.set(0.25 * ((j % 2) ? 1 : -1), -theta + (j % 5) * 0.4, 0.15);
      simitGroup.add(seed);
    }
  }

  return g;
}

// ============================================================================
// DISH 2: MİDYE DOLMA ('food_tr_2')
// ============================================================================

function buildMidyeDolma() {
  const g = new THREE.Group();
  g.name = 'food_tr_2_midye';

  const dish = createHammeredCopperDish({ radius: 0.405, height: 0.072 });
  g.add(dish);

  const shellOuterMat = new THREE.MeshStandardMaterial({
    color: PALETTE.mussel,
    roughness: 0.24,
    metalness: 0.16,
  });
  const shellInnerMat = new THREE.MeshStandardMaterial({
    color: 0x3f4c63,
    roughness: 0.3,
    metalness: 0.12,
  });
  const riceMat = matte(0xd8a355, { roughness: 0.82 });
  const currantMat = matte(0x3b1f16, { roughness: 0.6 });

  const shellCount = 5;
  for (let i = 0; i < shellCount; i++) {
    const angle = (i / shellCount) * Math.PI * 2 + 0.28;
    const mussel = new THREE.Group();
    mussel.position.set(Math.cos(angle) * 0.215, 0.088, Math.sin(angle) * 0.215);
    mussel.rotation.y = -angle + Math.PI / 2;
    // Tilt each open mussel slightly toward the center lemon
    mussel.rotation.x = -0.28;

    // Tapered dark navy-charcoal half shell bowl
    const shellOuter = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), shellOuterMat);
    shellOuter.scale.set(0.76, 0.34, 1.24);
    shellOuter.position.y = -0.008;
    mussel.add(shellOuter);

    const shellLip = new THREE.Mesh(new THREE.SphereGeometry(0.104, 14, 10), shellInnerMat);
    shellLip.scale.set(0.72, 0.22, 1.16);
    shellLip.position.y = 0.004;
    mussel.add(shellLip);

    // Plump golden-spiced rice mound
    const rice = new THREE.Mesh(new THREE.SphereGeometry(0.086, 14, 10), riceMat);
    rice.scale.set(0.72, 0.46, 1.08);
    rice.position.set(0, 0.024, 0.008);
    mussel.add(rice);

    // Subtle rice grain texture bumps + dark currants & parsley specks
    for (let k = 0; k < 3; k++) {
      const speck = new THREE.Mesh(
        new THREE.SphereGeometry(0.011, 6, 5),
        k === 0 ? currantMat : matte(PALETTE.parsley)
      );
      speck.position.set((k - 1) * 0.024, 0.056 - Math.abs(k - 1) * 0.008, (k % 2 === 0 ? 1 : -1) * 0.025);
      mussel.add(speck);
    }

    g.add(mussel);
  }

  // Bright yellow quartered lemon wedge perched upright in the center
  const lemon = createLemonWedge(1.22);
  lemon.position.set(0, 0.165, 0);
  lemon.rotation.set(0.35, 0.55, -0.35);
  g.add(lemon);

  // Fresh parsley garnish tucked beside the lemon
  const parsley = createParsleyCluster(4, 0.04, 1.0);
  parsley.position.set(-0.04, 0.095, 0.055);
  g.add(parsley);

  return g;
}

// ============================================================================
// DISH 3: DÖNER DÜRÜM ('food_tr_3')
// ============================================================================

function buildDonerDurum() {
  const g = new THREE.Group();
  g.name = 'food_tr_3_durum';

  const plate = createCeramicPlate({
    radius: 0.405,
    height: 0.064,
    baseColor: PALETTE.creamLight,
    rimColor: PALETTE.wood,
    accentColor: PALETTE.cini,
    ovalX: 1.04,
    ovalZ: 0.94,
  });
  g.add(plate);

  // Toasted lavash texture with crisp grill stripes
  const lavashTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#e4bc82';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(156, 94, 42, 0.28)';
    for (let y = 10; y < h; y += 22) {
      ctx.fillRect(0, y, w, 6);
    }
  });

  // Çini-striped paper sleeve texture
  const sleeveTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#faf5ea';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#197d83';
    for (let x = 0; x < w; x += 24) {
      ctx.fillRect(x, 0, 10, h);
    }
    ctx.fillStyle = '#bc603a';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, h - 10, w, 10);
  });

  const lavashMat = matte(0xffffff, { map: lavashTex, roughness: 0.78 });
  const sleeveMat = matte(0xffffff, { map: sleeveTex, roughness: 0.72 });
  const meatMatA = matte(PALETTE.meat, { roughness: 0.66 });
  const meatMatB = matte(PALETTE.meatDark, { roughness: 0.62 });
  const tomatoMat = matte(PALETTE.tomato, { roughness: 0.35 });
  const sauceMat = matte(PALETTE.yogurt, { roughness: 0.24 });

  function makeWrapHalf(length = 0.36) {
    const w = new THREE.Group();

    // Plump oval lavash cylinder
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.082, length, 20),
      lavashMat
    );
    body.scale.set(1.08, 1, 0.88);
    w.add(body);

    // Lower paper sleeve wrapping bottom half
    const sleeveH = length * 0.54;
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.092, 0.087, sleeveH, 20),
      sleeveMat
    );
    sleeve.scale.set(1.09, 1, 0.9);
    sleeve.position.y = -length * 0.24;
    w.add(sleeve);

    // Crisp rim cuff at top of lavash opening
    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.084, 0.013, 8, 20),
      matte(0xd9a868, { roughness: 0.76 })
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(1.08, 0.88, 1);
    cuff.position.y = length * 0.49;
    w.add(cuff);

    // Stuffed open end fillings: dark roast meat, bright tomato slices, greens, creamy sauce
    const fillBaseY = length * 0.48;

    for (let m = 0; m < 5; m++) {
      const slice = new THREE.Mesh(
        new THREE.BoxGeometry(0.056, 0.048, 0.018),
        m % 2 === 0 ? meatMatA : meatMatB
      );
      const a = (m / 5) * Math.PI * 2;
      slice.position.set(Math.cos(a) * 0.028, fillBaseY + 0.016, Math.sin(a) * 0.022);
      slice.rotation.set(0.35, a, 0.22);
      w.add(slice);
    }

    // Two bright red tomato wedges peeking out
    for (const tx of [-0.035, 0.032]) {
      const tom = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.012, 12, 1, false, 0, Math.PI),
        tomatoMat
      );
      tom.rotation.set(Math.PI * 0.42, tx * 4, 0.3);
      tom.position.set(tx, fillBaseY + 0.024, 0.022);
      w.add(tom);
    }

    // Crisp lettuce/parsley greens
    const greens = createParsleyCluster(4, 0.036, 0.95);
    greens.position.set(-0.01, fillBaseY + 0.024, -0.018);
    w.add(greens);

    // Creamy yogurt/garlic sauce dollop & drizzle
    for (let d = 0; d < 3; d++) {
      const drop = new THREE.Mesh(
        new THREE.SphereGeometry(0.018 - d * 0.003, 8, 6),
        sauceMat
      );
      drop.scale.set(1.3, 0.65, 1.0);
      drop.position.set((d - 1) * 0.022, fillBaseY + 0.038, 0.008 * (d % 2 === 0 ? 1 : -1));
      w.add(drop);
    }

    return w;
  }

  // First wrap resting cleanly on the plate angled forward-right
  const wrap1 = makeWrapHalf(0.35);
  wrap1.position.set(-0.085, 0.18, 0.02);
  wrap1.rotation.set(Math.PI * 0.34, 0.22, -0.14);
  g.add(wrap1);

  // Second wrap leaning slightly higher beside & across it for rich 3D silhouette
  const wrap2 = makeWrapHalf(0.35);
  wrap2.position.set(0.095, 0.222, -0.01);
  wrap2.rotation.set(Math.PI * 0.29, -0.16, 0.12);
  g.add(wrap2);

  return g;
}

// ============================================================================
// DISH 4: LAHMACUN ('food_tr_4')
// ============================================================================

function buildLahmacun() {
  const g = new THREE.Group();
  g.name = 'food_tr_4_lahmacun';

  // Round warm wooden board with wood-grain texture
  const woodTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#9c6844';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(85, 48, 22, 0.25)';
    ctx.lineWidth = 4;
    for (let y = 10; y < h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(w * 0.5, y + ((y % 32) - 16) * 0.35, w, y);
      ctx.stroke();
    }
  });

  const boardMat = matte(0xffffff, { map: woodTex, roughness: 0.78 });
  const board = new THREE.Mesh(new THREE.CylinderGeometry(0.385, 0.37, 0.046, 36), boardMat);
  board.position.y = 0.023;
  g.add(board);

  // Short rustic board handle staying inside ~0.84 total diameter
  const handle = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.034, 0.11),
    matte(PALETTE.woodDark, { roughness: 0.8 })
  );
  handle.position.set(0, 0.02, -0.375);
  g.add(handle);

  // Crisp baked flatbread rim
  const doughCrust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.345, 0.352, 0.028, 36),
    matte(0xd99f59, { roughness: 0.78 })
  );
  doughCrust.scale.set(1.04, 1, 0.96);
  doughCrust.position.y = 0.058;
  g.add(doughCrust);

  const puffedRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.335, 0.021, 9, 36),
    matte(0xc7873f, { roughness: 0.74 })
  );
  puffedRim.rotation.x = Math.PI / 2;
  puffedRim.scale.set(1.04, 0.96, 1);
  puffedRim.position.y = 0.068;
  g.add(puffedRim);

  // Spiced tomato-meat topping spread (#A84428)
  const toppingTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#a84428';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const rx = (Math.sin(i * 73.1) * 0.5 + 0.5) * w;
      const ry = (Math.cos(i * 41.7) * 0.5 + 0.5) * h;
      ctx.fillStyle = i % 3 === 0 ? '#6e2817' : i % 3 === 1 ? '#c73b2b' : '#d46b3e';
      ctx.beginPath();
      ctx.arc(rx, ry, 3 + (i % 4), 0, Math.PI * 2);
      ctx.fill();
    }
  });

  const spread = new THREE.Mesh(
    new THREE.CircleGeometry(0.322, 32),
    matte(0xffffff, { map: toppingTex, roughness: 0.7 })
  );
  spread.rotation.x = -Math.PI / 2;
  spread.scale.set(1.04, 0.96, 1);
  spread.position.y = 0.074;
  g.add(spread);

  // Fresh green parsley clusters scattered artfully across the center
  const parsleyOffsets = [
    [-0.08, 0.092, 0.04],
    [0.05, 0.095, -0.06],
    [0.01, 0.098, 0.11],
    [-0.12, 0.09, -0.09],
  ];
  for (const [px, py, pz] of parsleyOffsets) {
    const cluster = createParsleyCluster(3, 0.036, 1.12);
    cluster.position.set(px, py, pz);
    g.add(cluster);
  }

  // Crisp white onion rings
  const ringMat = matte(PALETTE.yogurt, { roughness: 0.5 });
  const ringCoords = [
    [-0.03, 0.086, -0.01],
    [0.09, 0.088, 0.06],
    [-0.14, 0.086, 0.09],
    [0.02, 0.088, -0.14],
  ];
  for (const [rx, ry, rz] of ringCoords) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.0085, 7, 18), ringMat);
    ring.rotation.x = Math.PI / 2 + 0.08;
    ring.position.set(rx, ry, rz);
    g.add(ring);
  }

  // Bright yellow lemon wedge perched prominently on the right side
  const lemon = createLemonWedge(1.38);
  lemon.position.set(0.21, 0.165, 0.12);
  lemon.rotation.set(0.45, -0.6, 0.25);
  g.add(lemon);

  return g;
}

// ============================================================================
// DISH 5: BAKLAVA ('food_tr_5')
// ============================================================================

function buildBaklava() {
  const g = new THREE.Group();
  g.name = 'food_tr_5_baklava';

  // Brass/gold scalloped serving tray
  const trayBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.39, 0.34, 0.044, 36),
    metal(PALETTE.brass, { roughness: 0.34, metalness: 0.56 })
  );
  trayBase.position.y = 0.022;
  g.add(trayBase);

  const trayInlay = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 0.012, 32),
    metal(PALETTE.gold, { roughness: 0.3, metalness: 0.52 })
  );
  trayInlay.position.y = 0.044;
  g.add(trayInlay);

  // Scalloped brass beads around the tray perimeter
  const scallopCount = 20;
  const beadGeo = new THREE.SphereGeometry(0.032, 10, 8);
  beadGeo.scale(1.15, 0.55, 1.15);
  const beadMat = metal(PALETTE.gold, { roughness: 0.28, metalness: 0.58 });
  for (let i = 0; i < scallopCount; i++) {
    const a = (i / scallopCount) * Math.PI * 2;
    const bead = new THREE.Mesh(beadGeo, beadMat);
    bead.position.set(Math.cos(a) * 0.382, 0.042, Math.sin(a) * 0.382);
    g.add(bead);
  }

  // Layered phyllo pastry side texture + honey-glazed golden top
  const filoSideTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d78f2c';
    ctx.fillRect(0, 0, w, h);
    // Crisp horizontal phyllo sheets
    for (let y = 0; y < h; y += 9) {
      ctx.fillStyle = y % 18 === 0 ? '#f2bd58' : '#b86c1c';
      ctx.fillRect(0, y, w, 4);
    }
    // Rich emerald pistachio filling band across center
    ctx.fillStyle = '#5a9441';
    ctx.fillRect(0, h * 0.44, w, h * 0.16);
    ctx.fillStyle = '#75b557';
    for (let x = 4; x < w; x += 12) {
      ctx.fillRect(x, h * 0.47, 6, h * 0.08);
    }
  });

  const sideMat = matte(0xffffff, { map: filoSideTex, roughness: 0.52 });
  const topMat = new THREE.MeshStandardMaterial({
    color: 0xe6a132,
    roughness: 0.25,
    metalness: 0.08,
  });
  const pistachioMat = matte(PALETTE.pistachio, { roughness: 0.78 });
  const pistachioBrightMat = matte(0x88c765, { roughness: 0.72 });

  // Diamond prism geometry for each baklava piece
  const diamondShape = new THREE.Shape();
  diamondShape.moveTo(0, 0.135);
  diamondShape.lineTo(0.115, 0);
  diamondShape.lineTo(0, -0.135);
  diamondShape.lineTo(-0.115, 0);
  diamondShape.closePath();

  const pieceGeo = new THREE.ExtrudeGeometry(diamondShape, {
    depth: 0.155,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  pieceGeo.rotateX(-Math.PI / 2);

  // 4 neat baklava diamonds arranged symmetrically in the tray
  const positions = [
    [-0.125, 0.058, -0.095, 0.12],
    [0.125, 0.058, -0.095, -0.12],
    [-0.125, 0.058, 0.105, -0.1],
    [0.125, 0.058, 0.105, 0.1],
  ];

  for (const [px, py, pz, ry] of positions) {
    const piece = new THREE.Group();
    piece.position.set(px, py, pz);
    piece.rotation.y = ry;

    const pastry = new THREE.Mesh(pieceGeo, [topMat, sideMat]);
    piece.add(pastry);

    // Emerald pistachio crumble mound crowning each baklava
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), pistachioMat);
    mound.scale.set(1.1, 0.75, 1.25);
    mound.position.set(0, 0.184, 0);
    piece.add(mound);

    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2 + 0.4;
      const crumb = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 7, 5),
        c % 2 === 0 ? pistachioBrightMat : pistachioMat
      );
      crumb.position.set(Math.cos(a) * 0.032, 0.212, Math.sin(a) * 0.036);
      piece.add(crumb);
    }

    g.add(piece);
  }

  return g;
}

// ============================================================================
// DISH 6: İSKENDER KEBAP ('food_tr_6')
// ============================================================================

function buildIskenderKebap() {
  const g = new THREE.Group();
  g.name = 'food_tr_6_iskender';

  // Shallow hammered copper oval dish
  const dish = createHammeredCopperDish({
    radius: 0.39,
    height: 0.072,
    ovalX: 1.07,
    ovalZ: 0.93,
  });
  g.add(dish);

  // Diced golden pita bread cubes base peeking around edges
  const pitaMat = matte(0xdeb068, { roughness: 0.8 });
  const pitaRing = 10;
  for (let i = 0; i < pitaRing; i++) {
    const a = (i / pitaRing) * Math.PI * 2 + 0.2;
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.045, 0.072), pitaMat);
    cube.position.set(Math.cos(a) * 0.21, 0.088, Math.sin(a) * 0.18);
    cube.rotation.set(0.15 * ((i % 2) ? 1 : -1), a * 1.3, 0.1);
    g.add(cube);
  }

  // Glossy tomato-sauce glazed döner meat ribbons layered across center
  const meatGlazedMat = new THREE.MeshStandardMaterial({
    color: PALETTE.meat,
    roughness: 0.32,
    metalness: 0.06,
  });
  const meatDarkMat = new THREE.MeshStandardMaterial({
    color: PALETTE.meatDark,
    roughness: 0.35,
    metalness: 0.06,
  });
  const sauceGlossMat = new THREE.MeshStandardMaterial({
    color: PALETTE.tomato,
    roughness: 0.18,
    metalness: 0.05,
  });
  const butterSheenMat = new THREE.MeshStandardMaterial({
    color: PALETTE.gold,
    roughness: 0.18,
    metalness: 0.12,
  });

  // Layered döner slices tilted artfully
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3) - 1;
    const col = (i % 3) - 1;
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.125, 0.022, 0.082),
      i % 2 === 0 ? meatGlazedMat : meatDarkMat
    );
    ribbon.position.set(
      col * 0.075 - 0.02,
      0.132 + (1 - Math.abs(col)) * 0.028 + (i % 2) * 0.012,
      row * 0.062
    );
    ribbon.rotation.set(0.32 + row * 0.12, 0.22 * col, -0.18 + col * 0.15);
    g.add(ribbon);
  }

  // Rich glossy red tomato sauce pools + drizzle ribbons over meat
  const saucePool = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 10), sauceGlossMat);
  saucePool.scale.set(1.2, 0.24, 0.92);
  saucePool.position.set(-0.02, 0.165, 0);
  g.add(saucePool);

  for (let b = 0; b < 3; b++) {
    const butterPat = new THREE.Mesh(new THREE.SphereGeometry(0.032 - b * 0.005, 10, 8), butterSheenMat);
    butterPat.scale.set(1.2, 0.45, 1.0);
    butterPat.position.set(-0.05 + b * 0.045, 0.194 - b * 0.006, (b - 1) * 0.03);
    g.add(butterPat);
  }

  // Plump bright white dollop of strained yogurt (#FAF7F0) on the left side
  const yogurtMat = matte(PALETTE.yogurt, { roughness: 0.44 });
  const yogurtBase = new THREE.Mesh(new THREE.SphereGeometry(0.108, 16, 12), yogurtMat);
  yogurtBase.scale.set(1.05, 0.78, 1.05);
  yogurtBase.position.set(-0.22, 0.145, 0.06);
  g.add(yogurtBase);

  const yogurtPeak = new THREE.Mesh(new THREE.ConeGeometry(0.066, 0.115, 14), yogurtMat);
  yogurtPeak.position.set(-0.22, 0.242, 0.06);
  yogurtPeak.rotation.z = 0.14;
  g.add(yogurtPeak);

  // Glossy charred green sweet pepper (sivri biber) on the right side
  const pepperCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.22, 0.125, -0.12),
    new THREE.Vector3(0.27, 0.165, -0.02),
    new THREE.Vector3(0.24, 0.185, 0.09),
    new THREE.Vector3(0.17, 0.145, 0.16),
  ]);
  const pepperMat = new THREE.MeshStandardMaterial({
    color: PALETTE.parsley,
    roughness: 0.28,
    metalness: 0.05,
  });
  const pepper = new THREE.Mesh(new THREE.TubeGeometry(pepperCurve, 16, 0.028, 8, false), pepperMat);
  g.add(pepper);

  // Subtle dark char blisters on the roasted pepper
  const charMat = matte(PALETTE.inkDark, { roughness: 0.55 });
  for (const [cx, cy, cz] of [
    [0.268, 0.182, 0.0],
    [0.245, 0.198, 0.075],
  ]) {
    const blister = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), charMat);
    blister.scale.set(1.2, 0.5, 1.4);
    blister.position.set(cx, cy, cz);
    g.add(blister);
  }

  // Roasted tomato wedge nestled beside the pepper
  const roastTomato = new THREE.Mesh(
    new THREE.SphereGeometry(0.068, 12, 10, 0, Math.PI),
    sauceGlossMat
  );
  roastTomato.rotation.set(-0.4, 0.8, 0.2);
  roastTomato.position.set(0.15, 0.132, 0.165);
  g.add(roastTomato);

  return g;
}

// ============================================================================
// PUBLIC FACTORY
// ============================================================================

const BUILDERS = {
  food_tr_1: buildSimit,
  food_tr_2: buildMidyeDolma,
  food_tr_3: buildDonerDurum,
  food_tr_4: buildLahmacun,
  food_tr_5: buildBaklava,
  food_tr_6: buildIskenderKebap,
};

/**
 * Create a procedural 3D dish model centered around (0, 0, 0) with base at y = 0.
 * @param {string} id One of FOOD_IDS ('food_tr_1' .. 'food_tr_6')
 * @returns {THREE.Group}
 */
export function createFoodModel(id) {
  // Wave 2: food_<jp|us|de|es|br>_N routes to city_models (TR builders above stay untouched).
  if (isCityModelId(id)) return createCityModel(id);
  const build = BUILDERS[id];
  if (!build) {
    throw new Error(`Unknown food model id: ${id}`);
  }
  return build();
}
