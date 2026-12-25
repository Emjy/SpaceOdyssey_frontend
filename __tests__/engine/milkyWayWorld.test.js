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

    test('fondus appliqués : lueur éteinte à 200 al, allumée à 100 000 al', () => {
        const { world, camera } = makeWorld();
        aim(camera, [0, 600, 800], [0, 0, 0]);
        world.update(frame, camera, { distance: 200 });
        expect(world.layerMaterial('glow').opacity).toBe(0);
        world.update(frame, camera, { distance: 100000 });
        expect(world.layerMaterial('glow').opacity).toBeCloseTo(1, 5);
        expect(world.sgr.scale.x).toBeLessThanOrEqual(1300); // symbole de Sgr A* : jamais plus grand que le cœur
    });

    test('clic sur un nom : pickLabel rend le repère et sa distance de vue', () => {
        const { world, camera } = makeWorld();
        aim(camera, [26000, 73500, 42500], [26000, 0, 0]);
        world.update(frame, camera, { distance: 85000 });
        const sgr = world.labelSprites.find((s) => s.userData.mark.text === 'Sagittarius A*');
        expect(sgr.visible).toBe(true);
        const [x0, y0, x1, y1] = sgr.userData.box;
        const viewport = { width: 800, height: 600 };
        const cursor = { x: ((x0 + x1) / 2 + 1) / 2 * 800, y: (1 - (y0 + y1) / 2) / 2 * 600 };
        expect(world.pickLabel(cursor, viewport)).toMatchObject({ text: 'Sagittarius A*', view: 14000 });
        expect(world.pickLabel({ x: 5, y: 5 }, viewport)).toBeNull();
    });

    test('de très loin, les systèmes à planètes s’effacent (ils formaient un paquet) et seul le Soleil reste cliquable', () => {
        const { world, camera } = makeWorld();
        world.setSystems(makeSystems(50));
        aim(camera, [0, 40000, 40000], [0, 0, 0]);
        world.update(frame, camera, { distance: 56000 });
        expect(world.systemPoints.visible).toBe(false);
        const hits = world.pickSystems(camera, { x: 400, y: 300 }, { width: 800, height: 600 });
        expect(hits.map((h) => h.systemId)).toEqual(['solar']);
        aim(camera, [0, 600, 600], [0, 0, 0]);
        world.update(frame, camera, { distance: 850 });
        expect(world.systemPoints.visible).toBe(true);
        expect(world.systemPoints.material.opacity).toBe(1);
    });

    test('étiquettes : jamais l’une sur l’autre ni coupées par le bord ; le Soleil passe en premier', () => {
        const { world, camera } = makeWorld();
        camera.aspect = 390 / 664;
        camera.updateProjectionMatrix();
        for (const d of [40000, 80000, 200000]) {
            aim(camera, [26000, d, d / 2], [26000, 0, 0]);
            world.update(frame, camera, { distance: d });
            const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
            const boxes = world.labelSprites.filter((s) => s.visible).map((s) => {
                const p = s.position.clone().project(camera);
                const w = s.scale.x / (tan * camera.aspect), h = s.scale.y / tan;
                const x = p.x - s.center.x * w;
                return [x, p.y - h / 2, x + w, p.y + h / 2];
            });
            if (d === 200000) expect(world.labelSprites[0].visible).toBe(true); // plus près, le Soleil est hors du cadre
            boxes.forEach((a, i) => {
                expect(a[0]).toBeGreaterThanOrEqual(-1);
                expect(a[2]).toBeLessThanOrEqual(1);
                boxes.slice(i + 1).forEach((b) => expect(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]).toBe(true));
            });
        }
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
