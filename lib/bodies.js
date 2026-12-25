// Lecture des dimensions des corps célestes (partagé moteur 3D + catalogue).

export function parseBodyDimensions(dimension) {
    if (typeof dimension !== 'string') return null;

    const values = dimension
        .match(/-?\d+(?:[.,]\d+)?/g)
        ?.map((value) => Number.parseFloat(value.replace(',', '.')))
        .filter((value) => Number.isFinite(value) && value > 0);

    if (!values || values.length < 3) return null;
    return values.slice(0, 3);
}

/** Rayon moyen (km) : demi-moyenne des dimensions (diamètres) si l'API les donne, sinon meanRadius. */
export function moonMeanRadiusKm(moonBody) {
    const dims = parseBodyDimensions(moonBody?.dimension);
    if (dims) return (dims[0] + dims[1] + dims[2]) / 6;
    const r = moonBody?.meanRadius;
    return Number.isFinite(r) && r > 0 ? r : null;
}

/** Au-delà, une lune est assez massive pour être ronde (équilibre hydrostatique). */
export const ROUND_MOON_RADIUS_KM = 190; // Mimas (198 km) est ronde, Hypérion (≈ 134 km) ne l'est pas

/**
 * Proportions réelles d'une petite lune (volume conservé) : grand axe en x, axe le plus court
 * vers le pôle (y), intermédiaire en z. null pour les grandes lunes, rondes.
 */
export function getMoonStretch(moonBody) {
    const meanRadius = moonMeanRadiusKm(moonBody);
    if (meanRadius == null || meanRadius >= ROUND_MOON_RADIUS_KM) return null;

    const dims = parseBodyDimensions(moonBody?.dimension);
    let a, b, c;
    if (dims) {
        [a, b, c] = [...dims].sort((p, q) => q - p);
    } else {
        const equa = moonBody?.equaRadius, polar = moonBody?.polarRadius;
        if (!(equa > 0) || !(polar > 0)) return null;
        a = b = equa;
        c = polar;
    }
    const k = Math.cbrt(a * b * c);
    return { x: a / k, y: c / k, z: b / k };
}
