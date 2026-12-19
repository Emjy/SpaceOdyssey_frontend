import { parseExoplanetSystems } from '../../lib/exoplanetUtils';

const planet = (fields) => ({
    hostname: 'HD 48915', pl_name: 'HD 48915 b', pl_rade: 1, pl_bmasse: 1, pl_orbper: 10, pl_orbsmax: 0.1,
    pl_eqt: 300, st_teff: 5800, st_rad: 1, st_mass: 1, st_lum: 0, st_spectype: 'G2V', sy_dist: 2.6371,
    ra: 101.2872, dec: -16.7161, hd_name: 'HD 48915', hip_name: 'HIP 32349', ...fields,
});

describe('parseExoplanetSystems — position réelle', () => {
    test('distance en al, position galactique et identifiants HD/HIP', () => {
        const [sys] = parseExoplanetSystems([planet({}), planet({ pl_name: 'HD 48915 c', pl_orbsmax: 0.3 })]);
        expect(sys.distanceLy).toBeCloseTo(8.6, 1);
        expect(Math.hypot(sys.galactic.x, sys.galactic.y, sys.galactic.z)).toBeCloseTo(8.6, 1);
        expect(sys.hd).toBe('48915');
        expect(sys.hip).toBe('32349');
        expect(sys).not.toHaveProperty('galaxyArmIndex');
    });

    test('sans ascension droite : pas de position inventée', () => {
        const rows = [planet({ ra: null }), planet({ ra: null, pl_name: 'HD 48915 c', pl_orbsmax: 0.3 })];
        const [sys] = parseExoplanetSystems(rows);
        expect(sys.galactic).toBeNull();
        expect(sys.hd).toBe('48915');
    });

    test('sans distance : distanceLy et galactic nuls', () => {
        const rows = [planet({ sy_dist: null, hd_name: null, hip_name: null }), planet({ sy_dist: null, pl_name: 'x c', pl_orbsmax: 0.3, hd_name: null, hip_name: null })];
        const [sys] = parseExoplanetSystems(rows);
        expect(sys.distanceLy).toBeNull();
        expect(sys.galactic).toBeNull();
        expect(sys.hd).toBeNull();
    });
});
