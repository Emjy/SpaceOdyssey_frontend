import * as THREE from 'three';
import { random } from '../../lib/testMode';
import { hashString } from '../utils/random';
import { makeTrailArc, makeSphere } from '../geometry/primitives';
import { makeStarShaderMaterial } from '../materials/starShader';
import { makeExoPlanetTexture } from '../materials/exoPlanetTexture';
import { makePlanetAtmosphere, makePlanetClouds, makePlanetRings } from '../materials/planetLayers';
import { getOrbitalInclination } from '../scale/compressedScale';
import { disposeObject3D } from '../utils/dispose';
import { makePickProxy, makeHoverSprite, makeHabitableZone, advanceOrbit, fadeForSelection } from './planetParts';

/** Texture procédurale selon le type de planète (graine = nom, comme dans le catalogue). */
function applyExoTexture(mesh, cfg, index) {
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

/**
 * Un système exoplanétaire complet (étoile en shader, planètes procédurales, zone habitable).
 * Le moteur n'en garde qu'un à la fois : celui qu'on visite.
 */
export class ExoSystemWorld {
    /**
     * @param {{ scene: THREE.Scene, sharedTextures: { selectionRing: THREE.Texture } }} ctx
     * @param {object} system système stellaire (data/starSystems ou exoplanètes NASA)
     */
    constructor(ctx, system) {
        this.ctx = ctx;
        this.system = system;
        this.planets = [];
        this.hzRings = [];
        this.selectedPlanet = null;
        this.pendingTextures = []; // générées une par image (≈ 50 ms chacune) pour ne pas figer l'entrée
        this.build();
    }

    build() {
        const { scene, sharedTextures } = this.ctx;
        const sys = this.system;
        this.root = new THREE.Group();
        this.root.visible = false;
        this.root.userData.exoSystemId = sys.id;
        scene.add(this.root);

        const starRadius = sys.starRadius ?? 4.2;
        this.star = new THREE.Mesh(
            new THREE.SphereGeometry(starRadius, 64, 64),
            makeStarShaderMaterial(sys.starColor, sys.starEmissive, sys.starActivity ?? 0, starRadius)
        );
        this.star.userData = { type: 'star', systemId: sys.id, label: sys.name, renderRadius: starRadius };
        this.root.add(this.star);

        const sysSeed = sys.id.split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) & 0x7fffffff, 0);

        (sys.planets ?? []).forEach((cfg, pi) => {
            const orbitGroup = new THREE.Group();
            orbitGroup.rotation.x = getOrbitalInclination(cfg, 0);
            this.root.add(orbitGroup);
            const arc = makeTrailArc(cfg.r);
            orbitGroup.add(arc);
            const group = new THREE.Group();
            orbitGroup.add(group);
            const tiltGroup = new THREE.Group();
            tiltGroup.rotation.z = THREE.MathUtils.degToRad(cfg.tilt ?? 0);
            group.add(tiltGroup);

            const mesh = makeSphere(cfg.size, cfg.color, cfg.emissive, 32);
            mesh.userData = { type: 'planet', name: cfg.name, label: cfg.name.toUpperCase(), systemId: sys.id };
            if (cfg.visualType) this.pendingTextures.push({ mesh, cfg, index: pi });
            tiltGroup.add(mesh);

            let atmosphere = null;
            if (cfg.hasAtmosphere && cfg.atmosphereColor) {
                atmosphere = makePlanetAtmosphere(cfg.size, cfg.atmosphereColor);
                tiltGroup.add(atmosphere);
            }
            let clouds = null;
            if (cfg.hasClouds) {
                clouds = makePlanetClouds(cfg.size, (sysSeed * 53 + pi * 999_983) & 0x7fffffff);
                tiltGroup.add(clouds);
            }

            const proxy = makePickProxy(cfg.size, mesh.userData);
            tiltGroup.add(proxy);
            const hoverSprite = makeHoverSprite(sharedTextures.selectionRing);
            tiltGroup.add(hoverSprite);
            let ring = null;
            if (cfg.rings) {
                ring = makePlanetRings(cfg.size, cfg.rings);
                tiltGroup.add(ring);
            }

            const angle = random() * Math.PI * 2;
            group.position.set(Math.cos(angle) * cfg.r, 0, Math.sin(angle) * cfg.r);
            this.planets.push({
                orbitGroup, group, mesh, arc, ring, proxy, hoverSprite, atmosphere, clouds,
                angle, r: cfg.r, speed: cfg.speed, rotDir: cfg.rotDir ?? 1,
                orbitInclination: orbitGroup.rotation.x,
                size: cfg.size,
                massEarth: cfg.massEarth ?? 0,
            });
        });

        if (sys.habitableZone) {
            this.hzRings = makeHabitableZone(sys.habitableZone.innerR, sys.habitableZone.outerR);
            this.root.add(...this.hzRings);
        }
    }

    getPlanetEntry(name) {
        return this.planets.find((p) => p.mesh.userData.name === name) ?? null;
    }

    getStar() {
        return this.star;
    }

    setShowHabitableZone(show) {
        this.hzRings.forEach((r) => { r.visible = show; });
    }

    /** @param {string|null} planetName */
    setSelection(planetName) {
        this.selectedPlanet = planetName ?? null;
    }

    /** Génère la texture d'une planète en attente, la sélectionnée en priorité. */
    applyNextTexture() {
        if (!this.pendingTextures.length) return;
        let i = this.pendingTextures.findIndex((t) => t.cfg.name === this.selectedPlanet);
        if (i < 0) i = 0;
        const [{ mesh, cfg, index }] = this.pendingTextures.splice(i, 1);
        applyExoTexture(mesh, cfg, index);
    }

    update({ now, deltaFrames, damp }) {
        this.applyNextTexture();
        this.star.rotation.y += 0.0016 * deltaFrames;
        this.star.material.uniforms.uTime.value = now;
        this.planets.forEach((p) => {
            advanceOrbit(p, deltaFrames);
            p.arc.visible = true;
            p.mesh.rotation.y += 0.004 * p.rotDir * deltaFrames;
            if (p.clouds) p.clouds.rotation.y += 0.0028 * deltaFrames;
            if (p.atmosphere) p.atmosphere.rotation.y += 0.0010 * deltaFrames;
            fadeForSelection(p, this.selectedPlanet, damp);
            if (p.clouds) p.clouds.material.opacity = p.mesh.material.opacity * 0.52;
            if (p.atmosphere) p.atmosphere.material.opacity = p.mesh.material.opacity * 0.09;
        });
    }

    getInteractiveObjects() {
        return [this.star, ...this.planets.map((p) => p.mesh), ...this.planets.map((p) => p.proxy)];
    }

    setVisible(visible) {
        this.root.visible = visible;
    }

    dispose() {
        this.root.removeFromParent();
        disposeObject3D(this.root);
        this.planets = [];
        this.hzRings = [];
    }
}
