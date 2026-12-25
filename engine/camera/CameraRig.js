import * as THREE from 'three';
import { DEFAULT_CAM_DIST, SOLAR_SYSTEM_DEFAULT_POSITION, SOLAR_SYSTEM_INTRO_POSITION } from '../config';
import { getObjectRenderRadius, getDistanceForScreenFraction } from '../scale/screenFraction';

export const MAX_DIST_SOLAR = 180;
export const MAX_DIST_GALAXY = 360;
export const MIN_DIST_GALAXY = 75;
export const MIN_DIST_NEIGHBORHOOD = 0.5;
export const MAX_DIST_NEIGHBORHOOD = 250;
const ZOOM_STEP = 0.06;

// Voie lactée (1 unité = 1 al) : de 0,5 al d'une étoile à la galaxie entière.
export const MIN_DIST_MILKYWAY = 0.5;
export const MAX_DIST_MILKYWAY = 150000;
export const ZOOM_STEP_MILKYWAY = 0.15;
const GALACTIC_CENTER = new THREE.Vector3(26000, 0, 0);

const FIT_ASPECT = 1.6;
const MILKYWAY_PRESETS = {
    'milkyway-overview': { target: GALACTIC_CENTER, offset: [0, 90000, 52000], relative: true, fitWidth: true },
    'milkyway-edge': { target: GALACTIC_CENTER, offset: [0, 4000, 110000], relative: true, fitWidth: true },
    'milkyway-sun': { target: new THREE.Vector3(), offset: [1000, 600, 1400], relative: false },
    'milkyway-neighborhood': { target: new THREE.Vector3(), offset: [18, 12, 24], relative: false },
};

/** Plans de coupe adaptés à la distance caméra–cible (pas de coupure de 0,5 al à 150 000 al). */
export function clipPlanesFor(distance) {
    return {
        near: Math.min(50, Math.max(0.0005, distance / 1000)),
        far: Math.min(600000, Math.max(2000, distance * 60)),
    };
}

/**
 * Pilote la caméra autour de la cible d'OrbitControls : vues prédéfinies, distance visée
 * (rejointe en douceur image après image), suivi d'un objet en mouvement, zoom vers le curseur.
 */
export class CameraRig {
    constructor(camera, controls) {
        this.camera = camera;
        this.controls = controls;
        this.targetDist = DEFAULT_CAM_DIST;
        this.raycaster = new THREE.Raycaster();
        this.tmp = { dir: new THREE.Vector3(), anchor: new THREE.Vector3(), offset: new THREE.Vector3(), forward: new THREE.Vector3(), plane: new THREE.Plane(), ndc: new THREE.Vector2() };
    }

    distance() {
        return this.camera.position.distanceTo(this.controls.target);
    }

    setDistances({ target } = {}) {
        if (Number.isFinite(target)) this.targetDist = target;
    }

    /** La distance visée devient la distance actuelle (plus de mouvement programmé). */
    holdDistance() {
        this.targetDist = this.distance();
    }

    /**
     * Vise une distance où l'objet occupe `screenFraction` de l'écran.
     * Sans taille connue, revient à `fallbackRadius` puis à la distance par défaut.
     */
    focusOn(object3D, { screenFraction = 0.3, fallbackRadius = null } = {}) {
        const radius = getObjectRenderRadius(object3D) ?? fallbackRadius;
        if (Number.isFinite(radius) && radius > 0) {
            this.targetDist = getDistanceForScreenFraction(radius, this.camera, screenFraction);
            return true;
        }
        this.targetDist = DEFAULT_CAM_DIST;
        return false;
    }

    followTarget(worldPosition, smoothing = 1) {
        const delta = this.tmp.offset.copy(worldPosition).sub(this.controls.target).multiplyScalar(smoothing);
        this.controls.target.add(delta);
        this.camera.position.add(delta);
    }

    /** Place la cible sur `worldPosition` et la caméra à `distance`, dans sa direction actuelle. */
    lookFrom(worldPosition, distance) {
        const { camera, controls } = this;
        controls.target.copy(worldPosition);
        const dir = this.tmp.dir.subVectors(camera.position, controls.target);
        if (dir.lengthSq() === 0) dir.set(0, 0.4, 1);
        camera.position.copy(controls.target).add(dir.normalize().multiplyScalar(distance));
        this.targetDist = distance;
    }

    /**
     * Vues prédéfinies.
     * - 'solar-default' : vue d'ensemble du système (up inchangé, comme l'original) ;
     * - 'top' / 'side' : vues du dessus et de face ;
     * - 'reset' : vue orbitale au-dessus de la cible actuelle (`{ galaxy: true }` → vue d'ensemble) ;
     * - 'galaxy' : Voie lactée vue du dessus ; 'external-galaxy' : image d'une galaxie externe ;
     * - 'intro' : point de départ de l'arrivée dans un système.
     */
    /** Position et cible d'une vue de la Voie lactée, sans bouger la caméra (pour les vols). */
    presetTarget(name) {
        const p = MILKYWAY_PRESETS[name];
        const target = p.target.clone();
        const position = new THREE.Vector3(...p.offset);
        // Vues larges réglées pour un écran 16:10 : plus étroit (portrait), on recule pour garder la largeur.
        if (p.fitWidth) position.multiplyScalar(Math.max(1, FIT_ASPECT / this.camera.aspect));
        if (p.relative) position.add(target);
        return { position, target };
    }

    preset(name, { galaxy = false } = {}) {
        const { camera, controls } = this;
        if (MILKYWAY_PRESETS[name]) {
            const { position, target } = this.presetTarget(name);
            controls.target.copy(target);
            camera.up.set(0, 1, 0);
            camera.position.copy(position);
            camera.lookAt(controls.target);
            this.applyMilkyWayControls();
            this.holdDistance();
            this.updateClipPlanes();
            controls.update();
            return;
        }
        const d = SOLAR_SYSTEM_DEFAULT_POSITION;
        switch (name) {
        case 'top':
            controls.target.set(0, 0, 0);
            camera.up.set(0, 0, -1);
            camera.position.set(0, 110, 0);
            break;
        case 'side':
            controls.target.set(0, 0, 0);
            camera.up.set(0, 1, 0);
            camera.position.set(0, 4, 90);
            break;
        case 'reset':
            camera.up.set(0, 1, 0);
            if (galaxy) {
                controls.target.set(0, 0, 0);
                camera.position.set(d.x, d.y, d.z);
            } else {
                const dist = Math.max(this.distance(), 15);
                const t = controls.target;
                camera.position.set(t.x, t.y + dist * 0.555, t.z + dist * 0.832);
            }
            break;
        case 'galaxy':
            controls.target.set(0, 0, 0);
            camera.up.set(0, 0, -1);
            camera.position.set(0, 220, 0);
            break;
        case 'external-galaxy':
            camera.up.set(0, 1, 0);
            camera.position.set(0, 220, 0);
            controls.target.set(0, 0, 0);
            break;
        case 'neighborhood':
            // vue du voisinage solaire (1 unité = 1 al) : le Soleil au centre, à ~32 al
            controls.target.set(0, 0, 0);
            camera.up.set(0, 1, 0);
            camera.position.set(18, 12, 24);
            break;
        case 'intro': {
            const p = SOLAR_SYSTEM_INTRO_POSITION;
            controls.target.set(0, 0, 0);
            camera.position.set(p.x, p.y, p.z);
            break;
        }
        case 'solar-default':
        default:
            controls.target.set(0, 0, 0);
            camera.position.set(d.x, d.y, d.z);
            break;
        }
        camera.lookAt(controls.target);
        controls.enabled = !['galaxy', 'external-galaxy', 'intro'].includes(name);
        this.holdDistance();
        controls.update();
    }

    /**
     * Zoom d'un cran vers le point visé (sign > 0 : recule). `free` = rien de sélectionné :
     * on zoome alors droit vers la cible. Renvoie false si la borne est atteinte.
     */
    zoomAt(ndcX, ndcY, sign, { mode = 'solar', minDist = 0, free = false, anchor: anchorPoint = null } = {}) {
        const { camera, controls } = this;
        const { anchor, offset, forward, plane, ndc } = this.tmp;
        const dist = this.distance();
        const milkyway = mode === 'milkyway';
        const newDist = dist + dist * (milkyway ? ZOOM_STEP_MILKYWAY : ZOOM_STEP) * sign;
        const min = milkyway ? MIN_DIST_MILKYWAY : mode === 'galaxy' ? MIN_DIST_GALAXY : mode === 'neighborhood' ? MIN_DIST_NEIGHBORHOOD : minDist;
        const max = milkyway ? MAX_DIST_MILKYWAY : mode === 'galaxy' ? MAX_DIST_GALAXY : mode === 'neighborhood' ? MAX_DIST_NEIGHBORHOOD : MAX_DIST_SOLAR;
        if (newDist < min || newDist > max) return false;

        if (anchorPoint) {
            // ancré sur l'étoile survolée : la cible glisse vers elle
            offset.copy(anchorPoint).sub(controls.target).multiplyScalar(1 - newDist / dist);
            controls.target.add(offset);
            camera.position.add(offset);
        } else if (!free) {
            this.raycaster.setFromCamera(ndc.set(ndcX, ndcY), camera);
            camera.getWorldDirection(forward);
            plane.setFromNormalAndCoplanarPoint(forward, controls.target);
            if (this.raycaster.ray.intersectPlane(plane, anchor)) {
                offset.copy(anchor).sub(controls.target).multiplyScalar(1 - newDist / dist);
                controls.target.add(offset);
                camera.position.add(offset);
            }
        }
        offset.copy(camera.position).sub(controls.target).setLength(newDist);
        camera.position.copy(controls.target).add(offset);
        this.targetDist = newDist;
        return true;
    }

    /** Gestes de la Voie lactée : glisser = se déplacer, clic droit = tourner, molette gérée par zoomAt. */
    applyMilkyWayControls() {
        Object.assign(this.controls, {
            enabled: true,
            enableZoom: false,
            enablePan: true,
            enableRotate: true,
            screenSpacePanning: true,
            mouseButtons: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE },
            touches: { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE },
        });
    }

    /** Gestes d'un système : glisser = tourner autour de la cible, pas de déplacement. */
    applySystemControls() {
        Object.assign(this.controls, {
            enablePan: false,
            mouseButtons: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN },
            touches: { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN },
        });
        this.resetClipPlanes();
    }

    /** Plans de coupe des systèmes (unités de scène des systèmes). */
    resetClipPlanes() {
        const { camera } = this;
        if (camera.near === 0.005 && camera.far === 2000) return;
        camera.near = 0.005;
        camera.far = 2000;
        camera.updateProjectionMatrix();
    }

    /** Applique clipPlanesFor ; ne recalcule la projection que si near ou far change de plus de 10 %. */
    updateClipPlanes() {
        const { camera } = this;
        const { near, far } = clipPlanesFor(this.distance());
        const changed = (a, b) => Math.abs(a - b) > b * 0.1;
        if (changed(near, camera.near) || changed(far, camera.far)) {
            camera.near = near;
            camera.far = far;
            camera.updateProjectionMatrix();
        }
    }

    /**
     * Rejoint la distance visée sans passer sous `minDist`.
     * `instant` (suivi d'une lune) corrige d'un coup ; `free` resynchronise la distance visée.
     */
    update({ damp }, { minDist, instant = false, free = false }) {
        const { camera, controls } = this;
        const dir = this.tmp.dir.subVectors(camera.position, controls.target);
        const current = dir.length();
        const desired = Math.max(this.targetDist, minDist);
        const rate = instant ? 1.0 : damp(0.06);
        if (current < minDist - 0.001) {
            camera.position.copy(controls.target).add(dir.normalize().multiplyScalar(minDist));
        } else if (Math.abs(current - desired) > 0.001) {
            const next = THREE.MathUtils.lerp(current, desired, rate);
            camera.position.copy(controls.target).add(dir.normalize().multiplyScalar(next));
        }
        if (free) this.targetDist = current;
    }
}
