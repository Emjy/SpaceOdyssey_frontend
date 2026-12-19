import * as THREE from 'three';
import { withOceanGlint, makeOceanUniforms, oceanFresnel } from '../../engine/materials/oceanGlint';
import { withNightLights } from '../../engine/materials/nightSide';
import { SolarSystemWorld } from '../../engine/worlds/SolarSystemWorld';
import { PLANET_TEXTURES } from '../../engine/materials/textureManifest';

const PHONG_FRAGMENT = [
    'void main(){',
    '#include <specularmap_fragment>',
    '#include <normal_fragment_maps>',
    '#include <lights_fragment_end>',
    '#include <opaque_fragment>',
    '}',
].join('\n');

describe('océans', () => {
    test('Fresnel de Schlick (F0 = 0,02)', () => {
        expect(oceanFresnel(1)).toBeCloseTo(0.02, 6);
        expect(oceanFresnel(0)).toBeCloseTo(1, 6);
        let prev = Infinity;
        for (let c = 0; c <= 1; c += 0.1) { expect(oceanFresnel(c)).toBeLessThanOrEqual(prev); prev = oceanFresnel(c); }
    });

    test('patch : vagues masquées par la carte spéculaire, Fresnel, composé avec la nuit', () => {
        const uniforms = makeOceanUniforms();
        const mat = withOceanGlint(withNightLights(new THREE.MeshPhongMaterial()), uniforms);
        const shader = { uniforms: {}, vertexShader: 'void main(){\n#include <project_vertex>\n}', fragmentShader: PHONG_FRAGMENT };
        mat.onBeforeCompile(shader);
        expect(shader.fragmentShader).toContain('totalEmissiveRadiance *='); // patch de nuit conservé
        expect(shader.fragmentShader).toContain('specularStrength');
        expect(shader.fragmentShader).toContain('uWaveScale');
        expect(shader.fragmentShader).toContain('oceanFresnel');
        expect(shader.vertexShader).toContain('vOceanPos');
        expect(shader.uniforms.uTime).toBe(uniforms.uTime);
        expect(mat.customProgramCacheKey()).toContain('night-lights');
        expect(mat.customProgramCacheKey()).toContain('ocean-glint');
    });

    test('appliqué à la Terre quand la carte spéculaire arrive ; uTime avance', () => {
        const calls = [];
        const world = new SolarSystemWorld({
            scene: new THREE.Scene(), sharedTextures: { selectionRing: new THREE.Texture() },
            loadTexture: (url, onLoad) => calls.push({ url, onLoad }), maxTextureSize: 8192,
        });
        world.setData({ planets: [], asteroids: [] });
        world.setSelection({ planet: 'terre' });
        calls.find((c) => c.url === PLANET_TEXTURES.terre.extras.specular).onLoad(new THREE.Texture());
        const earth = world.getPlanetEntry('terre');
        expect(earth.mesh.material.customProgramCacheKey()).toContain('ocean-glint');
        const t0 = earth.ocean.uTime.value;
        world.update({ deltaFrames: 1, damp: (b) => b });
        expect(earth.ocean.uTime.value).toBeGreaterThan(t0);
    });
});
