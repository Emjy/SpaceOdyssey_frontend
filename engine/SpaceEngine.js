import * as THREE from 'three';
import { SOLAR_SYSTEM_DEFAULT_POSITION, GALAXY_IDLE_FPS, SOLAR_SYSTEM_IDLE_FPS } from './config';
import { Emitter } from './core/events';
import { RenderLoop } from './core/RenderLoop';
import { createRenderer } from './core/createRenderer';
import { makeStarSpriteTexture, makeSelectionRingTexture } from './materials/sprites';
import { makeStarfield } from './geometry/starfield';
import { GalaxyWorld } from './worlds/GalaxyWorld';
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

        const ctx = { scene: this.scene, camera: this.camera, sharedTextures: this.sharedTextures };
        this.galaxy = new GalaxyWorld(ctx).build();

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
        if (data.starSystems) this.galaxy.addStarMarkers(data.starSystems);
    }

    /**
     * État de vue (fusion partielle).
     * @param {{ system?: string|null, selection?: object, externalGalaxy?: object|null,
     *           showHabitableZone?: boolean, paused?: boolean }} view
     *   system : `'solar'`, id d'exo-système, ou null pour la Voie lactée.
     */
    setView(view = {}) {
        this.view = { ...this.view, ...view };
        if ('paused' in view) this.loop.setPaused(!!view.paused);
        this.loop.setIdleFps(this.isGalaxyMode() ? GALAXY_IDLE_FPS : SOLAR_SYSTEM_IDLE_FPS);
        this.loop.boost();
    }

    isGalaxyMode() {
        return this.view.system == null;
    }

    renderFrame(frame) {
        const galaxyMode = this.isGalaxyMode();
        this.galaxy.setVisible(galaxyMode);
        if (galaxyMode) this.galaxy.update(frame);
        this.renderer.render(this.scene, this.camera);
        if (isTestMode() && window.__SPACE_TEST__) window.__SPACE_TEST__.ready = true;
    }

    /** Arrête la boucle et libère toute la mémoire GPU ; le canvas est retiré du conteneur. */
    dispose() {
        this.loop.stop();
        window.removeEventListener('resize', this.onResize);
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        this.galaxy.dispose();
        disposeObject3D(this.scene);
        this.scene.clear();
        this.sharedTextures.selectionRing.dispose();
        this.rendererHandle.dispose();
        this.emitter.clear();
    }
}
