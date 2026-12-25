import * as THREE from 'three';

const DESIGNATION = /^(HD|HIP|Gl|GJ|HYG|LHS|LTT|Wolf|Ross|G)\s?\d/i;
const v = new THREE.Vector3();
const DESIGNATION_MAX_MAG = 3;
const LABEL_PIXEL_RATIO = 2;

/** Vrai pour un nom propre (Sirius, Véga…), faux pour une désignation de catalogue. */
export function isProperName(name) {
    return !!name && !DESIGNATION.test(name);
}

/**
 * Étiquettes à afficher : devant la caméra uniquement ; systèmes à planètes d'abord,
 * puis noms propres, puis les étoiles les plus brillantes vues depuis la caméra.
 * @param {Array<{ position: THREE.Vector3, name: string, hasPlanets: boolean, absmag?: number }>} entries
 * @param {THREE.Camera} camera
 * @param {number} [max]
 */
export function pickLabels(entries, camera, max = 18) {
    const candidates = [];
    for (const entry of entries) {
        v.copy(entry.position).project(camera);
        if (v.z < -1 || v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
        const dist = Math.max(0.1, camera.position.distanceTo(entry.position));
        const apparent = (entry.absmag ?? 10) + 5 * Math.log10(dist / 32.6156); // magnitude vue d'ici
        const rank = entry.hasPlanets ? 0 : isProperName(entry.name) ? 1 : 2;
        if (rank === 2 && apparent > DESIGNATION_MAX_MAG) continue; // désignations : seulement les étoiles brillantes
        candidates.push({ entry, rank, apparent });
    }
    candidates.sort((a, b) => a.rank - b.rank || a.apparent - b.apparent);
    return candidates.slice(0, max).map((c) => c.entry);
}

/** Sprite texte (canvas), taille constante à l'écran. */
export function makeLabelSprite(text) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = '300 28px Outfit, system-ui, sans-serif';
    ctx.font = font;
    const width = Math.ceil(ctx.measureText(text).width ?? text.length * 14) + 16;
    canvas.width = width * LABEL_PIXEL_RATIO; // net sur les écrans à haute densité
    canvas.height = 40 * LABEL_PIXEL_RATIO;
    ctx.scale?.(LABEL_PIXEL_RATIO, LABEL_PIXEL_RATIO);
    ctx.font = font;
    ctx.fillStyle = 'rgba(238,241,248,0.95)';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; // contour : lisible sur le bulbe lumineux
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeText?.(text, 8, 29);
    ctx.fillText(text, 8, 29);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, depthTest: false, sizeAttenuation: false, transparent: true }));
    sprite.center.set(-0.08, 0.5);
    sprite.scale.set(0.024 * (width / 40), 0.024, 1);
    sprite.renderOrder = 5;
    return sprite;
}
