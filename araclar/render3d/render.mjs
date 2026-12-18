// Usage: node render.mjs <job.json> [--out-dir <dir>] [--palette A|B] [--only key,prefix*]
// Job = composite (parts + inline jobs) resolved by job_contract.mjs, shared with verify.mjs. Never cleans, never overwrites.
// --out-dir overrides config.outDir (resolved against the mobil_oyun project root, same as verify.mjs).
// Serves the mobil_oyun folder, opens page.html in headless Chrome, renders all
// transparent PNG atlases/sprites, and writes manifest.json + sources.ts per v1 contract.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { atlasGrid, validateClipLayout, clipColStart, DIRS_8 } from './palette.mjs';
import { loadJob, parseOnly } from './job_contract.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..'); // mobil_oyun
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
};

// --- argv: <job.json> [--out-dir <dir>] [--palette A|B] [--only a,b*] ---------------------------
const argv = process.argv.slice(2);
let jobPath = null;
let outDirArg = null;
let paletteArg = null;
let onlyArg = null;
const need = (name, v) => {
  if (!v) {
    console.error(`${name} needs a value`);
    process.exit(1);
  }
  return v;
};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--out-dir') outDirArg = need(a, argv[++i]);
  else if (a.startsWith('--out-dir=')) outDirArg = need('--out-dir', a.slice(10));
  else if (a === '--palette') paletteArg = need(a, argv[++i]);
  else if (a.startsWith('--palette=')) paletteArg = need('--palette', a.slice(10));
  else if (a === '--only') onlyArg = need(a, argv[++i]);
  else if (a.startsWith('--only=')) onlyArg = need('--only', a.slice(7));
  else if (a.startsWith('--')) {
    console.error(`Unknown option: ${a}`);
    process.exit(1);
  } else if (!jobPath) jobPath = a;
  else {
    console.error(`Unexpected argument: ${a}`);
    process.exit(1);
  }
}
if (!jobPath) {
  console.error('Usage: node render.mjs <job.json> [--out-dir <dir>] [--palette A|B] [--only key,prefix*]');
  process.exit(1);
}
if (paletteArg && !['A', 'B'].includes(paletteArg)) {
  console.error('--palette must be A or B');
  process.exit(1);
}

let config;
try {
  config = loadJob(path.resolve(process.cwd(), jobPath), { only: parseOnly(onlyArg), palette: paletteArg ?? undefined });
} catch (e) {
  console.error('JOB ERROR:\n' + e.message);
  process.exit(1);
}
const outDirRel = outDirArg ?? config.outDir ?? 'app/assets/tur3';
const outDirAbs = path.resolve(root, outDirRel);
if (outDirAbs === root || root.startsWith(outDirAbs + path.sep)) {
  console.error(`Refusing out dir that is the project root or one of its parents: ${outDirAbs}`);
  process.exit(1);
}
// Never produce into a filled target and never delete anything: the target must not exist or be empty.
if (fs.existsSync(outDirAbs)) {
  if (!fs.statSync(outDirAbs).isDirectory() || fs.readdirSync(outDirAbs).length > 0) {
    console.error(`render: hedef dizin dolu veya dizin degil, uretim reddedildi (yeni bos dizin ver): ${outDirAbs}`);
    process.exit(1);
  }
}
console.log(
  `render target: ${outDirAbs} (profile=${config.profile}, ${config.jobs.length}/${config.totalKeys} keys${config.partial ? ', PARTIAL' : ''}, palette=${config.palette}, clean=off, source=${outDirArg ? '--out-dir' : 'job.outDir'})`
);
console.log(`job sources: ${config.sources.map((f) => path.relative(root, f)).join(', ')}`);

// --- pre-flight: layout of every animated job (overlap, bounds), nothing is written yet -----------
const preflightErrors = [];
for (const job of config.jobs ?? []) {
  if (job.type === 'static') continue;
  const dirs = job.dirs ?? [];
  for (const d of dirs) if (!DIRS_8.includes(d)) preflightErrors.push(`${job.key}: unknown dir ${d}`);
  const { rows, cols } = atlasGrid(job.clips ?? [], dirs.length, job.cols);
  preflightErrors.push(...validateClipLayout(job.key, job.clips ?? [], dirs.length, cols, rows));
  if (job.cols !== undefined && atlasGrid(job.clips, dirs.length).cols > job.cols) {
    preflightErrors.push(`${job.key}: job.cols ${job.cols} smaller than clips need`);
  }
}
if (preflightErrors.length) {
  for (const e of preflightErrors) console.error('LAYOUT ERROR:', e);
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }
  const p = path.join(root, pathname);
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] ?? 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const manifest = {
  version: 1,
  atlases: {},
};
const rendered = [];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu'],
});

try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log('[page]', m.text()));
  page.on('pageerror', (e) => {
    console.error('[page error]', e.message);
  });
  await page.goto(`${base}/araclar/render3d/page.html`);
  await page.waitForFunction('window.ready === true');

  const jobs = config.jobs ?? [];
  for (const job of jobs) {
    let result;
    if (job.type === 'character') {
      result = await page.evaluate(
        (o) => window.renderCharacterAtlas(o),
        { ...job, model: '/' + job.model }
      );
    } else if (job.type === 'pet') {
      result = await page.evaluate((o) => window.renderPetAtlas(o), job);
    } else if (job.type === 'static') {
      result = await page.evaluate((o) => window.renderStaticAsset(o), job);
    } else {
      throw new Error(`Unsupported job type: ${job.type} (${job.key})`);
    }

    const [cw, ch] = job.cell;
    if (result.width % cw !== 0 || result.height % ch !== 0) {
      throw new Error(`${job.key}: ${result.width}x${result.height} is not a multiple of cell ${cw}x${ch}`);
    }
    const cols = result.width / cw;
    const rows = result.height / ch;
    if (result.width > 2048 || result.height > 2048) {
      throw new Error(`${job.key}: ${result.width}x${result.height} exceeds 2048x2048`);
    }

    // Build frozen v1 manifest entry (+ optional colStart / cols)
    const clipsMap = {};
    if (job.type === 'static') {
      clipsMap.still = { row: 0, colStart: 0, frames: 1, fps: 1, loop: false };
    } else {
      for (const c of job.clips) {
        clipsMap[c.name] = {
          row: c.row,
          colStart: clipColStart(c),
          frames: c.frames,
          fps: c.fps,
          loop: Boolean(c.loop),
        };
      }
    }

    const entry = {
      file: job.file,
      cell: job.cell,
      foot: job.foot,
      density: job.density ?? 2,
      dirs: job.type === 'static' ? ['SE'] : job.dirs,
      cols,
      clips: clipsMap,
    };

    if (job.type !== 'static') {
      const errs = validateClipLayout(job.key, job.clips, entry.dirs.length, cols, rows);
      if (errs.length) throw new Error(errs.join('; '));
      if (typeof result.maxScreenErrDeg === 'number' && result.maxScreenErrDeg > 1.5) {
        throw new Error(`${job.key}: screen direction error ${result.maxScreenErrDeg} deg`);
      }
    }

    if (result.anchors && Object.keys(result.anchors).length > 0) {
      entry.anchors = result.anchors;
    }
    // Required anchors: tray for any waiter carry clip, hand for any chef cook clip.
    if (job.type === 'character' && !job.depthMaskOnly) {
      const need = [];
      if (job.hasTray) need.push(['tray', 'carry']);
      if (job.hasHandAnchor) need.push(['hand', 'cook']);
      for (const [aName, clipName] of need) {
        const clip = job.clips.find((c) => c.name === clipName);
        const arr = entry.anchors?.[aName];
        if (!clip) throw new Error(`${job.key}: ${aName} anchor requires clip ${clipName}`);
        if (!Array.isArray(arr) || arr.length !== rows * cols) {
          throw new Error(`${job.key}.anchors.${aName}: expected length ${rows * cols}, got ${arr?.length}`);
        }
        for (let d = 0; d < entry.dirs.length; d++) {
          for (let f = 0; f < clip.frames; f++) {
            const idx = (clip.row + d) * cols + clipColStart(clip) + f;
            if (!Array.isArray(arr[idx])) throw new Error(`${job.key}.anchors.${aName}[${idx}] missing`);
          }
        }
      }
    }

    rendered.push({ job, entry, result });
    manifest.atlases[job.key] = entry;
    const memKiB = ((result.width * result.height * 4) / 1024).toFixed(0);
    const facing = result.front ? ` front=${JSON.stringify(result.front)} screenErr=${result.maxScreenErrDeg?.toFixed(3)}deg` : '';
    console.log(`rendered ${job.key} -> ${job.file} (${result.width}x${result.height}, cols=${cols}, ${memKiB} KiB)${facing}`);
  }
} finally {
  await browser.close();
  server.close();
}

// Everything rendered and validated: only now touch the (empty) output directory.
fs.mkdirSync(outDirAbs, { recursive: true });
for (const { job, result } of rendered) {
  const outPath = path.join(outDirAbs, job.file);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  if (fs.existsSync(outPath)) throw new Error(`refusing to overwrite ${outPath}`);
  fs.writeFileSync(outPath, Buffer.from(result.dataUrl.split(',')[1], 'base64'), { flag: 'wx' });
  console.log(`wrote ${job.key} -> ${path.relative(root, outPath)}`);
}

// Write manifest.json
const manifestPath = path.join(outDirAbs, 'manifest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log('wrote', path.relative(root, manifestPath));

// Write strict TypeScript sources.ts with static require() mapping (no dynamic paths!)
const keys = Object.keys(manifest.atlases);
const keyAliases = config.iconAliases ?? {};
const lines = [
  '/**',
  ' * Auto-generated by araclar/render3d/render.mjs — Susam Kapital Tur 3 Atlas Contract v1 (+ optional clip.colStart / entry.cols, 8 directions).',
  ' * Static Metro require() map: no dynamic path resolution.',
  ' */',
  '',
  "export type AtlasDir = 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'N' | 'NE';",
  '',
  'export interface AtlasClipSpec {',
  '  readonly row: number;',
  '  /** First physical column of the clip (optional, default 0). Column = colStart + local frame. */',
  '  readonly colStart?: number;',
  '  readonly frames: number;',
  '  readonly fps: number;',
  '  readonly loop: boolean;',
  '}',
  '',
  'export type AnchorPoint = readonly [number, number] | null;',
  '',
  'export interface AtlasEntry {',
  '  readonly file: string;',
  '  readonly cell: readonly [number, number];',
  '  readonly foot: readonly [number, number];',
  '  readonly density: number;',
  '  readonly dirs: readonly AtlasDir[];',
  '  /** Real column count (PNG width / cell width). Optional on old manifests. */',
  '  readonly cols?: number;',
  '  readonly clips: Readonly<Record<string, AtlasClipSpec>>;',
  '  /** Index = (clip.row + dirIndex) * cols + (colStart + localFrame); null for empty cells. */',
  '  readonly anchors?: Readonly<Record<string, readonly AnchorPoint[]>>;',
  '}',
  '',
  'export interface AtlasManifest {',
  '  readonly version: 1;',
  '  readonly atlases: Readonly<Record<AtlasKey, AtlasEntry>>;',
  '}',
  '',
  'export const ATLAS_SOURCES = {',
  ...keys.map((k) => {
    const f = manifest.atlases[k].file;
    const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : `'${k}'`;
    return `  ${safeKey}: require('./${f}') as number,`;
  }),
  '} as const;',
  '',
  'export type AtlasKey = keyof typeof ATLAS_SOURCES;',
  '',
  'export const ATLAS_KEYS: readonly AtlasKey[] = Object.keys(ATLAS_SOURCES) as AtlasKey[];',
  '',
  "export const ATLAS_MANIFEST: AtlasManifest = require('./manifest.json') as AtlasManifest;",
  '',
  '/** Lookup static require() asset ID by manifest file name (e.g. "waiter.png"). */',
  'export const FILE_SOURCES: Readonly<Record<string, number>> = {',
  ...keys.map((k) => {
    const f = manifest.atlases[k].file;
    return `  '${f}': ATLAS_SOURCES['${k}'],`;
  }),
  '};',
  '',
  '/** Lookup static require() asset ID by UI icon key (supports Neon-1/2/3 naming aliases). */',
  'export const ICON_SOURCES: Readonly<Record<string, number>> = {',
  ...keys.map((k) => `  '${k}': ATLAS_SOURCES['${k}'],`),
  ...Object.entries(keyAliases)
    .filter(([, target]) => target in manifest.atlases)
    .map(([alias, target]) => `  '${alias}': ATLAS_SOURCES['${target}'],`),
  '};',
  '',
  'export function getAtlasSource(key: AtlasKey): number {',
  '  return ATLAS_SOURCES[key];',
  '}',
  '',
  'export function getAtlasEntry(key: AtlasKey): AtlasEntry {',
  '  return ATLAS_MANIFEST.atlases[key];',
  '}',
  '',
  'export default FILE_SOURCES;',
  '',
];

const sourcesPath = path.join(outDirAbs, 'sources.ts');
fs.writeFileSync(sourcesPath, lines.join('\n'), 'utf8');
console.log('wrote', path.relative(root, sourcesPath));
