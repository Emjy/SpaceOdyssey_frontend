import * as THREE from 'three';
import { SUN_PULSE_SPEED } from '../config';
import { updateBoilingMesh } from '../geometry/boiling';

const AMBIENT_NEAR = 0.35; // près d'une planète : vrai côté nuit
const AMBIENT_FAR = 1.2;   // vue d'ensemble : les planètes restent lisibles

/** Intensité de l'ambiance selon la distance caméra → cible (lissage entre 8 et 120 unités). */
export function ambientForDistance(distance) {
    const t = THREE.MathUtils.smoothstep(distance, 8, 120);
    return AMBIENT_NEAR + (AMBIENT_FAR - AMBIENT_NEAR) * t;
}

/** Lumières de la scène : ambiance (réglée par ambientForDistance) + lumière de l'étoile au centre. */
export function makeStarLights() {
    const ambient = new THREE.AmbientLight(0x334466, AMBIENT_NEAR);
    // distance 0 (pas de coupure), decay 1 (1/r) pour atteindre les planètes lointaines
    const starLight = new THREE.PointLight(0xfff5e0, 420, 0, 1);
    return { ambient, starLight };
}

/**
 * Anime l'étoile du système visité (shader pour une exo-étoile, surface bouillonnante
 * pour le Soleil) et accorde la couleur et l'intensité de la lumière.
 */
export function animateStar(star, starLight, now, deltaFrames) {
    const uniforms = star.material?.uniforms;
    if (uniforms?.uTime) {
        uniforms.uTime.value = now;
        const c = uniforms.uEmissive.value;
        starLight.color.setRGB(c.r * 0.65 + 0.35, c.g * 0.65 + 0.35, c.b * 0.65 + 0.35);
    } else {
        updateBoilingMesh(star, now);
        const e = star.material.emissive;
        starLight.color.setRGB(e.r * 0.65 + 0.35, e.g * 0.65 + 0.35, e.b * 0.65 + 0.35);
        star.material.emissiveIntensity = 2.45
            + Math.sin(now * SUN_PULSE_SPEED * 1.3) * 0.14
            + Math.sin(now * SUN_PULSE_SPEED * 2.6) * 0.06;
    }
    const pulse = 1
        + Math.sin(now * SUN_PULSE_SPEED) * 0.01
        + Math.sin(now * SUN_PULSE_SPEED * 1.91) * 0.005;
    star.scale.setScalar(pulse);
    star.rotation.y += 0.0016 * deltaFrames;
    starLight.intensity = 420
        + Math.sin(now * SUN_PULSE_SPEED * 1.2) * 10
        + Math.sin(now * SUN_PULSE_SPEED * 2.1) * 5;
}
