import * as THREE from 'three';

// Textures dessinées sur canvas pour la vue de la Voie lactée.
export const GALAXY_PLANE_RADIUS = 170;

/** Masque circulaire qui fond les bords de l'image de la galaxie. */
export function makeGalaxyMaskTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(256, 256, 155, 256, 256, 256);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.90, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    return new THREE.CanvasTexture(canvas);
}

/**
 * Annotations : cercles de distance, longitudes galactiques et marqueur du Soleil.
 * @param {{x:number, z:number}|null} sunPoint position du Soleil sur le disque (null = pas de marqueur)
 */
export function makeGalaxyAnnotationTexture(sunPoint) {
    const ANN = 2048;
    const SCALE = ANN / (GALAXY_PLANE_RADIUS * 2);
    const CX = ANN / 2, CY = ANN / 2;
    const lyToU = (ly) => ly * GALAXY_PLANE_RADIUS / 75000;
    const fontBase = 'system-ui, sans-serif';

    const canvas = document.createElement('canvas');
    canvas.width = ANN; canvas.height = ANN;
    const ctx = canvas.getContext('2d');

    const lyRings = [15000, 30000, 45000, 60000, 75000];
    ctx.setLineDash([5, 12]);
    lyRings.forEach((ly, i) => {
        const r = lyToU(ly) * SCALE;
        ctx.strokeStyle = `rgba(140, 190, 255, ${i < 4 ? 0.20 : 0.12})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(CX, CY, r, 0, Math.PI * 2);
        ctx.stroke();
    });

    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(140, 190, 255, 0.09)';
    for (let L = 0; L < 360; L += 30) {
        const Lr = L * Math.PI / 180;
        const r1 = lyToU(8000) * SCALE, r2 = lyToU(72000) * SCALE;
        ctx.beginPath();
        ctx.moveTo(CX - r1 * Math.sin(Lr), CY - r1 * Math.cos(Lr));
        ctx.lineTo(CX - r2 * Math.sin(Lr), CY - r2 * Math.cos(Lr));
        ctx.stroke();
    }
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let L = 0; L < 360; L += 30) {
        const Lr = L * Math.PI / 180;
        const rd = lyToU(79000) * SCALE;
        ctx.font = `bold 30px ${fontBase}`;
        ctx.fillStyle = 'rgba(180, 215, 255, 0.72)';
        ctx.fillText(`${L}°`, CX - rd * Math.sin(Lr), CY - rd * Math.cos(Lr));
    }

    ctx.font = `22px ${fontBase}`;
    ctx.fillStyle = 'rgba(180, 215, 255, 0.50)';
    ctx.fillText('Galactic Longitude', CX, CY - lyToU(84000) * SCALE);

    ctx.textAlign = 'left';
    ctx.font = `20px ${fontBase}`;
    ctx.fillStyle = 'rgba(140, 190, 255, 0.45)';
    lyRings.forEach((ly) => {
        const Lr2 = 3 * Math.PI / 180;
        const r2 = lyToU(ly) * SCALE;
        ctx.fillText(`${ly / 1000}k ly`, CX - r2 * Math.sin(Lr2) + 6, CY - r2 * Math.cos(Lr2));
    });

    if (sunPoint) {
        const sCx = CX + sunPoint.x * SCALE;
        const sCy = CY + sunPoint.z * SCALE;
        ctx.beginPath();
        ctx.arc(sCx, sCy, 7, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,245,160,0.92)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,245,160,0.45)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.font = `bold 22px ${fontBase}`;
        ctx.fillStyle = 'rgba(255,250,190,0.88)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('Sun', sCx, sCy + 13);
    }

    return new THREE.CanvasTexture(canvas);
}

/** Fondu radial noir autour du disque galactique. */
export function makeGalaxyEdgeVignetteTexture() {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.5);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1.0, 'rgba(0,0,0,1)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
}
