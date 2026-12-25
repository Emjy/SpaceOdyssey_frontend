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

/**
 * Sagittarius A* : anneau orangé strié autour d'une ombre centrale, dans l'esprit de l'image
 * en lumière polarisée de l'Event Horizon Telescope (dessin, pas l'image elle-même).
 */
export function makeBlackHoleTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const c = size / 2, R = size / 2;

    // halo rouge sombre, puis ombre centrale
    const halo = ctx.createRadialGradient(c, c, R * 0.1, c, c, R);
    halo.addColorStop(0, 'rgba(10,0,0,0.96)');
    halo.addColorStop(0.2, 'rgba(40,4,0,0.94)');
    halo.addColorStop(0.42, 'rgba(190,60,0,0.9)');
    halo.addColorStop(0.62, 'rgba(120,24,0,0.6)');
    halo.addColorStop(1, 'rgba(60,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);

    // stries en spirale, plus lumineuses d'un côté
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < 520; i++) {
        const a0 = rnd() * Math.PI * 2;
        const r0 = R * (0.3 + rnd() * 0.34);
        const bright = 0.25 + 0.75 * Math.max(0, Math.cos(a0 + 0.9)) ** 1.5; // côté lumineux
        const peak = Math.exp(-(((r0 / R - 0.46) / 0.13) ** 2));
        ctx.strokeStyle = `rgba(255,${Math.round(150 + 90 * rnd() * bright)},${Math.round(40 + 120 * bright * rnd())},${(0.05 + 0.2 * bright * peak).toFixed(3)})`;
        ctx.lineWidth = 0.6 + rnd() * 1.3;
        ctx.beginPath();
        const sweep = 0.5 + rnd() * 0.6;
        for (let k = 0; k <= 12; k++) {
            const t = k / 12;
            const a = a0 + t * sweep, r = r0 * (1 + 0.22 * t); // la strie s'ouvre vers l'extérieur
            const x = c + Math.cos(a) * r, y = c + Math.sin(a) * r * 0.86;
            if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
