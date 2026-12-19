// Constantes du moteur 3D (échelles, caméra, animations).

export const PLANET_DATA = [
    //                                                                               tilt(°)  rotDir (+1=prograde, -1=rétrograde)
    { name: 'mercure', r: 10, size: 0.15, color: '#c8c8c8', emissive: '#555555', speed: 0.16,  tilt:   0.03, rotDir:  1 },
    { name: 'venus',   r: 13, size: 0.35, color: '#f0d080', emissive: '#6b4a00', speed: 0.10,  tilt: 177.4,  rotDir: -1, atmosphere: { color: '#ffd9a0', intensity: 0.8 } },
    { name: 'terre',   r: 16, size: 0.38, color: '#4a80c0', emissive: '#0a2a50', speed: 0.07,  tilt:  23.44, rotDir:  1, atmosphere: { color: '#6fa8ff', intensity: 1.0 } },
    { name: 'mars',    r: 19, size: 0.22, color: '#d05010', emissive: '#501800', speed: 0.04,  tilt:  25.19, rotDir:  1, atmosphere: { color: '#ff9a6a', intensity: 0.35 } },
    { name: 'jupiter', r: 28, size: 1.40, color: '#d8a060', emissive: '#4a2800', speed: 0.016, tilt:   3.13, rotDir:  1, atmosphere: { color: '#ffe0b0', intensity: 0.25 } },
    { name: 'saturne', r: 36, size: 1.20, color: '#ede0a0', emissive: '#504000', speed: 0.010, tilt:  26.73, rotDir:  1, atmosphere: { color: '#ffe8b0', intensity: 0.25 }, rings: { innerScale: 1.11, outerScale: 2.32, color: '#d4c088', opacity: 1.00, texturePath: '/textures/planets/saturne_anneaux.png' } },
    { name: 'uranus',  r: 45, size: 0.75, color: '#88eef0', emissive: '#104050', speed: 0.006, tilt:  97.77, rotDir: -1, atmosphere: { color: '#a8f0ff', intensity: 0.35 }, rings: { innerScale: 1.58, outerScale: 2.05, color: '#c9efe6', opacity: 0.18 } },
    { name: 'neptune', r: 52, size: 0.72, color: '#3355e8', emissive: '#0c1555', speed: 0.004, tilt:  28.32, rotDir:  1, atmosphere: { color: '#7090ff', intensity: 0.35 }, rings: { innerScale: 1.82, outerScale: 2.18, color: '#8aa0c8', opacity: 0.14 } },
    { name: 'pluton',  r: 58, size: 0.12, color: '#9a8070', emissive: '#302520', speed: 0.002, tilt: 122.53, rotDir: -1 },
];

// Convention : /textures/moons/{api_id}.jpg
// Ajouter un fichier dans ce dossier suffit — aucune modif de code requise.
export const MOON_TEXTURE_BASE = '/textures/moons';

export const DEFAULT_CAM_DIST = 90;

export const PLANET_ORBIT_MIN = 10;

export const PLANET_ORBIT_MAX = 58;

export const PLANET_SPEED_MIN = 0.002;

export const PLANET_SPEED_MAX = 0.16;

export const MOON_ORBIT_MIN = 1.2;

export const MOON_ORBIT_MAX = 7.8;

export const MOON_SPEED_MIN = 0.03;

export const MOON_SPEED_MAX = 0.18;

export const TARGET_SCREEN_FRACTION = 0.5;

export const MOON_VISIBLE_SIZE_FACTOR = 2.4;

export const MOON_VISIBLE_SIZE_MIN = 0.018;

export const MOON_VISIBLE_SIZE_MAX_FACTOR = 0.12;

export const MOON_FOCUS_MIN_RADIUS = 0.035;

export const SELECTED_MOON_VISIBLE_MIN = 0.018;

export const SUN_RADIUS = 5.5;

export const GALAXY_ROTATION_SPEED = 0.00028;

export const GALAXY_HALO_ROTATION_SPEED = 0.00004;

export const GALAXY_SUN_ORBIT_RADIUS = 64;

export const GALAXY_SUN_FOCUS_DISTANCE = 6.2;

export const GALAXY_TO_SOLAR_APPROACH_STEP = 0.008;

export const GALAXY_TO_SOLAR_FADE_TRIGGER = 0.58;

export const SOLAR_SYSTEM_INTRO_STEP = 0.012;

export const SOLAR_SYSTEM_DEFAULT_POSITION = { x: 0, y: 24, z: 36 };

export const SOLAR_SYSTEM_INTRO_POSITION = { x: 0, y: 62, z: 118 };

export const FRAME_TIME_60FPS = 1000 / 60;

export const GALAXY_IDLE_FPS = 48;

export const SOLAR_SYSTEM_IDLE_FPS = 36;

export const INTERACTION_BOOST_MS = 900;

export const SUN_BOIL_AMPLITUDE = 0.2;

export const SUN_BOIL_SPEED = 0.00115;

export const SUN_PULSE_SPEED = 0.00062;

// Modèles de forme réels (NASA NAIF : Phobos DLR/Mars Express, Deimos Thomas/Viking).
// En attendant le chargement, ou en cas d'échec, la forme procédurale ci-dessous s'applique.
export const SHAPE_MODELS = { phobos: '/models/phobos.bin', deimos: '/models/deimos.bin' };

/** Vignettes du catalogue rendues depuis ces modèles (scripts/data/render-shape-thumbs.mjs). */
export const SHAPE_THUMBS = { phobos: '/textures/moons/shape/phobos.png', deimos: '/textures/moons/shape/deimos.png' };

export const IRREGULAR_MOON_SHAPES = {
    phobos: { seed: 1.73, amplitude: 0.22 },
    deimos: { seed: 4.21, amplitude: 0.14 },
};

// Tout est calculé en espace 3D : pas de couture UV, rendu naturel.

/** Rayon du voisinage solaire, en années-lumière (1 unité de scène = 1 al dans ce niveau). */
export const NEIGHBORHOOD_RADIUS_LY = 100;
