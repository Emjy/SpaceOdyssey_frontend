'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SpaceEngine } from '../engine/SpaceEngine';
import { EXTRA_STAR_SYSTEMS } from '../data/starSystems';
import { useMoonBodies } from '../hooks/useMoonBodies';
import useNeighborhoodData from '../hooks/useNeighborhoodData';
import NeighborhoodPanel from './NeighborhoodPanel';
import ViewToolbar from './ViewToolbar';
import PickList from './PickList';
import { TEXTURE_CREDIT } from '../engine/materials/textureManifest';

const CREDIT_STYLE = {
    // au-dessus de la rangée du bas sur téléphone (variable posée par la feuille de la barre des vues)
    position: 'absolute', left: 16, bottom: 'var(--scene-credit-bottom, 10px)', margin: 0, fontSize: '0.7rem',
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

// Valeurs par défaut stables : un `[]` littéral serait une nouvelle référence à chaque rendu
// et relancerait la reconstruction côté moteur.
const NO_ITEMS = Object.freeze([]);

const NO_FLIGHT = { id: null, nonce: 0 };

/** Exécute `command(arg)` quand `nonce` change après le montage (jamais au montage). */
function useNonceCommand(engineRef, nonce, command, arg) {
    const lastRef = useRef(nonce);
    useEffect(() => {
        if (nonce === lastRef.current) return;
        lastRef.current = nonce;
        if (nonce > 0) engineRef.current?.[command](arg);
    }, [engineRef, nonce, command, arg]);
}

/**
 * Adaptateur React du moteur 3D : traduit les props en données / vue / commandes,
 * et les événements du moteur en callbacks. Aucun Three.js ici.
 */
export default function SpaceScene({
    planets = NO_ITEMS,
    asteroids = NO_ITEMS,
    exoplanetSystems = NO_ITEMS,
    galaxies = NO_ITEMS,
    infos = null,
    focusOnPlanet = false,
    resetViewNonce = 0,
    selectedMilkyWay,
    selectedPlanet,
    selectedAsteroid,
    selectedMoon,
    moons = NO_ITEMS,
    nbMoons = 0,
    focusStarSystem,
    focusNeighborhood,
    focusPlanet,
    focusAsteroid,
    focusMoon,
    paused = false,
    focusStarNonce = 0,
    showHZ = true,
    onSystemView,
    onToggleHZ,
    topDownNonce = 0,
    sideViewNonce = 0,
    flyNeighborhoodNonce = 0,
    flyToSystemRequest = NO_FLIGHT,
}) {
    const mountRef = useRef(null);
    const overlayRef = useRef(null);
    const tooltipRef = useRef(null);
    const tooltipTextRef = useRef(null);
    const engineRef = useRef(null);
    const [proximityPlanet, setProximityPlanet] = useState(null);

    const callbacksRef = useRef({});
    useLayoutEffect(() => {
        callbacksRef.current = { focusStarSystem, focusNeighborhood, focusPlanet, focusAsteroid, focusMoon };
    });
    const travelRef = useRef(null);
    const [traveling, setTraveling] = useState(false);
    const [arrival, setArrival] = useState(null);
    const [searchable, setSearchable] = useState(NO_ITEMS); // étoiles et systèmes, par nom (fournis par le moteur)
    const [pickList, setPickList] = useState(null);

    const starSystems = useMemo(() => [...EXTRA_STAR_SYSTEMS, ...exoplanetSystems], [exoplanetSystems]);
    const activeSystem = selectedMilkyWay === 'Solar System'
        ? 'solar'
        : starSystems.find((system) => system.milkyWayKey === selectedMilkyWay)?.id ?? null;
    const externalGalaxy = useMemo(() => (
        infos?.bodyType === 'Galaxy' && infos?.id !== 'milkyway' ? infos : null
    ), [infos]);
    const inMilkyWay = activeSystem == null && !externalGalaxy;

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
            if (type === 'neighborhood-star') {
                if (systemId) cb.focusStarSystem?.(systemId);
                else setArrival(engine.getNeighborhoodStar(id));
            } else if (type === 'galaxy-star' || type === 'star') cb.focusStarSystem?.(systemId);
            else if (type === 'planet') cb.focusPlanet?.(id, systemId);
            else if (type === 'asteroid') cb.focusAsteroid?.(id);
            else if (type === 'moon') cb.focusMoon?.(id, parentId);
        });
        engine.on('proximityPlanet', setProximityPlanet);
        engine.on('neighborhoodEntries', setSearchable);
        engine.on('pickList', setPickList);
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

    const neighborhood = useNeighborhoodData(inMilkyWay);
    useEffect(() => {
        if (neighborhood.status === 'ready') engineRef.current?.setData({ neighborhood: { stars: neighborhood.stars } });
    }, [neighborhood]);
    if (!inMilkyWay && arrival) setArrival(null); // fiche effacée en quittant la Voie lactée (ajustement pendant le rendu)
    if (!inMilkyWay && pickList) setPickList(null);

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
    useNonceCommand(engineRef, flyNeighborhoodNonce, 'flyToView', 'neighborhood');
    // étoile choisie au menu : vol puis plongée ; sans position connue, ouverture directe
    const lastFlightRef = useRef(flyToSystemRequest.nonce);
    useEffect(() => {
        const { id, nonce } = flyToSystemRequest;
        if (nonce === lastFlightRef.current) return;
        lastFlightRef.current = nonce;
        if (nonce > 0 && engineRef.current && !engineRef.current.goToSystem(id)) callbacksRef.current.focusStarSystem?.(id);
    }, [flyToSystemRequest]);

    return (
        <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
            <div ref={mountRef} style={{ position: 'absolute', inset: 0, cursor: 'grab' }} />
            <div ref={overlayRef} data-role="overlay" style={OVERLAY_STYLE} />
            <div ref={tooltipRef} data-role="tooltip" style={TOOLTIP_STYLE}>
                <span ref={tooltipTextRef} />
            </div>
            {activeSystem === 'solar' && <p style={CREDIT_STYLE}>{TEXTURE_CREDIT}</p>}
            {inMilkyWay && (
                <>
                    <NeighborhoodPanel
                        status={neighborhood.status}
                        entries={searchable}
                        onTravel={(id) => { setArrival(null); engineRef.current?.travelTo(id); }}
                        arrival={arrival}
                        traveling={traveling}
                        travelRef={travelRef}
                    />
                    <ViewToolbar context="milkyway" onView={(name) => { setArrival(null); engineRef.current?.flyToView(name); }} />
                    <PickList
                        list={pickList}
                        onChoose={(id) => engineRef.current?.choosePick(id)}
                        onClose={() => engineRef.current?.closePickList()}
                    />
                </>
            )}
            {activeSystem != null && (
                <ViewToolbar context="system" onView={onSystemView} showHZ={showHZ} onToggleHZ={onToggleHZ} />
            )}
        </div>
    );
}
