'use client';

import { useEffect, useMemo, useState } from 'react';

const URL = '/data/neighborhood.json';
let cache = null; // promesse partagée : un seul téléchargement par session

function loadNeighborhood() {
    cache ??= fetch(URL).then((res) => {
        if (!res.ok) throw new Error(`Voisinage ${res.status}`);
        return res.json();
    });
    return cache;
}

/**
 * Étoiles du voisinage solaire (HYG), chargées seulement quand le niveau est ouvert.
 * @param {boolean} active
 * @returns {{ stars: object[], status: 'idle'|'loading'|'ready'|'error' }}
 */
export default function useNeighborhoodData(active) {
    const [result, setResult] = useState({ stars: [], ready: false, error: false });
    const { ready } = result;
    useEffect(() => {
        if (!active || ready) return undefined;
        let cancelled = false;
        loadNeighborhood()
            .then((data) => { if (!cancelled) setResult({ stars: data.stars ?? [], ready: true, error: false }); })
            .catch((err) => {
                console.error(err);
                cache = null; // nouvel essai à la prochaine ouverture du niveau
                if (!cancelled) setResult({ stars: [], ready: false, error: true });
            });
        return () => {
            cancelled = true;
            // En quittant le niveau, l'erreur est oubliée : la prochaine ouverture affiche « chargement ».
            setResult((r) => (r.error ? { ...r, error: false } : r));
        };
    }, [active, ready]);
    const status = ready ? 'ready' : result.error ? 'error' : active ? 'loading' : 'idle';
    return useMemo(() => ({ stars: result.stars, status }), [result.stars, status]);
}
