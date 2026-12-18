// Automated QA & Acceptance Validator for Susam Kapital Tur 3 Sprite Pipeline (v1 contract, 8 directions).
// Usage: node verify.mjs [--out-dir <dir>] [--job <job.json>] [--only key,prefix*]
//   --out-dir  directory holding manifest.json, sources.ts and PNGs (default app/assets/tur3).
//              Resolved against the mobil_oyun project root, exactly like render.mjs.
//   --job      job file resolved by job_contract.mjs, same as render.mjs (default jobs/wave2_all.json = 136 assets).
//              Old job by explicit path: --job araclar/render3d/jobs/wave1_tr.json (69 assets, wave1 profile).
//   --only     partial trial (same value as render.mjs); complete-set assertions are skipped and reported as PARTIAL.
// Verifies:
//  1. Manifest v1 schema (+ optional clip.colStart / entry.cols) and manifest <-> job keys <-> sources.ts <-> PNG parity
//  2. Every PNG size (<= 2048x2048, exact cell multiples, cols/rows == manifest) and every filled frame
//  3. Physical cells: row = clip.row + dirIndex, col = colStart + local frame; overlap / bounds / empty cells
//  4. >= 4 px margin, foot roots (64,108) per clip/dir, trailing cells transparent
//  5. waiter tray / chef hand anchors (same physical index = row * cols + col), required, null elsewhere
//  6. Clothing parity (manifest) + same-frame mask/root checks against the body, apron back-view occlusion
//  7. 12 collection icons' visible alpha area; static key + icon alias preservation
//  8. Decoded memory budgets (W*H*4): staff 36, guests 10, room 12, ui 6, total 64 MiB
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DIRS_8, atlasGrid, validateClipLayout, clipColStart, physicalCell } from './palette.mjs';
import { loadJob, parseOnly, expectedFiles, cityKeyRules, CITIES, NEW_CITIES, WALK_KEYS, WALK_SPEC } from './job_contract.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

// --- argv ---------------------------------------------------------------------------------------
const argv = process.argv.slice(2);
let outDirArg = null;
let jobArg = null;
let onlyArg = null;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--out-dir') outDirArg = argv[++i];
  else if (a.startsWith('--out-dir=')) outDirArg = a.slice('--out-dir='.length);
  else if (a === '--job') jobArg = argv[++i];
  else if (a.startsWith('--job=')) jobArg = a.slice('--job='.length);
  else if (a === '--only') onlyArg = argv[++i];
  else if (a.startsWith('--only=')) onlyArg = a.slice('--only='.length);
  else {
    console.error(`Unknown argument: ${a}\nUsage: node verify.mjs [--out-dir <dir>] [--job <job.json>]`);
    process.exit(2);
  }
}
if (outDirArg === '' || outDirArg === undefined && argv.includes('--out-dir')) {
  console.error('--out-dir needs a value');
  process.exit(2);
}
const tur3Dir = path.resolve(root, outDirArg ?? 'app/assets/tur3');
if (tur3Dir === root || root.startsWith(tur3Dir + path.sep)) {
  console.error(`Refusing out dir that is the project root or one of its parents: ${tur3Dir}`);
  process.exit(2);
}
const jobPath = path.resolve(process.cwd(), jobArg ?? path.join(here, 'jobs/wave2_all.json'));
console.log(`verify target: ${tur3Dir} (${outDirArg ? '--out-dir' : 'default'})`);
console.log(`verify job   : ${jobPath}`);
let resolved;
try {
  resolved = loadJob(jobPath, { only: parseOnly(onlyArg) });
} catch (e) {
  console.error('JOB ERROR:\n' + e.message);
  process.exit(2);
}
const PROFILE = resolved.profile;
const PARTIAL = resolved.partial;
console.log(`verify resolved job: profile=${PROFILE}, ${resolved.jobs.length}/${resolved.totalKeys} keys${PARTIAL ? ' (PARTIAL: complete-set checks skipped)' : ''}; sources ${resolved.sources.length} file(s)`);

let failures = 0;
let warnings = 0;
const fail = (msg) => {
  console.error('FAIL:', msg);
  failures++;
};
const warn = (msg) => {
  console.warn('WARN:', msg);
  warnings++;
};
const ok = (msg) => console.log('OK:  ', msg);

// --- acceptance contract (hard-coded on purpose: the verifier must not follow the producer) ------
const D4 = ['SE', 'NE', 'NW', 'SW'];
const CELL = [128, 128];
const FOOT = [64, 108];
const SLOTS = ['hat', 'apron', 'shoes'];
const SETS = ['susam', 'lale', 'bogaz'];
const clip = (row, colStart, frames, fps) => ({ row, colStart, frames, fps, loop: true });
const WAITER_SPEC = { dirs: DIRS_8, cols: 14, rows: 8, clips: { idle: clip(0, 0, 2, 3), walk: clip(0, 2, 6, 10), carry: clip(0, 8, 6, 10) } };
// 102 (Astra P0.1): şef istasyon önünde yürür ve pişirir — 4 yön × (1 bekleme + 4 yürüme + 3 pişirme)
const CHEF_SPEC = { dirs: ['SE', 'NE', 'NW', 'SW'], cols: 8, rows: 4, clips: { idle: clip(0, 0, 1, 1), walk: clip(0, 1, 4, 8), cook: clip(0, 5, 3, 6) } };
const SIT_SPEC = { dirs: D4, cols: 2, rows: 4, clips: { sit: clip(0, 0, 2, 2) } };
const VISITOR_SPEC = { dirs: DIRS_8, cols: 4, rows: 16, clips: { walk: clip(0, 0, 4, 9), wave: clip(8, 0, 4, 6) } };
const PET_SPEC = { dirs: DIRS_8, cols: 4, rows: 16, clips: { idle: clip(0, 0, 4, 5), follow: clip(8, 0, 4, 10) } };
const WALK_ATLAS_SPEC = { dirs: WALK_SPEC.dirs, cols: WALK_SPEC.cols, rows: WALK_SPEC.rows, cell: WALK_SPEC.cell, foot: WALK_SPEC.foot, density: WALK_SPEC.density, clips: { walk: clip(0, 0, 4, 8) } };
const EXPECTED = { waiter: WAITER_SPEC, chef: CHEF_SPEC, customer: SIT_SPEC, customer_2: SIT_SPEC, offerer: VISITOR_SPEC };
if (PROFILE === 'wave2') for (const k of WALK_KEYS) EXPECTED[k] = WALK_ATLAS_SPEC;
for (const slot of SLOTS) {
  for (const set of SETS) {
    EXPECTED[`waiter.${slot}.${set}`] = WAITER_SPEC;
    EXPECTED[`chef.${slot}.${set}`] = CHEF_SPEC;
  }
}
for (const pet of ['serce', 'tekir', 'marti']) EXPECTED[`pet.${pet}`] = PET_SPEC;

const ICON_KEYS = [
  ...SLOTS.flatMap((slot) => SETS.map((set) => `item_${slot}_${set}`)),
  'item_pet_serce',
  'item_pet_tekir',
  'item_pet_marti',
];
const MiB = 1024 * 1024;
const LIMITS = { staff: 36, guests: 10, room: 12, ui: 6, total: 64 };
const MAX_DIM = 2048;
const MIN_MARGIN = 4;

// --- minimal pure-Node PNG RGBA decoder ---------------------------------------------------------
function decodePng(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error(`Invalid PNG signature: ${filePath}`);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format (depth=${bitDepth}, colorType=${colorType}): ${filePath}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(width * height * 4);
  const prevRow = Buffer.alloc(stride);
  const currRow = Buffer.alloc(stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    return pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i++) {
      const x = raw[rowStart + i];
      const a = i >= bpp ? currRow[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      let v = x;
      if (filter === 1) v = (x + a) & 0xff;
      else if (filter === 2) v = (x + b) & 0xff;
      else if (filter === 3) v = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) v = (x + paeth(a, b, c)) & 0xff;
      currRow[i] = v;
    }
    for (let x = 0; x < width; x++) {
      const di = (y * width + x) * 4;
      const si = x * bpp;
      pixels[di] = currRow[si];
      pixels[di + 1] = currRow[si + 1];
      pixels[di + 2] = currRow[si + 2];
      pixels[di + 3] = bpp === 4 ? currRow[si + 3] : 255;
    }
    currRow.copy(prevRow);
  }
  return { width, height, pixels };
}

function scanCellBounds(img, cx, cy, cw, ch, alphaThresh = 8) {
  let minX = cw;
  let minY = ch;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      if (img.pixels[((cy + y) * img.width + (cx + x)) * 4 + 3] > alphaThresh) {
        count++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { count, minX, minY, maxX, maxY };
}

/** Summed-area table of (alpha > thresh) so any window query is O(1). */
function buildMaskSat(img, thresh = 8) {
  const w = img.width + 1;
  const sat = new Int32Array(w * (img.height + 1));
  for (let y = 0; y < img.height; y++) {
    let rowSum = 0;
    for (let x = 0; x < img.width; x++) {
      if (img.pixels[(y * img.width + x) * 4 + 3] > thresh) rowSum++;
      sat[(y + 1) * w + (x + 1)] = sat[y * w + (x + 1)] + rowSum;
    }
  }
  return { sat, w, width: img.width, height: img.height };
}
function windowCount(m, x0, y0, x1, y1) {
  const X0 = Math.max(0, x0);
  const Y0 = Math.max(0, y0);
  const X1 = Math.min(m.width - 1, x1);
  const Y1 = Math.min(m.height - 1, y1);
  if (X1 < X0 || Y1 < Y0) return 0;
  return m.sat[(Y1 + 1) * m.w + (X1 + 1)] - m.sat[Y0 * m.w + (X1 + 1)] - m.sat[(Y1 + 1) * m.w + X0] + m.sat[Y0 * m.w + X0];
}

// --- 1. no GLB inside app/ ----------------------------------------------------------------------
function findGlbInApp(dir) {
  const hits = [];
  if (!fs.existsSync(dir)) return hits;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.expo') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) hits.push(...findGlbInApp(full));
    else if (/\.(glb|gltf)$/i.test(entry.name)) hits.push(full);
  }
  return hits;
}
const glbsInApp = findGlbInApp(path.join(root, 'app'));
if (glbsInApp.length > 0) fail(`Found GLB/GLTF inside app/: ${glbsInApp.join(', ')}`);
else ok('Zero GLB/GLTF files inside app/');

// --- 2. manifest, sources.ts, job parity --------------------------------------------------------
const manifestPath = path.join(tur3Dir, 'manifest.json');
const sourcesPath = path.join(tur3Dir, 'sources.ts');
if (!fs.existsSync(manifestPath)) {
  fail(`Missing ${path.relative(root, manifestPath)}`);
  process.exit(1);
}
if (!fs.existsSync(sourcesPath)) {
  fail(`Missing ${path.relative(root, sourcesPath)}`);
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const sourcesText = fs.readFileSync(sourcesPath, 'utf8');
if (manifest.version !== 1) fail(`manifest.version must be 1, got ${manifest.version}`);
const atlasEntries = Object.entries(manifest.atlases ?? {});
ok(`Loaded manifest.json v1 with ${atlasEntries.length} entries`);

for (const needle of ['colStart?: number', 'cols?: number', "'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'N' | 'NE'"]) {
  if (!sourcesText.includes(needle)) fail(`sources.ts types are missing "${needle}" (regenerate with the new render.mjs)`);
}

// Job parity: manifest keys == resolved job keys == frozen contract table (not derived from the producer).
{
  const jobKeys = new Set(resolved.jobs.map((j) => j.key));
  const manKeys = new Set(atlasEntries.map(([k]) => k));
  const want = expectedFiles(PROFILE);
  for (const k of jobKeys) if (!manKeys.has(k)) fail(`manifest is missing key ${k} defined by the job`);
  for (const k of manKeys) if (!jobKeys.has(k)) fail(`manifest has key ${k} that the job does not define`);
  for (const j of resolved.jobs) if (want[j.key] !== j.file) fail(`${j.key}: job file ${j.file} differs from contract file ${want[j.key]}`);
  if (!PARTIAL) {
    for (const k of Object.keys(want)) if (!manKeys.has(k)) fail(`contract key ${k} is missing in manifest`);
    for (const k of manKeys) if (!(k in want)) fail(`manifest key ${k} is outside the ${PROFILE} contract`);
    const target = PROFILE === 'wave2' ? 136 : 69;
    if (atlasEntries.length !== target) fail(`manifest has ${atlasEntries.length} entries, contract needs ${target}`);
    else ok(`${target} manifest entries = contract (${PROFILE})`);
  }
  for (const [alias, target] of Object.entries(resolved.iconAliases)) {
    if (!manKeys.has(target)) {
      fail(`iconAlias ${alias} -> ${target}: target missing in manifest`);
      continue;
    }
    if (!sourcesText.includes(`'${alias}': ATLAS_SOURCES['${target}']`)) fail(`sources.ts ICON_SOURCES lacks alias ${alias} -> ${target}`);
  }
  if (!PARTIAL) for (const k of ICON_KEYS) if (!jobKeys.has(k)) fail(`job does not define collection icon ${k}`);
  ok(`Job key set (${jobKeys.size} keys) and ${Object.keys(resolved.iconAliases).length} icon aliases match manifest + sources.ts`);
}

const diskPngs = new Set(fs.readdirSync(tur3Dir).filter((f) => f.endsWith('.png')));
const manifestFiles = new Set();
const requireFiles = [...sourcesText.matchAll(/require\('\.\/([^']+\.png)'\)/g)].map((m) => m[1]);
for (const [key, entry] of atlasEntries) {
  if (/@2x|@3x/i.test(entry.file)) fail(`${key}: density suffix forbidden in filename (${entry.file})`);
  if (manifestFiles.has(entry.file)) fail(`${key}: file ${entry.file} used by two manifest keys`);
  manifestFiles.add(entry.file);
  if (!diskPngs.has(entry.file)) fail(`${key}: file ${entry.file} missing on disk`);
  const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `'${key}'`;
  if (!sourcesText.includes(`  ${safeKey}: require('./${entry.file}') as number,`)) {
    fail(`${key}: sources.ts ATLAS_SOURCES lacks "${safeKey}: require('./${entry.file}')"`);
  }
}
for (const diskFile of diskPngs) if (!manifestFiles.has(diskFile)) fail(`Orphan PNG on disk not in manifest.json: ${diskFile}`);
for (const f of requireFiles) if (!manifestFiles.has(f)) fail(`sources.ts requires ${f} which is not in manifest.json`);
if (new Set(requireFiles).size !== requireFiles.length) fail('sources.ts has duplicate require() entries');
ok('Disk PNGs, manifest.json, and sources.ts static requires checked for 1:1 parity');

// --- 3. schema + pixel inspection ---------------------------------------------------------------
const decodedMap = new Map();
const gridMap = new Map(); // key -> { cols, rows, cw, ch }
const isInt = Number.isInteger;

function specMatches(key, entry, spec) {
  if (JSON.stringify(entry.dirs) !== JSON.stringify(spec.dirs)) fail(`${key}: dirs must be ${JSON.stringify(spec.dirs)}, got ${JSON.stringify(entry.dirs)}`);
  if (entry.cols !== spec.cols) fail(`${key}: cols must be ${spec.cols}, got ${entry.cols}`);
  const names = Object.keys(entry.clips ?? {}).sort().join(',');
  const want = Object.keys(spec.clips).sort().join(',');
  if (names !== want) fail(`${key}: clips must be {${want}}, got {${names}}`);
  for (const [name, w] of Object.entries(spec.clips)) {
    const c = entry.clips?.[name];
    if (!c) continue;
    for (const f of ['row', 'colStart', 'frames', 'fps']) {
      if (c[f] !== w[f]) fail(`${key}.${name}.${f} must be ${w[f]}, got ${c[f]}`);
    }
    if (c.loop !== true) fail(`${key}.${name}.loop must be true`);
  }
}

for (const [key, entry] of atlasEntries) {
  // schema
  if (typeof entry.file !== 'string') fail(`${key}: file must be a string`);
  const cellOk = Array.isArray(entry.cell) && entry.cell.length === 2 && entry.cell.every((n) => isInt(n) && n > 0);
  const footOk = Array.isArray(entry.foot) && entry.foot.length === 2 && entry.foot.every((n) => isInt(n));
  if (!cellOk) fail(`${key}: cell must be [w,h] positive integers`);
  if (!footOk) fail(`${key}: foot must be [x,y] integers`);
  if (typeof entry.density !== 'number') fail(`${key}: density must be a number`);
  if (!Array.isArray(entry.dirs) || entry.dirs.length === 0 || !entry.dirs.every((d) => DIRS_8.includes(d))) {
    fail(`${key}: dirs must be a non-empty subset of ${DIRS_8.join(',')}`);
  }
  if (!isInt(entry.cols) || entry.cols < 1) fail(`${key}: cols must be a positive integer (new manifests always carry it)`);
  if (!entry.clips || typeof entry.clips !== 'object' || Object.keys(entry.clips).length === 0) fail(`${key}: clips missing`);
  for (const [n, c] of Object.entries(entry.clips ?? {})) {
    if (!isInt(c.row) || c.row < 0) fail(`${key}.${n}: row`);
    if (c.colStart !== undefined && (!isInt(c.colStart) || c.colStart < 0)) fail(`${key}.${n}: colStart`);
    if (!isInt(c.frames) || c.frames < 1) fail(`${key}.${n}: frames`);
    if (typeof c.fps !== 'number' || c.fps <= 0) fail(`${key}.${n}: fps`);
    if (typeof c.loop !== 'boolean') fail(`${key}.${n}: loop`);
  }
  if (!cellOk || !footOk || !isInt(entry.cols) || !entry.dirs || !entry.clips) continue;

  const expected = EXPECTED[key];
  const animated = Boolean(expected);
  if (animated) {
    specMatches(key, entry, expected);
    const wantCell = expected.cell ?? CELL;
    const wantFoot = expected.foot ?? FOOT;
    const wantDensity = expected.density ?? 2;
    if (JSON.stringify(entry.cell) !== JSON.stringify(wantCell)) fail(`${key}: cell must be ${wantCell.join('x')}`);
    if (JSON.stringify(entry.foot) !== JSON.stringify(wantFoot)) fail(`${key}: foot must be (${wantFoot.join(',')})`);
    if (entry.density !== wantDensity) fail(`${key}: density must be ${wantDensity}`);
  }

  const filePath = path.join(tur3Dir, entry.file ?? '');
  if (!fs.existsSync(filePath)) continue;
  const img = decodePng(filePath);
  decodedMap.set(key, img);
  if (img.width > MAX_DIM || img.height > MAX_DIM) fail(`${key}: exceeds 2048x2048 (${img.width}x${img.height})`);

  const [cw, ch] = entry.cell;
  if (img.width % cw !== 0 || img.height % ch !== 0) {
    fail(`${key}: image ${img.width}x${img.height} not a multiple of cell ${cw}x${ch}`);
    continue;
  }
  const cols = img.width / cw;
  const rows = img.height / ch;
  gridMap.set(key, { cols, rows, cw, ch });
  if (cols !== entry.cols) fail(`${key}: manifest cols ${entry.cols} != PNG columns ${cols}`);
  if (animated && rows !== expected.rows) fail(`${key}: PNG rows ${rows} != expected ${expected.rows}`);

  const dirs = entry.dirs;
  const clipList = Object.entries(entry.clips).map(([name, c]) => ({ name, ...c }));
  for (const e of validateClipLayout(key, clipList, dirs.length, cols, rows)) fail(e);
  const needed = atlasGrid(clipList, dirs.length);
  if (needed.rows !== rows) fail(`${key}: clips need ${needed.rows} rows but PNG has ${rows}`);
  if (needed.cols !== cols) fail(`${key}: clips need ${needed.cols} cols but PNG has ${cols}`);

  const isBg = /^room\.[a-z]{2}\.bg$/.test(key);
  const isClothing = /^(waiter|chef)\.(hat|apron|shoes)\./.test(key);
  const isBackrest = key === 'prop.chair_front_backrest';
  const minMargin = isBg ? 0 : MIN_MARGIN;

  const active = new Map(); // "r,c" -> clip name
  for (const c of clipList) {
    for (let d = 0; d < dirs.length; d++) {
      for (let f = 0; f < c.frames; f++) {
        const { row, col } = physicalCell(c, d, f);
        active.set(`${row},${col}`, c.name);
      }
    }
  }

  let emptyLayerCells = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const b = scanCellBounds(img, c * cw, r * ch, cw, ch);
      if (!active.has(`${r},${c}`)) {
        if (b.count > 0) fail(`${key} cell (${r},${c}): unused/trailing cell must be transparent, found ${b.count} px`);
        continue;
      }
      if (b.count === 0) {
        if (isClothing) emptyLayerCells++;
        else fail(`${key} cell (${r},${c}) [${active.get(`${r},${c}`)}]: active cell is completely empty`);
        continue;
      }
      if (!isBg && !isBackrest) {
        const m = [b.minX, b.minY, cw - 1 - b.maxX, ch - 1 - b.maxY];
        if (m.some((v) => v < minMargin)) {
          fail(`${key} cell (${r},${c}): margin < ${minMargin}px (L=${m[0]}, T=${m[1]}, R=${m[2]}, B=${m[3]})`);
        }
      }
    }
  }
  if (emptyLayerCells > 0) {
    // A layer may hide in some views (e.g. hat fully behind head is not expected), report loudly.
    const share = emptyLayerCells / active.size;
    if (share > 0.25) fail(`${key}: ${emptyLayerCells}/${active.size} active layer cells are empty (> 25%)`);
    else warn(`${key}: ${emptyLayerCells}/${active.size} active layer cells have 0 visible pixels`);
  }

  if (isBg) {
    let transparentCount = 0;
    for (let i = 3; i < img.pixels.length; i += 4) if (img.pixels[i] < 250) transparentCount++;
    if (transparentCount > 0) fail(`${key} has ${transparentCount} non-opaque pixels`);
    else ok(`${key} is 100% opaque`);
    if (img.width !== 750 || img.height !== 920) fail(`${key}: background must be 750x920, got ${img.width}x${img.height}`);
  }
}

// --- 4. body roots: feet per clip/dir/frame ------------------------------------------------------
// Rules (calibrated on real renders): the pivot (foot point) is the middle of the feet, so the lowest
// opaque pixel of a standing/walking figure lies within [footY-20, footY+16] (side views reach deeper
// because the shoes extend along the depth axis). Seated clips are only bound by the 4 px margin.
// Per direction the lowest pixel may move only a little between frames of a clip (no hopping/sinking),
// and across directions a single frame may differ by at most 16 px.
const BODY_KEYS = ['waiter', 'chef', 'customer', 'customer_2', 'customer.walk', 'customer_2.walk', 'offerer', 'pet.serce', 'pet.tekir', 'pet.marti'];
const SEATED_CLIPS = new Set(['sit']);
for (const key of BODY_KEYS) {
  const entry = manifest.atlases[key];
  const img = decodedMap.get(key);
  if (!entry || !img) continue;
  const [cw, ch] = entry.cell;
  const [footX, footY] = entry.foot;
  const before = failures;
  let worstDir = 0;
  let worstTime = 0;
  for (const [name, c] of Object.entries(entry.clips)) {
    const seated = SEATED_CLIPS.has(name);
    const perDir = entry.dirs.map(() => []);
    for (let f = 0; f < c.frames; f++) {
      const bottoms = [];
      for (let d = 0; d < entry.dirs.length; d++) {
        const { row, col } = physicalCell(c, d, f);
        const b = scanCellBounds(img, col * cw, row * ch, cw, ch);
        if (b.count === 0) continue;
        bottoms.push(b.maxY);
        perDir[d].push(b.maxY);
        if (seated) continue;
        const sc = cw / 128; // walk sheets (80 px cells) are the 128 px cells scaled by 0.625
        if (b.maxY < footY - 20 * sc || b.maxY > footY + 16 * sc) {
          fail(`${key}.${name} dir ${entry.dirs[d]} frame ${f}: lowest pixel y=${b.maxY} is far from foot y=${footY}`);
        }
        // Horizontal root: x-centre of the bottom 8 pixel rows near footX.
        let sx = 0;
        let n = 0;
        for (let y = Math.max(0, b.maxY - 7); y <= b.maxY; y++) {
          for (let x = 0; x < cw; x++) {
            if (img.pixels[((row * ch + y) * img.width + col * cw + x) * 4 + 3] > 8) {
              sx += x;
              n++;
            }
          }
        }
        const cx = n ? sx / n : footX;
        if (Math.abs(cx - footX) > 18 * sc) fail(`${key}.${name} dir ${entry.dirs[d]} frame ${f}: foot x-centre ${cx.toFixed(1)} is far from ${footX}`);
      }
      if (!seated && bottoms.length > 1) {
        const spread = Math.max(...bottoms) - Math.min(...bottoms);
        worstDir = Math.max(worstDir, spread);
        if (spread > 16 * (cw / 128)) fail(`${key}.${name} frame ${f}: foot vertical drift across directions is ${spread}px (${bottoms.join(',')})`);
      }
    }
    for (let d = 0; d < entry.dirs.length; d++) {
      if (perDir[d].length > 1) {
        const t = Math.max(...perDir[d]) - Math.min(...perDir[d]);
        worstTime = Math.max(worstTime, t);
        if (t > 12 * (cw / 128)) fail(`${key}.${name} dir ${entry.dirs[d]}: foot hops/sinks ${t}px between frames (${perDir[d].join(',')})`);
      }
    }
  }
  if (failures === before) ok(`${key}: foot roots near (${footX},${footY}) in every filled frame (cross-direction drift <= ${worstDir}px, frame-to-frame <= ${worstTime}px)`);
}

// --- 5. anchors: waiter tray + chef hand are REQUIRED --------------------------------------------
function verifyAnchor(atlasKey, anchorName, clipName) {
  const entry = manifest.atlases[atlasKey];
  const img = decodedMap.get(atlasKey);
  if (!entry || !img) {
    fail(`Missing ${atlasKey} for anchor verification`);
    return;
  }
  const arr = entry.anchors?.[anchorName];
  const { cols, rows, cw, ch } = gridMap.get(atlasKey);
  if (!Array.isArray(arr) || arr.length !== rows * cols) {
    fail(`${atlasKey}.anchors.${anchorName}: required, length ${arr?.length} !== rows*cols ${rows * cols}`);
    return;
  }
  const c = entry.clips[clipName];
  if (!c) {
    fail(`${atlasKey}: missing clip ${clipName}`);
    return;
  }
  const inClip = new Set();
  for (let d = 0; d < entry.dirs.length; d++) {
    for (let f = 0; f < c.frames; f++) {
      const { row, col } = physicalCell(c, d, f);
      inClip.add(row * cols + col);
    }
  }
  let checked = 0;
  for (let idx = 0; idx < arr.length; idx++) {
    const val = arr[idx];
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    if (inClip.has(idx)) {
      if (!Array.isArray(val) || val.length !== 2 || !val.every(Number.isFinite)) {
        fail(`${atlasKey}.anchors.${anchorName}[${idx}] (${row},${col}): expected [x,y] in ${clipName}`);
        continue;
      }
      checked++;
      const [ax, ay] = val;
      if (ax < 4 || ax > cw - 5 || ay < 4 || ay > ch - 5) fail(`${atlasKey}.anchors.${anchorName}[${idx}]: out of safe bounds [${ax},${ay}]`);
      let found = false;
      for (let dy = -10; dy <= 10 && !found; dy++) {
        for (let dx = -10; dx <= 10 && !found; dx++) {
          const px = col * cw + ax + dx;
          const py = row * ch + ay + dy;
          if (px >= 0 && py >= 0 && px < img.width && py < img.height && img.pixels[(py * img.width + px) * 4 + 3] > 20) found = true;
        }
      }
      if (!found) fail(`${atlasKey}.anchors.${anchorName}[${idx}] (${row},${col}) [${ax},${ay}]: floating away from sprite pixels`);
    } else if (val !== null) {
      fail(`${atlasKey}.anchors.${anchorName}[${idx}] (${row},${col}): must be null outside ${clipName}`);
    }
  }
  ok(`${atlasKey}.anchors.${anchorName}: ${checked} ${clipName} frames, physical index = row*${cols}+col, null elsewhere`);
}
if (manifest.atlases.waiter) verifyAnchor('waiter', 'tray', 'carry');
else if (!PARTIAL) fail('waiter atlas missing');
if (manifest.atlases.chef) verifyAnchor('chef', 'hand', 'cook');
else if (!PARTIAL) fail('chef atlas missing');

// --- 6. clothing parity, same-frame mask, roots, occlusion ---------------------------------------
const SOLE_OVERFLOW_PX = 3;
const SAME_FRAME_MIN = { hat: 0.3, apron: 0.55, shoes: 0.55 }; // share of layer pixels that touch the body (radius 3)
let clothingChecked = 0;
const layerShares = [];
const failuresBeforeClothing = failures;
for (const role of ['waiter', 'chef']) {
  const base = manifest.atlases[role];
  if (!base) continue;
  const baseImg = decodedMap.get(role);
  const baseSat = baseImg ? buildMaskSat(baseImg) : null;
  for (const slot of SLOTS) {
    for (const setId of SETS) {
      const k = `${role}.${slot}.${setId}`;
      const e = manifest.atlases[k];
      if (!e) {
        if (!PARTIAL) fail(`${k}: clothing layer missing`);
        continue;
      }
      clothingChecked++;
      for (const f of ['cell', 'foot', 'density', 'dirs', 'cols', 'clips']) {
        if (JSON.stringify(e[f]) !== JSON.stringify(base[f])) fail(`${k}: ${f} mismatch with ${role}`);
      }
      const img = decodedMap.get(k);
      if (!img || !baseImg || !baseSat) continue;
      if (img.width !== baseImg.width || img.height !== baseImg.height) {
        fail(`${k}: PNG size ${img.width}x${img.height} differs from ${role} ${baseImg.width}x${baseImg.height}`);
        continue;
      }
      const { cw, ch } = gridMap.get(role);
      // Same-frame mask: layer pixels must sit on/against the body pixels of the SAME physical cell.
      let layerPx = 0;
      let touching = 0;
      let rootWorst = 0;
      for (const [cname, c] of Object.entries(base.clips)) {
        for (let d = 0; d < base.dirs.length; d++) {
          for (let f = 0; f < c.frames; f++) {
            const { row, col } = physicalCell(c, d, f);
            const x0 = col * cw;
            const y0 = row * ch;
            for (let y = 0; y < ch; y++) {
              for (let x = 0; x < cw; x++) {
                if (img.pixels[((y0 + y) * img.width + x0 + x) * 4 + 3] > 40) {
                  layerPx++;
                  if (windowCount(baseSat, x0 + x - 3, y0 + y - 3, x0 + x + 3, y0 + y + 3) > 0) touching++;
                }
              }
            }
            if (slot === 'shoes') {
              const lb = scanCellBounds(img, x0, y0, cw, ch);
              const bb = scanCellBounds(baseImg, x0, y0, cw, ch);
              if (lb.count > 0 && bb.count > 0) {
                const diff = Math.abs(lb.maxY - bb.maxY);
                rootWorst = Math.max(rootWorst, diff);
                if (diff > 6) fail(`${k} ${cname} dir ${base.dirs[d]} frame ${f}: shoe root y=${lb.maxY} differs ${diff}px from body root y=${bb.maxY}`);
                // The sole must not overflow the body footprint (down or sideways).
                if (lb.maxY > bb.maxY + SOLE_OVERFLOW_PX) fail(`${k} ${cname} dir ${base.dirs[d]} frame ${f}: sole overflows ${lb.maxY - bb.maxY}px below the body feet`);
                if (lb.minX < bb.minX - SOLE_OVERFLOW_PX || lb.maxX > bb.maxX + SOLE_OVERFLOW_PX) fail(`${k} ${cname} dir ${base.dirs[d]} frame ${f}: shoe layer sticks out sideways of the body (${lb.minX}..${lb.maxX} vs ${bb.minX}..${bb.maxX})`);
              }
            }
          }
        }
      }
      const share = layerPx ? touching / layerPx : 0;
      if (layerPx === 0) fail(`${k}: layer has no visible pixel at all`);
      else if (share < SAME_FRAME_MIN[slot]) fail(`${k}: only ${(share * 100).toFixed(1)}% of layer pixels touch the body in the same frame (min ${(SAME_FRAME_MIN[slot] * 100).toFixed(0)}%) - layer is not registered to the body`);
      layerShares.push(`${k}=${(share * 100).toFixed(0)}%`);

      // Back-view depth occlusion for the waiter apron: N (back) must show less apron than S (front).
      if (slot === 'apron' && role === 'waiter') {
        const iN = base.dirs.indexOf('N');
        const iS = base.dirs.indexOf('S');
        const iSE = base.dirs.indexOf('SE');
        const px = (dirIdx, clipName) => {
          const c = base.clips[clipName];
          const { row, col } = physicalCell(c, dirIdx, 0);
          return scanCellBounds(img, col * cw, row * ch, cw, ch).count;
        };
        for (const clipName of ['idle', 'walk', 'carry']) {
          const nPx = px(iN, clipName);
          const sPx = px(iS, clipName);
          const sePx = px(iSE, clipName);
          if (!(nPx < sPx && nPx < sePx)) fail(`${k} ${clipName}: back-view depth occlusion failed (S=${sPx}px, SE=${sePx}px, N=${nPx}px)`);
        }
      }
    }
  }
}
if (clothingChecked > 0) {
  console.log(`INFO: same-frame body contact per layer: ${layerShares.join(' ')}`);
  if (!PARTIAL && clothingChecked !== 18) fail(`expected 18 clothing masks, checked ${clothingChecked}`);
  if (failures === failuresBeforeClothing) ok(`Verified ${clothingChecked} depth-masked clothing layers (manifest parity, same-frame mask, shoe roots, back-view occlusion)`);
}

// --- 7. twelve collection icons: visible alpha area -----------------------------------------------
{
  let minCover = 1;
  let iconsChecked = 0;
  for (const k of ICON_KEYS) {
    const entry = manifest.atlases[k];
    const img = decodedMap.get(k);
    if (!entry || !img) {
      if (!PARTIAL) fail(`collection icon ${k} missing`);
      continue;
    }
    iconsChecked++;
    const [cw, ch] = entry.cell;
    const b = scanCellBounds(img, 0, 0, cw, ch);
    const cover = b.count / (cw * ch);
    const bw = b.maxX - b.minX + 1;
    const bh = b.maxY - b.minY + 1;
    minCover = Math.min(minCover, cover);
    if (b.count === 0) fail(`${k}: icon is fully transparent`);
    else {
      if (cover < 0.1) fail(`${k}: visible alpha area ${(cover * 100).toFixed(1)}% of the cell is below 10%`);
      if (Math.max(bw, bh) < 0.5 * cw) fail(`${k}: visible content ${bw}x${bh} is smaller than half of the ${cw}px cell`);
      if (bw * bh < 0.2 * cw * ch) fail(`${k}: visible bounding box covers only ${((bw * bh * 100) / (cw * ch)).toFixed(1)}% of the cell`);
    }
  }
  if (iconsChecked === ICON_KEYS.length || (PARTIAL && iconsChecked > 0)) ok(`12 collection icons have visible content (min alpha coverage ${(minCover * 100).toFixed(1)}%)`);
}

// --- 7b. counts and distinct city art ------------------------------------------------------------
if (!PARTIAL && PROFILE === 'wave2') {
  const wEntry = manifest.atlases.waiter;
  const cEntry = manifest.atlases.chef;
  const trays = wEntry ? (wEntry.anchors?.tray ?? []).filter((v) => Array.isArray(v)).length : 0;
  const hands = cEntry ? (cEntry.anchors?.hand ?? []).filter((v) => Array.isArray(v)).length : 0;
  if (trays !== 48) fail(`expected 48 tray anchors, found ${trays}`);
  if (hands !== 12) fail(`expected 12 hand anchors, found ${hands}`);
  const rooms = atlasEntries.filter(([k]) => /^room\.[a-z]{2}\.bg$/.test(k)).length;
  if (rooms !== 6) fail(`expected 6 opaque room backgrounds, found ${rooms}`);
  // Every city (active or not) is verified: per-city completeness and specs from the frozen table.
  for (const cc of CITIES) {
    const rules = cityKeyRules(cc);
    for (const [k, r] of Object.entries(rules)) {
      const e = manifest.atlases[k];
      if (!e) {
        fail(`${k}: city asset missing`);
        continue;
      }
      if (JSON.stringify(e.cell) !== JSON.stringify(r.cell)) fail(`${k}: cell must be ${r.cell.join('x')}`);
      if (JSON.stringify(e.foot) !== JSON.stringify(r.foot)) fail(`${k}: foot must be ${r.foot.join(',')}`);
      if (e.density !== r.density) fail(`${k}: density must be ${r.density}`);
      if (e.file !== r.file) fail(`${k}: file must be ${r.file}`);
    }
  }
  // No shared bowl / copy of another city's art: pixel hashes of all dish.* and equip.* must differ.
  const seen = new Map();
  let hashed = 0;
  for (const [k] of atlasEntries) {
    if (!/^(dish|equip)\./.test(k)) continue;
    const img = decodedMap.get(k);
    if (!img) continue;
    const h = crypto.createHash('sha1').update(img.pixels).digest('hex');
    hashed++;
    if (seen.has(h)) fail(`${k} and ${seen.get(h)} have identical pixels (copied or renamed model)`);
    else seen.set(h, k);
  }
  ok(`48 trays, 12 hands, 6 opaque rooms, 6 cities complete; ${hashed} dish/equip images pairwise distinct`);
}

// --- 8. simultaneous decoded memory budget --------------------------------------------------------
// W*H*4 per decoded sheet. Shared textures are counted once; staff = heaviest equipped set; guests = both customers,
// both walk sheets, the visitor and ONE companion; the room group is the shared textures plus ONE active city
// (every city is evaluated separately); the whole-bundle number over all cities is printed for the package count.
const bytesOf = (k) => {
  const img = decodedMap.get(k);
  return img ? img.width * img.height * 4 : 0;
};
const keys = atlasEntries.map(([k]) => k);
const staffOf = (role) => {
  const parts = [bytesOf(role)];
  for (const slot of SLOTS) parts.push(Math.max(0, ...SETS.map((s) => bytesOf(`${role}.${slot}.${s}`))));
  return parts.reduce((a, b) => a + b, 0);
};
const bStaff = staffOf('waiter') + staffOf('chef');
const petBytes = Math.max(0, ...keys.filter((k) => /^pet\./.test(k)).map(bytesOf));
const bWalk = WALK_KEYS.reduce((a, k) => a + bytesOf(k), 0);
const bGuest = bytesOf('customer') + bytesOf('customer_2') + bWalk + bytesOf('offerer') + petBytes;
const cityOfKey = (k) => /^(?:room|equip|dish)\.([a-z]{2})\./.exec(k)?.[1] ?? null;
const sharedRoomKeys = keys.filter((k) => /^(prop\.|icon\.)/.test(k));
const cityKeys = (cc) => keys.filter((k) => cityOfKey(k) === cc);
const uiKeys = keys.filter((k) => /^(crate\.|key\.|item_)/.test(k));
const known = (k) =>
  /^(waiter|chef)(\.|$)/.test(k) || /^(customer|customer_2)(\.walk)?$/.test(k) || k === 'offerer' || /^pet\./.test(k) || sharedRoomKeys.includes(k) || cityOfKey(k) !== null || uiKeys.includes(k);
for (const k of keys) if (!known(k)) fail(`${k}: not assigned to any memory budget group`);
const sum = (ks) => ks.reduce((a, k) => a + bytesOf(k), 0);
const bShared = sum(sharedRoomKeys);
const bUi = sum(uiKeys);
const cityBytes = Object.fromEntries(CITIES.map((cc) => [cc, sum(cityKeys(cc))]).filter(([, b]) => b > 0));
const roomOf = (cc) => bShared + (cityBytes[cc] ?? 0);
const worstCity = Object.keys(cityBytes).sort((a, b) => cityBytes[b] - cityBytes[a])[0] ?? 'tr';
const bRoom = roomOf(worstCity);
const bTotal = bStaff + bGuest + bRoom + bUi;
const bBundle = sum(keys);
const fmt = (b) => `${(b / MiB).toFixed(3)} MiB`;
console.log('\n--- Simultaneous Decoded Memory Budget (RGBA8888 W*H*4, one active city) ---');
console.log(`  Staff, heaviest equipped set (waiter+chef, body + 3 layers each): ${fmt(bStaff)} / ${LIMITS.staff}.000 MiB`);
console.log(`  Guests (2 customers + 2 walk sheets ${fmt(bWalk)} + visitor + 1 companion): ${fmt(bGuest)} / ${LIMITS.guests}.000 MiB (target 9.78125)`);
console.log(`  Room: shared ${fmt(bShared)} (${sharedRoomKeys.length} sheets) + active city, worst = ${worstCity}: ${fmt(bRoom)} / ${LIMITS.room}.000 MiB`);
for (const cc of Object.keys(cityBytes)) console.log(`    city ${cc}: local ${fmt(cityBytes[cc])} -> room ${fmt(roomOf(cc))}`);
console.log(`  UI crates/keys/12 collection icons (${uiKeys.length} sheets)                : ${fmt(bUi)} / ${LIMITS.ui}.000 MiB`);
console.log(`  GRAND TOTAL (one city)                                          : ${fmt(bTotal)} / ${LIMITS.total}.000 MiB`);
console.log(`  Package count, all ${keys.length} decoded sheets of every city (not simultaneous) : ${fmt(bBundle)}`);
let diskBytes = 0;
for (const [, e] of atlasEntries) if (fs.existsSync(path.join(tur3Dir, e.file ?? ''))) diskBytes += fs.statSync(path.join(tur3Dir, e.file)).size;
console.log(`  Package count, compressed PNG bytes on disk                      : ${fmt(diskBytes)}`);
if (!PARTIAL) {
  if (bStaff > LIMITS.staff * MiB) fail(`Staff + gear memory ${fmt(bStaff)} exceeds ${LIMITS.staff} MiB`);
  if (bGuest > LIMITS.guests * MiB) fail(`Guests memory ${fmt(bGuest)} exceeds ${LIMITS.guests} MiB`);
  for (const cc of Object.keys(cityBytes)) if (roomOf(cc) > LIMITS.room * MiB) fail(`Room memory for city ${cc} ${fmt(roomOf(cc))} exceeds ${LIMITS.room} MiB`);
  if (bUi > LIMITS.ui * MiB) fail(`UI memory ${fmt(bUi)} exceeds ${LIMITS.ui} MiB`);
  if (bTotal > LIMITS.total * MiB) fail(`Grand total memory ${fmt(bTotal)} exceeds ${LIMITS.total} MiB`);
  if (PROFILE === 'wave2' && bWalk !== 819200) fail(`walk sheets must add exactly 819200 bytes, got ${bWalk}`);
} else console.log('  (PARTIAL trial: limits not asserted)');

console.log(`\nSummary: ${failures} failures, ${warnings} warnings across ${atlasEntries.length} assets${PARTIAL ? ' (PARTIAL, not an acceptance result)' : ''}.`);
if (failures > 0) process.exit(1);
