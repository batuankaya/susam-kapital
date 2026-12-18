/* global __dirname, __filename */
/* Balance simulation runner: node scripts/balance.js [seeds=1000] [outFile]
 * Compiles src/engine/balance/sim.ts with tsc to a temp dir, then fans configs out to worker threads. */
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const fs = require('fs');

const OUT = isMainThread ? fs.mkdtempSync(path.join(os.tmpdir(), 'susam-balance-')) : workerData.out;
function load() { return require(path.join(OUT, 'engine/balance/sim.js')); }
function loadBuildInfo() { return require(path.join(OUT, 'services/buildInfo.js')); }

function pct(arr, p) {
  const a = [...arr].sort((x, y) => x - y);
  if (!a.length) return null;
  return a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
}
const dist = (arr) => ({ p10: pct(arr, 10), p50: pct(arr, 50), p90: pct(arr, 90) });

if (!isMainThread) {
  const { runBalanceSim } = load();
  const { cfg, from, to } = workerData;
  const res = [];
  for (let seed = from; seed < to; seed++) {
    const r = runBalanceSim({ ...cfg, seed });
    res.push({
      cities: r.cities.map((c) => [c.activeSec, c.wallSec, c.maxWaitSec, c.purchases]),
      totalActiveSec: r.totalActiveSec, totalWallSec: r.totalWallSec,
      firstPurchaseSec: r.firstPurchaseSec,
      firstMasteryActiveSec: r.firstMasteryActiveSec,
      firstMasteryWallSec: r.firstMasteryWallSec,
      at5min: r.at5min, endOfDay0: r.endOfDay0,
      deadlock: r.deadlock, forced: r.forcedPayments, mastery: r.masteryPointsEnd,
      visitorShown: r.visitorShown,
      visitorBoostVisits: r.visitorBoostVisits,
      visitorCashVisits: r.visitorCashVisits,
      visitorDeclinedVisits: r.visitorDeclinedVisits,
      log: seed === 1 ? r.purchaseLog : undefined,
    });
  }
  parentPort.postMessage(res);
} else {
  main();
}

function main() {

const seeds = Number(process.argv[2] || 1000);
const outFile = process.argv[3] || path.join(__dirname, 'balance-report.json');
if (!Number.isSafeInteger(seeds) || seeds < 1) throw new Error('Seeds must be a positive integer');
execFileSync(process.execPath, [
  require.resolve('typescript/bin/tsc'),
  'src/engine/balance/sim.ts',
  'src/services/buildInfo.ts',
  '--rootDir', 'src',
  '--outDir', OUT,
  '--module', 'commonjs',
  '--target', 'es2020',
  '--skipLibCheck',
  '--moduleResolution', 'node10',
  '--ignoreDeprecations', '6.0',
  '--esModuleInterop',
  '--ignoreConfig',
  '--strict',
], { stdio: 'inherit', cwd: path.join(__dirname, '..') });

const { BUILD, BALANCE_VERSION } = loadBuildInfo();
const strategies = ['payback', 'cheapest', 'complete_first', 'random'];
const configs = [];
for (const st of strategies) for (const inter of [true, false]) configs.push({ strategy: st, group: 'continuous', interaction: inter });
for (const grp of ['ads', 'decliner', 'd0', 'd0_ads', 'gap8h', 'gap24h', 'skips']) for (const inter of [true, false]) configs.push({ strategy: 'payback', group: grp, interaction: inter });

const nCpu = Math.max(1, os.cpus().length - 1);
function runConfig(cfg) {
  return new Promise((resolve, reject) => {
    const chunk = Math.ceil(seeds / nCpu);
    const parts = [];
    let done = 0, n = 0;
    for (let w = 0; w < nCpu; w++) {
      const from = 1 + w * chunk, to = Math.min(seeds + 1, from + chunk);
      if (from >= to) continue;
      n++;
      const wk = new Worker(__filename, { workerData: { cfg, from, to, out: OUT } });
      wk.on('message', (m) => { parts.push(...m); if (++done === n) resolve(parts); });
      wk.on('error', reject);
    }
  });
}

(async () => {
  const report = {
    build: BUILD,
    balanceVersion: BALANCE_VERSION,
    seeds,
    seedRange: [1, seeds],
    generatedAt: new Date().toISOString(),
    configs: [],
  };
  for (const cfg of configs) {
    const t0 = Date.now();
    const runs = await runConfig(cfg);
    const nCities = Math.max(...runs.map((r) => r.cities.length));
    const per = [];
    for (let c = 0; c < nCities; c++) {
      const rs = runs.filter((r) => r.cities.length > c);
      per.push({
        stop: c, active_min: Object.fromEntries(Object.entries(dist(rs.map((r) => r.cities[c][0] / 60))).map(([k, v]) => [k, +v.toFixed(1)])),
        wall_h: Object.fromEntries(Object.entries(dist(rs.map((r) => r.cities[c][1] / 3600))).map(([k, v]) => [k, +v.toFixed(2)])),
        maxWait_s: Object.fromEntries(Object.entries(dist(rs.map((r) => r.cities[c][2]))).map(([k, v]) => [k, +v.toFixed(0)])),
        purchases_p50: pct(rs.map((r) => r.cities[c][3]), 50),
      });
    }
    const fDec = (a, d = 1) => Object.fromEntries(Object.entries(dist(a)).map(([k, v]) => [k, v === null ? null : +v.toFixed(d)]));
    const f = (a) => fDec(a, 1);
    const d0Runs = runs.filter((r) => r.endOfDay0);
    const e = {
      cfg, runs: runs.length, deadlocks: runs.filter((r) => r.deadlock).length, forcedPayments: runs.reduce((a, r) => a + r.forced, 0),
      totalActive_min: f(runs.map((r) => r.totalActiveSec / 60)), totalWall_h: f(runs.map((r) => r.totalWallSec / 3600)),
      firstTravelActive_min: f(runs.filter((r) => r.cities.length > 0).map((r) => r.cities[0][0] / 60)),
      firstTravelWall_h: f(runs.filter((r) => r.cities.length > 0).map((r) => r.cities[0][1] / 3600)),
      firstPurchase_s: f(runs.map((r) => r.firstPurchaseSec).filter((x) => x != null)),
      firstMasteryActive_min: f(runs.map((r) => r.firstMasteryActiveSec).filter((x) => x != null).map((x) => x / 60)),
      firstMasteryWall_h: fDec(runs.map((r) => r.firstMasteryWallSec).filter((x) => x != null).map((x) => x / 3600), 2),
      at5min_p50: runs[0] && runs.filter((r) => r.at5min).length ? {
        tables: pct(runs.filter((r) => r.at5min).map((r) => r.at5min.tables), 50), chefs: pct(runs.filter((r) => r.at5min).map((r) => r.at5min.chefs), 50),
        waiters: pct(runs.filter((r) => r.at5min).map((r) => r.at5min.waiters), 50), open: pct(runs.filter((r) => r.at5min).map((r) => r.at5min.open), 50),
        complete: pct(runs.filter((r) => r.at5min).map((r) => r.at5min.complete), 50) } : null,
      endOfDay0_p50: d0Runs.length ? {
        open: pct(d0Runs.map((r) => r.endOfDay0.open), 50), complete: pct(d0Runs.map((r) => r.endOfDay0.complete), 50),
        mastery: pct(d0Runs.map((r) => r.endOfDay0.masteryPoints), 50) } : null,
      endOfDay0_dist: d0Runs.length ? {
        open: dist(d0Runs.map((r) => r.endOfDay0.open)),
        complete: dist(d0Runs.map((r) => r.endOfDay0.complete)),
        mastery: dist(d0Runs.map((r) => r.endOfDay0.masteryPoints)),
      } : null,
      visitors: {
        shown: dist(runs.map((r) => r.visitorShown)),
        boost: dist(runs.map((r) => r.visitorBoostVisits)),
        cash: dist(runs.map((r) => r.visitorCashVisits)),
        declined: dist(runs.map((r) => r.visitorDeclinedVisits)),
      },
      perStop: per, sampleLog: runs.find((r) => r.log)?.log,
      secs: +((Date.now() - t0) / 1000).toFixed(1),
    };
    report.configs.push(e);
    console.log(`${cfg.strategy}/${cfg.group}/${cfg.interaction ? 'hand' : 'nohand'} first=${e.firstTravelActive_min.p50}min total=${e.totalActive_min.p50}min deadlock=${e.deadlocks} (${e.secs}s)`);
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
  console.log('written', outFile);
})();
}
