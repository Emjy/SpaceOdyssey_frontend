import * as THREE from 'three';

/**
 * Entrées pointeur sur le conteneur de la scène : survol (raycast), clic (appui et relâche
 * sans déplacement, comme l'original), glisser horizontal (rotation de la galaxie),
 * molette et pincement (zoom). Gère aussi le curseur.
 */
const MOUSE_SLOP_PX = 3; // au-delà, un appui devient un glisser
const TOUCH_SLOP_PX = 8; // un doigt tremble
const WHEEL_NOTCH_PX = 100;
// Débit de zoom plafonné : un cran toutes les 100 ms au plus (pavés tactiles et molettes rapides
// envoient des dizaines d'événements par seconde), avec une réserve d'un cran pour un cran isolé.
const ZOOM_REFILL_MS = 100;
const ZOOM_BUDGET_MAX = 1;
// Élan après un pincement : vitesse (logarithme de l'écart par ms) convertie en crans.
const FLING_STEPS = 260;
const FLING_MAX_STEPS = 2.5;
const FLING_MIN_STEPS = 0.3;
const LINE_PX = 16;
const PAGE_PX = 800;

export class PointerInput {
    /**
     * @param {HTMLElement} element
     * @param {{ getObjects: () => THREE.Object3D[], camera: THREE.Camera,
     *           onHover: (hit: object|null, pos: {x:number,y:number}|null) => void,
     *           onClick: (userData: object, hit: object) => void, onGalaxyDrag: (dx: number) => void,
     *           onZoom: (ndcX: number, ndcY: number, sign: number) => void,
     *           onInteract?: () => void, now?: () => number,
     *           onPointerClick?: (pos: {x:number,y:number}, hit: object|null) => boolean }} options
     *   onPointerClick : appelé à chaque clic (px CSS) ; renvoie true s'il a traité le clic.
     */
    constructor(element, { getObjects, camera, onHover, onClick, onGalaxyDrag, onZoom, onPinch = () => {}, onPinchEnd = () => {}, onMultiTouch = () => {}, onInteract = () => {}, onPointerClick = () => false, now = () => performance.now() }) {
        this.element = element;
        this.getObjects = getObjects;
        this.camera = camera;
        this.cb = { onHover, onClick, onGalaxyDrag, onZoom, onPinch, onPinchEnd, onMultiTouch, onInteract, onPointerClick };
        this.raycaster = new THREE.Raycaster();
        this.ndc = new THREE.Vector2();
        this.down = false;
        this.moved = false;
        this.slop = MOUSE_SLOP_PX;
        this.dragLastX = null;
        this.touches = new Set(); // doigts posés
        this.multiTouch = false;
        this.pinchDist = 0;
        this.pinch = null; // dernier point et vitesse du pincement
        this.pinchAt = 0;
        this.now = now;
        this.zoomBudget = ZOOM_BUDGET_MAX;
        this.zoomBudgetAt = now();
        element.style.cursor = 'grab';

        this.handlers = {
            pointerdown: (e) => this.onDown(e),
            pointermove: (e) => this.onMove(e),
            pointerup: (e) => this.onUp(e),
            pointerleave: () => this.onLeave(),
            wheel: (e) => this.onWheel(e),
            touchstart: (e) => this.onTouchStart(e),
            touchmove: (e) => this.onTouchMove(e),
            touchend: () => this.onTouchEnd(),
            touchcancel: () => { this.pinchDist = 0; },
        };
        this.windowHandlers = {
            pointermove: (e) => this.onDragMove(e),
            pointerup: (e) => { this.dragLastX = null; this.liftTouch(e.pointerId); },
            pointercancel: (e) => { this.dragLastX = null; this.liftTouch(e.pointerId); this.down = false; },
        };
        Object.entries(this.handlers).forEach(([type, fn]) => {
            const passive = type === 'touchstart' || type === 'touchmove';
            element.addEventListener(type, fn, type === 'wheel' ? { passive: false } : (passive ? { passive: true } : undefined));
        });
        Object.entries(this.windowHandlers).forEach(([type, fn]) => window.addEventListener(type, fn));
    }

    /** Dernier doigt levé : fin du geste à deux doigts. */
    liftTouch(id) {
        if (this.touches.delete(id) && !this.touches.size) this.cb.onMultiTouch(false);
    }

    get isDown() {
        return this.down;
    }

    toNdc(clientX, clientY) {
        const rect = this.element.getBoundingClientRect();
        return [((clientX - rect.left) / rect.width) * 2 - 1, ((clientY - rect.top) / rect.height) * -2 + 1];
    }

    pick(clientX, clientY) {
        const objects = this.getObjects();
        if (!objects.length) return null;
        const [x, y] = this.toNdc(clientX, clientY);
        this.raycaster.setFromCamera(this.ndc.set(x, y), this.camera);
        return this.raycaster.intersectObjects(objects)[0] ?? null;
    }

    hover(hit, pos) {
        // la scène peut reconnaître une cible que le lancer de rayon ne voit pas (étoiles prises à l'écran)
        const clickable = this.cb.onHover(hit, pos) ?? !!hit;
        this.element.style.cursor = clickable ? 'pointer' : (this.down ? 'grabbing' : 'grab');
    }

    onDown(e) {
        if (e.pointerType === 'touch') {
            this.touches.add(e.pointerId);
            if (this.touches.size > 1) { // deuxième doigt : pincement, jamais un clic
                this.down = false;
                this.multiTouch = true;
                this.cb.onMultiTouch(true);
                return;
            }
            this.multiTouch = false;
        }
        this.down = e.button == null || e.button === 0; // clic droit ou milieu : jamais une sélection
        this.slop = e.pointerType === 'touch' ? TOUCH_SLOP_PX : MOUSE_SLOP_PX;
        this.moved = false;
        this.downX = e.clientX;
        this.downY = e.clientY;
        this.dragLastX = e.clientX;
        this.hover(null, null);
        this.element.style.cursor = 'grabbing';
    }

    onMove(e) {
        if (this.multiTouch && this.touches.size) return;
        if (this.down) {
            if (Math.hypot(e.clientX - this.downX, e.clientY - this.downY) > this.slop) this.moved = true;
            return;
        }
        const rect = this.element.getBoundingClientRect();
        this.hover(this.pick(e.clientX, e.clientY), { x: e.clientX - rect.left, y: e.clientY - rect.top });
    }

    onUp(e) {
        const { down, moved, multiTouch } = this;
        this.down = false;
        this.moved = false;
        this.element.style.cursor = 'grab';
        if (!down || moved || multiTouch) return;
        const hit = this.pick(e.clientX, e.clientY);
        const rect = this.element.getBoundingClientRect();
        // clic en px CSS d'abord (prise en espace écran de la Voie lactée), sinon objet touché
        if (this.cb.onPointerClick({ x: e.clientX - rect.left, y: e.clientY - rect.top }, hit)) return;
        if (hit) this.cb.onClick(hit.object.userData, hit);
    }

    onLeave() {
        this.down = false;
        this.moved = false;
        this.hover(null, null);
        this.element.style.cursor = 'grab';
    }

    onDragMove(e) {
        if (this.dragLastX === null) return;
        const dx = e.clientX - this.dragLastX;
        this.dragLastX = e.clientX;
        if (dx !== 0) this.cb.onGalaxyDrag(dx);
    }

    onWheel(e) {
        e.preventDefault();
        this.cb.onInteract();
        const [x, y] = this.toNdc(e.clientX, e.clientY);
        // pas proportionnel au défilement (pavé tactile), un cran de molette (≈ 100 px) = 1
        const px = e.deltaY * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? PAGE_PX : 1);
        if (!px) return;
        this.zoom(x, y, Math.max(-1, Math.min(1, px / WHEEL_NOTCH_PX)));
    }

    /** Transmet un pas de zoom dans la limite du débit autorisé. */
    zoom(x, y, step) {
        const t = this.now();
        this.zoomBudget = Math.min(ZOOM_BUDGET_MAX, this.zoomBudget + (t - this.zoomBudgetAt) / ZOOM_REFILL_MS);
        this.zoomBudgetAt = t;
        const allowed = Math.sign(step) * Math.min(Math.abs(step), this.zoomBudget);
        if (Math.abs(allowed) < 1e-3) return;
        this.zoomBudget -= Math.abs(allowed);
        this.cb.onZoom(x, y, allowed);
    }

    onTouchStart(e) {
        this.cb.onInteract();
        if (e.touches.length === 2) {
            this.pinch = null;
            this.pinchAt = this.now();
            this.pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        }
    }

    onTouchMove(e) {
        if (e.touches.length !== 2 || !this.pinchDist) return;
        this.cb.onInteract();
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        const [x, y] = this.toNdc((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
        if (d < 1) return;
        // doigts qui s'écartent = zoom avant ; l'image suit les doigts, sans plafond ni retard
        const ratio = this.pinchDist / d;
        this.cb.onPinch(x, y, ratio);
        const t = this.now();
        const speed = Math.log(ratio) / Math.max(4, t - this.pinchAt);
        this.pinch = { x, y, speed: this.pinch ? this.pinch.speed * 0.6 + speed * 0.4 : speed };
        this.pinchAt = t;
        this.pinchDist = d;
    }

    onTouchEnd() {
        this.cb.onInteract();
        const { pinch } = this;
        this.pinchDist = 0;
        this.pinch = null;
        if (!pinch || this.now() - this.pinchAt > 60) return; // doigts arrêtés avant d'être levés : pas d'élan
        const steps = Math.max(-FLING_MAX_STEPS, Math.min(FLING_MAX_STEPS, pinch.speed * FLING_STEPS));
        if (Math.abs(steps) > FLING_MIN_STEPS) this.cb.onPinchEnd(pinch.x, pinch.y, steps);
    }

    dispose() {
        Object.entries(this.handlers).forEach(([type, fn]) => this.element.removeEventListener(type, fn));
        Object.entries(this.windowHandlers).forEach(([type, fn]) => window.removeEventListener(type, fn));
    }
}
