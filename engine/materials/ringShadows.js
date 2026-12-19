import * as THREE from 'three';

// Ombres réciproques d'une planète et de son anneau, calculées analytiquement (sans carte
// d'ombre) : un rayon part du point vers le soleil. Les fonctions JS servent de référence
// testée au code GLSL injecté par onBeforeCompile, qui fait le même calcul.

const tmpDir = new THREE.Vector3();
const tmpOc = new THREE.Vector3();

/** 0 si la planète (centre, rayon) cache le soleil depuis `point`, 1 sinon. */
export function planetShadowOnRing(point, sun, center, radius) {
    const dir = tmpDir.subVectors(sun, point).normalize();
    const oc = tmpOc.subVectors(center, point);
    const along = oc.dot(dir);
    if (along <= 0) return 1;
    const dist2 = oc.lengthSq() - along * along;
    return dist2 < radius * radius ? 0 : 1;
}

/** Lumière transmise à travers l'anneau sur le trajet point → soleil (1 - opacité de l'anneau). */
export function ringShadowOnPlanet(point, sun, ring) {
    const dir = tmpDir.subVectors(sun, point);
    const denom = dir.dot(ring.normal);
    if (Math.abs(denom) < 1e-9) return 1;
    const t = tmpOc.subVectors(ring.center, point).dot(ring.normal) / denom;
    if (t <= 0 || t >= 1) return 1;
    const hit = point.clone().addScaledVector(dir, t);
    const r = hit.distanceTo(ring.center);
    if (r < ring.inner || r > ring.outer) return 1;
    return 1 - ring.alphaAt(r);
}

export function makeShadowUniforms() {
    return {
        uSunWorld: { value: new THREE.Vector3() },
        uPlanetCenter: { value: new THREE.Vector3() },
        uPlanetRadius: { value: 1 },
        uRingNormal: { value: new THREE.Vector3(0, 1, 0) },
        uRingInner: { value: 1 },
        uRingOuter: { value: 2 },
        uRingOpacity: { value: 1 },
        uRingMap: { value: null },
        uHasRingMap: { value: false },
    };
}

const DECLARATIONS = /* glsl */`
uniform vec3 uSunWorld;
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;
uniform vec3 uRingNormal;
uniform float uRingInner;
uniform float uRingOuter;
uniform float uRingOpacity;
uniform sampler2D uRingMap;
uniform bool uHasRingMap;
varying vec3 vShadowWorld;
`;

const VERTEX_DECL = 'varying vec3 vShadowWorld;\n';
const VERTEX_CODE = '\n\tvShadowWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;';

const RING_SHADOW = /* glsl */`
float ringTransmission( vec3 p ) {
	vec3 dir = uSunWorld - p;
	float denom = dot( dir, uRingNormal );
	if ( abs( denom ) < 1e-6 ) return 1.0;
	float t = dot( uPlanetCenter - p, uRingNormal ) / denom;
	if ( t <= 0.0 || t >= 1.0 ) return 1.0;
	float r = length( p + dir * t - uPlanetCenter );
	if ( r < uRingInner || r > uRingOuter ) return 1.0;
	float a = uHasRingMap ? texture2D( uRingMap, vec2( ( r - uRingInner ) / ( uRingOuter - uRingInner ), 0.5 ) ).a : 1.0;
	return 1.0 - a * uRingOpacity;
}
`;

const PLANET_SHADOW = /* glsl */`
float planetTransmission( vec3 p ) {
	vec3 dir = normalize( uSunWorld - p );
	vec3 oc = uPlanetCenter - p;
	float along = dot( oc, dir );
	if ( along <= 0.0 ) return 1.0;
	float d = sqrt( max( dot( oc, oc ) - along * along, 0.0 ) );
	return smoothstep( uPlanetRadius * 0.97, uPlanetRadius * 1.03, d );
}
`;

function patch(material, uniforms, key, fn, fragmentHook, fragmentCode, where = 'before') {
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
        previous?.call(material, shader, renderer);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = VERTEX_DECL + shader.vertexShader.replace(
            '#include <project_vertex>', `#include <project_vertex>${VERTEX_CODE}`
        );
        const injected = where === 'after' ? `${fragmentHook}\n${fragmentCode}` : `${fragmentCode}\n${fragmentHook}`;
        shader.fragmentShader = DECLARATIONS + fn + shader.fragmentShader.replace(fragmentHook, injected);
    };
    const previousKey = material.customProgramCacheKey?.call(material) ?? '';
    material.customProgramCacheKey = () => `${previousKey}|${key}`;
    material.needsUpdate = true;
    return material;
}

/** Sur la planète (Phong) : l'anneau filtre la lumière directe. */
export function patchRingShadow(material, uniforms) {
    return patch(material, uniforms, 'ring-shadow', RING_SHADOW, '#include <lights_fragment_end>', `
	float ringT = ringTransmission( vShadowWorld );
	reflectedLight.directDiffuse *= ringT;
	reflectedLight.directSpecular *= ringT;`, 'after');
}

/** Sur l'anneau (non éclairé) : la planète l'assombrit côté nuit. */
export function patchPlanetShadow(material, uniforms) {
    return patch(material, uniforms, 'planet-shadow', PLANET_SHADOW, '#include <opaque_fragment>',
        '\toutgoingLight *= 0.06 + 0.94 * planetTransmission( vShadowWorld );');
}
