import * as THREE from 'three';
import { ambientForDistance } from '../../engine/worlds/starLight';
import { withNightLights } from '../../engine/materials/nightSide';
import { SpaceEngine } from '../../engine/SpaceEngine';
import { fakeRendererFactory, fakeScheduler } from '../helpers/engine';

describe('éclairage jour/nuit', () => {
    test('ambiance faible près d’une planète, remontée en vue d’ensemble', () => {
        expect(ambientForDistance(2)).toBeCloseTo(0.35, 5);
        expect(ambientForDistance(200)).toBeCloseTo(1.2, 5);
        let prev = -Infinity;
        for (let d = 8; d <= 120; d += 4) {
            const a = ambientForDistance(d);
            expect(a).toBeGreaterThanOrEqual(prev);
            prev = a;
        }
    });

    test('withNightLights : l’emissiveMap n’éclaire que le côté nuit', () => {
        const mat = withNightLights(new THREE.MeshPhongMaterial());
        const shader = { uniforms: {}, vertexShader: '', fragmentShader: 'a\n#include <lights_fragment_end>\nb' };
        mat.onBeforeCompile(shader);
        expect(shader.fragmentShader).toContain('totalEmissiveRadiance *=');
        expect(shader.fragmentShader).toContain('pointLights[ 0 ].position');
        expect(shader.fragmentShader).toContain('#include <lights_fragment_end>');
        expect(mat.customProgramCacheKey()).toBe('night-lights');
    });

    test('SpaceEngine règle l’ambiance selon la distance caméra → cible', () => {
        const engine = new SpaceEngine(document.createElement('div'), { rendererFactory: fakeRendererFactory(), scheduler: fakeScheduler(), now: () => 0 });
        engine.controls.target.set(0, 0, 0);
        engine.camera.position.set(0, 0, 200);
        engine.updateAmbient(200);
        expect(engine.ambient.intensity).toBeCloseTo(1.2, 3);
        engine.camera.position.set(0, 0, 2);
        engine.updateAmbient(2);
        expect(engine.ambient.intensity).toBeCloseTo(0.35, 3);
        engine.dispose();
    });
});
