import * as THREE from 'three';
import { random } from '../../lib/testMode';
import { PLANET_DATA } from '../config';
import { makeTrailArc, makeSphere } from '../geometry/primitives';
import { primeBoilingMesh } from '../geometry/boiling';
import { makePlanetRings } from '../materials/planetLayers';
import { getCompressedPlanetRadius, getCompressedPlanetSpeed, getOrbitalInclination } from '../scale/compressedScale';
import { disposeObject3D } from '../utils/dispose';
import { PLANET_TEXTURES } from '../materials/textureManifest';
import {
    defaultLoadTexture, applyBump, makeCloudLayer, makeAtmosphereHalo, updateHalo, HD_MIN_TEXTURE_SIZE,
} from '../materials/planetSurface';
import { withNightLights } from '../materials/nightSide';
import { withOceanGlint, makeOceanUniforms, OCEAN_SHININESS, OCEAN_SPECULAR } from '../materials/oceanGlint';
import { makeShadowUniforms, patchRingShadow, patchPlanetShadow } from '../materials/ringShadows';
import {
    makePickProxy, makeHoverSprite, makeHabitableZone, advanceOrbit, fadeForSelection, applySurfaceTexture,
} from './planetParts';

// Zone habitable du Soleil (L = 1) : 0,953 → 1,374 UA, avec 1 UA = 16 unités.
const SOLAR_HZ = { inner: 0.953 * 16, outer: 1.374 * 16 };
/** Planètes gardées en 4K à la fois (au-delà, la plus ancienne repasse en 2K : mémoire GPU). */
const MAX_HD_PLANETS = 2;

/**
 * Le système solaire à échelle compressée : Soleil, 9 planètes, astéroïdes nommés et ceinture.
 * Construit (ou reconstruit) par setData ; sans données d'API, les valeurs par défaut s'appliquent.
 */
export class SolarSystemWorld {
    /** @param {{ scene: THREE.Scene, sharedTextures: { selectionRing: THREE.Texture }, onSunTexture?: Function }} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.root = null;
        this.planets = {};
        this.asteroids = [];
        this.hzRings = [];
        this.sun = null;
        this.showHabitableZone = true;
        this.selection = { planet: null, moon: null, asteroid: null };
        this.source = { planets: undefined, asteroids: undefined };
        this.hdState = {}; // nom → 'loading' | 'done' | 'failed' (remis à zéro à chaque construction)
        this.hdOrder = []; // planètes en 4K, de la plus ancienne à la plus récente
        this.extrasRequested = new Set(); // cartes de la Terre : demandées une seule fois par construction
    }

    loadTexture(url, onLoad, onError, opts) {
        (this.ctx.loadTexture ?? defaultLoadTexture)(url, onLoad, onError, opts);
    }

    /** (Re)construit le système si la liste de planètes ou d'astéroïdes a changé. */
    setData({ planets = this.source.planets ?? [], asteroids = this.source.asteroids ?? [] } = {}) {
        if (this.root && planets === this.source.planets && asteroids === this.source.asteroids) return;
        const wasVisible = this.root?.visible ?? false;
        this.disposeContent();
        this.source = { planets, asteroids };
        this.build(planets, asteroids);
        this.root.visible = wasVisible;
    }

    build(planets, asteroids) {
        const { scene, sharedTextures } = this.ctx;
        const generation = (this.generation = (this.generation ?? 0) + 1);
        this.root = new THREE.Group();
        this.root.visible = false;
        scene.add(this.root);

        const sun = makeSphere(5.5, '#ffe880', '#000000');
        sun.material.emissive.set(0xffaa22);
        sun.material.emissiveIntensity = 2.5;
        sun.userData = { type: 'star', systemId: 'solar', label: 'Soleil' };
        primeBoilingMesh(sun);
        this.sun = sun;
        this.root.add(sun);

        this.hzRings = makeHabitableZone(SOLAR_HZ.inner, SOLAR_HZ.outer);
        this.root.add(...this.hzRings);
        this.setShowHabitableZone(this.showHabitableZone);

        PLANET_DATA.forEach((cfg) => {
            const r = getCompressedPlanetRadius(cfg.name, planets);
            const speed = getCompressedPlanetSpeed(cfg.name, planets);
            const orbitGroup = new THREE.Group();
            orbitGroup.rotation.x = getOrbitalInclination(planets.find((planet) => planet.id === cfg.name), 0);
            this.root.add(orbitGroup);

            const arc = makeTrailArc(r);
            orbitGroup.add(arc);
            const group = new THREE.Group();
            orbitGroup.add(group);
            const tiltGroup = new THREE.Group();
            tiltGroup.rotation.z = THREE.MathUtils.degToRad(cfg.tilt);
            group.add(tiltGroup);

            const mesh = makeSphere(cfg.size, cfg.color, cfg.emissive, 48);
            mesh.userData = { type: 'planet', name: cfg.name, systemId: 'solar' };
            if (PLANET_TEXTURES[cfg.name]?.extras?.night) withNightLights(mesh.material);
            tiltGroup.add(mesh);
            const proxy = makePickProxy(cfg.size, { type: 'planet', name: cfg.name, systemId: 'solar' });
            tiltGroup.add(proxy);
            const hoverSprite = makeHoverSprite(sharedTextures.selectionRing);
            tiltGroup.add(hoverSprite);
            const halo = cfg.atmosphere ? makeAtmosphereHalo(cfg.size, cfg.atmosphere) : null;
            if (halo) tiltGroup.add(halo);
            let ring = null;
            if (cfg.rings) {
                ring = makePlanetRings(cfg.size, cfg.rings);
                tiltGroup.add(ring);
            }

            let shadow = null;
            if (ring && cfg.rings.texturePath) { // anneau opaque (Saturne) : ombres réciproques
                shadow = makeShadowUniforms();
                patchRingShadow(mesh.material, shadow);
                patchPlanetShadow(ring.material, shadow);
            }

            const angle = random() * Math.PI * 2;
            group.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
            this.planets[cfg.name] = { orbitGroup, group, mesh, arc, ring, halo, shadow, proxy, hoverSprite, angle, r, speed, rotDir: cfg.rotDir };
        });

        this.buildAsteroids(planets, asteroids);
        this.hdState = {};
        this.hdOrder = [];
        this.extrasRequested = new Set();
        this.loadTextures(generation);
        if (this.selection.planet) this.upgradeToHd(this.selection.planet);
    }

    buildAsteroids(planets, asteroids) {
        const marsR = getCompressedPlanetRadius('mars', planets);
        const jupiterR = getCompressedPlanetRadius('jupiter', planets);
        const inner = marsR + (jupiterR - marsR) * 0.28;
        const outer = marsR + (jupiterR - marsR) * 0.62;

        asteroids.forEach((asteroid, i) => {
            const spread = Math.max(outer - inner, 1.5);
            const r = inner + (i / Math.max(asteroids.length - 1, 1)) * spread + ((i % 3) - 1) * 0.22;
            const size = THREE.MathUtils.clamp((asteroid.meanRadius ?? 40) / 900, 0.035, 0.18);
            const mesh = makeSphere(size, '#a59a8a', '#120f0b', 18);
            const angle = random() * Math.PI * 2;
            const y = ((i % 5) - 2) * 0.08;
            mesh.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
            mesh.userData = { type: 'asteroid', name: asteroid.id };
            this.root.add(mesh);
            this.asteroids.push({ mesh, angle, r, speed: 0.004 + (i % 5) * 0.0005, y });
        });

        const belt = new THREE.Mesh(
            new THREE.RingGeometry(inner, outer, 128),
            new THREE.MeshBasicMaterial({ color: 0xa59a8a, side: THREE.DoubleSide, transparent: true, opacity: 0.03, depthWrite: false })
        );
        belt.rotation.x = -Math.PI / 2;
        this.root.add(belt);
    }

    loadTextures(generation) {
        const current = () => generation === this.generation && this.root;

        Object.keys(this.planets).forEach((name) => {
            const set = PLANET_TEXTURES[name];
            if (!set) return;
            this.loadTexture(set.base, (tex) => {
                const planet = current() && this.planets[name];
                if (!planet) { tex.dispose(); return; }
                if (this.hdState[name] === 'done') { tex.dispose(); return; } // la 4K est déjà là
                const mat = planet.mesh.material;
                const old = mat.map; // une 4K déjà rétrogradée : libérée
                applySurfaceTexture(mat, tex);
                applyBump(mat, tex, set.bump);
                if (old && old !== tex) old.dispose();
            });
        });

        this.loadTexture('/textures/stars/soleil.jpg', (tex) => {
            if (!current()) { tex.dispose(); return; }
            tex.userData.shared = true; // aussi portée par le Soleil de la galaxie, qui la libère
            const mat = this.sun.material;
            mat.map = tex;
            mat.emissiveMap = tex;
            mat.color.set(0xffffff);
            mat.emissive.set(0xffffff);
            mat.needsUpdate = true;
            this.ctx.onSunTexture?.(tex);
        });

        PLANET_DATA.forEach((cfg) => {
            if (!cfg.rings?.texturePath) return;
            this.loadTexture(cfg.rings.texturePath, (tex) => {
                const ring = current() && this.planets[cfg.name]?.ring;
                if (!ring) { tex.dispose(); return; }
                const shadow = this.planets[cfg.name].shadow;
                if (ring.userData.hdMap) tex.dispose(); // le 4K est déjà là
                else {
                    const old = ring.material.map;
                    if (old && old !== tex) old.dispose();
                    ring.material.map = tex;
                    if (shadow) shadow.uRingMap.value = tex;
                }
                if (shadow) shadow.uHasRingMap.value = true;
                if (cfg.name === 'saturne') {
                    ring.material.color.set('#fff4d0');
                    ring.material.opacity = 0.92;
                    ring.userData.baseOpacity = 0.92;
                } else {
                    ring.material.color.set(0xffffff);
                }
                ring.material.alphaTest = 0.02;
                ring.material.needsUpdate = true;
            });
        });
    }

    getPlanetEntry(id) {
        return this.planets[id] ?? null;
    }

    getStar() {
        return this.sun;
    }

    setShowHabitableZone(show) {
        this.showHabitableZone = show;
        this.hzRings.forEach((r) => { r.visible = show; });
    }

    /** @param {{ planet?: string|null, moon?: string|null, asteroid?: string|null }} selection */
    setSelection(selection = {}) {
        this.selection = { planet: null, moon: null, asteroid: null, ...selection };
        if (this.selection.planet) this.upgradeToHd(this.selection.planet);
    }

    /** Cartes 4K (et cartes de la Terre) chargées une seule fois, à la première sélection. */
    upgradeToHd(name) {
        const set = PLANET_TEXTURES[name];
        if (!this.root || !set?.hd || this.hdState[name]) return;
        if ((this.ctx.maxTextureSize ?? HD_MIN_TEXTURE_SIZE) < HD_MIN_TEXTURE_SIZE) return;
        this.hdState[name] = 'loading';
        const generation = this.generation;
        const target = () => generation === this.generation && this.root && this.planets[name];
        const onArrive = (apply) => (tex) => {
            const planet = target();
            if (!planet) { tex.dispose(); return; }
            apply(planet, planet.mesh.material, tex);
        };
        const onError = () => { if (generation === this.generation) this.hdState[name] = 'failed'; };

        this.loadTexture(set.hd, onArrive((planet, mat, tex) => {
            const old = mat.map;
            applySurfaceTexture(mat, tex);
            applyBump(mat, tex, set.bump);
            if (old && old !== tex) old.dispose();
            this.hdState[name] = 'done';
            this.hdOrder = [...this.hdOrder.filter((n) => n !== name), name];
            this.evictHd();
        }), onError);

        if (set.ringHd) {
            this.loadTexture(set.ringHd, onArrive((planet, mat, tex) => {
                const ringMat = planet.ring.material;
                const old = ringMat.map;
                ringMat.map = tex;
                planet.ring.userData.hdMap = true;
                ringMat.needsUpdate = true;
                if (planet.shadow) planet.shadow.uRingMap.value = tex;
                if (old && old !== tex) old.dispose();
            }));
        }

        const extras = set.extras;
        if (!extras || this.extrasRequested.has(name)) return;
        this.extrasRequested.add(name);
        const warn = (url) => () => console.warn(`Texture introuvable : ${url}`);
        this.loadTexture(extras.night, onArrive((planet, mat, tex) => {
            mat.emissiveMap = tex;
            mat.emissive.set(0xffffff);
            mat.emissiveIntensity = 1.2;
            mat.needsUpdate = true;
        }), warn(extras.night));
        this.loadTexture(extras.specular, onArrive((planet, mat, tex) => {
            mat.specularMap = tex;
            mat.specular.copy(OCEAN_SPECULAR);
            mat.shininess = OCEAN_SHININESS; // reflet large, fragmenté par les vagues
            planet.ocean = makeOceanUniforms();
            withOceanGlint(mat, planet.ocean);
        }), warn(extras.specular), { color: false });
        this.loadTexture(extras.normal, onArrive((planet, mat, tex) => {
            mat.normalMap = tex;
            mat.normalScale.set(0.8, 0.8);
            mat.needsUpdate = true;
        }), warn(extras.normal), { color: false });
        this.loadTexture(extras.clouds, onArrive((planet, mat, tex) => {
            planet.clouds = makeCloudLayer(planet.mesh.geometry.parameters.radius, tex);
            planet.mesh.parent.add(planet.clouds);
        }), warn(extras.clouds), { color: false });
    }

    /** Au-delà de MAX_HD_PLANETS planètes en 4K, la plus ancienne non sélectionnée repasse en 2K. */
    evictHd() {
        while (this.hdOrder.length > MAX_HD_PLANETS) {
            const victim = this.hdOrder.find((n) => n !== this.selection.planet);
            if (!victim) return;
            this.hdOrder = this.hdOrder.filter((n) => n !== victim);
            this.downgradeToBase(victim);
        }
    }

    /**
     * Recharge la 2K (carte et anneau) puis libère la 4K ; une re-sélection redemande la 4K.
     * Les cartes de la Terre (nuit, nuages…) restent.
     */
    downgradeToBase(name) {
        const set = PLANET_TEXTURES[name];
        delete this.hdState[name];
        const generation = this.generation;
        const target = () => generation === this.generation && this.root && this.hdState[name] !== 'done' && this.planets[name];
        this.loadTexture(set.base, (tex) => {
            const planet = target();
            if (!planet) { tex.dispose(); return; } // reconstruit, ou la 4K est revenue entre-temps
            const mat = planet.mesh.material;
            const old = mat.map;
            applySurfaceTexture(mat, tex);
            applyBump(mat, tex, set.bump);
            if (old && old !== tex) old.dispose();
        });
        const ringPath = PLANET_DATA.find((cfg) => cfg.name === name)?.rings?.texturePath;
        if (!set.ringHd || !ringPath) return;
        this.loadTexture(ringPath, (tex) => {
            const planet = target();
            if (!planet?.ring) { tex.dispose(); return; }
            const ringMat = planet.ring.material;
            const old = ringMat.map;
            ringMat.map = tex;
            ringMat.needsUpdate = true;
            planet.ring.userData.hdMap = false;
            if (planet.shadow) planet.shadow.uRingMap.value = tex;
            if (old && old !== tex) old.dispose();
        });
    }

    /** Planète la plus proche de la caméra, distance mesurée à sa surface. */
    findNearestPlanet(cameraPosition) {
        const pos = new THREE.Vector3();
        let nearest = { id: null, distanceToSurface: Infinity };
        Object.entries(this.planets).forEach(([id, entry]) => {
            entry.group.getWorldPosition(pos);
            const d = cameraPosition.distanceTo(pos) - entry.mesh.geometry.parameters.radius;
            if (d < nearest.distanceToSurface) nearest = { id, distanceToSurface: d };
        });
        return nearest;
    }

    update({ deltaFrames, damp }) {
        if (!this.root) return;
        const { planet: sel, asteroid: selAsteroid } = this.selection;
        const sunPos = this.sun.getWorldPosition(this.sunWorld ??= new THREE.Vector3());
        PLANET_DATA.forEach((cfg) => {
            const p = this.planets[cfg.name];
            if (!p) return;
            advanceOrbit(p, deltaFrames);
            p.mesh.rotation.y += 0.004 * cfg.rotDir * deltaFrames;
            fadeForSelection(p, sel, damp);
            if (p.halo) {
                updateHalo(p.halo, sunPos);
                p.halo.material.uniforms.uOpacity.value = p.mesh.material.opacity;
            }
            if (p.shadow) this.updateShadow(p, sunPos);
            if (p.ocean) p.ocean.uTime.value += 0.01 * deltaFrames;
            if (p.clouds) {
                p.clouds.rotation.y += 0.0055 * cfg.rotDir * deltaFrames;
                p.clouds.material.opacity = p.clouds.userData.baseOpacity * p.mesh.material.opacity;
            }
        });

        this.asteroids.forEach((a) => {
            a.angle += a.speed * deltaFrames;
            a.mesh.position.set(Math.cos(a.angle) * a.r, a.y, Math.sin(a.angle) * a.r);
            const isSel = a.mesh.userData.name === selAsteroid;
            const target = sel ? 0 : (selAsteroid ? (isSel ? 1 : 0.25) : 0.85);
            a.mesh.material.opacity = THREE.MathUtils.lerp(a.mesh.material.opacity, target, damp(0.08));
        });
    }

    updateShadow(p, sunPos) {
        const u = p.shadow;
        const scale = p.mesh.getWorldScale(this.tmpScale ??= new THREE.Vector3()).x;
        u.uSunWorld.value.copy(sunPos);
        p.mesh.getWorldPosition(u.uPlanetCenter.value);
        u.uPlanetRadius.value = p.mesh.geometry.parameters.radius * scale;
        p.ring.updateWorldMatrix(true, false);
        u.uRingNormal.value.set(0, 0, 1).transformDirection(p.ring.matrixWorld);
        u.uRingInner.value = p.ring.geometry.parameters.innerRadius * scale;
        u.uRingOuter.value = p.ring.geometry.parameters.outerRadius * scale;
        u.uRingOpacity.value = p.ring.material.opacity;
    }

    getInteractiveObjects() {
        if (!this.root) return [];
        const entries = Object.values(this.planets);
        return [
            this.sun,
            ...entries.map((p) => p.mesh),
            ...entries.map((p) => p.proxy),
            ...this.asteroids.map((a) => a.mesh),
        ];
    }

    setVisible(visible) {
        if (this.root) this.root.visible = visible;
    }

    disposeContent() {
        if (!this.root) return;
        this.root.removeFromParent();
        disposeObject3D(this.root);
        this.root = null;
        this.planets = {};
        this.asteroids = [];
        this.hzRings = [];
        this.sun = null;
    }

    dispose() {
        this.disposeContent();
        this.generation = (this.generation ?? 0) + 1;
    }
}
