import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PLANET_DATA, GALAXY_IDLE_FPS, SOLAR_SYSTEM_IDLE_FPS } from './config';
import { Emitter } from './core/events';
import { RenderLoop } from './core/RenderLoop';
import { createRenderer } from './core/createRenderer';
import { CameraRig, MIN_DIST_MILKYWAY } from './camera/CameraRig';
import { CameraFlight } from './camera/CameraFlight';
import { GalaxyTransition } from './camera/GalaxyTransition';
import { PointerInput } from './input/PointerInput';
import { createSceneInteraction } from './input/sceneInteraction';
import { makeStarSpriteTexture, makeSelectionRingTexture } from './materials/sprites';
import { makeStarfield } from './geometry/starfield';
import { NeighborhoodWorld } from './worlds/NeighborhoodWorld';
import { MilkyWayWorld } from './worlds/MilkyWayWorld';
import { layerOpacities } from './worlds/milkyWayLod';
import { StarTravel } from './camera/StarTravel';
import { ExternalGalaxyWorld } from './worlds/ExternalGalaxyWorld';
import { SolarSystemWorld } from './worlds/SolarSystemWorld';
import { ExoSystemWorld } from './worlds/ExoSystemWorld';
import { MoonSystem } from './worlds/MoonSystem';
import { defaultLoadTexture, HD_MIN_TEXTURE_SIZE } from './materials/planetSurface';
import { makeStarLights, animateStar, ambientForDistance } from './worlds/starLight';
import { applySelectionFocus, focusMoon, getMinDistance } from './camera/focus';
import { disposeObject3D } from './utils/dispose';
import { isTestMode, now as clockNow } from '../lib/testMode';

const EMPTY_SELECTION = { planet: null, moon: null, asteroid: null };
/** Distance de vue (al) à l'arrivée d'un vol dans le voisinage. */
const TRAVEL_VIEW_DISTANCE_LY = 3;
/** Distance (al) à laquelle un vol s'arrête devant un système, avant la plongée. */
const SYSTEM_VIEW_DISTANCE_LY = 30;
const FLY_VIEWS = ['overview', 'edge', 'sun', 'neighborhood'];

/**
 * Moteur 3D de Space Odyssey, sans React ni appel réseau.
 *
 * L'interface pousse des données (`setData`, `setMoons`), un état de vue (`setView`) et des
 * commandes de caméra (`resetView`, `topView`, `sideView`, `focusStar`). Le moteur renvoie :
 * - `'select'` `{ type: 'planet'|'moon'|'asteroid'|'star'|'galaxy-star', id, systemId?, parentId? }` ;
 * - `'proximityPlanet'` `(id | null)` : planète du système solaire à moins de 10 unités ;
 * - `'overlay'` `(0..1)` : voile noir des transitions ;
 * - `'tooltip'` `({ text, x, y } | null)` ;
 * - `'pickList'` `({ x, y, items: [{ systemId, name, distanceLy }] } | null)` : plusieurs systèmes sous le clic ;
 * - `'neighborhoodEntries'` : entrées de recherche (étoiles HYG et systèmes).
 *
 * Sans système ouvert (`view.system == null`) et hors galaxie externe, la scène est la Voie lactée :
 * un seul espace à 1 unité = 1 al, origine au Soleil (MilkyWayWorld + étoiles HYG de NeighborhoodWorld).
 */
export class SpaceEngine {
    /**
     * @param {HTMLElement} container élément qui reçoit le canvas
     * @param {{ rendererFactory?: Function, scheduler?: object, now?: () => number }} [options]
     *   injectables pour les tests.
     */
    constructor(container, { rendererFactory = createRenderer, scheduler, now = clockNow, loadTexture = defaultLoadTexture } = {}) {
        this.container = container;
        this.now = now;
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
        this.onControlsStart = () => { this.closePickList(); this.loop.boost(); };
        this.controls.addEventListener('start', this.onControlsStart);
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
            loadTexture,
            maxTextureSize: this.renderer.capabilities?.maxTextureSize ?? HD_MIN_TEXTURE_SIZE,
        };
        this.galaxy = new ExternalGalaxyWorld(this.ctx).build();
        this.exo = null;
        const { ambient, starLight } = makeStarLights();
        this.starLight = starLight;
        this.ambient = ambient;
        this.scene.add(ambient, starLight);
        this.solar = new SolarSystemWorld(this.ctx);
        this.moons = new MoonSystem(this.ctx);
        this.neighborhood = new NeighborhoodWorld(this.ctx);
        this.milkyWay = new MilkyWayWorld(this.ctx).build();
        this.flight = new CameraFlight();
        this.flightThen = null;
        this.lastSystemId = null;
        this.pickList = null;
        this.size = { width: 1, height: 1 };
        this.travel = new StarTravel();
        this.travelOffset = new THREE.Vector3();

        this.loop = new RenderLoop({
            onFrame: (frame) => this.renderFrame(frame),
            ...(scheduler ? { scheduler } : {}),
            now,
            idleFps: GALAXY_IDLE_FPS,
            isActive: () => this.input.isDown || this.transition.active || this.travel.active || this.flight.active,
        });
        this.interaction = createSceneInteraction(this);
        this.input = new PointerInput(container, { camera: this.camera, ...this.interaction });

        this.onResize = () => this.resize();
        this.onVisibilityChange = () => {
            this.loop.setHidden(document.hidden);
            this.loop.boost();
        };
        window.addEventListener('resize', this.onResize);
        // Le conteneur peut changer de taille sans la fenêtre (panneau, mise en page).
        this.resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(this.onResize);
        this.resizeObserver?.observe(container);
        document.addEventListener('visibilitychange', this.onVisibilityChange);
        this.loop.setHidden(document.hidden);
        this.resize();
        this.rig.preset('milkyway-overview');
        this.loop.start();
    }

    /** S'abonne à un événement du moteur ; renvoie la fonction de désabonnement. */
    on(type, fn) { return this.emitter.on(type, fn); }

    /** Se désabonne d'un événement. */
    off(type, fn) { this.emitter.off(type, fn); }

    /** Ajuste caméra et renderer à la taille du conteneur (taille nulle traitée comme 1×1). */
    resize() {
        const { width, height } = this.rendererHandle.resize();
        this.size = { width: Math.max(1, width), height: Math.max(1, height) };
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
        const neighborhoodChanged = changed('neighborhood');
        this.data = { ...this.data, ...data };
        if (starSystemsChanged && data.starSystems) {
            this.milkyWay.setSystems(data.starSystems);
            this.neighborhood.setData({ systems: data.starSystems });
            this.syncExoSystem();
        }
        if (neighborhoodChanged) this.neighborhood.setData({ stars: data.neighborhood?.stars ?? [] });
        if (neighborhoodChanged || starSystemsChanged) this.emitter.emit('neighborhoodEntries', this.getSearchEntries());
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
        const wasMilkyWay = prev.system == null && !prev.externalGalaxy;
        const milkyWayChanged = wasMilkyWay !== this.isMilkyWayMode();
        if (prev.system != null && next.system == null) this.lastSystemId = prev.system;
        if (next.externalGalaxy) this.lastSystemId = null; // retour d'une galaxie externe : vue d'ensemble

        if (next.externalGalaxy !== prev.externalGalaxy && next.externalGalaxy) this.rig.preset('external-galaxy');
        if (next.externalGalaxy !== prev.externalGalaxy || next.galaxyKey !== prev.galaxyKey) this.applyGalaxySelection();
        if (next.system !== prev.system) {
            this.cancelTravel();
            this.syncExoSystem();
        }
        if (!this.isMilkyWayMode()) {
            this.cancelTravel(); // un vol vers une étoile ne doit pas finir hors de la Voie lactée
            this.closePickList();
            this.flight.cancel();
            this.flightThen = null;
        }
        if ('paused' in view) this.loop.setPaused(!!next.paused);
        if (next.showHabitableZone !== prev.showHabitableZone) {
            this.solar.setShowHabitableZone(next.showHabitableZone);
            this.exo?.setShowHabitableZone(next.showHabitableZone);
        }

        this.solar.setSelection(next.selection);
        this.exo?.setSelection(next.selection.planet);
        applySelectionFocus(this, prev.selection, next.selection);
        if (next.selection.moon !== prev.selection.moon) this.moonsDirty = true;

        if (milkyWayChanged || next.system !== prev.system) this.applyModeCamera();
        this.loop.setIdleFps(next.system == null ? GALAXY_IDLE_FPS : SOLAR_SYSTEM_IDLE_FPS);
        this.loop.boost(); // 60 FPS pendant les mouvements de caméra qui suivent un changement de vue
    }

    /** Vue d'ensemble du système visité (sans effet pendant une transition). */
    focusStar() {
        if (this.transition.active) return;
        this.rig.preset('solar-default');
        this.setOverlay(0);
    }

    /** Vue orbitale au-dessus de la cible ; dans la Voie lactée, vol vers la vue d'ensemble. */
    resetView() {
        if (this.isMilkyWayMode()) this.flyToView('overview');
        else this.applyPreset('reset', { galaxy: this.view.system == null });
    }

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

    /** Vrai dans la Voie lactée (aucun système ouvert, pas de galaxie externe). */
    isMilkyWayMode() {
        return this.view.system == null && !this.view.externalGalaxy;
    }

    /** Taille du canvas en px CSS (prise au pointeur). */
    viewportSize() {
        return this.size;
    }

    /** Entrées de recherche : étoiles HYG (systèmes appariés en alias) puis tous les autres systèmes. */
    getSearchEntries() {
        const entries = this.neighborhood.getSearchEntries();
        const known = new Set(entries.map((e) => e.id));
        for (const e of this.neighborhood.getEntries()) if (e.systemId) known.add(e.systemId);
        for (const sys of this.data.starSystems ?? []) {
            if (!sys.galactic || known.has(sys.id)) continue;
            known.add(sys.id);
            entries.push({ id: sys.id, name: sys.name, aliases: [] });
        }
        return entries;
    }

    /** Vol de caméra vers une vue de la Voie lactée ('overview', 'edge', 'sun', 'neighborhood'). */
    flyToView(name) {
        if (!this.isMilkyWayMode() || !FLY_VIEWS.includes(name)) return false;
        const { position, target } = this.rig.presetTarget(`milkyway-${name}`);
        this.startFlight(position, target, null);
        return true;
    }

    startFlight(toPos, toTarget, then) {
        this.cancelTravel();
        this.transition.cancel();
        this.closePickList();
        this.emitter.emit('tooltip', null);
        this.flight.start({
            fromPos: this.camera.position, fromTarget: this.controls.target, toPos, toTarget, now: this.now(),
        });
        this.flightThen = then;
        this.loop.boost();
    }

    /**
     * Vol jusqu'à ~30 al d'un système (direction de vue conservée), puis plongée et `select` galaxy-star.
     * `'solar'` : le Soleil, à l'origine.
     */
    goToSystem(systemId) {
        if (!this.isMilkyWayMode()) return false;
        const star = this.milkyWay.getSystemPosition(systemId);
        if (!star) return false;
        const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
        if (dir.lengthSq() === 0) dir.set(0.5, 0.4, 0.77);
        const toPos = star.clone().add(dir.setLength(SYSTEM_VIEW_DISTANCE_LY));
        this.startFlight(toPos, star, () => {
            if (this.transition.startApproach(star, systemId)) this.setOverlay(0);
        });
        return true;
    }

    openPickList(list) {
        this.pickList = list;
        this.emitter.emit('pickList', list);
    }

    /** Ferme la liste de choix (clic ailleurs, Échap, déplacement, zoom, changement de mode). */
    closePickList() {
        if (this.pickList === null) return;
        this.pickList = null;
        this.emitter.emit('pickList', null);
    }

    /** Choix dans la liste : vol vers ce système. */
    choosePick(systemId) {
        this.closePickList();
        return this.goToSystem(systemId);
    }

    /**
     * Vol vers une entrée de recherche : étoile HYG (vol dans le voisinage) ou système (goToSystem).
     * En plein vol, le nouveau vol part de la position courante.
     */
    travelTo(entryId) {
        if (!this.isMilkyWayMode()) return false;
        const entry = this.neighborhood.getStar(entryId);
        if (!entry || (entry.id === entryId && entry.systemId === entryId && !entryId.startsWith('hyg:'))) {
            return this.goToSystem(entryId);
        }
        this.flight.cancel();
        this.flightThen = null;
        const from = this.travel.active ? this.travel.position.clone() : this.controls.target.clone();
        this.travelOffset.subVectors(this.camera.position, this.controls.target);
        this.travel.start(from, entry, this.now());
        this.emitter.emit('tooltip', null);
        this.loop.boost();
        return true;
    }

    /** Fiche d'une étoile du voisinage (copie simple, sans objet Three.js). */
    getNeighborhoodStar(id) {
        const e = this.neighborhood.getStar(id);
        return e && { id: e.id, name: e.name, spect: e.spect, distanceLy: e.distanceLy, hasPlanets: e.hasPlanets, systemId: e.systemId };
    }

    cancelTravel() {
        if (!this.travel.active) return;
        this.travel.cancel();
        this.emitter.emit('travel', null);
    }

    applyGalaxySelection() {
        this.galaxy.setSelection({
            selectedMilkyWay: this.view.galaxyKey,
            externalGalaxy: this.view.externalGalaxy,
            galaxies: this.data.galaxies,
        });
    }

    /** Caméra à l'entrée d'un mode : Voie lactée, arrivée animée après une approche, ou vue d'ensemble. */
    applyModeCamera() {
        this.emitter.emit('tooltip', null);
        if (this.view.externalGalaxy && this.view.system == null) return; // vue posée par 'external-galaxy'
        if (this.isMilkyWayMode()) {
            this.transition.cancel();
            this.setOverlay(0);
            this.placeMilkyWayCamera();
            return;
        }
        this.rig.applySystemControls();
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

    /** Retour dans la Voie lactée : à ~30 al du dernier système quitté (direction conservée), sinon vue d'ensemble. */
    placeMilkyWayCamera() {
        const star = this.lastSystemId ? this.milkyWay.getSystemPosition(this.lastSystemId) : null;
        this.lastSystemId = null; // consommé : un retour suivant repart de la vue d'ensemble
        if (!star) {
            this.rig.preset('milkyway-overview');
            return;
        }
        const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
        if (dir.lengthSq() === 0) dir.set(0.5, 0.4, 0.77);
        this.camera.up.set(0, 1, 0);
        this.controls.target.copy(star);
        this.camera.position.copy(star).add(dir.setLength(SYSTEM_VIEW_DISTANCE_LY));
        this.camera.lookAt(star);
        this.rig.applyMilkyWayControls();
        this.rig.holdDistance();
        this.rig.updateClipPlanes();
        this.controls.update();
    }

    /** Un seul exo-système vivant : celui de view.system (les autres sont libérés). */
    syncExoSystem() {
        const id = this.view.system;
        const system = id && id !== 'solar' ? this.data.starSystems.find((sys) => sys.id === id) ?? null : null;
        if (this.exo && this.exo.system === system) return; // même objet : rien n'a changé
        if (this.exo) {
            this.exo.dispose();
            this.exo = null;
        }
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
        if (this.isMilkyWayMode()) return this.neighborhood.points?.visible ? this.neighborhood.getInteractiveObjects() : [];
        if (this.view.system == null) return []; // galaxie externe : image fixe
        if (this.exo) return this.exo.getInteractiveObjects();
        if (this.view.system === 'solar') return [...this.solar.getInteractiveObjects(), ...this.moons.getInteractiveObjects()];
        return [];
    }

    /** Ambiance faible en gros plan (côté nuit), plus forte en vue d'ensemble. */
    updateAmbient() {
        this.ambient.intensity = ambientForDistance(this.camera.position.distanceTo(this.controls.target));
    }

    renderFrame(frame) {
        this.flushMoons();
        const milkyWayMode = this.isMilkyWayMode();
        const galaxyMode = this.view.system == null;
        this.galaxy.setVisible(galaxyMode && !milkyWayMode);
        this.milkyWay.setVisible(milkyWayMode);
        this.solar.setVisible(!galaxyMode && this.view.system === 'solar');
        this.exo?.setVisible(!galaxyMode);
        this.neighborhood.setVisible(milkyWayMode);

        if (milkyWayMode) {
            this.updateMilkyWay(frame);
        } else if (galaxyMode) {
            this.galaxy.update(frame);
            this.controls.enabled = false;
            this.setOverlay(0);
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
        this.updateAmbient();
        this.renderer.render(this.scene, this.camera);
        if (isTestMode() && window.__SPACE_TEST__) {
            window.__SPACE_TEST__.ready = true;
            window.__SPACE_TEST__.engine = this; // scénarios de parité (liste de choix)
        }
    }

    /**
     * Voie lactée : vol de caméra, plongée vers un système, vol vers une étoile HYG, ou navigation libre ;
     * puis fondus des couches et plans de coupe adaptés à la distance.
     */
    updateMilkyWay(frame) {
        if (this.flight.active) {
            const step = this.flight.step(frame.now);
            this.controls.enabled = false;
            this.controls.target.copy(step.target);
            this.camera.position.copy(step.position);
            if (step.done) {
                this.controls.enabled = true;
                this.rig.applyMilkyWayControls();
                this.rig.holdDistance();
                const then = this.flightThen;
                this.flightThen = null;
                then?.();
            }
        } else if (this.transition.phase === 'galaxy-approach') {
            const { overlay, done } = this.transition.update(frame);
            this.setOverlay(overlay);
            if (done) this.emitter.emit('select', { type: 'galaxy-star', id: done, systemId: done });
        } else {
            this.controls.enabled = true;
            this.setOverlay(0);
            this.updateNeighborhoodTravel(frame);
        }
        const distance = this.rig.distance();
        this.neighborhood.setOpacity(layerOpacities(distance).hyg);
        this.neighborhood.update(frame, this.camera);
        this.milkyWay.update(frame, this.camera, { distance });
        this.rig.updateClipPlanes();
    }

    /** Vol vers une étoile HYG (la cible se déplace, la caméra se rapproche), sinon navigation libre. */
    updateNeighborhoodTravel(frame) {
        const step = this.travel.update(frame.now);
        if (step) {
            const len = THREE.MathUtils.lerp(this.travelOffset.length(), TRAVEL_VIEW_DISTANCE_LY, step.progress);
            this.controls.target.copy(step.position);
            this.camera.position.copy(step.position).add(this.travelOffset.clone().setLength(len));
            if (step.done) {
                this.rig.holdDistance();
                this.emitter.emit('travel', null);
                this.emitter.emit('select', { type: 'neighborhood-star', id: step.target.id, systemId: step.target.systemId });
            } else {
                this.emitter.emit('travel', { id: step.target.id, name: step.target.name, progress: step.progress, traveledLy: step.traveledLy, totalLy: step.totalLy });
            }
        } else {
            this.rig.update(frame, { minDist: MIN_DIST_MILKYWAY, free: true });
        }
    }

    updateSystems(frame) {
        const star = this.exo?.getStar() ?? this.solar.getStar();
        if (star) animateStar(star, this.starLight, frame.now, frame.deltaFrames);
        this.solar.update(frame);
        this.exo?.update(frame);
        this.moons.update(frame, star?.getWorldPosition(this.tmpStarPos ??= new THREE.Vector3()));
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
        this.controls.removeEventListener('start', this.onControlsStart);
        this.controls.removeEventListener('change', this.onControlsInteraction);
        this.controls.dispose();
        window.removeEventListener('resize', this.onResize);
        this.resizeObserver?.disconnect();
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        this.moons.dispose();
        this.exo?.dispose();
        this.exo = null;
        this.solar.dispose();
        this.galaxy.dispose();
        this.milkyWay.dispose();
        this.neighborhood.dispose();
        disposeObject3D(this.scene);
        this.scene.clear();
        this.sharedTextures.selectionRing.dispose();
        this.rendererHandle.dispose();
        this.emitter.clear();
    }
}
