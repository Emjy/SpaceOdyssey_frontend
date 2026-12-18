import { SpaceEngine } from '../../engine/SpaceEngine';
import { fakeRendererFactory, fakeScheduler, makeSystems } from '../helpers/engine';

function makeEngine(size) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const rendererFactory = fakeRendererFactory(size);
    const scheduler = fakeScheduler();
    let t = 0;
    const now = () => t;
    const engine = new SpaceEngine(container, { rendererFactory, scheduler, now });
    const advance = (ms) => { t += ms; scheduler.tick(); };
    return { engine, container, rendererFactory, advance };
}

describe('SpaceEngine', () => {
    test('setData incrémental : 0 puis 400 systèmes → 400 marqueurs + le Soleil, sans doublon', () => {
        const { engine } = makeEngine();
        engine.setData({ starSystems: [] });
        expect(engine.galaxy.getInteractiveObjects()).toHaveLength(1);
        const systems = makeSystems(400);
        engine.setData({ starSystems: systems });
        expect(engine.galaxy.getInteractiveObjects()).toHaveLength(401);
        engine.setData({ starSystems: systems });
        expect(engine.galaxy.getInteractiveObjects()).toHaveLength(401);
        engine.dispose();
    });

    test('dispose libère le renderer, retire le canvas et vide la scène', () => {
        const { engine, container, rendererFactory } = makeEngine();
        const scene = engine.scene;
        engine.dispose();
        const { renderer } = rendererFactory.made[0];
        expect(renderer.dispose).toHaveBeenCalled();
        expect(container.querySelector('canvas')).toBeNull();
        expect(scene.children).toHaveLength(0);
    });

    test('rend une image par tick, et aucune en pause', () => {
        const { engine, rendererFactory, advance } = makeEngine();
        const { renderer } = rendererFactory.made[0];
        advance(50);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        engine.setView({ paused: true });
        advance(50); advance(50); advance(50);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        engine.dispose();
    });

    test('un conteneur de taille nulle donne un aspect de caméra fini', () => {
        const { engine } = makeEngine({ width: 0, height: 0 });
        expect(Number.isFinite(engine.camera.aspect)).toBe(true);
        engine.resize();
        expect(Number.isFinite(engine.camera.aspect)).toBe(true);
        engine.dispose();
    });

    test('on renvoie un désabonnement et dispose coupe les écouteurs', () => {
        const { engine } = makeEngine();
        const fn = jest.fn();
        engine.on('overlay', fn);
        engine.emitter.emit('overlay', 0.5);
        engine.dispose();
        engine.emitter.emit('overlay', 1);
        expect(fn).toHaveBeenCalledTimes(1);
    });
});
