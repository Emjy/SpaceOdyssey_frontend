import * as THREE from 'three';
import { hashString } from '../utils/random';
import { makeSphere } from '../geometry/primitives';
import { makeExoPlanetTexture } from '../materials/exoPlanetTexture';
import { makePlanetAtmosphere, makePlanetClouds, makePlanetRings } from '../materials/planetLayers';

// Exoplanète partagée par la vue orbitale (ExoSystemWorld) et le catalogue.

/** Texture procédurale selon le type de planète (graine = nom : identique partout). */
export function applyExoTexture(mesh, cfg, index) {
    const tex = makeExoPlanetTexture(cfg.visualType, cfg.color, hashString(cfg.name ?? String(index)));
    mesh.material.map = tex;
    mesh.material.color.set(0xffffff);
    if (cfg.visualType === 'lava-world') {
        mesh.material.emissiveMap = tex;
        mesh.material.emissive.set(cfg.emissive);
        mesh.material.emissiveIntensity = 0.85;
    } else {
        mesh.material.emissive.set(0x000000);
        mesh.material.emissiveIntensity = 0;
    }
    mesh.material.needsUpdate = true;
}

/** Graine des nuages : celle du système et le rang de la planète. */
export function cloudSeed(sysSeed, index) {
    return (sysSeed * 53 + index * 999_983) & 0x7fffffff;
}

/** Graine d'un système (son id). */
export function systemSeed(id) {
    return String(id).split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) & 0x7fffffff, 0);
}

/**
 * @param {object} cfg planète du système (size, color, emissive, tilt, visualType, hasClouds…)
 * @returns {{ tiltGroup, mesh, atmosphere, clouds, ring, rotDir }} sans texture (voir applyExoTexture)
 */
export function buildExoPlanetBody(cfg, index, sysSeed) {
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.z = THREE.MathUtils.degToRad(cfg.tilt ?? 0);
    const mesh = makeSphere(cfg.size, cfg.color, cfg.emissive, 32);
    tiltGroup.add(mesh);
    let atmosphere = null;
    if (cfg.hasAtmosphere && cfg.atmosphereColor) {
        atmosphere = makePlanetAtmosphere(cfg.size, cfg.atmosphereColor);
        tiltGroup.add(atmosphere);
    }
    let clouds = null;
    if (cfg.hasClouds) {
        clouds = makePlanetClouds(cfg.size, cloudSeed(sysSeed, index));
        tiltGroup.add(clouds);
    }
    let ring = null;
    if (cfg.rings) {
        ring = makePlanetRings(cfg.size, cfg.rings);
        tiltGroup.add(ring);
    }
    return { tiltGroup, mesh, atmosphere, clouds, ring, rotDir: cfg.rotDir ?? 1 };
}

/** Une image : rotation et couches (opacités calées sur celle de la surface). */
export function animateExoBody(body, deltaFrames) {
    body.mesh.rotation.y += 0.004 * body.rotDir * deltaFrames;
    if (body.clouds) body.clouds.rotation.y += 0.0028 * deltaFrames;
    if (body.atmosphere) body.atmosphere.rotation.y += 0.0010 * deltaFrames;
    if (body.clouds) body.clouds.material.opacity = body.mesh.material.opacity * 0.52;
    if (body.atmosphere) body.atmosphere.material.opacity = body.mesh.material.opacity * 0.09;
}
