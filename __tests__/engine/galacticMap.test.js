import { toGalaxyMap, SUN_TO_CENTER_LY } from '../../engine/geometry/galacticMap';

const sun = { x: 30, z: 40 }; // à 50 unités du centre
const center = { x: 0, z: 0 };

describe('toGalaxyMap', () => {
    test('26 000 al vers le centre galactique tombent sur le centre de la carte', () => {
        const p = toGalaxyMap({ x: SUN_TO_CENTER_LY, y: 0, z: 0 }, sun, center);
        expect(p.x).toBeCloseTo(0, 6);
        expect(p.z).toBeCloseTo(0, 6);
    });

    test('13 000 al vers l = 90° : à mi-échelle, perpendiculaire à l’axe Soleil-centre', () => {
        const p = toGalaxyMap({ x: 0, y: 0, z: 13000 }, sun, center);
        const dx = p.x - sun.x;
        const dz = p.z - sun.z;
        expect(Math.hypot(dx, dz)).toBeCloseTo(25, 6);
        expect(dx * (center.x - sun.x) + dz * (center.z - sun.z)).toBeCloseTo(0, 6);
    });

    test('le Soleil lui-même reste sur le Soleil', () => {
        expect(toGalaxyMap({ x: 0, y: 5, z: 0 }, sun, center)).toEqual({ x: 30, z: 40 });
    });
});
