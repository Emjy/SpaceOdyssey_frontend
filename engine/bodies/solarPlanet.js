import * as THREE from 'three';
import { makeSphere } from '../geometry/primitives';
import { makePlanetRings } from '../materials/planetLayers';
import { PLANET_TEXTURES } from '../materials/textureManifest';
import { makeCloudLayer, makeAtmosphereHalo, updateHalo } from '../materials/planetSurface';
import { withNightLights } from '../materials/nightSide';
import { withOceanGlint, makeOceanUniforms, OCEAN_SHININESS, OCEAN_SPECULAR } from '../materials/oceanGlint';
import { makeShadowUniforms, patchRingShadow, patchPlanetShadow } from '../materials/ringShadows';

// Construction et animation d'une planète du système solaire, partagées par la vue orbitale
// (SolarSystemWorld) et le catalogue (engine/preview) : un seul rendu pour les deux.

/**
 * @param {object} cfg ligne de PLANET_DATA
 * @returns {{ tiltGroup: THREE.Group, mesh: THREE.Mesh, halo: THREE.Mesh|null, ring: THREE.Mesh|null,
 *   shadow: object|null, rotDir: number, ocean: object|null, clouds: THREE.Mesh|null }}
 */
export function buildSolarPlanetBody(cfg) {
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.z = THREE.MathUtils.degToRad(cfg.tilt);
    const mesh = makeSphere(cfg.size, cfg.color, cfg.emissive, 48);
    if (PLANET_TEXTURES[cfg.name]?.extras?.night) withNightLights(mesh.material);
    tiltGroup.add(mesh);
    const halo = cfg.atmosphere ? makeAtmosphereHalo(cfg.size, cfg.atmosphere) : null;
    if (halo) tiltGroup.add(halo);
    let ring = null;
    if (cfg.rings) {
        ring = makePlanetRings(cfg.size, cfg.rings);
        tiltGroup.add(ring);
    }
    let shadow = null;
    if (ring && cfg.rings.texturePath) { // anneau opaque (Saturne) : ombres réciproques
        shadow = makeShadowUniforms();
        patchRingShadow(mesh.material, shadow);
        patchPlanetShadow(ring.material, shadow);
    }
    return { tiltGroup, mesh, halo, ring, shadow, rotDir: cfg.rotDir ?? 1, ocean: null, clouds: null };
}

/** Cartes supplémentaires de la Terre : `color` = espace sRGB ; `apply(body, tex)` les pose. */
export const EARTH_EXTRAS = {
    night: {
        color: true,
        apply(body, tex) {
            const mat = body.mesh.material;
            mat.emissiveMap = tex;
            mat.emissive.set(0xffffff);
            mat.emissiveIntensity = 1.2;
            mat.needsUpdate = true;
        },
    },
    specular: {
        color: false,
        apply(body, tex) {
            const mat = body.mesh.material;
            mat.specularMap = tex;
            mat.specular.copy(OCEAN_SPECULAR);
            mat.shininess = OCEAN_SHININESS; // reflet large, fragmenté par les vagues
            body.ocean = makeOceanUniforms();
            withOceanGlint(mat, body.ocean);
        },
    },
    normal: {
        color: false,
        apply(body, tex) {
            const mat = body.mesh.material;
            mat.normalMap = tex;
            mat.normalScale.set(0.8, 0.8);
            mat.needsUpdate = true;
        },
    },
    clouds: {
        color: false,
        apply(body, tex) {
            body.clouds = makeCloudLayer(body.mesh.geometry.parameters.radius, tex);
            body.mesh.parent.add(body.clouds);
        },
    },
};

/** Aspect de l'anneau une fois sa texture posée. */
export function styleSolarRing(ring, name) {
    if (name === 'saturne') {
        ring.material.color.set('#fff4d0');
        ring.material.opacity = 0.92;
        ring.userData.baseOpacity = 0.92;
    } else {
        ring.material.color.set(0xffffff);
    }
    ring.material.alphaTest = 0.02;
    ring.material.needsUpdate = true;
}

const tmpScale = new THREE.Vector3();

/** Uniforms des ombres anneau ↔ planète (positions monde de l'image courante). */
export function updateRingShadow(body, sunPos) {
    const u = body.shadow;
    const scale = body.mesh.getWorldScale(tmpScale).x;
    u.uSunWorld.value.copy(sunPos);
    body.mesh.getWorldPosition(u.uPlanetCenter.value);
    u.uPlanetRadius.value = body.mesh.geometry.parameters.radius * scale;
    body.ring.updateWorldMatrix(true, false);
    u.uRingNormal.value.set(0, 0, 1).transformDirection(body.ring.matrixWorld);
    u.uRingInner.value = body.ring.geometry.parameters.innerRadius * scale;
    u.uRingOuter.value = body.ring.geometry.parameters.outerRadius * scale;
    u.uRingOpacity.value = body.ring.material.opacity;
}

/** Une image : rotation, halo, ombres, vagues, nuages (opacités calées sur celle de la surface). */
export function animateSolarBody(body, deltaFrames, sunPos) {
    body.mesh.rotation.y += 0.004 * body.rotDir * deltaFrames;
    if (body.halo) {
        updateHalo(body.halo, sunPos);
        body.halo.material.uniforms.uOpacity.value = body.mesh.material.opacity;
    }
    if (body.shadow) updateRingShadow(body, sunPos);
    if (body.ocean) body.ocean.uTime.value += 0.01 * deltaFrames;
    if (body.clouds) {
        body.clouds.rotation.y += 0.0055 * body.rotDir * deltaFrames;
        body.clouds.material.opacity = body.clouds.userData.baseOpacity * body.mesh.material.opacity;
    }
}
