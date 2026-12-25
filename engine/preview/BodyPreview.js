import * as THREE from 'three';
import { PLANET_DATA, SHAPE_MODELS } from '../config';
import { PLANET_TEXTURES, MOON_BUMP } from '../materials/textureManifest';
import { defaultLoadTexture, applyBump, updateHalo } from '../materials/planetSurface';
import { defaultLoadShape } from '../geometry/shapeModel';
import { applySurfaceTexture } from '../worlds/planetParts';
import { disposeObject3D } from '../utils/dispose';
import { buildSolarPlanetBody, EARTH_EXTRAS, styleSolarRing, animateSolarBody } from '../bodies/solarPlanet';
import { buildExoPlanetBody, applyExoTexture, animateExoBody, systemSeed } from '../bodies/exoPlanet';
import { buildMoonBody, fitShape, moonTextureUrl, applyProceduralSurface } from '../bodies/moon';

const FOV = 30;
// Soleil loin en haut à gauche, devant : même lumière ponctuelle que l'orbite (les shaders
// de nuit et d'ombres lisent sa position).
const SUN_POSITION = new THREE.Vector3(-1, 0.55, 0.75).normalize().multiplyScalar(500);
const ENGLISH_NAMES = { mercury: 'mercure', earth: 'terre', saturn: 'saturne', pluto: 'pluton' };

const normalize = (v) => String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');

/** Ligne de PLANET_DATA d'une planète du catalogue (id français ou nom anglais), sinon null. */
export function solarConfigFor(body) {
    for (const key of [body?.id, body?.name, body?.englishName]) {
        const n = normalize(key);
        const name = ENGLISH_NAMES[n] ?? n;
        const cfg = PLANET_DATA.find((c) => c.name === name);
        if (cfg) return cfg;
    }
    return null;
}

/**
 * Un corps du catalogue dans sa propre petite scène, construit avec les fonctions de la vue
 * orbitale (engine/bodies). Rendu par PreviewRenderer.
 * kind : 'planet' (système solaire), 'exo' (planète d'un système NASA), 'moon'.
 */
export class BodyPreview {
    constructor({ kind, body, loadTexture = defaultLoadTexture, loadShape = defaultLoadShape }) {
        this.kind = kind;
        this.loadTexture = loadTexture;
        this.disposed = false;
        this.needsWork = false;
        this.scene = new THREE.Scene();
        this.scene.add(new THREE.AmbientLight(0x334466, 0.35));
        const light = new THREE.PointLight(0xfff5e0, 3.2, 0, 0);
        light.position.copy(SUN_POSITION);
        this.scene.add(light);

        if (kind === 'planet') this.buildSolar(body);
        else if (kind === 'exo') this.buildExo(body);
        else this.buildMoon(body, loadShape);

        /** Rapport cadre / rayon du corps : l'aperçu déborde de la sphère (anneaux, halo). */
        this.extent = this.frameRadius / this.radius;
        this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 1000);
        const distance = (this.frameRadius / Math.tan(THREE.MathUtils.degToRad(FOV / 2))) * 1.04;
        this.camera.position.set(0, this.frameRadius * 0.12, distance);
        this.camera.lookAt(0, 0, 0);
        this.root.updateWorldMatrix(true, true);
    }

    /** Charge une texture ; ignorée (et libérée) si l'aperçu a disparu entre-temps. */
    load(url, apply, opts) {
        this.loadTexture(url, (tex) => {
            if (this.disposed) { tex.dispose(); return; }
            apply(tex);
        }, () => {}, opts);
    }

    buildSolar(body) {
        const cfg = solarConfigFor(body);
        this.body = buildSolarPlanetBody(cfg);
        this.root = this.body.tiltGroup;
        this.scene.add(this.root);
        const set = PLANET_TEXTURES[cfg.name];
        if (set) {
            this.load(set.base, (tex) => {
                applySurfaceTexture(this.body.mesh.material, tex);
                applyBump(this.body.mesh.material, tex, set.bump);
            });
            Object.entries(EARTH_EXTRAS).forEach(([key, { color, apply }]) => {
                const url = set.extras?.[key];
                if (url) this.load(url, (tex) => apply(this.body, tex), color ? undefined : { color: false });
            });
        }
        const ring = this.body.ring;
        if (ring && cfg.rings.texturePath) {
            this.load(cfg.rings.texturePath, (tex) => {
                ring.material.map = tex;
                if (this.body.shadow) {
                    this.body.shadow.uRingMap.value = tex;
                    this.body.shadow.uHasRingMap.value = true;
                }
                styleSolarRing(ring, cfg.name);
            });
        }
        this.radius = cfg.size;
        this.frameRadius = cfg.size * (cfg.rings ? cfg.rings.outerScale ?? 2.4 : 1.06);
        this.animate = (dt) => animateSolarBody(this.body, dt, SUN_POSITION);
    }

    buildExo(planet) {
        const size = planet.size ?? 1;
        this.body = buildExoPlanetBody({ ...planet, size }, 0, systemSeed(planet.hostname ?? planet.name ?? ''));
        this.root = this.body.tiltGroup;
        this.scene.add(this.root);
        this.exoConfig = { ...planet, size };
        this.needsWork = !!planet.visualType; // texture ≈ 50 ms : une par image (PreviewRenderer)
        this.radius = size;
        this.frameRadius = size * (planet.rings ? planet.rings.outerScale ?? 2.32 : 1.06);
        this.animate = (dt) => animateExoBody(this.body, dt);
    }

    buildMoon(moon, loadShape) {
        this.body = buildMoonBody(moon, 1, 48);
        this.root = new THREE.Group();
        this.root.add(this.body.mesh);
        this.scene.add(this.root);
        const { mesh } = this.body;
        const url = moonTextureUrl(moon.id);
        if (url) {
            this.load(url, (tex) => {
                applySurfaceTexture(mesh.material, tex);
                applyBump(mesh.material, tex, MOON_BUMP);
            });
        } else {
            this.moonBody = moon;
            this.needsWork = true; // surface procédurale ≈ 50 ms : une par image (PreviewRenderer)
        }
        const shapeUrl = SHAPE_MODELS[moon.id];
        if (shapeUrl) {
            loadShape(shapeUrl, (geo) => {
                if (this.disposed) { geo.dispose(); return; }
                fitShape(mesh, geo);
                this.frameRadius = mesh.userData.renderRadius * 1.02;
                this.fitCamera();
            }, () => {});
        }
        this.radius = 1;
        this.frameRadius = (mesh.userData.renderRadius ?? 1) * 1.06;
        this.animate = (dt) => {
            mesh.rotation.y -= 0.008 * dt;
            if (this.body.halo) updateHalo(this.body.halo, SUN_POSITION);
        };
    }

    fitCamera() {
        const distance = (this.frameRadius / Math.tan(THREE.MathUtils.degToRad(FOV / 2))) * 1.04;
        this.camera.position.set(0, this.frameRadius * 0.12, distance);
        this.camera.lookAt(0, 0, 0);
    }

    /** Travail lourd différé (texture d'exoplanète, surface d'une lune sans photo). */
    work() {
        if (!this.needsWork || this.disposed) return;
        this.needsWork = false;
        if (this.moonBody) applyProceduralSurface(this.body.mesh, this.moonBody);
        else applyExoTexture(this.body.mesh, this.exoConfig, 0);
    }

    /** @param {number} deltaFrames images à 60 i/s écoulées */
    update(deltaFrames) {
        if (this.disposed) return;
        this.animate(deltaFrames);
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        disposeObject3D(this.scene); // les textures partagées (cache des exoplanètes) restent
        this.scene.clear();
    }
}
