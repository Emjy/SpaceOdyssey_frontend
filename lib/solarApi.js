// Toutes les données passent par les API routes Next.js (proxy serveur → pas de CORS).
// Planètes : 1 seule requête au démarrage. Lunes : 1 requête par planète, gardée pour la session.

export async function fetchPlanets() {
    const res = await fetch('/api/planets');
    if (!res.ok) throw new Error(`Erreur chargement planètes: ${res.status}`);
    return res.json();
}

export async function fetchAsteroids() {
    const res = await fetch('/api/asteroids');
    if (!res.ok) throw new Error(`Erreur chargement astéroïdes: ${res.status}`);
    return res.json();
}

const bodyCache = new Map();  // id → promesse du corps (retirée en cas d'échec : nouvel essai possible)
const moonsCache = new Map(); // planète → promesse de ses lunes

function remember(map, key, load) {
    if (!map.has(key)) map.set(key, load().catch((err) => { map.delete(key); throw err; }));
    return map.get(key);
}

export function fetchBody(id) {
    return remember(bodyCache, id, async () => {
        const res = await fetch(`/api/bodies/${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error(`Erreur chargement corps ${id}: ${res.status}`);
        return res.json();
    });
}

/** Lunes d'une planète en une requête ; chacune est ensuite disponible sans réseau par fetchBody. */
export function fetchMoons(planetId) {
    return remember(moonsCache, planetId, async () => {
        const res = await fetch(`/api/moons/${encodeURIComponent(planetId)}`);
        if (!res.ok) throw new Error(`Erreur chargement lunes ${planetId}: ${res.status}`);
        const moons = await res.json();
        moons.forEach((moon) => bodyCache.set(moon.id, Promise.resolve(moon)));
        return moons;
    });
}

// L'API retourne { moon: "Nom affiché", rel: ".../bodies/<id>" }
export function getMoonStubsFromPlanet(planet) {
    return (planet?.moons ?? [])
        .filter(m => !m.moon.startsWith('S/'))
        .map(m => ({
            id: m.rel.split('/').pop(),
            englishName: m.moon,
        }));
}
