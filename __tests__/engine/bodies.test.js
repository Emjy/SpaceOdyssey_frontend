import * as THREE from 'three';
import { PLANET_DATA } from '../../engine/config';
import {
    buildSolarPlanetBody, EARTH_EXTRAS, styleSolarRing, animateSolarBody,
} from '../../engine/bodies/solarPlanet';
import { buildExoPlanetBody, applyExoTexture, animateExoBody } from '../../engine/bodies/exoPlanet';
import { buildMoonBody, fitShape, moonTextureUrl } from '../../engine/bodies/moon';
import { makeExoPlanetTexture } from '../../engine/materials/exoPlanetTexture';
import { hashString } from '../../engine/utils/random';

const cfg = (name) => PLANET_DATA.find((c) => c.name === name);
const tex = () => { const t = new THREE.Texture(); t.dispose = jest.fn(); return t; };

describe('corps du système solaire (partagés orbite / catalogue)', () => {
    test('Saturne : anneau, ombres réciproques, halo ; inclinaison de l\'axe', () => {
        const body = buildSolarPlanetBody(cfg('saturne'));
        expect(body.ring).toBeTruthy();
        expect(body.shadow).toBeTruthy();
        expect(body.halo).toBeTruthy();
        expect(body.mesh.material.customProgramCacheKey()).toContain('ring-shadow');
        expect(body.tiltGroup.rotation.z).toBeCloseTo(THREE.MathUtils.degToRad(cfg('saturne').tilt), 6);
        expect(body.tiltGroup.children).toEqual(expect.arrayContaining([body.mesh, body.ring, body.halo]));
    });

    test('Terre : lumières de nuit ; les 4 cartes s\'appliquent (nuages ajoutés, vagues créées)', () => {
        const body = buildSolarPlanetBody(cfg('terre'));
        expect(body.mesh.material.customProgramCacheKey()).toContain('night-lights');
        expect(Object.keys(EARTH_EXTRAS).sort()).toEqual(['clouds', 'night', 'normal', 'specular']);
        Object.values(EARTH_EXTRAS).forEach(({ apply }) => apply(body, tex()));
        expect(body.mesh.material.emissiveMap).toBeTruthy();
        expect(body.ocean).toBeTruthy();
        expect(body.clouds.parent).toBe(body.tiltGroup);
        expect(EARTH_EXTRAS.night.color).toBe(true);
        expect(EARTH_EXTRAS.specular.color).toBe(false);
    });

    test('mercure : ni halo ni anneau', () => {
        const body = buildSolarPlanetBody(cfg('mercure'));
        expect(body.halo).toBeNull();
        expect(body.ring).toBeNull();
    });

    test('styleSolarRing : teinte et opacité de Saturne', () => {
        const body = buildSolarPlanetBody(cfg('saturne'));
        styleSolarRing(body.ring, 'saturne');
        expect(body.ring.material.opacity).toBeCloseTo(0.92, 6);
        expect(body.ring.material.alphaTest).toBeCloseTo(0.02, 6);
    });

    test('animateSolarBody : rotation, halo orienté vers le soleil, nuages qui tournent plus vite', () => {
        const body = buildSolarPlanetBody(cfg('terre'));
        EARTH_EXTRAS.clouds.apply(body, tex());
        const sun = new THREE.Vector3(-10, 5, 3);
        animateSolarBody(body, 10, sun);
        expect(body.mesh.rotation.y).toBeCloseTo(0.04 * cfg('terre').rotDir, 6);
        expect(body.clouds.rotation.y).toBeCloseTo(0.055 * cfg('terre').rotDir, 6);
        expect(body.halo.material.uniforms.uSunPosition.value.equals(sun)).toBe(true);
    });
});

describe('exoplanètes (partagées orbite / catalogue)', () => {
    const planet = { name: 'Kepler-1 b', size: 1, color: '#88aaff', emissive: '#000000', visualType: 'ice-world', hasClouds: true, hasAtmosphere: true, atmosphereColor: '#aaccff', rings: { inner: 1.4, outer: 2.2, color: '#ccbbaa', opacity: 0.6 } };

    test('couches : nuages, atmosphère, anneau', () => {
        const body = buildExoPlanetBody(planet, 0, 1234);
        expect(body.clouds).toBeTruthy();
        expect(body.atmosphere).toBeTruthy();
        expect(body.ring).toBeTruthy();
    });

    test('texture : la même que le cache de l\'orbite (graine = nom)', () => {
        const body = buildExoPlanetBody(planet, 0, 1234);
        applyExoTexture(body.mesh, planet, 0);
        expect(body.mesh.material.map).toBe(makeExoPlanetTexture(planet.visualType, planet.color, hashString(planet.name)));
    });

    test('animateExoBody fait tourner planète et nuages', () => {
        const body = buildExoPlanetBody(planet, 0, 1234);
        animateExoBody(body, 10);
        expect(body.mesh.rotation.y).toBeCloseTo(0.04, 6);
        expect(body.clouds.rotation.y).toBeCloseTo(0.028, 6);
    });
});

describe('lunes (partagées orbite / catalogue)', () => {
    test('Titan a un halo, la Lune non ; URL de texture', () => {
        expect(buildMoonBody({ id: 'titan' }, 1).halo).toBeTruthy();
        expect(buildMoonBody({ id: 'lune' }, 1).halo).toBeNull();
        expect(moonTextureUrl('lune')).toBe('/textures/moons/lune.jpg');
    });

    test('fitShape met une forme réelle à l\'échelle du rayon affiché', () => {
        const { mesh } = buildMoonBody({ id: 'phobos', meanRadius: 11 }, 2);
        const geo = new THREE.SphereGeometry(11, 8, 8);
        geo.computeBoundingSphere();
        geo.userData.meanRadius = 11;
        fitShape(mesh, geo);
        expect(mesh.geometry).toBe(geo);
        expect(mesh.scale.x).toBeCloseTo((mesh.userData.baseRadius) / 11, 6);
    });
});
