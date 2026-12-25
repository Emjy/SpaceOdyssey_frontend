import { renderGalaxyMaps } from '../../scripts/data/galaxyMaps';

const SIZE = 64;
const EXTENT_LY = 56000;
/** Indice RGBA du pixel le plus proche d'un point (al) du plan centré sur le centre galactique. */
const pixel = (xLy, zLy) => {
    const i = Math.min(SIZE - 1, Math.floor(((xLy / EXTENT_LY) + 1) / 2 * SIZE));
    const j = Math.min(SIZE - 1, Math.floor(((zLy / EXTENT_LY) + 1) / 2 * SIZE));
    return (j * SIZE + i) * 4;
};
const luminance = (a, k) => a[k] * 0.2126 + a[k + 1] * 0.7152 + a[k + 2] * 0.0722;

describe('textures précalculées de la galaxie', () => {
    const maps = renderGalaxyMaps({ size: SIZE });

    test('tailles RGBA', () => {
        expect(maps.glow).toHaveLength(SIZE * SIZE * 4);
        expect(maps.dust).toHaveLength(SIZE * SIZE * 4);
    });

    test('déterministe', () => {
        const again = renderGalaxyMaps({ size: SIZE });
        expect(Array.from(again.glow)).toEqual(Array.from(maps.glow));
        expect(Array.from(again.dust)).toEqual(Array.from(maps.dust));
    });

    test('centre bien plus lumineux que la périphérie (48 000 al)', () => {
        expect(luminance(maps.glow, pixel(0, 0))).toBeGreaterThan(4 * luminance(maps.glow, pixel(48000, 0)));
    });

    test('pas de poussière au-delà de 50 000 al', () => {
        for (let j = 0; j < SIZE; j++) {
            for (let i = 0; i < SIZE; i++) {
                const x = ((i + 0.5) / SIZE * 2 - 1) * EXTENT_LY, z = ((j + 0.5) / SIZE * 2 - 1) * EXTENT_LY;
                if (Math.hypot(x, z) > 50000) expect(maps.dust[(j * SIZE + i) * 4 + 3]).toBe(0);
            }
        }
    });
});
