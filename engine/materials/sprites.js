import * as THREE from 'three';

export function makeStarSpriteTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.16, 'rgba(255,246,228,0.96)');
    gradient.addColorStop(0.4, 'rgba(255,220,170,0.42)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

export function makeExternalGalaxyVignette(aspect = 1) {
    const SIZE = 512;
    const cx = SIZE / 2, cy = SIZE / 2;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE; canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, SIZE, SIZE);
    // Ellipse dans le canvas qui apparaît comme un cercle sur le plan aspect:1.
    // scale(1/aspect, 1) compresse l'axe X : un cercle pré-transform devient
    // une ellipse (R/aspect × R) dans le canvas → cercle parfait en world space.
    const R = SIZE * 0.47;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1 / aspect, 1);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    grad.addColorStop(0,    'rgba(255,255,255,1)');
    grad.addColorStop(0.32, 'rgba(255,255,255,1)');
    grad.addColorStop(0.64, 'rgba(255,255,255,0.30)');
    grad.addColorStop(0.80, 'rgba(255,255,255,0.04)');
    grad.addColorStop(1,    'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-cx * aspect, -cy, SIZE * aspect, SIZE);
    ctx.restore();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, SIZE, SIZE);
    return new THREE.CanvasTexture(canvas);
}

export function computeGalaxyPlaneSize(camera) {
    const GALAXY_CAM_Y = 220;
    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const h = 2 * GALAXY_CAM_Y * Math.tan(vFovRad / 2);
    return { w: h * camera.aspect, h };
}

export function makeSelectionRingTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const cx = size / 2;
    const cy = size / 2;
    const R = size / 2 - 2;

    // Soft disc fill
    const fill = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
    fill.addColorStop(0, 'rgba(255,255,255,0)');
    fill.addColorStop(1, 'rgba(255,255,255,0.18)');
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    // Bright ring at the edge
    const ring = ctx.createRadialGradient(cx, cy, R * 0.76, cx, cy, R);
    ring.addColorStop(0, 'rgba(255,255,255,0)');
    ring.addColorStop(0.42, 'rgba(255,255,255,0.88)');
    ring.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
