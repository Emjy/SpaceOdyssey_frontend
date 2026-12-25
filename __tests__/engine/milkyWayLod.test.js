import { layerOpacities } from '../../engine/worlds/milkyWayLod';

describe('fondus des couches de la Voie lactée', () => {
    test.each([
        ['glow', 2000, 0], ['glow', 12000, 1], ['dust', 2000, 0], ['dust', 12000, 1],
        ['orion', 30000, 1], ['orion', 70000, 0],
        ['local', 300, 0], ['local', 2000, 1], ['local', 7000, 0],
        ['hyg', 500, 1], ['hyg', 1200, 0],
        ['disk', 1, 1], ['disk', 150000, 0.3], ['bulge', 1, 1], ['bulge', 150000, 0.15],
        ['labelsGalaxy', 30000, 1], ['labelsGalaxy', 5000, 0],
        ['labelsLocal', 50000, 1], ['labelsLocal', 120000, 0],
        ['proxima', 200, 1], ['proxima', 1000, 0],
    ])('%s à %d al = %d', (key, d, expected) => {
        expect(layerOpacities(d)[key]).toBeCloseTo(expected, 5);
    });

    test('continu : variation ≤ 0,05 par pas de ×1,01 entre 0,5 et 150 000 al', () => {
        let prev = layerOpacities(0.5);
        for (let d = 0.5 * 1.01; d <= 150000; d *= 1.01) {
            const cur = layerOpacities(d);
            Object.keys(cur).forEach((k) => expect(Math.abs(cur[k] - prev[k])).toBeLessThanOrEqual(0.05));
            prev = cur;
        }
    });

    test('jamais d\'espace vide : lueur + champ local + HYG > 0', () => {
        for (let d = 0.5; d <= 150000; d *= 1.01) {
            const o = layerOpacities(d);
            expect(o.glow + o.local + o.hyg).toBeGreaterThan(0);
        }
    });
});
