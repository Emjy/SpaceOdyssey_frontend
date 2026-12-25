// Corps du système solaire (api.le-systeme-solaire.net), côté serveur.
// Tout le catalogue tient en UNE réponse (≈ 500 Ko) : planètes, astéroïdes et lunes sont servis
// depuis cette même copie, au lieu d'une requête par corps (jusqu'à 63 pour Saturne).
import fallback from '../../data/solarFallback.json';

const URL = 'https://api.le-systeme-solaire.net/rest/bodies';
const TTL_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 1000; // source en panne : pas de nouvel essai avant une minute
const TIMEOUT_MS = 8000;

const FRESH = { 'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' };
const DEGRADED = { 'Cache-Control': 'public, s-maxage=60' }; // données de secours : ne pas les figer dans le CDN

let cache = null;      // { byId, at }
let pending = null;    // requêtes simultanées : un seul appel à la source
let failedAt = -Infinity;

// Température moyenne absente de l'API (NASA Planetary Fact Sheet).
const TEMPERATURE_K = { mercure: 440 };

/** L'API écrit 0 quand une valeur est inconnue : on la retire (sinon « −273 °C », « gravité 0 »). */
export function normalizeBody(body) {
    const out = { ...body };
    for (const key of ['avgTemp', 'gravity', 'density', 'meanRadius', 'sideralOrbit', 'sideralRotation', 'semimajorAxis']) {
        if (out[key] === 0) delete out[key];
    }
    if (out.avgTemp == null && TEMPERATURE_K[out.id]) out.avgTemp = TEMPERATURE_K[out.id];
    return out;
}

const index = (bodies) => new Map(bodies.map((b) => [b.id, normalizeBody(b)]));
const fallbackIndex = index(fallback.bodies);

async function download() {
    const headers = process.env.SOLAR_API_KEY ? { Authorization: `Bearer ${process.env.SOLAR_API_KEY}` } : {};
    const res = await fetch(URL, { headers, next: { revalidate: 86400 }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`le-systeme-solaire ${res.status}`);
    const { bodies } = await res.json();
    if (!Array.isArray(bodies) || !bodies.length) throw new Error('le-systeme-solaire : réponse vide');
    return index(bodies);
}

/**
 * Catalogue indexé par identifiant. Source en panne : dernière copie connue, sinon la copie
 * versionnée (planètes et astéroïdes). Ne lève jamais.
 * @returns {Promise<{ byId: Map<string, object>, headers: object }>}
 */
export async function getSolarBodies(now = Date.now()) {
    if (cache && now - cache.at < TTL_MS) return { byId: cache.byId, headers: FRESH };
    if (now - failedAt >= RETRY_MS) {
        try {
            pending ??= download();
            const byId = await pending;
            cache = { byId, at: now };
            return { byId, headers: FRESH };
        } catch (err) {
            failedAt = now;
            console.error('[solaire]', err.message);
        } finally {
            pending = null;
        }
    }
    return { byId: cache?.byId ?? fallbackIndex, headers: DEGRADED };
}

/** Lunes nommées d'une planète (les « S/2004 S 12 » sont écartées, comme dans les menus). */
export function moonsOf(byId, planet) {
    return (planet?.moons ?? [])
        .filter((m) => !m.moon.startsWith('S/'))
        .map((m) => byId.get(m.rel.split('/').pop()))
        .filter(Boolean);
}

/** Réservé aux tests. */
export function resetSolarBodies() {
    cache = null;
    pending = null;
    failedAt = -Infinity;
}
