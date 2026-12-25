/**
 * Placement réel sur la carte de la Voie lactée : le Soleil est à 26 000 al du centre ;
 * l'axe x galactique pointe du Soleil vers le centre de la carte, l'axe z (l = 90°) est tourné
 * de +90° dans le plan de la carte. La hauteur au-dessus du plan est ignorée.
 */
export const SUN_TO_CENTER_LY = 26000;

/**
 * @param {{ x: number, y: number, z: number }} galactic position en al (repère de lib/astro/coordinates)
 * @param {{ x: number, z: number }} sunPoint position du Soleil sur la carte
 * @param {{ x: number, z: number }} centerPoint centre de la carte
 * @returns {{ x: number, z: number }}
 */
export function toGalaxyMap(galactic, sunPoint, centerPoint) {
    const ux = centerPoint.x - sunPoint.x;
    const uz = centerPoint.z - sunPoint.z;
    const len = Math.hypot(ux, uz) || 1;
    const scale = len / SUN_TO_CENTER_LY;
    const ax = ux / len;
    const az = uz / len;
    // v = u tourné de +90° dans le plan (x, z)
    const vx = -az;
    const vz = ax;
    // z galactique vers l = 270° depuis la correction du repère : la carte garde son orientation.
    const gz = -galactic.z;
    return {
        x: sunPoint.x + (galactic.x * ax + gz * vx) * scale,
        z: sunPoint.z + (galactic.x * az + gz * vz) * scale,
    };
}
