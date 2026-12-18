import * as THREE from 'three';
import { mulberry32 } from '../utils/random';
import { planetTextureCache } from './exoPlanetTexture';

export function makePlanetAtmosphere(planetRadius, hexColor) {
    const c = new THREE.Color(hexColor);
    return new THREE.Mesh(
        new THREE.SphereGeometry(planetRadius * 1.04, 28, 28),
        new THREE.MeshPhongMaterial({
            color: c,
            emissive: c,
            emissiveIntensity: 0.06,
            transparent: true,
            opacity: 0.09,
            side: THREE.BackSide,
            depthWrite: false,
        })
    );
}

export function makePlanetClouds(planetRadius, seed, size = 256) {
    const cloudKey = `clouds|${seed % 6}`;
    let cloudTex;
    if (planetTextureCache.has(cloudKey)) {
        cloudTex = planetTextureCache.get(cloudKey);
    } else {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const rng = mulberry32(seed + 0xCAFE1234);
        ctx.clearRect(0, 0, size, size);
        const numClouds = 28 + Math.floor(rng() * 22);
        for (let i = 0; i < numClouds; i++) {
            const x = rng() * size;
            const y = rng() * size;
            const r = 8 + rng() * 24;
            const alpha = 0.18 + rng() * 0.42;
            const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
            grad.addColorStop(0,   `rgba(255,255,255,${alpha.toFixed(3)})`);
            grad.addColorStop(0.5, `rgba(255,255,255,${(alpha * 0.45).toFixed(3)})`);
            grad.addColorStop(1,   'rgba(255,255,255,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
        cloudTex = new THREE.CanvasTexture(canvas);
        cloudTex.colorSpace = THREE.SRGBColorSpace;
        planetTextureCache.set(cloudKey, cloudTex);
    }
    return new THREE.Mesh(
        new THREE.SphereGeometry(planetRadius * 1.018, 28, 28),
        new THREE.MeshPhongMaterial({
            map: cloudTex,
            transparent: true,
            opacity: 0.52,
            depthWrite: false,
        })
    );
}

export function makePlanetRings(planetRadius, rings = {}) {
    const inner = planetRadius * (rings.innerScale ?? 1.11);
    const outer = planetRadius * (rings.outerScale ?? 2.32);
    const geo = new THREE.RingGeometry(inner, outer, 128);

    // Remapper les UVs pour une texture radiale (U=0 bord interne, U=1 bord externe)
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i);
        const r = Math.sqrt(x * x + y * y);
        uv.setXY(i, (r - inner) / (outer - inner), 0.5);
    }
    uv.needsUpdate = true;

    const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(rings.color ?? '#d4c088'),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: rings.opacity ?? 0.75,
        depthWrite: false,
    });
    if (rings.texturePath) {
        mat.blending = THREE.AdditiveBlending;
    }
    const ring = new THREE.Mesh(geo, mat);
    ring.userData.baseOpacity = rings.opacity ?? 0.75;
    // Les anneaux sont dans le plan équatorial de la planète.
    ring.rotation.x = Math.PI / 2;
    return ring;
}
