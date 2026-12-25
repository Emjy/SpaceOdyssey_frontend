import * as THREE from 'three';
import { MoonSystem } from '../../engine/worlds/MoonSystem';
import { MOON_BUMP } from '../../engine/materials/textureManifest';

function fakeLoader() {
    const calls = [];
    return {
        calls,
        load: (url, onLoad, onError) => calls.push({ url, onLoad, onError }),
        urls: () => calls.map((c) => c.url),
        resolve(url) {
            const c = calls.find((x) => x.url === url && !x.done); c.done = true;
            const tex = new THREE.Texture(); tex.dispose = jest.fn(); c.onLoad(tex); return tex;
        },
    };
}

const host = () => ({ hostEntry: { group: new THREE.Group() }, hostBody: { id: 'terre', meanRadius: 6371 }, hostConfig: { size: 0.38 } });
const lune = { id: 'lune', meanRadius: 1737, semimajorAxis: 384400, sideralOrbit: 27.3 };
const titan = { id: 'titan', meanRadius: 2575, semimajorAxis: 1221870, sideralOrbit: 15.9 };

function make(maxTextureSize = 8192) {
    const loader = fakeLoader();
    return { loader, moons: new MoonSystem({ loadTexture: loader.load, maxTextureSize }) };
}

describe('surfaces des lunes', () => {
    test('relief tiré de la texture', () => {
        const { loader, moons } = make();
        moons.setMoons({ ...host(), moons: [lune], count: 1 });
        const tex = loader.resolve('/textures/moons/lune.jpg');
        const mat = moons.getMoonEntry('lune').mesh.material;
        expect(mat.map).toBe(tex);
        expect(mat.bumpMap).toBe(tex);
        expect(mat.bumpScale).toBe(MOON_BUMP);
    });

    test('Lune sélectionnée : 4K demandée une fois, appliquée, 2K libérée', () => {
        const { loader, moons } = make();
        moons.setMoons({ ...host(), moons: [lune], count: 1, selectedMoon: 'lune' });
        const base = loader.resolve('/textures/moons/lune.jpg');
        moons.setMoons({ ...host(), moons: [lune], count: 1, selectedMoon: 'lune' });
        expect(loader.urls().filter((u) => u === '/textures/moons/hd/lune.jpg')).toHaveLength(1);
        const hd = loader.resolve('/textures/moons/hd/lune.jpg');
        expect(moons.getMoonEntry('lune').mesh.material.map).toBe(hd);
        expect(base.dispose).toHaveBeenCalled();
        moons.setMoons({ ...host(), moons: [lune], count: 1 });
        expect(moons.getMoonEntry('lune').mesh.material.map).toBe(hd); // reconstruite avec la 4K du cache
    });

    test('maxTextureSize < 4096 : pas de 4K', () => {
        const { loader, moons } = make(2048);
        moons.setMoons({ ...host(), moons: [lune], count: 1, selectedMoon: 'lune' });
        expect(loader.urls()).not.toContain('/textures/moons/hd/lune.jpg');
    });

    test('Titan a un halo orangé, la Lune non ; le halo suit le soleil et est libéré', () => {
        const { moons } = make();
        moons.setMoons({ ...host(), moons: [lune, titan], count: 2 });
        const halo = moons.getMoonEntry('titan').halo;
        expect(halo.material.uniforms.uColor.value.getHexString()).toBe('e0a050');
        expect(halo.material.uniforms.uIntensity.value).toBe(0.9);
        expect(moons.getMoonEntry('lune').halo).toBeNull();
        moons.update({ deltaFrames: 1 }, new THREE.Vector3(5, 0, 0));
        expect(halo.material.uniforms.uSunPosition.value.x).toBe(5);
        const spy = jest.spyOn(halo.material, 'dispose');
        moons.clear();
        expect(spy).toHaveBeenCalled();
    });

    test('lune sans photo : aucune requête, surface procédurale posée à la mise à jour suivante', () => {
        const { loader, moons } = make();
        const pandore = { id: 'pandore', meanRadius: 40.7, dimension: '103×80×64', semimajorAxis: 141700, sideralOrbit: 0.63, density: 0.49 };
        moons.setMoons({ ...host(), moons: [lune, pandore], count: 2 });
        expect(loader.urls()).toEqual(['/textures/moons/lune.jpg']);
        moons.update({ deltaFrames: 1 });
        const mat = moons.getMoonEntry('pandore').mesh.material;
        expect(mat.map).toBeInstanceOf(THREE.DataTexture);
        expect(mat.bumpMap).toBeInstanceOf(THREE.DataTexture);
        expect(mat.color.getHex()).toBe(0xffffff);
    });

    test('rotation synchrone : la face de longitude 0 (+x local) regarde la planète', () => {
        const { moons } = make();
        const h = host();
        moons.setMoons({ ...h, moons: [lune], count: 1 });
        for (let i = 0; i < 7; i++) moons.update({ deltaFrames: 13 });
        const mesh = moons.getMoonEntry('lune').mesh;
        h.hostEntry.group.updateWorldMatrix(true, true);
        const facing = new THREE.Vector3(1, 0, 0).transformDirection(mesh.matrixWorld);
        const toPlanet = new THREE.Vector3().sub(mesh.getWorldPosition(new THREE.Vector3())).normalize();
        expect(facing.dot(toPlanet)).toBeGreaterThan(0.999);
    });
});
