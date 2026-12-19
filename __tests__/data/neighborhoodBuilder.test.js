import { buildNeighborhood, nameOf } from '../../scripts/data/neighborhoodBuilder';

const row = (fields) => ({
    id: '9', hip: '', hd: '', gl: '', bayer: '', flam: '', con: '', proper: '',
    ra: '0', dec: '0', dist: '1', mag: '1', absmag: '1', ci: '0.5', spect: 'G2V', ...fields,
});

describe('buildNeighborhood', () => {
    test('garde les étoiles ≤ 100 al et exclut les distances inconnues', () => {
        const out = buildNeighborhood([
            row({ id: '0', proper: 'Sol', dist: '0' }),
            row({ id: '1', proper: 'Sirius', ra: '6.7525', dec: '-16.7161', dist: '2.6371' }),
            row({ id: '2', proper: 'Loin', ra: '1', dec: '1', dist: '40' }),
            row({ id: '3', proper: 'Inconnue', ra: '1', dec: '1', dist: '100000' }),
        ]);
        expect(out.stars.map((s) => s.name)).toEqual(['Soleil', 'Sirius']);
        expect(out.license).toBe('CC BY-SA 4.0');
        expect(out.version).toBe(1);
        expect(out.stars[0]).toMatchObject({ id: 'hyg:0', x: 0, y: 0, z: 0 });
    });

    test('position de Sirius en al galactiques', () => {
        const [, sirius] = buildNeighborhood([
            row({ id: '0', dist: '0' }),
            row({ id: '1', proper: 'Sirius', ra: '6.7525', dec: '-16.7161', dist: '2.6371' }),
        ]).stars;
        expect(Math.hypot(sirius.x, sirius.y, sirius.z)).toBeCloseTo(8.6, 1);
        expect(sirius.id).toBe('hyg:1');
    });

    test('champs vides → null', () => {
        const [, s] = buildNeighborhood([row({ id: '0', dist: '0' }), row({ id: '5', ci: '', spect: '', hip: '42' })]).stars;
        expect(s).toMatchObject({ bv: null, spect: null, hip: '42', hd: null, gl: null });
    });
});

describe('nameOf', () => {
    test('proper, puis Bayer + constellation, puis Flamsteed, puis Gliese, puis HD, puis HIP', () => {
        expect(nameOf(row({ proper: 'Vega', bayer: 'Alp', con: 'Lyr' }))).toBe('Vega');
        expect(nameOf(row({ bayer: 'Alp', con: 'Cen' }))).toBe('α Cen');
        expect(nameOf(row({ flam: '61', con: 'Cyg' }))).toBe('61 Cyg');
        expect(nameOf(row({ gl: 'Gl 699' }))).toBe('Gl 699');
        expect(nameOf(row({ hd: '10700' }))).toBe('HD 10700');
        expect(nameOf(row({ hip: '87937' }))).toBe('HIP 87937');
    });
});
