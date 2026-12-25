import { parseBodyDimensions, getMoonStretch, moonMeanRadiusKm } from '../../lib/bodies';

test('lit les dimensions « AxBxC »', () => {
    expect(parseBodyDimensions('27x22x18')).toEqual([27, 22, 18]);
    expect(parseBodyDimensions('26,8 x 22,4 x 18,4')).toEqual([26.8, 22.4, 18.4]);
    expect(parseBodyDimensions(null)).toBeNull();
});

test('petites lunes : vraies proportions (Prométhée 133 × 79 × 61 km), axe court vers le pôle (y)', () => {
    const s = getMoonStretch({ meanRadius: 43.1, dimension: '133×79×61' });
    expect(s.x / s.y).toBeCloseTo(133 / 61, 5);
    expect(s.z / s.y).toBeCloseTo(79 / 61, 5);
    expect(Math.cbrt(s.x * s.y * s.z)).toBeCloseTo(1, 5); // volume conservé
});

test('Hyperion (rayon API faux mais dimensions présentes) : proportions réelles ; grandes lunes rondes', () => {
    const h = getMoonStretch({ meanRadius: 266, dimension: '328×260×214' });
    expect(h.x / h.y).toBeCloseTo(328 / 214, 5);
    expect(getMoonStretch({ meanRadius: 1737 })).toBeNull();
    expect(getMoonStretch({ meanRadius: 396.4, dimension: '415×394×381' })).toBeNull(); // Mimas, ronde
    expect(getMoonStretch({ meanRadius: 2575, dimension: '5150×5150×5150' })).toBeNull();
});

test('rayon moyen réel : tiré des dimensions (diamètres) quand elles existent', () => {
    expect(moonMeanRadiusKm({ meanRadius: 113.4, dimension: '116×117×106' })).toBeCloseTo((116 + 117 + 106) / 6, 5);
    expect(moonMeanRadiusKm({ meanRadius: 81 })).toBe(81);
    expect(moonMeanRadiusKm({})).toBeNull();
});
