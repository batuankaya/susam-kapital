// Frozen legacy (wave1 / TR) contract. Generated from the BAZ wave1_tr.json; never edit by hand.
export const LEGACY_FILES = {
 "room.tr.bg": "room_tr_bg.png",
 "prop.oven_stone": "prop_oven_stone.png",
 "prop.sign_susam": "prop_sign_susam.png",
 "prop.table": "prop_table.png",
 "prop.table_locked": "prop_table_locked.png",
 "prop.chair_back": "prop_chair_back.png",
 "prop.chair_front": "prop_chair_front.png",
 "prop.chair_front_backrest": "prop_chair_front_backrest.png",
 "prop.counter_front": "prop_counter_front.png",
 "prop.shelf": "prop_shelf.png",
 "prop.slot_locked": "prop_slot_locked.png",
 "equip.tr.0": "equip_tr_0.png",
 "equip.tr.1": "equip_tr_1.png",
 "equip.tr.2": "equip_tr_2.png",
 "equip.tr.3": "equip_tr_3.png",
 "equip.tr.4": "equip_tr_4.png",
 "equip.tr.5": "equip_tr_5.png",
 "dish.tr.0": "dish_tr_0.png",
 "dish.tr.1": "dish_tr_1.png",
 "dish.tr.2": "dish_tr_2.png",
 "dish.tr.3": "dish_tr_3.png",
 "dish.tr.4": "dish_tr_4.png",
 "dish.tr.5": "dish_tr_5.png",
 "icon.lock": "icon_lock.png",
 "icon.tip": "icon_tip.png",
 "crate.copper.closed": "crate_copper_closed.png",
 "crate.copper.open": "crate_copper_open.png",
 "crate.cini.closed": "crate_cini_closed.png",
 "crate.cini.open": "crate_cini_open.png",
 "key.copper": "key_copper.png",
 "key.cini": "key_cini.png",
 "item_hat_susam": "item_hat_susam.png",
 "item_hat_lale": "item_hat_lale.png",
 "item_hat_bogaz": "item_hat_bogaz.png",
 "item_apron_susam": "item_apron_susam.png",
 "item_apron_lale": "item_apron_lale.png",
 "item_apron_bogaz": "item_apron_bogaz.png",
 "item_shoes_susam": "item_shoes_susam.png",
 "item_shoes_lale": "item_shoes_lale.png",
 "item_shoes_bogaz": "item_shoes_bogaz.png",
 "item_pet_serce": "item_pet_serce.png",
 "item_pet_tekir": "item_pet_tekir.png",
 "item_pet_marti": "item_pet_marti.png",
 "waiter": "waiter.png",
 "chef": "chef.png",
 "waiter.hat.susam": "waiter.hat.susam.png",
 "waiter.hat.lale": "waiter.hat.lale.png",
 "waiter.hat.bogaz": "waiter.hat.bogaz.png",
 "waiter.apron.susam": "waiter.apron.susam.png",
 "waiter.apron.lale": "waiter.apron.lale.png",
 "waiter.apron.bogaz": "waiter.apron.bogaz.png",
 "waiter.shoes.susam": "waiter.shoes.susam.png",
 "waiter.shoes.lale": "waiter.shoes.lale.png",
 "waiter.shoes.bogaz": "waiter.shoes.bogaz.png",
 "chef.hat.susam": "chef.hat.susam.png",
 "chef.hat.lale": "chef.hat.lale.png",
 "chef.hat.bogaz": "chef.hat.bogaz.png",
 "chef.apron.susam": "chef.apron.susam.png",
 "chef.apron.lale": "chef.apron.lale.png",
 "chef.apron.bogaz": "chef.apron.bogaz.png",
 "chef.shoes.susam": "chef.shoes.susam.png",
 "chef.shoes.lale": "chef.shoes.lale.png",
 "chef.shoes.bogaz": "chef.shoes.bogaz.png",
 "customer": "customer.png",
 "customer_2": "customer_2.png",
 "offerer": "offerer.png",
 "pet.serce": "pet_serce.png",
 "pet.tekir": "pet_tekir.png",
 "pet.marti": "pet_marti.png"
};
export const LEGACY_ALIASES = {
 "food_simit": "dish.tr.0",
 "food_midye_dolma": "dish.tr.1",
 "food_doner_durum": "dish.tr.2",
 "food_lahmacun": "dish.tr.3",
 "food_baklava": "dish.tr.4",
 "food_iskender_kebap": "dish.tr.5",
 "food.0.simit": "dish.tr.0",
 "food.0.midye_dolma": "dish.tr.1",
 "food.0.doner_durum": "dish.tr.2",
 "food.0.lahmacun": "dish.tr.3",
 "food.0.baklava": "dish.tr.4",
 "food.0.iskender_kebap": "dish.tr.5",
 "crate_copper_closed": "crate.copper.closed",
 "crate_copper_open": "crate.copper.open",
 "crate_cini_closed": "crate.cini.closed",
 "crate_cini_open": "crate.cini.open",
 "key_copper": "key.copper",
 "key_cini": "key.cini",
 "icon_lock": "icon.lock",
 "icon_tip": "icon.tip",
 "serce": "pet.serce",
 "tekir": "pet.tekir",
 "marti": "pet.marti",
 "pet_serce": "pet.serce",
 "pet_tekir": "pet.tekir",
 "pet_marti": "pet.marti"
};

// Single resolved-job loader + frozen acceptance contract shared by render.mjs and verify.mjs.
// A job file is either a plain job ({ jobs: [...] }) or a composite ({ parts: [...], jobs: [...] }).
// Parts are resolved relative to the job file, merged in order, then the inline jobs are appended.
import fs from 'node:fs';
import path from 'node:path';

export const CITIES = ['tr', 'jp', 'us', 'de', 'es', 'br'];
export const NEW_CITIES = ['jp', 'us', 'de', 'es', 'br'];
export const WALK_KEYS = ['customer.walk', 'customer_2.walk'];
export const WALK_FILES = { 'customer.walk': 'customer_walk.png', 'customer_2.walk': 'customer_2_walk.png' };
export const WALK_SPEC = { cell: [80, 80], foot: [40, 68], density: 1.25, dirs: ['SE', 'NE', 'NW', 'SW'], cols: 4, rows: 4, clip: { row: 0, colStart: 0, frames: 4, fps: 8, loop: true } };
export const TOTAL_WAVE2 = 69 + NEW_CITIES.length * 13 + WALK_KEYS.length; // 136

/** Per-city key rules: key -> { file, kind, cell, foot, density }. */
export function cityKeyRules(cc) {
  const rules = {};
  rules[`room.${cc}.bg`] = { file: `room_${cc}_bg.png`, kind: 'room_bg', cell: [750, 920], foot: [0, 0], density: 2 };
  for (let i = 0; i < 6; i++) {
    rules[`equip.${cc}.${i}`] = { file: `equip_${cc}_${i}.png`, kind: 'room_prop', cell: [112, 104], foot: [56, 92], density: 2 };
    rules[`dish.${cc}.${i}`] = { file: `dish_${cc}_${i}.png`, kind: 'food', cell: [256, 256], foot: [128, 128], density: 8 };
  }
  return rules;
}

/** Expected full key -> file table for a profile ('wave1' = 69 legacy, 'wave2' = 136). */
export function expectedFiles(profile) {
  const t = { ...LEGACY_FILES };
  if (profile === 'wave2') {
    for (const cc of NEW_CITIES) for (const [k, r] of Object.entries(cityKeyRules(cc))) t[k] = r.file;
    Object.assign(t, WALK_FILES);
  }
  return t;
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`job: cannot read ${file}: ${e.message}`);
  }
}

/** Does `key` match one of the --only patterns (exact, or `prefix*`)? */
export function matchOnly(key, only) {
  if (!only || only.length === 0) return true;
  return only.some((p) => (p.endsWith('*') ? key.startsWith(p.slice(0, -1)) : key === p));
}

/**
 * Resolve a job file to one flat config. Throws Error with all problems joined by '\n'.
 * Returns { profile, partial, outDir, palette, iconAliases, jobs, sources: [files] }.
 */
export function loadJob(jobPath, opts = {}) {
  const errors = [];
  const abs = path.resolve(jobPath);
  const top = readJson(abs);
  const sources = [abs];
  const jobs = [];
  const aliases = {};
  const seenKeys = new Set();
  const seenFiles = new Map();

  const add = (job, origin) => {
    if (seenKeys.has(job.key)) errors.push(`job: duplicate key ${job.key} (${origin})`);
    seenKeys.add(job.key);
    if (seenFiles.has(job.file)) errors.push(`job: file ${job.file} used by ${seenFiles.get(job.file)} and ${job.key}`);
    seenFiles.set(job.file, job.key);
    jobs.push(job);
  };
  const checkClean = (cfg, origin) => {
    if (cfg.clean) errors.push(`job: "clean": true is forbidden (${origin}); files are never deleted`);
  };

  checkClean(top, abs);
  const profile = top.contract === 'wave2' ? 'wave2' : 'wave1';

  for (const part of top.parts ?? []) {
    const pf = path.resolve(path.dirname(abs), typeof part === 'string' ? part : part.file);
    if (!fs.existsSync(pf)) {
      if (opts.only) continue; // partial trial: parts that are not written yet are skipped
      errors.push(`job: part file missing: ${path.relative(process.cwd(), pf)}`);
      continue;
    }
    sources.push(pf);
    const cfg = readJson(pf);
    checkClean(cfg, pf);
    const name = path.basename(pf);
    const cityMatch = /^wave2_([a-z]{2})\.json$/.exec(name);
    const cc = cityMatch ? cityMatch[1] : null;
    const rules = cc && NEW_CITIES.includes(cc) ? cityKeyRules(cc) : null;
    if (cc && !NEW_CITIES.includes(cc)) errors.push(`job: ${name}: unknown city ${cc}`);
    const partKeys = new Set();
    for (const j of cfg.jobs ?? []) {
      if (rules) {
        const r = rules[j.key];
        if (!r) errors.push(`job: ${name}: key ${j.key} is not allowed in a ${cc} part (allowed: room/dish/equip.${cc}.*)`);
        else {
          if (j.file !== r.file) errors.push(`job: ${name}: ${j.key} file must be ${r.file}, got ${j.file}`);
          if (j.kind !== r.kind) errors.push(`job: ${name}: ${j.key} kind must be ${r.kind}, got ${j.kind}`);
          if (JSON.stringify(j.cell) !== JSON.stringify(r.cell)) errors.push(`job: ${name}: ${j.key} cell must be ${JSON.stringify(r.cell)}`);
          if (JSON.stringify(j.foot) !== JSON.stringify(r.foot)) errors.push(`job: ${name}: ${j.key} foot must be ${JSON.stringify(r.foot)}`);
          if ((j.density ?? 2) !== r.density) errors.push(`job: ${name}: ${j.key} density must be ${r.density}`);
        }
        partKeys.add(j.key);
      }
      add(j, name);
    }
    if (rules && !opts.only) {
      for (const k of Object.keys(rules)) if (!partKeys.has(k)) errors.push(`job: ${name}: missing key ${k}`);
    }
    for (const [a, t] of Object.entries(cfg.iconAliases ?? {})) {
      if (a in aliases && aliases[a] !== t) errors.push(`job: alias ${a} defined twice with different targets`);
      if (rules && !(t in rules)) errors.push(`job: ${name}: alias ${a} -> ${t} points outside the ${cc} part`);
      aliases[a] = t;
    }
  }
  for (const j of top.jobs ?? []) add(j, path.basename(abs));
  for (const [a, t] of Object.entries(top.iconAliases ?? {})) aliases[a] = t;

  // Legacy preservation: every old key, file name and alias must survive unchanged.
  for (const [k, f] of Object.entries(LEGACY_FILES)) {
    const j = jobs.find((x) => x.key === k);
    if (!j) errors.push(`job: legacy key ${k} is missing`);
    else if (j.file !== f) errors.push(`job: legacy key ${k} file changed ${f} -> ${j.file}`);
  }
  for (const [a, t] of Object.entries(LEGACY_ALIASES)) if (aliases[a] !== t) errors.push(`job: legacy alias ${a} -> ${t} lost or changed (${aliases[a]})`);

  if (profile === 'wave2') {
    const want = expectedFiles('wave2');
    for (const [k, f] of Object.entries(want)) if (!seenKeys.has(k) && !(opts.only && !matchOnly(k, opts.only))) errors.push(`job: wave2 key ${k} (${f}) missing`);
    for (const k of seenKeys) if (!(k in want)) errors.push(`job: key ${k} is not part of the wave2 contract`);
    for (const k of WALK_KEYS) {
      const j = jobs.find((x) => x.key === k);
      if (!j) continue;
      if (JSON.stringify(j.cell) !== JSON.stringify(WALK_SPEC.cell)) errors.push(`job: ${k} cell must be 80x80`);
      if (JSON.stringify(j.foot) !== JSON.stringify(WALK_SPEC.foot)) errors.push(`job: ${k} foot must be [40,68]`);
      if (j.density !== WALK_SPEC.density) errors.push(`job: ${k} density must be 1.25`);
      if (JSON.stringify(j.dirs) !== JSON.stringify(WALK_SPEC.dirs)) errors.push(`job: ${k} dirs must be SE,NE,NW,SW`);
    }
    if (!opts.only && jobs.length !== TOTAL_WAVE2) errors.push(`job: wave2 needs ${TOTAL_WAVE2} keys, found ${jobs.length}`);
  } else if (!opts.only && jobs.length !== 69) errors.push(`job: wave1 profile needs 69 keys, found ${jobs.length}`);

  for (const [a, t] of Object.entries(aliases)) if (!seenKeys.has(t)) errors.push(`job: alias ${a} -> ${t}: target key not in job`);

  if (errors.length) throw new Error(errors.join('\n'));

  const only = opts.only && opts.only.length ? opts.only : null;
  const picked = jobs.filter((j) => matchOnly(j.key, only));
  if (only && picked.length === 0) throw new Error(`job: --only ${only.join(',')} matches no key`);
  const pickedKeys = new Set(picked.map((j) => j.key));
  const pickedAliases = Object.fromEntries(Object.entries(aliases).filter(([, t]) => pickedKeys.has(t)));
  return {
    profile,
    partial: Boolean(only),
    outDir: top.outDir ?? 'app/assets/tur3',
    palette: opts.palette ?? top.palette ?? 'A',
    iconAliases: pickedAliases,
    allAliasCount: Object.keys(aliases).length,
    jobs: picked.map((j) => ({ palette: opts.palette ?? top.palette ?? 'A', ...j })),
    totalKeys: jobs.length,
    sources,
  };
}

/** Parse "--only a,b*" style value. */
export const parseOnly = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null);
