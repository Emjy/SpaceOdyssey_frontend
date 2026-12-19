import * as THREE from 'three';
import { mulberry32 } from '../utils/random';
import { fbm3, ridged3 } from '../utils/noise';

export const planetTextureCache = new Map();

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/**
 * Couleur d'un point de la sphère unité (x, y, z), y vers le pôle nord.
 * Chaque type a sa recette ; la palette part de la couleur de base de la planète.
 */
function makeShader(visualType, base, seed) {
    const rng = mulberry32(seed);
    const s = seed & 0x7fffffff;
    switch (visualType) {
        case 'gas-giant': {
            const bands = 5 + rng() * 7;
            const light = mix(base, [1, 0.97, 0.9], 0.45);
            const dark = scale(base, 0.55);
            const warpK = 1.5 + rng() * 2.5;
            return (x, y, z) => {
                const warp = (fbm3(x * 2, y * 2, z * 2, s, 4) - 0.5) * warpK;
                const t = 0.5 + 0.5 * Math.sin(Math.asin(y) * bands * 2 + warp);
                const turb = fbm3(x * 6, y * 12, z * 6, s + 7, 3);
                return scale(mix(dark, light, t), 0.85 + turb * 0.3);
            };
        }
        case 'temperate': {
            const deep = mix([0.02, 0.08, 0.22], base, 0.15);
            const shallow = mix([0.1, 0.35, 0.55], base, 0.15);
            const lowland = [0.22, 0.38, 0.16];
            const highland = [0.48, 0.4, 0.28];
            const freq = 1.4 + rng() * 0.8;
            return (x, y, z) => {
                const e = fbm3(x * freq, y * freq, z * freq, s, 5);
                const lat = Math.abs(y);
                let c = e < 0.52
                    ? mix(deep, shallow, smooth(0.38, 0.52, e))
                    : mix(lowland, highland, smooth(0.54, 0.72, e));
                const ice = smooth(0.9, 0.96, lat + (fbm3(x * 4, y * 4, z * 4, s + 3, 3) - 0.5) * 0.08);
                c = mix(c, [0.93, 0.95, 0.98], ice);
                return c;
            };
        }
        case 'ice-world': {
            const pale = mix(base, [0.92, 0.96, 1], 0.6);
            const blue = mix(base, [0.55, 0.72, 0.9], 0.4);
            return (x, y, z) => {
                const n = fbm3(x * 2.5, y * 2.5, z * 2.5, s, 5);
                const crack = smooth(0.93, 0.99, ridged3(x * 4, y * 4, z * 4, s + 11, 4));
                return mix(mix(blue, pale, n), scale(blue, 0.55), crack * 0.8);
            };
        }
        case 'lava-world': {
            const crust = scale(base, 0.22);
            const glow = [1, 0.45, 0.08];
            return (x, y, z) => {
                const n = fbm3(x * 3, y * 3, z * 3, s, 5);
                const vein = smooth(0.86, 0.97, ridged3(x * 3.5, y * 3.5, z * 3.5, s + 5, 4));
                return mix(scale(crust, 0.7 + n * 0.6), glow, vein);
            };
        }
        default: { // rocky
            const light = mix(base, [0.85, 0.82, 0.78], 0.25);
            const dark = scale(base, 0.5);
            return (x, y, z) => {
                const maria = smooth(0.45, 0.6, fbm3(x * 1.3, y * 1.3, z * 1.3, s + 2, 4));
                const detail = fbm3(x * 6, y * 6, z * 6, s, 5);
                const ridge = ridged3(x * 9, y * 9, z * 9, s + 9, 3);
                return scale(mix(light, dark, maria * 0.7), 0.75 + detail * 0.4 + (ridge - 0.5) * 0.15);
            };
        }
    }
}

/** Pixels RVBA d'une carte équirectangulaire (longitude en x, latitude en y). */
export function renderExoSurface(visualType, baseColor, seed, width, height) {
    const c = new THREE.Color(baseColor);
    const shade = makeShader(visualType, [c.r, c.g, c.b], seed);
    const out = new Uint8ClampedArray(width * height * 4);
    const cosLon = new Float32Array(width), sinLon = new Float32Array(width);
    for (let x = 0; x < width; x++) {
        const lon = ((x + 0.5) / width) * Math.PI * 2;
        cosLon[x] = Math.cos(lon);
        sinLon[x] = Math.sin(lon);
    }
    for (let y = 0; y < height; y++) {
        const lat = Math.PI / 2 - ((y + 0.5) / height) * Math.PI;
        const cl = Math.cos(lat), sl = Math.sin(lat);
        for (let x = 0; x < width; x++) {
            const col = shade(cl * cosLon[x], sl, cl * sinLon[x]);
            const i = (y * width + x) * 4;
            out[i] = col[0] * 255;
            out[i + 1] = col[1] * 255;
            out[i + 2] = col[2] * 255;
            out[i + 3] = 255;
        }
    }
    return out;
}

/** Texture d'exoplanète déterministe (graine par planète), en cache. Carte size × size/2. */
export function makeExoPlanetTexture(visualType, baseColor, seed, size = 512) {
    const key = `${visualType}|${seed}`;
    if (planetTextureCache.has(key)) return planetTextureCache.get(key);

    const width = size, height = size / 2;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(width, height);
    image.data.set(renderExoSurface(visualType, baseColor, seed, width, height));
    ctx.putImageData(image, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    planetTextureCache.set(key, tex);
    return tex;
}
