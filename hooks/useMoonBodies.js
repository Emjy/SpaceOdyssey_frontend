'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchMoons, getMoonStubsFromPlanet } from '../lib/solarApi';

/**
 * Lunes de la planète hôte, complétées par leurs données détaillées (taille, orbite, densité)
 * dès qu'elles sont chargées. Tant qu'une lune n'est pas chargée, seuls { id, englishName }
 * sont connus et le moteur applique ses valeurs de repli.
 * @returns {object[]} référence stable tant que rien ne change
 */
export function useMoonBodies({ hostPlanet, selectedPlanet, planets = [], moons = [] }) {
    const cacheRef = useRef({}); // id → corps céleste (null si l'API ne le connaît pas)
    const [version, setVersion] = useState(0);

    const sourceMoons = useMemo(() => {
        if (!hostPlanet) return [];
        if (selectedPlanet === hostPlanet && moons.length) return moons;
        return getMoonStubsFromPlanet(planets.find((planet) => planet.id === hostPlanet));
    }, [hostPlanet, selectedPlanet, planets, moons]);

    useEffect(() => {
        const missing = sourceMoons.map((moon) => moon.id).filter((id) => id && !(id in cacheRef.current));
        if (!missing.length) return undefined;
        let cancelled = false;
        fetchMoons(hostPlanet)
            .catch(() => []) // échec : valeurs de repli, nouvel essai à la prochaine planète
            .then((bodies) => {
                if (cancelled || !bodies.length) return;
                const byId = new Map(bodies.map((body) => [body.id, body]));
                missing.forEach((id) => { cacheRef.current[id] = byId.get(id) ?? null; });
                setVersion((v) => v + 1);
            });
        return () => { cancelled = true; };
    }, [hostPlanet, sourceMoons]);

    return useMemo(
        () => sourceMoons.map((moon) => ({ ...moon, ...(cacheRef.current[moon.id] ?? {}) })),
        // version : les données chargées sont dans le cache (ref)
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [sourceMoons, version]
    );
}
