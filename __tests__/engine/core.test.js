import { Emitter } from '../../engine/core/events';
import { RenderLoop } from '../../engine/core/RenderLoop';

jest.mock('three', () => {
    const actual = jest.requireActual('three');
    class FakeWebGLRenderer {
        constructor() { this.domElement = document.createElement('canvas'); this.size = null; }
        setPixelRatio() {}
        setClearColor() {}
        setSize(w, h) { this.size = { w, h }; }
        dispose() {}
        forceContextLoss() { this.contextLost = true; }
    }
    return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});
// eslint-disable-next-line import/first
import { createRenderer } from '../../engine/core/createRenderer';

function fakeScheduler() {
    let pending = null;
    return {
        request: (fn) => { pending = fn; return 1; },
        cancel: () => { pending = null; },
        tick: () => { const fn = pending; pending = null; if (fn) fn(); },
    };
}

describe('Emitter', () => {
    test('on renvoie une fonction de désabonnement effective', () => {
        const e = new Emitter();
        const fn = jest.fn();
        const off = e.on('select', fn);
        e.emit('select', 1);
        off();
        e.emit('select', 2);
        expect(fn).toHaveBeenCalledTimes(1);
        expect(fn).toHaveBeenCalledWith(1);
    });

    test('emit sans abonné ne lève pas', () => {
        expect(() => new Emitter().emit('rien')).not.toThrow();
    });
});

describe('RenderLoop', () => {
    function setup(idleFps) {
        let t = 0;
        const scheduler = fakeScheduler();
        const onFrame = jest.fn();
        const loop = new RenderLoop({ onFrame, scheduler, now: () => t, idleFps });
        const advance = (ms) => { t += ms; scheduler.tick(); };
        return { loop, onFrame, advance };
    }

    test('au repos à 30 FPS, une image sur deux est rendue', () => {
        const { loop, onFrame, advance } = setup(30);
        loop.start();
        for (let i = 0; i < 6; i++) advance(1000 / 60);
        expect(onFrame).toHaveBeenCalledTimes(3);
    });

    test('pendant un boost, chaque image est rendue', () => {
        const { loop, onFrame, advance } = setup(30);
        loop.start();
        loop.boost(900);
        // 17 ms : un vrai rAF à 60 Hz arrive rarement exactement à 16,67 ms.
        for (let i = 0; i < 6; i++) advance(17);
        expect(onFrame).toHaveBeenCalledTimes(6);
    });

    test('en pause ou onglet caché, aucune image', () => {
        const { loop, onFrame, advance } = setup(60);
        loop.start();
        loop.setPaused(true);
        advance(20); advance(20);
        loop.setPaused(false);
        loop.setHidden(true);
        advance(20);
        expect(onFrame).not.toHaveBeenCalled();
    });

    test('deltaMs plafonné à 100 après une longue pause et damp cohérent', () => {
        const { loop, onFrame, advance } = setup(60);
        loop.start();
        advance(5000);
        const frame = onFrame.mock.calls[0][0];
        expect(frame.deltaMs).toBe(100);
        expect(frame.deltaFrames).toBeCloseTo(6);
        expect(frame.damp(0.5)).toBeCloseTo(1 - 0.5 ** 6);
    });

    test('stop arrête la boucle', () => {
        const { loop, onFrame, advance } = setup(60);
        loop.start();
        loop.stop();
        advance(20);
        expect(onFrame).not.toHaveBeenCalled();
    });
});

describe('createRenderer', () => {
    test('un conteneur de taille nulle donne une taille d’au moins 1×1', () => {
        const container = document.createElement('div');
        const { renderer, resize, dispose } = createRenderer(container);
        expect(container.contains(renderer.domElement)).toBe(true);
        expect(resize()).toEqual({ width: 1, height: 1 });
        dispose();
        expect(container.contains(renderer.domElement)).toBe(false);
    });

    test('dispose rend le contexte WebGL au navigateur (forceContextLoss)', () => {
        const { renderer, dispose } = createRenderer(document.createElement('div'));
        dispose();
        expect(renderer.contextLost).toBe(true);
    });
});
