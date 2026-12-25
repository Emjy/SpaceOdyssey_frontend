import * as THREE from 'three';

/**
 * Entrées pointeur sur le conteneur de la scène : survol, clic, déplacement, rotation et zoom.
 *   souris : glisser = se déplacer ; clic droit (ou Ctrl, Maj) + glisser = pivoter ; molette = zoomer.
 *   doigts : un = se déplacer ; deux = zoomer (écart) et pivoter (glisser ou tourner les doigts).
 * L'état tactile est relu à chaque événement (e.touches) : un doigt levé ou perdu ne bloque jamais la suite.
 */
const MOUSE_SLOP_PX = 3; // au-delà, un appui devient un glisser
const TOUCH_SLOP_PX = 8; // un doigt tremble
const DOUBLE_CLICK_MS = 320;
const DOUBLE_CLICK_PX = 30;
const WHEEL_NOTCH_PX = 100;
// Débit de zoom plafonné : un cran toutes les 100 ms au plus (pavés tactiles et molettes rapides
// envoient des dizaines d'événements par seconde), avec une réserve d'un cran pour un cran isolé.
const ZOOM_REFILL_MS = 100;
const ZOOM_BUDGET_MAX = 1;
// Élan après un pincement : vitesse (logarithme de l'écart par ms) convertie en crans.
const FLING_STEPS = 260;
const FLING_MAX_STEPS = 2.5;
const FLING_MIN_STEPS = 0.3;
// À deux doigts, zoom et rotation se débloquent séparément : un pincement franc ne fait pas tourner la vue.
const PINCH_START_PX = 8;
const TURN_START_PX = 14;
const TWIST_START = 0.14; // radians
const FLING_WINDOW_MS = 60; // doigt arrêté avant d'être levé : pas d'élan
const LINE_PX = 16;
const PAGE_PX = 800;

export class PointerInput {
    /**
     * @param {HTMLElement} element
     * @param {{ getObjects: () => THREE.Object3D[], camera: THREE.Camera,
     *           onHover: (hit: object|null, pos: {x:number,y:number}|null) => void,
     *           onClick: (userData: object, hit: object) => void,
     *           onMove?: (dx: number, dy: number) => void, onTurn?: (dx: number, dy: number, twist: number) => void,
     *           onFling?: (kind: 'move'|'turn', vx: number, vy: number) => void, onDragStart?: () => void,
     *           onZoom: (ndcX: number, ndcY: number, sign: number) => void,
     *           onInteract?: () => void, now?: () => number,
     *           onPointerClick?: (pos: {x:number,y:number}, hit: object|null, touch: boolean) => boolean }} options
     *   onPointerClick : appelé à chaque clic (px CSS) ; renvoie true s'il a traité le clic.
     */
    constructor(element, { getObjects, camera, onHover, onClick, onZoom, onMove = () => {}, onTurn = () => {}, onFling = () => {}, onDragStart = () => {}, onPinch = () => {}, onPinchEnd = () => {}, onInteract = () => {}, onPointerClick = () => false, onDoubleClick = () => {}, now = () => performance.now() }) {
        this.element = element;
        this.getObjects = getObjects;
        this.camera = camera;
        this.cb = { onHover, onClick, onZoom, onMove, onTurn, onFling, onDragStart, onPinch, onPinchEnd, onInteract, onPointerClick, onDoubleClick };
        this.raycaster = new THREE.Raycaster();
        this.ndc = new THREE.Vector2();
        this.down = false;
        this.moved = false;
        this.slop = MOUSE_SLOP_PX;
        this.drag = null;        // glisser à la souris : { x, y, turn, moved }
        this.touches = new Set(); // doigts posés
        this.gesture = null;     // geste tactile en cours (voir readTouches)
        this.speed = null;       // vitesse du dernier déplacement, pour l'élan
        this.multiTouch = false;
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
            touchend: (e) => this.onTouchEnd(e),
            touchcancel: (e) => { this.pinch = null; this.speed = null; this.readTouches(e); },
            contextmenu: (e) => e.preventDefault(), // le clic droit fait pivoter la vue
        };
        this.windowHandlers = {
            pointermove: (e) => this.onDragMove(e),
            pointerup: (e) => { this.endDrag(); this.touches.delete(e.pointerId); },
            pointercancel: (e) => { this.drag = null; this.touches.delete(e.pointerId); this.down = false; },
        };
        Object.entries(this.handlers).forEach(([type, fn]) => {
            const passive = type === 'touchstart' || type === 'touchmove';
            element.addEventListener(type, fn, type === 'wheel' ? { passive: false } : (passive ? { passive: true } : undefined));
        });
        Object.entries(this.windowHandlers).forEach(([type, fn]) => window.addEventListener(type, fn));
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
            if (e.isPrimary) this.touches.clear(); // premier doigt posé : rien ne traîne d'un geste interrompu
            this.touches.add(e.pointerId);
            if (this.touches.size > 1) { // deuxième doigt : pincement, jamais un clic
                this.down = false;
                this.multiTouch = true;
                return;
            }
            this.multiTouch = false;
        }
        this.down = e.button == null || e.button === 0; // clic droit ou milieu : jamais une sélection
        this.slop = e.pointerType === 'touch' ? TOUCH_SLOP_PX : MOUSE_SLOP_PX;
        this.moved = false;
        this.downX = e.clientX;
        this.downY = e.clientY;
        if (e.pointerType !== 'touch') {
            this.speed = null;
            this.drag = { x: e.clientX, y: e.clientY, turn: e.button === 2 || e.ctrlKey || e.shiftKey || e.metaKey, moved: false };
            this.cb.onDragStart();
        }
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
        const at = this.now();
        const last = this.lastClick;
        this.lastClick = { at, x: e.clientX, y: e.clientY };
        if (last && at - last.at < DOUBLE_CLICK_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE_CLICK_PX) {
            this.lastClick = null;
            this.cb.onDoubleClick(...this.toNdc(e.clientX, e.clientY));
            return;
        }
        const hit = this.pick(e.clientX, e.clientY);
        const rect = this.element.getBoundingClientRect();
        // clic en px CSS d'abord (prise en espace écran de la Voie lactée), sinon objet touché
        if (this.cb.onPointerClick({ x: e.clientX - rect.left, y: e.clientY - rect.top }, hit, e.pointerType === 'touch')) return;
        if (hit) this.cb.onClick(hit.object.userData, hit);
    }

    onLeave() {
        this.down = false;
        this.moved = false;
        this.hover(null, null);
        this.element.style.cursor = 'grab';
    }

    onDragMove(e) {
        const { drag } = this;
        if (!drag || e.pointerType === 'touch') return;
        if (e.buttons === 0) { this.drag = null; return; } // bouton relâché hors de la fenêtre
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) <= MOUSE_SLOP_PX) return;
        drag.moved = true;
        drag.x = e.clientX;
        drag.y = e.clientY;
        if (dx || dy) this.slide(drag.turn ? 'turn' : 'move', dx, dy);
    }

    endDrag() {
        if (this.drag?.moved) this.release();
        this.drag = null;
    }

    /** Déplace ou fait pivoter la vue, et retient la vitesse. */
    slide(kind, dx, dy, twist = 0) {
        this.cb.onInteract();
        if (kind === 'move') this.cb.onMove(dx, dy);
        else this.cb.onTurn(dx, dy, twist);
        const t = this.now();
        const last = this.speed?.kind === kind ? this.speed : null;
        const dt = Math.max(4, last ? t - last.at : 16);
        const mix = (old, v) => (last ? old * 0.6 + v * 0.4 : v);
        this.speed = { kind, at: t, x: mix(last?.x, dx / dt), y: mix(last?.y, dy / dt) };
    }

    /** Geste relâché : l'élan prolonge le mouvement, sauf si le doigt s'était arrêté. */
    release() {
        const { speed } = this;
        this.speed = null;
        if (speed && this.now() - speed.at <= FLING_WINDOW_MS) this.cb.onFling(speed.kind, speed.x, speed.y);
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

    /** Repart de la position actuelle des doigts : aucun saut quand l'un d'eux se pose ou se lève. */
    readTouches(e) {
        const touches = Array.from(e.touches ?? []);
        if (!touches.length) { this.gesture = null; return; }
        this.gesture = { ...this.measure(touches), travel: { x: 0, y: 0, twist: 0, spread: 0 }, sliding: false, pinching: false, turning: false };
    }

    /** Nombre de doigts, milieu, écart et angle des deux premiers. */
    measure([a, b]) {
        if (!b) return { count: 1, x: a.clientX, y: a.clientY, spread: 0, angle: 0 };
        const dx = b.clientX - a.clientX;
        const dy = b.clientY - a.clientY;
        return { count: 2, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, spread: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
    }

    onTouchStart(e) {
        this.cb.onInteract();
        this.cb.onDragStart();
        this.pinch = null;
        this.speed = null;
        this.pinchAt = this.now();
        this.readTouches(e);
    }

    onTouchMove(e) {
        const g = this.gesture;
        const touches = Array.from(e.touches ?? []);
        if (!g || !touches.length) return;
        this.cb.onInteract();
        const next = this.measure(touches);
        if (next.count !== g.count) { this.readTouches(e); return; }
        const dx = next.x - g.x;
        const dy = next.y - g.y;
        const { travel } = g;
        travel.x += dx;
        travel.y += dy;
        if (g.count === 1) {
            Object.assign(g, next);
            g.sliding ||= Math.hypot(travel.x, travel.y) > TOUCH_SLOP_PX;
            if (g.sliding) this.slide('move', dx, dy);
            return;
        }
        if (next.spread < 1) return;
        const ratio = g.spread / next.spread;
        const twist = Math.atan2(Math.sin(next.angle - g.angle), Math.cos(next.angle - g.angle));
        travel.spread += next.spread - g.spread;
        travel.twist += twist;
        Object.assign(g, next);
        // le geste déjà engagé rend l'autre deux fois plus difficile à déclencher
        g.pinching ||= Math.abs(travel.spread) > PINCH_START_PX * (g.turning ? 2 : 1);
        const hold = g.pinching ? 2 : 1;
        g.turning ||= Math.hypot(travel.x, travel.y) > TURN_START_PX * hold || Math.abs(travel.twist) > TWIST_START * hold;
        if (g.turning) this.slide('turn', dx, dy, twist);
        if (g.pinching) this.zoomPinch(next, ratio);
    }

    /** Doigts qui s'écartent = zoom avant ; l'image suit les doigts, sans plafond ni retard. */
    zoomPinch({ x: clientX, y: clientY }, ratio) {
        const [x, y] = this.toNdc(clientX, clientY);
        this.cb.onPinch(x, y, ratio);
        const t = this.now();
        const speed = Math.log(ratio) / Math.max(4, t - this.pinchAt);
        this.pinch = { x, y, speed: this.pinch ? this.pinch.speed * 0.6 + speed * 0.4 : speed };
        this.pinchAt = t;
    }

    onTouchEnd(e) {
        this.cb.onInteract();
        const { pinch } = this;
        this.pinch = null;
        this.readTouches(e);
        if (!this.gesture) this.release();
        else this.speed = null;
        if (!pinch || this.now() - this.pinchAt > FLING_WINDOW_MS) return; // doigts arrêtés avant d'être levés : pas d'élan
        const steps = Math.max(-FLING_MAX_STEPS, Math.min(FLING_MAX_STEPS, pinch.speed * FLING_STEPS));
        if (Math.abs(steps) > FLING_MIN_STEPS) this.cb.onPinchEnd(pinch.x, pinch.y, steps);
    }

    dispose() {
        Object.entries(this.handlers).forEach(([type, fn]) => this.element.removeEventListener(type, fn));
        Object.entries(this.windowHandlers).forEach(([type, fn]) => window.removeEventListener(type, fn));
    }
}
