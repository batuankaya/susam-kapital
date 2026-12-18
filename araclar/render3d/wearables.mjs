// 3D wearable models (hats, aprons, shoes) + role props (tray, cooking utensil)
// + custom colormap painter & role appearance helpers for Kenney Mini Characters 2.0.
// Shared between animated character/layer atlases AND 256x256 collection icons.
import * as THREE from 'three';
import { PALETTE, matte, metal, ceramic, makeCanvasTexture } from './palette.mjs';

/**
 * Create a custom colormap CanvasTexture cloned from Kenney's colormap.png.
 * Swatches in Kenney colormap.png are an 8x4 grid (each swatch split into left/right subtle gradient).
 * We recolor only specified swatch boxes (in 16x16 grid coordinates or pixel rects)
 * so skin/eyes/hair stay natural while vests/jackets/stripes are uniquely painted.
 */
export function makeCustomColormap(baseImage, paintFn) {
  const w = baseImage.width || 512;
  const h = baseImage.height || 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(baseImage, 0, 0, w, h);
  paintFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // GLB embedded textures use flipY = false!
  tex.needsUpdate = true;
  return tex;
}

function fillSwatch(ctx, w, h, gx0, gy0, gx1, gy1, colorA, colorB = colorA) {
  // Note: Three.js UV with flipY=false has v=0 at top of image, v=1 at bottom.
  const x = (gx0 / 16) * w;
  const y = (gy0 / 16) * h;
  const sw = ((gx1 - gx0) / 16) * w;
  const sh = ((gy1 - gy0) / 16) * h;
  const grad = ctx.createLinearGradient(x, y, x, y + sh);
  grad.addColorStop(0, colorA);
  grad.addColorStop(1, colorB);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, sw, sh);
}

/** Paint role-specific body colormap copy in Warm Palette A (never overwrites skin/face!). */
export function buildRoleBodyTexture(baseImage, preset, _palette) {
  return makeCustomColormap(baseImage, (ctx, w, h) => {
    if (preset === 'waiter') {
      // character-male-d body UVs:
      // vest #008C91, pants #203555 (suit swatch col 6..7), shirt #FFF3D6, tie/sash accent #FFB51B
      fillSwatch(ctx, w, h, 6, 12, 8, 16, '#008c91', '#006d68');
      fillSwatch(ctx, w, h, 0, 4, 2, 8, '#203555', '#16263d');
      fillSwatch(ctx, w, h, 14, 12, 16, 16, '#fff3d6', '#e8d6b4');
      fillSwatch(ctx, w, h, 14, 8, 16, 12, '#ffb51b', '#d48e0e');
    } else if (preset === 'chef') {
      // character-male-f body UVs:
      // crisp #FFFDF0 chef jacket, #4A4F66 kitchen trousers, #DD402B fular/belt accent
      fillSwatch(ctx, w, h, 8, 8, 10, 12, '#fffdf0', '#f0dec0');
      fillSwatch(ctx, w, h, 0, 12, 2, 16, '#4a4f66', '#363a4d');
      fillSwatch(ctx, w, h, 2, 12, 4, 16, '#4a4f66', '#363a4d');
      fillSwatch(ctx, w, h, 4, 12, 6, 16, '#dd402b', '#b33020');
    } else if (preset === 'offerer') {
      // character-male-d body UVs:
      // #6A2E7A purple vest with #FFF3D6 / #3D1A4A pinstripes + #FFF3D6 shirt + #FFB51B tie
      const x = (6 / 16) * w;
      const y = (12 / 16) * h;
      const sw = (2 / 16) * w;
      const sh = (4 / 16) * h;
      ctx.fillStyle = '#6a2e7a';
      ctx.fillRect(x, y, sw, sh);
      const stripeCount = 8;
      const step = sw / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#fff3d6' : '#3d1a4a';
        ctx.fillRect(x + i * step, y, step * 0.36, sh);
      }
      fillSwatch(ctx, w, h, 14, 12, 16, 16, '#fff3d6', '#e8d6b4');
      fillSwatch(ctx, w, h, 14, 8, 16, 12, '#ffb51b', '#d48e0e');
    } else if (preset === 'customer_1' || preset === 'customer') {
      // character-female-b: #DF5742 coral top + #5B2E52 plum bottom
      fillSwatch(ctx, w, h, 4, 4, 6, 8, '#5b2e52', '#42203c');
      fillSwatch(ctx, w, h, 0, 12, 2, 16, '#df5742', '#b8412f');
    } else if (preset === 'customer_2') {
      // character-male-a: #E8A524 saffron top + #2E6E3E leaf-green bottom
      fillSwatch(ctx, w, h, 8, 8, 10, 12, '#e8a524', '#c48516');
      fillSwatch(ctx, w, h, 0, 4, 2, 8, '#2e6e3e', '#204f2c');
    } else if (preset === 'customer_3') {
      // character-female-f fallback
      fillSwatch(ctx, w, h, 0, 4, 2, 8, '#365c6e', '#264352');
      fillSwatch(ctx, w, h, 10, 8, 12, 12, '#ffb51b', '#d48e0e');
    }
  });
}

/**
 * Paint ONLY skin & hair swatches for head meshes, NEVER touching eye/face swatches ([6,12] / [14,12]).
 */
export function buildRoleHeadTexture(baseImage, preset) {
  return makeCustomColormap(baseImage, (ctx, w, h) => {
    if (preset === 'waiter') {
      fillSwatch(ctx, w, h, 4, 8, 6, 12, '#eab282', '#d69b6c');
      fillSwatch(ctx, w, h, 0, 8, 2, 12, '#4a2b1d', '#351d12');
    } else if (preset === 'chef') {
      fillSwatch(ctx, w, h, 0, 8, 2, 12, '#e8ae7c', '#d49867');
      fillSwatch(ctx, w, h, 4, 8, 6, 12, '#e8ae7c', '#d49867');
    } else if (preset === 'offerer') {
      fillSwatch(ctx, w, h, 4, 8, 6, 12, '#e5a978', '#cf9363');
      fillSwatch(ctx, w, h, 0, 8, 2, 12, '#5c3b28', '#452a1b');
    } else if (preset === 'customer_1' || preset === 'customer') {
      fillSwatch(ctx, w, h, 4, 8, 6, 12, '#f3b57e', '#de9e67');
      fillSwatch(ctx, w, h, 0, 8, 2, 16, '#663721', '#4d2716');
    } else if (preset === 'customer_2') {
      // Paint skin swatches (cols 0..3, rows 8..11); leave [6,12] eye/dark swatch untouched!
      fillSwatch(ctx, w, h, 0, 8, 4, 12, '#965335', '#7b4027');
    }
  });
}

/**
 * 3D hair geometry attached to `head` bone for customer presets,
 * keeping front face (z >= 0.135) completely clear.
 */
export function createRoleHairMesh(preset) {
  if (preset === 'customer_1' || preset === 'customer') {
    const g = new THREE.Group();
    g.name = 'role_hair_customer_1';
    const hairMat = matte(PALETTE.customer1Hair);

    // Top/crown chestnut bob cap (max z = -0.030 + 0.162 = 0.132 < 0.135)
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.162, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      hairMat
    );
    crown.position.set(0, 0.215, -0.030);
    g.add(crown);

    // Back bob curtain around -Z (theta from +X/-Z around back to -X/-Z)
    const backCurtain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.162, 0.172, 0.165, 16, 1, false, Math.PI * 0.58, Math.PI * 0.84),
      hairMat
    );
    backCurtain.position.set(0, 0.155, -0.015);
    g.add(backCurtain);

    // Side bob framing locks (kept strictly behind face plane z < 0.135)
    for (const sx of [-1, 1]) {
      const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), hairMat);
      sideLock.scale.set(0.75, 1.55, 1.15);
      sideLock.position.set(sx * 0.145, 0.145, -0.015);
      g.add(sideLock);
    }
    return g;
  }

  if (preset === 'customer_2') {
    const g = new THREE.Group();
    g.name = 'role_hair_customer_2';
    const hairMat = matte(PALETTE.customer2Hair);
    const curlGeo = new THREE.IcosahedronGeometry(0.054, 1);

    const addCurl = (x, y, z) => {
      // Keep face (z >= 0.135) completely clear (curl radius 0.054 => center z <= 0.075)
      if (z + 0.054 >= 0.135) return;
      const m = new THREE.Mesh(curlGeo, hairMat);
      m.position.set(x, y, z);
      g.add(m);
    };

    const ring = (y, rx, rz, count, phase = 0) => {
      for (let i = 0; i < count; i++) {
        const a = phase + (i / count) * Math.PI * 2;
        addCurl(Math.sin(a) * rx, y, -0.015 + Math.cos(a) * rz);
      }
    };

    ring(0.275, 0.145, 0.140, 11, 0);
    ring(0.205, 0.155, 0.145, 9, 0.3);
    ring(0.320, 0.082, 0.078, 6, 0.5);
    addCurl(0, 0.345, -0.015);
    return g;
  }

  return null;
}

/**
 * Role identity meshes attached to `torso` / `head` bones.
 * Returns `{ torso, head }`.
 */
export function createRoleIdentityMesh(role) {
  if (role === 'chef') {
    const torso = new THREE.Group();
    torso.name = 'role_identity_chef_torso';
    const scarfMat = matte(PALETTE.chefFular);

    // #DD402B fular collar spanning y: 0.138..0.188 (strictly above chef apron bib top 0.136!)
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.240, 0.050, 0.210), scarfMat);
    collar.position.set(0, 0.163, 0);
    torso.add(collar);

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 8), scarfMat);
    knot.position.set(0.025, 0.133, 0.115);
    torso.add(knot);
    return { torso, head: null };
  }

  if (role === 'waiter') {
    const torso = new THREE.Group();
    torso.name = 'role_identity_waiter_torso';
    // #FFB51B saffron sash spanning y: 0.020..0.062 (strictly above waiter half-apron!)
    const sash = new THREE.Mesh(
      new THREE.BoxGeometry(0.236, 0.042, 0.210),
      matte(PALETTE.waiterSash)
    );
    sash.position.set(0, 0.041, 0);
    torso.add(sash);
    return { torso, head: null };
  }

  if (role === 'offerer') {
    const torso = new THREE.Group();
    torso.name = 'role_identity_offerer_torso';
    const stripeMat = matte(PALETTE.cream);
    for (const sx of [-0.055, -0.018, 0.018, 0.055]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.100, 0.006), stripeMat);
      stripe.position.set(sx, 0.110, 0.115);
      torso.add(stripe);
    }
    const chain = new THREE.Mesh(
      new THREE.TorusGeometry(0.058, 0.008, 8, 16, Math.PI),
      metal(PALETTE.cta)
    );
    chain.rotation.z = Math.PI;
    chain.position.set(0, 0.155, 0.112);
    torso.add(chain);
    return { torso, head: null };
  }

  return { torso: null, head: null };
}

function findBoneByName(root, name) {
  let target = null;
  root.traverse((o) => {
    if (o.isBone && o.name === name) target = o;
  });
  return target;
}

/**
 * Single helper applying body/head role textures, 3D hair, and role identity meshes
 * with duplicate-name guards and optional `depthMaskOnly` occlusion mode.
 */
export function applyRoleAppearance(obj, preset, options = {}) {
  const depthMaskOnly = Boolean(options?.depthMaskOnly);
  const role = options?.role ?? preset;
  const appearancePreset = preset ?? role;
  const skipHair = Boolean(options?.skipHair);
  const skipIdentity = Boolean(options?.skipIdentity);
  const renderOrder = Number.isFinite(options?.renderOrder) ? options.renderOrder : null;

  if (!depthMaskOnly) {
    obj.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const isHead = node.name.toLowerCase().includes('head');
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      const cloned = mats.map((m) => {
        const mat = m.clone();
        mat.roughness = 0.85;
        mat.metalness = 0.03;
        if (mat.map?.image) {
          mat.map = isHead
            ? buildRoleHeadTexture(mat.map.image, appearancePreset)
            : buildRoleBodyTexture(mat.map.image, appearancePreset, PALETTE);
        }
        mat.needsUpdate = true;
        return mat;
      });
      node.material = Array.isArray(node.material) ? cloned : cloned[0];
    });
  }

  const headBone = findBoneByName(obj, 'head');
  const torsoBone = findBoneByName(obj, 'torso');

  if (!skipHair) {
    const hair = createRoleHairMesh(appearancePreset);
    if (hair && headBone) {
      const existing = headBone.getObjectByName(hair.name);
      if (existing) headBone.remove(existing);
      headBone.add(hair);
    }
  }

  if (!skipIdentity) {
    const identity = createRoleIdentityMesh(role);
    if (identity.torso && torsoBone) {
      const existing = torsoBone.getObjectByName(identity.torso.name);
      if (existing) torsoBone.remove(existing);
      torsoBone.add(identity.torso);
    }
    if (identity.head && headBone) {
      const existing = headBone.getObjectByName(identity.head.name);
      if (existing) headBone.remove(existing);
      headBone.add(identity.head);
    }
  }

  if (depthMaskOnly) {
    obj.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      const masked = mats.map((m) => {
        const mat = m.clone();
        mat.colorWrite = false;
        mat.depthWrite = true;
        mat.needsUpdate = true;
        return mat;
      });
      node.material = Array.isArray(node.material) ? masked : masked[0];
    });
  }

  if (renderOrder !== null) {
    obj.traverse((node) => {
      if (node.isMesh) node.renderOrder = renderOrder;
    });
  }

  return obj;
}

// ============================================================================
// HATS (local to `head` bone; Kenney head mesh spans approx y: 0.0 -> 0.33, x: +-0.16, z: +-0.15)
// ============================================================================

function createWaiterServiceCap(variant, g) {
  const specs = {
    susam: {
      // Claude (kullanıcı: rol ayrımı): krem tepe şef kepine benziyordu -> safran tepe, turkuaz bant
      bandMat: matte(PALETTE.waiterVest),
      crownMat: matte(PALETTE.cta),
      trimMat: matte(PALETTE.copper),
      visorMat: matte(PALETTE.copper),
    },
    lale: {
      bandMat: matte(PALETTE.terracotta),
      crownMat: matte(PALETTE.terracotta),
      trimMat: metal(PALETTE.cta),
      visorMat: matte(PALETTE.terracotta),
    },
    bogaz: {
      bandMat: ceramic(PALETTE.cini),
      crownMat: ceramic(PALETTE.cini),
      trimMat: metal(PALETTE.cta),
      visorMat: ceramic(PALETTE.ciniDark),
    },
  };
  const s = specs[variant] || specs.susam;

  // Low service cap band (y: 0.256..0.304)
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.184, 0.190, 0.048, 20),
    s.bandMat
  );
  band.position.y = 0.280;
  g.add(band);

  // Contrast piping ring
  const piping = new THREE.Mesh(
    new THREE.TorusGeometry(0.186, 0.009, 8, 24),
    s.trimMat
  );
  piping.rotation.x = Math.PI / 2;
  piping.position.y = 0.304;
  g.add(piping);

  // Low flat crown (y: 0.303..0.345) + gentle cap dome (top y = 0.365 <= 0.368)
  const crown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.178, 0.186, 0.042, 20),
    s.crownMat
  );
  crown.position.y = 0.324;
  g.add(crown);

  const capTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.178, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.48),
    s.crownMat
  );
  capTop.scale.set(1.0, 0.18, 1.0);
  capTop.position.y = 0.333;
  g.add(capTop);

  // Short front visor at z = +0.17
  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.150, 0.155, 0.013, 16),
    s.visorMat
  );
  visor.scale.set(0.92, 1.0, 0.42);
  visor.position.set(0, 0.264, 0.170);
  visor.rotation.x = 0.10;
  g.add(visor);

  // Distinct front emblem (+Z)
  if (variant === 'susam') {
    const emblemBack = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.005, 16),
      matte(PALETTE.woodDark)
    );
    emblemBack.rotation.x = Math.PI / 2;
    emblemBack.position.set(0, 0.285, 0.188);
    g.add(emblemBack);

    const emblem = new THREE.Mesh(
      new THREE.TorusGeometry(0.024, 0.008, 8, 16),
      metal(PALETTE.copper)
    );
    emblem.position.set(0, 0.285, 0.190);
    g.add(emblem);
  } else if (variant === 'lale') {
    const tulipGroup = new THREE.Group();
    tulipGroup.position.set(0, 0.290, 0.192);
    const centerPetal = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.042, 8), metal(PALETTE.cta));
    tulipGroup.add(centerPetal);
    for (const sx of [-1, 1]) {
      const sidePetal = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.034, 8), metal(PALETTE.cta));
      sidePetal.position.set(sx * 0.014, -0.003, 0);
      sidePetal.rotation.z = -sx * 0.38;
      tulipGroup.add(sidePetal);
    }
    g.add(tulipGroup);
  } else if (variant === 'bogaz') {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), metal(PALETTE.cta));
    gem.scale.set(0.85, 1.15, 0.5);
    gem.position.set(0, 0.286, 0.194);
    g.add(gem);
  }

  return g;
}

export function createHatMesh(variant, options = {}) {
  const role = typeof options === 'object' && options ? options.role ?? null : null;
  const g = new THREE.Group();
  g.name = `hat_${variant}`;

  if (variant === 'default_chef') {
    // Tall pleated #FFFDF0 chef toque (strictly y: 0.251..0.512, r <= 0.176)
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.162, 0.168, 0.068, 20),
      matte(PALETTE.chefWhite)
    );
    band.position.y = 0.285;
    g.add(band);

    const trim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.169, 0.169, 0.012, 20),
      matte(PALETTE.cini)
    );
    trim.position.y = 0.258;
    g.add(trim);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.175, 0.160, 0.115, 20),
      matte(PALETTE.chefWhite)
    );
    shaft.position.y = 0.372;
    g.add(shaft);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.066, 12, 10),
        matte(PALETTE.chefWhite)
      );
      puff.position.set(Math.cos(a) * 0.095, 0.432, Math.sin(a) * 0.095);
      g.add(puff);
    }

    const centerDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 16, 12),
      matte(PALETTE.chefWhite)
    );
    centerDome.scale.set(1.0, 0.576, 1.0);
    centerDome.position.y = 0.440;
    g.add(centerDome);
    return g;
  }

  if (role === 'waiter' && (variant === 'susam' || variant === 'lale' || variant === 'bogaz')) {
    return createWaiterServiceCap(variant, g);
  }

  // Chef / icon mode for susam, lale, bogaz:
  // Tall pleated #FFFDF0 chef toque that 100% encloses default_chef (y: 0.251..0.512, r <= 0.176)
  // while staying <= 0.575 to preserve >= 10px top cell margin.
  const addPleatedChefCrown = () => {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.214, 0.192, 0.130, 20),
      matte(PALETTE.chefWhite)
    );
    shaft.position.y = 0.392;
    g.add(shaft);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.088, 12, 10),
        matte(PALETTE.chefWhite)
      );
      puff.position.set(Math.cos(a) * 0.118, 0.460, Math.sin(a) * 0.118);
      g.add(puff);
    }

    const centerDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.165, 18, 12),
      matte(PALETTE.chefWhite)
    );
    centerDome.scale.set(1.0, 0.52, 1.0);
    centerDome.position.y = 0.468;
    g.add(centerDome);
  };

  if (variant === 'susam') {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.194, 0.200, 0.088, 22),
      matte(PALETTE.cta)
    );
    band.position.y = 0.292;
    g.add(band);

    const rope = new THREE.Mesh(
      new THREE.TorusGeometry(0.198, 0.015, 8, 24),
      matte(PALETTE.copper)
    );
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.256;
    g.add(rope);

    addPleatedChefCrown();

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const seed = new THREE.Mesh(
        new THREE.SphereGeometry(0.014, 8, 6),
        matte(PALETTE.chefWhite)
      );
      seed.scale.set(1.5, 0.7, 0.7);
      seed.position.set(Math.cos(a + 0.3) * 0.201, 0.296, Math.sin(a + 0.3) * 0.201);
      seed.rotation.y = -(a + 0.3);
      g.add(seed);
    }

    const emblemBack = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.006, 16),
      matte(PALETTE.woodDark)
    );
    emblemBack.rotation.x = Math.PI / 2;
    emblemBack.position.set(0, 0.295, 0.198);
    g.add(emblemBack);

    const emblem = new THREE.Mesh(
      new THREE.TorusGeometry(0.032, 0.010, 8, 16),
      metal(PALETTE.copper)
    );
    emblem.position.set(0, 0.295, 0.200);
    g.add(emblem);
    return g;
  }

  if (variant === 'lale') {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.194, 0.200, 0.088, 22),
      matte(PALETTE.terracotta)
    );
    band.position.y = 0.292;
    g.add(band);

    const goldRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.198, 0.014, 8, 24),
      metal(PALETTE.cta)
    );
    goldRim.rotation.x = Math.PI / 2;
    goldRim.position.y = 0.256;
    g.add(goldRim);

    addPleatedChefCrown();

    // Warm subtle terracotta top accent medallion (top y = 0.562)
    const topMedallion = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 12, 8),
      matte(PALETTE.terracotta)
    );
    topMedallion.scale.set(1.0, 0.28, 1.0);
    topMedallion.position.y = 0.543;
    g.add(topMedallion);

    // Sculpted gold tulip badge on front (+Z)
    const tulipGroup = new THREE.Group();
    tulipGroup.position.set(0, 0.298, 0.202);
    const centerPetal = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.058, 8), metal(PALETTE.cta));
    tulipGroup.add(centerPetal);
    for (const sx of [-1, 1]) {
      const sidePetal = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.048, 8), metal(PALETTE.cta));
      sidePetal.position.set(sx * 0.019, -0.004, 0);
      sidePetal.rotation.z = -sx * 0.38;
      tulipGroup.add(sidePetal);
    }
    g.add(tulipGroup);
    return g;
  }

  if (variant === 'bogaz') {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.194, 0.200, 0.088, 24),
      ceramic(PALETTE.cini)
    );
    band.position.y = 0.292;
    g.add(band);

    for (const ry of [0.254, 0.334]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.199, 0.013, 8, 24),
        metal(PALETTE.cta)
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      g.add(ring);
    }

    addPleatedChefCrown();

    // Compact gold finial (top y = 0.551 + 0.024 = 0.575)
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), metal(PALETTE.cta));
    finial.position.y = 0.551;
    g.add(finial);

    // Front Bosphorus diamond crest (+Z)
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), metal(PALETTE.cta));
    gem.scale.set(0.85, 1.15, 0.5);
    gem.position.set(0, 0.294, 0.206);
    g.add(gem);
    return g;
  }

  return g;
}

// ============================================================================
// APRONS (local to `torso` bone; torso is at world y=0.176, extends up ~0.16, waist down ~-0.08)
// ============================================================================

function makeApronPatternTexture(baseHex, borderHex, motifHex, motifType) {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    // Bottom Kadıköy / set ornamental border
    ctx.fillStyle = borderHex;
    ctx.fillRect(0, h * 0.72, w, h * 0.22);
    ctx.fillStyle = motifHex;
    ctx.fillRect(0, h * 0.70, w, h * 0.04);
    ctx.fillRect(0, h * 0.94, w, h * 0.04);

    if (motifType === 'cini') {
      for (let i = 0; i < 6; i++) {
        const cx = (i + 0.5) * (w / 6);
        const cy = h * 0.83;
        ctx.fillStyle = motifHex;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 8);
        ctx.lineTo(cx + 8, cy);
        ctx.lineTo(cx, cy + 8);
        ctx.lineTo(cx - 8, cy);
        ctx.closePath();
        ctx.fill();
      }
    } else if (motifType === 'susam') {
      ctx.strokeStyle = motifHex;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.42, 18, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const cx = (i + 0.5) * (w / 8);
        ctx.fillStyle = motifHex;
        ctx.beginPath();
        ctx.ellipse(cx, h * 0.83, 5, 3, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (motifType === 'lale') {
      ctx.fillStyle = motifHex;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.44, 15, 0, Math.PI);
      ctx.lineTo(w * 0.38, h * 0.28);
      ctx.lineTo(w * 0.46, h * 0.36);
      ctx.lineTo(w * 0.5, h * 0.24);
      ctx.lineTo(w * 0.54, h * 0.36);
      ctx.lineTo(w * 0.62, h * 0.28);
      ctx.closePath();
      ctx.fill();
      for (let i = 0; i < 6; i++) {
        const cx = (i + 0.5) * (w / 6);
        ctx.fillStyle = '#fffdf0';
        ctx.beginPath();
        ctx.arc(cx, h * 0.83, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (motifType === 'bogaz') {
      ctx.fillStyle = motifHex;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 20 : 10;
        const px = w * 0.5 + Math.cos(a) * r;
        const py = h * 0.40 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = motifHex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const px = (i / 8) * w;
        const py = h * (i % 2 === 0 ? 0.79 : 0.87);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  });
}

export function createApronMesh(variant, isIconOrOpts = false) {
  const isIcon = typeof isIconOrOpts === 'boolean' ? isIconOrOpts : Boolean(isIconOrOpts?.isIcon);
  const role = typeof isIconOrOpts === 'object' && isIconOrOpts ? isIconOrOpts.role ?? null : null;

  const g = new THREE.Group();
  g.name = `apron_${variant}`;

  const isWaiter = variant === 'default_waiter' || (role === 'waiter' && variant !== 'default_chef');

  const chefSpecs = {
    default_chef: {
      base: '#fffdf0',
      border: '#006d68',
      motif: '#ffb51b',
      motifType: 'cini',
      strapColor: PALETTE.cini,
      pocketColor: PALETTE.cream,
    },
    susam: {
      base: '#fffdf0',
      border: '#ffb51b',
      motif: '#e37932',
      motifType: 'susam',
      strapColor: PALETTE.copper,
      pocketColor: PALETTE.cta,
    },
    lale: {
      base: '#fffdf0',
      border: '#da5734',
      motif: '#ffb51b',
      motifType: 'lale',
      strapColor: PALETTE.terracotta,
      pocketColor: PALETTE.cta,
    },
    bogaz: {
      base: '#fffdf0',
      border: '#006d68',
      motif: '#ffb51b',
      motifType: 'bogaz',
      strapColor: PALETTE.cini,
      pocketColor: PALETTE.cta,
    },
  };

  const waiterSpecs = {
    default_waiter: {
      base: '#fff3d6',
      border: '#006d68',
      motif: '#ffb51b',
      motifType: 'cini',
      strapColor: PALETTE.cini,
      pocketColor: PALETTE.creamDark,
    },
    susam: {
      base: '#fff3d6',
      border: '#ffb51b',
      motif: '#e37932',
      motifType: 'susam',
      strapColor: PALETTE.copper,
      pocketColor: PALETTE.cta,
    },
    lale: {
      base: '#fff3d6',
      border: '#da5734',
      motif: '#ffb51b',
      motifType: 'lale',
      strapColor: PALETTE.terracotta,
      pocketColor: PALETTE.cta,
    },
    bogaz: {
      base: '#fff3d6',
      border: '#006d68',
      motif: '#ffb51b',
      motifType: 'bogaz',
      strapColor: PALETTE.cini,
      pocketColor: PALETTE.cta,
    },
  };

  const s = isWaiter
    ? waiterSpecs[variant] || waiterSpecs.susam
    : chefSpecs[variant] || chefSpecs.susam;

  const tex = makeApronPatternTexture(s.base, s.border, s.motif, s.motifType);
  const apronMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.84,
    metalness: 0.04,
  });

  if (isWaiter) {
    // Waist-only half apron strictly BELOW waiter's #FFB51B sash (y: 0.020..0.062) & #008C91 vest
    const isDefault = variant === 'default_waiter';
    const zOffset = isDefault ? 0.126 : 0.138;
    const skirtW = isDefault ? 0.215 : 0.236;

    const skirtGeo = new THREE.CylinderGeometry(
      skirtW * 0.58,
      skirtW * 0.64,
      0.118,
      16,
      1,
      true,
      -Math.PI * 0.38,
      Math.PI * 0.76
    );
    const skirt = new THREE.Mesh(skirtGeo, apronMat);
    skirt.material.side = THREE.DoubleSide;
    skirt.position.set(0, -0.042, zOffset - 0.112);
    g.add(skirt);

    const beltRadius = isDefault ? 0.134 : 0.142;
    const belt = new THREE.Mesh(
      new THREE.CylinderGeometry(beltRadius, beltRadius, 0.014, 20),
      matte(s.strapColor)
    );
    belt.scale.set(1.06, 1, 0.92);
    belt.position.set(0, 0.014, 0.015);
    g.add(belt);

    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.028, 0.028), matte(s.strapColor));
    knot.position.set(0, 0.014, -0.126);
    g.add(knot);

    const pocket = new THREE.Mesh(
      new THREE.BoxGeometry(skirtW * 0.42, 0.042, 0.020),
      matte(s.pocketColor)
    );
    pocket.position.set(0, -0.032, zOffset + 0.008);
    g.add(pocket);

    return g;
  }

  // Chef aprons (default_chef, or susam/lale/bogaz when role !== 'waiter'):
  // Long crisp white #FFFDF0 apron with bib staying strictly BELOW chef's #DD402B fular (y: 0.138..0.188).
  const isDefaultChef = variant === 'default_chef';
  const zOffset = isDefaultChef ? 0.126 : 0.140;
  const skirtW = isDefaultChef ? 0.215 : 0.240;
  const skirtH = isDefaultChef ? 0.172 : 0.182;
  const skirtY = isDefaultChef ? -0.030 : -0.032;

  const skirtGeo = new THREE.CylinderGeometry(
    skirtW * 0.58,
    skirtW * 0.64,
    skirtH,
    16,
    1,
    true,
    -Math.PI * 0.38,
    Math.PI * 0.76
  );
  const skirt = new THREE.Mesh(skirtGeo, apronMat);
  skirt.material.side = THREE.DoubleSide;
  skirt.position.set(0, skirtY, zOffset - 0.112);
  g.add(skirt);

  const beltRadius = isDefaultChef ? 0.134 : 0.146;
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(beltRadius, beltRadius, 0.026, 20),
    matte(s.strapColor)
  );
  belt.scale.set(1.06, 1, 0.92);
  belt.position.set(0, 0.046, 0.015);
  g.add(belt);

  const knot = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.034, 0.030), matte(s.strapColor));
  knot.position.set(0, 0.046, -0.125);
  g.add(knot);

  const bibH = isDefaultChef ? 0.088 : 0.092;
  const bib = new THREE.Mesh(
    new THREE.BoxGeometry(skirtW * 0.74, bibH, 0.024),
    apronMat
  );
  bib.position.set(0, 0.090, zOffset - 0.005);
  g.add(bib);

  const pocket = new THREE.Mesh(
    new THREE.BoxGeometry(skirtW * 0.44, 0.044, 0.022),
    matte(s.pocketColor)
  );
  pocket.position.set(0, -0.004, zOffset + 0.012);
  g.add(pocket);

  const strapX = isDefaultChef ? 0.064 : 0.068;
  const strapH = isDefaultChef ? 0.046 : 0.048;
  for (const sx of [-strapX, strapX]) {
    const strap = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, strapH, 0.022),
      matte(s.strapColor)
    );
    strap.position.set(sx, 0.132, zOffset - 0.012);
    g.add(strap);
  }

  if (isIcon) {
    const neckLoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.013, 8, 16, Math.PI),
      matte(s.strapColor)
    );
    neckLoop.position.set(0, 0.156, zOffset - 0.015);
    g.add(neckLoop);
  }

  return g;
}

// ============================================================================
// SHOES (attached to `leg-left` and `leg-right`; each leg bone sits at y=0.176, sole at y=-0.176)
// ============================================================================

export function createShoeMesh(variant, side = 'left') {
  const g = new THREE.Group();
  g.name = `shoe_${variant}_${side}`;

  const specs = {
    default: { body: PALETTE.text, sole: PALETTE.creamDark, accent: PALETTE.wood, trimMetal: false },
    susam: { body: PALETTE.wood, sole: PALETTE.cream, accent: PALETTE.cta, trimMetal: false },
    lale: { body: PALETTE.terracotta, sole: PALETTE.cream, accent: PALETTE.cta, trimMetal: true },
    bogaz: { body: PALETTE.cini, sole: PALETTE.cream, accent: PALETTE.cta, trimMetal: true },
  };
  const s = specs[variant] || specs.susam;
  const pad = variant === 'default' ? 0 : 0.012;

  // Rounded chunky boot/shoe enclosing Kenney's foot cleanly (foot bottom at local y = -0.176)
  const sole = new THREE.Mesh(
    new THREE.BoxGeometry(0.116 + pad, 0.026, 0.155 + pad),
    matte(s.sole)
  );
  sole.position.set(0, -0.163, 0.022);
  g.add(sole);

  const upper = new THREE.Mesh(
    new THREE.BoxGeometry(0.112 + pad, 0.068 + pad * 0.5, 0.145 + pad),
    matte(s.body)
  );
  upper.position.set(0, -0.120, 0.018);
  g.add(upper);

  // Rounded toe cap
  const toe = new THREE.Mesh(
    new THREE.SphereGeometry(0.056 + pad * 0.5, 12, 10),
    matte(s.body)
  );
  toe.scale.set(1.0, 0.65, 0.85);
  toe.position.set(0, -0.124, 0.082 + pad * 0.4);
  g.add(toe);

  // Cuff / buckle accent
  const cuff = new THREE.Mesh(
    new THREE.BoxGeometry(0.118 + pad, 0.022, 0.12 + pad),
    s.trimMetal ? metal(s.accent) : matte(s.accent)
  );
  cuff.position.set(0, -0.084, 0.005);
  g.add(cuff);

  // Front decorative buckle / lace bar
  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.044, 0.02, 0.024),
    metal(PALETTE.gold)
  );
  buckle.position.set(0, -0.107, 0.092 + pad * 0.5);
  g.add(buckle);

  return g;
}

// ============================================================================
// SERVING TRAY (held in waiter `carry` clip)
// ============================================================================

export function createServingTrayMesh() {
  const g = new THREE.Group();
  g.name = 'serving_tray';

  // Round hammered copper-rimmed serving tray with warm cream center
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.128, 0.116, 0.022, 24),
    metal(PALETTE.copper)
  );
  g.add(base);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.126, 0.012, 8, 24),
    metal(PALETTE.copperLight)
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.012;
  g.add(rim);

  const inlay = new THREE.Mesh(
    new THREE.CylinderGeometry(0.112, 0.112, 0.006, 24),
    matte(PALETTE.cream)
  );
  inlay.position.y = 0.011;
  g.add(inlay);

  return g;
}

/** Wooden cooking spoon held in chef's right hand during `cook` clip. */
export function createCookSpoonMesh() {
  const g = new THREE.Group();
  g.name = 'cook_spoon';
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.015, 0.22, 8),
    matte(PALETTE.woodLight)
  );
  handle.position.y = 0.06;
  g.add(handle);
  const bowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.034, 10, 8),
    matte(PALETTE.wood)
  );
  bowl.scale.set(1, 1.3, 0.45);
  bowl.position.y = 0.18;
  g.add(bowl);
  return g;
}
