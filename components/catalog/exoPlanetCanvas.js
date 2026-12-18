import { mulberry32 } from '../../engine/utils/random';

// ── Génération de texture canvas (même algo que la vue orbitale) ──────────

export function hexToRgbObj(hex) {
    if (!hex || hex.length < 7) return { r: 0.5, g: 0.5, b: 0.5 };
    return {
        r: parseInt(hex.slice(1, 3), 16) / 255,
        g: parseInt(hex.slice(3, 5), 16) / 255,
        b: parseInt(hex.slice(5, 7), 16) / 255,
    };
}

export function _rgba(col, a) {
    return `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${a.toFixed(3)})`;
}

export function _shift(col, factor) {
    return { r: Math.min(1, col.r * factor), g: Math.min(1, col.g * factor), b: Math.min(1, col.b * factor) };
}

export function drawExoPlanetCanvas(ctx, visualType, baseColor, seed, size) {
    const rng = mulberry32(seed);
    const c = hexToRgbObj(baseColor);
    const shifted = (f) => _shift(c, f);
    const addSoftBlob = (x, y, r, col, alpha = 0.18) => {
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, _rgba(col, alpha));
        grad.addColorStop(0.55, _rgba(col, alpha * 0.45));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    };

    ctx.fillStyle = _rgba(c, 1);
    ctx.fillRect(0, 0, size, size);

    if (visualType === 'gas-giant') {
        const numBands = 9 + Math.floor(rng() * 7);
        for (let b = 0; b < numBands; b++) {
            const yFrac = b / numBands;
            const bandH = (size / numBands) * (0.65 + rng() * 0.7);
            const col   = shifted(0.72 + rng() * 0.58);
            const amp   = 5 + rng() * 12;
            const freq  = 1.5 + rng() * 4.5;
            const phase = rng() * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(0, yFrac * size);
            for (let x = 0; x <= size; x += 2) {
                const drift = Math.sin((x / size) * freq * Math.PI * 2 + phase) * amp;
                const wobble = Math.sin((x / size) * (freq * 0.45) * Math.PI * 2 + phase * 0.7) * (amp * 0.45);
                ctx.lineTo(x, yFrac * size + drift + wobble);
            }
            for (let x = size; x >= 0; x -= 2) {
                const drift = Math.sin((x / size) * freq * Math.PI * 2 + phase + 0.5) * amp;
                const wobble = Math.sin((x / size) * (freq * 0.45) * Math.PI * 2 + phase * 0.9) * (amp * 0.45);
                ctx.lineTo(x, yFrac * size + bandH + drift + wobble);
            }
            ctx.closePath();
            ctx.fillStyle = _rgba(col, 0.45 + rng() * 0.35);
            ctx.fill();
        }
        for (let i = 0; i < 14; i++) {
            addSoftBlob(
                rng() * size,
                (0.12 + rng() * 0.76) * size,
                10 + rng() * 34,
                shifted(0.8 + rng() * 0.5),
                0.08 + rng() * 0.12
            );
        }
        if (rng() > 0.35) {
            const sx = rng() * size, sy = (0.25 + rng() * 0.5) * size;
            const rx = 14 + rng() * 26, ry = rx * (0.35 + rng() * 0.35);
            const spotCol = shifted(rng() > 0.5 ? 0.5 : 1.55);
            const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, rx);
            grad.addColorStop(0, _rgba(spotCol, 0.7));
            grad.addColorStop(0.6, _rgba(spotCol, 0.35));
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath(); ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        }
        for (let i = 0; i < 18; i++) {
            const y = rng() * size;
            const h = 4 + rng() * 18;
            const alpha = 0.03 + rng() * 0.06;
            const tone = shifted(0.78 + rng() * 0.5);
            const grad = ctx.createLinearGradient(0, y, 0, y + h);
            grad.addColorStop(0, 'rgba(0,0,0,0)');
            grad.addColorStop(0.5, _rgba(tone, alpha));
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, y, size, h);
        }
    }

    if (visualType === 'lava-world') {
        const drawCrack = (x, y, angle, length, depth) => {
            if (depth <= 0 || length < 3) return;
            const ex = x + Math.cos(angle) * length, ey = y + Math.sin(angle) * length;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey);
            ctx.strokeStyle = `rgba(255,${80 + depth * 20},0,${0.45 + depth * 0.12})`;
            ctx.lineWidth = Math.max(0.4, depth * 0.7); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey);
            ctx.strokeStyle = `rgba(255,60,0,${0.08 * depth})`;
            ctx.lineWidth = depth * 3; ctx.stroke();
            const branches = 1 + Math.floor(rng() * 2);
            for (let i = 0; i < branches; i++)
                drawCrack(ex, ey, angle + (rng() - 0.5) * 1.3, length * (0.45 + rng() * 0.38), depth - 1);
        };
        for (let i = 0; i < 4 + Math.floor(rng() * 6); i++)
            drawCrack(rng() * size, rng() * size, rng() * Math.PI * 2, 22 + rng() * 42, 4);
        for (let i = 0; i < 2 + Math.floor(rng() * 5); i++) {
            const px = rng() * size, py = rng() * size, pr = 2 + rng() * 9;
            const grad = ctx.createRadialGradient(px, py, 0, px, py, pr);
            grad.addColorStop(0, 'rgba(255,200,60,0.95)');
            grad.addColorStop(0.4, 'rgba(255,80,0,0.65)');
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
        }
    }

    if (visualType === 'ice-world') {
        ctx.fillStyle = 'rgba(210,235,255,0.25)'; ctx.fillRect(0, 0, size, size);
        const iceBlue = hexToRgbObj('#4488bb');
        for (let i = 0; i < 14 + Math.floor(rng() * 16); i++) {
            const x1 = rng() * size, y1 = rng() * size, x2 = rng() * size, y2 = rng() * size;
            const cpx = (x1 + x2) / 2 + (rng() - 0.5) * 50, cpy = (y1 + y2) / 2 + (rng() - 0.5) * 50;
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cpx, cpy, x2, y2);
            ctx.strokeStyle = _rgba(iceBlue, 0.08 + rng() * 0.18);
            ctx.lineWidth = 0.5 + rng() * 2; ctx.stroke();
        }
        for (let i = 0; i < 35; i++) {
            const x = rng() * size, y = rng() * size, r = 6 + rng() * 28;
            const col = _shift(c, rng() > 0.5 ? 1.18 : 0.88);
            const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
            grad.addColorStop(0, _rgba(col, 0.22)); grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
    }

    if (visualType === 'temperate') {
        const landColor   = hexToRgbObj('#4a7830');
        const desertColor = hexToRgbObj('#c8a060');
        const drawOrganicLandmass = (cx, cy, baseR, col, isDesert) => {
            const nPts = 10 + Math.floor(rng() * 8);
            const points = [];
            for (let pi = 0; pi < nPts; pi++) {
                const angle = (pi / nPts) * Math.PI * 2;
                const longWave = 0.86 + Math.sin(angle * (1.2 + rng() * 0.5) + rng() * Math.PI * 2) * 0.12;
                const midWave = 1 + Math.sin(angle * (2.2 + rng() * 1.4) + rng() * Math.PI * 2) * 0.16;
                const noise = 0.78 + rng() * 0.48;
                const r = baseR * longWave * midWave * noise;
                points.push({
                    x: cx + Math.cos(angle) * r,
                    y: cy + Math.sin(angle) * r,
                });
            }

            ctx.beginPath();
            for (let i = 0; i < points.length; i++) {
                const prev = points[(i - 1 + points.length) % points.length];
                const curr = points[i];
                const next = points[(i + 1) % points.length];
                const cp1x = curr.x + (next.x - prev.x) * 0.16;
                const cp1y = curr.y + (next.y - prev.y) * 0.16;
                const midX = (curr.x + next.x) / 2;
                const midY = (curr.y + next.y) / 2;
                if (i === 0) ctx.moveTo(midX, midY);
                ctx.quadraticCurveTo(cp1x, cp1y, midX, midY);
            }
            ctx.closePath();
            ctx.fillStyle = _rgba(col, 0.92);
            ctx.fill();

            ctx.save();
            ctx.clip();
            for (let i = 0; i < 8; i++) {
                const rx = cx + (rng() - 0.5) * baseR * 1.1;
                const ry = cy + (rng() - 0.5) * baseR * 1.1;
                const rr = baseR * (0.16 + rng() * 0.22);
                addSoftBlob(
                    rx,
                    ry,
                    rr,
                    hexToRgbObj(isDesert ? '#efd39a' : '#6ea24b'),
                    0.09 + rng() * 0.08
                );
            }
            ctx.restore();

            ctx.strokeStyle = _rgba(hexToRgbObj(isDesert ? '#efd8aa' : '#8fcf7a'), 0.16);
            ctx.lineWidth = Math.max(1.2, baseR * 0.045);
            ctx.stroke();

            for (let i = 0; i < 4; i++) {
                const coastX = cx + (rng() - 0.5) * baseR * 1.5;
                const coastY = cy + (rng() - 0.5) * baseR * 1.5;
                addSoftBlob(
                    coastX,
                    coastY,
                    baseR * (0.14 + rng() * 0.12),
                    hexToRgbObj('#d9eef7'),
                    0.035 + rng() * 0.025
                );
            }
        };

        for (let cont = 0; cont < 2 + Math.floor(rng() * 4); cont++) {
            const cx = rng() * size, cy = rng() * size;
            const baseR = 18 + rng() * 48;
            const isDesert = rng() > 0.7;
            const col = isDesert ? desertColor : landColor;
            drawOrganicLandmass(cx, cy, baseR, col, isDesert);
        }
        for (let i = 0; i < 10; i++) {
            addSoftBlob(
                rng() * size,
                rng() * size,
                12 + rng() * 26,
                hexToRgbObj('#d9eef7'),
                0.06 + rng() * 0.08
            );
        }
        const icePole = hexToRgbObj('#e8f4ff');
        [[0, 1], [size, -1]].forEach(([yEdge, dir]) => {
            const poleH = 14 + rng() * 22;
            const grad = ctx.createLinearGradient(0, yEdge, 0, yEdge + dir * poleH);
            grad.addColorStop(0, _rgba(icePole, 0.85)); grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, dir > 0 ? 0 : size - poleH, size, poleH);
        });
        for (let i = 0; i < 14; i++) {
            const cx = rng() * size;
            const cy = rng() * size;
            const rx = 10 + rng() * 34;
            const ry = rx * (0.28 + rng() * 0.35);
            const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
            grad.addColorStop(0, 'rgba(255,255,255,0.10)');
            grad.addColorStop(0.45, 'rgba(255,255,255,0.05)');
            grad.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate((rng() - 0.5) * 1.2);
            ctx.scale(1, ry / rx);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, rx, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    if (visualType === 'rocky') {
        for (let i = 0; i < 6 + Math.floor(rng() * 14); i++) {
            const cx = rng() * size, cy = rng() * size, cr = 3 + rng() * 22;
            const rimGrad = ctx.createRadialGradient(cx, cy, cr * 0.72, cx, cy, cr * 1.12);
            rimGrad.addColorStop(0, _rgba(shifted(1.18), 0.55)); rimGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = rimGrad; ctx.beginPath(); ctx.arc(cx, cy, cr * 1.12, 0, Math.PI * 2); ctx.fill();
            const dGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr * 0.9);
            dGrad.addColorStop(0, _rgba(shifted(0.55), 0.72));
            dGrad.addColorStop(0.7, _rgba(shifted(0.72), 0.45));
            dGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = dGrad; ctx.beginPath(); ctx.arc(cx, cy, cr * 0.9, 0, Math.PI * 2); ctx.fill();
        }
        for (let i = 0; i < 18; i++) {
            const x = rng() * size, y = rng() * size, r = 6 + rng() * 18;
            const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
            grad.addColorStop(0, _rgba(shifted(0.82 + rng() * 0.36), 0.22)); grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        for (let i = 0; i < 12; i++) {
            const x = rng() * size;
            const y = rng() * size;
            const r = 10 + rng() * 30;
            const tone = shifted(0.65 + rng() * 0.55);
            addSoftBlob(x, y, r, tone, 0.06 + rng() * 0.08);
        }
    }

    for (let i = 0; i < 24; i++) {
        addSoftBlob(
            rng() * size,
            rng() * size,
            4 + rng() * 14,
            shifted(0.7 + rng() * 0.7),
            0.03 + rng() * 0.05
        );
    }

    // Assombrissement au limbe
    const half = size / 2;
    const lGrad = ctx.createRadialGradient(half, half, half * 0.22, half, half, half * 0.99);
    lGrad.addColorStop(0, 'rgba(0,0,0,0)');
    lGrad.addColorStop(0.65, 'rgba(0,0,0,0.05)');
    lGrad.addColorStop(0.88, 'rgba(0,0,0,0.28)');
    lGrad.addColorStop(1.0, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = lGrad; ctx.fillRect(0, 0, size, size);

}
