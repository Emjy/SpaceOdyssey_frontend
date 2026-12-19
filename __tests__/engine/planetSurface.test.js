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
        // dessinés après la planète (sinon la surface transparente les recouvre)
        expect(earth.clouds.renderOrder).toBeGreaterThan(earth.mesh.renderOrder);
        expect(earth.halo.renderOrder).toBeGreaterThan(earth.clouds.renderOrder);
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

    test('4K arrivée avant la 2K : le relief est quand même posé (mars)', () => {
        const { world, loader } = makeWorld();
        world.setSelection({ planet: 'mars' });
        const hd = loader.resolve('/textures/planets/hd/mars.jpg');
        loader.resolve(PLANET_TEXTURES.mars.base);
        const mat = world.getPlanetEntry('mars').mesh.material;
        expect(mat.map).toBe(hd);
        expect(mat.bumpMap).toBe(hd);
        expect(mat.bumpScale).toBe(PLANET_TEXTURES.mars.bump);
    });

    test('au plus 2 planètes en 4K : la plus ancienne repasse en 2K et la 4K est libérée', () => {
        const { world, loader } = makeWorld();
        const hd = {};
        for (const name of ['mercure', 'venus', 'mars']) {
            world.setSelection({ planet: name });
            hd[name] = loader.resolve(`/textures/planets/hd/${name}.jpg`);
        }
        const mercure = world.getPlanetEntry('mercure').mesh.material;
        expect(mercure.map).toBe(hd.mercure); // la 2K redemandée n'est pas encore arrivée
        const base = loader.resolve(PLANET_TEXTURES.mercure.base);
        expect(mercure.map).toBe(base);
        expect(mercure.bumpMap).toBe(base);
        expect(hd.mercure.dispose).toHaveBeenCalled();
        expect(hd.venus.dispose).not.toHaveBeenCalled();
        expect(hd.mars.dispose).not.toHaveBeenCalled();
        const again = loader.resolve(PLANET_TEXTURES.mercure.base); // la 2K redemandée par la rétrogradation
        expect(mercure.map).toBe(again);
        expect(base.dispose).toHaveBeenCalled();
        world.setSelection({ planet: 'mercure' }); // re-sélection : 4K redemandée
        expect(loader.urls().filter((u) => u === '/textures/planets/hd/mercure.jpg')).toHaveLength(2);
    });

    test('Terre repassée en 2K : ses cartes (nuit, nuages…) restent et ne sont pas redemandées', () => {
        const { world, loader } = makeWorld();
        world.setSelection({ planet: 'terre' });
        EARTH_HD.forEach((url) => loader.resolve(url));
        for (const name of ['venus', 'mars']) {
            world.setSelection({ planet: name });
            loader.resolve(`/textures/planets/hd/${name}.jpg`);
        }
        loader.resolve(PLANET_TEXTURES.terre.base);
        world.setSelection({ planet: 'terre' });
        const night = PLANET_TEXTURES.terre.extras.night;
        expect(loader.urls().filter((u) => u === night)).toHaveLength(1);
        expect(world.getPlanetEntry('terre').mesh.material.emissiveMap).not.toBeNull();
    });

    test('2K redemandée arrivée après une nouvelle 4K : libérée, la 4K reste', () => {
        const { world, loader } = makeWorld();
        for (const name of ['mercure', 'venus', 'mars']) {
            world.setSelection({ planet: name });
            loader.resolve(`/textures/planets/hd/${name}.jpg`);
        }
        world.setSelection({ planet: 'mercure' });
        const hd2 = loader.resolve('/textures/planets/hd/mercure.jpg');
        const late = loader.resolve(PLANET_TEXTURES.mercure.base);
        expect(world.getPlanetEntry('mercure').mesh.material.map).toBe(hd2);
        expect(late.dispose).toHaveBeenCalled();
    });

    test('échec d\'une carte de la Terre : avertissement en console', () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const { world, loader } = makeWorld();
        world.setSelection({ planet: 'terre' });
        loader.fail(PLANET_TEXTURES.terre.extras.night);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining(PLANET_TEXTURES.terre.extras.night));
        warn.mockRestore();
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

describe('halo d’atmosphère', () => {
    const { makeAtmosphereHalo, updateHalo } = require('../../engine/materials/planetSurface');
    const EXPECTED = {
        terre: ['#6fa8ff', 1.0], venus: ['#ffd9a0', 0.8], mars: ['#ff9a6a', 0.35], jupiter: ['#ffe0b0', 0.25],
        saturne: ['#ffe8b0', 0.25], uranus: ['#a8f0ff', 0.35], neptune: ['#7090ff', 0.35],
    };

    test('7 planètes ont un halo à la couleur prévue, mercure et pluton non', () => {
        const { world } = makeWorld();
        Object.entries(EXPECTED).forEach(([name, [color, intensity]]) => {
            const halo = world.getPlanetEntry(name).halo;
            expect(halo.material.uniforms.uColor.value.getHexString()).toBe(color.slice(1));
            expect(halo.material.uniforms.uIntensity.value).toBe(intensity);
            expect(halo.material.blending).toBe(THREE.AdditiveBlending);
            expect(halo.material.depthWrite).toBe(false);
            expect(halo.geometry.parameters.radius).toBeCloseTo(world.getPlanetEntry(name).mesh.geometry.parameters.radius * 1.025, 6);
            expect(world.getInteractiveObjects()).not.toContain(halo);
        });
        expect(world.getPlanetEntry('mercure').halo).toBeNull();
        expect(world.getPlanetEntry('pluton').halo).toBeNull();
    });

    test('updateHalo copie la position du soleil ; update le fait suivre la sélection', () => {
        const halo = makeAtmosphereHalo(1, { color: '#ffffff', intensity: 1 });
        updateHalo(halo, new THREE.Vector3(1, 2, 3));
        expect(halo.material.uniforms.uSunPosition.value.toArray()).toEqual([1, 2, 3]);
        const { world } = makeWorld();
        world.setSelection({ planet: 'mars' });
        for (let i = 0; i < 200; i++) world.update(frame);
        expect(world.getPlanetEntry('terre').halo.material.uniforms.uOpacity.value).toBeLessThan(0.05);
        expect(world.getPlanetEntry('mars').halo.material.uniforms.uOpacity.value).toBeGreaterThan(0.95);
    });
});

describe('ombres de Saturne', () => {
    test('uniforms mis à jour chaque image ; anneau 4K à la sélection', () => {
        const { world, loader } = makeWorld();
        const sat = world.getPlanetEntry('saturne');
        expect(sat.shadow).toBeDefined();
        expect(sat.mesh.material.customProgramCacheKey()).toContain('ring-shadow');
        expect(sat.ring.material.customProgramCacheKey()).toContain('planet-shadow');
        world.update(frame);
        const center = sat.mesh.getWorldPosition(new THREE.Vector3());
        expect(sat.shadow.uPlanetCenter.value.distanceTo(center)).toBeLessThan(1e-6);
        expect(sat.shadow.uPlanetRadius.value).toBeCloseTo(1.2, 6);
        expect(sat.shadow.uRingInner.value).toBeCloseTo(1.2 * 1.11, 6);
        expect(sat.shadow.uRingNormal.value.length()).toBeCloseTo(1, 6);

        const ring2k = loader.resolve('/textures/planets/saturne_anneaux.png');
        expect(sat.shadow.uRingMap.value).toBe(ring2k);
        expect(sat.shadow.uHasRingMap.value).toBe(true);
        world.setSelection({ planet: 'saturne' });
        const ring4k = loader.resolve('/textures/planets/hd/saturne_anneaux.png');
        expect(sat.ring.material.map).toBe(ring4k);
        expect(sat.shadow.uRingMap.value).toBe(ring4k);
        expect(ring2k.dispose).toHaveBeenCalled();
    });

    test('un anneau 2K arrivé après le 4K est libéré, le 4K reste', () => {
        const { world, loader } = makeWorld();
        const sat = world.getPlanetEntry('saturne');
        world.setSelection({ planet: 'saturne' });
        const ring4k = loader.resolve('/textures/planets/hd/saturne_anneaux.png');
        const ring2k = loader.resolve('/textures/planets/saturne_anneaux.png');
        expect(sat.ring.material.map).toBe(ring4k);
        expect(sat.shadow.uRingMap.value).toBe(ring4k);
        expect(ring4k.dispose).not.toHaveBeenCalled();
        expect(ring2k.dispose).toHaveBeenCalled();
        expect(sat.shadow.uHasRingMap.value).toBe(true);
        expect(sat.ring.material.alphaTest).toBeCloseTo(0.02, 6);
        expect(sat.ring.userData.baseOpacity).toBeCloseTo(0.92, 6);
    });

    test('Saturne repassée en 2K : anneau 2K rechargé, anneau 4K libéré', () => {
        const { world, loader } = makeWorld();
        const ringBase = '/textures/planets/saturne_anneaux.png';
        loader.resolve(ringBase);
        world.setSelection({ planet: 'saturne' });
        loader.resolve('/textures/planets/hd/saturne.jpg');
        const ring4k = loader.resolve('/textures/planets/hd/saturne_anneaux.png');
        for (const name of ['venus', 'mars']) {
            world.setSelection({ planet: name });
            loader.resolve(`/textures/planets/hd/${name}.jpg`);
        }
        const sat = world.getPlanetEntry('saturne');
        const ring2k = loader.resolve(ringBase);
        expect(sat.ring.material.map).toBe(ring2k);
        expect(sat.shadow.uRingMap.value).toBe(ring2k);
        expect(ring4k.dispose).toHaveBeenCalled();
    });
});
