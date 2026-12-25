/**
 * Calcule les textures précalculées de la Voie lactée (porté de l'exemple validé) :
 * - glow : lueur des étoiles non résolues (bulbe, disque, bras) + régions HII roses ;
 * - dust : bandes de poussière sombres (alpha).
 * Les pixels sont en coordonnées du MODÈLE (centre galactique au milieu, ±extent unités = ±56 000 al) :
 * le plan qui les affiche applique la correspondance modèle → scène.
 * Pur : aucun canvas, aucun fichier.
 */
import { model } from '../../engine/geometry/milkyWayModel.js';

const REFERENCE_SIZE = 1024;
const tone = (v) => 255 * (1 - Math.exp(-v));

/** Générateur pseudo-aléatoire de l'exemple (Park-Miller). */
function makeRandom(seed) {
    let s = seed;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Noyau gaussien normalisé d'écart type sigma (px). */
function gaussianKernel(sigma) {
    const radius = Math.max(1, Math.ceil(sigma * 3));
    const k = new Float32Array(radius * 2 + 1);
    let sum = 0;
    for (let i = -radius; i <= radius; i++) {
        k[i + radius] = Math.exp(-(i * i) / (2 * sigma * sigma));
        sum += k[i + radius];
    }
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    return { k, radius };
}

/** Flou gaussien séparable sur des canaux flottants prémultipliés (bords étendus). */
function blur(channels, size, sigma) {
    if (sigma < 0.3) return;
    const { k, radius } = gaussianKernel(sigma);
    const tmp = new Float32Array(size * size);
    for (const c of channels) {
        for (let j = 0; j < size; j++) {
            for (let i = 0; i < size; i++) {
                let acc = 0;
                for (let t = -radius; t <= radius; t++) {
                    const ii = Math.min(size - 1, Math.max(0, i + t));
                    acc += c[j * size + ii] * k[t + radius];
                }
                tmp[j * size + i] = acc;
            }
        }
        for (let j = 0; j < size; j++) {
            for (let i = 0; i < size; i++) {
                let acc = 0;
                for (let t = -radius; t <= radius; t++) {
                    const jj = Math.min(size - 1, Math.max(0, j + t));
                    acc += tmp[jj * size + i] * k[t + radius];
                }
                c[j * size + i] = acc;
            }
        }
    }
}

/**
 * @returns {{ glow: Uint8ClampedArray, dust: Uint8ClampedArray }} RGBA, size² × 4
 */
export function renderGalaxyMaps({ size = 1024, extent = 560, seed = 7 } = {}) {
    const n = size * size;
    const gr = new Float32Array(n), gg = new Float32Array(n), gb = new Float32Array(n);
    const da = new Float32Array(n);
    for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
            const x = ((i + 0.5) / size * 2 - 1) * extent, z = ((j + 0.5) / size * 2 - 1) * extent;
            const m = model(x, z);
            const k = j * size + i;
            const inter = m.disk, arm = m.disk * m.arms * 1.7, b = m.bulge * 1.6;
            gr[k] = tone(b * 1.0 + inter * 1.0 + arm * 0.72);
            gg[k] = tone(b * 0.72 + inter * 0.86 + arm * 0.82);
            gb[k] = tone(b * 0.42 + inter * 0.7 + arm * 1.05);
            da[k] = 190 * Math.min(1, m.dust * 1.3);
        }
    }
    const scale = size / REFERENCE_SIZE;
    blur([gr, gg, gb], size, 5 * scale);
    blur([da], size, 3 * scale);

    // Régions HII roses sur les crêtes des bras, ajoutées en mode « lighter ».
    const rnd = makeRandom(seed);
    for (let h = 0; h < 380; h++) {
        let x, z;
        do {
            x = (rnd() * 2 - 1) * 480;
            z = (rnd() * 2 - 1) * 480;
        } while (rnd() > model(x, z).arms * 0.5);
        const px = (x / extent + 1) / 2 * size, pz = (z / extent + 1) / 2 * size;
        const rad = (2 + rnd() * 6) * scale;
        const a0 = 0.12 + rnd() * 0.25;
        const i0 = Math.max(0, Math.floor(px - rad)), i1 = Math.min(size - 1, Math.ceil(px + rad));
        const j0 = Math.max(0, Math.floor(pz - rad)), j1 = Math.min(size - 1, Math.ceil(pz + rad));
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const t = Math.hypot(i + 0.5 - px, j + 0.5 - pz) / rad;
                if (t >= 1) continue;
                const alpha = a0 * (1 - t);
                const k = j * size + i;
                gr[k] += 255 * alpha;
                gg[k] += (120 - 40 * t) * alpha;
                gb[k] += (170 - 30 * t) * alpha;
            }
        }
    }

    // Bord net de la poussière : rien au-delà de 49 000 al (résidus du flou), transition dès 45 000 al.
    for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
            const r = Math.hypot(((i + 0.5) / size * 2 - 1) * extent, ((j + 0.5) / size * 2 - 1) * extent);
            const t = Math.min(1, Math.max(0, (490 - r) / 40));
            da[j * size + i] *= t * t * (3 - 2 * t);
        }
    }

    const glow = new Uint8ClampedArray(n * 4), dust = new Uint8ClampedArray(n * 4);
    for (let k = 0; k < n; k++) {
        glow[k * 4] = gr[k]; glow[k * 4 + 1] = gg[k]; glow[k * 4 + 2] = gb[k]; glow[k * 4 + 3] = 255;
        dust[k * 4] = 26; dust[k * 4 + 1] = 15; dust[k * 4 + 2] = 9; dust[k * 4 + 3] = da[k] < 0.5 ? 0 : da[k];
    }
    return { glow, dust };
}
