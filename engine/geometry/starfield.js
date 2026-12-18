import * as THREE from 'three';
import { random } from '../../lib/testMode';

const STAR_COUNT = 10000;

/** Fond d'étoiles fixe (cube de 900 unités), légères variations de teinte. */
export function makeStarfield(starSprite) {
    const positions = new Float32Array(STAR_COUNT * 3);
    const colors = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
        positions[i * 3] = (random() - 0.5) * 900;
        positions[i * 3 + 1] = (random() - 0.5) * 900;
        positions[i * 3 + 2] = (random() - 0.5) * 900;
        const tint = random();
        if (tint < 0.5) {
            colors[i * 3] = 1; colors[i * 3 + 1] = 1; colors[i * 3 + 2] = 1;
        } else if (tint < 0.75) {
            colors[i * 3] = 0.88; colors[i * 3 + 1] = 0.93; colors[i * 3 + 2] = 1;
        } else {
            colors[i * 3] = 1; colors[i * 3 + 1] = 0.97; colors[i * 3 + 2] = 0.88;
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return new THREE.Points(geo, new THREE.PointsMaterial({
        map: starSprite,
        vertexColors: true,
        size: 0.30,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        alphaTest: 0.02,
    }));
}
