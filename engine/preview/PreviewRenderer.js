import * as THREE from 'three';

const FRAME_MS = 1000 / 30; // les aperçus tournent lentement : 30 i/s suffisent

function defaultRendererFactory() {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    return renderer;
}

const defaultScheduler = {
    request: (fn) => requestAnimationFrame(fn),
    cancel: (id) => cancelAnimationFrame(id),
};

/**
 * Un seul contexte WebGL pour tous les aperçus du catalogue : chaque aperçu visible est rendu
 * à tour de rôle dans un coin du canvas WebGL hors écran, puis recopié dans son canvas 2D.
 * Les navigateurs limitent le nombre de contextes WebGL ; un catalogue peut afficher des dizaines
 * de corps (lunes de Jupiter).
 */
export function createPreviewRenderer({ rendererFactory = defaultRendererFactory, scheduler = defaultScheduler, now = () => performance.now() } = {}) {
    const entries = new Map(); // canvas 2D → { preview, visible }
    let renderer;
    let failed = false;
    let rafId = null;
    let last = null;
    let bufferW = 0;
    let bufferH = 0;

    const ensureRenderer = () => {
        if (renderer || failed) return renderer ?? null;
        try {
            renderer = rendererFactory();
        } catch (err) {
            failed = true;
            console.warn('Aperçus 3D indisponibles (WebGL) :', err?.message ?? err);
        }
        return renderer ?? null;
    };

    const hasVisible = () => [...entries.values()].some((e) => e.visible);

    const schedule = () => {
        if (rafId != null || !hasVisible()) return;
        rafId = scheduler.request(frame);
    };

    function frame() {
        rafId = null;
        const t = now();
        if (last != null && t - last < FRAME_MS - 1) { schedule(); return; }
        const deltaFrames = last == null ? 1 : Math.min((t - last) / (1000 / 60), 4);
        last = t;
        const visible = [...entries.entries()].filter(([, e]) => e.visible);
        const heavy = visible.find(([, e]) => e.preview.needsWork);
        heavy?.[1].preview.work();
        for (const [canvas, { preview }] of visible) {
            const w = canvas.width;
            const h = canvas.height;
            if (!w || !h) continue;
            if (w > bufferW || h > bufferH) {
                bufferW = Math.max(bufferW, w);
                bufferH = Math.max(bufferH, h);
                renderer.setPixelRatio?.(1);
                renderer.setSize(bufferW, bufferH, false);
            }
            preview.update(deltaFrames);
            preview.camera.aspect = w / h;
            preview.camera.updateProjectionMatrix();
            renderer.setViewport(0, 0, w, h);
            renderer.setScissor(0, 0, w, h);
            renderer.setScissorTest(true);
            renderer.render(preview.scene, preview.camera);
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.clearRect(0, 0, w, h);
                // l'origine WebGL est en bas : la zone rendue est le bas du tampon
                ctx.drawImage(renderer.domElement, 0, bufferH - h, w, h, 0, 0, w, h);
            }
        }
        schedule();
    }

    return {
        /** @returns {(() => void) | null} désinscription (libère l'aperçu), ou null sans WebGL */
        register(canvas, preview) {
            if (!ensureRenderer()) { preview.dispose(); return null; }
            entries.set(canvas, { preview, visible: true });
            schedule();
            return () => {
                const entry = entries.get(canvas);
                if (!entry) return;
                entries.delete(canvas);
                entry.preview.dispose();
                if (!entries.size && rafId != null) { scheduler.cancel(rafId); rafId = null; }
            };
        },
        setVisible(canvas, visible) {
            const entry = entries.get(canvas);
            if (!entry) return;
            entry.visible = visible;
            schedule();
        },
    };
}

let shared = null;
/** Rendu partagé de la page (créé à la première demande). */
export function getPreviewRenderer() {
    shared ??= createPreviewRenderer();
    return shared;
}
