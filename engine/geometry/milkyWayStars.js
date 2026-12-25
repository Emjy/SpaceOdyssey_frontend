/**
 * Étoiles résolues de la Voie lactée, tirées selon le modèle (même tirage que l'exemple validé),
 * produites par tranches pour pouvoir étaler la construction sur plusieurs images.
 * Positions en al dans le repère de la scène (origine Soleil). Pur : Three.js sert seulement à la couleur.
 */
import { Color } from 'three';
import { model, modelToScene, SUN_MODEL, BAR_ANGLE } from './milkyWayModel';

export const STAR_LAYER_COUNTS = {
    desktop: { disk: 30000, giants: 700, bulge: 30000, background: 6000, orion: 5000, local: 4000 },
    mobile: { disk: 12000, giants: 300, bulge: 12000, background: 3000, orion: 2500, local: 2000 },
};

/** Tailles de point (px CSS) de l'exemple, par couche. */
export const STAR_LAYER_SIZES = { disk: 1.4, giants: 2.6, bulge: 1.6, background: 1.4, orion: 1.4, local: 2.2 };

function makeRandom(seed) {
    let s = seed;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const gauss = () => {
        let u = 0, v = 0;
        while (!u) u = rnd();
        while (!v) v = rnd();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    return { rnd, gauss };
}

const DISK_EXTENT = 520;
const GRID = 256;
const CELL = (DISK_EXTENT * 2) / GRID;
const diskDensity = (m, armBias) => m.disk * (0.3 + m.arms * armBias) * (1 - m.dust * 0.7);
const cornerDensity = (corners, k, armBias) => corners[k * 3] * (0.3 + corners[k * 3 + 1] * armBias) * (1 - corners[k * 3 + 2] * 0.7);

/**
 * Tirage par importance : grille de majorants (coins des cellules × 1,3), cellule choisie selon son majorant,
 * point uniforme dans la cellule, puis acceptation exacte avec la densité de l'exemple.
 * Même distribution que le rejet sur tout le disque de l'exemple, ~10 fois moins d'appels au modèle.
 */
function makeDiskSampler(armBias, corners) {
    const cdf = new Float64Array(GRID * GRID);
    const bound = new Float64Array(GRID * GRID);
    let total = 0;
    for (let j = 0; j < GRID; j++) {
        for (let i = 0; i < GRID; i++) {
            let max = 0;
            for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
                max = Math.max(max, cornerDensity(corners, (j + dj) * (GRID + 1) + i + di, armBias));
            }
            const b = max * 1.3 + 1e-5;
            bound[j * GRID + i] = b;
            total += b;
            cdf[j * GRID + i] = total;
        }
    }
    return ({ rnd, gauss }) => {
        for (;;) {
            const target = rnd() * total;
            let lo = 0, hi = cdf.length - 1;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (cdf[mid] < target) lo = mid + 1; else hi = mid;
            }
            const i = lo % GRID, j = (lo - i) / GRID;
            const x = -DISK_EXTENT + (i + rnd()) * CELL, z = -DISK_EXTENT + (j + rnd()) * CELL;
            const m = model(x, z);
            if (rnd() * bound[lo] < diskDensity(m, armBias)) return { x, y: gauss() * (2 + m.r * 0.006), z, m };
        }
    };
}

const GRID_ROWS_PER_STEP = 16;

/**
 * Grille du disque, propre à une génération (libérée avec elle) : aux coins, seules les trois valeurs
 * du modèle utiles à la densité (disque, bras, poussière). Partagée par le disque et les géantes.
 */
class DiskGrid {
    constructor() {
        this.corners = null;
        this.samplers = {};
    }

    /** Calcule les coins par paquets de lignes (une étape = ~10 ms), pour étaler la construction. */
    *steps() {
        if (this.corners) return;
        const corners = new Float64Array((GRID + 1) * (GRID + 1) * 3);
        for (let j = 0; j <= GRID; j++) {
            for (let i = 0; i <= GRID; i++) {
                const m = model(-DISK_EXTENT + i * CELL, -DISK_EXTENT + j * CELL);
                const k = (j * (GRID + 1) + i) * 3;
                corners[k] = m.disk; corners[k + 1] = m.arms; corners[k + 2] = m.dust;
            }
            if (j % GRID_ROWS_PER_STEP === GRID_ROWS_PER_STEP - 1) yield;
        }
        this.corners = corners;
    }

    sample(random, armBias) {
        if (!this.corners) Array.from(this.steps());
        this.samplers[armBias] ||= makeDiskSampler(armBias, this.corners);
        return this.samplers[armBias](random);
    }
}

/** Générateurs par couche : (aléa, couleur) → [mx, my, mz] en unités du modèle, ou [x, y, z] brut pour le fond. */
const LAYERS = {
    disk(r, c, grid) {
        const p = grid.sample(r, 1.6);
        const young = r.rnd() < Math.min(0.8, p.m.arms * 0.6);
        if (young) c.setHSL(0.6, 0.5, 0.65 + r.rnd() * 0.25);
        else c.setHSL(0.09 + r.rnd() * 0.04, 0.45, 0.45 + r.rnd() * 0.3);
        c.multiplyScalar(0.3);
        return [p.x, p.y, p.z];
    },
    giants(r, c, grid) {
        const p = grid.sample(r, 6);
        c.setHSL(0.6, 0.7, 0.75).multiplyScalar(0.8);
        return [p.x, p.y, p.z];
    },
    bulge(r, c) {
        const x = r.gauss() * 60, z = r.gauss() * 22, y = r.gauss() * (12 + Math.abs(x) * 0.12);
        const cb = Math.cos(BAR_ANGLE), sb = Math.sin(BAR_ANGLE);
        c.setHSL(0.08 + r.rnd() * 0.03, 0.65, 0.4 + r.rnd() * 0.2).multiplyScalar(0.55);
        return [x * cb - z * sb, y, x * sb + z * cb];
    },
    background(r, c) {
        r.rnd(); // rayon de l'exemple : la couche est une sphère unitaire mise à l'échelle autour de la caméra
        const phi = Math.acos(2 * r.rnd() - 1), theta = r.rnd() * 6.28;
        c.setScalar(0.4 + r.rnd() * 0.5);
        return [Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta)];
    },
    orion(r, c) {
        const s = (r.rnd() - 0.5) * 120, t = SUN_MODEL.theta + s / SUN_MODEL.r * 0.9;
        const rad = SUN_MODEL.r + s * 0.35 + r.gauss() * 6;
        c.setHSL(0.6, 0.4, 0.7).multiplyScalar(0.18);
        return [Math.cos(t) * rad, r.gauss() * 1.5, Math.sin(t) * rad];
    },
    local(r, c) {
        const sx = Math.cos(SUN_MODEL.theta) * SUN_MODEL.r, sz = Math.sin(SUN_MODEL.theta) * SUN_MODEL.r;
        const p = [sx + r.gauss() * 3, 0.002 + r.gauss() * 1.2, sz + r.gauss() * 3];
        c.setHSL(r.rnd() < 0.7 ? 0.08 : 0.6, 0.5, 0.75);
        return p;
    },
};

/**
 * Produit les étoiles par tranches de `chunk` points au plus (tranches vides pendant le calcul de la grille),
 * couche après couche,
 * dans l'ordre de STAR_LAYER_COUNTS (même flux pseudo-aléatoire que l'exemple).
 * @yields {{ layer: string, offset: number, positions: Float32Array, colors: Float32Array }}
 */
export function* starLayerChunks({ profile = 'desktop', seed = 7, chunk = 4000 } = {}) {
    const random = makeRandom(seed);
    const color = new Color();
    const grid = new DiskGrid();
    for (const [layer, count] of Object.entries(STAR_LAYER_COUNTS[profile])) {
        const make = LAYERS[layer];
        if (layer === 'disk') {
            // tranches vides pendant le calcul de la grille du disque (étalé sur plusieurs images)
            for (const _ of grid.steps()) yield { layer, offset: 0, positions: new Float32Array(0), colors: new Float32Array(0) };
        }
        for (let offset = 0; offset < count; offset += chunk) {
            const n = Math.min(chunk, count - offset);
            const positions = new Float32Array(n * 3), colors = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) {
                const [a, b, c] = make(random, color, grid);
                if (layer === 'background') {
                    positions[i * 3] = a; positions[i * 3 + 1] = b; positions[i * 3 + 2] = c;
                } else {
                    const p = modelToScene(a, c, b);
                    positions[i * 3] = p.x; positions[i * 3 + 1] = p.y; positions[i * 3 + 2] = p.z;
                }
                colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
            }
            yield { layer, offset, positions, colors };
        }
    }
}
