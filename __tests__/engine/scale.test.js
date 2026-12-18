import * as THREE from 'three';
import {
    getCompressedPlanetRadius, getCompressedPlanetSpeed, getCompressedMoonRadius, getOrbitalInclination,
} from '../../engine/scale/compressedScale';
import { getDistanceForScreenFraction, getObjectRenderRadius } from '../../engine/scale/screenFraction';
import { PLANET_ORBIT_MIN, PLANET_ORBIT_MAX, PLANET_DATA, MOON_ORBIT_MIN, MOON_ORBIT_MAX } from '../../engine/config';

const PLANETS = [
    ['mercure', 57909227, 88], ['venus', 108208475, 224], ['terre', 149598262, 365], ['mars', 227943824, 687],
    ['jupiter', 778340821, 4332], ['saturne', 1426666422, 10759], ['uranus', 2870658186, 30687],
    ['neptune', 4498396441, 60190], ['pluton', 5906440628, 90560],
].map(([id, semimajorAxis, sideralOrbit]) => ({ id, semimajorAxis, sideralOrbit, inclination: 7 }));

test('les orbites compressées vont de PLANET_ORBIT_MIN à PLANET_ORBIT_MAX dans l’ordre', () => {
    const radii = PLANETS.map((p) => getCompressedPlanetRadius(p.id, PLANETS));
    expect(radii[0]).toBeCloseTo(PLANET_ORBIT_MIN);
    expect(radii[8]).toBeCloseTo(PLANET_ORBIT_MAX);
    radii.slice(1).forEach((r, i) => expect(r).toBeGreaterThan(radii[i]));
});

test('sans données, le rayon et la vitesse retombent sur PLANET_DATA', () => {
    const mars = PLANET_DATA.find((p) => p.name === 'mars');
    expect(getCompressedPlanetRadius('mars', [])).toBe(mars.r);
    expect(getCompressedPlanetSpeed('mars', [])).toBe(mars.speed);
});

test('rayon de lune compressé : bornes et valeur invalide', () => {
    expect(getCompressedMoonRadius(10, 10, 1000)).toBeCloseTo(MOON_ORBIT_MIN);
    expect(getCompressedMoonRadius(1000, 10, 1000)).toBeCloseTo(MOON_ORBIT_MAX);
    expect(getCompressedMoonRadius(-1, 10, 1000)).toBeNull();
});

test('inclinaison en radians, repli si absente', () => {
    expect(getOrbitalInclination({ inclination: 180 })).toBeCloseTo(Math.PI);
    expect(getOrbitalInclination({}, 0.3)).toBe(0.3);
});

test('distance pour qu’un objet occupe une fraction de l’écran', () => {
    const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 100);
    expect(getDistanceForScreenFraction(1, camera, 0.5)).toBeCloseTo(4.289, 3);
    expect(getDistanceForScreenFraction(0, camera)).toBe(0.35);
});

test('rayon de rendu : userData puis bounding sphere puis paramètres', () => {
    expect(getObjectRenderRadius({ userData: { renderRadius: 2 } })).toBe(2);
    expect(getObjectRenderRadius({ userData: {}, geometry: { parameters: { radius: 3 } } })).toBe(3);
    expect(getObjectRenderRadius(null)).toBeNull();
});
