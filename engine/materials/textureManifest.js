// Textures du système solaire (fichiers préparés par scripts/data/build-textures.py).
// base : 2K chargée au démarrage ; hd : 4K chargée quand la planète est sélectionnée ;
// bump : relief tiré de la carte de couleur (0 ou absent = aucun) ; extras : cartes de la Terre.

const P = '/textures/planets';

export const PLANET_TEXTURES = {
    mercure: { base: `${P}/mercure.jpg`, hd: `${P}/hd/mercure.jpg`, bump: 0.02 },
    venus:   { base: `${P}/venus.jpg`, hd: `${P}/hd/venus.jpg`, bump: 0 },
    terre:   {
        base: `${P}/terre.jpg`,
        hd: `${P}/hd/terre.jpg`,
        extras: {
            night: `${P}/terre_nuit.jpg`,
            clouds: `${P}/terre_nuages.jpg`,
            specular: `${P}/terre_speculaire.jpg`,
            normal: `${P}/terre_normale.jpg`,
        },
    },
    mars:    { base: `${P}/mars.jpg`, hd: `${P}/hd/mars.jpg`, bump: 0.015 },
    jupiter: { base: `${P}/jupiter.jpg`, hd: `${P}/hd/jupiter.jpg` },
    saturne: { base: `${P}/saturne.jpg`, hd: `${P}/hd/saturne.jpg`, ringHd: `${P}/hd/saturne_anneaux.png` },
    uranus:  { base: `${P}/uranus.jpg` },
    neptune: { base: `${P}/neptune.jpg` },
    pluton:  { base: `${P}/pluton.jpg`, bump: 0.01 },
};

// Lunes disposant d'une carte 4K (chargée à la sélection de la lune).
/** Lunes qui ont une photo dans public/textures/moons/{id}.jpg (identifiants de l'API). */
export const MOON_PHOTOS = new Set([
    'ariel', 'callisto', 'charon', 'deimos', 'dione', 'encelade', 'epimethee', 'europe', 'ganymede',
    'hyperion', 'io', 'janus', 'japet', 'lune', 'mimas', 'miranda', 'oberon', 'phobos', 'phoebe',
    'promethee', 'proteus', 'rhea', 'tethys', 'titan', 'titania', 'triton', 'umbriel',
]);

export const MOON_HD = { lune: '/textures/moons/hd/lune.jpg' };

export const MOON_BUMP = 0.01;
/** Relief des surfaces procédurales (carte de hauteur générée, plus contrastée qu'une photo). */
export const MOON_PROCEDURAL_BUMP = 0.02;

export const TEXTURE_CREDIT = 'Textures : Solar System Scope (CC BY 4.0), NASA / USGS';
