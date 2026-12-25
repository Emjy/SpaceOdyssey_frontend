import * as THREE from 'three';

/**
 * Passage entre les deux échelles de la vue unique : la Voie lactée (1 unité = 1 al, Soleil à l'origine)
 * et un système (unités de scène, son étoile à l'origine). Les axes sont les mêmes ; seule l'échelle change.
 * Les deux mondes sont dessinés l'un après l'autre avec des caméras équivalentes : changer d'échelle
 * ne se voit pas.
 */
export const SYSTEM_UNITS_PER_LY = 180;

/** Position en al → position dans le système de l'étoile `star`. */
export function toSystem(point, star, out = new THREE.Vector3()) {
    return out.copy(point).sub(star).multiplyScalar(SYSTEM_UNITS_PER_LY);
}

/** Position dans le système de `star` → position en al. */
export function toGalaxy(point, star, out = new THREE.Vector3()) {
    return out.copy(point).divideScalar(SYSTEM_UNITS_PER_LY).add(star);
}

/** Copie orientation et champ de `source` dans `out` (la position et les plans de coupe sont posés à part). */
export function matchCamera(out, source) {
    out.quaternion.copy(source.quaternion);
    out.up.copy(source.up);
    out.fov = source.fov;
    out.aspect = source.aspect;
}
