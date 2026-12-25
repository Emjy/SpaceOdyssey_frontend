/**
 * Conversions astronomiques partagées par le script de données, l'API NASA et le moteur.
 *
 * Repère galactique de l'application (années-lumière) :
 * - x vers le centre galactique (l = 0°, b = 0°) ;
 * - y vers le pôle nord galactique (b = +90°), donc « vers le haut » dans la scène ;
 * - z vers l = 270° (repère direct, comme Three.js : x × y = z ; la Voie lactée tourne
 *   dans le sens horaire vue depuis +y).
 */

export const PC_TO_LY = 3.26156;

// Matrice J2000 équatorial → galactique (xg vers le centre, yg vers l = 90°, zg vers le pôle nord).
const T = [
    [-0.0548755604, -0.8734370902, -0.4838350155],
    [0.4941094279, -0.4448296300, 0.7469822445],
    [-0.8676661490, -0.1980763734, 0.4559837762],
];

const DEG = Math.PI / 180;

/**
 * @param {number} raDeg ascension droite en degrés
 * @param {number} decDeg déclinaison en degrés
 * @param {number} distLy distance en années-lumière
 * @returns {{ x: number, y: number, z: number }}
 */
export function equatorialToGalactic(raDeg, decDeg, distLy) {
    const ra = raDeg * DEG;
    const dec = decDeg * DEG;
    const e = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
    const [xg, yg, zg] = T.map((row) => row[0] * e[0] + row[1] * e[1] + row[2] * e[2]);
    return { x: xg * distLy, y: zg * distLy, z: -yg * distLy };
}

/** Longitude et latitude galactiques (degrés, l dans [0, 360)). */
export function galacticLonLat({ x, y, z }) {
    const r = Math.hypot(x, y, z) || 1;
    const l = (Math.atan2(-z, x) / DEG + 360) % 360;
    return { l, b: Math.asin(y / r) / DEG };
}

/**
 * Couleur approximative d'une étoile d'après son indice B-V :
 * température (formule de Ballesteros), puis couleur du corps noir (approximation de Tanner Helland).
 * @param {number|null} bv
 * @returns {number} couleur 0xRRGGBB
 */
export function bvToColor(bv) {
    if (bv == null || Number.isNaN(bv)) return 0xfff4e8;
    const b = Math.min(2, Math.max(-0.4, bv));
    const t = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62)) / 100;
    const clamp = (v) => Math.round(Math.min(255, Math.max(0, v)));
    const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
    const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    const bl = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    return (clamp(r) << 16) | (clamp(g) << 8) | clamp(bl);
}
