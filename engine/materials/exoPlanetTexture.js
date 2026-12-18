import * as THREE from 'three';
import { mulberry32 } from '../utils/random';

export const planetTextureCache = new Map();

export function makeExoPlanetTexture(visualType, baseColor, seed, size = 256) {
    const key = `${visualType}|${seed}`;
    if (planetTextureCache.has(key)) return planetTextureCache.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const rng = mulberry32(seed);

    const c = new THREE.Color(baseColor);
    const toRgba = (col, a) =>
        `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${a.toFixed(3)})`;
    const shifted = (factor) => {
        const nc = c.clone();
        nc.r = Math.min(1, nc.r * factor);
        nc.g = Math.min(1, nc.g * factor);
        nc.b = Math.min(1, nc.b * factor);
        return nc;
    };

    // Fond de base
    ctx.fillStyle = toRgba(c, 1);
    ctx.fillRect(0, 0, size, size);

    if (visualType === 'gas-giant') {
        // Bandes horizontales turbulentes (style Jupiter/Saturne)
        const numBands = 9 + Math.floor(rng() * 7);
        for (let b = 0; b < numBands; b++) {
            const yFrac = b / numBands;
            const bandH = (size / numBands) * (0.65 + rng() * 0.7);
            const col   = shifted(0.72 + rng() * 0.58);
            const amp   = 4 + rng() * 10;
            const freq  = 2 + rng() * 5;
            const phase = rng() * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(0, yFrac * size);
            for (let x = 0; x <= size; x += 2) {
                ctx.lineTo(x, yFrac * size + Math.sin((x / size) * freq * Math.PI * 2 + phase) * amp);
            }
            for (let x = size; x >= 0; x -= 2) {
                ctx.lineTo(x, yFrac * size + bandH + Math.sin((x / size) * freq * Math.PI * 2 + phase + 0.5) * amp);
            }
            ctx.closePath();
            ctx.fillStyle = toRgba(col, 0.45 + rng() * 0.35);
            ctx.fill();
        }
        // Grande tache ovale (si présente)
        if (rng() > 0.35) {
            const sx = rng() * size;
            const sy = (0.25 + rng() * 0.5) * size;
            const rx = 14 + rng() * 26;
            const ry = rx * (0.35 + rng() * 0.35);
            const spotCol = shifted(rng() > 0.5 ? 0.5 : 1.55);
            const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, rx);
            grad.addColorStop(0,   toRgba(spotCol, 0.7));
            grad.addColorStop(0.6, toRgba(spotCol, 0.35));
            grad.addColorStop(1,   'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    if (visualType === 'lava-world') {
        // Réseau de fissures lumineuses récursif
        const drawCrack = (x, y, angle, length, depth) => {
            if (depth <= 0 || length < 3) return;
            const ex = x + Math.cos(angle) * length;
            const ey = y + Math.sin(angle) * length;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(ex, ey);
            ctx.strokeStyle = `rgba(255,${80 + depth * 20},0,${0.45 + depth * 0.12})`;
            ctx.lineWidth = Math.max(0.4, depth * 0.7);
            ctx.stroke();
            // Lueur externe
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(ex, ey);
            ctx.strokeStyle = `rgba(255,60,0,${0.08 * depth})`;
            ctx.lineWidth = depth * 3;
            ctx.stroke();
            const branches = 1 + Math.floor(rng() * 2);
            for (let i = 0; i < branches; i++) {
                drawCrack(ex, ey, angle + (rng() - 0.5) * 1.3, length * (0.45 + rng() * 0.38), depth - 1);
            }
        };
        const numCracks = 4 + Math.floor(rng() * 6);
        for (let i = 0; i < numCracks; i++) {
            drawCrack(rng() * size, rng() * size, rng() * Math.PI * 2, 22 + rng() * 42, 4);
        }
        // Lacs de lave
        const numPools = 2 + Math.floor(rng() * 5);
        for (let i = 0; i < numPools; i++) {
            const px = rng() * size;
            const py = rng() * size;
            const pr = 2 + rng() * 9;
            const grad = ctx.createRadialGradient(px, py, 0, px, py, pr);
            grad.addColorStop(0,   'rgba(255,200,60,0.95)');
            grad.addColorStop(0.4, 'rgba(255,80,0,0.65)');
            grad.addColorStop(1,   'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    if (visualType === 'ice-world') {
        // Fond glacé légèrement voilé
        ctx.fillStyle = 'rgba(210,235,255,0.25)';
        ctx.fillRect(0, 0, size, size);
        // Craquelures de glace (ridges bleutés)
        const iceBlue = new THREE.Color('#4488bb');
        const numRidges = 14 + Math.floor(rng() * 16);
        for (let i = 0; i < numRidges; i++) {
            const x1 = rng() * size, y1 = rng() * size;
            const x2 = rng() * size, y2 = rng() * size;
            const cpx = (x1 + x2) / 2 + (rng() - 0.5) * 50;
            const cpy = (y1 + y2) / 2 + (rng() - 0.5) * 50;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.quadraticCurveTo(cpx, cpy, x2, y2);
            ctx.strokeStyle = toRgba(iceBlue, 0.08 + rng() * 0.18);
            ctx.lineWidth = 0.5 + rng() * 2;
            ctx.stroke();
        }
        // Taches glacées variées
        for (let i = 0; i < 35; i++) {
            const x = rng() * size, y = rng() * size;
            const r = 6 + rng() * 28;
            const col = shifted(rng() > 0.5 ? 1.18 : 0.88);
            const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
            grad.addColorStop(0, toRgba(col, 0.22));
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    if (visualType === 'temperate') {
        // Continents avec variation de relief
        const landColor = new THREE.Color('#4a7830');
        const desertColor = new THREE.Color('#c8a060');
        const numContinents = 2 + Math.floor(rng() * 4);
        for (let cont = 0; cont < numContinents; cont++) {
            const cx = rng() * size;
            const cy = rng() * size;
            const nPts = 7 + Math.floor(rng() * 6);
            const baseR = 18 + rng() * 48;
            const isDesert = rng() > 0.7;
            const col = isDesert ? desertColor : landColor;
            ctx.beginPath();
            for (let pi = 0; pi <= nPts; pi++) {
                const angle = (pi / nPts) * Math.PI * 2;
                const r = baseR * (0.45 + rng() * 0.75);
                const x = cx + Math.cos(angle) * r;
                const y = cy + Math.sin(angle) * r;
                pi === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
            }
            ctx.closePath();
            ctx.fillStyle = toRgba(col, 0.88);
            ctx.fill();
            // Relief intérieur
            for (let h = 0; h < 3; h++) {
                const hx = cx + (rng() - 0.5) * baseR * 0.55;
                const hy = cy + (rng() - 0.5) * baseR * 0.55;
                const hr = baseR * (0.18 + rng() * 0.28);
                const highlightCol = new THREE.Color(isDesert ? '#e8c080' : '#6a9845');
                const hGrad = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr);
                hGrad.addColorStop(0, toRgba(highlightCol, 0.42));
                hGrad.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = hGrad;
                ctx.beginPath();
                ctx.arc(hx, hy, hr, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        // Calottes polaires (haut/bas de la texture = pôles)
        const icePole = new THREE.Color('#e8f4ff');
        [[0, 1], [size, -1]].forEach(([yEdge, dir]) => {
            const poleH = 14 + rng() * 22;
            const grad = ctx.createLinearGradient(0, yEdge, 0, yEdge + dir * poleH);
            grad.addColorStop(0, toRgba(icePole, 0.85));
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, dir > 0 ? 0 : size - poleH, size, poleH);
        });
    }

    if (visualType === 'rocky') {
        // Cratères d'impact
        const numCraters = 6 + Math.floor(rng() * 14);
        for (let i = 0; i < numCraters; i++) {
            const cx = rng() * size;
            const cy = rng() * size;
            const cr = 3 + rng() * 22;
            // Anneau lumineux (bordure)
            const rimGrad = ctx.createRadialGradient(cx, cy, cr * 0.72, cx, cy, cr * 1.12);
            rimGrad.addColorStop(0,   toRgba(shifted(1.18), 0.55));
            rimGrad.addColorStop(1,   'rgba(0,0,0,0)');
            ctx.fillStyle = rimGrad;
            ctx.beginPath();
            ctx.arc(cx, cy, cr * 1.12, 0, Math.PI * 2);
            ctx.fill();
            // Creux sombre
            const depthGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr * 0.9);
            depthGrad.addColorStop(0,   toRgba(shifted(0.55), 0.72));
            depthGrad.addColorStop(0.7, toRgba(shifted(0.72), 0.45));
            depthGrad.addColorStop(1,   'rgba(0,0,0,0)');
            ctx.fillStyle = depthGrad;
            ctx.beginPath();
            ctx.arc(cx, cy, cr * 0.9, 0, Math.PI * 2);
            ctx.fill();
        }
        // Variations de surface (régions géologiques)
        for (let i = 0; i < 18; i++) {
            const x = rng() * size, y = rng() * size;
            const r = 6 + rng() * 18;
            const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
            grad.addColorStop(0, toRgba(shifted(0.82 + rng() * 0.36), 0.22));
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Assombrissement au limbe (toutes planètes)
    const half = size / 2;
    const lGrad = ctx.createRadialGradient(half, half, half * 0.22, half, half, half * 0.99);
    lGrad.addColorStop(0,    'rgba(0,0,0,0)');
    lGrad.addColorStop(0.65, 'rgba(0,0,0,0.05)');
    lGrad.addColorStop(0.88, 'rgba(0,0,0,0.28)');
    lGrad.addColorStop(1.0,  'rgba(0,0,0,0.62)');
    ctx.fillStyle = lGrad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    planetTextureCache.set(key, tex);
    return tex;
}
