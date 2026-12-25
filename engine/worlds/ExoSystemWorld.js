import * as THREE from 'three';
import { randomStream } from '../../lib/testMode';
import { makeTrailArc } from '../geometry/primitives';
import { makeStarShaderMaterial } from '../materials/starShader';
import { buildExoPlanetBody, applyExoTexture, animateExoBody, systemSeed } from '../bodies/exoPlanet';
import { getOrbitalInclination } from '../scale/compressedScale';
import { disposeObject3D } from '../utils/dispose';
import { makePickProxy, makeHoverSprite, makeHabitableZone, advanceOrbit, fadeForSelection } from './planetParts';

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
        this.random = randomStream('exo'); // suite propre : captures de parité stables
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

        const sysSeed = systemSeed(sys.id);

        (sys.planets ?? []).forEach((cfg, pi) => {
            const orbitGroup = new THREE.Group();
            orbitGroup.rotation.x = getOrbitalInclination(cfg, 0);
            this.root.add(orbitGroup);
            const arc = makeTrailArc(cfg.r);
            orbitGroup.add(arc);
            const group = new THREE.Group();
            orbitGroup.add(group);
            const body = buildExoPlanetBody(cfg, pi, sysSeed); // même construction que le catalogue
            const { tiltGroup, mesh } = body;
            group.add(tiltGroup);
            mesh.userData = { type: 'planet', name: cfg.name, label: cfg.name.toUpperCase(), systemId: sys.id };
            if (cfg.visualType) this.pendingTextures.push({ mesh, cfg, index: pi });
            const proxy = makePickProxy(cfg.size, mesh.userData);
            tiltGroup.add(proxy);
            const hoverSprite = makeHoverSprite(sharedTextures.selectionRing);
            tiltGroup.add(hoverSprite);

            const angle = this.random() * Math.PI * 2;
            group.position.set(Math.cos(angle) * cfg.r, 0, Math.sin(angle) * cfg.r);
            this.planets.push(Object.assign(body, {
                orbitGroup, group, arc, proxy, hoverSprite,
                angle, r: cfg.r, speed: cfg.speed,
                orbitInclination: orbitGroup.rotation.x,
                size: cfg.size,
                massEarth: cfg.massEarth ?? 0,
            }));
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

    /** `textures: false` pendant un vol : générer une texture prend ≈ 50 ms et ferait saccader. */
    update({ now, deltaFrames, damp }, { textures = true } = {}) {
        if (textures) this.applyNextTexture();
        this.star.rotation.y += 0.0016 * deltaFrames;
        this.star.material.uniforms.uTime.value = now;
        this.planets.forEach((p) => {
            advanceOrbit(p, deltaFrames);
            p.arc.visible = true;
            fadeForSelection(p, this.selectedPlanet, damp);
            animateExoBody(p, deltaFrames);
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
