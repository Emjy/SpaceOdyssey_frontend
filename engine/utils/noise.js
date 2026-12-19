// Bruit de valeur 3D (table de permutation + interpolation quintique) et somme fractale (fBm).
// Échantillonné sur la sphère unité, il donne des textures sans couture ni pincement aux pôles.
// La graine décale l'espace échantillonné : même table, motifs indépendants.

const PERM = new Uint8Array(512);
const VALUES = new Float32Array(256);
(() => {
    let s = 0x2545f491;
    const next = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) ^ (s + 0x6d2b79f5)) >>> 0) / 4294967296;
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
    for (let i = 0; i < 256; i++) VALUES[i] = next();
})();

const seedHash = (seed) => Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
const offX = (h) => (h & 1023) * 0.731;
const offY = (h) => ((h >>> 10) & 1023) * 0.613;
const offZ = (h) => ((h >>> 20) & 1023) * 0.517;

/** Bruit de valeur dans [0, 1]. */
export function valueNoise3(x, y, z, seed = 0) {
    const h = seedHash(seed);
    return rawNoise(x + offX(h), y + offY(h), z + offZ(h));
}

function rawNoise(x, y, z) {
    const fx0 = Math.floor(x), fy0 = Math.floor(y), fz0 = Math.floor(z);
    const X = fx0 & 255, Y = fy0 & 255, Z = fz0 & 255;
    let u = x - fx0, v = y - fy0, w = z - fz0;
    u = u * u * u * (u * (u * 6 - 15) + 10);
    v = v * v * v * (v * (v * 6 - 15) + 10);
    w = w * w * w * (w * (w * 6 - 15) + 10);
    const A = PERM[X] + Y, B = PERM[X + 1] + Y;
    const AA = PERM[A] + Z, AB = PERM[A + 1] + Z, BA = PERM[B] + Z, BB = PERM[B + 1] + Z;
    const x00 = VALUES[PERM[AA]] + (VALUES[PERM[BA]] - VALUES[PERM[AA]]) * u;
    const x10 = VALUES[PERM[AB]] + (VALUES[PERM[BB]] - VALUES[PERM[AB]]) * u;
    const x01 = VALUES[PERM[AA + 1]] + (VALUES[PERM[BA + 1]] - VALUES[PERM[AA + 1]]) * u;
    const x11 = VALUES[PERM[AB + 1]] + (VALUES[PERM[BB + 1]] - VALUES[PERM[AB + 1]]) * u;
    const y0 = x00 + (x10 - x00) * v;
    const y1 = x01 + (x11 - x01) * v;
    return y0 + (y1 - y0) * w;
}

/** Somme fractale normalisée dans [0, 1] (fréquence ×2, amplitude ×0,5 par octave). */
export function fbm3(x, y, z, seed, octaves = 5) {
    const h = seedHash(seed);
    const ox = offX(h), oy = offY(h), oz = offZ(h);
    let sum = 0, amp = 1, norm = 0, f = 1;
    for (let o = 0; o < octaves; o++) {
        sum += rawNoise(x * f + ox + o * 17.31, y * f + oy, z * f + oz) * amp;
        norm += amp;
        amp *= 0.5;
        f *= 2;
    }
    return sum / norm;
}

/** Bruit « en crêtes » (1 près des lignes de crête) pour fissures et veines. */
export function ridged3(x, y, z, seed, octaves = 4) {
    return 1 - Math.abs(fbm3(x, y, z, seed, octaves) * 2 - 1);
}
