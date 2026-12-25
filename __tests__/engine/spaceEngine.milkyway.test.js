import { SpaceEngine } from '../../engine/SpaceEngine';
import { fakeRendererFactory, fakeScheduler, makeSystems } from '../helpers/engine';

function makeEngine() {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const scheduler = fakeScheduler();
    let t = 0;
    const engine = new SpaceEngine(container, {
        rendererFactory: fakeRendererFactory({ width: 800, height: 600 }),
        scheduler,
        now: () => t,
        loadTexture: (url, onLoad) => onLoad?.({ dispose() {}, colorSpace: '' }),
    });
    const advance = (ms, steps = 1) => {
        for (let i = 0; i < steps; i++) { t += ms / steps; scheduler.tick(); }
    };
    return { engine, advance };
}
const CENTER = { x: 400, y: 300 };

/** Place la caméra au-dessus d'un point et vise ce point. */
function lookAtPoint(engine, p, height = 50) {
    engine.controls.target.set(p.x, p.y, p.z);
    engine.camera.position.set(p.x, p.y + height, p.z + 0.001);
    engine.camera.lookAt(p.x, p.y, p.z);
    engine.camera.updateMatrixWorld();
}

describe('SpaceEngine : un seul espace (Voie lactée)', () => {
    test('au démarrage : mode Voie lactée, vue d\'ensemble autour du centre galactique', () => {
        const { engine } = makeEngine();
        expect(engine.isMilkyWayMode()).toBe(true);
        expect(engine.controls.target.toArray()).toEqual([26000, 0, 0]);
        engine.camera.position.toArray().forEach((v, i) => expect(v).toBeCloseTo([26000, 90000 * 1.2, 52000 * 1.2][i], 3)); // 4:3 : recul ×1,6/(4/3)
        engine.dispose();
    });

    test('flyToView(\'neighborhood\') : à ~32 al du Soleil après le vol', () => {
        const { engine, advance } = makeEngine();
        engine.flyToView('neighborhood');
        advance(5000, 50);
        expect(engine.camera.position.length()).toBeCloseTo(Math.hypot(18, 12, 24), 0);
        expect(engine.controls.target.length()).toBeLessThan(0.01);
        engine.dispose();
    });

    test('clic sur deux systèmes superposés → pickList à 2 entrées ; choosePick → vol puis select', () => {
        const { engine, advance } = makeEngine();
        const [a] = makeSystems(1);
        const b = { ...a, id: 'HOST-BIS', name: 'Jumelle' };
        engine.setData({ starSystems: [a, b] });
        const lists = [];
        const selects = [];
        engine.on('pickList', (l) => lists.push(l));
        engine.on('select', (s) => selects.push(s));
        lookAtPoint(engine, a.galactic);
        engine.interaction.onPointerClick(CENTER, null);
        expect(lists.at(-1).items.map((i) => i.systemId)).toEqual([a.id, 'HOST-BIS']);
        engine.choosePick('HOST-BIS');
        expect(lists.at(-1)).toBeNull();
        advance(6000, 60); // vol jusqu'à ~30 al
        advance(4000, 400); // plongée (approche)
        expect(selects).toEqual([{ type: 'galaxy-star', id: 'HOST-BIS', systemId: 'HOST-BIS' }]);
        engine.dispose();
    });

    test('clic sur un seul système : vol direct, pas de liste', () => {
        const { engine } = makeEngine();
        const [a] = makeSystems(1);
        engine.setData({ starSystems: [a] });
        const lists = [];
        engine.on('pickList', (l) => lists.push(l));
        lookAtPoint(engine, a.galactic);
        engine.interaction.onPointerClick(CENTER, null);
        expect(lists.filter(Boolean)).toHaveLength(0);
        expect(engine.flight.active).toBe(true);
        engine.dispose();
    });

    test('retour depuis un système : caméra à 30 al ± 5 de ce système', () => {
        const { engine, advance } = makeEngine();
        const systems = makeSystems(3);
        engine.setData({ starSystems: systems });
        engine.setView({ system: systems[2].id });
        advance(16);
        engine.setView({ system: null });
        advance(16);
        const p = systems[2].galactic;
        const d = engine.camera.position.distanceTo({ x: p.x, y: p.y, z: p.z });
        expect(d).toBeGreaterThan(25);
        expect(d).toBeLessThan(35);
        engine.dispose();
    });

    test('galaxie externe puis retour : liste fermée, monde visible, vue d\'ensemble', () => {
        const { engine, advance } = makeEngine();
        const lists = [];
        engine.on('pickList', (l) => lists.push(l));
        engine.setView({ externalGalaxy: { id: 'm31', name: 'Andromède' } });
        advance(100);
        expect(engine.isMilkyWayMode()).toBe(false);
        expect(engine.milkyWay.root.visible).toBe(false);
        expect(lists.at(-1) ?? null).toBeNull();
        expect(engine.pickList).toBeNull();
        engine.setView({ externalGalaxy: null });
        advance(100);
        expect(engine.isMilkyWayMode()).toBe(true);
        expect(engine.milkyWay.root.visible).toBe(true);
        expect(engine.controls.target.toArray()).toEqual([26000, 0, 0]);
        engine.dispose();
    });

    test('système visité, puis galaxie externe, puis retour : vue d\'ensemble (pas près de l\'ancien système)', () => {
        const { engine, advance } = makeEngine();
        const systems = makeSystems(3);
        engine.setData({ starSystems: systems });
        engine.setView({ system: systems[2].id });
        advance(16);
        engine.setView({ system: null, externalGalaxy: { id: 'm31', name: 'Andromède' } });
        advance(100);
        engine.setView({ externalGalaxy: null });
        advance(100);
        expect(engine.controls.target.toArray()).toEqual([26000, 0, 0]);
        engine.dispose();
    });

    test('vol vers une étoile interrompu par une galaxie externe : rien ne s\'ouvre au retour', () => {
        const { engine, advance } = makeEngine();
        const selects = [];
        engine.on('select', (e) => selects.push(e));
        engine.setData({ neighborhood: { stars: [{ id: 'hyg:1', name: 'Sirius', x: 8.6, y: 0, z: 0, mag: -1.4, absmag: 1.4, ci: 0, dist: 8.6 }] } });
        expect(engine.travelTo('hyg:1')).toBe(true);
        advance(100);
        engine.setView({ externalGalaxy: { id: 'm31', name: 'Andromède' } });
        expect(engine.travel.active).toBe(false);
        advance(100);
        engine.setView({ externalGalaxy: null });
        advance(5000, 10);
        expect(selects).toEqual([]);
        engine.dispose();
    });

    test('clic sur une étoile proche devant un système lointain : on va à l\'étoile', () => {
        const { engine } = makeEngine();
        const far = { ...makeSystems(1)[0], id: 'exo_far', galactic: { x: 1500, y: 0, z: 0 }, distanceLy: 1500 };
        engine.setData({ starSystems: [far], neighborhood: { stars: [{ id: 'hyg:1', name: 'Sirius', x: 8.6, y: 0, z: 0, absmag: 1.4, bv: 0 }] } });
        engine.controls.target.set(8.6, 0, 0);
        engine.camera.position.set(-20, 0, 0.001);
        engine.camera.lookAt(8.6, 0, 0);
        engine.camera.updateMatrixWorld();
        const hit = { object: engine.neighborhood.points, index: 0, distance: 28.6 };
        engine.interaction.onPointerClick(CENTER, hit);
        expect(engine.travel.active).toBe(true);
        expect(engine.flight.active).toBe(false);
        engine.dispose();
    });

    test('entrées de recherche : étoiles HYG et tous les systèmes, sans doublon', () => {
        const { engine } = makeEngine();
        const received = [];
        engine.on('neighborhoodEntries', (e) => received.push(e));
        const systems = makeSystems(4);
        engine.setData({ starSystems: systems });
        engine.setData({ starSystems: systems.map((s) => ({ ...s })) });
        engine.setData({ neighborhood: { stars: [{ id: 'hyg:1', name: 'Sirius', x: 8.6, y: 0, z: 0 }] } });
        const last = received.at(-1);
        const ids = last.map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
        systems.forEach((s) => expect(ids).toContain(s.id));
        expect(ids).toContain('hyg:1');
        expect(engine.travelTo(systems[0].id)).toBe(true);
        expect(engine.flight.active).toBe(true);
        engine.dispose();
    });
});
