'use client';

import { useSyncExternalStore } from 'react';

const SERVER_SIZE = { width: 1280, height: 800 };
let cached = SERVER_SIZE;

function subscribe(onChange) {
    window.addEventListener('resize', onChange);
    return () => window.removeEventListener('resize', onChange);
}

/** Même objet tant que la taille ne change pas (exigé par useSyncExternalStore). */
function getSnapshot() {
    const { innerWidth: width, innerHeight: height } = window;
    if (cached.width !== width || cached.height !== height) cached = { width, height };
    return cached;
}

/** Taille de la fenêtre en px CSS ; 1280×800 au rendu serveur. */
export default function useViewportSize() {
    return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_SIZE);
}
