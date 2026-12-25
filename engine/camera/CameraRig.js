import * as THREE from 'three';
import { DEFAULT_CAM_DIST, SOLAR_SYSTEM_DEFAULT_POSITION } from '../config';
import { getObjectRenderRadius, getDistanceForScreenFraction } from '../scale/screenFraction';

export const MAX_DIST_SOLAR = 180;
export const ZOOM_STEP = 0.035;
// Approche automatique (sélection) : au plus un facteur e^1,5 par seconde, pour garder le fil du mouvement.
const MAX_APPROACH_PER_S = 1.5;


// Voie lactée (1 unité = 1 al) : de 0,5 al d'une étoile à la galaxie entière.
export const MIN_DIST_MILKYWAY = 0.5;
export const MAX_DIST_MILKYWAY = 95000; // à peine plus que la vue d'ensemble : la galaxie remplit toujours l'écran
export const ZOOM_STEP_MILKYWAY = 0.07;
const GALACTIC_CENTER = new THREE.Vector3(26000, 0, 0);

const NORTH = new THREE.Vector3(0, 1, 0);
const OVERVIEW_FIT_ASPECT = 1.25; // plus étroit (portrait) : la vue d'ensemble recule pour garder la largeur
const MILKYWAY_PRESETS = {
    'milkyway-overview': { target: GALACTIC_CENTER, offset: [0, 73500, 42500], relative: true, fitAspect: OVERVIEW_FIT_ASPECT },
    'milkyway-edge': { target: GALACTIC_CENTER, offset: [0, 4000, 110000], relative: true, fitAspect: 1.6 },
    'milkyway-sun': { target: new THREE.Vector3(), offset: [1000, 600, 1400], relative: false },
    'milkyway-neighborhood': { target: new THREE.Vector3(), offset: [18, 12, 24], relative: false },
};

/** Plans de coupe adaptés à la distance caméra–cible (pas de coupure de 0,5 al à 150 000 al). */
export function clipPlanesFor(distance) {
    return {
        near: Math.min(50, Math.max(0.0005, distance / 1000)),
        // toute la galaxie (≈ 100 000 al) reste dans le champ, même à 0,5 al d'une étoile
        far: Math.max(200000, Math.min(600000, distance * 60), distance * 1.5),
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
     * - 'reset' : vue orbitale au-dessus de la cible actuelle ;
     * - 'milkyway-*' : vues de la Voie lactée (MILKYWAY_PRESETS) ; 'external-galaxy' : image d'une galaxie externe.
     */
    /** Position et cible d'une vue de la Voie lactée, sans bouger la caméra (pour les vols). */
    presetTarget(name) {
        const p = MILKYWAY_PRESETS[name];
        const target = p.target.clone();
        const position = new THREE.Vector3(...p.offset);
        // Vues larges : sur un écran plus étroit que `fitAspect` (portrait), on recule pour garder la largeur.
        if (p.fitAspect) position.multiplyScalar(this.fitFactor(p.fitAspect));
        if (p.relative) position.add(target);
        return { position, target };
    }

    /** Recul des vues larges sur écran plus étroit que `fitAspect` (1 au-delà). */
    fitFactor(fitAspect = 1.6) {
        return Math.max(1, fitAspect / this.camera.aspect);
    }

    /** Recul des vues d'un système en portrait, sans atteindre la sortie du système. */
    systemFit(distance) {
        return Math.min(Math.max(1, (1.3 / this.camera.aspect) ** 1.2), MAX_DIST_SOLAR * 0.9 / distance);
    }

    /** Vue d'arrivée dans un système. */
    systemView() {
        const { x, y, z } = SOLAR_SYSTEM_DEFAULT_POSITION;
        const view = new THREE.Vector3(x, y, z);
        return view.multiplyScalar(this.systemFit(view.length()));
    }

    preset(name) {
        const { camera, controls } = this;
        if (MILKYWAY_PRESETS[name]) {
            const { position, target } = this.presetTarget(name);
            controls.target.copy(target);
            camera.up.set(0, 1, 0);
            camera.position.copy(position);
            camera.lookAt(controls.target);
            controls.enabled = true;
            this.holdDistance();
            this.updateClipPlanes();
            controls.update();
            return;
        }
        switch (name) {
        case 'top':
            controls.target.set(0, 0, 0);
            camera.up.set(0, 1, 0);
            camera.position.set(0, 110, 0.12).multiplyScalar(this.systemFit(110)); // à la verticale à un cheveu près : le haut reste défini
            break;
        case 'side':
            controls.target.set(0, 0, 0);
            camera.up.set(0, 1, 0);
            camera.position.set(0, 4, 90).multiplyScalar(this.systemFit(90));
            break;
        case 'reset':
            camera.up.set(0, 1, 0);
            {
                const dist = Math.max(this.distance(), 15);
                const t = controls.target;
                camera.position.set(t.x, t.y + dist * 0.555, t.z + dist * 0.832);
            }
            break;
        case 'external-galaxy':
            camera.up.set(0, 1, 0);
            camera.position.set(0, 220, 0);
            controls.target.set(0, 0, 0);
            break;
        case 'solar-default':
        default:
            controls.target.set(0, 0, 0);
            camera.position.copy(this.systemView());
            break;
        }
        camera.lookAt(controls.target);
        controls.enabled = name !== 'external-galaxy';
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
        const min = milkyway ? MIN_DIST_MILKYWAY : minDist;
        const max = milkyway ? MAX_DIST_MILKYWAY * this.fitFactor(OVERVIEW_FIT_ASPECT) : MAX_DIST_SOLAR; // portrait : la vue d'ensemble recule
        // au bord, on s'arrête exactement sur la borne au lieu de rester un cran avant
        const wanted = dist + dist * (milkyway ? ZOOM_STEP_MILKYWAY : ZOOM_STEP) * sign;
        const newDist = sign > 0 ? Math.max(dist, Math.min(wanted, max)) : Math.min(dist, Math.max(wanted, min));
        if (Math.abs(newDist - dist) < dist * 1e-6) return false;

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

    /**
     * Ramène `point` vers le centre de l'écran, d'une fraction du chemin restant. La caméra ne se décale que
     * de côté : en profondeur, seule la cible bouge, sinon la caméra pourrait traverser l'astre.
     */
    recenter(point, fraction) {
        if (!(fraction > 0)) return;
        const { camera, controls } = this;
        const { offset, forward } = this.tmp;
        forward.subVectors(controls.target, camera.position).normalize();
        offset.subVectors(point, controls.target);
        const depth = offset.dot(forward);
        offset.addScaledVector(forward, -depth).multiplyScalar(fraction);
        controls.target.add(offset);
        camera.position.add(offset);
        const distance = this.distance();
        if (distance + depth > 0) controls.target.addScaledVector(forward, depth * fraction); // point devant la caméra
        this.holdDistance();
    }

    /** Ramène peu à peu le haut de l'image vers le nord. */
    straighten() {
        const { up } = this.camera;
        if (up.y > 0.9999) { up.set(0, 1, 0); return; }
        up.lerp(NORTH, 0.12).normalize();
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
     * `instant` (suivi d'une lune) corrige d'un coup ; `free` (rien de sélectionné) garde la distance actuelle :
     * la borne arrête le zoom, elle ne repousse jamais la caméra.
     */
    update({ damp, deltaMs = 1000 / 60 }, { minDist, instant = false, free = false }) {
        const { camera, controls } = this;
        const dir = this.tmp.dir.subVectors(camera.position, controls.target);
        const current = dir.length();
        const desired = Math.max(this.targetDist, free ? Math.min(minDist, current) : minDist);
        const rate = instant ? 1.0 : damp(0.06);
        if (Math.abs(current - desired) > 0.001) {
            const limit = instant ? Infinity : Math.exp(MAX_APPROACH_PER_S * deltaMs / 1000);
            const next = THREE.MathUtils.clamp(THREE.MathUtils.lerp(current, desired, rate), current / limit, current * limit);
            camera.position.copy(controls.target).add(dir.normalize().multiplyScalar(next));
        }
        if (free) this.targetDist = current;
    }
}
