import { Vector3, Quaternion } from 'three';

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

/**
 * Vol de caméra entre deux vues très éloignées en échelle (de 150 000 al à quelques al) :
 * cible en ligne droite, distance caméra–cible interpolée en logarithme, direction de vue en slerp.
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
        const ratio = Math.abs(Math.log10(to.dist / from.dist));
        this.durationMs = durationMs ?? Math.min(4500, Math.max(1200, 1200 + 700 * ratio));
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
        out.target.lerpVectors(from.target, to.target, t);
        const dist = Math.exp(Math.log(from.dist) + (Math.log(to.dist) - Math.log(from.dist)) * t);
        tmp.q.identity().slerp(this.rotation, t);
        tmp.dir.copy(from.dir).applyQuaternion(tmp.q);
        out.position.copy(out.target).addScaledVector(tmp.dir, dist);
        out.done = false;
        return out;
    }

    cancel() {
        this.running = false;
    }
}
