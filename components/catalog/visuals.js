import { SHAPE_THUMBS } from '../../engine/config';
import { moonTextureUrl } from '../../engine/bodies/moon';

// ── Couleurs des planètes solaires (hors API) ─────────────────────────────

export const SOLAR_COLORS = {
    mercure: '#c8c8c8', mercury: '#c8c8c8',
    venus: '#f0d080',
    terre: '#4a80c0', earth: '#4a80c0',
    mars: '#d05010',
    jupiter: '#d8a060',
    saturne: '#ede0a0', saturn: '#ede0a0',
    uranus: '#88eef0',
    neptune: '#3355e8',
    pluton: '#9a8070', pluto: '#9a8070',
};

export const VISUAL_TYPE_LABELS = {
    'gas-giant': 'Géante gazeuse',
    'lava-world': 'Monde de lave',
    'ice-world': 'Monde glacé',
    temperate: 'Monde tempéré',
    rocky: 'Monde rocheux',
    Planet: 'Planète',
    Moon: 'Lune',
    Asteroid: 'Astéroïde',
};

export const PLANET_TEXTURE_BASE = '/textures/planets';
export const STAR_TEXTURE_BASE = '/textures/stars';

// Reprend exactement les données de PLANET_DATA (engine/config.js)
export const SOLAR_RING_DATA = {
    saturne: { innerScale: 1.11, outerScale: 2.32, color: '#d4c088', opacity: 0.75, tilt: 26.73, banded: true, texturePath: '/textures/planets/saturne_anneaux.png' },
    uranus:  { innerScale: 1.58, outerScale: 2.05, color: '#c9efe6', opacity: 0.28, tilt: 97.77 },
    neptune: { innerScale: 1.82, outerScale: 2.18, color: '#8aa0c8', opacity: 0.24, tilt: 28.32 },
};

// Compression verticale simulant la perspective du système orbital (caméra à ~34° au-dessus)
export const RING_TILT = 0.38;


export const EXO_TYPE_BACKGROUNDS = {
    'gas-giant': [
        'radial-gradient(circle at 34% 28%, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0) 34%)',
        'repeating-linear-gradient(180deg, rgba(255,255,255,0.18) 0 8px, rgba(20,10,0,0.06) 8px 16px, rgba(255,255,255,0.08) 16px 22px)',
    ],
    'lava-world': [
        'radial-gradient(circle at 65% 68%, rgba(255,120,20,0.34) 0%, rgba(255,120,20,0) 24%)',
        'radial-gradient(circle at 34% 26%, rgba(255,220,120,0.22) 0%, rgba(255,220,120,0) 18%)',
        'repeating-linear-gradient(135deg, rgba(40,0,0,0.28) 0 10px, rgba(255,100,0,0.18) 10px 18px, rgba(0,0,0,0.1) 18px 28px)',
    ],
    'ice-world': [
        'radial-gradient(circle at 38% 24%, rgba(255,255,255,0.38) 0%, rgba(255,255,255,0) 30%)',
        'repeating-linear-gradient(145deg, rgba(255,255,255,0.16) 0 9px, rgba(110,170,220,0.12) 9px 18px, rgba(255,255,255,0.05) 18px 26px)',
    ],
    temperate: [
        'radial-gradient(circle at 66% 70%, rgba(80,150,90,0.26) 0%, rgba(80,150,90,0) 24%)',
        'repeating-linear-gradient(160deg, rgba(255,255,255,0.08) 0 10px, rgba(0,50,90,0.08) 10px 18px, rgba(40,120,70,0.1) 18px 28px)',
    ],
    rocky: [
        'radial-gradient(circle at 62% 66%, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 20%)',
        'repeating-linear-gradient(135deg, rgba(255,255,255,0.08) 0 9px, rgba(0,0,0,0.1) 9px 18px, rgba(255,255,255,0.04) 18px 28px)',
    ],
};

export function normalizeAssetName(value) {
    return String(value ?? '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '');
}

export function getMoonCatalogTone(body) {
    const density = body?.density;
    const avgTemp = body?.avgTemp;

    let r = 0.69, g = 0.65, b = 0.62;

    if (Number.isFinite(density) && density > 0) {
        if (density < 1.3) {
            r = 0.80; g = 0.88; b = 0.95;
        } else if (density < 1.8) {
            r = 0.65; g = 0.68; b = 0.72;
        } else if (density < 2.5) {
            r = 0.58; g = 0.55; b = 0.52;
        } else if (density < 3.5) {
            r = 0.60; g = 0.58; b = 0.55;
        } else {
            r = 0.50; g = 0.47; b = 0.43;
        }
    }

    if (Number.isFinite(avgTemp) && avgTemp > 0) {
        if (avgTemp < 100) {
            r -= 0.06; b += 0.06;
        } else if (avgTemp > 240) {
            r += 0.05; g += 0.02; b -= 0.05;
        }
    }

    const clamp = (v) => Math.max(0, Math.min(1, v));
    const toHex = (rv, gv, bv) => {
        const ri = Math.round(clamp(rv) * 255);
        const gi = Math.round(clamp(gv) * 255);
        const bi = Math.round(clamp(bv) * 255);
        return `#${ri.toString(16).padStart(2, '0')}${gi.toString(16).padStart(2, '0')}${bi.toString(16).padStart(2, '0')}`;
    };

    return {
        tint: toHex(r, g, b),
        glow: toHex(r * 0.22, g * 0.22, b * 0.22),
    };
}

export function getBodyVisual(body, kind) {
    const name = body?.id ?? body?.name ?? body?.englishName ?? '';
    const normalized = normalizeAssetName(name);

    if (kind === 'star') {
        const color = body?.starColor ?? '#ffe880';
        if (normalized === 'soleil' || normalized === 'sun' || body?.isSolar) {
            return {
                variant: 'star',
                texture: `${STAR_TEXTURE_BASE}/soleil.jpg`,
                glowColor: color,
                starBackground: [
                    'repeating-radial-gradient(circle at 50% 50%, rgba(255,245,210,0.08) 0 3px, rgba(255,170,60,0.05) 3px 7px, rgba(0,0,0,0) 7px 11px)',
                    'radial-gradient(circle at 48% 46%, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0) 28%)',
                ].join(', '),
            };
        }
        return {
            variant: 'star',
            glowColor: color,
            starBackground: [
                'repeating-radial-gradient(circle at 50% 50%, rgba(255,255,255,0.10) 0 3px, rgba(255,255,255,0) 3px 11px)',
                'radial-gradient(circle at 42% 38%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 32%)',
                `radial-gradient(circle at 50% 50%, ${color} 0%, rgba(0,0,0,0.88) 120%)`,
            ].join(', '),
            background: `radial-gradient(circle at 45% 45%, ${color} 0%, rgba(0,0,0,0.84) 120%)`,
        };
    }

    if (kind === 'moon') {
        const tone = getMoonCatalogTone(body);
        return {
            variant: 'moon',
            texture: moonTextureUrl(normalized), // null sans photo : pas de requête vouée à l'échec
            glowColor: tone.glow,
            tintColor: tone.tint,
            shapeImage: SHAPE_THUMBS[normalized] ?? null,
        };
    }

    const visualType = body?.visualType ?? body?.bodyType ?? 'Planet';
    const ringData = SOLAR_RING_DATA[normalized] ?? null;
    const color = body?.color ?? '#4488cc';
    const texture = body?.isSolar || body?.bodyType === 'Planet'
        ? `${PLANET_TEXTURE_BASE}/${normalized}.jpg`
        : null;

    if (texture) {
        return { variant: 'planet', texture, ringData, glowColor: color };
    }

    return {
        variant: 'planet',
        ringData,
        glowColor: color,
        background: [
            ...(EXO_TYPE_BACKGROUNDS[visualType] ?? EXO_TYPE_BACKGROUNDS.rocky),
            `radial-gradient(circle at 50% 50%, ${color} 0%, rgba(0,0,0,0.8) 120%)`,
        ].join(', '),
    };
}

export const SPECTRAL_LABELS = {
    M: 'Naine rouge',
    K: 'Naine orange',
    G: 'Naine jaune',
    F: 'Étoile jaune-blanc',
    A: 'Étoile blanche',
    B: 'Géante bleue',
    O: 'Supergéante bleue',
};

export function getSpectralClass(teff) {
    if (!teff) return '';
    if (teff < 3500) return 'M';
    if (teff < 5000) return 'K';
    if (teff < 6000) return 'G';
    if (teff < 7500) return 'F';
    if (teff < 10000) return 'A';
    if (teff < 30000) return 'B';
    return 'O';
}
