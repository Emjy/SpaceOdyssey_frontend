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
    test('preset top : à la verticale, haut de l’image vers le nord', () => {
        const { rig, camera } = makeRig();
        rig.preset('top');
        expect(camera.position.toArray()).toEqual([0, 110, 0.12]);
        expect(camera.up.toArray()).toEqual([0, 1, 0]);
        expect(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).z).toBeCloseTo(-1, 3);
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
        const scheduler = fakeScheduler();
        let t = 0;
        const engine = new SpaceEngine(container, { rendererFactory: fakeRendererFactory(), scheduler, now: () => t });
        const frame = () => { t += 1000 / 60; scheduler.tick(); };
        const settle = () => { for (let i = 0; i < 200; i++) frame(); };
        return { engine, frame, settle };
    }

    test('topView / sideView / resetView : la caméra y glisse', () => {
        const { engine, settle } = makeEngine();
        engine.setData({ planets: [] });
        engine.setView({ system: 'solar' });
        // OrbitControls.update() écarte la caméra du pôle d'un epsilon (comme avant)
        const near = (actual, expected) => actual.toArray().forEach((v, i) => expect(v).toBeCloseTo(expected[i], 3));
        engine.topView();
        settle();
        near(engine.camera.position, [0, 110, 0.12]);
        engine.sideView();
        settle();
        near(engine.camera.position, [0, 4, 90]);
        engine.resetView();
        settle();
        near(engine.camera.up, [0, 1, 0]);
        engine.dispose();
    });

    test('changement de vue : ni saut ni bascule de l’image, et un geste reprend la main', () => {
        const { engine, frame, settle } = makeEngine();
        engine.setData({ planets: [] });
        engine.setView({ system: 'solar' });
        frame();
        engine.camera.position.set(20, 10, -60); // de l'autre côté : le cas le plus délicat
        engine.rig.holdDistance();
        frame();
        let turn = 0;
        const watch = (n) => {
            for (let i = 0; i < n; i++) {
                const before = engine.camera.quaternion.clone();
                frame();
                turn = Math.max(turn, before.angleTo(engine.camera.quaternion));
            }
        };
        engine.topView();
        watch(200);
        expect(turn * 60 * 180 / Math.PI).toBeLessThan(130); // degrés par seconde
        engine.sideView();
        watch(20);
        engine.interaction.onZoom(0, 0, -1);
        const at = engine.camera.position.clone();
        frame();
        expect(engine.glide.active).toBe(false);
        expect(engine.camera.position.distanceTo(at)).toBeLessThan(3);
        settle();
        expect(engine.camera.up.y).toBe(1); // l'horizon se redresse
        engine.dispose();
    });
});
