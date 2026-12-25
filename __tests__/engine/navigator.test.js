import * as THREE from 'three';
import { SpaceEngine } from '../../engine/SpaceEngine';
import { fakeRendererFactory, fakeScheduler } from '../helpers/engine';

const PLANETS = [
    { id: 'terre', name: 'La Terre', englishName: 'Earth', meanRadius: 6371, semimajorAxis: 149598262, sideralOrbit: 365 },
    { id: 'jupiter', name: 'Jupiter', englishName: 'Jupiter', meanRadius: 69911, semimajorAxis: 778340821, sideralOrbit: 4332 },
];
const NONE = { planet: null, moon: null, asteroid: null };

function setup(system = 'solar') {
    const container = document.createElement('div');
    const scheduler = fakeScheduler();
    let t = 0;
    const engine = new SpaceEngine(container, { rendererFactory: fakeRendererFactory(), scheduler, now: () => t, loadTexture: () => {} });
    engine.setData({ planets: PLANETS, asteroids: [], starSystems: [] });
    engine.milkyWay.generator = null;
    if (system) engine.setView({ system, selection: NONE });
    const events = [];
    engine.on('select', (e) => events.push(e));
    engine.on('leave', (e) => { events.push(e); engine.setView({ selection: NONE }); });
    const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1000 / 60; scheduler.tick(); } };
    frame();
    const at = (id) => engine.zoom.project(engine.findPlanetEntry(id).mesh);
    return { engine, frame, events, at };
}

const screen = (engine, point) => {
    engine.camera.updateMatrixWorld();
    const { width, height } = engine.viewportSize();
    const p = point.clone().project(engine.camera);
    return [(p.x + 1) / 2 * width, (1 - p.y) / 2 * height];
};

describe('Navigator', () => {
    test.each([['système', 'solar'], ['galaxie', null]])('%s : le point regardé suit le doigt', (_, system) => {
        const { engine, frame } = setup(system);
        const { width } = engine.viewportSize();
        const point = engine.controls.target.clone();
        const [x, y] = screen(engine, point);
        engine.interaction.onMove(width * 0.05, 0);
        frame();
        const [x2, y2] = screen(engine, point);
        expect(x2 - x).toBeCloseTo(width * 0.05, 1);
        expect(y2 - y).toBeCloseTo(0, 1);
        engine.dispose();
    });

    test('dans un système, on glisse sur le plan des orbites, sans jamais le perdre', () => {
        const { engine, frame } = setup();
        engine.interaction.onMove(0.05, 0.05);
        frame();
        expect(engine.controls.target.y).toBeCloseTo(0, 5);
        for (let i = 0; i < 400; i++) engine.interaction.onMove(0.1, 0);
        expect(engine.controls.target.length()).toBeLessThanOrEqual(110.001);
        engine.dispose();
    });

    test('dans un système, on ne dépasse pas la dernière planète', () => {
        const { engine } = setup();
        const farthest = Math.max(...engine.getPlanetEntries().map(({ mesh }) => mesh.getWorldPosition(new THREE.Vector3()).length()));
        for (let i = 0; i < 400; i++) engine.interaction.onMove(100, 0);
        expect(engine.controls.target.length()).toBeLessThanOrEqual(farthest * 1.15 + 0.001);
        engine.dispose();
    });

    test.each([[1, 0], [-1, 0], [0, 1], [0, -1]])('galaxie : glisser sans fin (%i, %i) garde la galaxie à l’écran, vue de haut ou par la tranche', (sx, sy) => {
        for (const view of ['milkyway-overview', 'milkyway-edge']) {
            const { engine } = setup(null);
            engine.camera.aspect = 390 / 664;
            engine.rig.preset(view);
            for (let i = 0; i < 300; i++) engine.interaction.onMove(sx * 60, sy * 60);
            engine.camera.updateMatrixWorld();
            const center = new THREE.Vector3(26000, 0, 0).project(engine.camera);
            expect(Math.abs(center.x)).toBeLessThan(1);
            expect(Math.abs(center.y)).toBeLessThan(1);
            engine.dispose();
        }
    });

    test('galaxie : le zoom arrière s’arrête près de la vue d’ensemble, même en portrait', () => {
        const { engine, frame } = setup(null);
        engine.camera.aspect = 390 / 664;
        engine.rig.preset('milkyway-overview');
        const overview = engine.rig.distance();
        for (let i = 0; i < 200; i++) { engine.interaction.onZoom(0, 0, 1); frame(3); }
        expect(engine.rig.distance()).toBeLessThan(overview * 1.15);
        engine.dispose();
    });

    test('pivoter garde la distance et la cible', () => {
        const { engine, frame } = setup();
        const distance = engine.rig.distance();
        const before = engine.camera.position.clone();
        engine.interaction.onTurn(engine.viewportSize().height / 4, 0, 0);
        frame();
        expect(engine.rig.distance()).toBeCloseTo(distance, 5);
        expect(engine.controls.target.length()).toBeCloseTo(0, 5);
        expect(before.angleTo(engine.camera.position)).toBeGreaterThan(0.3);
        engine.dispose();
    });

    test('élan : le mouvement se prolonge puis s’éteint ; un doigt posé l’arrête', () => {
        const { engine, frame } = setup();
        engine.interaction.onFling('turn', 0.02, 0);
        engine.navigator.velocity.turn.x = 0.02;
        const before = engine.camera.position.clone();
        frame(5);
        expect(engine.camera.position.distanceTo(before)).toBeGreaterThan(0);
        frame(200);
        expect(engine.navigator.active).toBe(false);
        engine.interaction.onFling('move', 1, 0);
        engine.interaction.onDragStart();
        expect(engine.navigator.active).toBe(false);
        engine.dispose();
    });

    test('planète suivie : elle garde sa place à l’écran après un glisser, puis se libère hors du cadre', () => {
        const { engine, frame, events } = setup();
        engine.setView({ selection: { ...NONE, planet: 'jupiter' } });
        frame(400);
        const { width } = engine.viewportSize();
        engine.interaction.onMove(width * 0.2, 0);
        frame(2);
        const world = () => engine.findPlanetEntry('jupiter').mesh.getWorldPosition(new THREE.Vector3());
        expect(screen(engine, world())[0]).toBeCloseTo(width * 0.7, 1);
        engine.interaction.onTurn(width * 0.05, 0, 0);
        frame(30);
        expect(screen(engine, world())[0]).toBeCloseTo(width * 0.7, 1);
        for (let i = 0; i < 4; i++) { engine.interaction.onMove(width * 0.1, 0); frame(); }
        expect(events).toEqual([{ to: 'system' }]);
        const distance = engine.rig.distance();
        frame(60);
        expect(engine.rig.distance()).toBeCloseTo(distance, 1);
        engine.dispose();
    });

    test('planète suivie : l’élan ne la fait jamais sortir du cadre', () => {
        const { engine, frame, events } = setup();
        engine.setView({ selection: { ...NONE, planet: 'jupiter' } });
        frame(400);
        engine.interaction.onFling('move', 2.5, 0);
        frame(200);
        expect(events).toEqual([]);
        expect(engine.view.selection.planet).toBe('jupiter');
        engine.dispose();
    });

    test('vue par défaut : ramène au centre du système après s’être perdu', () => {
        const { engine, frame } = setup();
        engine.interaction.onMove(0, engine.viewportSize().height);
        engine.resetView();
        frame(200);
        expect(engine.controls.target.length()).toBeCloseTo(0, 3);
        engine.dispose();
    });

    test('la caméra ne traverse pas l’étoile', () => {
        const { engine, frame } = setup();
        engine.camera.position.set(0, 0.5, 1);
        engine.controls.target.set(0, 0, -20);
        frame();
        expect(engine.camera.position.length()).toBeGreaterThan(5.5);
        engine.dispose();
    });
});

test('toucher à côté d’une planète la choisit ; le pointeur de la souris est plus précis', () => {
    const { engine, events, at } = setup();
    engine.size = { width: 390, height: 664 };
    engine.camera.aspect = 390 / 664;
    engine.camera.updateProjectionMatrix();
    engine.camera.updateMatrixWorld();
    const p = at('terre'); // toujours dans le cadre, quelle que soit la date
    const beside = { x: p.x, y: p.y - p.radius - 20 };
    engine.interaction.onPointerClick(beside, null, false);
    expect(events).toEqual([]);
    engine.interaction.onPointerClick(beside, null, true);
    expect(events).toEqual([{ type: 'planet', id: 'terre', systemId: 'solar' }]);
    engine.dispose();
});
