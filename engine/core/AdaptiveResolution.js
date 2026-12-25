const WINDOW = 60;          // images observées avant de décider
const SLOW_FRAME_MS = 30;   // moins de ~33 images/s
const SLOW_SHARE = 0.6;     // part d'images lentes qui déclenche la baisse
const STEP = 0.75;

/**
 * Baisse la résolution du rendu quand l'appareil n'arrive pas à suivre pendant une interaction :
 * mieux vaut une image un peu moins fine qu'un zoom saccadé. Jamais sous 1 pixel par px CSS.
 */
export class AdaptiveResolution {
    /** @param {{ ratio: number, apply: (ratio: number) => void, min?: number }} options */
    constructor({ ratio, apply, min = 1 }) {
        this.ratio = ratio;
        this.apply = apply;
        this.min = min;
        this.frames = 0;
        this.slow = 0;
    }

    /** @param {number} elapsedMs durée réelle depuis l'image précédente, pendant une interaction */
    sample(elapsedMs) {
        if (this.ratio <= this.min) return;
        this.frames++;
        if (elapsedMs > SLOW_FRAME_MS) this.slow++;
        if (this.frames < WINDOW) return;
        const struggling = this.slow / this.frames >= SLOW_SHARE;
        this.frames = 0;
        this.slow = 0;
        if (!struggling) return;
        this.ratio = Math.max(this.min, this.ratio * STEP);
        this.apply(this.ratio);
    }
}
