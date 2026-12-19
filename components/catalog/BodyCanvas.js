'use client';

import { useEffect, useRef, useState } from 'react';
import { BodyPreview } from '../../engine/preview/BodyPreview';
import { getPreviewRenderer } from '../../engine/preview/PreviewRenderer';

// Résolution maximale d'un aperçu : à l'échelle, un corps voisin peut mesurer des milliers de
// pixels (Jupiter vu depuis Mars) ; un tampon WebGL de cette taille fait perdre le contexte.
const MAX_PIXELS = 1024;

/**
 * Corps céleste du catalogue rendu en 3D par le moteur (même construction que la vue orbitale),
 * via le rendu partagé des aperçus. La place occupée reste `size` ; le canvas déborde pour les
 * anneaux et le halo. `onUnavailable` est appelé si WebGL manque.
 */
export default function BodyCanvas({ body, kind, size, className = '', onUnavailable }) {
    const canvasRef = useRef(null);
    const [preview, setPreview] = useState(null);
    const extent = preview?.extent ?? 1;
    const cssSize = Math.round(size * extent);
    const dpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const pixels = Math.min(MAX_PIXELS, Math.max(1, Math.round(cssSize * dpr)));

    // Un aperçu par corps, créé et libéré avec le canvas ; recréé si le corps change.
    useEffect(() => {
        const canvas = canvasRef.current;
        const instance = new BodyPreview({ kind, body });
        const off = getPreviewRenderer().register(canvas, instance);
        if (!off) { onUnavailable?.(); return undefined; }
        setPreview(instance);
        let observer = null;
        if (typeof IntersectionObserver !== 'undefined') {
            observer = new IntersectionObserver(([entry]) => getPreviewRenderer().setVisible(canvas, entry.isIntersecting));
            observer.observe(canvas);
        }
        return () => { observer?.disconnect(); off(); };
    }, [kind, body, onUnavailable]);

    return (
        <div className={className} style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
            <canvas
                ref={canvasRef}
                width={pixels}
                height={pixels}
                aria-hidden="true"
                style={{
                    position: 'absolute', left: '50%', top: '50%', width: cssSize, height: cssSize,
                    transform: 'translate(-50%, -50%)', pointerEvents: 'none',
                    transition: 'width 720ms ease-out, height 720ms ease-out',
                }}
            />
        </div>
    );
}
