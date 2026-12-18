import * as THREE from 'three';
import { GalaxyWorld } from '../../engine/worlds/GalaxyWorld';
import { makeSystems } from '../helpers/engine';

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
