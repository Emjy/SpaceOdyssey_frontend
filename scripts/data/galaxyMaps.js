/**
 * Calcule les textures précalculées de la Voie lactée, lues par le rendu volumique (`galaxyVolume.js`) :
 * - glow : lumière du disque mince vu de dessus, sans poussière — vieilles étoiles (jaune), bras jeunes (bleu)
 *   en filaments, amas OB, régions HII roses. Le bulbe et la barre sont ajoutés par le rendu (en volume) ;
 * - dust : épaisseur de poussière (niveaux de gris) — filaments bruns au cœur des bras, barbules, sillons de la barre.
 * Les pixels sont en coordonnées du MODÈLE (centre galactique au milieu, ±extent unités = ±56 000 al).
 * Pur : aucun canvas, aucun fichier.
 */
import { model, armStructure, fbm, BAR_ANGLE } from '../../engine/geometry/milkyWayModel.js';

const REFERENCE_SIZE = 1024;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Linéaire → octet sRGB (la texture est décodée en linéaire par la carte graphique). */
const encode = (v) => 255 * clamp01(v) ** (1 / 2.2);

/** Générateur pseudo-aléatoire (Park-Miller). */
function makeRandom(seed) {
    let s = seed;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Bruit étiré le long de la direction (tx, tz) : moyenne de 7 lectures sur ~3 cellules. */
function streak(x, z, tx, tz, freq, ox, oz) {
    const step = 0.45 / freq;
    let v = 0;
    for (let k = -3; k <= 3; k++) v += fbm((x + k * step * tx) * freq + ox, (z + k * step * tz) * freq + oz);
    return v / 7;
}
/** Crête fine (0 → 1) là où le bruit passe par sa valeur moyenne. */
const ridge = (v, sharp) => Math.max(0, 1 - Math.abs(v - 0.5) * sharp);

/** Ajoute des taches gaussiennes colorées tirées sur les bras. */
function addKnots({ r, g, b }, size, extent, rnd, { count, radius, strength, color, minR, maxR }) {
    const scale = size / REFERENCE_SIZE;
    for (let h = 0; h < count; h++) {
        let x, z, m;
        do {
            x = (rnd() * 2 - 1) * maxR;
            z = (rnd() * 2 - 1) * maxR;
            m = model(x, z);
        } while (m.r < minR || m.r > maxR || rnd() > m.arms * 0.55);
        const px = (x / extent + 1) / 2 * size, pz = (z / extent + 1) / 2 * size;
        const sigma = (radius[0] + rnd() * rnd() * (radius[1] - radius[0])) * scale;
        const a = (strength[0] + rnd() * (strength[1] - strength[0])) * Math.min(1, m.disk * 4);
        const reach = Math.ceil(sigma * 3);
        const i0 = Math.max(0, Math.floor(px - reach)), i1 = Math.min(size - 1, Math.ceil(px + reach));
        const j0 = Math.max(0, Math.floor(pz - reach)), j1 = Math.min(size - 1, Math.ceil(pz + reach));
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const d2 = ((i + 0.5 - px) ** 2 + (j + 0.5 - pz) ** 2) / (sigma * sigma);
                const w = a * Math.exp(-d2 / 2) * (0.55 + 0.9 * fbm(i * 0.35, j * 0.35)); // contour irrégulier
                const k = j * size + i;
                r[k] += color[0] * w; g[k] += color[1] * w; b[k] += color[2] * w;
            }
        }
    }
}

/**
 * @returns {{ glow: Uint8ClampedArray, dust: Uint8ClampedArray }} RGBA, size² × 4
 */
export function renderGalaxyMaps({ size = 2048, extent = 560, seed = 7 } = {}) {
    const n = size * size;
    const gr = new Float32Array(n), gg = new Float32Array(n), gb = new Float32Array(n);
    const da = new Float32Array(n);
    const cb = Math.cos(BAR_ANGLE), sb = Math.sin(BAR_ANGLE);
    for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
            const x = ((i + 0.5) / size * 2 - 1) * extent, z = ((j + 0.5) / size * 2 - 1) * extent;
            const m = model(x, z);
            const k = j * size + i;
            if (m.r > 556) continue;
            const s = armStructure(x, z);
            const er = { x: x / (m.r || 1), z: z / (m.r || 1) };

            // Lumière : vieux disque lisse + bras jeunes en filaments + lambeaux entre les bras.
            // bord : fondu long et irrégulier vers le noir, sans contour net
            const rim = (1 - smooth(270, 550, m.r + (fbm(x * 0.009 + 21, z * 0.009 + 3) - 0.5) * 90)) ** 1.6;
            const fine = streak(x, z, s.tx, s.tz, 0.05, 11, 4) * 0.65 + fbm(x * 0.13 + 2, z * 0.13 + 8) * 0.35;
            const young = m.disk * m.arms * (0.2 + 2.1 * smooth(0.36, 0.7, fine) ** 1.5) * 2.8 * (0.35 + 0.65 * rim)
                + m.disk * 0.22 * smooth(0.52, 0.78, streak(x, z, s.tx, s.tz, 0.028, 31, 17)) * Math.min(1, m.r / 90);
            // disque diffus bleu-lavande, presque uniforme jusqu'au bord, plus clair autour des bras
            const haze = Math.exp(-m.r / 175 * 0.55) * rim * (0.8 + 0.4 * fbm(x * 0.012 + 5, z * 0.012 + 1)) * (0.5 + 0.5 * Math.min(1, s.broad));
            gr[k] = haze * 0.6 + young * 0.66;
            gg[k] = haze * 0.66 + young * 0.86;
            gb[k] = haze * 1.0 + young * 1.0;

            // Poussière.
            // filaments fins et interrompus au cœur des bras
            const lane = s.lane * 1.5 * ridge(streak(x, z, s.tx, s.tz, 0.085, 3, 23), 7) ** 2
                * smooth(0.38, 0.6, fbm(x * 0.03 + 7, z * 0.03 + 19));
            // barbules : filaments plus ouverts que les bras, qui en partent vers l'extérieur
            const fx = er.x * 0.75 + s.tx * 0.66, fz = er.z * 0.75 + s.tz * 0.66;
            const feathers = s.broad * 0.3 * ridge(streak(x, z, fx, fz, 0.06, 41, 9), 6) ** 3;
            const gas = Math.min(1, m.r / 60) * Math.exp(-m.r / 300);
            const diffuse = gas * 0.12 * ridge(streak(x, z, s.tx, s.tz, 0.04, 13, 29), 5) ** 3;
            // sillons du bord avant de la barre
            const bx = x * cb + z * sb, bz = -x * sb + z * cb, ab = Math.abs(bx);
            const barLane = 0.16 * Math.exp(-(((bz + Math.sign(bx) * (4 + 0.1 * ab)) / 3.2) ** 2))
                * smooth(10, 26, ab) * (1 - smooth(70, 96, ab));
            const edge = smooth(0, 1, (490 - m.r) / 40); // rien au-delà de 49 000 al
            da[k] = clamp01(lane * 1.1 + feathers + diffuse + barLane) * Math.min(1, m.r / 22) * edge;
        }
    }

    const rnd = makeRandom(seed);
    const glowChannels = { r: gr, g: gg, b: gb };
    addKnots(glowChannels, size, extent, rnd, { count: 2200, radius: [0.4, 1.2], strength: [0.3, 1.0], color: [0.7, 0.9, 1], minR: 70, maxR: 470 });
    addKnots(glowChannels, size, extent, rnd, { count: 300, radius: [0.7, 2.6], strength: [0.5, 1.5], color: [1, 0.2, 0.42], minR: 85, maxR: 440 });

    const glow = new Uint8ClampedArray(n * 4), dust = new Uint8ClampedArray(n * 4);
    for (let k = 0; k < n; k++) {
        glow[k * 4] = encode(gr[k]); glow[k * 4 + 1] = encode(gg[k]); glow[k * 4 + 2] = encode(gb[k]); glow[k * 4 + 3] = 255;
        const a = da[k] * 255;
        dust[k * 4] = dust[k * 4 + 1] = dust[k * 4 + 2] = a; dust[k * 4 + 3] = 255;
    }
    return { glow, dust };
}
