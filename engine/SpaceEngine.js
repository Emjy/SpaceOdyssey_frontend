import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PLANET_DATA, GALAXY_IDLE_FPS, SOLAR_SYSTEM_IDLE_FPS } from './config';
import { Emitter } from './core/events';
import { RenderLoop } from './core/RenderLoop';
import { createRenderer } from './core/createRenderer';
import { CameraRig } from './camera/CameraRig';
import { GalaxyTransition } from './camera/GalaxyTransition';
import { PointerInput } from './input/PointerInput';
import { createSceneInteraction } from './input/sceneInteraction';
import { makeStarSpriteTexture, makeSelectionRingTexture } from './materials/sprites';
import { makeStarfield } from './geometry/starfield';
import { GalaxyWorld } from './worlds/GalaxyWorld';
import { SolarSystemWorld } from './worlds/SolarSystemWorld';
import { ExoSystemWorld } from './worlds/ExoSystemWorld';
import { MoonSystem } from './worlds/MoonSystem';
import { makeStarLights, animateStar } from './worlds/starLight';
import { applySelectionFocus, focusMoon, getMinDistance } from './camera/focus';
import { disposeObject3D } from './utils/dispose';
import { isTestMode, now as clockNow } from '../lib/testMode';

const EMPTY_SELECTION = { planet: null, moon: null, asteroid: null };

/**
 * Moteur 3D de Space Odyssey, sans React ni appel réseau.
 *
 * L'interface pousse des données (`setData`, `setMoons`), un état de vue (`setView`) et des
 * commandes de caméra (`resetView`, `topView`, `sideView`, `focusStar`). Le moteur renvoie :
 * - `'select'` `{ type: 'planet'|'moon'|'asteroid'|'star'|'galaxy-star', id, systemId?, parentId? }` ;
 * - `'proximityPlanet'` `(id | null)` : planète du système solaire à moins de 10 unités ;
 * - `'overlay'` `(0..1)` : voile noir des transitions ;
 * - `'tooltip'` `({ text, x, y } | null)`.
 */
export class SpaceEngine {
    /**
     * @param {HTMLElement} container élément qui reçoit le canvas
     * @param {{ rendererFactory?: Function, scheduler?: object, now?: () => number }} [options]
     *   injectables pour les tests.
     */
    constructor(container, { rendererFactory = createRenderer, scheduler, now = clockNow } = {}) {
        this.container = container;
        this.emitter = new Emitter();
        this.view = { system: null, galaxyKey: null, selection: EMPTY_SELECTION, externalGalaxy: null, showHabitableZone: true, paused: false };
        this.data = { planets: [], asteroids: [], starSystems: [], galaxies: [] };
        this.overlay = 0;
        this.proximityPlanet = null;
        this.moonParams = { hostPlanet: null, moons: [], count: 0 };
        this.moonsDirty = false;

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(50, 1, 0.005, 2000);
        this.rendererHandle = rendererFactory(container);
        this.renderer = this.rendererHandle.renderer;

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableZoom = false; // zoom vers le curseur géré par CameraRig
        this.controls.enablePan = false;
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.rotateSpeed = 0.65;
        this.onControlsInteraction = () => this.loop.boost();
        this.controls.addEventListener('start', this.onControlsInteraction);
        this.controls.addEventListener('change', this.onControlsInteraction);
        this.rig = new CameraRig(this.camera, this.controls);
        this.transition = new GalaxyTransition(this.camera, this.controls);

        const selectionRing = makeSelectionRingTexture();
        selectionRing.userData.shared = true;
        this.sharedTextures = { starSprite: makeStarSpriteTexture(), selectionRing };
        this.scene.add(makeStarfield(this.sharedTextures.starSprite));

        this.ctx = {
            scene: this.scene,
            camera: this.camera,
            sharedTextures: this.sharedTextures,
            onSunTexture: (tex) => this.galaxy.setSunTexture(tex),
        };
        this.galaxy = new GalaxyWorld(this.ctx).build();
        this.exo = null;
        const { ambient, starLight } = makeStarLights();
        this.starLight = starLight;
        this.scene.add(ambient, starLight);
        this.solar = new SolarSystemWorld(this.ctx);
        this.moons = new MoonSystem();

        this.loop = new RenderLoop({
            onFrame: (frame) => this.renderFrame(frame),
            ...(scheduler ? { scheduler } : {}),
            now,
            idleFps: GALAXY_IDLE_FPS,
            isActive: () => this.input.isDown || this.transition.active,
        });
        this.interaction = createSceneInteraction(this);
        this.input = new PointerInput(container, { camera: this.camera, ...this.interaction });

        this.onResize = () => this.resize();
        this.onVisibilityChange = () => {
            this.loop.setHidden(document.hidden);
            this.loop.boost();
        };
        window.addEventListener('resize', this.onResize);
        document.addEventListener('visibilitychange', this.onVisibilityChange);
        this.loop.setHidden(document.hidden);
        this.resize();
        this.rig.preset('galaxy');
        this.loop.start();
    }

    /** S'abonne à un événement du moteur ; renvoie la fonction de désabonnement. */
    on(type, fn) { return this.emitter.on(type, fn); }

    /** Se désabonne d'un événement. */
    off(type, fn) { this.emitter.off(type, fn); }

    /** Ajuste caméra et renderer à la taille du conteneur (taille nulle traitée comme 1×1). */
    resize() {
        const { width, height } = this.rendererHandle.resize();
        this.camera.aspect = Math.max(1, width) / Math.max(1, height);
        this.camera.updateProjectionMatrix();
        this.loop.boost();
    }

    /**
     * Données du ciel. Chaque clé est facultative ; les systèmes déjà connus ne sont pas recréés.
     * @param {{ planets?: object[], asteroids?: object[], starSystems?: object[], galaxies?: object[] }} data
     */
    setData(data = {}) {
        // Seules les clés dont la référence change déclenchent du travail : l'adaptateur
        // renvoie tout à chaque fois, et relancer la sélection de galaxie ou les lunes
        // ferait clignoter l'image de galaxie et sauter la caméra.
        const changed = (key) => key in data && data[key] !== this.data[key];
        const starSystemsChanged = changed('starSystems');
        const galaxiesChanged = changed('galaxies');
        const bodiesChanged = changed('planets') || changed('asteroids');
        this.data = { ...this.data, ...data };
        if (starSystemsChanged && data.starSystems) {
            this.galaxy.addStarMarkers(data.starSystems);
            this.syncExoSystem();
        }
        if (galaxiesChanged) this.applyGalaxySelection();
        if (bodiesChanged) {
            this.solar.setData({ planets: this.data.planets, asteroids: this.data.asteroids });
            this.solar.setSelection(this.view.selection);
            this.moonsDirty = true;
        }
    }

    /**
     * Lunes affichées autour d'une planète du système solaire (appliqué à l'image suivante).
     * @param {{ hostPlanet: string|null, moons: object[], count: number }} params
     *   moons : objets de l'API (ou { id } en attendant leurs données) ; count : nombre affiché,
     *   la lune sélectionnée s'ajoute même au-delà.
     */
    setMoons(params) {
        const next = { hostPlanet: null, moons: [], count: 0, ...params };
        const prev = this.moonParams;
        if (next.hostPlanet === prev.hostPlanet && next.moons === prev.moons && next.count === prev.count) return;
        this.moonParams = next;
        this.moonsDirty = true;
    }

    /**
     * État de vue (fusion partielle). Les changements sont appliqués dans l'ordre de l'ancien
     * composant : galaxie, système, sélection (planète, lune, astéroïde), puis caméra du mode.
     * @param {{ system?: string|null, galaxyKey?: string|null, externalGalaxy?: object|null,
     *           selection?: { planet?: string|null, moon?: string|null, asteroid?: string|null },
     *           showHabitableZone?: boolean, paused?: boolean }} view
     *   system : `'solar'`, id d'exo-système, ou null pour la Voie lactée ;
     *   galaxyKey : sélection du menu des galaxies (`'galaxy:<id>'`).
     */
    setView(view = {}) {
        const prev = this.view;
        const next = { ...prev, ...view, selection: { ...EMPTY_SELECTION, ...(view.selection ?? prev.selection) } };
        this.view = next;
        const galaxyModeChanged = (prev.system == null) !== (next.system == null);

        if (next.externalGalaxy !== prev.externalGalaxy && next.externalGalaxy) this.rig.preset('external-galaxy');
        if (next.externalGalaxy !== prev.externalGalaxy || next.galaxyKey !== prev.galaxyKey) this.applyGalaxySelection();
        if (next.system !== prev.system) this.syncExoSystem();
        if ('paused' in view) this.loop.setPaused(!!next.paused);
        if (next.showHabitableZone !== prev.showHabitableZone) {
            this.solar.setShowHabitableZone(next.showHabitableZone);
            this.exo?.setShowHabitableZone(next.showHabitableZone);
        }

        this.solar.setSelection(next.selection);
        this.exo?.setSelection(next.selection.planet);
        applySelectionFocus(this, prev.selection, next.selection);
        if (next.selection.moon !== prev.selection.moon) this.moonsDirty = true;

        if (galaxyModeChanged || next.system !== prev.system) this.applyModeCamera();
        this.loop.setIdleFps(this.isGalaxyMode() ? GALAXY_IDLE_FPS : SOLAR_SYSTEM_IDLE_FPS);
        this.loop.boost(); // 60 FPS pendant les mouvements de caméra qui suivent un changement de vue
    }

    /** Vue d'ensemble du système visité (sans effet pendant une transition). */
    focusStar() {
        if (this.transition.active) return;
        this.rig.preset('solar-default');
        this.setOverlay(0);
    }

    /** Vue orbitale au-dessus de la cible (vue d'ensemble depuis la galaxie). */
    resetView() { this.applyPreset('reset', { galaxy: this.isGalaxyMode() }); }

    /** Vue du dessus du système. */
    topView() { this.applyPreset('top'); }

    /** Vue de face du système. */
    sideView() { this.applyPreset('side'); }

    applyPreset(name, options) {
        this.rig.preset(name, options);
        this.transition.cancel();
        this.setOverlay(0);
        this.loop.boost();
    }

    isGalaxyMode() {
        return this.view.system == null;
    }

    applyGalaxySelection() {
        this.galaxy.setSelection({
            selectedMilkyWay: this.view.galaxyKey,
            externalGalaxy: this.view.externalGalaxy,
            galaxies: this.data.galaxies,
        });
    }

    /** Caméra à l'entrée d'un mode : galaxie, arrivée animée après une approche, ou vue d'ensemble. */
    applyModeCamera() {
        this.emitter.emit('tooltip', null);
        if (this.isGalaxyMode()) {
            this.transition.cancel();
            this.setOverlay(0);
            this.rig.preset('galaxy');
            return;
        }
        if (this.transition.awaitingSystem) {
            this.rig.preset('intro');
            this.transition.beginArrival();
            this.rig.setDistances({ target: this.transition.introEnd.length() });
            this.setOverlay(1);
            return;
        }
        this.transition.cancel(); // un changement de système interrompt une approche en cours
        this.rig.preset('solar-default');
        this.setOverlay(0);
    }

    /** Un seul exo-système vivant : celui de view.system (les autres sont libérés). */
    syncExoSystem() {
        const id = this.view.system;
        if (this.exo && this.exo.system.id === id) return;
        if (this.exo) {
            this.exo.dispose();
            this.exo = null;
        }
        if (!id || id === 'solar') return;
        const system = this.data.starSystems.find((sys) => sys.id === id);
        if (!system) return;
        this.exo = new ExoSystemWorld(this.ctx, system);
        this.exo.setShowHabitableZone(this.view.showHabitableZone);
        this.exo.setSelection(this.view.selection.planet);
    }

    flushMoons() {
        if (!this.moonsDirty) return;
        this.moonsDirty = false;
        const { hostPlanet, moons, count } = this.moonParams;
        this.moons.setMoons({
            hostEntry: this.solar.getPlanetEntry(hostPlanet),
            hostBody: this.data.planets.find((planet) => planet.id === hostPlanet),
            hostConfig: PLANET_DATA.find((cfg) => cfg.name === hostPlanet),
            moons,
            count,
            selectedMoon: this.view.selection.moon,
        });
        if (this.view.selection.moon) focusMoon(this, this.view.selection.moon);
    }

    setOverlay(opacity) {
        const value = THREE.MathUtils.clamp(opacity, 0, 1);
        if (value === this.overlay) return;
        this.overlay = value;
        this.emitter.emit('overlay', value);
    }

    /** Objets cliquables du mode courant. */
    getInteractiveObjects() {
        if (this.isGalaxyMode()) return this.galaxy.getInteractiveObjects();
        if (this.exo) return this.exo.getInteractiveObjects();
        if (this.view.system === 'solar') return [...this.solar.getInteractiveObjects(), ...this.moons.getInteractiveObjects()];
        return [];
    }

    renderFrame(frame) {
        this.flushMoons();
        const galaxyMode = this.isGalaxyMode();
        this.galaxy.setVisible(galaxyMode);
        this.solar.setVisible(!galaxyMode && this.view.system === 'solar');
        this.exo?.setVisible(!galaxyMode);

        if (galaxyMode) {
            this.galaxy.update(frame);
            this.updateGalaxyCamera(frame);
        } else if (this.transition.phase === 'solar-arrival') {
            const { overlay, arrived } = this.transition.update(frame);
            this.setOverlay(overlay);
            if (arrived) {
                const entry = this.findPlanetEntry(this.view.selection.planet);
                if (!entry || !this.rig.focusOn(entry.mesh)) this.rig.holdDistance();
            }
        } else {
            this.controls.enableRotate = true;
            this.controls.enablePan = false;
            this.updateSystems(frame);
        }
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
        if (isTestMode() && window.__SPACE_TEST__) window.__SPACE_TEST__.ready = true;
    }

    updateGalaxyCamera(frame) {
        if (this.transition.phase !== 'galaxy-approach') {
            this.controls.enabled = false; // zoom et rotation gérés à la main en vue galaxie
            this.setOverlay(0);
            return;
        }
        const { overlay, done } = this.transition.update(frame);
        this.setOverlay(overlay);
        if (done) this.emitter.emit('select', { type: 'galaxy-star', id: done, systemId: done });
    }

    updateSystems(frame) {
        const star = this.exo?.getStar() ?? this.solar.getStar();
        if (star) animateStar(star, this.starLight, frame.now, frame.deltaFrames);
        this.solar.update(frame);
        this.exo?.update(frame);
        this.moons.update(frame);
        this.followSelection();
        this.updateProximity();
        const { planet, moon, asteroid } = this.view.selection;
        this.rig.update(frame, { minDist: this.getMinDistance(), instant: !!moon, free: !planet && !moon && !asteroid });
    }

    getMinDistance() {
        return getMinDistance(this);
    }

    findPlanetEntry(name) {
        if (!name) return null;
        return this.solar.getPlanetEntry(name) ?? this.exo?.getPlanetEntry(name) ?? null;
    }

    /** La caméra suit l'objet sélectionné (lune, puis astéroïde, puis planète). */
    followSelection() {
        const { planet, moon, asteroid } = this.view.selection;
        const pos = (this.followPos ??= new THREE.Vector3());
        if (moon) {
            const entry = this.moons.getMoonEntry(moon);
            if (entry) { entry.mesh.getWorldPosition(pos); this.rig.followTarget(pos); }
        } else if (asteroid) {
            const entry = this.solar.asteroids.find((a) => a.mesh.userData.name === asteroid);
            if (entry) this.rig.followTarget(pos.copy(entry.mesh.position));
        } else if (planet) {
            const entry = this.findPlanetEntry(planet);
            if (entry) { entry.group.getWorldPosition(pos); this.rig.followTarget(pos); }
        }
    }

    /** Émet 'proximityPlanet' quand la planète à moins de 10 unités (sans sélection) change. */
    updateProximity() {
        const { planet, moon, asteroid } = this.view.selection;
        let next = null;
        if (!planet && !moon && !asteroid) {
            const nearest = this.solar.findNearestPlanet(this.camera.position);
            next = nearest.distanceToSurface <= 10 ? nearest.id : null;
        }
        if (next !== this.proximityPlanet) {
            this.proximityPlanet = next;
            this.emitter.emit('proximityPlanet', next);
        }
    }

    /** Arrête la boucle et libère toute la mémoire GPU ; le canvas est retiré du conteneur. */
    dispose() {
        this.loop.stop();
        this.input.dispose();
        this.controls.removeEventListener('start', this.onControlsInteraction);
        this.controls.removeEventListener('change', this.onControlsInteraction);
        this.controls.dispose();
        window.removeEventListener('resize', this.onResize);
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        this.moons.dispose();
        this.exo?.dispose();
        this.exo = null;
        this.solar.dispose();
        this.galaxy.dispose();
        disposeObject3D(this.scene);
        this.scene.clear();
        this.sharedTextures.selectionRing.dispose();
        this.rendererHandle.dispose();
        this.emitter.clear();
    }
}
