import * as THREE from 'three';

/**
 * Matériau de points à taille fixe à l'écran (px), couleur par sommet, opacité uniforme.
 * Mélange additif par défaut (étoiles), normal sur demande.
 */
export function makeFixedSizePointsMaterial({ size, map = null, opacity = 1, additive = true }) {
    return new THREE.PointsMaterial({
        size,
        map,
        opacity,
        vertexColors: true,
        sizeAttenuation: false,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
}
