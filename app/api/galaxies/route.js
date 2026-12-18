import { NextResponse } from 'next/server';
import { KNOWN_GALAXY_FALLBACKS } from '../../../data/galaxies';

// Catalogue quasi statique : régénéré une fois par jour (ISR), servi depuis le cache sinon.
export const revalidate = 86400;

const ENRICH_TIMEOUT_MS = 5000;   // une source lente ne bloque pas la régénération
const ENRICH_CONCURRENCY = 8;     // galaxies enrichies en parallèle
const MAX_NASA_QUERIES = 3;       // variantes de recherche NASA testées par galaxie

// Exécute fn sur chaque élément avec au plus `limit` appels simultanés.
async function mapWithConcurrency(items, limit, fn) {
    const results = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const index = next++;
            results[index] = await fn(items[index], index);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
}

const OPENNGC_TAP_URL = 'https://dc.g-vo.org/tap/sync';
const NASA_IMAGES_URL = 'https://images-api.nasa.gov/search';
const WIKIPEDIA_SUMMARY_URL = 'https://en.wikipedia.org/api/rest_v1/page/summary';
const NED_URL = 'https://ned.ipac.caltech.edu/api/get_summary';
const MAX_GALAXIES = 500;

const H0 = 70;         // km/s/Mpc (constante de Hubble)
const C_KMS = 299792;  // vitesse de la lumière en km/s
const MPC_TO_MLY = 3.26156;

// Noms communs français/anglais pour les galaxies sans comname dans OpenNGC.
// Clé = nom NGC/IC exact (champ `name` d'OpenNGC).
const GALAXY_COMMON_NAMES = {
    'NGC0224': { fr: "Galaxie d'Andromède",        en: 'Andromeda Galaxy' },
    'NGC0221': { fr: 'M32',                         en: 'Messier 32' },
    'NGC0598': { fr: 'Galaxie du Triangle',         en: 'Triangulum Galaxy' },
    'NGC0205': { fr: 'M110',                        en: 'Messier 110' },
    'NGC4486': { fr: 'Virgo A',                     en: 'Virgo A' },
    'NGC5194': { fr: 'Galaxie du Tourbillon',       en: 'Whirlpool Galaxy' },
    'NGC4594': { fr: 'Galaxie du Sombrero',         en: 'Sombrero Galaxy' },
    'NGC3031': { fr: 'Galaxie de Bode',             en: "Bode's Galaxy" },
    'NGC3034': { fr: 'Galaxie du Cigare',           en: 'Cigar Galaxy' },
    'NGC5457': { fr: 'Galaxie du Moulinet',         en: 'Pinwheel Galaxy' },
    'NGC4826': { fr: "Galaxie de l'Œil noir",       en: 'Black Eye Galaxy' },
    'NGC5236': { fr: 'Galaxie du Moulinet austral', en: 'Southern Pinwheel Galaxy' },
    'NGC4565': { fr: "Galaxie de l'Aiguille",       en: 'Needle Galaxy' },
    'NGC4631': { fr: 'Galaxie de la Baleine',       en: 'Whale Galaxy' },
    'NGC4038': { fr: 'Les Antennes',                en: 'Antennae Galaxies' },
    'NGC4656': { fr: 'Crosse de hockey',            en: 'Hockey Stick Galaxy' },
    'NGC4449': { fr: 'NGC 4449',                    en: 'NGC 4449' },
    'NGC2403': { fr: 'NGC 2403',                    en: 'NGC 2403' },
    'NGC0300': { fr: 'NGC 300',                     en: 'NGC 300' },
    'IC0342':  { fr: 'IC 342',                      en: 'IC 342' },
    'NGC4258': { fr: 'NGC 4258',                    en: 'NGC 4258' },
    'NGC5055': { fr: 'Galaxie du Tournesol',        en: 'Sunflower Galaxy' },
    'NGC4736': { fr: "Galaxie de l'Œil du Crocodile", en: "Cat's Eye Galaxy" },
    'NGC3621': { fr: 'NGC 3621',                    en: 'NGC 3621' },
    'NGC1316': { fr: 'Fornax A',                    en: 'Fornax A' },
    'NGC1365': { fr: 'NGC 1365',                    en: 'NGC 1365' },
    'NGC1672': { fr: 'NGC 1672',                    en: 'NGC 1672' },
};

function parseTapJson(json) {
    const cols = json.columns?.map((c) => c.name) ?? [];
    return (json.data ?? []).map((row) => Object.fromEntries(cols.map((col, i) => [col, row[i] ?? null])));
}

function parseNumber(value) {
    const num = Number.parseFloat(value);
    return Number.isFinite(num) ? num : null;
}

function pickCommonName(row) {
    const raw = row.comname?.trim();
    if (!raw) return null;
    return raw.split(/[,;/|]/).map((part) => part.trim()).find(Boolean) ?? raw;
}

function computePhysicalSizeKly(majorAxisDeg, distMly) {
    if (!Number.isFinite(majorAxisDeg) || !Number.isFinite(distMly) || distMly <= 0) return null;
    return majorAxisDeg * (Math.PI / 180) * distMly * 1000;
}

// Distances mesurées directement (parallaxe, Céphéides…) pour galaxies trop proches
// pour que la loi de Hubble soit fiable (< 20 Mly).
const MEASURED_DISTANCES_MLY = {
    'NGC0224': 2.537,   // M31 Andromède
    'NGC0221': 2.490,   // M32
    'NGC0598': 2.730,   // M33 Triangulum
    'NGC0205': 2.690,   // M110
    'NGC3031': 11.80,   // M81 Galaxie de Bode
    'NGC3034': 11.40,   // M82 Galaxie du Cigare
    'NGC5457': 20.87,   // M101 Galaxie du Moulinet
    'NGC5194': 23.00,   // M51 Galaxie du Tourbillon
    'NGC4258': 23.50,   // M106
    'NGC4736': 14.40,   // M94
    'NGC2403': 10.40,   // NGC2403
    'NGC4449': 12.40,   // NGC4449
    'NGC4214': 9.80,    // NGC4214
    'IC0342':  10.70,   // IC342
};

// Calcule la distance en Mly depuis la vitesse radiale ou le redshift (loi de Hubble).
// Seuil de 300 km/s : en-dessous, les vitesses propres dominent le flux de Hubble.
function distanceFromKinematic(ngcName, rv, z) {
    if (MEASURED_DISTANCES_MLY[ngcName] != null) return MEASURED_DISTANCES_MLY[ngcName];
    if (rv != null && rv > 300) return rv / H0 * MPC_TO_MLY;
    if (z != null && z > 0.001) return z * C_KMS / H0 * MPC_TO_MLY;
    return null;
}

function toGalaxyObject(row) {
    const ngcName = row.name?.trim() || null;
    if (!ngcName) return null;

    const knownNames = GALAXY_COMMON_NAMES[ngcName] ?? null;
    const comname = row.comname?.trim() || null;
    const messier = row.messier_nr ? `M${row.messier_nr}` : null;

    // Nom français : comname OpenNGC > table connue > code Messier > code NGC
    const frName = comname || knownNames?.fr || messier || ngcName;
    // Nom anglais pour Wikipedia : table connue > code Messier > code NGC
    const enName = knownNames?.en || messier || ngcName;

    if (!frName) return null;

    const majorAxisDeg = parseNumber(row.maj_ax_deg);
    const rv = parseNumber(row.rv);
    const z = parseNumber(row.z);
    const distMly = distanceFromKinematic(ngcName, rv, z);
    const sizeKly = computePhysicalSizeKly(majorAxisDeg, distMly);

    return {
        id: `openngc-${ngcName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        sourceId: ngcName,
        name: frName,
        englishName: enName,
        bodyType: 'Galaxy',
        selectionValue: null,
        hasStars: false,
        subtitle: row.hubble_type?.trim() || 'Galaxie',
        accent: messier || ngcName,
        meta: row.constellation ? `Constellation ${row.constellation}` : null,
        magnitudeV: parseNumber(row.mag_v),
        majorAxisDeg,
        minorAxisDeg: parseNumber(row.min_ax_deg),
        distanceMly: distMly,
        sizeKly,
        hubbleType: row.hubble_type?.trim() || null,
        messierNr: row.messier_nr ? Number.parseInt(row.messier_nr, 10) : null,
        comname,
        starCount: null,
        image: null,
    };
}

function getPopularityScore(galaxy) {
    let score = 0;
    if (galaxy.messierNr) score += 1000 - galaxy.messierNr;
    if (galaxy.comname) score += 350;
    if (galaxy.magnitudeV != null) score += Math.max(0, 120 - galaxy.magnitudeV * 10);
    if (galaxy.majorAxisDeg != null) score += Math.min(200, galaxy.majorAxisDeg * 120);
    return score;
}

function pickNasaQuery(galaxy) {
    if (galaxy.comname) return `${galaxy.comname} galaxy`;
    if (galaxy.messierNr) return `Messier ${galaxy.messierNr} galaxy`;
    return `${galaxy.sourceId} galaxy`;
}

function buildNasaQueries(galaxy) {
    const candidates = [
        galaxy.sourceId ? `${galaxy.sourceId} galaxy` : null,
        galaxy.sourceId || null,
        galaxy.messierNr ? `M${galaxy.messierNr} galaxy` : null,
        galaxy.messierNr ? `Messier ${galaxy.messierNr}` : null,
        pickNasaQuery(galaxy),
        galaxy.comname ? `${galaxy.comname}` : null,
        galaxy.name ? `${galaxy.name} galaxy` : null,
        galaxy.name || null,
    ].filter(Boolean);

    return [...new Set(candidates)];
}

function scoreNasaItem(item, galaxy) {
    const title = String(item?.data?.[0]?.title ?? '').toLowerCase();
    const description = String(item?.data?.[0]?.description ?? '').toLowerCase();
    const haystack = `${title} ${description}`;
    const normalizedSourceId = String(galaxy.sourceId ?? '').toLowerCase();
    const normalizedName = String(galaxy.name ?? '').toLowerCase();
    const normalizedComname = String(galaxy.comname ?? '').toLowerCase();
    let score = 0;

    if (normalizedSourceId && haystack.includes(normalizedSourceId)) score += 8;
    if (normalizedComname && haystack.includes(normalizedComname)) score += 6;
    if (normalizedName && haystack.includes(normalizedName)) score += 4;
    if (haystack.includes('galaxy')) score += 2;
    if (haystack.includes('hubble')) score += 1;

    return score;
}

function hasStrongGalaxyMatch(item, galaxy) {
    return scoreNasaItem(item, galaxy) >= 6;
}

async function fetchNasaImage(galaxy) {
    for (const query of buildNasaQueries(galaxy).slice(0, MAX_NASA_QUERIES)) {
        try {
            const url = `${NASA_IMAGES_URL}?q=${encodeURIComponent(query)}&media_type=image`;
            const res = await fetch(url, {
                next: { revalidate: 60 * 60 * 24 },
                signal: AbortSignal.timeout(ENRICH_TIMEOUT_MS),
            });
            if (!res.ok) continue;

            const data = await res.json();
            const items = data?.collection?.items ?? [];
            if (!items.length) continue;

            const sorted = [...items].sort((a, b) => scoreNasaItem(b, galaxy) - scoreNasaItem(a, galaxy));
            const picked = sorted.find((item) => (
                hasStrongGalaxyMatch(item, galaxy) && Array.isArray(item?.links) && item.links.length > 0
            )) ?? null;
            if (!picked) continue;
            const thumb = picked?.links?.find((link) => link.render === 'image')?.href ?? picked?.links?.[0]?.href ?? null;
            if (thumb) return thumb;
        } catch {
            continue;
        }
    }

    return null;
}

function buildWikipediaTitles(galaxy) {
    const titles = [];

    if (galaxy.messierNr) {
        titles.push(`Messier ${galaxy.messierNr}`);
    }
    if (galaxy.sourceId) {
        titles.push(galaxy.sourceId);
    }
    if (galaxy.comname) {
        titles.push(galaxy.comname);
    }
    if (galaxy.name) {
        titles.push(galaxy.name);
    }

    return [...new Set(titles.filter(Boolean))];
}

// Les images « originales » de Wikipédia font souvent plusieurs Mo (jusqu'à 10 000 px).
// Au-delà de MAX_IMAGE_WIDTH, on demande une miniature Wikimedia à cette largeur.
const MAX_IMAGE_WIDTH = 1600;

function pickWikipediaImage(data) {
    const original = data?.originalimage;
    if (!original?.source) return null;
    if (!original.width || original.width <= MAX_IMAGE_WIDTH) return original.source;
    const thumb = data?.thumbnail?.source;
    if (thumb && /\/\d+px-[^/]+$/.test(thumb)) {
        return thumb.replace(/\/\d+px-([^/]+)$/, `/${MAX_IMAGE_WIDTH}px-$1`);
    }
    return original.source;
}

function extractStarCount(summary) {
    if (!summary) return null;
    const m = summary.match(/(\d[\d,.]*)[\s ]*(trillion|billion|million)\s*stars?/i);
    if (!m) return null;
    const n = parseFloat(m[1].replace(/,/g, ''));
    const mult = /trillion/i.test(m[2]) ? 1e12 : /billion/i.test(m[2]) ? 1e9 : 1e6;
    return Math.round(n * mult);
}

async function fetchWikipediaData(galaxy) {
    for (const title of buildWikipediaTitles(galaxy)) {
        try {
            const url = `${WIKIPEDIA_SUMMARY_URL}/${encodeURIComponent(title)}`;
            const res = await fetch(url, {
                next: { revalidate: 60 * 60 * 12 },
                signal: AbortSignal.timeout(ENRICH_TIMEOUT_MS),
            });
            if (!res.ok) continue;
            const data = await res.json();
            const originalImage = pickWikipediaImage(data);
            const thumbnail = data?.thumbnail?.source ?? null;
            const starCount = extractStarCount(data?.extract ?? data?.description);
            if (originalImage || thumbnail || starCount) return { originalImage, thumbnail, starCount };
        } catch {
            continue;
        }
    }
    return { originalImage: null, thumbnail: null, starCount: null };
}

async function fetchNEDData(galaxy) {
    const names = [
        galaxy.messierNr ? `M${galaxy.messierNr}` : null,
        galaxy.sourceId ?? null,
        galaxy.comname ?? null,
    ].filter(Boolean);

    for (const name of names) {
        try {
            const url = `${NED_URL}?name=${encodeURIComponent(name)}`;
            const res = await fetch(url, {
                next: { revalidate: 60 * 60 * 24 * 7 },
                signal: AbortSignal.timeout(ENRICH_TIMEOUT_MS),
            });
            if (!res.ok) continue;
            const data = await res.json();
            const result = Array.isArray(data?.result) ? data.result[0] : data?.result ?? data;
            if (!result) continue;

            // Distance en Mpc → Mly (1 Mpc = 3.26156 Mly)
            const distMpc = result.distance_metric ?? result.distance ?? null;
            const distanceMly = distMpc != null ? distMpc * 3.26156 : null;

            // Masse stellaire en masses solaires
            const massSolarMasses = result.stellar_mass ?? result.mass ?? null;

            if (distanceMly != null || massSolarMasses != null) {
                return { distanceMly, massSolarMasses };
            }
        } catch {
            continue;
        }
    }
    return { distanceMly: null, massSolarMasses: null };
}

function buildFallbackGalaxies() {
    return KNOWN_GALAXY_FALLBACKS.slice(0, MAX_GALAXIES).map((galaxy) => ({
        id: `openngc-${galaxy.sourceId.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        sourceId: galaxy.sourceId,
        name: galaxy.name,
        englishName: galaxy.name,
        bodyType: 'Galaxy',
        selectionValue: null,
        hasStars: false,
        subtitle: galaxy.subtitle,
        accent: galaxy.sourceId,
        meta: galaxy.meta,
        magnitudeV: null,
        majorAxisDeg: null,
        minorAxisDeg: null,
        hubbleType: null,
        messierNr: galaxy.sourceId.startsWith('M') ? Number.parseInt(galaxy.sourceId.slice(1), 10) : null,
        comname: galaxy.name,
        image: null,
    }));
}

export async function GET() {
    const query = `
        SELECT TOP 1000
            name, obj_type, constellation, maj_ax_deg, min_ax_deg, mag_v,
            hubble_type, messier_nr, comname, rv, z
        FROM openngc.data
        WHERE obj_type='G'
        ORDER BY messier_nr, maj_ax_deg DESC
    `.replace(/\s+/g, ' ').trim();

    const body = new URLSearchParams({
        REQUEST: 'doQuery',
        LANG: 'ADQL',
        FORMAT: 'json',
        QUERY: query,
    });

    let galaxies = [];

    try {
        const res = await fetch(OPENNGC_TAP_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString(),
            next: { revalidate: 60 * 60 * 24 },
            signal: AbortSignal.timeout(12000),
        });

        if (res.ok) {
            const rows = parseTapJson(await res.json());
            galaxies = rows
                .map(toGalaxyObject)
                .filter(Boolean)
                .sort((a, b) => getPopularityScore(b) - getPopularityScore(a))
                .slice(0, MAX_GALAXIES);
            console.log(`[galaxies] OpenNGC: ${galaxies.length} galaxies chargées`);
        } else {
            console.warn(`[galaxies] OpenNGC HTTP ${res.status}`);
        }
    } catch (err) {
        console.warn(`[galaxies] OpenNGC fetch échoué:`, err?.message ?? err);
        galaxies = [];
    }

    if (galaxies.length < 10) {
        galaxies = buildFallbackGalaxies();
    }

    // Enrichissement (image + données externes) limité aux TOP_ENRICHED les plus populaires,
    // avec une concurrence bornée pour ne pas lancer des centaines de requêtes d'un coup.
    const TOP_ENRICHED = 120;
    const withImages = await mapWithConcurrency(
        galaxies,
        ENRICH_CONCURRENCY,
        async (galaxy, i) => {
            if (i >= TOP_ENRICHED) return galaxy;
            const [wikiData, nasaImage, nedData] = await Promise.all([
                fetchWikipediaData(galaxy),
                fetchNasaImage(galaxy),
                fetchNEDData(galaxy),
            ]);
            const image = wikiData.originalImage ?? nasaImage ?? wikiData.thumbnail ?? null;
            const distanceMly = nedData.distanceMly ?? galaxy.distanceMly ?? null;
            const sizeKly = computePhysicalSizeKly(galaxy.majorAxisDeg, distanceMly);
            return {
                ...galaxy,
                image,
                distanceMly,
                sizeKly,
                starCount: wikiData.starCount ?? galaxy.starCount ?? null,
                massSolarMasses: nedData.massSolarMasses ?? null,
            };
        }
    );

    return NextResponse.json(withImages);
}
