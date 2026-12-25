import * as THREE from 'three';
import { hashString, mulberry32 } from '../utils/random';
import { fbm3 } from '../utils/noise';
import { ROUND_MOON_RADIUS_KM } from '../../lib/bodies';

// Relief et surface procéduraux des lunes sans photo : collines (fBm) et cratères à rebord,
// tirés d'une graine propre à chaque lune (même lune → même relief, partout dans l'appli).
// Tout est évalué sur la sphère unité : ni couture ni pincement aux pôles.

const CRATER_COUNT = 64;
const MAP_WIDTH = 512;
const ICE_KNEE = 0.62;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** @returns {(x: number, y: number, z: number) => number} hauteur, environ dans [-1, 1], en un point de la sphère unité */
export function makeMoonRelief(id) {
    const seed = hashString(String(id));
    const rng = mulberry32(seed);
    const craters = [];
    for (let i = 0; i < CRATER_COUNT; i++) {
        const z = rng() * 2 - 1, t = rng() * Math.PI * 2, s = Math.sqrt(1 - z * z);
        const radius = 0.035 + 0.3 * rng() ** 2.6;           // beaucoup de petits, quelques grands
        const depth = (0.45 + 0.35 * rng()) * (0.6 + radius * 1.6);
        const reach = radius * 1.45;
        craters.push({ x: s * Math.cos(t), y: z, z: s * Math.sin(t), radius, depth, cosReach: Math.cos(reach) });
    }
    return (x, y, z) => {
        let h = (fbm3(x * 2.2, y * 2.2, z * 2.2, seed, 4) - 0.5) * 1.1
            + (fbm3(x * 8, y * 8, z * 8, seed + 5, 3) - 0.5) * 0.3;
        for (let i = 0; i < CRATER_COUNT; i++) {
            const c = craters[i];
            const dot = x * c.x + y * c.y + z * c.z;
            if (dot < c.cosReach) continue;
            const d = Math.acos(dot > 1 ? 1 : dot) / c.radius;      // 0 au centre, 1 au bord
            if (d < 1) h += c.depth * (d * d - 1) * 0.7;            // cuvette
            const rim = (d - 1) / 0.2;
            h += c.depth * 0.28 * Math.exp(-rim * rim);             // rebord surélevé
        }
        return h;
    };
}

/** Amplitude de la déformation (fraction du rayon) selon le rayon moyen réel (km). */
export function reliefAmplitude(meanRadiusKm) {
    if (!(meanRadiusKm > 0) || meanRadiusKm >= ROUND_MOON_RADIUS_KM) return 0; // rondes : relief en bump seulement
    if (meanRadiusKm < 30) return 0.16;
    if (meanRadiusKm < 100) return 0.11;
    return 0.06;
}

/**
 * Cartes équirectangulaires RVBA : couleur et hauteur (niveaux de gris).
 * Ligne 0 = pôle sud (convention des DataTexture : v = 0 en bas).
 */
export function renderMoonMaps(id, baseColor, width, height) {
    const relief = makeMoonRelief(id);
    const seed = hashString(String(id));
    const base = new THREE.Color(baseColor).getRGB({}, THREE.SRGBColorSpace); // texture en sRGB
    // Glaces très claires (Daphnis, Pandore…) : luminance compressée au-delà de ICE_KNEE, sinon blanc brûlé au soleil
    const lum = 0.2126 * base.r + 0.7152 * base.g + 0.0722 * base.b;
    if (lum > ICE_KNEE) {
        const f = (ICE_KNEE + (lum - ICE_KNEE) * 0.25) / lum;
        base.r *= f; base.g *= f; base.b *= f;
    }
    const albedo = new Uint8Array(width * height * 4);
    const bump = new Uint8Array(width * height * 4);
    const cosLon = new Float32Array(width), sinLon = new Float32Array(width);
    for (let x = 0; x < width; x++) {
        const lon = ((x + 0.5) / width) * Math.PI * 2;
        cosLon[x] = Math.cos(lon);
        sinLon[x] = Math.sin(lon);
    }
    for (let row = 0; row < height; row++) {
        const lat = -Math.PI / 2 + ((row + 0.5) / height) * Math.PI;
        const cl = Math.cos(lat), sl = Math.sin(lat);
        for (let x = 0; x < width; x++) {
            // même paramétrage que SphereGeometry : x = -cos(φ)·sin θ, z = sin(φ)·sin θ
            const px = -cosLon[x] * cl, py = sl, pz = sinLon[x] * cl;
            const h = relief(px, py, pz);
            const tone = fbm3(px * 3, py * 3, pz * 3, seed + 9, 4);
            const k = clamp(0.8 + (tone - 0.5) * 0.45 + h * 0.08, 0.4, 1.1); // un peu sous la couleur de base : pas de blanc brûlé au soleil
            const i = (row * width + x) * 4;
            albedo[i] = clamp(base.r * k * 255, 0, 255);
            albedo[i + 1] = clamp(base.g * k * 255, 0, 255);
            albedo[i + 2] = clamp(base.b * k * 255, 0, 255);
            albedo[i + 3] = 255;
            const g = clamp(128 + h * 95, 0, 255);
            bump[i] = g; bump[i + 1] = g; bump[i + 2] = g; bump[i + 3] = 255;
        }
    }
    return { albedo, height: bump };
}

function dataTexture(data, width, height, srgb) {
    const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.shared = true; // en cache pour toute la session : jamais libérée avec un maillage
    tex.needsUpdate = true;
    return tex;
}

export const moonSurfaceCache = new Map();

/** Couleur (map) et relief (bump) d'une lune sans photo ; ≈ 50 ms la première fois, puis en cache. */
export function makeMoonSurfaceTextures(id, baseColor, width = MAP_WIDTH) {
    const key = `${id}|${baseColor}|${width}`;
    if (moonSurfaceCache.has(key)) return moonSurfaceCache.get(key);
    const height = width / 2;
    const maps = renderMoonMaps(id, baseColor, width, height);
    const entry = { map: dataTexture(maps.albedo, width, height, true), bump: dataTexture(maps.height, width, height, false) };
    moonSurfaceCache.set(key, entry);
    return entry;
}

/** Déplace chaque sommet le long de sa direction : r × (1 + h × amplitude). Normales recalculées. */
export function displaceMoonGeometry(geometry, id, amplitude) {
    if (!(amplitude > 0)) return;
    const relief = makeMoonRelief(id);
    const pos = geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const r = v.length();
        if (r === 0) continue;
        const h = relief(v.x / r, v.y / r, v.z / r);
        v.multiplyScalar(1 + clamp(h, -1.2, 1) * amplitude);
        pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
}
