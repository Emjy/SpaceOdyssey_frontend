'use client';

import { useState, useEffect } from 'react';
import { fetchPlanets, fetchAsteroids } from '../lib/solarApi';

async function fetchExoplanetSystems() {
    const res = await fetch('/api/exoplanets');
    if (!res.ok) throw new Error(`Erreur exoplanètes: ${res.status}`);
    return res.json();
}

async function fetchGalaxies() {
    const res = await fetch('/api/galaxies');
    if (!res.ok) throw new Error(`Erreur galaxies: ${res.status}`);
    return res.json();
}

// Chargement progressif : rien n'est bloquant. La Voie lactée s'affiche tout de suite (elle ne dépend
// d'aucune API) ; système solaire, exoplanètes et galaxies enrichissent la scène et les menus à leur arrivée.
export default function useSpaceData() {
    const [planets, setPlanets] = useState([]);
    const [asteroids, setAsteroids] = useState([]);
    const [exoplanetSystems, setExoplanetSystems] = useState([]);
    const [galaxies, setGalaxies] = useState([]);
    const [loadingSolar, setLoadingSolar] = useState(true);
    const [loadingExo, setLoadingExo] = useState(true);
    const [loadingGalaxies, setLoadingGalaxies] = useState(true);

    useEffect(() => {
        let cancelled = false;
        const ifActive = (fn) => (value) => { if (!cancelled) fn(value); };

        Promise.allSettled([
            fetchPlanets(), fetchAsteroids(),
        ]).then((results) => {
            results.forEach((r) => { if (r.status === 'rejected') console.error(r.reason); });
            if (cancelled) return;
            const [planetList, asteroidList] = results.map((r) => (Array.isArray(r.value) ? r.value : []));
            setPlanets(planetList);
            setAsteroids(asteroidList);
            setLoadingSolar(false);
        });

        fetchExoplanetSystems()
            .then(ifActive((data) => setExoplanetSystems(Array.isArray(data) ? data : [])))
            .catch(console.error)
            .finally(() => { if (!cancelled) setLoadingExo(false); });

        fetchGalaxies()
            .then(ifActive((data) => setGalaxies(Array.isArray(data) ? data : [])))
            .catch(console.error)
            .finally(() => { if (!cancelled) setLoadingGalaxies(false); });

        return () => { cancelled = true; };
    }, []);

    return {
        planets,
        asteroids,
        exoplanetSystems,
        galaxies,
        loading: loadingSolar,
        loadingExo,
        loadingGalaxies,
        error: null,
    };
}
