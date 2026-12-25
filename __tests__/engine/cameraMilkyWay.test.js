import * as THREE from 'three';
import { MOUSE, TOUCH } from 'three';
import {
    CameraRig, MIN_DIST_MILKYWAY, MAX_DIST_MILKYWAY, ZOOM_STEP_MILKYWAY, clipPlanesFor,
} from '../../engine/camera/CameraRig';

function makeRig() {
    const camera = new THREE.PerspectiveCamera(50, 16 / 10, 0.005, 2000); // format de référence des vues larges
    const controls = { target: new THREE.Vector3(), enabled: true, update: jest.fn() };
    camera.position.set(0, 24, 36);
    return { rig: new CameraRig(camera, controls), camera, controls };
}

describe('CameraRig : mode Voie lactée', () => {
    test('bornes 0,5 – 150 000 al, cran de 7 %', () => {
        expect([MIN_DIST_MILKYWAY, MAX_DIST_MILKYWAY, ZOOM_STEP_MILKYWAY]).toEqual([0.5, 150000, 0.07]);
        const { rig, camera } = makeRig();
        camera.position.set(0, 100000, 0);
        let steps = 0;
        while (rig.zoomAt(0, 0, 1, { mode: 'milkyway' })) steps++;
        expect(rig.distance()).toBeLessThanOrEqual(150000);
        expect(rig.distance()).toBeGreaterThan(150000 / 1.15);
        steps = 0;
        while (rig.zoomAt(0, 0, -1, { mode: 'milkyway' })) steps++;
        expect(rig.distance()).toBeGreaterThanOrEqual(0.5);
        expect(steps).toBeGreaterThanOrEqual(150);
        expect(steps).toBeLessThanOrEqual(190);
    });

    test('zoom ancré : la cible glisse vers le point d\'ancrage', () => {
        const { rig, camera, controls } = makeRig();
        camera.position.set(0, 1000, 0);
        camera.lookAt(0, 0, 0);
        const anchor = new THREE.Vector3(300, 0, 0);
        const before = controls.target.distanceTo(anchor);
        for (let i = 0; i < 15; i++) rig.zoomAt(0, 0, -1, { mode: 'milkyway', anchor });
        expect(controls.target.distanceTo(anchor)).toBeLessThan(before * 0.5);
    });

    test('préréglages : vue d\'ensemble autour du centre galactique, contrôles réglés', () => {
        const { rig, camera, controls } = makeRig();
        rig.preset('milkyway-overview');
        expect(controls.target.toArray()).toEqual([26000, 0, 0]);
        expect(camera.position.toArray()).toEqual([26000, 90000, 52000]);
        expect(controls.enabled).toBe(true);
        expect(controls.enableZoom).toBe(false);
        expect(controls.screenSpacePanning).toBe(true);
        expect(controls.mouseButtons).toEqual({ LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE });
        expect(controls.touches).toEqual({ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN });
        rig.preset('milkyway-neighborhood');
        expect(camera.position.toArray()).toEqual([18, 12, 24]);
        const t = rig.presetTarget('milkyway-edge');
        expect(t.target.toArray()).toEqual([26000, 0, 0]);
        expect(t.position.toArray()).toEqual([26000, 4000, 110000]);
        expect(camera.position.toArray()).toEqual([18, 12, 24]); // presetTarget ne bouge rien
    });

    test('écran en portrait : vues larges reculées pour garder toute la galaxie ; vues proches inchangées', () => {
        const { rig, camera } = makeRig();
        const landscape = rig.presetTarget('milkyway-overview');
        camera.aspect = 390 / 844;
        const portrait = rig.presetTarget('milkyway-overview');
        const d = (t) => t.position.distanceTo(t.target);
        expect(d(portrait)).toBeGreaterThan(d(landscape) * 2);
        expect(portrait.target.toArray()).toEqual(landscape.target.toArray());
        expect(rig.presetTarget('milkyway-neighborhood').position.toArray()).toEqual([18, 12, 24]);
    });

    test('écran en portrait : depuis la vue d’ensemble, le zoom avant et arrière fonctionne', () => {
        const { rig, camera } = makeRig();
        camera.aspect = 390 / 844;
        rig.preset('milkyway-overview');
        const d0 = rig.distance();
        expect(rig.zoomAt(0, 0, -1, { mode: 'milkyway', free: true })).toBe(true);
        expect(rig.distance()).toBeLessThan(d0);
        expect(rig.zoomAt(0, 0, 1, { mode: 'milkyway', free: true })).toBe(true);
        expect(rig.distance()).toBeCloseTo(d0 * 0.93 * 1.07, 0);
    });

    test('plan lointain : la galaxie entière reste visible même tout près d’une étoile', () => {
        expect(clipPlanesFor(30).far).toBeGreaterThanOrEqual(200000);
        expect(clipPlanesFor(0.5).far).toBeGreaterThanOrEqual(200000);
    });

    test('plans de coupe adaptés aux extrêmes', () => {
        expect(clipPlanesFor(0.5).near).toBeLessThanOrEqual(0.0005);
        expect(clipPlanesFor(150000).far).toBeGreaterThanOrEqual(600000 * 0.9);
        expect(clipPlanesFor(150000).near).toBeLessThanOrEqual(50);
    });

    test('updateClipPlanes : projection recalculée seulement au-delà de 10 %', () => {
        const { rig, camera } = makeRig();
        camera.position.set(0, 0, 1000);
        const spy = jest.spyOn(camera, 'updateProjectionMatrix');
        rig.updateClipPlanes();
        expect(camera.near).toBeCloseTo(1, 5);
        expect(spy).toHaveBeenCalledTimes(1);
        camera.position.set(0, 0, 1050);
        rig.updateClipPlanes();
        expect(spy).toHaveBeenCalledTimes(1);
        camera.position.set(0, 0, 2000);
        rig.updateClipPlanes();
        expect(spy).toHaveBeenCalledTimes(2);
    });
});
