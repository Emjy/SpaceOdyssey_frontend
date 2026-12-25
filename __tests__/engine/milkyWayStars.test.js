import { STAR_LAYER_COUNTS, starLayerChunks } from '../../engine/geometry/milkyWayStars';

function collect(options) {
    const layers = {};
    let maxChunk = 0;
    for (const c of starLayerChunks(options)) {
        const n = c.positions.length / 3;
        maxChunk = Math.max(maxChunk, n);
        expect(c.colors.length).toBe(c.positions.length);
        (layers[c.layer] ||= []).push(c);
    }
    const points = (layer) => layers[layer].flatMap((c) => {
        const out = [];
        for (let i = 0; i < c.positions.length; i += 3) out.push([c.positions[i], c.positions[i + 1], c.positions[i + 2]]);
        return out;
    });
    return { layers, maxChunk, points };
}

const fractionWithin = (pts, [cx, cy, cz], radius) => pts.filter(([x, y, z]) => Math.hypot(x - cx, y - cy, z - cz) < radius).length / pts.length;

describe('étoiles résolues de la Voie lactée', () => {
    const desktop = collect({ profile: 'desktop', chunk: 4000 });

    test('nombre d\'étoiles par couche = STAR_LAYER_COUNTS, ≤ 200 000 au total', () => {
        const counts = Object.fromEntries(Object.entries(desktop.layers)
            .map(([k, chunks]) => [k, chunks.reduce((s, c) => s + c.positions.length / 3, 0)]));
        expect(counts).toEqual(STAR_LAYER_COUNTS.desktop);
        expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(200000);
    });

    test('aucune tranche ne dépasse la taille demandée', () => {
        expect(desktop.maxChunk).toBeLessThanOrEqual(4000);
    });

    test('déterministe et fini', () => {
        let first;
        for (const c of starLayerChunks({ profile: 'desktop', chunk: 4000 })) { if (c.positions.length) { first = c; break; } }
        const a = desktop.layers.disk.find((c) => c.positions.length).positions, b = first.positions;
        expect(Array.from(b)).toEqual(Array.from(a));
        Object.values(desktop.layers).flat().forEach((c) => {
            expect(c.positions.every(Number.isFinite)).toBe(true);
            expect(c.colors.every(Number.isFinite)).toBe(true);
        });
    });

    // Forme de l'exemple conservée : sa cacahuète met ~94,6 % des étoiles sous 12 000 al.
    test('bulbe : 95 % à moins de 13 000 al du centre galactique', () => {
        expect(fractionWithin(desktop.points('bulge'), [26000, 0, 0], 13000)).toBeGreaterThanOrEqual(0.95);
    });

    test('champ local : 95 % à moins de 1 200 al du Soleil', () => {
        expect(fractionWithin(desktop.points('local'), [0, 0, 0], 1200)).toBeGreaterThanOrEqual(0.95);
    });

    test('téléphone : ≤ 80 000 étoiles', () => {
        const total = Object.values(STAR_LAYER_COUNTS.mobile).reduce((a, b) => a + b, 0);
        expect(total).toBeLessThanOrEqual(80000);
        const mobile = collect({ profile: 'mobile', chunk: 4000 });
        const n = Object.values(mobile.layers).flat().reduce((s, c) => s + c.positions.length / 3, 0);
        expect(n).toBe(total);
    });

    test('fond : sphère unitaire', () => {
        desktop.points('background').forEach((p) => expect(Math.hypot(...p)).toBeCloseTo(1, 5));
    });
});
