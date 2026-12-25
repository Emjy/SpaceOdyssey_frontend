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

const NEIGHBORS = [
    { id: 'hyg:0', name: 'Soleil', x: 0, y: 0, z: 0, absmag: 4.85, bv: 0.66 },
    { id: 'hyg:1', name: 'Sirius', x: 8.6, y: 0, z: 0, absmag: 1.4, bv: 0 },
];

describe('SpaceEngine', () => {
    test('setData incrémental : 0 puis 400 systèmes → 400 marqueurs dans la Voie lactée, sans doublon', () => {
        const { engine } = makeEngine();
        engine.setData({ starSystems: [] });
        expect(engine.milkyWay.systemCount()).toBe(0);
        const systems = makeSystems(400);
        engine.setData({ starSystems: systems });
        expect(engine.milkyWay.systemCount()).toBe(400);
        engine.setData({ starSystems: systems });
        expect(engine.milkyWay.systemCount()).toBe(400);
        expect(engine.milkyWay.getSystemPosition('solar').toArray()).toEqual([0, 0, 0]);
        engine.dispose();
    });

    test('setData : des références inchangées (planets, galaxies) ne relancent ni la sélection de galaxie ni les lunes', () => {
        const { engine } = makeEngine();
        const planets = [];
        const asteroids = [];
        const galaxies = [];
        engine.setData({ planets, asteroids, starSystems: [], galaxies });
        engine.moonsDirty = false;
        const applySpy = jest.spyOn(engine, 'applyGalaxySelection');
        engine.setData({ planets, asteroids, starSystems: makeSystems(3), galaxies });
        expect(applySpy).not.toHaveBeenCalled();
        expect(engine.moonsDirty).toBe(false);
        engine.dispose();
    });

    test('voisinage : un vol vers une étoile se termine par un select neighborhood-star', () => {
        const { engine, advance } = makeEngine();
        const events = [];
        engine.on('select', (e) => events.push(['select', e]));
        engine.on('travel', (e) => events.push(['travel', e]));
        engine.setView({ system: 'neighborhood' });
        engine.setData({ neighborhood: { stars: NEIGHBORS } });
        expect(engine.getInteractiveObjects()).toHaveLength(1);
        expect(engine.travelTo('hyg:1')).toBe(true);
        advance(1000);
        advance(5000);
        const selects = events.filter(([k]) => k === 'select');
        expect(selects).toEqual([['select', { type: 'neighborhood-star', id: 'hyg:1', systemId: null }]]);
        expect(events.filter(([k]) => k === 'travel').at(-1)).toEqual(['travel', null]);
        expect(engine.controls.target.x).toBeCloseTo(8.6, 3);
        engine.dispose();
    });

    test('voisinage : ouvrir un système pendant un vol l’annule sans select tardif', () => {
        const { engine, advance } = makeEngine();
        const selects = [];
        engine.on('select', (e) => selects.push(e));
        engine.setView({ system: 'neighborhood' });
        engine.setData({ neighborhood: { stars: NEIGHBORS } });
        engine.travelTo('hyg:1');
        advance(500);
        engine.setView({ system: 'solar' });
        advance(5000);
        expect(selects).toEqual([]);
        expect(engine.travel.active).toBe(false);
        engine.dispose();
    });

    test('voisinage : travelTo dans un système ou vers une étoile inconnue est refusé', () => {
        const { engine } = makeEngine();
        engine.setData({ neighborhood: { stars: NEIGHBORS } });
        engine.setView({ system: 'solar' });
        expect(engine.travelTo('hyg:1')).toBe(false);
        engine.setView({ system: null });
        expect(engine.travelTo('hyg:404')).toBe(false);
        expect(engine.travelTo('hyg:1')).toBe(true);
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

    test('le conteneur est observé (ResizeObserver) : son redimensionnement ajuste la caméra ; dispose déconnecte', () => {
        const observers = [];
        global.ResizeObserver = class { constructor(cb) { this.cb = cb; this.observe = jest.fn(); this.disconnect = jest.fn(); observers.push(this); } };
        const { engine, container } = makeEngine();
        expect(observers).toHaveLength(1);
        expect(observers[0].observe).toHaveBeenCalledWith(container);
        const resize = jest.spyOn(engine, 'resize');
        observers[0].cb([]);
        expect(resize).toHaveBeenCalled();
        engine.dispose();
        expect(observers[0].disconnect).toHaveBeenCalled();
        delete global.ResizeObserver;
    });

    test('un système exo déjà affiché dont les données changent (même id) est reconstruit', () => {
        const { engine } = makeEngine();
        const [sys] = makeSystems(1);
        engine.setData({ starSystems: [sys] });
        engine.setView({ system: sys.id });
        const first = engine.exo;
        expect(first.system).toBe(sys);
        const updated = { ...sys, planets: [{ name: 'b', id: 'b' }] };
        engine.setData({ starSystems: [updated] });
        expect(engine.exo).not.toBe(first);
        expect(engine.exo.system).toBe(updated);
        engine.setData({ starSystems: [updated] }); // même référence : rien
        engine.dispose();
    });
    test('voisinage : entrées de recherche émises, une par étoile (système apparié = alias)', () => {
        const { engine } = makeEngine();
        const lists = [];
        engine.on('neighborhoodEntries', (entries) => lists.push(entries));
        const sirius = { ...makeSystems(1)[0], id: 'exo_sirius', name: 'Sirius A', hd: '48915', distanceLy: 8.6, galactic: { x: 8.6, y: 0, z: 0 } };
        engine.setData({ neighborhood: { stars: [...NEIGHBORS.slice(0, 1), { ...NEIGHBORS[1], hd: '48915' }] } });
        engine.setData({ starSystems: [sirius] });
        const last = lists.at(-1);
        expect(last).toEqual([
            { id: 'hyg:0', name: 'Soleil', aliases: [] },
            { id: 'hyg:1', name: 'Sirius', aliases: ['Sirius A'] },
        ]);
        engine.dispose();
    });
});
