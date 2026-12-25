// Données simulées pour les bancs (perf + parité visuelle) : aucune API externe n'est appelée.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

async function loadExoplanetUtils() {
    // lib/exoplanetUtils.js est en syntaxe ESM dans un paquet CommonJS : on l'importe via une copie .mjs.
    // Ses imports relatifs sont réécrits vers les copies .mjs voisines.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'space-fixtures-'));
    fs.mkdirSync(path.join(dir, 'astro'));
    fs.copyFileSync(path.join(ROOT, 'lib/astro/coordinates.js'), path.join(dir, 'astro/coordinates.mjs'));
    const src = fs.readFileSync(path.join(ROOT, 'lib/exoplanetUtils.js'), 'utf8')
        .replace("from './astro/coordinates'", "from './astro/coordinates.mjs'");
    const tmp = path.join(dir, 'exoplanetUtils.mjs');
    fs.writeFileSync(tmp, src);
    return import(pathToFileURL(tmp).href);
}

export async function writeFixtures(outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    const { parseExoplanetSystems } = await loadExoplanetUtils();
    let seed = 42;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const rows = [];
    for (let h = 0; h < 400; h++) {
        const host = `HOST-${String(h).padStart(4, '0')}`;
        const n = 2 + Math.floor(rnd() * 5);
        const teff = 3000 + rnd() * 5000;
        for (let i = 0; i < n; i++) {
            rows.push({
                pl_name: `${host} ${'bcdefgh'[i]}`, hostname: host, pl_rade: 0.5 + rnd() * 12,
                pl_bmasse: 1 + rnd() * 300, pl_orbper: 2 + rnd() * 400, pl_orbsmax: 0.02 + i * 0.1 + rnd() * 0.05,
                pl_eqt: 150 + rnd() * 1500, st_teff: teff, st_rad: 0.3 + rnd(), st_mass: 0.3 + rnd(),
                st_lum: -1 + rnd(), st_spectype: 'G2V', sy_dist: 10 + rnd() * 500, st_age: 4, st_rotp: 20,
                // Position céleste dérivée de l'indice (ne consomme pas rnd : les autres valeurs restent stables).
                ra: (h * 137.508) % 360, dec: Math.asin(((h * 0.618034) % 1) * 2 - 1) * 180 / Math.PI,
            });
        }
    }
    fs.writeFileSync(path.join(outDir, 'exo.json'), JSON.stringify(parseExoplanetSystems(rows)));

    const PLANETS = [
        ['mercure', 'Mercury', 57909227, 2439, 88, 7], ['venus', 'Venus', 108208475, 6051, 224, 3.4],
        ['terre', 'Earth', 149598262, 6371, 365, 0], ['mars', 'Mars', 227943824, 3389, 687, 1.85],
        ['jupiter', 'Jupiter', 778340821, 69911, 4332, 1.3], ['saturne', 'Saturn', 1426666422, 58232, 10759, 2.48],
        ['uranus', 'Uranus', 2870658186, 25362, 30687, 0.77], ['neptune', 'Neptune', 4498396441, 24622, 60190, 1.77],
        ['pluton', 'Pluto', 5906440628, 1188, 90560, 17.1],
    ];
    const NAMES = { mercure: 'Mercure', venus: 'Vénus', terre: 'La Terre', mars: 'Mars', jupiter: 'Jupiter', saturne: 'Saturne', uranus: 'Uranus', neptune: 'Neptune', pluton: 'Pluton' };
    fs.writeFileSync(path.join(outDir, 'planets.json'), JSON.stringify(PLANETS.map(([id, en, a, r, o, inc]) => ({
        id, name: NAMES[id], englishName: en, isPlanet: id !== 'pluton',
        moons: id === 'terre' ? [{ moon: 'La Lune', rel: 'https://api.le-systeme-solaire.net/rest/bodies/lune' }] : null,
        semimajorAxis: a, meanRadius: r, sideralOrbit: o, inclination: inc, bodyType: 'Planet',
        mass: { massValue: 5.97, massExponent: 24 }, gravity: 9.8, avgTemp: 288,
    }))));
    fs.writeFileSync(path.join(outDir, 'asteroids.json'), JSON.stringify(['ceres', 'vesta', 'pallas'].map((id, i) => ({
        id, englishName: id, name: id, semimajorAxis: 4e8 + i * 1e7, meanRadius: 400 - i * 100, bodyType: 'Asteroid',
    }))));
    fs.writeFileSync(path.join(outDir, 'lune.json'), JSON.stringify({
        id: 'lune', name: 'La Lune', englishName: 'Moon', meanRadius: 1737, semimajorAxis: 384400,
        sideralOrbit: 27.32, bodyType: 'Moon', aroundPlanet: { planet: 'terre' },
    }));
    return outDir;
}

// Simule les routes /api/* dans une page Playwright. `delays` imite la latence réseau.
export async function mockApi(page, dir, delays = {}) {
    const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms ?? 0));
    const json = (body) => ({ contentType: 'application/json', body });
    await page.route('**/api/planets', (r) => r.fulfill(json(read('planets.json'))));
    await page.route('**/api/asteroids', (r) => r.fulfill(json(read('asteroids.json'))));
    await page.route('**/api/exoplanets', async (r) => { await wait(delays.exoplanets); r.fulfill(json(read('exo.json'))); });
    await page.route('**/api/galaxies', async (r) => { await wait(delays.galaxies); r.fulfill(json('[]')); });
    await page.route('**/api/moons/**', (r) => r.fulfill(json(r.request().url().endsWith('/terre') ? `[${read('lune.json')}]` : '[]')));
    await page.route('**/api/bodies/**', (r) => r.fulfill(json(read('lune.json'))));
    await page.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
}
