import * as THREE from 'three';
import { SpaceEngine } from '../../engine/SpaceEngine';
import { PLANET_DATA } from '../../engine/config';
import { fakeRendererFactory, fakeScheduler, makeSystems } from '../helpers/engine';

function makeEngine() {
    const container = document.createElement('div');
    const scheduler = fakeScheduler();
    let t = 0;
    const engine = new SpaceEngine(container, { rendererFactory: fakeRendererFactory(), scheduler, now: () => t });
    const advance = (ms = 50) => { t += ms; scheduler.tick(); };
    return { engine, advance };
}

function systemsWithPlanets() {
    return makeSystems(2).map((sys) => ({
        ...sys,
        starRadius: 3,
        habitableZone: { innerR: 10, outerR: 14 },
        planets: [
            { name: `${sys.name} b`, r: 12, speed: 0.1, size: 0.8, color: '#88aaff', emissive: '#000000', visualType: 'ice-giant', hasClouds: true },
            { name: `${sys.name} c`, r: 20, speed: 0.05, size: 1.2, color: '#ffaa66', emissive: '#331100', rings: { inner: 1.4, outer: 2.2, color: '#ccbbaa', opacity: 0.6 } },
        ],
    }));
}

afterEach(() => jest.restoreAllMocks());

describe('SolarSystemWorld', () => {
    test('planets = [] : les 9 planètes sont construites avec les valeurs par défaut (API en échec)', () => {
        const { engine } = makeEngine();
        expect(() => engine.setData({ planets: [], asteroids: [] })).not.toThrow();
        PLANET_DATA.forEach((cfg) => {
            const entry = engine.solar.getPlanetEntry(cfg.name);
            expect(entry).toBeTruthy();
            expect(Number.isFinite(entry.r)).toBe(true);
            expect(entry.r).toBeGreaterThan(0);
        });
        expect(engine.solar.getStar().userData).toMatchObject({ type: 'star', systemId: 'solar' });
        engine.dispose();
    });

    test('les astéroïdes deviennent des objets cliquables', () => {
        const { engine } = makeEngine();
        engine.setData({ planets: [], asteroids: [{ id: 'ceres', meanRadius: 470 }, { id: 'vesta', meanRadius: 262 }] });
        const types = engine.solar.getInteractiveObjects().map((o) => o.userData.type);
        expect(types.filter((t) => t === 'asteroid')).toHaveLength(2);
        expect(types.filter((t) => t === 'star')).toHaveLength(1);
        engine.dispose();
    });

    test('la zone habitable suit setShowHabitableZone', () => {
        const { engine } = makeEngine();
        engine.setData({ planets: [] });
        engine.setView({ showHabitableZone: false });
        expect(engine.solar.hzRings.every((r) => r.visible === false)).toBe(true);
        engine.setView({ showHabitableZone: true });
        expect(engine.solar.hzRings.every((r) => r.visible === true)).toBe(true);
        engine.dispose();
    });
});

describe('ExoSystemWorld', () => {
    test('un seul exo-système vivant : changer de système libère le précédent', () => {
        const { engine } = makeEngine();
        const systems = systemsWithPlanets();
        engine.setData({ planets: [], starSystems: systems });
        engine.setView({ system: systems[0].id });
        const first = engine.exo;
        expect(first.getStar().userData).toMatchObject({ type: 'star', systemId: systems[0].id });
        expect(first.getPlanetEntry(`${systems[0].name} b`)).toBeTruthy();
        const starGeometryDispose = jest.spyOn(first.getStar().geometry, 'dispose');
        const starMaterialDispose = jest.spyOn(first.getStar().material, 'dispose');
        engine.setView({ system: systems[1].id });
        expect(starGeometryDispose).toHaveBeenCalled();
        expect(starMaterialDispose).toHaveBeenCalled();
        expect(first.root.parent).toBeNull();
        const exoRoots = engine.scene.children.filter((c) => c.userData.exoSystemId);
        expect(exoRoots).toHaveLength(1);
        expect(exoRoots[0].userData.exoSystemId).toBe(systems[1].id);
        engine.setView({ system: 'solar' });
        expect(engine.exo).toBeNull();
        engine.dispose();
    });

    test('un système actif dont les données arrivent plus tard est construit à leur arrivée', () => {
        const { engine } = makeEngine();
        const systems = systemsWithPlanets();
        engine.setView({ system: systems[0].id });
        expect(engine.exo).toBeNull();
        engine.setData({ starSystems: systems });
        expect(engine.exo?.system.id).toBe(systems[0].id);
        engine.dispose();
    });
});

describe('textures partagées', () => {
    test('texture du Soleil : gardée par la galaxie à la reconstruction du système solaire, libérée quand elle est remplacée', () => {
        const calls = [];
        const loadTexture = (url, onLoad) => calls.push({ url, onLoad });
        const resolveSun = () => {
            const call = calls.filter((c) => c.url.endsWith('soleil.jpg')).pop();
            const tex = new THREE.Texture();
            tex.dispose = jest.fn();
            call.onLoad(tex);
            return tex;
        };
        const engine = new SpaceEngine(document.createElement('div'), { rendererFactory: fakeRendererFactory(), scheduler: fakeScheduler(), now: () => 0, loadTexture });
        engine.setData({ planets: [] });
        const first = resolveSun();
        expect(engine.galaxy.sun.material.map).toBe(first);
        engine.setData({ planets: [{ id: 'mars' }] }); // reconstruction
        expect(first.dispose).not.toHaveBeenCalled();
        const second = resolveSun();
        expect(engine.galaxy.sun.material.map).toBe(second);
        expect(first.dispose).toHaveBeenCalled();
        engine.dispose();
        expect(second.dispose).toHaveBeenCalled();
    });
});

describe('MoonSystem', () => {
    const lune = { id: 'lune', meanRadius: 1737, semimajorAxis: 384400, sideralOrbit: 27.3 };

    test('setMoons construit la lune (à l’image suivante) puis la libère quand il n’y a plus d’hôte', () => {
        const { engine, advance } = makeEngine();
        engine.setView({ system: 'solar' });
        engine.setData({ planets: [{ id: 'terre', meanRadius: 6371, semimajorAxis: 149598023 }] });
        engine.setMoons({ hostPlanet: 'terre', moons: [lune], count: 1 });
        advance();
        expect(engine.moons.getInteractiveObjects()).toHaveLength(1);
        const entry = engine.moons.getMoonEntry('lune');
        expect(entry.mesh.userData).toMatchObject({ type: 'moon', name: 'lune', parentName: 'terre' });
        const geometry = entry.mesh.geometry;
        const spy = jest.spyOn(geometry, 'dispose');
        engine.setMoons({ hostPlanet: null, moons: [], count: 0 });
        advance();
        expect(engine.moons.getInteractiveObjects()).toHaveLength(0);
        expect(spy).toHaveBeenCalled();
        engine.dispose();
    });

    test('la lune sélectionnée est ajoutée même au-delà de count', () => {
        const { engine, advance } = makeEngine();
        engine.setData({ planets: [{ id: 'jupiter', meanRadius: 69911 }] });
        engine.setView({ system: 'solar', selection: { planet: 'jupiter', moon: 'callisto' } });
        engine.setMoons({ hostPlanet: 'jupiter', moons: [{ id: 'io' }, { id: 'europe' }, { id: 'callisto' }], count: 1 });
        advance();
        const names = engine.moons.getInteractiveObjects().map((m) => m.userData.name);
        expect(names).toEqual(['io', 'callisto']);
        engine.dispose();
    });
});

describe('proximité', () => {
    test('caméra à 5 unités de la Terre → un seul événement proximityPlanet', () => {
        const { engine, advance } = makeEngine();
        engine.setData({ planets: [] });
        engine.setView({ system: 'solar' });
        const events = [];
        engine.on('proximityPlanet', (id) => events.push(id));
        const terre = engine.solar.getPlanetEntry('terre');
        const pos = new THREE.Vector3();
        terre.group.getWorldPosition(pos);
        // caméra 5 unités au-dessus de la Terre ; la cible reste loin dessous, car sans sélection
        // la caméra ne s'approche pas à moins d'environ 25 unités de sa cible (règle d'origine)
        engine.camera.position.copy(pos).add(new THREE.Vector3(0, 5, 0));
        engine.controls.target.copy(pos).add(new THREE.Vector3(0, -40, 0));
        engine.rig.holdDistance(); // comme après un zoom manuel
        advance(17); advance(17); advance(17);
        expect(events).toEqual(['terre']);
        engine.dispose();
    });
});
