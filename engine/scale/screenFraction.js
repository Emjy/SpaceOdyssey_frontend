import * as THREE from 'three';
import { TARGET_SCREEN_FRACTION } from '../config';

export function getObjectRenderRadius(mesh) {
    return mesh?.userData?.renderRadius
        ?? mesh?.geometry?.boundingSphere?.radius
        ?? mesh?.geometry?.parameters?.radius
        ?? null;
}

export function getDistanceForScreenFraction(radius, camera, screenFraction = TARGET_SCREEN_FRACTION) {
    if (!camera || !Number.isFinite(radius) || radius <= 0) return 0.35;

    const verticalFov = THREE.MathUtils.degToRad(camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
    const limitingFov = Math.min(verticalFov, horizontalFov);
    const clampedFraction = THREE.MathUtils.clamp(screenFraction, 0.05, 0.95);
    const distance = radius / (clampedFraction * Math.tan(limitingFov / 2));

    return Math.max(distance, radius * 2);
}
