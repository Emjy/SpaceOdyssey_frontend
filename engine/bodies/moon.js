import { MOON_TEXTURE_BASE } from '../config';
import { getMoonColor, makeMoonMesh } from '../geometry/moonShape';
import { makeAtmosphereHalo } from '../materials/planetSurface';

// Lune partagée par la vue orbitale (MoonSystem) et le catalogue.

export const MOON_ATMOSPHERES = { titan: { color: '#e0a050', intensity: 0.9 } };

export function moonTextureUrl(id) {
    return `${MOON_TEXTURE_BASE}/${id}.jpg`;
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
