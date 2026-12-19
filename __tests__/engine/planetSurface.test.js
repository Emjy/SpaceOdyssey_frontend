import * as THREE from 'three';
import { SolarSystemWorld } from '../../engine/worlds/SolarSystemWorld';
import { PLANET_TEXTURES } from '../../engine/materials/textureManifest';

function fakeLoader() {
    const calls = [];
    const load = (url, onLoad, onError, opts) => { calls.push({ url, onLoad, onError, opts }); };
    const urls = () => calls.map((c) => c.url);
    const resolve = (url) => {
        const call = calls.find((c) => c.url === url && !c.done);
        call.done = true;
        const tex = new THREE.Texture();
        tex.dispose = jest.fn();
        call.onLoad(tex);
        return tex;
    };
    const fail = (url) => { const call = calls.find((c) => c.url === url && !c.done); call.done = true; call.onError?.(new Error('404')); };
    return { load, calls, urls, resolve, fail };
}

function makeWorld({ maxTextureSize = 8192 } = {}) {
    const loader = fakeLoader();
    const ctx = {
        scene: new THREE.Scene(),
        sharedTextures: { selectionRing: new THREE.Texture() },
        loadTexture: loader.load,
        maxTextureSize,
    };
    const world = new SolarSystemWorld(ctx);
    world.setData({ planets: [], asteroids: [] });
    return { world, loader, ctx };
}

const EARTH_HD = ['/textures/planets/hd/terre.jpg', ...Object.values(PLANET_TEXTURES.terre.extras)];
const frame = { deltaFrames: 1, damp: (b) => b };

describe('surfaces du système solaire', () => {
    test('2K au démarrage ; relief pour mercure, mars, pluton', () => {
        const { world, loader } = makeWorld();
        expect(loader.urls()).toEqual(expect.arrayContaining(Object.values(PLANET_TEXTURES).map((t) => t.base)));
        expect(loader.urls().some((u) => u.includes('/hd/'))).toBe(false);
        ['mercure', 'mars', 'pluton'].forEach((name) => {
            const tex = loader.resolve(PLANET_TEXTURES[name].base);
            const mat = world.getPlanetEntry(name).mesh.material;
            expect(mat.map).toBe(tex);
            expect(mat.bumpMap).toBe(tex);
            expect(mat.bumpScale).toBe(PLANET_TEXTURES[name].bump);
        });
        const jupiter = world.getPlanetEntry('jupiter').mesh.material;
        loader.resolve(PLANET_TEXTURES.jupiter.base);
        expect(jupiter.bumpMap).toBeNull();
    });

    test('sélection de la Terre : 4K + cartes de la Terre, une seule fois', () => {
        const { world, loader } = makeWorld();
        const base = loader.resolve(PLANET_TEXTURES.terre.base);
        world.setSelection({ planet: 'terre' });
        world.setSelection({ planet: 'terre' });
        EARTH_HD.forEach((u) => expect(loader.urls().filter((x) => x === u)).toHaveLength(1));
        expect(loader.calls.find((c) => c.url.endsWith('terre_normale.jpg')).opts).toEqual({ color: false });

        const earth = world.getPlanetEntry('terre');
        const mat = earth.mesh.material;
        const night = loader.resolve(PLANET_TEXTURES.terre.extras.night);
        const hd = loader.resolve('/textures/planets/hd/terre.jpg');
        expect(mat.map).toBe(hd);
        expect(base.dispose).toHaveBeenCalled();
        expect(mat.emissiveMap).toBe(night);
        expect(mat.emissive.getHex()).toBe(0xffffff); // la 4K n'efface pas les lumières de nuit
        expect(mat.customProgramCacheKey()).toBe('night-lights');
        const spec = loader.resolve(PLANET_TEXTURES.terre.extras.specular);
        const normal = loader.resolve(PLANET_TEXTURES.terre.extras.normal);
        expect(mat.specularMap).toBe(spec);
        expect(mat.normalMap).toBe(normal);

        const clouds = loader.resolve(PLANET_TEXTURES.terre.extras.clouds);
        expect(earth.clouds.material.alphaMap).toBe(clouds);
        expect(earth.clouds.material.depthWrite).toBe(false);
        expect(earth.clouds.geometry.parameters.radius).toBeCloseTo(earth.mesh.geometry.parameters.radius * 1.008, 6);
        const s0 = earth.mesh.rotation.y; const c0 = earth.clouds.rotation.y;
        world.update(frame);
        expect(earth.clouds.rotation.y - c0).toBeGreaterThan(earth.mesh.rotation.y - s0);
        expect(world.getInteractiveObjects()).not.toContain(earth.clouds);
    });

    test('maxTextureSize < 4096 : aucune requête 4K', () => {
        const { world, loader } = makeWorld({ maxTextureSize: 2048 });
        world.setSelection({ planet: 'terre' });
        expect(loader.urls().some((u) => u.includes('/hd/'))).toBe(false);
    });

    test('4K arrivée après dispose ou après reconstruction : libérée, non appliquée', () => {
        const { world, loader } = makeWorld();
        world.setSelection({ planet: 'mars' });
        world.dispose();
        const late = loader.resolve('/textures/planets/hd/mars.jpg');
        expect(late.dispose).toHaveBeenCalled();

        const b = makeWorld();
        b.world.setSelection({ planet: 'jupiter' });
        b.world.setData({ planets: [{ id: 'jupiter' }], asteroids: [] });
        const stale = b.loader.resolve('/textures/planets/hd/jupiter.jpg');
        expect(stale.dispose).toHaveBeenCalled();
        expect(b.world.getPlanetEntry('jupiter').mesh.material.map).not.toBe(stale);
    });

    test('échec de la 4K : la 2K reste, pas de nouvel essai', () => {
        const { world, loader } = makeWorld();
        const base = loader.resolve(PLANET_TEXTURES.mars.base);
        world.setSelection({ planet: 'mars' });
        loader.fail('/textures/planets/hd/mars.jpg');
        world.setSelection({ planet: null });
        world.setSelection({ planet: 'mars' });
        expect(loader.urls().filter((u) => u === '/textures/planets/hd/mars.jpg')).toHaveLength(1);
        expect(world.getPlanetEntry('mars').mesh.material.map).toBe(base);
    });

    test('reconstruction avec la Terre sélectionnée en 4K : 4K libérée puis redemandée', () => {
        const { world, loader } = makeWorld();
        world.setSelection({ planet: 'terre' });
        const hd = loader.resolve('/textures/planets/hd/terre.jpg');
        world.setData({ planets: [{ id: 'terre' }], asteroids: [] });
        expect(hd.dispose).toHaveBeenCalled();
        expect(loader.urls().filter((u) => u === '/textures/planets/hd/terre.jpg')).toHaveLength(2);
    });
});
