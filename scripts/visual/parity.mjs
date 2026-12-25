// Parité visuelle : capture des scénarios (mode test déterministe) et comparaison pixel à pixel.
// Usage :
//   node scripts/visual/parity.mjs --capture <dir> --port <port>
//   node scripts/visual/parity.mjs --compare <dirA> <dirB>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { writeFixtures, mockApi } from '../bench/fixtures.mjs';
import { SCENARIOS, stepFrames } from './scenarios.mjs';

const MAX_DIFF_RATIO = 0.005; // 0,5 % de pixels différents au plus par capture
const PIXEL_THRESHOLD = 0.1;

const { values: args, positionals } = parseArgs({
    allowPositionals: true,
    options: { capture: { type: 'string' }, compare: { type: 'string' }, port: { type: 'string', default: '3201' } },
});

async function capture(outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    const dataDir = await writeFixtures(fs.mkdtempSync(path.join(os.tmpdir(), 'space-parity-')));
    const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await mockApi(page, dataDir);
    await page.goto(`http://localhost:${args.port}/?test=1`);
    await page.waitForSelector('canvas', { timeout: 60000 });
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => window.__SPACE_TEST__ !== undefined);
    for (const scenario of SCENARIOS) {
        await scenario.run(page);
        await page.waitForLoadState('networkidle');
        await stepFrames(page, scenario.frames);
        await page.screenshot({ path: path.join(outDir, `${scenario.name}.png`) });
        console.log(`capturé ${scenario.name}`);
    }
    await browser.close();
    if (errors.length) { console.error('Erreurs de page :', errors); process.exit(1); }
}

function compare(dirA, dirB) {
    let failed = 0;
    for (const { name } of SCENARIOS) {
        if (!fs.existsSync(path.join(dirA, `${name}.png`))) { console.log(`NEUF ${name} (absent de la référence)`); continue; }
        const a = PNG.sync.read(fs.readFileSync(path.join(dirA, `${name}.png`)));
        const b = PNG.sync.read(fs.readFileSync(path.join(dirB, `${name}.png`)));
        const diff = new PNG({ width: a.width, height: a.height });
        const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: PIXEL_THRESHOLD });
        const ratio = n / (a.width * a.height);
        const ok = ratio <= MAX_DIFF_RATIO;
        if (!ok) { failed++; fs.writeFileSync(path.join(dirB, `${name}.diff.png`), PNG.sync.write(diff)); }
        console.log(`${ok ? 'OK  ' : 'DIFF'} ${name} ${(ratio * 100).toFixed(3)} %`);
    }
    if (failed) { console.error(`${failed} capture(s) différente(s)`); process.exit(1); }
    console.log('parité OK');
}

if (args.capture) await capture(args.capture);
else if (args.compare) compare(args.compare, positionals[0]);
else { console.error('Usage : --capture <dir> --port <p> | --compare <dirA> <dirB>'); process.exit(2); }
