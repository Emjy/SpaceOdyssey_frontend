/**
 * Opacités des couches de la Voie lactée selon la distance caméra–cible (al).
 * Fondus en smoothstep, assez larges pour ne jamais sauter entre deux crans de zoom.
 */

function smoothstep(edge0, edge1, x) {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}
const fadeIn = (from, to, d) => smoothstep(from, to, d);
const fadeOut = (from, to, d) => 1 - smoothstep(from, to, d);

/** @returns {{ glow, dust, disk, bulge, orion, local, hyg, systems, labelsGalaxy, labelsLocal, labelsStars, proxima }} dans [0, 1] */
export function layerOpacities(distanceLy) {
    const d = distanceLy;
    const outside = fadeIn(1.5, 8, d); // dans un système, le ciel n'a pas d'étiquettes
    const glow = fadeIn(250, 2500, d); // le volume se regarde aussi de près (centre, bras) ; il s'efface dans le voisinage d'une étoile
    const resolved = 1 - 0.7 * fadeIn(12000, 60000, d); // de loin, la lumière vient du volume : les points s'estompent
    return {
        glow,
        dust: glow,
        disk: resolved,
        bulge: 1 - 0.85 * fadeIn(12000, 60000, d), // additifs et serrés : ils blanchiraient le cœur
        orion: fadeOut(40000, 60000, d),
        local: fadeIn(400, 1000, d) * fadeOut(4000, 6000, d),
        hyg: fadeOut(600, 1000, d),
        systems: fadeOut(1200, 6000, d), // plus loin, des centaines de systèmes tiendraient dans quelques pixels
        labelsGalaxy: fadeIn(15000, 25000, d),
        labelsLocal: fadeOut(60000, 90000, d) * outside,
        labelsStars: outside,
        proxima: fadeOut(300, 500, d) * outside,
    };
}
