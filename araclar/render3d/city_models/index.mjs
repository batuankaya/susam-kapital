// Common routing for the Wave-2 city modules (Sonnet-7 owner). Contract: tartisma/100_notlar/Sonnet-7.md (SOZLESME v1).
// jp/us are static; de/es/br (Neon-6) are loaded when present so this file never blocks on them.
import * as jp from './jp.mjs';
import * as us from './us.mjs';

export const CITY_ORDER = ['us', 'jp', 'de', 'es', 'br']; // world route order (cityIndex 1..5)
export const CITY_INDEX = { tr: 0, us: 1, jp: 2, de: 3, es: 4, br: 5 };

async function optional(cc) {
  try {
    return await import(`./${cc}.mjs`);
  } catch (e) {
    const msg = String(e && e.message);
    const selfMissing = new RegExp(`Cannot find module '[^']*[/\\\\]${cc}\\.mjs'`).test(msg);
    const missing =
      selfMissing ||
      (e && /Failed to fetch dynamically imported module|Importing a module script failed/.test(msg));
    if (missing) return null; // module not delivered yet; syntax/runtime errors are NOT swallowed
    throw e;
  }
}

export const CITY_MODULES = { jp, us };
for (const cc of ['de', 'es', 'br']) {
  const m = await optional(cc);
  if (m) CITY_MODULES[cc] = m;
}

export const CITY_CODES = Object.keys(CITY_MODULES).sort((a, b) => CITY_INDEX[a] - CITY_INDEX[b]);
export function missingCities() {
  return ['jp', 'us', 'de', 'es', 'br'].filter((cc) => !CITY_MODULES[cc]);
}

export function cityOfModel(modelId) {
  const m = /^(?:food|station)_([a-z]{2})_\d+$|^room_([a-z]{2})_bg$/.exec(modelId);
  return m ? (m[1] ?? m[2]) : null;
}
export function isCityModelId(modelId) {
  const cc = cityOfModel(modelId);
  return Boolean(cc && cc !== 'tr');
}
function moduleFor(modelId) {
  const cc = cityOfModel(modelId);
  const mod = cc && CITY_MODULES[cc];
  if (!mod) throw new Error(`city model "${modelId}": module for "${cc}" is not available (missing: ${missingCities().join(',') || 'none'})`);
  return mod;
}

/** Sync THREE.Group for food_<cc>_<1..6> and station_<cc>_<1..6>. */
export function createCityModel(modelId) {
  return moduleFor(modelId).createModel(modelId);
}
/** 750x920 room background drawn into `canvas` (2D). */
export function renderCityRoomBg(modelId, canvas, renderer) {
  return moduleFor(modelId).renderRoomBg(canvas, renderer);
}

export const CITY_MODEL_SPECS = Object.assign({}, ...Object.values(CITY_MODULES).map((m) => m.MODEL_SPECS));

/** All recipes of the loaded modules with city code/index, in world route order. */
export const ALL_CITY_RECIPES = CITY_CODES.flatMap((cc) =>
  CITY_MODULES[cc].RECIPES.map((r) => ({ cc, cityIndex: CITY_INDEX[cc], ...r })),
);

const FILE = {
  dish: (cc, i) => `dish_${cc}_${i}.png`,
  equip: (cc, i) => `equip_${cc}_${i}.png`,
  room: (cc) => `room_${cc}_bg.png`,
};

/** Build the wave2 job document of one city from its module (used for jobs/wave2_<cc>.json). */
export function buildCityJob(cc, outDir = 'app/assets/tur3') {
  const mod = CITY_MODULES[cc];
  if (!mod) throw new Error(`no module for ${cc}`);
  const S = mod.MODEL_SPECS;
  const jobs = [];
  const room = S[`room_${cc}_bg`];
  jobs.push({ key: `room.${cc}.bg`, type: 'static', kind: 'room_bg', modelId: `room_${cc}_bg`, file: FILE.room(cc), cell: room.cell, foot: room.foot, density: room.density ?? 2 });
  for (let i = 0; i < 6; i++) {
    const s = S[`station_${cc}_${i + 1}`];
    jobs.push({ key: `equip.${cc}.${i}`, type: 'static', kind: 'room_prop', modelId: `station_${cc}_${i + 1}`, file: FILE.equip(cc, i), cell: s.cell, foot: s.foot, density: s.density, yawDeg: s.yawDeg, paddingFrac: s.paddingFrac, pitchDeg: s.pitchDeg });
  }
  for (let i = 0; i < 6; i++) {
    const s = S[`food_${cc}_${i + 1}`];
    jobs.push({ key: `dish.${cc}.${i}`, type: 'static', kind: 'food', modelId: `food_${cc}_${i + 1}`, file: FILE.dish(cc, i), cell: s.cell, foot: s.foot, density: s.density, yawDeg: s.yawDeg, paddingFrac: s.paddingFrac });
  }
  const iconAliases = {};
  mod.RECIPES.forEach((r, i) => {
    iconAliases[r.iconKey] = `dish.${cc}.${i}`;
    iconAliases[`food.${CITY_INDEX[cc]}.${r.iconKey.replace(/^food_/, '')}`] = `dish.${cc}.${i}`;
  });
  return { outDir, clean: false, iconAliases, jobs };
}
