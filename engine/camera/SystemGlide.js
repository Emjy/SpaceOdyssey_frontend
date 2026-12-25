import { Matrix4, Quaternion, Vector3 } from 'three';
import { zoomPath } from './zoomPath';

const MS_PER_UNIT = 700;
const MIN_MS = 900;
const MAX_MS = 2600;
const MS_PER_RADIAN = 700; // au plus ≈ 120° par seconde au milieu du mouvement
const easeInOut = (t) => t * t * (3 - 2 * t);

/**
 * Passage fluide d'une vue d'un système à une autre (du dessus, de face, par défaut) au lieu d'un saut.
 * L'orientation entière est interpolée : l'horizon ne bascule jamais, même en passant à la verticale.
 */
export class SystemGlide {
    constructor() {
        this.active = false;
        this.lag = new Vector3(); // écart entre la cible de départ et celle d'arrivée
        this.target = new Vector3();
        this.up = new Vector3();
        this.from = new Quaternion();
        this.to = new Quaternion();
        this.tmp = { q: new Quaternion(), v: new Vector3(), m: new Matrix4() };
    }

    /** `from` et `to` : { position, target, up } ; `anchor` : objet suivi (la vue d'arrivée se place autour de lui). */
    start({ from, to, anchor = null, now }) {
        const { m } = this.tmp;
        this.target.copy(anchor ?? to.target);
        this.lag.subVectors(from.target, this.target);
        this.from.setFromRotationMatrix(m.lookAt(from.position, from.target, from.up));
        this.to.setFromRotationMatrix(m.lookAt(to.position, to.target, to.up));
        this.up.copy(to.up);
        this.path = zoomPath(from.position.distanceTo(from.target), to.position.distanceTo(to.target), this.lag.length());
        this.durationMs = Math.min(MAX_MS, Math.max(MIN_MS, MS_PER_UNIT * this.path.length, MS_PER_RADIAN * this.from.angleTo(this.to)));
        this.since = now;
        this.active = true;
    }

    /** Place la caméra à l'instant `now` ; `anchor` : position actuelle de l'objet suivi. */
    apply(camera, controls, now, anchor = null) {
        const { q, v } = this.tmp;
        const progress = Math.min(1, Math.max(0, (now - this.since) / this.durationMs));
        const t = easeInOut(progress);
        const { fraction, distance } = this.path.at(t);
        controls.target.copy(anchor ?? this.target).addScaledVector(this.lag, 1 - fraction);
        q.slerpQuaternions(this.from, this.to, t);
        camera.position.copy(controls.target).addScaledVector(v.set(0, 0, 1).applyQuaternion(q), distance);
        camera.up.set(0, 1, 0).applyQuaternion(q);
        if (progress < 1) return;
        camera.up.copy(this.up);
        this.active = false;
    }

    cancel() {
        this.active = false;
    }
}
