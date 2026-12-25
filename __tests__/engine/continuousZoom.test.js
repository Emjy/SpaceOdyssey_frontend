import * as THREE from 'three';
import { SpaceEngine } from '../../engine/SpaceEngine';
import { SYSTEM_UNITS_PER_LY } from '../../engine/camera/scaleBridge';
import { fakeRendererFactory, fakeScheduler, makeSystems } from '../helpers/engine';

const PLANETS = [
    { id: 'terre', name: 'La Terre', englishName: 'Earth', meanRadius: 6371, semimajorAxis: 149598262, sideralOrbit: 365 },
    { id: 'jupiter', name: 'Jupiter', englishName: 'Jupiter', meanRadius: 69911, semimajorAxis: 778340821, sideralOrbit: 4332 },
];

/** Moteur relié à une interface minimale : elle répond aux événements comme useFocusManager. */
function setup(starSystems = []) {
    const container = document.createElement('div');
    const scheduler = fakeScheduler();
    let t = 0;
    const engine = new SpaceEngine(container, { rendererFactory: fakeRendererFactory(), scheduler, now: () => t, loadTexture: () => {} });
    engine.setData({ planets: PLANETS, asteroids: [], starSystems });
    engine.milkyWay.generator = null; // étoiles décoratives : inutiles ici
    const events = [];
    const none = { planet: null, moon: null, asteroid: null };
    engine.on('select', (e) => {
        events.push(e);
        if (e.type === 'galaxy-star') { engine.setView({ system: e.systemId, selection: none }); engine.focusStar(); }
        if (e.type === 'planet') engine.setView({ selection: { ...none, planet: e.id } });
        if (e.type === 'moon') engine.setView({ selection: { ...none, planet: e.parentId, moon: e.id } });
    });
    engine.on('leave', (e) => {
        events.push(e);
        const { planet } = engine.view.selection;
        engine.setView(e.to === 'galaxy' ? { system: null, selection: none } : { selection: e.to === 'planet' ? { ...none, planet } : none });
    });
    const frame = (ms = 1000 / 60) => { t += ms; scheduler.tick(); };
    const view = () => { // position en al, quel que soit le mode
        const p = engine.camera.position.clone();
        return engine.isMilkyWayMode() ? p : p.divideScalar(SYSTEM_UNITS_PER_LY).add(engine.starPos);
    };
    const wheel = (step, until, { x = 0, y = 0, max = 4000 } = {}) => {
        let biggest = 0;
        for (let i = 0; i < max && !until(); i++) {
            if (i % 6 === 0) engine.interaction.onZoom(typeof x === 'function' ? x() : x, y, step);
            const before = view();
            const star = engine.starPos;
            frame();
            biggest = Math.max(biggest, view().distanceTo(before) / Math.max(1e-9, before.distanceTo(star)));
        }
        return biggest;
    };
    return { engine, events, frame, wheel };
}

/** Coordonnées normalisées d'un objet à l'écran. */
const ndcOf = (engine, mesh) => mesh.getWorldPosition(new THREE.Vector3()).project(engine.camera);

describe('vue unique : de la galaxie au Soleil', () => {
    test('la molette sur le Soleil mène de la vue d’ensemble au système, sans saut ni fondu', () => {
        const { engine, events, wheel } = setup();
        const sun = new THREE.Vector3().project(engine.camera);
        const biggest = wheel(-1, () => engine.view.system === 'solar', { x: () => (engine.isMilkyWayMode() ? new THREE.Vector3().project(engine.camera).x : 0), y: sun.y });
        expect(events).toEqual([{ type: 'galaxy-star', id: 'solar', systemId: 'solar' }]);
        expect(biggest).toBeLessThan(0.1); // jamais plus de 10 % de la distance en une image
        expect(engine.rig.distance()).toBeGreaterThan(100); // on est entré par le bord, pas téléporté
        engine.dispose();
    });

    test('curseur immobile sur le Soleil : ni les étoiles voisines ni les pauses ne font dévier le zoom', () => {
        const crowd = Array.from({ length: 200 }, (_, i) => ({
            id: `s${i}`, name: `S${i}`, planets: [], distanceLy: 50,
            galactic: { x: 50 * Math.cos(i), y: 50 * Math.sin(i * 7), z: 50 * Math.sin(i) },
        }));
        const { engine, events, frame, wheel } = setup(crowd);
        const { x, y } = new THREE.Vector3().project(engine.camera);
        for (let i = 0; i < 200 && !events.length; i++) {
            let n = 0;
            wheel(-1, () => events.length > 0 || ++n > 30, { x, y });
            for (let k = 0; k < 60; k++) frame(); // une seconde de pause
        }
        expect(events[0]).toEqual({ type: 'galaxy-star', id: 'solar', systemId: 'solar' });
        engine.dispose();
    });

    test.each([[30, 20], [-40, 45], [80, -30]])('viser à côté du Soleil (%i, %i px) y mène quand même, sans que la caméra le traverse', (dx, dy) => {
        const crowd = Array.from({ length: 300 }, (_, i) => ({
            id: `s${i}`, name: `S${i}`, planets: [], distanceLy: 60,
            galactic: { x: 60 * Math.cos(i), y: 60 * Math.sin(i * 7), z: 60 * Math.sin(i) },
        }));
        const { engine, events, frame, wheel } = setup(crowd);
        engine.controls.target.set(0.6, 0, 0);
        engine.camera.position.set(4.6, 14, 20);
        engine.rig.holdDistance();
        engine.camera.lookAt(engine.controls.target);
        frame();
        const { width, height } = engine.viewportSize();
        const sun = new THREE.Vector3().project(engine.camera);
        const biggest = wheel(-1, () => events.length > 0, { x: sun.x + 2 * dx / width, y: sun.y - 2 * dy / height, max: 2500 });
        expect(events[0]).toEqual({ type: 'galaxy-star', id: 'solar', systemId: 'solar' });
        expect(biggest).toBeLessThan(0.1);
        engine.dispose();
    });

    test('cible mal placée en profondeur : la caméra ne dépasse jamais l’étoile', () => {
        const { engine, events, wheel } = setup();
        engine.camera.position.set(0, 0, 6);
        engine.controls.target.set(0, 0, -20); // bien derrière le Soleil
        engine.rig.holdDistance();
        engine.camera.updateMatrixWorld();
        const biggest = wheel(-1, () => events.length > 0, { max: 2500 });
        expect(events).toHaveLength(1);
        expect(biggest).toBeLessThan(0.1);
        engine.dispose();
    });

    test('clic sur le Soleil depuis la galaxie : vol direct, sans liste de choix', () => {
        const near = [1, 2, 3].map((i) => ({ id: `s${i}`, name: `S${i}`, planets: [], distanceLy: 40, galactic: { x: 40, y: i, z: 0 } }));
        const { engine } = setup(near);
        const onPickList = jest.fn();
        engine.on('pickList', onPickList);
        const { width, height } = engine.viewportSize();
        const p = new THREE.Vector3().project(engine.camera);
        engine.interaction.onPointerClick({ x: (p.x + 1) / 2 * width, y: (1 - p.y) / 2 * height });
        expect(engine.flight.active).toBe(true);
        expect(onPickList.mock.calls.filter(([list]) => list)).toEqual([]);
        engine.dispose();
    });

    test('le système est déjà dessiné avant d’être ouvert, puis la même image à l’autre échelle', () => {
        const { engine, frame } = setup();
        engine.controls.target.set(0, 0, 0);
        engine.camera.position.set(0, 1, 5);
        engine.rig.holdDistance();
        frame();
        expect(engine.solar.root.visible).toBe(true);
        expect(engine.view.system).toBeNull();
        const planet = engine.solar.planets.jupiter.mesh;
        const before = planet.getWorldPosition(new THREE.Vector3()).project(engine.otherCamera);
        engine.enterSystem('solar');
        engine.camera.updateMatrixWorld();
        const after = ndcOf(engine, planet);
        expect(after.x).toBeCloseTo(before.x, 4);
        expect(after.y).toBeCloseTo(before.y, 4);
        engine.dispose();
    });

    test('zoom arrière depuis le système : retour dans la galaxie jusqu’à la vue d’ensemble, sans saut', () => {
        const { engine, events, wheel, frame } = setup();
        engine.setView({ system: 'solar' });
        frame();
        const biggest = wheel(1, () => engine.isMilkyWayMode() && engine.rig.distance() > 100000);
        expect(events).toEqual([{ to: 'galaxy' }]);
        expect(biggest).toBeLessThan(0.25);
        expect(engine.controls.target.distanceTo(new THREE.Vector3(26000, 0, 0))).toBeLessThan(3000);
        engine.dispose();
    });

    test('goToSystem : un seul vol jusqu’à la vue d’ensemble du système', () => {
        const [a] = makeSystems(1);
        const { engine, events, frame } = setup([a]);
        engine.goToSystem(a.id);
        for (let i = 0; i < 500 && engine.view.system == null; i++) frame();
        expect(events).toHaveLength(1);
        expect(engine.view.system).toBe(a.id);
        [0, 24, 36].forEach((v, i) => expect(engine.camera.position.toArray()[i]).toBeCloseTo(v, 1));
        engine.dispose();
    });

    test('la molette reprend la main pendant un vol', () => {
        const { engine, frame } = setup();
        engine.goToSystem('solar');
        for (let i = 0; i < 60; i++) frame();
        const d = engine.rig.distance();
        engine.interaction.onZoom(0, 0, 1);
        expect(engine.flight.active).toBe(false);
        frame();
        expect(engine.rig.distance() / d).toBeCloseTo(1, 1);
        engine.dispose();
    });

    test('interface muette : la main est rendue au bout de 2 s', () => {
        const { engine, frame } = setup();
        engine.emitter.clear();
        engine.enterSystem('solar');
        for (let i = 0; i < 150; i++) frame();
        expect(engine.entering).toBeNull();
        engine.dispose();
    });
});

describe('zoom continu dans un système', () => {
    test('de près, l’étoile décalée revient au centre sans faire rebondir la caméra', () => {
        const { engine, frame } = setup();
        engine.setView({ system: 'solar' });
        engine.controls.target.set(6, 0, 0);
        engine.camera.position.set(6, 12, 34);
        engine.rig.holdDistance();
        frame();
        let last = engine.rig.distance();
        for (let i = 0; i < 300; i++) {
            const p = ndcOf(engine, engine.getStar());
            if (i % 6 === 0) engine.interaction.onZoom(p.x, p.y, -1);
            frame();
            expect(engine.rig.distance()).toBeLessThan(last + 0.01);
            last = engine.rig.distance();
        }
        engine.dispose();
    });

    test('zoom sur une planète → sélection ; zoom arrière → retour au système à la même distance', () => {
        const { engine, events, wheel, frame } = setup();
        engine.setView({ system: 'solar' });
        engine.rig.preset('top'); // toutes les orbites proches à l'écran
        frame();
        const { mesh } = engine.solar.planets.jupiter;
        const ndc = ndcOf(engine, mesh);
        wheel(-1, () => engine.view.selection.planet, { x: ndc.x, y: ndc.y });
        expect(events).toEqual([{ type: 'planet', id: 'jupiter', systemId: 'solar' }]);
        for (let i = 0; i < 200; i++) frame();
        expect(engine.controls.target.distanceTo(mesh.getWorldPosition(new THREE.Vector3()))).toBeLessThan(0.05);
        wheel(1, () => !engine.view.selection.planet);
        expect(events.at(-1)).toEqual({ to: 'system' });
        const d = engine.rig.distance();
        frame();
        expect(engine.rig.distance()).toBeCloseTo(d, 1);
        engine.dispose();
    });

    test('choisir une planète : la caméra glisse vers elle, sans saut', () => {
        const { engine, frame } = setup();
        engine.setView({ system: 'solar' });
        frame();
        const before = engine.controls.target.clone();
        engine.setView({ selection: { planet: 'jupiter', moon: null, asteroid: null } });
        frame();
        expect(engine.controls.target.distanceTo(before)).toBeLessThan(5);
        engine.dispose();
    });

    test('zoom au curseur vers une planète : pas d’approche automatique à la sélection', () => {
        const { engine, frame, wheel } = setup();
        engine.setView({ system: 'solar', selection: { planet: null, moon: null, asteroid: null } });
        frame();
        const mesh = () => engine.findPlanetEntry('jupiter').mesh;
        wheel(-1, () => engine.view.selection.planet === 'jupiter', { x: () => ndcOf(engine, mesh()).x, y: ndcOf(engine, mesh()).y });
        const distance = engine.rig.distance();
        for (let i = 0; i < 120; i++) frame();
        expect(engine.rig.distance()).toBeCloseTo(distance, 1);
        engine.dispose();
    });

    test('viser l’étoile : une planète proche du curseur ne détourne pas le zoom', () => {
        const { engine, frame, wheel } = setup();
        engine.setView({ system: 'solar', selection: { planet: null, moon: null, asteroid: null } });
        engine.camera.position.setLength(170);
        engine.rig.holdDistance();
        frame();
        let n = 0;
        wheel(-1, () => ++n > 200);
        expect(engine.controls.target.length()).toBeLessThan(0.01);
        engine.dispose();
    });

    test('zoom vers un point vide : on reste dans le plan des orbites, à portée du système', () => {
        const { engine, frame, wheel } = setup();
        engine.setView({ system: 'solar', selection: { planet: null, moon: null, asteroid: null } });
        frame();
        let n = 0;
        wheel(-1, () => ++n > 600, { x: 0.8, y: 0.8 });
        expect(Math.abs(engine.controls.target.y)).toBeLessThan(0.01);
        expect(engine.controls.target.length()).toBeLessThanOrEqual(110.001);
        engine.dispose();
    });

    test('le pincement suit les doigts : écart doublé → distance divisée par 2^1,35', () => {
        const { engine, frame } = setup();
        frame();
        const d = engine.rig.distance();
        for (let i = 0; i < 10; i++) engine.interaction.onPinch(0, 0, 2 ** -0.1);
        expect(engine.rig.distance() / d).toBeCloseTo(2 ** -1.35, 1);
        engine.dispose();
    });
});
