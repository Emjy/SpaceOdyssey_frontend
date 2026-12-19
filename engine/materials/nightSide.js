/**
 * Limite l'emissiveMap (lumières des villes) au côté nuit : le facteur s'annule là où la
 * lumière de l'étoile (pointLights[0]) éclaire la surface, avec un terminateur adouci.
 */
export function withNightLights(material) {
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
#if NUM_POINT_LIGHTS > 0
	float nightNdotL = dot( normal, normalize( pointLights[ 0 ].position + vViewPosition ) );
	totalEmissiveRadiance *= 1.0 - smoothstep( -0.15, 0.2, nightNdotL );
#endif`
        );
    };
    material.customProgramCacheKey = () => 'night-lights';
    material.needsUpdate = true;
    return material;
}
