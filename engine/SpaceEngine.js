import * as THREE from 'three';
import { SOLAR_SYSTEM_DEFAULT_POSITION, GALAXY_IDLE_FPS, SOLAR_SYSTEM_IDLE_FPS } from './config';
import { Emitter } from './core/events';
import { RenderLoop } from './core/RenderLoop';
import { createRenderer } from './core/createRenderer';
import { makeStarSpriteTexture, makeSelectionRingTexture } from './materials/sprites';
import { makeStarfield } from './geometry/starfield';
import { PLANET_DATA } from './config';
import { GalaxyWorld } from './worlds/GalaxyWorld';
import { SolarSystemWorld } from './worlds/SolarSystemWorld';
import { ExoSystemWorld } from './worlds/ExoSystemWorld';
import { MoonSystem } from './worlds/MoonSystem';
import { makeStarLights, animateStar } from './worlds/starLight';
import { disposeObject3D } from './utils/dispose';
import { isTestMode, now as clockNow } from '../lib/testMode';

/**
 * Moteur 3D de Space Odyssey, sans React ni appel réseau.
 * L'interface pousse des données (`setData`) et un état de vue (`setView`),
 * le moteur renvoie des événements (`on('select' | 'proximityPlanet' | 'overlay' | 'tooltip', fn)`).
 */
export class SpaceEngine {
    /**
     * @param {HTMLElement} container élément qui reçoit le canvas
     * @param {{ rendererFactory?: Function, scheduler?: object, now?: () => number }} [options]
     *   rendererFactory, scheduler et now sont injectables pour les tests.
     */
    constructor(container, { rendererFactory = createRenderer, scheduler, now = clockNow } = {}) {
        this.container = container;
        this.emitter = new Emitter();
        this.view = { system: null, selection: {}, externalGalaxy: null, showHabitableZone: true, paused: false };
        this.data = { planets: [], asteroids: [], starSystems: [], galaxies: [] };

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(50, 1, 0.005, 2000);
        const p = SOLAR_SYSTEM_DEFAULT_POSITION;
        this.camera.position.set(p.x, p.y, p.z);
        this.camera.lookAt(0, 0, 0);

        this.rendererHandle = rendererFactory(container);
        this.renderer = this.rendererHandle.renderer;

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
        this.moonParams = { hostPlanet: null, moons: [], count: 0 };
        this.proximityPlanet = null;

        this.loop = new RenderLoop({
            onFrame: (frame) => this.renderFrame(frame),
            ...(scheduler ? { scheduler } : {}),
            now,
            idleFps: GALAXY_IDLE_FPS,
        });

        this.onResize = () => this.resize();
        this.onVisibilityChange = () => {
            this.loop.setHidden(document.hidden);
            this.loop.boost();
        };
        window.addEventListener('resize', this.onResize);
        document.addEventListener('visibilitychange', this.onVisibilityChange);
        this.loop.setHidden(document.hidden);
        this.resize();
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
        this.data = { ...this.data, ...data };
        if (data.starSystems) {
            this.galaxy.addStarMarkers(data.starSystems);
            this.syncExoSystem();
        }
        if ('planets' in data || 'asteroids' in data) {
            this.solar.setData({ planets: this.data.planets, asteroids: this.data.asteroids });
            this.solar.setSelection(this.view.selection);
            this.rebuildMoons();
        }
    }

    /**
     * Lunes affichées autour d'une planète du système solaire.
     * @param {{ hostPlanet: string|null, moons: object[], count: number }} params
     *   moons : objets de l'API (ou { id } en attendant leurs données) ; count : nombre affiché,
     *   la lune sélectionnée s'ajoute même au-delà.
     */
    setMoons(params) {
        this.moonParams = { hostPlanet: null, moons: [], count: 0, ...params };
        this.rebuildMoons();
    }

    rebuildMoons() {
        const { hostPlanet, moons, count } = this.moonParams;
        this.moons.setMoons({
            hostEntry: this.solar.getPlanetEntry(hostPlanet),
            hostBody: this.data.planets.find((planet) => planet.id === hostPlanet),
            hostConfig: PLANET_DATA.find((cfg) => cfg.name === hostPlanet),
            moons,
            count,
            selectedMoon: this.view.selection?.moon ?? null,
        });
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
        this.exo.setSelection(this.view.selection?.planet ?? null);
    }

    /**
     * État de vue (fusion partielle).
     * @param {{ system?: string|null, selection?: object, externalGalaxy?: object|null,
     *           showHabitableZone?: boolean, paused?: boolean }} view
     *   system : `'solar'`, id d'exo-système, ou null pour la Voie lactée.
     */
    setView(view = {}) {
        const previous = this.view;
        this.view = { ...this.view, ...view };
        if ('paused' in view) this.loop.setPaused(!!view.paused);
        if ('system' in view) this.syncExoSystem();
        if ('showHabitableZone' in view) {
            this.solar.setShowHabitableZone(view.showHabitableZone);
            this.exo?.setShowHabitableZone(view.showHabitableZone);
        }
        if ('selection' in view) {
            this.solar.setSelection(view.selection);
            this.exo?.setSelection(view.selection?.planet ?? null);
            if (view.selection?.moon !== previous.selection?.moon) this.rebuildMoons();
        }
        this.loop.setIdleFps(this.isGalaxyMode() ? GALAXY_IDLE_FPS : SOLAR_SYSTEM_IDLE_FPS);
        this.loop.boost();
    }

    isGalaxyMode() {
        return this.view.system == null;
    }

    renderFrame(frame) {
        const galaxyMode = this.isGalaxyMode();
        this.galaxy.setVisible(galaxyMode);
        this.solar.setVisible(!galaxyMode && this.view.system === 'solar');
        this.exo?.setVisible(!galaxyMode);
        if (galaxyMode) {
            this.galaxy.update(frame);
        } else {
            this.updateSystems(frame);
        }
        this.renderer.render(this.scene, this.camera);
        if (isTestMode() && window.__SPACE_TEST__) window.__SPACE_TEST__.ready = true;
    }

    updateSystems(frame) {
        const star = this.exo?.getStar() ?? this.solar.getStar();
        if (star) animateStar(star, this.starLight, frame.now, frame.deltaFrames);
        this.solar.update(frame);
        this.exo?.update(frame);
        this.moons.update(frame);
        this.updateProximity();
    }

    /** Émet 'proximityPlanet' quand la planète à moins de 10 unités (sans sélection) change. */
    updateProximity() {
        const { planet, moon, asteroid } = this.view.selection ?? {};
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
