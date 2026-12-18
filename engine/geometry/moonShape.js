import * as THREE from 'three';
import { IRREGULAR_MOON_SHAPES } from '../config';
import { getMoonStretch } from '../../lib/bodies';
import { makeSphere } from './primitives';

export function applyMoonStretch(geometry, stretch) {
    if (!stretch) return;

    const position = geometry.attributes.position;
    const vertex = new THREE.Vector3();

    for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i);
        vertex.set(
            vertex.x * stretch.x,
            vertex.y * stretch.y,
            vertex.z * stretch.z
        );
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }

    position.needsUpdate = true;
}

export function deformMoonGeometry(geometry, { seed, amplitude }) {
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const vertex = new THREE.Vector3();
    const direction = new THREE.Vector3();

    for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i);
        direction.fromBufferAttribute(normal, i);

        const waviness =
            Math.sin((direction.x + seed) * 4.7) * 0.5 +
            Math.cos((direction.y - seed * 0.7) * 5.9) * 0.3 +
            Math.sin((direction.z + seed * 1.3) * 7.1) * 0.2;
        const displacement = 1 + waviness * amplitude;

        vertex.multiplyScalar(displacement);
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }

    position.needsUpdate = true;
    geometry.computeVertexNormals();
}

export function getMoonColor(moonBody) {
    const density = moonBody?.density;
    const avgTemp = moonBody?.avgTemp;

    let r = 0.69, g = 0.65, b = 0.62;
    let er = 0.04, eg = 0.04, eb = 0.04;

    if (Number.isFinite(density) && density > 0) {
        if (density < 1.3) {
            // Lune glacée (Enceladus, Mimas) : blanc-bleu
            r = 0.80; g = 0.88; b = 0.95;
            er = 0.05; eg = 0.07; eb = 0.10;
        } else if (density < 1.8) {
            // Glace/roche mixte (Titan, Rhea, Callisto) : gris-bleuté
            r = 0.65; g = 0.68; b = 0.72;
            er = 0.04; eg = 0.04; eb = 0.05;
        } else if (density < 2.5) {
            // Rocheuse (Ganymede, Triton) : gris moyen
            r = 0.58; g = 0.55; b = 0.52;
            er = 0.04; eg = 0.03; eb = 0.03;
        } else if (density < 3.5) {
            // Silicate dense (Luna, Europa) : gris-beige
            r = 0.60; g = 0.58; b = 0.55;
            er = 0.05; eg = 0.04; eb = 0.03;
        } else {
            // Très dense (métallique) : gris sombre
            r = 0.50; g = 0.47; b = 0.43;
            er = 0.04; eg = 0.03; eb = 0.02;
        }
    }

    if (Number.isFinite(avgTemp) && avgTemp > 0) {
        if (avgTemp < 100) {
            r -= 0.06; b += 0.06;
        } else if (avgTemp > 240) {
            r += 0.05; g += 0.02; b -= 0.05;
        }
    }

    const clamp = v => Math.max(0, Math.min(1, v));
    const toHex = (rv, gv, bv) => {
        const ri = Math.round(clamp(rv) * 255);
        const gi = Math.round(clamp(gv) * 255);
        const bi = Math.round(clamp(bv) * 255);
        return `#${ri.toString(16).padStart(2, '0')}${gi.toString(16).padStart(2, '0')}${bi.toString(16).padStart(2, '0')}`;
    };

    return { color: toHex(r, g, b), emissive: toHex(er, eg, eb) };
}

export function makeMoonMesh(moonId, moonBody, radius, color, emissive, segments = 24) {
    const mesh = makeSphere(radius, color, emissive, segments);
    const stretch = getMoonStretch(moonBody);
    const shapePreset = IRREGULAR_MOON_SHAPES[moonId];

    applyMoonStretch(mesh.geometry, stretch);

    if (shapePreset) {
        deformMoonGeometry(mesh.geometry, shapePreset);
    } else if (stretch) {
        mesh.geometry.computeVertexNormals();
    }

    mesh.geometry.computeBoundingSphere();
    mesh.userData.renderRadius = mesh.geometry.boundingSphere?.radius ?? radius;
    return mesh;
}
