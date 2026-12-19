import * as THREE from 'three';

// Océans vivants : la carte spéculaire (blanc = eau) masque une perturbation de normale
// animée (vagues) qui étire et fragmente le reflet du Soleil, et un terme de Fresnel
// éclaircit l'eau vers le limbe, côté jour seulement.

const F0 = 0.02; // réflectance de l'eau à incidence normale

/** Fresnel de Schlick pour l'eau (référence JS du code GLSL). */
export function oceanFresnel(cosTheta) {
    return F0 + (1 - F0) * (1 - cosTheta) ** 5;
}

export function makeOceanUniforms() {
    return {
        uTime: { value: 0 },
        uWaveScale: { value: 140 },    // fréquence des vagues (repère objet ; rayon de la Terre ≈ 0,38)
        uWaveStrength: { value: 0.22 },
    };
}

const DECLARATIONS = /* glsl */`
uniform float uTime;
uniform float uWaveScale;
uniform float uWaveStrength;
varying vec3 vOceanPos;
float oceanFresnel( float c ) { return ${F0.toFixed(2)} + ${(1 - F0).toFixed(2)} * pow( 1.0 - c, 5.0 ); }
float oceanHash( vec3 p ) {
	p = fract( p * 0.3183099 + 0.1 );
	p *= 17.0;
	return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float oceanNoise( vec3 x ) {
	vec3 i = floor( x );
	vec3 f = fract( x );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( mix( oceanHash( i ), oceanHash( i + vec3( 1, 0, 0 ) ), f.x ),
	                 mix( oceanHash( i + vec3( 0, 1, 0 ) ), oceanHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
	            mix( mix( oceanHash( i + vec3( 0, 0, 1 ) ), oceanHash( i + vec3( 1, 0, 1 ) ), f.x ),
	                 mix( oceanHash( i + vec3( 0, 1, 1 ) ), oceanHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
// Perturbation sans direction privilégiée : trois bruits décalés, deux octaves, dérive lente.
vec3 oceanWaves( vec3 p, float t ) {
	vec3 q = mat3( 0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.80, 0.60 ) * p + vec3( t * 0.3, -t * 0.2, t * 0.25 );
	vec3 a = vec3( oceanNoise( q ), oceanNoise( q + 17.1 ), oceanNoise( q + 31.7 ) );
	vec3 b = vec3( oceanNoise( q * 2.3 + 5.3 ), oceanNoise( q * 2.3 + 23.9 ), oceanNoise( q * 2.3 + 41.3 ) );
	return ( a - 0.5 ) * 1.4 + ( b - 0.5 ) * 0.7;
}
`;

const NORMAL_CODE = /* glsl */`
	float oceanMask = specularStrength;
	vec3 wavePos = vOceanPos * uWaveScale;
	// vagues estompées quand elles deviennent plus fines qu'un pixel (sinon moiré)
	float waveLod = 1.0 - smoothstep( 0.15, 0.5, length( fwidth( wavePos ) ) );
	normal = normalize( normal + oceanWaves( wavePos, uTime ) * uWaveStrength * oceanMask * waveLod );`;

const LIGHT_CODE = /* glsl */`
#if NUM_POINT_LIGHTS > 0
	float oceanDay = smoothstep( -0.1, 0.3, dot( normal, normalize( pointLights[ 0 ].position + vViewPosition ) ) );
	float oceanCos = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
	reflectedLight.indirectSpecular += vec3( 0.32, 0.48, 0.72 ) * oceanFresnel( oceanCos ) * oceanMask * oceanDay * 0.3;
#endif`;

/** Ajoute vagues et Fresnel à un matériau Phong ayant une specularMap ; compose un patch existant. */
export function withOceanGlint(material, uniforms) {
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
        previous?.call(material, shader, renderer);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = 'varying vec3 vOceanPos;\n' + shader.vertexShader.replace(
            '#include <project_vertex>', '#include <project_vertex>\n\tvOceanPos = position;'
        );
        shader.fragmentShader = DECLARATIONS + shader.fragmentShader
            .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${NORMAL_CODE}`)
            .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${LIGHT_CODE}`);
    };
    const previousKey = material.customProgramCacheKey?.call(material) ?? '';
    material.customProgramCacheKey = () => `${previousKey}|ocean-glint`;
    material.needsUpdate = true;
    return material;
}

export const OCEAN_SHININESS = 55;
export const OCEAN_SPECULAR = new THREE.Color(0x303030);
