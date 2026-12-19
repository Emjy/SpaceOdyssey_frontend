import * as THREE from 'three';
import { GalaxyWorld } from '../../engine/worlds/GalaxyWorld';
import { makeSystems } from '../helpers/engine';
import { toGalaxyMap } from '../../engine/geometry/galacticMap';

function makeWorld() {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.005, 2000);
    const sharedTextures = { starSprite: new THREE.Texture(), selectionRing: new THREE.Texture() };
    const world = new GalaxyWorld({ scene, camera, sharedTextures });
    world.build();
    return { world, scene };
}

describe('GalaxyWorld', () => {
    test('le Soleil est un marqueur interactif dès la construction', () => {
        const { world } = makeWorld();
        const sun = world.getStarMarker('solar');
        expect(sun).toBeTruthy();
        expect(sun.userData).toMatchObject({ type: 'galaxy-star', systemId: 'solar' });
        expect(world.getInteractiveObjects()).toEqual([sun]);
    });

    test('addStarMarkers est idempotent par id et partage la géométrie', () => {
        const { world } = makeWorld();
        const systems = makeSystems(10);
        world.addStarMarkers(systems);
        world.addStarMarkers(systems);
        expect(world.getInteractiveObjects()).toHaveLength(11);
        const a = world.getStarMarker('HOST-0001');
        const b = world.getStarMarker('HOST-0002');
        expect(a.geometry).toBe(b.geometry);
        expect(a.userData).toMatchObject({ type: 'galaxy-star', systemId: 'HOST-0001', label: 'HOST-1' });
    });

    test('les systèmes à 100 al ou moins, ou sans position, n’ont pas de marqueur', () => {
        const { world } = makeWorld();
        world.addStarMarkers([
            { id: 'near', name: 'Proche', starColor: '#fff', distanceLy: 50, galactic: { x: 50, y: 0, z: 0 } },
            { id: 'unknown', name: 'Inconnu', starColor: '#fff', distanceLy: null, galactic: null },
        ]);
        expect(world.getStarMarker('near')).toBeFalsy();
        expect(world.getStarMarker('unknown')).toBeFalsy();
        expect(world.getInteractiveObjects()).toHaveLength(1);
    });

    test('un système lointain est placé à sa vraie position sur la carte', () => {
        const { world } = makeWorld();
        const galactic = { x: 1200, y: 30, z: -1600 };
        world.addStarMarkers([{ id: 'far', name: 'Loin', starColor: '#fff', distanceLy: 2000, galactic }]);
        const sun = world.getStarMarker('solar').position;
        const expected = toGalaxyMap(galactic, { x: sun.x, z: sun.z }, { x: 0, z: 0 });
        const marker = world.getStarMarker('far');
        expect(marker.position.x).toBeCloseTo(expected.x, 6);
        expect(marker.position.z).toBeCloseTo(expected.z, 6);
    });

    test('une galaxie externe masque la Voie lactée et ses étoiles', () => {
        const { world } = makeWorld();
        world.addStarMarkers(makeSystems(2));
        world.setSelection({ selectedMilkyWay: 'Andromeda', externalGalaxy: { id: 'andromeda', image: null }, galaxies: [] });
        expect(world.getStarMarker('solar').visible).toBe(false);
        expect(world.getStarMarker('HOST-0001').visible).toBe(false);
        world.setSelection({ selectedMilkyWay: 'Milky Way', externalGalaxy: null, galaxies: [] });
        expect(world.getStarMarker('solar').visible).toBe(true);
        expect(world.getStarMarker('HOST-0001').visible).toBe(true);
    });

    test('un marqueur ajouté pendant une galaxie externe reste masqué', () => {
        const { world } = makeWorld();
        world.setSelection({ selectedMilkyWay: 'Andromeda', externalGalaxy: { id: 'andromeda' }, galaxies: [] });
        world.addStarMarkers(makeSystems(1));
        expect(world.getStarMarker('HOST-0000').visible).toBe(false);
    });

    test('spinBy tourne le disque, sauf sur une galaxie externe', () => {
        const { world } = makeWorld();
        world.spinBy(100);
        expect(world.disk.rotation.y).toBeCloseTo(0.5);
        world.setSelection({ selectedMilkyWay: 'Andromeda', externalGalaxy: { id: 'andromeda' }, galaxies: [] });
        world.spinBy(100);
        expect(world.disk.rotation.y).toBeCloseTo(0.5);
    });

    test('update fait tourner le disque et monter les étoiles du centre', () => {
        const { world } = makeWorld();
        const before = world.escPos[1];
        world.update({ now: 1000, deltaFrames: 1 });
        expect(world.disk.rotation.y).toBeLessThan(0);
        expect(world.escPos[1]).toBeGreaterThan(before);
    });

    test('dispose retire la galaxie de la scène', () => {
        const { world, scene } = makeWorld();
        world.dispose();
        expect(scene.children).toHaveLength(0);
    });
});
