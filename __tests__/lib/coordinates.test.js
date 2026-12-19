import { equatorialToGalactic, galacticLonLat, bvToColor, PC_TO_LY } from '../../lib/astro/coordinates';

describe('coordonnées galactiques', () => {
    test('Sirius : l ≈ 227,23°, b ≈ −8,89°, 8,6 al', () => {
        const p = equatorialToGalactic(101.2872, -16.7161, 8.6);
        const { l, b } = galacticLonLat(p);
        expect(l).toBeCloseTo(227.23, 1);
        expect(b).toBeCloseTo(-8.89, 1);
        expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(8.6, 6);
    });

    test('le centre galactique est sur +x', () => {
        const p = equatorialToGalactic(266.405, -28.936, 26000);
        expect(p.x / 26000).toBeCloseTo(1, 3);
    });

    test('le pôle nord galactique est sur +y', () => {
        expect(equatorialToGalactic(192.859, 27.128, 1).y).toBeCloseTo(1, 3);
    });

    test('1 pc = 3,26156 al', () => {
        expect(PC_TO_LY).toBe(3.26156);
    });
});

describe('bvToColor', () => {
    test('étoile chaude bleutée, froide rougeâtre, inconnue blanc chaud', () => {
        const blue = bvToColor(-0.3);
        const red = bvToColor(1.8);
        expect(blue & 0xff).toBeGreaterThan(blue >> 16);
        expect(red >> 16).toBeGreaterThan(red & 0xff);
        expect(bvToColor(null)).toBe(0xfff4e8);
    });
});
