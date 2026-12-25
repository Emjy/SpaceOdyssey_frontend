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

/** Attend un moment calme du navigateur (repli : 1,5 s) avant de lancer `fn` ; renvoie l'annulation. */
function whenIdle(fn) {
    if (typeof window !== 'undefined' && window.requestIdleCallback) {
        const id = window.requestIdleCallback(fn, { timeout: 4000 });
        return () => window.cancelIdleCallback?.(id);
    }
    const id = setTimeout(fn, 1500);
    return () => clearTimeout(id);
}

/**
 * Étoiles du voisinage solaire (HYG), chargées dans la Voie lactée une fois la page au repos.
 * @param {boolean} active vrai dans la Voie lactée
 * @returns {{ stars: object[], status: 'idle'|'loading'|'ready'|'error' }}
 */
export default function useNeighborhoodData(active) {
    const [result, setResult] = useState({ stars: [], ready: false, error: false });
    const { ready } = result;
    useEffect(() => {
        if (!active || ready) return undefined;
        let cancelled = false;
        const cancelIdle = whenIdle(() => {
            loadNeighborhood()
                .then((data) => { if (!cancelled) setResult({ stars: data.stars ?? [], ready: true, error: false }); })
                .catch((err) => {
                    console.error(err);
                    cache = null; // nouvel essai au prochain retour dans la Voie lactée
                    if (!cancelled) setResult({ stars: [], ready: false, error: true });
                });
        });
        return () => {
            cancelled = true;
            cancelIdle();
            // En quittant le niveau, l'erreur est oubliée : la prochaine ouverture affiche « chargement ».
            setResult((r) => (r.error ? { ...r, error: false } : r));
        };
    }, [active, ready]);
    const status = ready ? 'ready' : result.error ? 'error' : active ? 'loading' : 'idle';
    return useMemo(() => ({ stars: result.stars, status }), [result.stars, status]);
}
