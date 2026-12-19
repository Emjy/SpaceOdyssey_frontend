import * as THREE from 'three';
import { parseShapeModel, encodeShapeModel } from '../../engine/geometry/shapeModel';
import { MoonSystem } from '../../engine/worlds/MoonSystem';
import { SHAPE_MODELS } from '../../engine/config';

const TETRA = {
    positions: [1, 1, 1, -1, -1, 1, -1, 1, -1, 1, -1, -1],
    uvs: [0, 0, 1, 0, 0, 1, 1, 1],
    indices: [0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 3, 2],
};

describe('modèles de forme', () => {
    test('parseShapeModel lit sommets, UV, indices et calcule normales et rayon moyen', () => {
        const geo = parseShapeModel(encodeShapeModel(TETRA));
        expect(geo.getAttribute('position').count).toBe(4);
        expect(geo.getAttribute('uv').count).toBe(4);
        expect(geo.getAttribute('normal')).toBeDefined();
        expect(geo.index.count).toBe(12);
        expect(geo.index.array).toBeInstanceOf(Uint16Array);
        expect(geo.userData.meanRadius).toBeCloseTo(Math.sqrt(3), 6);
        expect(geo.boundingSphere).not.toBeNull();
    });

    test('indices Uint32 au-delà de 65 535 sommets', () => {
        const n = 70000;
        const positions = new Array(n * 3).fill(0).map((_, i) => (i % 3 === 0 ? 1 : 0));
        const uvs = new Array(n * 2).fill(0);
        const geo = parseShapeModel(encodeShapeModel({ positions, uvs, indices: [0, 1, n - 1] }));
        expect(geo.index.array).toBeInstanceOf(Uint32Array);
        expect(geo.index.array[2]).toBe(n - 1);
    });

    test('SHAPE_MODELS : Phobos et Deimos', () => {
        expect(SHAPE_MODELS).toEqual({ phobos: '/models/phobos.bin', deimos: '/models/deimos.bin' });
    });
});

describe('MoonSystem et formes réelles', () => {
    const host = () => ({ hostEntry: { group: new THREE.Group() }, hostBody: { id: 'mars', meanRadius: 3389 }, hostConfig: { size: 0.22 } });
    const phobos = { id: 'phobos', meanRadius: 11.1, semimajorAxis: 9376, sideralOrbit: 0.32 };

    function make() {
        const shapes = [];
        const moons = new MoonSystem({
            loadTexture: () => {},
            loadShape: (url, onLoad, onError) => shapes.push({ url, onLoad, onError }),
        });
        return { moons, shapes };
    }

    test('la géométrie réelle remplace la forme procédurale, au rayon affiché', () => {
        const { moons, shapes } = make();
        moons.setMoons({ ...host(), moons: [phobos], count: 1 });
        const mesh = moons.getMoonEntry('phobos').mesh;
        const procedural = mesh.geometry;
        const displayed = mesh.userData.renderRadius;
        expect(shapes.map((s) => s.url)).toEqual(['/models/phobos.bin']);
        shapes[0].onLoad(parseShapeModel(encodeShapeModel(TETRA)));
        expect(mesh.geometry).not.toBe(procedural);
        expect(mesh.geometry.userData.meanRadius * mesh.scale.x).toBeCloseTo(displayed, 6);
        expect(mesh.userData.renderRadius).toBeCloseTo(mesh.geometry.boundingSphere.radius * mesh.scale.x, 6);
    });

    test('chargé une seule fois, réutilisé et non libéré à la reconstruction', () => {
        const { moons, shapes } = make();
        moons.setMoons({ ...host(), moons: [phobos], count: 1 });
        const geo = parseShapeModel(encodeShapeModel(TETRA));
        const spy = jest.spyOn(geo, 'dispose');
        shapes[0].onLoad(geo);
        moons.setMoons({ ...host(), moons: [phobos], count: 1 });
        expect(shapes).toHaveLength(1);
        expect(moons.getMoonEntry('phobos').mesh.geometry).toBe(geo);
        expect(spy).not.toHaveBeenCalled();
    });

    test('échec : la forme procédurale reste, sans nouvel essai', () => {
        const { moons, shapes } = make();
        moons.setMoons({ ...host(), moons: [phobos], count: 1 });
        const procedural = moons.getMoonEntry('phobos').mesh.geometry;
        shapes[0].onError(new Error('404'));
        expect(moons.getMoonEntry('phobos').mesh.geometry).toBe(procedural);
        moons.setMoons({ ...host(), moons: [phobos], count: 1 });
        expect(shapes).toHaveLength(1);
    });
});
