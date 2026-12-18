import { FRAME_TIME_60FPS, INTERACTION_BOOST_MS } from '../config';
import { now as clockNow } from '../../lib/testMode';

const MAX_DELTA_MS = 100;

const defaultScheduler = {
    request: (fn) => requestAnimationFrame(fn),
    cancel: (id) => cancelAnimationFrame(id),
};

/**
 * Boucle de rendu à FPS adaptatif : 60 FPS pendant une interaction (boost ou isActive()),
 * `idleFps` au repos, rien du tout en pause ou quand l'onglet est caché.
 * onFrame reçoit { now, deltaMs, deltaFrames, damp } ; damp(base) corrige un facteur
 * d'amortissement « par image à 60 FPS » pour la durée réelle écoulée.
 */
export class RenderLoop {
    constructor({ onFrame, scheduler = defaultScheduler, now = clockNow, idleFps = 36, isActive = () => false }) {
        this.onFrame = onFrame;
        this.scheduler = scheduler;
        this.now = now;
        this.idleFps = idleFps;
        this.isActive = isActive;
        this.paused = false;
        this.hidden = false;
        this.boostUntil = 0;
        this.frameId = null;
        this.lastRenderTime = 0;
        this.tick = this.tick.bind(this);
    }

    start() {
        this.lastRenderTime = this.now() - FRAME_TIME_60FPS;
        this.frameId = this.scheduler.request(this.tick);
    }

    stop() {
        if (this.frameId !== null) this.scheduler.cancel(this.frameId);
        this.frameId = null;
    }

    setPaused(paused) { this.paused = paused; }
    setHidden(hidden) { this.hidden = hidden; }
    setIdleFps(fps) { this.idleFps = fps; }
    boost(ms = INTERACTION_BOOST_MS) { this.boostUntil = this.now() + ms; }

    tick() {
        this.frameId = this.scheduler.request(this.tick);
        const now = this.now();
        if (this.paused || this.hidden) {
            this.lastRenderTime = now;
            return;
        }
        const interactive = now < this.boostUntil || this.isActive();
        const targetFps = interactive ? 60 : this.idleFps;
        const targetFrameTime = FRAME_TIME_60FPS * (60 / targetFps);
        const elapsed = now - this.lastRenderTime;
        if (elapsed < targetFrameTime) return;

        const deltaMs = Math.min(elapsed, MAX_DELTA_MS);
        const deltaFrames = deltaMs / FRAME_TIME_60FPS;
        this.lastRenderTime = now;
        this.onFrame({
            now,
            deltaMs,
            deltaFrames,
            damp: (base) => 1 - Math.pow(1 - base, deltaFrames),
        });
    }
}
