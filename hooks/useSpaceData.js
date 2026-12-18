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

// Chargement progressif : l'app s'affiche dès que le système solaire est prêt
// (planètes + astéroïdes). Exoplanètes et galaxies arrivent ensuite en arrière-plan
// et enrichissent les menus et la galaxie sans bloquer le premier affichage.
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
            fetchPlanets().then(ifActive(setPlanets)),
            fetchAsteroids().then(ifActive((data) => setAsteroids(Array.isArray(data) ? data : []))),
        ]).then((results) => {
            results.forEach((r) => { if (r.status === 'rejected') console.error(r.reason); });
            if (!cancelled) setLoadingSolar(false);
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
