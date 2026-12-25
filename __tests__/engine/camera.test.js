import * as THREE from 'three';
import { CameraRig, MIN_DIST_GALAXY, MAX_DIST_GALAXY } from '../../engine/camera/CameraRig';
import { GalaxyTransition } from '../../engine/camera/GalaxyTransition';
import { SpaceEngine } from '../../engine/SpaceEngine';
import { fakeRendererFactory, fakeScheduler, makeSystems } from '../helpers/engine';

function makeRig() {
    const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.005, 2000);
    const controls = { target: new THREE.Vector3(), enabled: true, update: jest.fn() };
    camera.position.set(0, 24, 36);
    return { rig: new CameraRig(camera, controls), camera, controls };
}

describe('CameraRig', () => {
    test('preset top : (0, 110, 0) avec up (0, 0, -1)', () => {
        const { rig, camera } = makeRig();
        rig.preset('top');
        expect(camera.position.toArray()).toEqual([0, 110, 0]);
        expect(camera.up.toArray()).toEqual([0, 0, -1]);
    });

    test('preset side : (0, 4, 90) avec up (0, 1, 0)', () => {
        const { rig, camera } = makeRig();
        rig.preset('top');
        rig.preset('side');
        expect(camera.position.toArray()).toEqual([0, 4, 90]);
        expect(camera.up.toArray()).toEqual([0, 1, 0]);
    });

    test('preset galaxy : vue du dessus à 220, contrôles coupés', () => {
        const { rig, camera, controls } = makeRig();
        rig.preset('galaxy');
        expect(camera.position.toArray()).toEqual([0, 220, 0]);
        expect(controls.enabled).toBe(false);
    });

    test('zoomAt en mode galaxie reste entre 75 et 360', () => {
        const { rig, camera } = makeRig();
        camera.position.set(0, 200, 0);
        for (let i = 0; i < 100; i++) rig.zoomAt(0, 0, -1, { mode: 'galaxy', free: true });
        expect(rig.distance()).toBeGreaterThanOrEqual(MIN_DIST_GALAXY);
        for (let i = 0; i < 100; i++) rig.zoomAt(0, 0, 1, { mode: 'galaxy', free: true });
        expect(rig.distance()).toBeLessThanOrEqual(MAX_DIST_GALAXY);
    });

    test('zoomAt en mode solaire respecte la distance minimale et 180 au plus', () => {
        const { rig } = makeRig();
        for (let i = 0; i < 200; i++) rig.zoomAt(0, 0, -1, { minDist: 10, free: true });
        expect(rig.distance()).toBeGreaterThanOrEqual(10);
        for (let i = 0; i < 200; i++) rig.zoomAt(0, 0, 1, { minDist: 10, free: true });
        expect(rig.distance()).toBeLessThanOrEqual(180);
    });

    test('followTarget déplace cible et caméra du même vecteur', () => {
        const { rig, camera, controls } = makeRig();
        rig.followTarget(new THREE.Vector3(10, 0, 0));
        expect(controls.target.toArray()).toEqual([10, 0, 0]);
        expect(camera.position.toArray()).toEqual([10, 24, 36]);
    });
});

describe('GalaxyTransition', () => {
    test('approche : se termine sur le système visé, voile croissant', () => {
        const { camera, controls } = makeRig();
        camera.position.set(0, 220, 0);
        const marker = new THREE.Mesh();
        marker.position.set(30, 0, 10);
        const t = new GalaxyTransition(camera, controls);
        expect(t.startApproach(marker, 'exo_a')).toBe(true);
        const v = new GalaxyTransition(camera, controls);
        expect(v.startApproach(new THREE.Vector3(30, 0, 10), 'exo_v')).toBe(true); // position seule acceptée
        let result = null;
        for (let i = 0; i < 200 && !result?.done; i++) result = t.update({ deltaFrames: 1 });
        expect(result.done).toBe('exo_a');
        expect(result.overlay).toBeCloseTo(1);
        expect(t.phase).toBe('await-solar-system');
    });
});

describe('SpaceEngine — transitions', () => {
    function makeEngine() {
        const container = document.createElement('div');
        const scheduler = fakeScheduler();
        let t = 0;
        const engine = new SpaceEngine(container, { rendererFactory: fakeRendererFactory(), scheduler, now: () => t });
        const advance = (ms = 1000 / 60) => { t += ms; scheduler.tick(); };
        return { engine, advance };
    }

    test('changer de système pendant une approche annule la transition (un seul exo-système)', () => {
        const { engine, advance } = makeEngine();
        const systems = makeSystems(2).map((s) => ({ ...s, planets: [] }));
        engine.setData({ planets: [], starSystems: systems });
        const selects = [];
        engine.on('select', (e) => selects.push(e));
        engine.transition.startApproach(engine.milkyWay.getSystemPosition(systems[0].id), systems[0].id);
        for (let i = 0; i < 10; i++) advance();
        expect(engine.transition.phase).toBe('galaxy-approach');
        engine.setView({ system: systems[1].id });
        expect(engine.transition.phase).toBe('idle');
        for (let i = 0; i < 200; i++) advance();
        expect(selects).toEqual([]);
        const exoRoots = engine.scene.children.filter((c) => c.userData.exoSystemId);
        expect(exoRoots.map((r) => r.userData.exoSystemId)).toEqual([systems[1].id]);
        engine.dispose();
    });

    test('approche complète → select galaxy-star puis arrivée animée dans le système', () => {
        const { engine, advance } = makeEngine();
        engine.setData({ planets: [] });
        const selects = [];
        const overlays = [];
        engine.on('select', (e) => selects.push(e));
        engine.on('overlay', (o) => overlays.push(o));
        engine.transition.startApproach(engine.milkyWay.getSystemPosition('solar'), 'solar');
        for (let i = 0; i < 200 && !selects.length; i++) advance();
        expect(selects).toEqual([{ type: 'galaxy-star', id: 'solar', systemId: 'solar' }]);
        engine.setView({ system: 'solar' });
        expect(engine.transition.phase).toBe('solar-arrival');
        for (let i = 0; i < 200; i++) advance();
        expect(engine.transition.phase).toBe('idle');
        expect(overlays[overlays.length - 1]).toBe(0);
        expect(engine.controls.enabled).toBe(true);
        engine.dispose();
    });

    test('topView / sideView / resetView placent la caméra', () => {
        const { engine } = makeEngine();
        engine.setData({ planets: [] });
        engine.setView({ system: 'solar' });
        // OrbitControls.update() écarte la caméra du pôle d'un epsilon (comme avant)
        const near = (actual, expected) => actual.toArray().forEach((v, i) => expect(v).toBeCloseTo(expected[i], 3));
        engine.topView();
        near(engine.camera.position, [0, 110, 0]);
        engine.sideView();
        near(engine.camera.position, [0, 4, 90]);
        engine.resetView();
        expect(engine.camera.up.toArray()).toEqual([0, 1, 0]);
        engine.dispose();
    });
});
