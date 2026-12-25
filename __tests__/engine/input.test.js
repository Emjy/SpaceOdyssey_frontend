import * as THREE from 'three';
import { PointerInput } from '../../engine/input/PointerInput';

function pointer(type, x, y) {
    const e = new Event(type, { bubbles: true });
    Object.assign(e, { clientX: x, clientY: y, pointerId: 1 });
    return e;
}

function setup() {
    const element = document.createElement('div');
    element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 });
    document.body.appendChild(element);
    const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());
    mesh.userData = { type: 'planet', name: 'terre', systemId: 'solar' };
    mesh.position.set(0.05, 0.05, 0); // hors de l'axe : le pôle de la sphère n'a que des triangles dégénérés
    mesh.updateMatrixWorld();
    const onClick = jest.fn();
    const onHover = jest.fn();
    const onGalaxyDrag = jest.fn();
    const onZoom = jest.fn();
    const input = new PointerInput(element, { getObjects: () => [mesh], camera, onHover, onClick, onGalaxyDrag, onZoom });
    return { element, input, onClick, onHover, onGalaxyDrag, onZoom };
}

describe('PointerInput', () => {
    test('appui puis relâche au même point sur un objet → onClick(userData)', () => {
        const { element, input, onClick } = setup();
        element.dispatchEvent(pointer('pointerdown', 400, 300));
        element.dispatchEvent(pointer('pointerup', 400, 300));
        expect(onClick).toHaveBeenCalledWith({ type: 'planet', name: 'terre', systemId: 'solar' }, expect.objectContaining({ object: expect.any(Object) }));
        input.dispose();
    });

    test('un glisser de 20 px n’est pas un clic', () => {
        const { element, input, onClick } = setup();
        element.dispatchEvent(pointer('pointerdown', 400, 300));
        element.dispatchEvent(pointer('pointermove', 420, 300));
        element.dispatchEvent(pointer('pointerup', 420, 300));
        expect(onClick).not.toHaveBeenCalled();
        input.dispose();
    });

    test('clic dans le vide → pas de onClick', () => {
        const { element, input, onClick } = setup();
        element.dispatchEvent(pointer('pointerdown', 10, 10));
        element.dispatchEvent(pointer('pointerup', 10, 10));
        expect(onClick).not.toHaveBeenCalled();
        input.dispose();
    });

    test('survol → onHover avec l’objet touché et la position locale', () => {
        const { element, input, onHover } = setup();
        element.dispatchEvent(pointer('pointermove', 400, 300));
        const [hit, pos] = onHover.mock.calls.at(-1);
        expect(hit.object.userData.name).toBe('terre');
        expect(pos).toEqual({ x: 400, y: 300 });
        expect(element.style.cursor).toBe('pointer');
        input.dispose();
    });

    test('glisser transmet le déplacement horizontal (rotation de la galaxie)', () => {
        const { element, input, onGalaxyDrag } = setup();
        element.dispatchEvent(pointer('pointerdown', 400, 300));
        window.dispatchEvent(pointer('pointermove', 430, 300));
        expect(onGalaxyDrag).toHaveBeenCalledWith(30);
        window.dispatchEvent(pointer('pointerup', 430, 300));
        window.dispatchEvent(pointer('pointermove', 460, 300));
        expect(onGalaxyDrag).toHaveBeenCalledTimes(1);
        input.dispose();
    });

    test('molette → onZoom(ndcX, ndcY, signe) ; dispose retire les écouteurs', () => {
        const { element, input, onZoom } = setup();
        const wheel = new Event('wheel', { cancelable: true });
        Object.assign(wheel, { clientX: 400, clientY: 300, deltaY: 100 });
        element.dispatchEvent(wheel);
        expect(onZoom).toHaveBeenCalledWith(0, 0, 1);
        input.dispose();
        element.dispatchEvent(wheel);
        expect(onZoom).toHaveBeenCalledTimes(1);
    });

    test('pavé tactile : petits deltas → pas proportionnels, deltaY nul ignoré, cran plafonné', () => {
        const { element, input, onZoom } = setup();
        const wheel = (deltaY, deltaMode = 0) => {
            const e = new Event('wheel', { cancelable: true });
            Object.assign(e, { clientX: 400, clientY: 300, deltaY, deltaMode });
            element.dispatchEvent(e);
        };
        wheel(4);
        expect(onZoom).toHaveBeenLastCalledWith(0, 0, 0.04);
        wheel(0);
        expect(onZoom).toHaveBeenCalledTimes(1);
        wheel(-900);
        expect(onZoom).toHaveBeenLastCalledWith(0, 0, -1);
        wheel(3, 1); // en lignes
        expect(onZoom).toHaveBeenLastCalledWith(0, 0, 0.48);
        input.dispose();
    });

    test('doigt : un tremblement de 5 px reste un toucher ; à la souris, 5 px est un glisser', () => {
        const { element, input, onClick } = setup();
        const ev = (type, x, pointerType) => Object.assign(pointer(type, x, 300), { pointerType });
        element.dispatchEvent(ev('pointerdown', 400, 'touch'));
        element.dispatchEvent(ev('pointermove', 405, 'touch'));
        element.dispatchEvent(ev('pointerup', 405, 'touch'));
        expect(onClick).toHaveBeenCalledTimes(1);
        element.dispatchEvent(ev('pointerdown', 400, 'mouse'));
        element.dispatchEvent(ev('pointermove', 405, 'mouse'));
        element.dispatchEvent(ev('pointerup', 405, 'mouse'));
        expect(onClick).toHaveBeenCalledTimes(1);
        input.dispose();
    });

    test('clic droit sans mouvement : pas de sélection', () => {
        const { element, input, onClick } = setup();
        element.dispatchEvent(Object.assign(pointer('pointerdown', 400, 300), { button: 2 }));
        element.dispatchEvent(Object.assign(pointer('pointerup', 400, 300), { button: 2 }));
        expect(onClick).not.toHaveBeenCalled();
        input.dispose();
    });
});

describe('neighborhoodLabel', () => {
    // eslint-disable-next-line global-require
    const { neighborhoodLabel } = require('../../engine/input/sceneInteraction');
    test('nom et distance en français ; le Soleil sans distance', () => {
        expect(neighborhoodLabel({ name: 'Sirius', distanceLy: 8.6 })).toBe('Sirius · 8,6 al');
        expect(neighborhoodLabel({ name: 'Véga', distanceLy: 25.05 })).toBe('Véga · 25,1 al');
        expect(neighborhoodLabel({ name: 'Soleil', distanceLy: 0 })).toBe('Soleil');
    });
});
