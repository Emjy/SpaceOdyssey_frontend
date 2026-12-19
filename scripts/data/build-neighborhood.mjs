// Génère public/data/neighborhood.json depuis le catalogue HYG v4.1.
// Usage : npm run data:neighborhood  (ou : node scripts/data/build-neighborhood.mjs chemin/local.csv)
// Données : HYG Database (astronexus), licence CC BY-SA 4.0.
import { readFile, writeFile } from 'node:fs/promises';
import { buildNeighborhood } from './neighborhoodBuilder.js';

const HYG_URL = 'https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv';
const OUT = new URL('../../public/data/neighborhood.json', import.meta.url);

/** Découpe une ligne CSV en tenant compte des guillemets. */
function splitCsvLine(line) {
    const out = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quoted) {
            if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') quoted = false; else cur += c;
        } else if (c === '"') quoted = true;
        else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur);
    return out;
}

function parseCsv(textContent) {
    const lines = textContent.split(/\r?\n/).filter(Boolean);
    const header = splitCsvLine(lines[0]);
    return lines.slice(1).map((line) => {
        const cells = splitCsvLine(line);
        return Object.fromEntries(header.map((key, i) => [key, cells[i] ?? '']));
    });
}

async function loadCsv(localPath) {
    if (localPath) return readFile(localPath, 'utf8');
    const res = await fetch(HYG_URL);
    if (!res.ok) throw new Error(`HYG ${res.status}`);
    return res.text();
}

const data = buildNeighborhood(parseCsv(await loadCsv(process.argv[2])));
const body = [
    '{',
    `"version":${data.version},"source":${JSON.stringify(data.source)},"license":${JSON.stringify(data.license)},`,
    '"stars":[',
    // Champs nuls omis pour alléger le fichier (le lecteur les traite comme null).
    data.stars.map((s) => JSON.stringify(s, (key, value) => (value === null ? undefined : value))).join(',\n'),
    ']}',
].join('\n');
await writeFile(OUT, body + '\n');
console.log(`${data.stars.length} étoiles → public/data/neighborhood.json (${(body.length / 1024).toFixed(0)} Ko)`);
