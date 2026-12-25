import * as THREE from 'three';
import { MAX_DIST_SOLAR, ZOOM_STEP, ZOOM_STEP_MILKYWAY } from './CameraRig';
import { GALACTIC_CENTER } from '../worlds/MilkyWayWorld';
import { getObjectRenderRadius, getDistanceForScreenFraction } from '../scale/screenFraction';

/**
 * Zoom continu : la molette ou le pincement suffit pour aller de la galaxie entière à une lune, et revenir,
 * dans une seule vue (voir scaleBridge).
 *
 *   galaxie ⇄ étoile ⇄ système ⇄ planète ⇄ lune
 *
 * Les crans s'ajoutent à une réserve, consommée en douceur image après image (inertie courte).
 * Vers l'avant, le zoom s'accroche à l'astre sous le curseur ; assez près, il l'ouvre ou le sélectionne.
 * Vers l'arrière, il rend la sélection au niveau du dessus, puis quitte le système.
 */
const EASE = 0.16;             // part de la réserve consommée par image (à 60 FPS)
const REST = 0.004;            // réserve jugée vide
const MAX_PENDING = 4;         // crans en réserve au plus : le zoom s'arrête vite quand on lâche
const GESTURE_MS = 600;        // au-delà sans cran, un nouveau geste commence
const HOLD_MS = 200;
const RAMP_MS = [1200, 3500];  // un long défilement accélère peu à peu…
const RAMP_GAIN = 0.8;         // … jusqu'à +80 %, pour traverser la galaxie sans s'épuiser
const PINCH_POWER = 1.35;      // de loin, le pincement est un peu amplifié ; dans un système, il suit les doigts
const CALM_LY = [1, 12];       // à l'approche d'une étoile, le zoom ralentit jusqu'à l'allure du système
const CALM_STEP = ZOOM_STEP / ZOOM_STEP_MILKYWAY;
const LOCK_MOVE_PX = 24;       // le curseur a bougé : on cherche un nouvel astre
const PULL_DISTANCE_LY = 80;   // en deçà, l'étoile visée glisse vers le centre de l'écran
export const SUN_FIRST_LY = 600; // au-delà, le Soleil passe devant les étoiles voisines
const SUN_FIRST_PX = 40;         // pendant un zoom, il passe devant jusqu'à ce que son système soit dessiné
const DRAWN_SYSTEM_PX = [90, 160]; // autour d'un système déjà dessiné, viser à côté suffit…
const DRAWN_SYSTEM_LY = [5, 30];   // … d'autant plus largement qu'on en est proche
const RECENTER_FROM_LY = 20000;
const STAR_PULL_PX = 30;       // viser l'étoile ou son bord la ramène au centre
const PLANET_PICK_FRACTION = 0.06;   // la planète visée occupe 6 % de l'écran : elle est sélectionnée
const PLANET_RELEASE_FRACTION = 0.04; // moins de 4 % : on revient au système
const RELEASE_RANGE = [12, 45];
const ORIGIN = new THREE.Vector3();
const ORBITS = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export class ContinuousZoom {
    /** @param {import('../SpaceEngine').SpaceEngine} engine */
    constructor(engine) {
        this.engine = engine;
        this.pending = 0;
        this.ndc = { x: 0, y: 0 };
        this.lastPush = -Infinity;
        this.lock = null;     // astre visé pendant le geste : { type, id, systemId, parentId, position() }
        this.lockAt = null;   // curseur (px) au moment de la prise
        this.heldUntil = -Infinity;
        this.gestureStart = 0;
        this.tmp = new THREE.Vector3();
        this.ground = new THREE.Vector3();
        this.pointer = new THREE.Vector2();
        this.raycaster = new THREE.Raycaster();
    }

    /** 1 dans la galaxie, 0 dans un système, progressif entre les deux. */
    cruise() {
        if (!this.engine.isMilkyWayMode()) return 0;
        return THREE.MathUtils.smoothstep(Math.log(this.engine.rig.distance()), ...CALM_LY.map(Math.log));
    }

    get active() {
        return this.pending !== 0;
    }

    /** Ajoute un pas de zoom (step > 0 : recule) au point donné de l'écran. */
    push(x, y, step) {
        const now = this.engine.now();
        if (now < this.heldUntil) return; // sélection en cours côté interface
        const turned = Math.sign(step) !== this.direction;
        if (turned) this.endGesture(); // après une simple pause, curseur immobile, on garde l'astre visé
        if (turned || now - this.lastPush > GESTURE_MS) {
            this.gestureStart = now;
            this.direction = Math.sign(step);
            this.pending = 0; // changement de sens immédiat
        }
        this.lastPush = now;
        if (step > 0) this.lock = null;
        const cruise = this.cruise();
        const pace = this.engine.isMilkyWayMode() ? THREE.MathUtils.lerp(CALM_STEP, 1, cruise) : 1;
        const ramp = 1 + cruise * RAMP_GAIN * THREE.MathUtils.smoothstep(now - this.gestureStart, ...RAMP_MS);
        this.pending = THREE.MathUtils.clamp(this.pending + step * pace * ramp, -MAX_PENDING, MAX_PENDING);
        this.ndc = { x, y };
    }

    /**
     * Pincement : la distance suit directement l'écart des doigts (aucune inertie pendant le geste).
     * @param {number} ratio écart précédent / écart actuel (< 1 : les doigts s'écartent, on avance)
     */
    pinch(x, y, ratio) {
        const now = this.engine.now();
        if (now < this.heldUntil) return;
        if (now - this.lastPush > GESTURE_MS) this.endGesture();
        this.lastPush = now;
        this.pending = 0;
        this.ndc = { x, y };
        const factor = THREE.MathUtils.clamp(ratio ** THREE.MathUtils.lerp(1, PINCH_POWER, this.cruise()), 0.7, 1.4);
        this.apply((factor - 1) / (this.engine.isMilkyWayMode() ? ZOOM_STEP_MILKYWAY : ZOOM_STEP));
    }

    endGesture() {
        this.lock = null;
        this.lockAt = null;
    }

    /** Après un événement, l'interface met un instant à répondre : ne pas l'émettre deux fois. */
    hold() {
        this.pending = 0;
        this.lock = null;
        this.heldUntil = this.engine.now() + HOLD_MS;
    }

    cancel() {
        this.pending = 0;
        this.endGesture();
    }

    /** Consomme une part de la réserve ; à appeler à chaque image de navigation libre. */
    update({ damp }) {
        if (!this.pending) return;
        const rest = this.pending * (1 - damp(EASE));
        const step = Math.abs(rest) < REST ? this.pending : this.pending - rest;
        this.pending -= step;
        this.apply(step);
    }

    apply(step) {
        if (this.engine.isMilkyWayMode()) this.zoomGalaxy(step);
        else this.zoomSystem(step);
    }

    cursor() {
        const { width, height } = this.engine.viewportSize();
        return { x: (this.ndc.x + 1) / 2 * width, y: (1 - this.ndc.y) / 2 * height };
    }

    /** Astre visé : gardé tant que le curseur ne bouge pas (il peut se déplacer sur son orbite). */
    target(find) {
        const cursor = this.cursor();
        const moved = !this.lockAt || Math.hypot(cursor.x - this.lockAt.x, cursor.y - this.lockAt.y) > LOCK_MOVE_PX;
        if (!this.lock || moved) {
            this.lock = find(cursor);
            this.lockAt = this.lock ? cursor : null;
        }
        return this.lock;
    }

    // ── Voie lactée ─────────────────────────────────────────────────────────

    zoomGalaxy(step) {
        const { engine, ndc } = this;
        const { rig } = engine;
        if (step > 0) {
            const before = rig.distance();
            rig.zoomAt(ndc.x, ndc.y, step, { mode: 'milkyway' });
            const after = rig.distance();
            // très loin, la galaxie revient d'elle-même au centre de l'écran
            if (after > RECENTER_FROM_LY) rig.recenter(GALACTIC_CENTER, Math.min(1, 2 * (1 - before / after)));
            engine.navigator.confine();
            return;
        }
        const star = this.target((cursor) => this.findStar(cursor));
        const before = rig.distance();
        rig.zoomAt(ndc.x, ndc.y, step, { mode: 'milkyway', anchor: star?.position() ?? null });
        if (star && rig.distance() < PULL_DISTANCE_LY) rig.recenter(star.position(), Math.min(1, 1.5 * (1 - rig.distance() / before)));
        if (!star) engine.navigator.confine();
        if (star?.systemId) engine.approachSystem(star.systemId);
    }

    /** Étoile sous le curseur ; de près, l'aimantation s'élargit pour ne pas finir dans le vide. */
    findStar(cursor) {
        const { engine } = this;
        const distance = engine.rig.distance();
        const radius = distance < 60 ? 90 : distance < 600 ? 40 : 14;
        const viewport = engine.viewportSize();
        if (distance > DRAWN_SYSTEM_LY[1]) {
            // de loin, des milliers d'étoiles tiennent dans quelques pixels autour du Soleil : c'est lui, le repère, qu'on vise
            const around = engine.milkyWay.pickSystems(engine.camera, cursor, viewport, SUN_FIRST_PX);
            if (around.some(({ systemId }) => systemId === 'solar')) {
                return { systemId: 'solar', position: () => engine.milkyWay.getSystemPosition('solar') };
            }
        }
        const drawn = this.drawnSystem(cursor, viewport);
        if (drawn) return drawn;
        const [system] = engine.milkyWay.pickSystems(engine.camera, cursor, viewport, radius);
        const near = engine.neighborhood.pickAt(engine.camera, cursor, viewport, radius);
        // à prise presque égale, l'étoile à planètes l'emporte (on peut y entrer)
        if (system && (!near || system.distPx <= near.distPx + 6)) {
            const position = engine.milkyWay.getSystemPosition(system.systemId);
            return { systemId: system.systemId, position: () => position };
        }
        return near ? { systemId: near.entry.systemId, position: () => near.entry.position } : null;
    }

    /** Système dessiné devant la caméra : une étoile lointaine alignée derrière lui ne doit pas détourner le zoom. */
    drawnSystem(cursor, { width, height }) {
        const { camera, milkyWay, nearSystemId } = this.engine;
        const position = nearSystemId && milkyWay.getSystemPosition(nearSystemId);
        if (!position) return null;
        const p = this.tmp.copy(position).project(camera);
        if (p.z < -1 || p.z > 1) return null;
        const gap = Math.hypot((p.x + 1) / 2 * width - cursor.x, (1 - p.y) / 2 * height - cursor.y);
        const far = THREE.MathUtils.smoothstep(camera.position.distanceTo(position), ...DRAWN_SYSTEM_LY);
        const reach = THREE.MathUtils.lerp(DRAWN_SYSTEM_PX[1], DRAWN_SYSTEM_PX[0], far);
        return gap <= reach ? { systemId: nearSystemId, position: () => position } : null;
    }

    // ── Système ─────────────────────────────────────────────────────────────

    zoomSystem(step) {
        const { planet, moon, asteroid } = this.engine.view.selection;
        if (step < 0) {
            if (moon || asteroid) this.straight(step);
            else if (planet) this.zoomInFromPlanet(step);
            else this.zoomInFree(step);
            return;
        }
        if (moon || planet || asteroid) this.zoomOutFromSelection(step);
        else this.zoomOutFree(step);
    }

    straight(step) {
        return this.engine.rig.zoomAt(0, 0, step, { free: true, minDist: this.engine.getMinDistance() });
    }

    zoomInFree(step) {
        const { engine } = this;
        const { rig, camera } = engine;
        const planet = this.target((cursor) => this.findPlanet(cursor));
        const minDist = engine.getMinDistance();
        if (!planet && !this.nearStar()) {
            rig.zoomAt(0, 0, step, { anchor: this.groundPoint(), minDist }); // vers le point visé, comme dans la galaxie
            return;
        }
        if (!planet) {
            const before = rig.distance();
            this.straight(step);
            rig.recenter(ORIGIN, Math.min(1, 1.5 * (1 - rig.distance() / before))); // l'étoile reste au centre
            return;
        }
        rig.zoomAt(0, 0, step, { anchor: planet.position(), minDist });
        const near = getDistanceForScreenFraction(planet.radius, camera, PLANET_PICK_FRACTION);
        if (rig.distance() > Math.max(near, minDist * 1.02)) return;
        this.hold();
        engine.keepDistance = true; // le geste garde la main : pas d'approche automatique
        engine.emitter.emit('select', { type: 'planet', id: planet.id, systemId: engine.view.system });
    }

    zoomInFromPlanet(step) {
        const { engine } = this;
        const host = engine.findPlanetEntry(engine.view.selection.planet);
        const moon = this.target((cursor) => {
            if (host && this.covers(host.mesh, cursor)) return null; // curseur sur la planète : on s'en approche
            return this.findBody(cursor, engine.moons.entries, 24, 'moon');
        });
        if (moon) {
            this.hold();
            engine.emitter.emit('select', { type: 'moon', id: moon.id, parentId: moon.parentId });
            return;
        }
        this.straight(step);
    }

    zoomOutFromSelection(step) {
        const { engine } = this;
        const { planet, moon } = engine.view.selection;
        this.straight(step);
        const distance = engine.rig.distance();
        if (moon) {
            const entry = engine.moons.getMoonEntry(moon);
            if (distance > (entry ? entry.radius * 1.5 : 3)) this.release('planet');
            return;
        }
        const size = getObjectRenderRadius(engine.findPlanetEntry(planet)?.mesh) ?? 0;
        const limit = size > 0 ? getDistanceForScreenFraction(size, engine.camera, 0.05) * (0.05 / PLANET_RELEASE_FRACTION) : 0;
        if (distance > THREE.MathUtils.clamp(limit, ...RELEASE_RANGE)) this.release('system');
    }

    /** Rend la sélection au niveau du dessus sans toucher à la distance : le geste continue. */
    release(to) {
        this.hold();
        this.engine.keepDistance = true;
        this.engine.emitter.emit('leave', { to });
    }

    zoomOutFree(step) {
        const { engine } = this;
        const { rig } = engine;
        const before = rig.distance();
        rig.zoomAt(0, 0, step, { free: true, minDist: 0 });
        // l'étoile revient au centre pendant le recul, l'horizon se redresse (après la vue du dessus)
        rig.recenter(ORIGIN, Math.min(1, 1.3 * (1 - before / rig.distance())));
        rig.straighten();
        if (rig.distance() < MAX_DIST_SOLAR * 0.995) return;
        this.hold();
        engine.leaving = true; // la caméra reste où elle est, le recul continue dans la Voie lactée
        engine.emitter.emit('leave', { to: 'galaxy' });
    }

    // ── Prise à l'écran ─────────────────────────────────────────────────────

    /** Planète visée ; aucune si le curseur est plus près de l'étoile (on zoome alors droit sur elle). */
    findPlanet(cursor) {
        const { engine } = this;
        const planet = this.findBody(cursor, engine.getPlanetEntries(), 30, 'planet');
        return planet && this.starGap(cursor) > planet.gapPx ? planet : null;
    }

    /** Point du plan des orbites sous le curseur, sans sortir du système. */
    groundPoint() {
        const { camera, controls } = this.engine;
        this.raycaster.setFromCamera(this.pointer.set(this.ndc.x, this.ndc.y), camera);
        return this.raycaster.ray.intersectPlane(ORBITS, this.ground)?.clampLength(0, this.engine.navigator.systemReach()) ?? controls.target;
    }

    nearStar() {
        return this.starGap(this.cursor()) <= STAR_PULL_PX;
    }

    /** Écart (px) entre le curseur et le bord de l'étoile du système. */
    starGap(cursor) {
        const star = this.engine.getStar();
        const p = star && this.project(star);
        return p ? Math.hypot(p.x - cursor.x, p.y - cursor.y) - p.radius : Infinity;
    }

    /** Corps le plus proche du curseur, à `radiusPx` px au plus de son bord. */
    findBody(cursor, entries, radiusPx, type) {
        let best = null;
        let bestPx = Infinity;
        for (const entry of entries) {
            const p = this.project(entry.mesh);
            if (!p) continue;
            const gap = Math.hypot(p.x - cursor.x, p.y - cursor.y) - p.radius;
            if (gap <= radiusPx && gap < bestPx) { best = entry; bestPx = gap; }
        }
        if (!best) return null;
        const { mesh, parentName } = best;
        return {
            type, data: mesh.userData, id: mesh.userData.name, parentId: parentName, radius: getObjectRenderRadius(mesh), gapPx: bestPx,
            position: () => mesh.getWorldPosition(this.tmp),
        };
    }

    covers(mesh, cursor) {
        const p = this.project(mesh);
        return !!p && Math.hypot(p.x - cursor.x, p.y - cursor.y) <= p.radius;
    }

    /** Centre et rayon apparents (px) ; null derrière la caméra. */
    project(mesh) {
        const { camera } = this.engine;
        const { width, height } = this.engine.viewportSize();
        const world = mesh.getWorldPosition(this.tmp);
        const distance = world.distanceTo(camera.position);
        world.project(camera);
        if (world.z < -1 || world.z > 1) return null;
        const focal = height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        return {
            x: (world.x + 1) / 2 * width,
            y: (1 - world.y) / 2 * height,
            radius: (getObjectRenderRadius(mesh) ?? 0) / distance * focal,
        };
    }
}
