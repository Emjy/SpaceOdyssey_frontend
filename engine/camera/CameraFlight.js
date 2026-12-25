import { Vector3, Quaternion } from 'three';
import { zoomPath } from './zoomPath';

const easeInOut = (t) => t * t * (3 - 2 * t); // départ et arrivée doux, milieu sans à-coup
const MS_PER_UNIT = 560;
const MIN_MS = 1200;
const MAX_MS = 6500;

/**
 * Vol de caméra entre deux vues très éloignées en échelle (de 150 000 al à quelques al) :
 * trajet à vitesse perçue constante (zoomPath), direction de vue en slerp.
 */
export class CameraFlight {
    constructor() {
        this.startTime = 0;
        this.durationMs = 0;
        this.running = false;
        this.from = { target: new Vector3(), dir: new Vector3(), dist: 1 };
        this.to = { target: new Vector3(), dir: new Vector3(), dist: 1, pos: new Vector3() };
        this.rotation = new Quaternion();
        this.tmp = { q: new Quaternion(), dir: new Vector3() };
        this.out = { position: new Vector3(), target: new Vector3(), done: false };
    }

    get active() {
        return this.running;
    }

    start({ fromPos, fromTarget, toPos, toTarget, now, durationMs }) {
        const { from, to } = this;
        from.target.copy(fromTarget);
        from.dir.subVectors(fromPos, fromTarget);
        from.dist = Math.max(1e-6, from.dir.length());
        from.dir.normalize();
        to.target.copy(toTarget);
        to.pos.copy(toPos);
        to.dir.subVectors(toPos, toTarget);
        to.dist = Math.max(1e-6, to.dir.length());
        to.dir.normalize();
        this.rotation.setFromUnitVectors(from.dir, to.dir);
        this.path = zoomPath(from.dist, to.dist, from.target.distanceTo(to.target));
        this.durationMs = durationMs ?? Math.min(MAX_MS, Math.max(MIN_MS, MS_PER_UNIT * this.path.length));
        this.startTime = now;
        this.running = true;
    }

    /** Position et cible à l'instant `now` ; `done` à la fin (position finale exacte). */
    step(now) {
        const { from, to, out, tmp } = this;
        const progress = Math.min(1, Math.max(0, (now - this.startTime) / this.durationMs));
        if (progress >= 1) {
            this.running = false;
            out.position.copy(to.pos);
            out.target.copy(to.target);
            out.done = true;
            return out;
        }
        const t = easeInOut(progress);
        const { fraction, distance } = this.path.at(t);
        // compté depuis l'arrivée : précis au centième d'al près d'une étoile lointaine
        out.target.copy(to.target).addScaledVector(tmp.dir.subVectors(from.target, to.target), 1 - fraction);
        tmp.q.identity().slerp(this.rotation, t);
        tmp.dir.copy(from.dir).applyQuaternion(tmp.q);
        out.position.copy(out.target).addScaledVector(tmp.dir, distance);
        out.done = false;
        return out;
    }

    cancel() {
        this.running = false;
    }
}
