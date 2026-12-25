import * as THREE from 'three';
import { MilkyWayWorld } from '../../engine/worlds/MilkyWayWorld';
import { STAR_LAYER_COUNTS } from '../../engine/geometry/milkyWayStars';
import { makeSystems } from '../helpers/engine';

function makeWorld() {
    let t = 0;
    const clock = () => (t += 1); // 1 ms par lecture
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 4 / 3, 1, 600000);
    const loaded = [];
    const ctx = {
        scene,
        camera,
        sharedTextures: { starSprite: new THREE.Texture(), selectionRing: new THREE.Texture() },
        loadTexture: (url, onLoad) => { loaded.push(url); onLoad(new THREE.Texture()); },
    };
    const world = new MilkyWayWorld(ctx, { clock, profile: 'desktop', chunk: 500 }).build();
    return { world, camera, scene, loaded };
}
const aim = (camera, pos, target) => { camera.position.set(...pos); camera.lookAt(...target); camera.updateMatrixWorld(); };
const frame = { now: 0, deltaFrames: 1 };

describe('MilkyWayWorld', () => {
    test('charge les deux textures précalculées', () => {
        const { loaded } = makeWorld();
        expect(loaded).toEqual(['/textures/galaxy/glow.webp', '/textures/galaxy/dust.webp']);
    });

    test('génération étalée : ≤ 4 tranches par image, puis toutes les couches complètes', () => {
        const { world, camera } = makeWorld();
        aim(camera, [26000, 90000, 52000], [26000, 0, 0]);
        let frames = 0;
        let prev = 0;
        while (!world.isComplete() && frames < 5000) {
            world.update(frame, camera, { distance: 100000 });
            const chunks = world.chunksGenerated;
            expect(chunks - prev).toBeLessThanOrEqual(4);
            prev = chunks;
            frames++;
        }
        expect(world.isComplete()).toBe(true);
        expect(world.layerCounts()).toEqual(STAR_LAYER_COUNTS.desktop);
    });

    test('setSystems idempotent, puis remplacement sans doublon', () => {
        const { world } = makeWorld();
        const systems = makeSystems(5);
        world.setSystems(systems);
        world.setSystems(systems.map((s) => ({ ...s })));
        expect(world.systemCount()).toBe(5);
        world.setSystems(makeSystems(8));
        expect(world.systemCount()).toBe(8);
        world.setSystems([...makeSystems(3), { id: 'X', name: 'sans position' }]);
        expect(world.systemCount()).toBe(3);
    });

    test('pickSystems trouve le système sous le curseur, et le Soleil', () => {
        const { world, camera } = makeWorld();
        const systems = makeSystems(3);
        world.setSystems(systems);
        const p = systems[1].galactic;
        aim(camera, [p.x, p.y + 50, p.z + 50], [p.x, p.y, p.z]);
        const hits = world.pickSystems(camera, { x: 400, y: 300 }, { width: 800, height: 600 });
        expect(hits[0]).toMatchObject({ systemId: systems[1].id, name: systems[1].name });
        expect(hits[0].distanceLy).toBeCloseTo(systems[1].distanceLy, 0);
        aim(camera, [0, 30, 30], [0, 0, 0]);
        expect(world.pickSystems(camera, { x: 400, y: 300 }, { width: 800, height: 600 })[0].systemId).toBe('solar');
        expect(world.getSystemPosition(systems[1].id).toArray()).toEqual([p.x, p.y, p.z]);
        expect(world.getSystemPosition('inconnu')).toBeNull();
    });

    test('fondus appliqués : lueur éteinte à 1 000 al, allumée à 100 000 al', () => {
        const { world, camera } = makeWorld();
        aim(camera, [0, 600, 800], [0, 0, 0]);
        world.update(frame, camera, { distance: 1000 });
        expect(world.layerMaterial('glow').opacity).toBe(0);
        expect(world.sgr.visible).toBe(false); // halo de Sgr A* éteint de près
        world.update(frame, camera, { distance: 100000 });
        expect(world.layerMaterial('glow').opacity).toBeCloseTo(1, 5);
    });

    test('fond centré sur la caméra', () => {
        const { world, camera } = makeWorld();
        aim(camera, [100, 200, 300], [0, 0, 0]);
        world.update(frame, camera, { distance: 374 });
        expect(world.layer('background').position.toArray()).toEqual([100, 200, 300]);
        expect(world.layer('background').scale.x).toBeCloseTo(camera.far * 0.5, 3);
    });

    test('dispose puis update : rien ne casse, plus rien n\'est généré', () => {
        const { world, camera } = makeWorld();
        world.update(frame, camera, { distance: 100000 });
        const before = world.chunksGenerated;
        world.dispose();
        expect(() => world.update(frame, camera, { distance: 100000 })).not.toThrow();
        expect(world.chunksGenerated).toBe(before);
    });
});
