import * as THREE from 'three';

/** Durée d'un vol (ms) : logarithmique en distance, entre 1,2 s et 4 s. */
export function travelDuration(distanceLy) {
    return THREE.MathUtils.clamp(1200 + 900 * Math.log10(1 + distanceLy), 1200, 4000);
}

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

/**
 * Vol de la cible caméra d'une étoile à une autre (positions en al).
 * Un nouveau `start` pendant un vol repart de `position`, la position courante.
 */
export class StarTravel {
    constructor() {
        this.from = new THREE.Vector3();
        this.position = new THREE.Vector3();
        this.target = null;
        this.startTime = 0;
        this.duration = 0;
        this.totalLy = 0;
        this.running = false;
    }

    get active() {
        return this.running;
    }

    /**
     * @param {THREE.Vector3} from point de départ (copié)
     * @param {{ id: string, name: string, position: THREE.Vector3 }} to entrée du voisinage
     * @param {number} now horloge en ms
     */
    start(from, to, now, duration = null) {
        this.from.copy(from);
        this.position.copy(from);
        this.target = to;
        this.startTime = now;
        this.totalLy = from.distanceTo(to.position);
        this.duration = duration ?? travelDuration(this.totalLy);
        this.running = true;
    }

    /** Avance le vol ; null si aucun vol. */
    update(now) {
        if (!this.running) return null;
        const progress = THREE.MathUtils.clamp((now - this.startTime) / this.duration, 0, 1);
        const eased = easeInOut(progress);
        this.position.lerpVectors(this.from, this.target.position, eased);
        const done = progress >= 1;
        if (done) this.running = false;
        return {
            position: this.position,
            eased,
            progress,
            traveledLy: done ? this.totalLy : this.totalLy * eased,
            totalLy: this.totalLy,
            done,
            target: this.target,
        };
    }

    cancel() {
        this.running = false;
        this.target = null;
    }
}
