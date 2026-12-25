import * as THREE from 'three';
import { ExternalGalaxyWorld } from '../../engine/worlds/ExternalGalaxyWorld';

function makeWorld() {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.005, 2000);
    const world = new ExternalGalaxyWorld({ scene, camera }).build();
    return { world, scene };
}

describe('ExternalGalaxyWorld', () => {
    test('rien d’affiché pour la Voie lactée', () => {
        const { world } = makeWorld();
        world.setSelection({ selectedMilkyWay: null, externalGalaxy: null, galaxies: [] });
        expect(world.isExternal).toBe(false);
        expect(world.plane.visible).toBe(false);
    });

    test('une galaxie externe sans image reste masquée mais marque le mode externe', () => {
        const { world } = makeWorld();
        world.setSelection({ selectedMilkyWay: 'galaxy:m31', externalGalaxy: { id: 'm31', image: null }, galaxies: [] });
        expect(world.isExternal).toBe(true);
        expect(world.plane.visible).toBe(false);
    });

    test('retour à la Voie lactée : image libérée et masquée', () => {
        const { world } = makeWorld();
        const map = new THREE.Texture();
        const spy = jest.spyOn(map, 'dispose');
        world.plane.material.map = map;
        world.plane.visible = true;
        world.setSelection({ selectedMilkyWay: null, externalGalaxy: null, galaxies: [] });
        expect(spy).toHaveBeenCalled();
        expect(world.plane.visible).toBe(false);
        expect(world.isExternal).toBe(false);
    });

    test('pas d’objets interactifs ; dispose retire tout de la scène', () => {
        const { world, scene } = makeWorld();
        expect(world.getInteractiveObjects()).toEqual([]);
        world.dispose();
        expect(scene.children).toHaveLength(0);
    });
});
