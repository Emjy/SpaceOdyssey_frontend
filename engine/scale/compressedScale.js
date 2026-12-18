import * as THREE from 'three';
import { PLANET_DATA, PLANET_ORBIT_MIN, PLANET_ORBIT_MAX, PLANET_SPEED_MIN, PLANET_SPEED_MAX, MOON_ORBIT_MIN, MOON_ORBIT_MAX, MOON_SPEED_MIN, MOON_SPEED_MAX } from '../config';

export function getCompressedPlanetRadius(planetName, planets) {
    const fallback = PLANET_DATA.find(p => p.name === planetName)?.r ?? PLANET_ORBIT_MIN;
    const orbitValues = planets
        .map(planet => planet.semimajorAxis)
        .filter(value => Number.isFinite(value) && value > 0);

    const planetData = planets.find(planet => planet.id === planetName);
    const semimajorAxis = planetData?.semimajorAxis;
    if (!Number.isFinite(semimajorAxis) || semimajorAxis <= 0 || orbitValues.length < 2) {
        return fallback;
    }

    const minOrbit = Math.min(...orbitValues);
    const maxOrbit = Math.max(...orbitValues);
    const minLog = Math.log10(minOrbit);
    const maxLog = Math.log10(maxOrbit);
    const valueLog = Math.log10(semimajorAxis);

    if (maxLog === minLog) return fallback;

    const normalized = (valueLog - minLog) / (maxLog - minLog);
    return THREE.MathUtils.lerp(PLANET_ORBIT_MIN, PLANET_ORBIT_MAX, normalized);
}

export function getCompressedPlanetSpeed(planetName, planets) {
    const fallback = PLANET_DATA.find(p => p.name === planetName)?.speed ?? PLANET_SPEED_MIN;
    const orbitPeriods = planets
        .map(planet => planet.sideralOrbit)
        .filter(value => Number.isFinite(value) && value > 0);

    const planetData = planets.find(planet => planet.id === planetName);
    const sideralOrbit = planetData?.sideralOrbit;
    if (!Number.isFinite(sideralOrbit) || sideralOrbit <= 0 || orbitPeriods.length < 2) {
        return fallback;
    }

    const minLog = Math.log10(Math.min(...orbitPeriods));
    const maxLog = Math.log10(Math.max(...orbitPeriods));
    const valueLog = Math.log10(sideralOrbit);
    if (maxLog === minLog) return fallback;

    const normalized = (valueLog - minLog) / (maxLog - minLog);
    return THREE.MathUtils.lerp(PLANET_SPEED_MAX, PLANET_SPEED_MIN, normalized);
}

export function getCompressedMoonRadius(semimajorAxis, minAxis, maxAxis) {
    if (!Number.isFinite(semimajorAxis) || semimajorAxis <= 0 || !Number.isFinite(minAxis) || !Number.isFinite(maxAxis) || minAxis <= 0 || maxAxis <= 0) {
        return null;
    }

    const minLog = Math.log10(minAxis);
    const maxLog = Math.log10(maxAxis);
    const valueLog = Math.log10(semimajorAxis);
    if (maxLog === minLog) return (MOON_ORBIT_MIN + MOON_ORBIT_MAX) / 2;

    const normalized = (valueLog - minLog) / (maxLog - minLog);
    return THREE.MathUtils.lerp(MOON_ORBIT_MIN, MOON_ORBIT_MAX, normalized);
}

export function getCompressedMoonSpeed(sideralOrbit, minPeriod, maxPeriod) {
    if (!Number.isFinite(sideralOrbit) || sideralOrbit <= 0 || !Number.isFinite(minPeriod) || !Number.isFinite(maxPeriod) || minPeriod <= 0 || maxPeriod <= 0) {
        return null;
    }

    const minLog = Math.log10(minPeriod);
    const maxLog = Math.log10(maxPeriod);
    const valueLog = Math.log10(sideralOrbit);
    if (maxLog === minLog) return (MOON_SPEED_MIN + MOON_SPEED_MAX) / 2;

    const normalized = (valueLog - minLog) / (maxLog - minLog);
    return THREE.MathUtils.lerp(MOON_SPEED_MAX, MOON_SPEED_MIN, normalized);
}

export function getOrbitalInclination(body, fallback = 0) {
    const value = body?.inclination;
    if (!Number.isFinite(value)) return fallback;
    return THREE.MathUtils.degToRad(value);
}
