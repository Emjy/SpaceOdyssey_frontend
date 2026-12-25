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
    const onMove = jest.fn();
    const onTurn = jest.fn();
    const onFling = jest.fn();
    const onZoom = jest.fn();
    const onPinch = jest.fn();
    const onPinchEnd = jest.fn();
    const clock = { t: 0 };
    const input = new PointerInput(element, { getObjects: () => [mesh], camera, onHover, onClick, onMove, onTurn, onFling, onZoom, onPinch, onPinchEnd, now: () => clock.t });
    return { element, input, onClick, onHover, onMove, onTurn, onFling, onZoom, onPinch, onPinchEnd, clock };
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

    test('souris : glisser déplace, clic droit ou Maj fait pivoter', () => {
        const { element, input, onMove, onTurn } = setup();
        const drag = (extra) => {
            element.dispatchEvent(Object.assign(pointer('pointerdown', 400, 300), extra));
            window.dispatchEvent(pointer('pointermove', 430, 310));
            window.dispatchEvent(pointer('pointerup', 430, 310));
            window.dispatchEvent(pointer('pointermove', 460, 300)); // relâché : plus rien
        };
        drag({ button: 0 });
        expect(onMove.mock.calls).toEqual([[30, 10]]);
        expect(onTurn).not.toHaveBeenCalled();
        drag({ button: 2 });
        drag({ button: 0, shiftKey: true });
        expect(onTurn.mock.calls).toEqual([[30, 10, 0], [30, 10, 0]]);
        input.dispose();
    });

    describe('doigts', () => {
        const touchOn = (element) => (type, ...points) => {
            const e = new Event(type, { bubbles: true, cancelable: true });
            e.touches = points.map(([clientX, clientY]) => ({ clientX, clientY }));
            element.dispatchEvent(e);
        };

        test('un doigt déplace, avec un élan au lâcher', () => {
            const { element, input, onMove, onTurn, onFling, clock } = setup();
            const touch = touchOn(element);
            touch('touchstart', [400, 300]);
            for (let i = 1; i <= 5; i++) { clock.t += 16; touch('touchmove', [400 + i * 12, 300]); }
            clock.t += 16;
            touch('touchend');
            expect(onMove).toHaveBeenLastCalledWith(12, 0);
            expect(onTurn).not.toHaveBeenCalled();
            expect(onFling).toHaveBeenCalledWith('move', expect.closeTo(0.75), 0);
            input.dispose();
        });

        test('doigt arrêté avant d’être levé : pas d’élan', () => {
            const { element, input, onFling, clock } = setup();
            const touch = touchOn(element);
            touch('touchstart', [400, 300]);
            clock.t += 16;
            touch('touchmove', [440, 300]);
            clock.t += 300;
            touch('touchend');
            expect(onFling).not.toHaveBeenCalled();
            input.dispose();
        });

        test('deux doigts qui glissent ou tournent : pivote sans zoomer', () => {
            const { element, input, onMove, onTurn, onPinch } = setup();
            const touch = touchOn(element);
            touch('touchstart', [300, 300], [500, 300]);
            for (let i = 1; i <= 5; i++) touch('touchmove', [300 + i * 10, 300], [500 + i * 10, 300]);
            expect(onTurn).toHaveBeenLastCalledWith(10, 0, 0);
            touch('touchend');
            onTurn.mockClear();
            touch('touchstart', [300, 300], [500, 300]);
            for (let i = 1; i <= 5; i++) {
                const a = i * 0.06;
                const [x, y] = [100 * Math.cos(a), 100 * Math.sin(a)];
                touch('touchmove', [400 - x, 300 - y], [400 + x, 300 + y]);
            }
            expect(onTurn.mock.calls.at(-1)[2]).toBeCloseTo(0.06, 5);
            expect(onPinch).not.toHaveBeenCalled();
            expect(onMove).not.toHaveBeenCalled();
            input.dispose();
        });

        test('pincement un peu tremblé : zoome sans pivoter', () => {
            const { element, input, onTurn, onPinch } = setup();
            const touch = touchOn(element);
            touch('touchstart', [350, 300], [450, 300]);
            for (let i = 1; i <= 6; i++) touch('touchmove', [350 - i * 8 + i, 300 + i], [450 + i * 8 + i, 300 + i * 2]);
            expect(onPinch).toHaveBeenCalled();
            expect(onTurn).not.toHaveBeenCalled();
            input.dispose();
        });

        test('après un pincement, le doigt restant déplace la vue, sans saut', () => {
            const { element, input, onMove } = setup();
            const touch = touchOn(element);
            touch('touchstart', [350, 300], [450, 300]);
            touch('touchmove', [300, 300], [500, 300]);
            touch('touchend', [300, 300]);
            for (let i = 1; i <= 3; i++) touch('touchmove', [300 + i * 10, 300]);
            expect(onMove.mock.calls).toEqual([[10, 0], [10, 0], [10, 0]]);
            touch('touchend');
            input.dispose();
        });

        test('geste interrompu par le système : le suivant fonctionne', () => {
            const { element, input, onMove } = setup();
            const touch = touchOn(element);
            touch('touchstart', [350, 300], [450, 300]);
            touch('touchcancel');
            touch('touchstart', [400, 300]);
            touch('touchmove', [430, 300]);
            expect(onMove).toHaveBeenCalledWith(30, 0);
            input.dispose();
        });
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
        const { element, input, onZoom, clock } = setup();
        const wheel = (deltaY, deltaMode = 0) => {
            clock.t += 1000;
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

    test('rafale (pavé tactile, molette rapide) : au plus un cran toutes les 100 ms', () => {
        const { element, input, onZoom, clock } = setup();
        const wheel = (deltaY) => {
            const e = new Event('wheel', { cancelable: true });
            Object.assign(e, { clientX: 400, clientY: 300, deltaY });
            element.dispatchEvent(e);
        };
        const total = () => onZoom.mock.calls.reduce((sum, c) => sum + Math.abs(c[2]), 0);
        for (let i = 0; i < 30; i++) { clock.t += 5; wheel(60); } // 150 ms, 18 crans demandés
        expect(total()).toBeLessThanOrEqual(1 + 1.5 + 1e-9); // réserve d'un cran + 1,5 cran regagné
        expect(total()).toBeGreaterThan(2);
        clock.t += 1000;
        onZoom.mockClear();
        wheel(100); // un cran isolé passe en entier
        expect(onZoom).toHaveBeenLastCalledWith(0, 0, 1);
        input.dispose();
    });

    test('pincement : rapport des écarts, sans plafond ; élan à la fin du geste, jamais de clic', () => {
        const { element, input, onZoom, onClick, onPinch, onPinchEnd, clock } = setup();
        const touch = (type, d) => {
            const e = new Event(type);
            e.touches = d == null ? [] : [{ clientX: 400 - d / 2, clientY: 300 }, { clientX: 400 + d / 2, clientY: 300 }];
            element.dispatchEvent(e);
        };
        const finger = (type, id, x) => {
            const e = pointer(type, x, 300);
            Object.defineProperties(e, { pointerType: { value: 'touch' }, pointerId: { value: id } });
            element.dispatchEvent(e);
        };
        finger('pointerdown', 1, 400);
        finger('pointerdown', 2, 400);
        touch('touchstart', 200);
        clock.t = 16;
        touch('touchmove', 250);
        expect(onPinch).toHaveBeenLastCalledWith(expect.closeTo(0), expect.closeTo(0), 0.8);
        touch('touchend');
        expect(onPinchEnd.mock.calls[0][2]).toBeLessThan(0); // continue vers l'avant
        finger('pointerup', 2, 400);
        finger('pointerup', 1, 400);
        expect(onClick).not.toHaveBeenCalled();
        expect(onZoom).not.toHaveBeenCalled();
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
