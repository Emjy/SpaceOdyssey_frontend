/** @jest-environment node */
const BODIES = {
    bodies: [
        { id: 'terre', name: 'La Terre', avgTemp: 288, gravity: 9.8, moons: [{ moon: 'La Lune', rel: 'https://api.le-systeme-solaire.net/rest/bodies/lune' }] },
        { id: 'mercure', name: 'Mercure', avgTemp: 0 },
        { id: 'lune', name: 'La Lune', avgTemp: 0, gravity: 1.62 },
    ],
};
const ok = () => Promise.resolve({ ok: true, json: () => Promise.resolve(BODIES) });

describe('getSolarBodies', () => {
    let lib;
    let realFetch;
    beforeEach(() => {
        jest.resetModules();
        realFetch = global.fetch;
        jest.spyOn(console, 'error').mockImplementation(() => {});
        lib = require('../../lib/server/solarBodies');
    });
    afterEach(() => { global.fetch = realFetch; jest.restoreAllMocks(); });

    test('un seul appel à la source, même pour des demandes simultanées, puis le cache', async () => {
        global.fetch = jest.fn(ok);
        const [a, b] = await Promise.all([lib.getSolarBodies(), lib.getSolarBodies()]);
        await lib.getSolarBodies();
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(a.byId.get('terre').avgTemp).toBe(288);
        expect(b.byId).toBe(a.byId);
    });

    test('0 = valeur inconnue : retirée, sauf la température connue de Mercure', async () => {
        global.fetch = jest.fn(ok);
        const { byId } = await lib.getSolarBodies();
        expect(byId.get('lune').avgTemp).toBeUndefined();
        expect(byId.get('lune').gravity).toBe(1.62);
        expect(byId.get('mercure').avgTemp).toBe(440);
    });

    test('source en panne : données de secours, cache CDN court, pas de nouvel essai immédiat', async () => {
        global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.reject(new Error('Forbidden')) }));
        const { byId, headers } = await lib.getSolarBodies(1e6);
        for (const id of ['mercure', 'venus', 'terre', 'mars', 'jupiter', 'saturne', 'uranus', 'neptune', 'pluton']) {
            expect(byId.has(id)).toBe(true);
        }
        expect(headers['Cache-Control']).toBe('public, s-maxage=60');
        await lib.getSolarBodies(1e6 + 1000);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        global.fetch = jest.fn(ok);
        const again = await lib.getSolarBodies(1e6 + 61000);
        expect(again.byId.get('terre').avgTemp).toBe(288);
        expect(again.headers['Cache-Control']).toContain('s-maxage=86400');
    });

    test('moonsOf : lunes de la planète', async () => {
        global.fetch = jest.fn(ok);
        const { byId } = await lib.getSolarBodies();
        expect(lib.moonsOf(byId, byId.get('terre')).map((m) => m.id)).toEqual(['lune']);
        expect(lib.moonsOf(byId, undefined)).toEqual([]);
    });
});
