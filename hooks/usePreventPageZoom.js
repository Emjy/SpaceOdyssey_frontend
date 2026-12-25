'use client';

import { useEffect } from 'react';

/**
 * Empêche Safari iOS de zoomer la page entière (pincement, gestes) : l'interface reste à l'échelle,
 * seule la scène 3D zoome (ses propres gestes). Safari ignore parfois user-scalable=no.
 * Les événements sont seulement « annulés », jamais arrêtés : la scène les reçoit toujours.
 */
export default function usePreventPageZoom() {
    useEffect(() => {
        const block = (e) => e.preventDefault();
        const blockPinch = (e) => {
            if ((e.touches?.length ?? 0) > 1 || (e.scale !== undefined && e.scale !== 1)) e.preventDefault();
        };
        const opts = { passive: false };
        document.addEventListener('gesturestart', block, opts);
        document.addEventListener('gesturechange', block, opts);
        document.addEventListener('touchmove', blockPinch, opts);
        return () => {
            document.removeEventListener('gesturestart', block, opts);
            document.removeEventListener('gesturechange', block, opts);
            document.removeEventListener('touchmove', blockPinch, opts);
        };
    }, []);
}
