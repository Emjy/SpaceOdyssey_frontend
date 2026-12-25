import { DEFAULT_CAM_DIST, MOON_FOCUS_MIN_RADIUS, SUN_RADIUS } from '../config';
import { getObjectRenderRadius, getDistanceForScreenFraction } from '../scale/screenFraction';

// Distances de caméra liées à la sélection (planète, lune, astéroïde).

function focusPlanetOrDefault(engine, planet) {
    const entry = engine.findPlanetEntry(planet);
    if (!entry) engine.rig.setDistances({ target: DEFAULT_CAM_DIST });
    else engine.rig.focusOn(entry.mesh);
}

/**
 * Ajuste la distance visée quand la sélection change. Les trois règles s'appliquent dans
 * l'ordre planète → lune → astéroïde, chacune voyant les valeurs déjà mises à jour avant elle
 * (comportement des trois effets React d'origine).
 */
export function applySelectionFocus(engine, prev, next) {
    const cur = { ...prev };
    if (next.planet !== prev.planet) {
        cur.planet = next.planet;
        if (!cur.moon && !cur.asteroid) {
            if (cur.planet) focusPlanetOrDefault(engine, cur.planet);
            else engine.rig.setDistances({ target: DEFAULT_CAM_DIST });
        }
    }
    if (next.moon !== prev.moon) {
        cur.moon = next.moon;
        if (!cur.moon && !cur.asteroid) focusPlanetOrDefault(engine, cur.planet);
    }
    if (next.asteroid !== prev.asteroid) {
        cur.asteroid = next.asteroid;
        if (cur.asteroid) {
            const entry = engine.solar.asteroids.find((a) => a.mesh.userData.name === cur.asteroid);
            engine.rig.focusOn(entry?.mesh ?? null, { fallbackRadius: 0.08 });
        } else if (!cur.planet && !cur.moon) {
            engine.rig.setDistances({ target: DEFAULT_CAM_DIST });
        }
    }
}

/** Vise une lune, qui occupera 20 % de l'écran ; la caméra y glisse (voir SpaceEngine.followSelection). */
export function focusMoon(engine, moonId) {
    const entry = engine.moons.getMoonEntry(moonId);
    if (!entry) return false;
    entry.mesh.updateWorldMatrix(true, false);
    engine.rig.setDistances({ target: getDistanceForScreenFraction(getObjectRenderRadius(entry.mesh), engine.camera, 0.2) });
    return true;
}

const SURFACE_MARGIN = 1.6; // une planète se zoome jusqu'à remplir l'écran, sans jamais entrer dedans

/**
 * Distance minimale : survol de la surface d'une planète, lune à 85 % de l'écran, astéroïde à 50 %.
 * Sans sélection, le Soleil ne dépasse pas la moitié de l'écran ; plus la cible s'en éloigne, plus on peut approcher.
 */
export function getMinDistance(engine) {
    const { camera } = engine;
    const { planet, moon, asteroid } = engine.view.selection;
    if (moon) {
        const size = getObjectRenderRadius(engine.moons.getMoonEntry(moon)?.mesh);
        if (Number.isFinite(size) && size > 0) return getDistanceForScreenFraction(Math.max(size, MOON_FOCUS_MIN_RADIUS), camera, 0.85);
    }
    if (asteroid) {
        const size = engine.solar.asteroids.find((a) => a.mesh.userData.name === asteroid)?.mesh.geometry.parameters.radius;
        if (Number.isFinite(size) && size > 0) return getDistanceForScreenFraction(size, camera, 0.5);
    }
    const entry = engine.findPlanetEntry(planet);
    if (entry) {
        const size = getObjectRenderRadius(entry.mesh);
        if (Number.isFinite(size) && size > 0) return size * SURFACE_MARGIN;
    }
    return Math.max(1, getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5) - 3 * engine.controls.target.length());
}
