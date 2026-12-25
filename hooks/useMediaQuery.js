'use client';

import { useCallback, useSyncExternalStore } from 'react';

/** Vrai quand la requête média correspond (faux au rendu serveur et sans matchMedia). */
export default function useMediaQuery(query) {
    const subscribe = useCallback((onChange) => {
        if (typeof window === 'undefined' || !window.matchMedia) return () => {};
        const mq = window.matchMedia(query);
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, [query]);
    const getSnapshot = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false);
    return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
