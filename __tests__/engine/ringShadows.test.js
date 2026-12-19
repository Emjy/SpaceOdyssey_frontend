import * as THREE from 'three';
import {
    planetShadowOnRing, ringShadowOnPlanet, patchRingShadow, patchPlanetShadow, makeShadowUniforms,
} from '../../engine/materials/ringShadows';

const v = (x, y, z) => new THREE.Vector3(x, y, z);

describe('ombre de la planète sur l’anneau', () => {
    const sun = v(100, 0, 0);
    const center = v(0, 0, 0);
    test('derrière la planète → 0, devant ou à côté → 1', () => {
        expect(planetShadowOnRing(v(-1.5, 0, 0), sun, center, 1)).toBe(0);
        expect(planetShadowOnRing(v(1.5, 0, 0), sun, center, 1)).toBe(1);
        expect(planetShadowOnRing(v(0, 0, 1.5), sun, center, 1)).toBe(1);
    });
});

describe('ombre de l’anneau sur la planète', () => {
    const ring = { center: v(0, 0, 0), normal: v(0, 1, 0), inner: 1.2, outer: 2.4, alphaAt: () => 0.8 };
    const sun = v(100, 50, 0);
    test('rayon vers le soleil coupant l’anneau → 1 - alpha', () => {
        expect(ringShadowOnPlanet(v(0.8, -0.5, 0), sun, ring)).toBeCloseTo(0.2, 6);
    });
    test('coupe le plan hors de l’anneau → 1', () => {
        expect(ringShadowOnPlanet(v(2, -0.5, 0), sun, ring)).toBe(1);
    });
    test('rayon parallèle au plan → 1 ; soleil du même côté → 1', () => {
        expect(ringShadowOnPlanet(v(0, -0.5, 0), v(100, -0.5, 0), ring)).toBe(1);
        expect(ringShadowOnPlanet(v(0.8, 0.5, 0), sun, ring)).toBe(1);
    });
});

describe('patchs GLSL', () => {
    const shader = () => ({
        uniforms: {},
        vertexShader: 'void main(){\n#include <project_vertex>\n}',
        fragmentShader: 'void main(){\n#include <lights_fragment_end>\n#include <opaque_fragment>\n}',
    });
    test('injectent leur code, gardent un patch existant et ont une clé distincte', () => {
        const uniforms = makeShadowUniforms();
        const planet = new THREE.MeshPhongMaterial();
        const previous = jest.fn();
        planet.onBeforeCompile = previous;
        patchRingShadow(planet, uniforms);
        const s1 = shader();
        planet.onBeforeCompile(s1);
        expect(previous).toHaveBeenCalled();
        expect(s1.fragmentShader).toContain('reflectedLight.directDiffuse *=');
        expect(s1.uniforms.uRingInner).toBe(uniforms.uRingInner);

        const ringMat = new THREE.MeshBasicMaterial();
        patchPlanetShadow(ringMat, uniforms);
        const s2 = shader();
        ringMat.onBeforeCompile(s2);
        expect(s2.fragmentShader).toContain('uPlanetRadius');
        expect(s2.vertexShader).toContain('vShadowWorld');
        expect(planet.customProgramCacheKey()).not.toBe(ringMat.customProgramCacheKey());
    });
});
