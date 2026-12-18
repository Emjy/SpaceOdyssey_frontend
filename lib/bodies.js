// Lecture des dimensions des corps célestes (partagé moteur 3D + catalogue).
import * as THREE from 'three';

export function parseBodyDimensions(dimension) {
    if (typeof dimension !== 'string') return null;

    const values = dimension
        .match(/-?\d+(?:[.,]\d+)?/g)
        ?.map((value) => Number.parseFloat(value.replace(',', '.')))
        .filter((value) => Number.isFinite(value) && value > 0);

    if (!values || values.length < 3) return null;
    return values.slice(0, 3);
}

export function normalizeStretch(x = 1, y = 1, z = 1) {
    return {
        x: THREE.MathUtils.clamp(x, 0.9, 1.1),
        y: THREE.MathUtils.clamp(y, 0.9, 1.1),
        z: THREE.MathUtils.clamp(z, 0.9, 1.1),
    };
}

export function getMoonStretch(moonBody) {
    const parsedDimensions = parseBodyDimensions(moonBody?.dimension);
    const meanRadius = moonBody?.meanRadius;
    if (Number.isFinite(meanRadius) && meanRadius >= 300) return null;
    const dampFactor = !Number.isFinite(meanRadius) ? 0.55 : meanRadius > 650 ? 0.28 : meanRadius > 350 ? 0.4 : 0.6;
    if (parsedDimensions) {
        const [x, y, z] = parsedDimensions;
        const avg = (x + y + z) / 3;
        if (avg > 0) {
            return normalizeStretch(
                1 + ((x / avg) - 1) * dampFactor,
                1 + ((y / avg) - 1) * dampFactor,
                1 + ((z / avg) - 1) * dampFactor
            );
        }
    }

    const equaRadius = moonBody?.equaRadius;
    const polarRadius = moonBody?.polarRadius;
    if (Number.isFinite(meanRadius) && meanRadius > 0) {
        const equatorialRatio = Number.isFinite(equaRadius) && equaRadius > 0 ? equaRadius / meanRadius : 1;
        const polarRatio = Number.isFinite(polarRadius) && polarRadius > 0 ? polarRadius / meanRadius : 1;
        return normalizeStretch(
            1 + (equatorialRatio - 1) * dampFactor,
            1 + (polarRatio - 1) * dampFactor,
            1 + (equatorialRatio - 1) * dampFactor
        );
    }

    return null;
}
