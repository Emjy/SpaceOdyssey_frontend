// Banc de perf : temps avant affichage de la scène et mémoire JS, sur données simulées.
// Usage : node scripts/bench/perf.mjs --port 3201 --runs 3 [--out f.json] [--compare ref.json]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { writeFixtures, mockApi } from './fixtures.mjs';

const { values: args } = parseArgs({ options: {
    port: { type: 'string', default: '3201' }, runs: { type: 'string', default: '3' },
    out: { type: 'string' }, compare: { type: 'string' },
} });
const TOLERANCE = 1.10;

async function runOnce(dir) {
    const browser = await chromium.launch({ args: ['--enable-precise-memory-info', '--js-flags=--expose-gc', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await mockApi(page, dir, { exoplanets: 2500, galaxies: 4000 });
    const t0 = Date.now();
    await page.goto(`http://localhost:${args.port}/`);
    await page.waitForSelector('canvas', { timeout: 60000 });
    const tCanvasMs = Date.now() - t0;
    await page.waitForTimeout(9000);
    // Mémoire retenue : on force le ramasse-miettes, sinon la mesure dépend surtout des déchets en attente.
    const heapMB = await page.evaluate(() => { window.gc(); window.gc(); return performance.memory.usedJSHeapSize / 1e6; });
    await browser.close();
    return { tCanvasMs, heapMB };
}

const dir = await writeFixtures(fs.mkdtempSync(path.join(os.tmpdir(), 'space-bench-')));
const runs = [];
for (let i = 0; i < Number(args.runs); i++) runs.push(await runOnce(dir));
const mean = (k) => runs.reduce((s, r) => s + r[k], 0) / runs.length;
const result = { tCanvasMs: Math.round(mean('tCanvasMs')), heapMB: +mean('heapMB').toFixed(1), runs };
console.log(JSON.stringify(result));
if (args.out) { fs.mkdirSync(path.dirname(args.out), { recursive: true }); fs.writeFileSync(args.out, JSON.stringify(result, null, 2)); }
if (args.compare) {
    const ref = JSON.parse(fs.readFileSync(args.compare, 'utf8'));
    const failures = ['tCanvasMs', 'heapMB'].filter((k) => result[k] > ref[k] * TOLERANCE);
    console.log(`référence ${JSON.stringify({ tCanvasMs: ref.tCanvasMs, heapMB: ref.heapMB })}`);
    if (failures.length) { console.error(`ÉCHEC perf (> +10 %) : ${failures.join(', ')}`); process.exit(1); }
    console.log('perf OK (≤ +10 %)');
}
