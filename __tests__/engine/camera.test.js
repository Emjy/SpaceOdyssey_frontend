import * as THREE from 'three';
import { CameraRig } from '../../engine/camera/CameraRig';
import { SpaceEngine } from '../../engine/SpaceEngine';
import { fakeRendererFactory, fakeScheduler } from '../helpers/engine';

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

    test('preset external-galaxy : vue du dessus à 220, contrôles coupés', () => {
        const { rig, camera, controls } = makeRig();
        rig.preset('external-galaxy');
        expect(camera.position.toArray()).toEqual([0, 220, 0]);
        expect(controls.enabled).toBe(false);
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

describe('SpaceEngine — vues d’un système', () => {
    function makeEngine() {
        const container = document.createElement('div');
        const engine = new SpaceEngine(container, { rendererFactory: fakeRendererFactory(), scheduler: fakeScheduler(), now: () => 0 });
        return { engine };
    }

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
