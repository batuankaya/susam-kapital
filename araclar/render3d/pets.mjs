// Procedural Three.js 0.187 animated companion pet rigs for Susam Kapital.
// Feet/paws rest cleanly on y = 0, facing +Z, total height ~0.34–0.44 units.
import * as THREE from 'three';
import { PALETTE, matte, metal } from './palette.mjs';

export const PET_IDS = ['pet_serce', 'pet_tekir', 'pet_marti'];

// ============================================================================
// SHARED EYE HELPER
// ============================================================================

/** Glossy ink button eye with tiny cream specular dot for lively Kenney-style charm. */
function createButtonEye(radius = 0.016) {
  const g = new THREE.Group();
  g.name = 'pet-eye'; // measured by page.html to verify the pet's front axis
  const iris = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 10, 8),
    new THREE.MeshStandardMaterial({
      color: PALETTE.text,
      roughness: 0.18,
      metalness: 0.05,
    })
  );
  g.add(iris);

  const glint = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.34, 6, 5),
    new THREE.MeshBasicMaterial({ color: PALETTE.white })
  );
  glint.position.set(radius * 0.3, radius * 0.38, radius * 0.78);
  g.add(glint);

  return g;
}

// ============================================================================
// PET 1: SERÇE ('pet_serce' — Istanbul Sparrow, Common)
// ============================================================================

function buildSerceRig() {
  const group = new THREE.Group();
  group.name = 'pet_serce';

  const hopRoot = new THREE.Group();
  group.add(hopRoot);

  const chestnutMat = matte(PALETTE.copper, { roughness: 0.82 });
  const crownMat = matte(PALETTE.wood, { roughness: 0.82 });
  const creamMat = matte(PALETTE.cream, { roughness: 0.85 });
  const chocoMat = matte(PALETTE.woodDark, { roughness: 0.84 });
  const beakMat = matte(PALETTE.cta, { roughness: 0.55 });
  const legMat = matte(PALETTE.sesameDark, { roughness: 0.72 });

  // Twin legs + 3-toed feet resting on y = 0
  const legs = [];
  for (const sx of [-1, 1]) {
    const legPivot = new THREE.Group();
    legPivot.position.set(sx * 0.042, 0.08, -0.008);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.008, 0.072, 8), legMat);
    shin.position.y = -0.036;
    legPivot.add(shin);

    // Front toes + back toe resting at y = -0.080 (world y = 0)
    for (const tz of [-0.014, 0, 0.014]) {
      const toe = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.009, 0.034), legMat);
      toe.position.set(tz * 0.45, -0.0755, 0.011);
      toe.rotation.y = tz * 14;
      legPivot.add(toe);
    }

    hopRoot.add(legPivot);
    legs.push(legPivot);
  }

  // Plump rounded body
  const bodyPivot = new THREE.Group();
  const baseBodyY = 0.162;
  bodyPivot.position.set(0, baseBodyY, 0);
  hopRoot.add(bodyPivot);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.104, 18, 14), chestnutMat);
  torso.scale.set(0.95, 0.9, 1.14);
  bodyPivot.add(torso);

  // Cream belly & chest bib
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.092, 16, 12), creamMat);
  belly.scale.set(0.88, 0.85, 0.96);
  belly.position.set(0, -0.016, 0.026);
  bodyPivot.add(belly);

  // Layered wings with darker chocolate wingtips
  const wings = [];
  for (const sx of [-1, 1]) {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(sx * 0.088, 0.022, 0.005);

    const wingMain = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), crownMat);
    wingMain.scale.set(0.36, 0.72, 1.15);
    wingMain.position.set(sx * 0.01, -0.015, -0.022);
    wingPivot.add(wingMain);

    const wingTip = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), chocoMat);
    wingTip.scale.set(0.3, 0.48, 0.95);
    wingTip.position.set(sx * 0.012, -0.028, -0.062);
    wingPivot.add(wingTip);

    bodyPivot.add(wingPivot);
    wings.push({ pivot: wingPivot, side: sx });
  }

  // Perky sparrow tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.015, -0.105);
  const tailFeather = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.018, 0.105), chocoMat);
  tailFeather.position.set(0, 0.018, -0.044);
  tailFeather.rotation.x = 0.42;
  tailPivot.add(tailFeather);
  bodyPivot.add(tailPivot);

  // Oversized cute head
  const headPivot = new THREE.Group();
  const baseHeadY = 0.072;
  headPivot.position.set(0, baseHeadY, 0.056);
  bodyPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.084, 18, 14), chestnutMat);
  head.scale.set(1.0, 0.96, 0.98);
  headPivot.add(head);

  const crown = new THREE.Mesh(
    new THREE.SphereGeometry(0.081, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    crownMat
  );
  crown.position.y = 0.005;
  headPivot.add(crown);

  // Cream cheeks + dark chocolate throat bib
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), creamMat);
    cheek.scale.set(0.6, 0.72, 0.78);
    cheek.position.set(sx * 0.056, -0.015, 0.046);
    headPivot.add(cheek);

    const eye = createButtonEye(0.0145);
    eye.position.set(sx * 0.052, 0.016, 0.064);
    eye.rotation.y = sx * 0.32;
    headPivot.add(eye);
  }

  const throatBib = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), chocoMat);
  throatBib.scale.set(0.9, 0.7, 0.65);
  throatBib.position.set(0, -0.048, 0.06);
  headPivot.add(throatBib);

  // Tiny cute tuft on top of head
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.036, 8), crownMat);
  tuft.position.set(0, 0.086, 0.005);
  tuft.rotation.x = -0.35;
  headPivot.add(tuft);

  // Tiny golden beak
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.044, 10), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.006, 0.095);
  headPivot.add(beak);

  function pose(clipName, phase01) {
    const t = phase01 * Math.PI * 2;
    if (clipName === 'follow') {
      // Two bouncy sparrow hops per seamless cycle; feet stay >= 0
      const hop = 0.5 * (1 - Math.cos(t * 2));
      hopRoot.position.y = hop * 0.085;
      bodyPivot.position.y = baseBodyY;
      bodyPivot.scale.set(1, 1, 1);
      bodyPivot.rotation.set(Math.sin(t * 2) * 0.14, 0, 0);

      for (const leg of legs) {
        leg.rotation.x = -hop * 0.48;
      }
      for (const w of wings) {
        w.pivot.rotation.z = w.side * (0.28 + hop * 0.55);
      }
      headPivot.position.y = baseHeadY;
      headPivot.rotation.set(-hop * 0.14, 0, Math.sin(t) * 0.08);
      tailPivot.rotation.x = Math.sin(t * 2) * 0.25;
      return;
    }

    // Idle: gentle breathing, head tilt, tail wag & tiny wing ruffle
    hopRoot.position.y = 0;
    const breath = Math.sin(t);
    bodyPivot.position.y = baseBodyY + breath * 0.004;
    bodyPivot.scale.set(1 + breath * 0.02, 1 - breath * 0.018, 1 + breath * 0.015);
    bodyPivot.rotation.set(0, 0, 0);

    for (const leg of legs) {
      leg.rotation.x = 0;
    }
    for (const w of wings) {
      w.pivot.rotation.z = w.side * (0.04 + Math.max(0, Math.sin(t + 0.6)) * 0.12);
    }
    headPivot.position.y = baseHeadY;
    headPivot.rotation.set(Math.sin(t) * 0.08, Math.sin(t * 0.5) * 0.14, Math.cos(t) * 0.1);
    tailPivot.rotation.x = Math.sin(t * 2) * 0.16;
  }

  return { group, pose };
}

// ============================================================================
// PET 2: TEKİR ('pet_tekir' — Istanbul Tabby Cat, Rare)
// ============================================================================

function buildTekirRig() {
  const group = new THREE.Group();
  group.name = 'pet_tekir';

  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  const orangeMat = matte(PALETTE.copper, { roughness: 0.84 });
  const stripeMat = matte(PALETTE.woodDark, { roughness: 0.84 });
  const creamMat = matte(PALETTE.white, { roughness: 0.86 });
  const innerEarMat = matte(PALETTE.terracotta, { roughness: 0.82 });
  const ciniMat = matte(PALETTE.cini, { roughness: 0.6 });
  const bellMat = metal(PALETTE.cta);

  // 4 short sturdy legs + cream paws resting at y = 0
  const legBaseY = 0.095;
  const legSpecs = [
    { key: 'fl', x: -0.052, z: 0.072, phase: 0 },
    { key: 'fr', x: 0.052, z: 0.072, phase: Math.PI },
    { key: 'bl', x: -0.054, z: -0.072, phase: Math.PI },
    { key: 'br', x: 0.054, z: -0.072, phase: 0 },
  ];
  const legs = [];

  for (const s of legSpecs) {
    const pivot = new THREE.Group();
    pivot.position.set(s.x, legBaseY, s.z);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.022, 0.076, 12), orangeMat);
    upper.position.y = -0.038;
    pivot.add(upper);

    // Cream paw bottom at -0.079 - 0.016 = -0.095 (world y = 0)
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), creamMat);
    paw.scale.set(1.0, 0.66, 1.2);
    paw.position.set(0, -0.079, 0.006);
    pivot.add(paw);

    bodyRoot.add(pivot);
    legs.push({ pivot, baseY: legBaseY, phase: s.phase });
  }

  // Chubby cozy torso
  const torsoPivot = new THREE.Group();
  const baseTorsoY = 0.155;
  torsoPivot.position.set(0, baseTorsoY, 0);
  bodyRoot.add(torsoPivot);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.098, 18, 14), orangeMat);
  torso.scale.set(0.95, 0.88, 1.32);
  torsoPivot.add(torso);

  // Cream belly patch
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.084, 14, 12), creamMat);
  belly.scale.set(0.84, 0.72, 1.16);
  belly.position.set(0, -0.022, 0.01);
  torsoPivot.add(belly);

  // 3 dark-copper tabby saddle stripes across back
  for (let i = -1; i <= 1; i++) {
    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.013, 8, 18, Math.PI * 0.92),
      stripeMat
    );
    stripe.rotation.z = -Math.PI * 0.46;
    stripe.rotation.y = Math.PI / 2;
    stripe.scale.set(0.92, 0.96, 1);
    stripe.position.set(0, 0.015, i * 0.044 - 0.01);
    torsoPivot.add(stripe);
  }

  // Tiny çini collar + golden bell around neck
  const collarGroup = new THREE.Group();
  collarGroup.position.set(0, 0.056, 0.084);
  collarGroup.rotation.x = 0.45;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.013, 8, 20), ciniMat);
  collar.rotation.x = Math.PI / 2;
  collarGroup.add(collar);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), bellMat);
  bell.position.set(0, -0.014, 0.068);
  collarGroup.add(bell);
  torsoPivot.add(collarGroup);

  // Curved upright fluffy tail with tabby bands and cream tip
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.032, -0.112);
  torsoPivot.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.055, -0.048),
    new THREE.Vector3(0, 0.135, -0.042),
    new THREE.Vector3(0, 0.18, -0.008),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 16, 0.022, 8, false), orangeMat);
  tailPivot.add(tailMesh);

  for (const tPos of [
    [0, 0.065, -0.047],
    [0, 0.125, -0.043],
  ]) {
    const band = new THREE.Mesh(new THREE.SphereGeometry(0.0245, 8, 6), stripeMat);
    band.scale.set(1, 0.65, 1);
    band.position.set(tPos[0], tPos[1], tPos[2]);
    tailPivot.add(band);
  }
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), creamMat);
  tailTip.position.set(0, 0.184, -0.005);
  tailPivot.add(tailTip);

  // Big expressive cat head
  const headPivot = new THREE.Group();
  const baseHeadY = 0.118;
  headPivot.position.set(0, baseHeadY, 0.105);
  torsoPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 18, 14), orangeMat);
  head.scale.set(1.06, 0.94, 0.96);
  headPivot.add(head);

  // Triangular ears with warm inner ear
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.066, 4), orangeMat);
    ear.position.set(sx * 0.062, 0.082, -0.006);
    ear.rotation.set(0.1, sx * 0.25, -sx * 0.34);
    headPivot.add(ear);

    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.042, 4), innerEarMat);
    inner.position.set(sx * 0.06, 0.078, 0.006);
    inner.rotation.set(0.14, sx * 0.25, -sx * 0.34);
    headPivot.add(inner);

    // Cream muzzle puff + expressive ink eyes
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), creamMat);
    muzzle.scale.set(1.05, 0.85, 0.9);
    muzzle.position.set(sx * 0.022, -0.026, 0.082);
    headPivot.add(muzzle);

    const eye = createButtonEye(0.0155);
    eye.position.set(sx * 0.042, 0.01, 0.082);
    eye.rotation.y = sx * 0.22;
    headPivot.add(eye);
  }

  // Forehead tabby stripes
  for (const fx of [-0.024, 0, 0.024]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.028, 0.016), stripeMat);
    bar.position.set(fx, 0.056, 0.072);
    bar.rotation.x = -0.52;
    headPivot.add(bar);
  }

  // Cute coral-copper triangle nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.014, 3), innerEarMat);
  nose.rotation.x = Math.PI / 2;
  nose.rotation.z = Math.PI;
  nose.position.set(0, -0.013, 0.098);
  headPivot.add(nose);

  function pose(clipName, phase01) {
    const t = phase01 * Math.PI * 2;
    if (clipName === 'follow') {
      // Playful brisk trot with alternating diagonal paws lifted cleanly above y = 0
      const bounce = 0.5 * (1 - Math.cos(t * 2));
      bodyRoot.position.y = bounce * 0.018;
      torsoPivot.position.y = baseTorsoY;
      torsoPivot.scale.set(1, 1, 1);
      torsoPivot.rotation.set(Math.sin(t * 2) * 0.05, 0, Math.sin(t) * 0.04);

      for (const l of legs) {
        const swing = Math.sin(t + l.phase);
        l.pivot.rotation.x = swing * 0.42;
        l.pivot.position.y = l.baseY + Math.max(0, swing) * 0.026;
      }

      headPivot.position.y = baseHeadY;
      headPivot.rotation.set(Math.sin(t * 2) * 0.08, Math.sin(t) * 0.06, -Math.sin(t) * 0.06);
      tailPivot.rotation.set(0.15, 0, Math.sin(t) * 0.36);
      return;
    }

    // Idle: gentle breathing, head tilt, S-curve tail swish
    bodyRoot.position.y = 0;
    const breath = Math.sin(t);
    torsoPivot.position.y = baseTorsoY + breath * 0.0035;
    torsoPivot.scale.set(1 + breath * 0.018, 1 - breath * 0.016, 1);
    torsoPivot.rotation.set(0, 0, 0);

    for (const l of legs) {
      l.pivot.rotation.x = 0;
      l.pivot.position.y = l.baseY;
    }
    headPivot.position.y = baseHeadY;
    headPivot.rotation.set(Math.sin(t) * 0.05, Math.sin(t) * 0.08, Math.cos(t) * 0.09);
    tailPivot.rotation.set(0, 0, Math.sin(t) * 0.28);
  }

  return { group, pose };
}

// ============================================================================
// PET 3: MARTI ('pet_marti' — Bosphorus Seagull, Epic)
// ============================================================================

function buildMartiRig() {
  const group = new THREE.Group();
  group.name = 'pet_marti';

  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  const whiteMat = matte(PALETTE.white, { roughness: 0.8 });
  const slateMat = matte(0x7d8a96, { roughness: 0.8 });
  const inkTipMat = matte(PALETTE.text, { roughness: 0.78 });
  const beakMat = matte(PALETTE.cta, { roughness: 0.48 });
  const spotMat = matte(PALETTE.terracotta, { roughness: 0.45 });
  const footMat = matte(PALETTE.cta, { roughness: 0.56 });
  const ciniMat = matte(PALETTE.cini, { roughness: 0.65 });

  // Twin golden legs + webbed feet resting on y = 0
  const legBaseY = 0.095;
  const legs = [];
  for (const sx of [-1, 1]) {
    const legPivot = new THREE.Group();
    legPivot.position.set(sx * 0.048, legBaseY, -0.005);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.01, 0.084, 8), footMat);
    shin.position.y = -0.042;
    legPivot.add(shin);

    // Webbed foot fan resting at y = -0.095 (world y = 0)
    const web = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.034, 0.011, 3),
      footMat
    );
    web.scale.set(1.05, 1, 1.18);
    web.position.set(0, -0.0895, 0.015);
    legPivot.add(web);

    bodyRoot.add(legPivot);
    legs.push({ pivot: legPivot, baseY: legBaseY, side: sx });
  }

  // Plump upright coastal gull body
  const bodyPivot = new THREE.Group();
  const baseBodyY = 0.178;
  bodyPivot.position.set(0, baseBodyY, -0.008);
  bodyRoot.add(bodyPivot);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.102, 18, 14), whiteMat);
  torso.scale.set(0.94, 0.94, 1.24);
  bodyPivot.add(torso);

  // Slate-gray wings with ink flight tips
  const wings = [];
  for (const sx of [-1, 1]) {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(sx * 0.086, 0.024, 0.012);

    const wingMain = new THREE.Mesh(new THREE.SphereGeometry(0.078, 14, 10), slateMat);
    wingMain.scale.set(0.32, 0.66, 1.32);
    wingMain.position.set(sx * 0.012, -0.018, -0.035);
    wingPivot.add(wingMain);

    const wingTip = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), inkTipMat);
    wingTip.scale.set(0.28, 0.44, 0.95);
    wingTip.position.set(sx * 0.014, -0.032, -0.098);
    wingPivot.add(wingTip);

    bodyPivot.add(wingPivot);
    wings.push({ pivot: wingPivot, side: sx });
  }

  // Tail fan
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.015, -0.116);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.018, 0.095), whiteMat);
  tail.position.set(0, 0.014, -0.038);
  tail.rotation.x = 0.25;
  tailPivot.add(tail);
  bodyPivot.add(tailPivot);

  // Turquoise çini bandana around neck with triangular bib & back knot
  const bandanaGroup = new THREE.Group();
  bandanaGroup.position.set(0, 0.076, 0.056);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.016, 8, 20), ciniMat);
  collar.rotation.x = Math.PI / 2 + 0.18;
  bandanaGroup.add(collar);

  const bib = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.068, 4), ciniMat);
  bib.rotation.x = Math.PI - 0.35;
  bib.rotation.y = Math.PI / 4;
  bib.scale.set(1.15, 1, 0.35);
  bib.position.set(0, -0.034, 0.064);
  bandanaGroup.add(bib);

  const knot = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.022, 0.028), ciniMat);
  knot.position.set(0, 0.008, -0.072);
  bandanaGroup.add(knot);
  bodyPivot.add(bandanaGroup);

  // Proud seagull head
  const headPivot = new THREE.Group();
  const baseHeadY = 0.14;
  headPivot.position.set(0, baseHeadY, 0.066);
  bodyPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.082, 18, 14), whiteMat);
  head.scale.set(0.98, 0.98, 1.04);
  headPivot.add(head);

  for (const sx of [-1, 1]) {
    const eye = createButtonEye(0.0145);
    eye.position.set(sx * 0.05, 0.016, 0.062);
    eye.rotation.y = sx * 0.32;
    headPivot.add(eye);
  }

  // Bright golden-orange beak + red gonys spot
  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.095, 10), beakMat);
  upperBeak.rotation.x = Math.PI / 2 + 0.08;
  upperBeak.scale.set(0.85, 1, 0.72);
  upperBeak.position.set(0, -0.002, 0.108);
  headPivot.add(upperBeak);

  const redSpot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), spotMat);
  redSpot.position.set(0, -0.013, 0.132);
  headPivot.add(redSpot);

  function pose(clipName, phase01) {
    const t = phase01 * Math.PI * 2;
    if (clipName === 'follow') {
      // Lively coastal waddle + flapping wings; webbed feet stay >= 0
      const stepBob = 0.5 * (1 - Math.cos(t * 2));
      bodyRoot.position.y = stepBob * 0.02;
      bodyPivot.position.y = baseBodyY;
      bodyPivot.rotation.set(0.06, 0, Math.sin(t) * 0.1);

      for (const l of legs) {
        const swing = Math.sin(t + (l.side < 0 ? 0 : Math.PI));
        l.pivot.rotation.x = swing * 0.38;
        l.pivot.position.y = l.baseY + Math.max(0, swing) * 0.026;
      }

      const flap = Math.sin(t * 2);
      for (const w of wings) {
        w.pivot.rotation.z = w.side * (0.42 + flap * 0.48);
      }

      headPivot.position.y = baseHeadY;
      headPivot.rotation.set(Math.sin(t * 2) * 0.14, 0, -Math.sin(t) * 0.08);
      tailPivot.rotation.x = Math.sin(t * 2) * 0.2;
      return;
    }

    // Idle: proud head-bob + tail tilt + gentle wing settle
    bodyRoot.position.y = 0;
    const bob = Math.sin(t);
    bodyPivot.position.y = baseBodyY + bob * 0.004;
    bodyPivot.rotation.set(0, 0, 0);

    for (const l of legs) {
      l.pivot.rotation.x = 0;
      l.pivot.position.y = l.baseY;
    }
    for (const w of wings) {
      w.pivot.rotation.z = w.side * (0.04 + Math.max(0, Math.cos(t)) * 0.08);
    }
    headPivot.position.y = baseHeadY + bob * 0.006;
    headPivot.rotation.set(bob * 0.12, Math.sin(t * 0.5) * 0.12, Math.cos(t) * 0.05);
    tailPivot.rotation.x = Math.cos(t) * 0.16;
  }

  return { group, pose };
}

// ============================================================================
// PUBLIC API
// ============================================================================

const RIG_BUILDERS = {
  pet_serce: buildSerceRig,
  pet_tekir: buildTekirRig,
  pet_marti: buildMartiRig,
};

/**
 * Create an animated companion pet rig resting on y = 0, facing +Z.
 * @param {string} petId One of PET_IDS ('pet_serce', 'pet_tekir', 'pet_marti')
 * @returns {{ group: THREE.Group, pose: (clipName: string, phase01: number) => void }}
 */
export function createPetRig(petId) {
  const build = RIG_BUILDERS[petId];
  if (!build) {
    throw new Error(`Unknown pet id: ${petId}`);
  }
  const rig = build();
  rig.pose('idle', 0);
  return rig;
}

/**
 * Create a static charmingly posed pet model for 256x256 collection icons.
 * @param {string} petId
 * @returns {THREE.Group}
 */
export function createPetIconModel(petId) {
  const rig = createPetRig(petId);
  rig.pose('idle', 0.22);
  return rig.group;
}
