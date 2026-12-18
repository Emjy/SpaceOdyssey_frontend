import { parseBodyDimensions, getMoonStretch } from '../../lib/bodies';

test('lit les dimensions « AxBxC »', () => {
    expect(parseBodyDimensions('27x22x18')).toEqual([27, 22, 18]);
    expect(parseBodyDimensions('26,8 x 22,4 x 18,4')).toEqual([26.8, 22.4, 18.4]);
    expect(parseBodyDimensions(null)).toBeNull();
});

test('étirement des petites lunes borné entre 0,9 et 1,1, aucun pour les grandes', () => {
    const s = getMoonStretch({ meanRadius: 11, dimension: '27x22x18' });
    Object.values(s).forEach((v) => { expect(v).toBeGreaterThanOrEqual(0.9); expect(v).toBeLessThanOrEqual(1.1); });
    expect(s.x).toBeCloseTo(1.1);
    expect(getMoonStretch({ meanRadius: 1737 })).toBeNull();
});
