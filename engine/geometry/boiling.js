import * as THREE from 'three';
import { SUN_BOIL_AMPLITUDE, SUN_BOIL_SPEED } from '../config';

export function primeBoilingMesh(mesh, amplitude = SUN_BOIL_AMPLITUDE) {
    const geometry = mesh?.geometry;
    const position = geometry?.attributes?.position;
    if (!geometry || !position) return;

    const basePositions = new Float32Array(position.array);
    const directions = new Float32Array(position.count * 3);
    const phases = new Float32Array(position.count);
    const weights = new Float32Array(position.count);
    const vertex = new THREE.Vector3();

    for (let i = 0; i < position.count; i++) {
        vertex.fromArray(basePositions, i * 3);
        if (vertex.lengthSq() === 0) {
            vertex.set(0, 1, 0);
        } else {
            vertex.normalize();
        }

        directions[i * 3] = vertex.x;
        directions[i * 3 + 1] = vertex.y;
        directions[i * 3 + 2] = vertex.z;

        const harmonicSeed = vertex.x * 12.7 + vertex.y * 8.3 + vertex.z * 5.9;
        phases[i] = harmonicSeed * Math.PI;
        weights[i] = 0.58 + 0.42 * Math.abs(Math.sin(harmonicSeed * 1.73));
    }

    mesh.userData.boiling = {
        amplitude,
        basePositions,
        directions,
        phases,
        weights,
    };
}

export function updateBoilingMesh(mesh, timeMs) {
    const boiling = mesh?.userData?.boiling;
    const geometry = mesh?.geometry;
    const position = geometry?.attributes?.position;
    if (!boiling || !geometry || !position) return;

    const {
        amplitude,
        basePositions,
        directions,
        phases,
        weights,
    } = boiling;

    const array = position.array;
    const time = timeMs * SUN_BOIL_SPEED;

    for (let i = 0; i < position.count; i++) {
        const idx = i * 3;
        const waveA = Math.sin(time + phases[i]);
        const waveB = Math.cos(time * 1.83 + phases[i] * 1.37);
        const waveC = Math.sin(time * 0.57 + phases[i] * 2.11);
        const displacement = amplitude * weights[i] * (waveA * 0.52 + waveB * 0.3 + waveC * 0.18);

        array[idx] = basePositions[idx] + directions[idx] * displacement;
        array[idx + 1] = basePositions[idx + 1] + directions[idx + 1] * displacement;
        array[idx + 2] = basePositions[idx + 2] + directions[idx + 2] * displacement;
    }

    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    mesh.userData.renderRadius = geometry.boundingSphere?.radius ?? mesh.userData.renderRadius;
}
