import * as THREE from 'three';
import { GALACTIC_CENTER } from '../worlds/MilkyWayWorld';

/**
 * Déplacement et rotation de la vue au doigt ou à la souris, identiques à toutes les échelles :
 * la vue glisse sous le doigt, ou pivote autour de ce qu'on regarde ; l'élan s'éteint en douceur.
 *
 * Un astre sélectionné continue d'être suivi : le glisser le décale à l'écran (`pan`), puis le libère
 * quand il sort du cadre.
 */
const TURN = 0.5;                    // glisser sur toute la hauteur = un demi-tour
const FRICTION = 0.09;               // part de l'élan perdue par image (à 60 FPS)
const REST_PX_PER_MS = 0.01;
const MAX_FLING_PX_PER_MS = 2.5;
const POLAR = [0.001, Math.PI - 0.001];
const GROUND_MIN_COS = 0.42;         // vue rasante : on glisse dans le plan de l'écran, pas sur le plan des orbites
const SYSTEM_REACH = [20, 110];       // le point regardé ne dépasse pas la dernière planète
const REACH_MARGIN = 1.15;
const GALAXY_REACH_LY = 42000;       // … ni, dans la galaxie, le bout des bras spiraux
const GALAXY_HEIGHT_LY = 4000;       // ni l'épaisseur du disque (plus large de loin, pour les vues par la tranche)
const GALAXY_HEIGHT_VIEW = 0.2;
const EDGE = 0.8;                    // astre suivi à 80 % du bord : il est libéré

export class Navigator {
    /** @param {import('../SpaceEngine').SpaceEngine} engine */
    constructor(engine) {
        this.engine = engine;
        this.velocity = { move: { x: 0, y: 0 }, turn: { x: 0, y: 0 } };
        this.pan = { x: 0, y: 0 }; // décalage de l'astre suivi, en fractions de la distance
        this.spherical = new THREE.Spherical();
        this.offset = new THREE.Vector3();
        this.right = new THREE.Vector3();
        this.up = new THREE.Vector3();
        this.shift = new THREE.Vector3();
    }

    get active() {
        const { move, turn } = this.velocity;
        return !!(move.x || move.y || turn.x || turn.y);
    }

    stop() {
        for (const v of Object.values(this.velocity)) { v.x = 0; v.y = 0; }
    }

    /** Nouvel astre suivi : il revient au centre. */
    recenter() {
        this.pan.x = 0;
        this.pan.y = 0;
    }

    /** @param {'move'|'turn'} kind @param {number} vx px par ms */
    fling(kind, vx, vy) {
        const scale = Math.min(1, MAX_FLING_PX_PER_MS / Math.max(1e-6, Math.hypot(vx, vy)));
        this.velocity[kind].x = vx * scale;
        this.velocity[kind].y = vy * scale;
    }

    update({ damp, deltaMs }) {
        if (!this.active) return;
        const { move, turn } = this.velocity;
        if (move.x || move.y) this.move(move.x * deltaMs, move.y * deltaMs, { coasting: true });
        if (turn.x || turn.y) this.turn(turn.x * deltaMs, turn.y * deltaMs);
        for (const v of [move, turn]) {
            v.x *= 1 - damp(FRICTION);
            v.y *= 1 - damp(FRICTION);
            if (Math.hypot(v.x, v.y) < REST_PX_PER_MS) { v.x = 0; v.y = 0; }
        }
        this.engine.loop.boost(100);
    }

    /** Longueur d'un pixel à la profondeur de la cible, pour une distance de 1. */
    pixel() {
        const { camera } = this.engine;
        return 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / this.engine.viewportSize().height;
    }

    /** La scène suit le doigt de (dx, dy) px. */
    move(dx, dy, { coasting = false } = {}) {
        const { engine } = this;
        const { camera, controls } = engine;
        const unit = this.pixel();
        if (engine.getFollowed()) {
            this.pan.x -= dx * unit;
            this.pan.y += dy * unit;
            const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
            const [maxX, maxY] = [half * camera.aspect * EDGE, half * EDGE];
            if (Math.abs(this.pan.x) <= maxX && Math.abs(this.pan.y) <= maxY) return;
            if (!coasting) { engine.releaseFollowed(); return; }
            // l'élan seul ne fait jamais perdre l'astre : il s'arrête au bord
            this.pan.x = THREE.MathUtils.clamp(this.pan.x, -maxX, maxX);
            this.pan.y = THREE.MathUtils.clamp(this.pan.y, -maxY, maxY);
            this.stop();
            return;
        }
        camera.updateMatrix();
        this.right.setFromMatrixColumn(camera.matrix, 0);
        this.up.setFromMatrixColumn(camera.matrix, 1);
        let vertical = 1;
        // sur le plan des orbites ou de la galaxie, pour que la rotation suivante tourne autour d'un point qui s'y trouve
        const cos = Math.abs(this.offset.subVectors(camera.position, controls.target).normalize().y);
        if (cos > GROUND_MIN_COS) {
            this.up.setY(0).normalize();
            vertical = 1 / cos;
        }
        const scale = engine.rig.distance() * unit;
        this.shift.copy(this.right).multiplyScalar(-dx * scale).addScaledVector(this.up, dy * scale * vertical);
        controls.target.add(this.shift);
        camera.position.add(this.shift);
        this.confine();
    }

    /** Rayon du système ouvert : on ne regarde pas au-delà de sa dernière planète. */
    systemReach() {
        const orbits = this.engine.getPlanetEntries().map(({ mesh }) => mesh.getWorldPosition(this.offset).length());
        return THREE.MathUtils.clamp(Math.max(0, ...orbits) * REACH_MARGIN, ...SYSTEM_REACH);
    }

    /** Ramène le point regardé (et la caméra avec lui) dans le système ou dans la galaxie : on ne se perd pas dans le vide. */
    confine() {
        const { camera, controls, rig } = this.engine;
        const point = this.shift.copy(controls.target);
        if (this.engine.isMilkyWayMode()) {
            const height = Math.max(GALAXY_HEIGHT_LY, GALAXY_HEIGHT_VIEW * rig.distance());
            const y = THREE.MathUtils.clamp(point.y, -height, height);
            point.sub(GALACTIC_CENTER).setY(0).clampLength(0, GALAXY_REACH_LY).add(GALACTIC_CENTER).setY(y);
        } else {
            point.clampLength(0, this.systemReach());
        }
        point.sub(controls.target);
        controls.target.add(point);
        camera.position.add(point);
    }

    /** Pivote autour de la cible ; `twist` : rotation des deux doigts (radians, sens horaire à l'écran). */
    turn(dx, dy, twist = 0) {
        const { camera, controls } = this.engine;
        const angle = 2 * Math.PI * TURN / this.engine.viewportSize().height;
        const s = this.spherical.setFromVector3(this.offset.subVectors(camera.position, controls.target));
        s.theta += twist - dx * angle;
        s.phi = THREE.MathUtils.clamp(s.phi - dy * angle, ...POLAR);
        camera.position.copy(controls.target).add(this.offset.setFromSpherical(s));
        camera.lookAt(controls.target);
    }

    /** Ajoute à `position` (astre suivi) le décalage choisi au doigt. */
    applyPan(position, distance) {
        if (!this.pan.x && !this.pan.y) return position;
        const { camera } = this.engine;
        camera.updateMatrix();
        return position
            .addScaledVector(this.right.setFromMatrixColumn(camera.matrix, 0), this.pan.x * distance)
            .addScaledVector(this.up.setFromMatrixColumn(camera.matrix, 1), this.pan.y * distance);
    }
}
