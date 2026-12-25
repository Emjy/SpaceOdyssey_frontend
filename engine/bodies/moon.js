import { MOON_TEXTURE_BASE } from '../config';
import { getMoonColor, makeMoonMesh } from '../geometry/moonShape';
import { makeAtmosphereHalo, applyBump } from '../materials/planetSurface';
import { MOON_PHOTOS, MOON_PROCEDURAL_BUMP } from '../materials/textureManifest';
import { makeMoonSurfaceTextures } from '../materials/moonRelief';
import { applySurfaceTexture } from '../worlds/planetParts';

// Lune partagée par la vue orbitale (MoonSystem) et le catalogue.

export const MOON_ATMOSPHERES = { titan: { color: '#e0a050', intensity: 0.9 } };

/** URL de la photo d'une lune, ou null si elle n'en a pas (surface procédurale, aucune requête). */
export function moonTextureUrl(id) {
    return MOON_PHOTOS.has(id) ? `${MOON_TEXTURE_BASE}/${id}.jpg` : null;
}

/** @returns {{ mesh: THREE.Mesh, halo: THREE.Mesh|null }} (halo enfant du maillage) */
export function buildMoonBody(moon, size, segments = 24) {
    const { color, emissive } = getMoonColor(moon);
    const mesh = makeMoonMesh(moon.id, moon, size, color, emissive, segments);
    const atmosphere = MOON_ATMOSPHERES[moon.id];
    const halo = atmosphere ? makeAtmosphereHalo(size, atmosphere) : null;
    if (halo) mesh.add(halo);
    return { mesh, halo };
}

/** Forme réelle (Phobos, Deimos) : géométrie partagée, mise à l'échelle du rayon affiché. */
export function fitShape(mesh, geo) {
    if (mesh.geometry === geo) return;
    const displayed = mesh.userData.baseRadius ?? mesh.userData.renderRadius;
    mesh.userData.baseRadius = displayed;
    if (!mesh.geometry.userData.shared) mesh.geometry.dispose();
    mesh.geometry = geo;
    mesh.scale.setScalar(displayed / geo.userData.meanRadius);
    mesh.userData.renderRadius = geo.boundingSphere.radius * mesh.scale.x;
}

/** Lune sans photo : surface procédurale (couleur dérivée de la densité, relief, cratères), en cache. */
export function applyProceduralSurface(mesh, moon) {
    const { color } = getMoonColor(moon);
    const { map, bump } = makeMoonSurfaceTextures(moon.id, color);
    applySurfaceTexture(mesh.material, map);
    applyBump(mesh.material, bump, MOON_PROCEDURAL_BUMP);
}

/**
 * Rotation synchrone : la face de longitude 0 (+x local, centre de la carte) regarde la planète,
 * le grand axe des petites lunes est aligné sur elle. Hypérion, elle, culbute (rotation chaotique).
 */
export function orientMoon(mesh, moonId, angle, deltaFrames = 0) {
    if (moonId === 'hyperion') {
        mesh.rotation.x += 0.011 * deltaFrames;
        mesh.rotation.y -= 0.017 * deltaFrames;
        return;
    }
    mesh.rotation.set(0, Math.PI - angle, 0);
}
