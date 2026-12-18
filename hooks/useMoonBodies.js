'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchBody, getMoonStubsFromPlanet } from '../lib/solarApi';

/**
 * Lunes de la planète hôte, complétées par leurs données détaillées (taille, orbite, densité)
 * dès qu'elles sont chargées. Tant qu'une lune n'est pas chargée, seuls { id, englishName }
 * sont connus et le moteur applique ses valeurs de repli.
 * @returns {object[]} référence stable tant que rien ne change
 */
export function useMoonBodies({ hostPlanet, selectedPlanet, planets = [], moons = [] }) {
    const cacheRef = useRef({}); // id → corps céleste (null si le chargement a échoué)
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
        Promise.all(missing.map((id) => fetchBody(id).then((body) => [id, body], () => [id, null])))
            .then((entries) => {
                if (cancelled) return;
                entries.forEach(([id, body]) => { cacheRef.current[id] = body; });
                setVersion((v) => v + 1);
            });
        return () => { cancelled = true; };
    }, [sourceMoons]);

    return useMemo(
        () => sourceMoons.map((moon) => ({ ...moon, ...(cacheRef.current[moon.id] ?? {}) })),
        // version : les données chargées sont dans le cache (ref)
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [sourceMoons, version]
    );
}
