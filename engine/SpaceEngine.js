import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PLANET_DATA, GALAXY_IDLE_FPS, SOLAR_SYSTEM_IDLE_FPS } from './config';
import { Emitter } from './core/events';
import { RenderLoop } from './core/RenderLoop';
import { createRenderer } from './core/createRenderer';
import { CameraRig, MIN_DIST_MILKYWAY, clipPlanesFor } from './camera/CameraRig';
import { CameraFlight } from './camera/CameraFlight';
import { ContinuousZoom } from './camera/ContinuousZoom';
import { SystemGlide } from './camera/SystemGlide';
import { Navigator } from './camera/Navigator';
import { BodyLabels } from './worlds/BodyLabels';
import { displayName } from '../lib/bodyNames';
import { AdaptiveResolution } from './core/AdaptiveResolution';
import { SYSTEM_UNITS_PER_LY, toSystem, toGalaxy, matchCamera } from './camera/scaleBridge';
import { zoomPath } from './camera/zoomPath';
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
import { getObjectRenderRadius } from './scale/screenFraction';
import { applySelectionFocus, focusMoon, getMinDistance } from './camera/focus';
import { disposeObject3D } from './utils/dispose';
import { isTestMode, now as clockNow } from '../lib/testMode';

const EMPTY_SELECTION = { planet: null, moon: null, asteroid: null };
/** Distance de vue (al) à l'arrivée d'un vol dans le voisinage. */
const TRAVEL_VIEW_DISTANCE_LY = 3;
/** Sous cette distance (al) d'une étoile, son système est dessiné dans la Voie lactée… */
const SYSTEM_VISIBLE_LY = 30;
/** … et sous celle-ci, l'interface l'ouvre (menus, fiche, gestes). La sortie est à 1 al : pas d'aller-retour. */
const SYSTEM_ENTER_LY = 0.92;
/** Vue d'ensemble d'un système, en al : arrivée d'un vol. */
/** L'interface n'a pas ouvert le système demandé : on rend la main. */
const ENTER_TIMEOUT_MS = 2000;
/** Durée du glissement de la caméra vers un nouvel objet. */
const FOLLOW_MS = 1800;
const STAR_CLEARANCE = 1.4;
const LABELS_FADE = [150, 180]; // distance à l'étoile où les noms des planètes s'effacent
const STARFIELD_OPACITY = 0.92;
const ORIGIN = new THREE.Vector3();
const FLY_VIEWS = ['overview', 'edge', 'sun', 'neighborhood'];

/**
 * Moteur 3D de Space Odyssey, sans React ni appel réseau.
 *
 * L'interface pousse des données (`setData`, `setMoons`), un état de vue (`setView`) et des
 * commandes de caméra (`resetView`, `topView`, `sideView`, `focusStar`). Le moteur renvoie :
 * - `'select'` `{ type: 'planet'|'moon'|'asteroid'|'star'|'galaxy-star', id, systemId?, parentId? }` ;
 * - `'leave'` `{ to: 'planet'|'system'|'galaxy' }` : le zoom arrière rend la sélection au niveau du dessus ;
 * - `'proximityPlanet'` `(id | null)` : planète du système solaire à moins de 10 unités ;
 * - `'tooltip'` `({ text, x, y } | null)` ;
 * - `'pickList'` `({ x, y, items: [{ systemId, name, distanceLy }] } | null)` : plusieurs systèmes sous le clic ;
 * - `'neighborhoodEntries'` : entrées de recherche (étoiles HYG et systèmes).
 *
 * Sans système ouvert (`view.system == null`) et hors galaxie externe, la scène est la Voie lactée :
 * un seul espace à 1 unité = 1 al, origine au Soleil (MilkyWayWorld + étoiles HYG de NeighborhoodWorld).
 *
 * Vue unique : la Voie lactée (`sky`) est dessinée d'abord, puis le système proche (`scene`) par-dessus,
 * avec deux caméras équivalentes à deux échelles (scaleBridge). La caméra principale est celle du mode courant.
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
        this.proximityPlanet = null;
        this.moonParams = { hostPlanet: null, moons: [], count: 0 };
        this.moonsDirty = false;

        this.scene = new THREE.Scene();  // système visité, ou galaxie externe
        this.sky = new THREE.Scene();    // Voie lactée et étoiles proches
        this.camera = new THREE.PerspectiveCamera(50, 1, 0.005, 2000);
        this.rendererHandle = rendererFactory(container);
        this.renderer = this.rendererHandle.renderer;
        this.renderer.autoClear = false; // deux passes par image
        this.otherCamera = this.camera.clone(); // caméra de l'autre échelle
        this.nearSystemId = null; // système dessiné à l'approche
        this.entering = null;     // système demandé à l'interface : { id, since }
        this.arriving = false;    // le système vient de s'ouvrir sous la caméra : ne pas la replacer
        this.starPos = new THREE.Vector3(); // étoile du système visité (al)

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableZoom = false; // zoom vers le curseur géré par CameraRig
        this.controls.enablePan = false; // déplacement et rotation : voir Navigator
        this.controls.enableRotate = false;
        this.rig = new CameraRig(this.camera, this.controls);

        this.zoom = new ContinuousZoom(this);
        this.navigator = new Navigator(this);
        this.glide = new SystemGlide();
        this.leveling = false;       // vue interrompue de biais : l'horizon se redresse
        this.keepDistance = false;   // la prochaine sélection garde la distance courante (zoom arrière)
        this.followLag = new THREE.Vector3(); // écart cible–objet suivi, résorbé en douceur
        this.followed = null;
        this.releasedAt = -Infinity;
        this.resolution = this.renderer.setPixelRatio && new AdaptiveResolution({
            ratio: this.renderer.getPixelRatio?.() ?? 1,
            apply: (ratio) => this.renderer.setPixelRatio(ratio),
        });

        const selectionRing = makeSelectionRingTexture();
        selectionRing.userData.shared = true;
        this.sharedTextures = { starSprite: makeStarSpriteTexture(), selectionRing };
        this.starfield = makeStarfield(this.sharedTextures.starSprite);
        this.scene.add(this.starfield);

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
        this.bodyLabels = new BodyLabels(this.scene);
        const skyCtx = { ...this.ctx, scene: this.sky };
        this.neighborhood = new NeighborhoodWorld(skyCtx);
        this.milkyWay = new MilkyWayWorld(skyCtx).build();
        this.flight = new CameraFlight();
        this.flightThen = null;
        this.flightSystem = null; // système de destination du vol en cours
        this.lastSystemId = null;
        this.leaving = false;     // sortie d'un système au zoom arrière
        this.pickList = null;
        this.size = { width: 1, height: 1 };
        this.travel = new StarTravel();
        this.travelOffset = new THREE.Vector3();

        this.loop = new RenderLoop({
            onFrame: (frame) => this.renderFrame(frame),
            ...(scheduler ? { scheduler } : {}),
            now,
            idleFps: GALAXY_IDLE_FPS,
            isActive: () => this.input.isDown || this.entering !== null || this.travel.active || this.flight.active || this.zoom.active || this.navigator.active,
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
        if (['planet', 'moon', 'asteroid'].some((key) => next.selection[key] !== prev.selection[key])) this.interruptGlide();
        applySelectionFocus(this, prev.selection, next.selection);
        if (this.keepDistance) {
            this.rig.holdDistance();
            this.keepDistance = false;
        }
        if (next.selection.moon !== prev.selection.moon) this.moonsDirty = true;

        if (milkyWayChanged || next.system !== prev.system) this.applyModeCamera();
        this.loop.setIdleFps(next.system == null ? GALAXY_IDLE_FPS : SOLAR_SYSTEM_IDLE_FPS);
        this.loop.boost(); // 60 FPS pendant les mouvements de caméra qui suivent un changement de vue
    }

    /** Vue d'ensemble du système visité (sans effet pendant l'arrivée). */
    focusStar() {
        if (this.arriving) return; // arrivée au zoom : la caméra est déjà où il faut
        this.applyPreset('solar-default');
    }

    /** Vue orbitale au-dessus de la cible ; dans la Voie lactée, vol vers la vue d'ensemble. */
    resetView() {
        if (this.isMilkyWayMode()) this.flyToView('overview');
        else this.applyPreset(this.getFollowed() ? 'reset' : 'solar-default'); // sans sélection : retour au centre du système
    }

    /** Vue du dessus du système. */
    topView() { this.applyPreset('top'); }

    /** Vue de face du système. */
    sideView() { this.applyPreset('side'); }

    /** Vue prédéfinie : la caméra y glisse depuis sa place actuelle. */
    applyPreset(name) {
        const { camera, controls, rig } = this;
        this.zoom.cancel();
        this.navigator.stop();
        this.navigator.recenter();
        this.leveling = false;
        const pose = () => ({ position: camera.position.clone(), target: controls.target.clone(), up: camera.up.clone() });
        const from = pose();
        rig.preset(name);
        this.loop.boost();
        if (this.view.system == null) return;
        const to = pose();
        this.glide.start({ from, to, anchor: this.getFollowed()?.getWorldPosition(new THREE.Vector3()), now: this.now() });
        camera.position.copy(from.position);
        camera.up.copy(from.up);
        controls.target.copy(from.target);
        camera.lookAt(from.target);
    }

    /** Un geste reprend la main pendant un changement de vue. */
    interruptGlide() {
        if (!this.glide.active) return;
        this.glide.cancel();
        this.rig.holdDistance();
        this.leveling = true;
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

    /** Vol jusqu'à une région de la Voie lactée, vue de `view` al dans la direction de regard actuelle. */
    flyToRegion({ position, view, systemId }) {
        if (!this.isMilkyWayMode()) return false;
        if (systemId) return this.goToSystem(systemId);
        const back = this.camera.position.clone().sub(this.controls.target).normalize();
        this.startFlight(position.clone().addScaledVector(back, view), position.clone(), null);
        return true;
    }

    startFlight(toPos, toTarget, then) {
        this.zoom.cancel();
        this.navigator.stop();
        this.cancelTravel();
        this.closePickList();
        this.emitter.emit('tooltip', null);
        this.flight.start({
            fromPos: this.camera.position, fromTarget: this.controls.target, toPos, toTarget, now: this.now(),
        });
        this.flightThen = then;
        this.flightSystem = null;
        this.loop.boost();
    }

    /**
     * Vol continu jusqu'à la vue d'ensemble d'un système, qui s'ouvre à l'arrivée (`select` galaxy-star).
     * `'solar'` : le Soleil, à l'origine.
     */
    goToSystem(systemId) {
        if (!this.isMilkyWayMode()) return false;
        const star = this.milkyWay.getSystemPosition(systemId);
        if (!star) return false;
        this.startFlight(star.clone().add(this.rig.systemView().divideScalar(SYSTEM_UNITS_PER_LY)), star, () => this.enterSystem(systemId));
        this.flightSystem = systemId;
        this.updateNearSystem(); // système quitté encore visible, sinon celui d'arrivée est construit tout de suite
        return true;
    }

    /** Demande à l'interface d'ouvrir le système sous la caméra ; l'image ne change pas. */
    enterSystem(systemId) {
        if (this.entering) return;
        this.setNearSystem(systemId);
        this.zoom.cancel();
        this.entering = { id: systemId, since: this.now() };
        this.emitter.emit('tooltip', null);
        this.emitter.emit('select', { type: 'galaxy-star', id: systemId, systemId });
    }

    /** Zoom avant vers une étoile à planètes : son système apparaît, puis s'ouvre. */
    approachSystem(systemId) {
        const star = this.milkyWay.getSystemPosition(systemId);
        const distance = star ? this.camera.position.distanceTo(star) : Infinity;
        if (distance < SYSTEM_VISIBLE_LY) this.setNearSystem(systemId);
        if (distance < SYSTEM_ENTER_LY) this.enterSystem(systemId);
    }

    /** Un geste de zoom reprend la main pendant un vol. */
    interruptFlight() {
        this.interruptGlide();
        if (!this.flight.active && !this.travel.active) return;
        this.flight.cancel();
        this.flightThen = null;
        this.cancelTravel();
        this.controls.enabled = true;
        this.controls.enabled = true;
        this.rig.holdDistance();
        if (this.nearSystemId) this.approachSystem(this.nearSystemId);
    }

    setNearSystem(id) {
        if (this.nearSystemId === id) return;
        this.nearSystemId = id;
        this.syncExoSystem();
    }

    /** Zoom d'un pas au centre de l'écran (clavier) ; step > 0 : recule. */
    zoomBy(step) {
        this.interaction.onZoom(0, 0, step);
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
        if (entry.systemId) return this.goToSystem(entry.systemId); // étoile à planètes : jusqu'à son système
        this.zoom.cancel();
        this.flight.cancel();
        this.flightThen = null;
        const from = this.controls.target.clone();
        this.travelOffset.subVectors(this.camera.position, this.controls.target);
        this.travelPath = zoomPath(this.travelOffset.length(), TRAVEL_VIEW_DISTANCE_LY, from.distanceTo(entry.position));
        this.travel.start(from, entry, this.now(), THREE.MathUtils.clamp(560 * this.travelPath.length, 1200, 6000));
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

    /** Caméra à l'entrée d'un mode : Voie lactée, système ouvert sous la caméra (rien ne bouge), ou vue d'ensemble. */
    applyModeCamera() {
        this.emitter.emit('tooltip', null);
        this.zoom.cancel();
        this.glide.cancel();
        this.navigator.stop();
        this.leveling = false;
        const entered = this.entering?.id ?? null;
        this.entering = null;
        if (this.view.externalGalaxy && this.view.system == null) return; // vue posée par 'external-galaxy'
        if (this.isMilkyWayMode()) {
            this.placeMilkyWayCamera();
            return;
        }
        this.leaving = false;
        this.starPos.copy(this.milkyWay.getSystemPosition(this.view.system) ?? ORIGIN);
        this.rig.resetClipPlanes();
        if (entered !== this.view.system) {
            this.rig.preset('solar-default');
            return;
        }
        const { camera, controls } = this;
        toSystem(camera.position, this.starPos, camera.position);
        toSystem(controls.target, this.starPos, controls.target);
        controls.enabled = true;
        this.rig.holdDistance();
        controls.update();
        this.arriving = true;
    }

    /**
     * Retour dans la Voie lactée depuis un système : même image, à l'autre échelle. Au zoom arrière, le geste
     * continue ; depuis le menu (caméra encore près de l'étoile), la caméra recule jusqu'à la vue d'ensemble.
     */
    placeMilkyWayCamera() {
        const id = this.lastSystemId;
        this.lastSystemId = null; // consommé : un retour suivant repart de la vue d'ensemble
        const star = id ? this.milkyWay.getSystemPosition(id) : null;
        if (!star) {
            this.rig.preset('milkyway-overview');
            return;
        }
        const { camera, controls } = this;
        const zoomedOut = this.leaving;
        this.leaving = false;
        toGalaxy(camera.position, star, camera.position);
        toGalaxy(controls.target, star, controls.target);
        camera.up.set(0, 1, 0);
        this.controls.enabled = true;
        this.rig.holdDistance();
        this.rig.updateClipPlanes();
        controls.update();
        this.setNearSystem(id);
        if (!zoomedOut) this.flyToView('overview');
    }

    /** Un seul exo-système vivant : celui de view.system (les autres sont libérés). */
    syncExoSystem() {
        const id = this.view.system ?? this.nearSystemId;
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

    /** Objets cliquables du mode courant. */
    getInteractiveObjects() {
        if (this.isMilkyWayMode()) return []; // prise à l'écran (sceneInteraction)
        if (this.view.system == null) return []; // galaxie externe : image fixe
        if (this.exo) return this.exo.getInteractiveObjects();
        if (this.view.system === 'solar') return [...this.solar.getInteractiveObjects(), ...this.moons.getInteractiveObjects()];
        return [];
    }

    /** Ambiance faible en gros plan (côté nuit), plus forte en vue d'ensemble ; `distance` en unités du système. */
    updateAmbient(distance) {
        this.ambient.intensity = ambientForDistance(distance);
        // fond d'étoiles : un cube autour du système, effacé avant que la caméra n'en sorte
        const opacity = STARFIELD_OPACITY * (1 - THREE.MathUtils.smoothstep(distance, 200, 330));
        this.starfield.material.opacity = opacity;
        this.starfield.visible = opacity > 0;
    }

    renderFrame(frame) {
        this.flushMoons();
        if (this.entering && frame.now - this.entering.since > ENTER_TIMEOUT_MS) this.entering = null;
        if (this.isMilkyWayMode()) this.renderMilkyWay(frame);
        else if (this.view.system == null) this.renderExternalGalaxy(frame);
        else this.renderSystem(frame);
        this.arriving = false;
        if (frame.interactive) this.resolution?.sample(frame.deltaMs);
        if (isTestMode() && window.__SPACE_TEST__) {
            window.__SPACE_TEST__.ready = true;
            window.__SPACE_TEST__.engine = this; // scénarios de parité (liste de choix)
        }
    }

    showWorlds({ sky, systemId = null, external = false }) {
        this.bodyLabels.root.visible = false; // seulement dans un système ouvert (updateBodyLabels)
        this.milkyWay.setVisible(sky);
        this.neighborhood.setVisible(sky);
        this.galaxy.setVisible(external);
        this.solar.setVisible(systemId === 'solar');
        this.exo?.setVisible(this.exo.system.id === systemId);
    }

    /** Le ciel d'abord, puis la scène proche par-dessus (profondeurs indépendantes). */
    draw(skyCamera, systemCamera) {
        const { renderer } = this;
        renderer.clear?.();
        if (skyCamera) renderer.render(this.sky, skyCamera);
        if (!systemCamera) return;
        renderer.clearDepth?.();
        renderer.render(this.scene, systemCamera);
    }

    renderExternalGalaxy(frame) {
        this.showWorlds({ sky: false, external: true });
        this.galaxy.update(frame);
        this.controls.enabled = false;
        this.controls.update();
        this.updateAmbient(0);
        this.draw(null, this.camera);
    }

    renderMilkyWay(frame) {
        this.updateMilkyWay(frame);
        if (!this.isMilkyWayMode()) { this.renderSystem(frame); return; } // système ouvert pendant l'événement
        this.controls.update();
        const { camera, otherCamera } = this;
        const star = this.updateNearSystem();
        this.showWorlds({ sky: true, systemId: star && this.nearSystemId });
        if (!star) { this.draw(camera, null); return; }

        matchCamera(otherCamera, camera);
        toSystem(camera.position, star, otherCamera.position);
        const distance = otherCamera.position.length();
        otherCamera.near = Math.max(0.005, distance / 2000);
        otherCamera.far = distance + 2000;
        otherCamera.updateProjectionMatrix();
        otherCamera.updateMatrixWorld();
        this.updateAmbient(distance);
        this.updateBodies(frame, { textures: !this.flight.active });
        this.draw(camera, otherCamera);
    }

    renderSystem(frame) {
        this.showWorlds({ sky: true, systemId: this.view.system });
        this.updateSystems(frame);
        if (this.view.system == null) return; // système quitté : la caméra est en al, image suivante
        this.controls.update();
        const { camera, otherCamera } = this;
        camera.updateMatrixWorld();
        this.updateBodyLabels();
        this.updateAmbient(this.rig.distance());

        matchCamera(otherCamera, camera);
        toGalaxy(camera.position, this.starPos, otherCamera.position);
        const distance = this.rig.distance() / SYSTEM_UNITS_PER_LY;
        Object.assign(otherCamera, clipPlanesFor(distance));
        otherCamera.updateProjectionMatrix();
        otherCamera.updateMatrixWorld();
        this.updateSky(frame, otherCamera, distance);
        this.draw(otherCamera, camera);
    }

    /** Position (al) de l'étoile dont le système se dessine dans la Voie lactée ; null si aucune n'est assez proche. */
    updateNearSystem() {
        const near = (id) => {
            const star = id && this.milkyWay.getSystemPosition(id);
            return star && this.camera.position.distanceTo(star) < SYSTEM_VISIBLE_LY ? star : null;
        };
        const current = near(this.nearSystemId);
        if (current) return current;
        if (this.flight.active && this.flightSystem) {
            this.setNearSystem(this.flightSystem);
            return near(this.flightSystem);
        }
        const sun = near('solar');
        this.setNearSystem(sun ? 'solar' : null);
        return sun;
    }

    /** Couches de la Voie lactée vues par `camera`, à `distance` al de sa cible. */
    updateSky(frame, camera, distance) {
        const { hyg, labelsStars } = layerOpacities(distance);
        this.neighborhood.setOpacity(hyg, labelsStars);
        this.neighborhood.update(frame, camera);
        this.milkyWay.update(frame, camera, { distance });
    }

    /** Vol de caméra, vol vers une étoile HYG, ou navigation libre ; puis fondus et plans de coupe selon la distance. */
    updateMilkyWay(frame) {
        if (this.flight.active) {
            const step = this.flight.step(frame.now);
            this.controls.enabled = false;
            this.controls.target.copy(step.target);
            this.camera.position.copy(step.position);
            if (step.done) {
                this.controls.enabled = true;
                this.controls.enabled = true;
                this.rig.holdDistance();
                const then = this.flightThen;
                this.flightThen = null;
                then?.();
            }
        } else if (!this.entering) {
            this.controls.enabled = true;
            this.updateNeighborhoodTravel(frame);
        }
        // l'interface peut ouvrir le système pendant l'événement : la caméra n'est alors plus en al
        if (!this.isMilkyWayMode()) return;
        this.rig.updateClipPlanes();
        this.updateSky(frame, this.camera, this.rig.distance());
    }

    /** Vol vers une étoile HYG (la cible se déplace, la caméra se rapproche), sinon navigation libre. */
    updateNeighborhoodTravel(frame) {
        const step = this.travel.update(frame.now);
        if (step) {
            const { fraction, distance } = this.travelPath.at(step.eased);
            this.controls.target.lerpVectors(this.travel.from, step.target.position, step.done ? 1 : fraction);
            this.camera.position.copy(this.controls.target).add(this.travelOffset.clone().setLength(step.done ? TRAVEL_VIEW_DISTANCE_LY : distance));
            if (step.done) {
                this.rig.holdDistance();
                this.emitter.emit('travel', null);
                this.emitter.emit('select', { type: 'neighborhood-star', id: step.target.id, systemId: step.target.systemId });
            } else {
                this.emitter.emit('travel', { id: step.target.id, name: step.target.name, progress: step.progress, traveledLy: step.traveledLy, totalLy: step.totalLy });
            }
        } else {
            this.navigator.update(frame);
            this.zoom.update(frame);
            if (!this.isMilkyWayMode() || this.entering) return;
            this.rig.update(frame, { minDist: MIN_DIST_MILKYWAY, free: true });
        }
    }

    /** Étoile, planètes et lunes du système dessiné. */
    updateBodies(frame, options) {
        const star = this.exo?.getStar() ?? this.solar.getStar();
        if (star) animateStar(star, this.starLight, frame.now, frame.deltaFrames);
        this.solar.update(frame);
        this.exo?.update(frame, options);
        this.moons.update(frame, star?.getWorldPosition(this.tmpStarPos ??= new THREE.Vector3()));
    }

    updateSystems(frame) {
        this.updateBodies(frame);
        if (this.glide.active) {
            const object = this.getFollowed();
            this.followed = object; // déjà rejoint à l'arrivée : pas de second mouvement
            this.followSince = -Infinity;
            this.glide.apply(this.camera, this.controls, frame.now, object?.getWorldPosition(this.followPos ??= new THREE.Vector3()));
            this.rig.holdDistance();
            this.loop.boost(100);
            this.updateProximity();
            return;
        }
        if (this.leveling) {
            this.rig.straighten();
            this.leveling = this.camera.up.y < 1;
        }
        this.navigator.update(frame);
        this.zoom.update(frame);
        if (this.view.system == null) return;
        this.followSelection(frame);
        this.updateProximity();
        const { planet, moon, asteroid } = this.view.selection;
        this.rig.update(frame, { minDist: this.getMinDistance(), free: !planet && !moon && !asteroid });
        this.avoidStar();
    }

    getStar() {
        return this.exo?.getStar() ?? this.solar.getStar();
    }

    /** La caméra contourne l'étoile au lieu de la traverser. */
    avoidStar() {
        const clearance = (getObjectRenderRadius(this.getStar()) ?? 0) * STAR_CLEARANCE;
        const { position } = this.camera;
        if (position.lengthSq() > 0 && position.length() < clearance) position.setLength(clearance);
    }

    /** Astre suivi sorti du cadre au doigt : il est libéré, la vue reste où elle est. */
    releaseFollowed() {
        const { planet, moon } = this.view.selection;
        if (this.now() - this.releasedAt < 500) return; // l'interface répond à l'image suivante
        this.releasedAt = this.now();
        this.keepDistance = true;
        this.emitter.emit('leave', { to: moon && planet ? 'planet' : 'system' });
    }

    /** Corps qu'on peut choisir dans le système ouvert. */
    getPickableEntries() {
        if (this.exo) return this.exo.planets;
        const moons = this.moons.entries.filter(({ mesh }) => mesh.visible);
        return [...Object.values(this.solar.planets), ...this.solar.asteroids, ...moons];
    }

    /** Noms des planètes à l'écran, en fondu à l'entrée du système. */
    updateBodyLabels() {
        const { width, height } = this.size;
        const star = this.getStar();
        const disc = star && this.zoom.project(star);
        const starDistance = star ? this.camera.position.length() : 0;
        const names = new Map(this.data.planets.map((body) => [body.id, displayName(body)]));
        const bodies = [];
        for (const { mesh } of this.getPlanetEntries()) {
            const { name, systemId } = mesh.userData;
            const p = this.zoom.project(mesh);
            const shown = p && p.x > 0 && p.x < width && p.y > 0 && p.y < height;
            const behind = shown && disc && mesh.getWorldPosition(this.labelPos ??= new THREE.Vector3()).distanceTo(this.camera.position) > starDistance
                && Math.hypot(p.x - disc.x, p.y - disc.y) < disc.radius;
            bodies.push({
                key: `${systemId}:${name}`, name: names.get(name) ?? name, mesh, x: p?.x ?? 0, y: p?.y ?? 0, radius: p?.radius ?? 0,
                hidden: !shown || behind || name === this.view.selection.planet,
            });
        }
        this.bodyLabels.update(bodies, {
            opacity: 1 - THREE.MathUtils.smoothstep(starDistance, ...LABELS_FADE), fov: this.camera.fov, height, star: disc,
        });
    }

    getMinDistance() {
        return getMinDistance(this);
    }

    /** Planètes du système ouvert. */
    getPlanetEntries() {
        return this.exo ? this.exo.planets : Object.values(this.solar.planets);
    }

    findPlanetEntry(name) {
        if (!name) return null;
        return this.solar.getPlanetEntry(name) ?? this.exo?.getPlanetEntry(name) ?? null;
    }

    /** Objet 3D suivi par la caméra : lune, puis astéroïde, puis planète. */
    getFollowed() {
        const { planet, moon, asteroid } = this.view.selection;
        if (moon) return this.moons.getMoonEntry(moon)?.mesh ?? null;
        if (asteroid) return this.solar.asteroids.find((a) => a.mesh.userData.name === asteroid)?.mesh ?? null;
        return planet ? this.findPlanetEntry(planet)?.group ?? null : null;
    }

    /**
     * La caméra suit l'objet sélectionné. À un changement de sélection, elle glisse jusqu'à lui :
     * l'écart de départ se résorbe pendant que l'objet continue sur son orbite.
     */
    followSelection({ now }) {
        const object = this.getFollowed();
        if (!object) { this.followed = null; return; }
        const pos = object.getWorldPosition(this.followPos ??= new THREE.Vector3());
        if (object !== this.followed) {
            this.followed = object;
            this.followSince = now;
            this.navigator.recenter();
            this.followLag.subVectors(this.controls.target, pos);
        }
        const left = 1 - THREE.MathUtils.smoothstep(now - this.followSince, 0, FOLLOW_MS);
        if (left > 0) this.loop.boost(100);
        this.navigator.applyPan(pos, this.rig.distance());
        this.rig.followTarget(pos.addScaledVector(this.followLag, left));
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
        this.controls.dispose();
        window.removeEventListener('resize', this.onResize);
        this.resizeObserver?.disconnect();
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        this.moons.dispose();
        this.bodyLabels.dispose();
        this.exo?.dispose();
        this.exo = null;
        this.solar.dispose();
        this.galaxy.dispose();
        this.milkyWay.dispose();
        this.neighborhood.dispose();
        disposeObject3D(this.scene);
        this.scene.clear();
        disposeObject3D(this.sky);
        this.sky.clear();
        this.sharedTextures.selectionRing.dispose();
        this.rendererHandle.dispose();
        this.emitter.clear();
    }
}
