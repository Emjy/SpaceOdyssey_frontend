import * as THREE from 'three';
import {
    DEFAULT_CAM_DIST, GALAXY_SUN_FOCUS_DISTANCE, GALAXY_TO_SOLAR_APPROACH_STEP, GALAXY_TO_SOLAR_FADE_TRIGGER,
    SOLAR_SYSTEM_INTRO_STEP, SOLAR_SYSTEM_DEFAULT_POSITION,
} from '../config';

/**
 * Voyage galaxie → système :
 * 'galaxy-approach' (plongée vers l'étoile, voile qui s'assombrit) → 'await-solar-system'
 * (l'interface ouvre le système) → 'solar-arrival' (descente vers la vue d'ensemble) → 'idle'.
 */
export class GalaxyTransition {
    constructor(camera, controls) {
        this.camera = camera;
        this.controls = controls;
        this.phase = 'idle';
        this.progress = 0;
        this.pendingSystemId = null;
        this.targetStar = null;
        this.startDistance = DEFAULT_CAM_DIST;
        this.startTarget = new THREE.Vector3();
        this.cameraDir = new THREE.Vector3(0, 0, 1);
        this.starWorld = new THREE.Vector3();
        this.introStart = new THREE.Vector3();
        const d = SOLAR_SYSTEM_DEFAULT_POSITION;
        this.introEnd = new THREE.Vector3(d.x, d.y, d.z);
        this.tmpTarget = new THREE.Vector3();
        this.tmpOffset = new THREE.Vector3();
    }

    get active() {
        return this.phase !== 'idle';
    }

    /**
     * Lance la plongée vers un système : son marqueur (Object3D, suivi s'il bouge) ou sa position (Vector3).
     * Refusée si une transition est en cours.
     */
    startApproach(star, systemId) {
        if (this.phase !== 'idle' || !star) return false;
        const { camera, controls } = this;
        if (star.isVector3) {
            this.starWorld.copy(star);
            this.targetStar = null;
        } else {
            star.updateWorldMatrix(true, false);
            star.getWorldPosition(this.starWorld);
            this.targetStar = star;
        }
        this.phase = 'galaxy-approach';
        this.progress = 0;
        this.pendingSystemId = systemId;
        this.startTarget.copy(controls.target);
        this.startDistance = camera.position.distanceTo(controls.target);
        this.cameraDir.subVectors(camera.position, controls.target).normalize();
        if (this.cameraDir.lengthSq() === 0) this.cameraDir.set(-0.28, 0.42, 1).normalize();
        return true;
    }

    /** Le système est ouvert : la caméra part de haut et descend vers la vue d'ensemble. */
    beginArrival() {
        this.phase = 'solar-arrival';
        this.progress = 0;
        this.introStart.copy(this.camera.position);
        const d = SOLAR_SYSTEM_DEFAULT_POSITION;
        this.introEnd.set(d.x, d.y, d.z);
    }

    get awaitingSystem() {
        return this.phase === 'await-solar-system' || this.phase === 'solar-arrival';
    }

    cancel() {
        this.phase = 'idle';
        this.targetStar = null;
        this.pendingSystemId = null;
    }

    /**
     * Avance d'une image.
     * @returns {{ overlay: number|null, done: string|null, arrived: boolean }}
     *   done : id du système atteint en fin d'approche ; arrived : fin de l'arrivée.
     */
    update({ deltaFrames }) {
        const { camera, controls } = this;
        if (this.phase === 'galaxy-approach') {
            if (this.targetStar) {
                this.targetStar.updateWorldMatrix(true, false);
                this.targetStar.getWorldPosition(this.starWorld);
            }
            this.progress = Math.min(this.progress + GALAXY_TO_SOLAR_APPROACH_STEP * deltaFrames, 1);
            const eased = 1 - Math.pow(1 - this.progress, 3);
            controls.target.copy(this.tmpTarget.lerpVectors(this.startTarget, this.starWorld, eased));
            this.tmpOffset.copy(this.cameraDir).multiplyScalar(
                THREE.MathUtils.lerp(this.startDistance, GALAXY_SUN_FOCUS_DISTANCE, eased)
            );
            camera.position.copy(controls.target).add(this.tmpOffset);
            controls.enabled = false;
            const overlay = THREE.MathUtils.smoothstep(this.progress, GALAXY_TO_SOLAR_FADE_TRIGGER, 1);
            let done = null;
            if (this.progress >= 1) {
                this.phase = 'await-solar-system';
                done = this.pendingSystemId ?? 'solar';
            }
            return { overlay, done, arrived: false };
        }

        if (this.phase === 'solar-arrival') {
            controls.enableRotate = true;
            controls.enablePan = false;
            camera.up.set(0, 1, 0);
            this.progress = Math.min(this.progress + SOLAR_SYSTEM_INTRO_STEP * deltaFrames, 1);
            const eased = 1 - Math.pow(1 - this.progress, 4);
            camera.position.lerpVectors(this.introStart, this.introEnd, eased);
            controls.target.set(0, 0, 0);
            let overlay = 1 - THREE.MathUtils.smoothstep(this.progress, 0.08, 0.9);
            const arrived = this.progress >= 1;
            if (arrived) {
                this.phase = 'idle';
                controls.enabled = true;
                overlay = 0;
            }
            return { overlay, done: null, arrived };
        }

        return { overlay: null, done: null, arrived: false };
    }
}
