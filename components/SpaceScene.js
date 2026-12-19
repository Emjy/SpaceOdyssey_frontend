'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { SpaceEngine } from '../engine/SpaceEngine';
import { EXTRA_STAR_SYSTEMS } from '../data/starSystems';
import { useMoonBodies } from '../hooks/useMoonBodies';
import useNeighborhoodData from '../hooks/useNeighborhoodData';
import NeighborhoodPanel from './NeighborhoodPanel';
import { TEXTURE_CREDIT } from '../engine/materials/textureManifest';
import { NEIGHBORHOOD_RADIUS_LY } from '../engine/config';

const CREDIT_STYLE = {
    position: 'absolute', left: 16, bottom: 10, margin: 0, fontSize: '0.7rem',
    color: 'rgba(220, 230, 255, 0.5)', pointerEvents: 'none', zIndex: 2,
};
const OVERLAY_STYLE = {
    position: 'absolute',
    inset: 0,
    opacity: 0,
    pointerEvents: 'none',
    background: 'radial-gradient(circle at center, rgba(0,0,0,0.02) 0%, rgba(0,0,0,0.22) 38%, rgba(0,0,0,0.96) 100%)',
};

const TOOLTIP_STYLE = {
    position: 'absolute',
    left: 0,
    top: 0,
    opacity: 0,
    pointerEvents: 'none',
    transform: 'translate(-50%, calc(-100% - 14px))',
    padding: '6px 10px',
    borderRadius: 999,
    background: 'rgba(6, 10, 16, 0.88)',
    border: '1px solid rgba(255, 243, 183, 0.28)',
    color: '#fff3bf',
    fontSize: '12px',
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    backdropFilter: 'blur(6px)',
    WebkitBackdropFilter: 'blur(6px)',
};

/** Valeur de selectedMilkyWay pour le niveau « voisinage solaire ». */
export const NEIGHBORHOOD_KEY = 'Neighborhood';

/** Exécute `command` quand `nonce` change après le montage (jamais au montage). */
function useNonceCommand(engineRef, nonce, command) {
    const lastRef = useRef(nonce);
    useEffect(() => {
        if (nonce === lastRef.current) return;
        lastRef.current = nonce;
        if (nonce > 0) engineRef.current?.[command]();
    }, [engineRef, nonce, command]);
}

/**
 * Adaptateur React du moteur 3D : traduit les props en données / vue / commandes,
 * et les événements du moteur en callbacks. Aucun Three.js ici.
 */
export default function SpaceScene({
    planets = [],
    asteroids = [],
    exoplanetSystems = [],
    galaxies = [],
    infos = null,
    focusOnPlanet = false,
    resetViewNonce = 0,
    selectedMilkyWay,
    selectedPlanet,
    selectedAsteroid,
    selectedMoon,
    moons = [],
    nbMoons = 0,
    focusStarSystem,
    focusNeighborhood,
    focusPlanet,
    focusAsteroid,
    focusMoon,
    paused = false,
    focusStarNonce = 0,
    showHZ = true,
    topDownNonce = 0,
    sideViewNonce = 0,
}) {
    const mountRef = useRef(null);
    const overlayRef = useRef(null);
    const tooltipRef = useRef(null);
    const tooltipTextRef = useRef(null);
    const engineRef = useRef(null);
    const [proximityPlanet, setProximityPlanet] = useState(null);

    const callbacksRef = useRef({});
    callbacksRef.current = { focusStarSystem, focusNeighborhood, focusPlanet, focusAsteroid, focusMoon };
    const travelRef = useRef(null);
    const [traveling, setTraveling] = useState(false);
    const [arrival, setArrival] = useState(null);

    const starSystems = useMemo(() => [...EXTRA_STAR_SYSTEMS, ...exoplanetSystems], [exoplanetSystems]);
    const activeSystem = selectedMilkyWay === 'Solar System'
        ? 'solar'
        : selectedMilkyWay === NEIGHBORHOOD_KEY
        ? 'neighborhood'
        : starSystems.find((system) => system.milkyWayKey === selectedMilkyWay)?.id ?? null;
    const externalGalaxy = useMemo(() => (
        infos?.bodyType === 'Galaxy' && infos?.id !== 'milkyway' ? infos : null
    ), [infos]);

    const moonsHostPlanet = useMemo(() => {
        if (selectedMoon && selectedPlanet) return selectedPlanet;
        if (focusOnPlanet && selectedPlanet) return selectedPlanet;
        return proximityPlanet;
    }, [focusOnPlanet, proximityPlanet, selectedMoon, selectedPlanet]);
    const moonBodies = useMoonBodies({ hostPlanet: moonsHostPlanet, selectedPlanet, planets, moons });

    useEffect(() => {
        const engine = new SpaceEngine(mountRef.current);
        engineRef.current = engine;
        engine.on('select', ({ type, id, systemId, parentId }) => {
            const cb = callbacksRef.current;
            if (type === 'galaxy-star' && systemId === 'solar' && cb.focusNeighborhood) cb.focusNeighborhood();
            else if (type === 'neighborhood-star') {
                if (systemId) cb.focusStarSystem?.(systemId);
                else setArrival(engine.getNeighborhoodStar(id));
            } else if (type === 'galaxy-star' || type === 'star') cb.focusStarSystem?.(systemId);
            else if (type === 'planet') cb.focusPlanet?.(id, systemId);
            else if (type === 'asteroid') cb.focusAsteroid?.(id);
            else if (type === 'moon') cb.focusMoon?.(id, parentId);
        });
        engine.on('proximityPlanet', setProximityPlanet);
        engine.on('travel', (step) => {
            setTraveling(!!step);
            if (step && travelRef.current) {
                const fmt = (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
                travelRef.current.textContent = `Vers ${step.name} · ${fmt(step.traveledLy)} / ${fmt(step.totalLy)} al`;
            }
        });
        engine.on('overlay', (opacity) => {
            if (overlayRef.current) overlayRef.current.style.opacity = `${opacity}`;
        });
        engine.on('tooltip', (tip) => {
            const el = tooltipRef.current;
            if (!el) return;
            if (!tip) { el.style.opacity = '0'; return; }
            if (tooltipTextRef.current) tooltipTextRef.current.textContent = tip.text;
            el.style.left = `${tip.x}px`;
            el.style.top = `${tip.y}px`;
            el.style.opacity = '1';
        });
        return () => {
            engine.dispose();
            if (engineRef.current === engine) engineRef.current = null;
        };
    }, []);

    useEffect(() => {
        engineRef.current?.setData({ planets, asteroids, starSystems, galaxies });
    }, [planets, asteroids, starSystems, galaxies]);

    const inNeighborhood = activeSystem === 'neighborhood';
    const neighborhood = useNeighborhoodData(inNeighborhood);
    useEffect(() => {
        if (neighborhood.status === 'ready') engineRef.current?.setData({ neighborhood: { stars: neighborhood.stars } });
    }, [neighborhood]);
    if (!inNeighborhood && arrival) setArrival(null); // fiche effacée en quittant le niveau (ajustement pendant le rendu)
    // Recherche : étoiles HYG + systèmes NASA du voisinage (le moteur résout l'id d'un système apparié).
    const searchable = useMemo(() => [
        ...neighborhood.stars.map((s) => ({ id: s.id, name: s.name })),
        ...starSystems.filter((s) => s.distanceLy != null && s.distanceLy <= NEIGHBORHOOD_RADIUS_LY).map((s) => ({ id: s.id, name: s.name })),
    ], [neighborhood.stars, starSystems]);

    useEffect(() => {
        engineRef.current?.setView({
            system: activeSystem,
            galaxyKey: selectedMilkyWay ?? null,
            externalGalaxy,
            selection: { planet: selectedPlanet ?? null, moon: selectedMoon ?? null, asteroid: selectedAsteroid ?? null },
            showHabitableZone: showHZ,
            paused,
        });
    }, [activeSystem, selectedMilkyWay, externalGalaxy, selectedPlanet, selectedMoon, selectedAsteroid, showHZ, paused]);

    useEffect(() => {
        engineRef.current?.setMoons({ hostPlanet: moonsHostPlanet, moons: moonBodies, count: nbMoons });
    }, [moonsHostPlanet, moonBodies, nbMoons]);

    useNonceCommand(engineRef, resetViewNonce, 'resetView');
    useNonceCommand(engineRef, topDownNonce, 'topView');
    useNonceCommand(engineRef, sideViewNonce, 'sideView');
    useNonceCommand(engineRef, focusStarNonce, 'focusStar');

    return (
        <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
            <div ref={mountRef} style={{ position: 'absolute', inset: 0, cursor: 'grab' }} />
            <div ref={overlayRef} data-role="overlay" style={OVERLAY_STYLE} />
            <div ref={tooltipRef} data-role="tooltip" style={TOOLTIP_STYLE}>
                <span ref={tooltipTextRef} />
            </div>
            {activeSystem === 'solar' && <p style={CREDIT_STYLE}>{TEXTURE_CREDIT}</p>}
            {inNeighborhood && (
                <NeighborhoodPanel
                    status={neighborhood.status}
                    entries={searchable}
                    onTravel={(id) => { setArrival(null); engineRef.current?.travelTo(id); }}
                    arrival={arrival}
                    traveling={traveling}
                    travelRef={travelRef}
                />
            )}
        </div>
    );
}
