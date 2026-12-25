import * as THREE from 'three';
import { NeighborhoodWorld } from '../../engine/worlds/NeighborhoodWorld';
import { pickLabels } from '../../engine/worlds/neighborhoodLabels';
import { bvToColor } from '../../lib/astro/coordinates';

const STARS = [
    { id: 'hyg:0', name: 'Soleil', x: 0, y: 0, z: 0, absmag: 4.85, bv: 0.66, spect: 'G2V' },
    { id: 'hyg:1', name: 'Sirius', x: 8.6, y: 0, z: 0, absmag: 1.4, bv: 0, spect: 'A1V', hd: '48915' },
    { id: 'hyg:2', name: 'ε Eri', x: 0, y: 0, z: 10.5, absmag: 6.2, bv: 0.9, spect: 'K2V', hd: '22049', hip: '16537' },
];
const epsEri = { id: 'exo_eps', name: 'eps Eri', hd: '22049', hip: null, distanceLy: 10.5, galactic: { x: 0.2, y: 0, z: 10.4 }, planets: [{}] };

function makeWorld() {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.01, 1000);
    const sharedTextures = { starSprite: new THREE.Texture(), selectionRing: new THREE.Texture() };
    const world = new NeighborhoodWorld({ scene, camera, sharedTextures });
    return { world, scene, camera };
}

const vertexCount = (world) => world.getInteractiveObjects()[0].geometry.getAttribute('position').count;

describe('NeighborhoodWorld', () => {
    test('un seul THREE.Points, un sommet par étoile, couleur B-V', () => {
        const { world } = makeWorld();
        world.setData({ stars: STARS });
        const [points] = world.getInteractiveObjects();
        expect(world.getInteractiveObjects()).toHaveLength(1);
        expect(points).toBeInstanceOf(THREE.Points);
        expect(vertexCount(world)).toBe(3);
        const expected = new THREE.Color(bvToColor(0));
        const color = points.geometry.getAttribute('color');
        // la couleur est modulée par l'éclat : on compare la teinte (rapports entre canaux)
        expect(color.getZ(1) / color.getX(1)).toBeCloseTo(expected.b / expected.r, 3);
    });

    test('le Soleil ouvre le système solaire', () => {
        const { world } = makeWorld();
        world.setData({ stars: STARS });
        expect(world.getStar('hyg:0')).toMatchObject({ systemId: 'solar', hasPlanets: true, distanceLy: 0 });
        expect(world.getStar('hyg:1')).toMatchObject({ systemId: null, hasPlanets: false, name: 'Sirius' });
        expect(world.getStar('hyg:1').distanceLy).toBeCloseTo(8.6, 6);
    });

    test('sans catalogue HYG (échec du chargement), le Soleil et les systèmes NASA sont là', () => {
        const { world } = makeWorld();
        world.setData({ systems: [epsEri] });
        expect(world.getStar('hyg:0')).toMatchObject({ name: 'Soleil', systemId: 'solar', hasPlanets: true, distanceLy: 0 });
        expect(world.getStar('exo_eps')).toMatchObject({ systemId: 'exo_eps', hasPlanets: true });
        expect(world.getEntries()).toHaveLength(2);
        world.setData({ stars: STARS });
        expect(world.getEntries().filter((e) => e.id === 'hyg:0')).toHaveLength(1);
    });

    test('un système NASA apparié par HD ne crée pas de doublon', () => {
        const { world } = makeWorld();
        world.setData({ stars: STARS, systems: [epsEri] });
        expect(world.getEntries()).toHaveLength(3);
        expect(world.getStar('hyg:2')).toMatchObject({ hasPlanets: true, systemId: 'exo_eps' });
    });

    test('un système sans correspondance devient une entrée à sa position NASA', () => {
        const { world } = makeWorld();
        const far = { id: 'exo_far', name: 'Far b', hd: null, hip: null, distanceLy: 30, galactic: { x: 10, y: 20, z: 20 }, planets: [{}] };
        world.setData({ stars: STARS, systems: [far] });
        expect(world.getEntries()).toHaveLength(4);
        expect(vertexCount(world)).toBe(4);
        expect(world.getStar('exo_far')).toMatchObject({ hasPlanets: true, systemId: 'exo_far', name: 'Far b' });
        expect(world.getStar('exo_far').position.toArray()).toEqual([10, 20, 20]);
    });

    test('appariement par proximité (moins de 0,5 al)', () => {
        const { world } = makeWorld();
        const near = { id: 'exo_sir', name: 'Sirius-like', hd: null, hip: null, distanceLy: 8.6, galactic: { x: 8.4, y: 0.1, z: 0 }, planets: [{}] };
        world.setData({ stars: STARS, systems: [near] });
        expect(world.getEntries()).toHaveLength(3);
        expect(world.getStar('hyg:1').systemId).toBe('exo_sir');
    });

    test('systèmes NASA arrivés après les étoiles : sans doublon (les marqueurs sont dans la Voie lactée)', () => {
        const { world } = makeWorld();
        world.setData({ stars: STARS });
        world.setData({ systems: [epsEri] });
        expect(vertexCount(world)).toBe(3);
        expect(world.getStar('hyg:2').hasPlanets).toBe(true);
        expect(world.root.getObjectsByProperty('type', 'Sprite').filter((o) => !o.userData.label)).toHaveLength(0);
    });

    test('setOpacity : étoiles et étiquettes, cachées à 0', () => {
        const { world } = makeWorld();
        world.setData({ stars: STARS });
        world.setOpacity(0.4);
        expect(world.points.material.opacity).toBeCloseTo(0.4, 5);
        expect(world.points.visible).toBe(true);
        world.setOpacity(0);
        expect(world.points.visible).toBe(false);
    });

    test('systèmes au-delà de 100 al ou sans position ignorés', () => {
        const { world } = makeWorld();
        world.setData({
            stars: STARS,
            systems: [
                { id: 'exo_200', name: 'Loin', distanceLy: 200, galactic: { x: 200, y: 0, z: 0 }, planets: [{}] },
                { id: 'exo_none', name: 'Sans', distanceLy: null, galactic: null, planets: [{}] },
            ],
        });
        expect(world.getEntries()).toHaveLength(3);
    });

    test('deux systèmes NASA de même HD : le second n\'écrase pas le premier', () => {
        const { world } = makeWorld();
        const epsEriB = { ...epsEri, id: 'exo_eps_b', name: 'eps Eri B' };
        world.setData({ stars: STARS, systems: [epsEri, epsEriB] });
        expect(world.getStar('hyg:2').systemId).toBe('exo_eps');
        expect(world.getStar('exo_eps_b')).toMatchObject({ systemId: 'exo_eps_b', hasPlanets: true });
    });

    test('un système apparié garde son nom NASA comme alias (une seule entrée de recherche)', () => {
        const { world } = makeWorld();
        world.setData({ stars: STARS, systems: [epsEri] });
        expect(world.getStar('hyg:2').aliases).toEqual(['eps Eri']);
        expect(world.getEntries().filter((e) => e.systemId === 'exo_eps')).toHaveLength(1);
    });

    test('étiquettes recréées après une reconstruction des entrées (pas de sprite orphelin)', () => {
        const { world, camera } = makeWorld();
        camera.position.set(0, 0, 40);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        world.setVisible(true);
        world.setData({ stars: STARS });
        world.update({}, camera);
        const before = [...world.labelSprites.values()];
        expect(before.length).toBeGreaterThan(0);
        const disposes = before.map((sp) => jest.spyOn(sp.material.map, 'dispose'));
        world.setData({ stars: STARS.map((st) => (st.id === 'hyg:1' ? { ...st, name: 'Sirius A' } : st)) });
        disposes.forEach((d) => expect(d).toHaveBeenCalled());
        expect(world.labels.children).toHaveLength(0);
        world.update({}, camera);
        expect([...world.labelSprites.values()].every((sp) => !before.includes(sp))).toBe(true);
    });

    test('pickAt prend l’étoile sous le curseur en px, quelle que soit la distance', () => {
        const { world, camera } = makeWorld();
        world.setData({ stars: STARS });
        const star = world.getStar('hyg:1');
        const viewport = { width: 800, height: 600 };
        for (const distance of [0.5, 3, 300]) {
            camera.position.copy(star.position).add(new THREE.Vector3(0, 0, distance));
            camera.lookAt(star.position);
            camera.updateMatrixWorld();
            expect(world.pickAt(camera, { x: 400, y: 300 }, viewport).entry).toBe(star);
            if (distance < 1) expect(world.pickAt(camera, { x: 400, y: 340 }, viewport)).toBeNull();
        }
    });

    test('dispose libère géométrie et matériau', () => {
        const { world, scene } = makeWorld();
        world.setData({ stars: STARS });
        const [points] = world.getInteractiveObjects();
        const geo = jest.spyOn(points.geometry, 'dispose');
        const mat = jest.spyOn(points.material, 'dispose');
        world.dispose();
        expect(geo).toHaveBeenCalled();
        expect(mat).toHaveBeenCalled();
        expect(scene.children).toHaveLength(0);
    });
});

describe('pickLabels', () => {
    const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 1000);
    camera.position.set(0, 0, 50);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const entry = (id, name, x, z, extra = {}) => ({ id, name, position: new THREE.Vector3(x, 0, z), hasPlanets: false, absmag: 5, ...extra });

    test('systèmes à planètes en tête, au plus max, seulement devant la caméra', () => {
        const entries = [
            entry('a', 'HD 1', 1, 0),
            entry('b', 'Véga', 2, 0),
            entry('c', 'HD 2', 3, 0, { hasPlanets: true }),
            entry('d', 'Derrière', 0, 80, { hasPlanets: true }),
        ];
        const labels = pickLabels(entries, camera, 2);
        expect(labels.map((e) => e.id)).toEqual(['c', 'b']);
    });

    test('une désignation de catalogue peu brillante n’a pas d’étiquette', () => {
        const labels = pickLabels([entry('a', 'GJ 1085', 1, 0, { absmag: 12 }), entry('b', 'HD 3', 1, 1, { absmag: -6 })], camera);
        expect(labels.map((e) => e.id)).toEqual(['b']);
    });
});
