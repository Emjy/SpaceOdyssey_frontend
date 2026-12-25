'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SpaceEngine } from '../engine/SpaceEngine';
import { EXTRA_STAR_SYSTEMS } from '../data/starSystems';
import { useMoonBodies } from '../hooks/useMoonBodies';
import useNeighborhoodData from '../hooks/useNeighborhoodData';
import NeighborhoodPanel from './NeighborhoodPanel';
import ViewToolbar from './ViewToolbar';
import PickList from './PickList';
import GestureHint from './GestureHint';
import { TEXTURE_CREDIT } from '../engine/materials/textureManifest';

const CREDIT_STYLE = {
    // au-dessus de la rangée du bas sur téléphone (variable posée par la feuille de la barre des vues)
    position: 'absolute', left: 16, bottom: 'var(--scene-credit-bottom, 10px)', margin: 0, fontSize: '0.7rem',
    color: 'rgba(220, 230, 255, 0.5)', pointerEvents: 'none', zIndex: 2,
};
const UNAVAILABLE_STYLE = {
    position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 'min(420px, 80vw)',
    margin: 0, textAlign: 'center', lineHeight: 1.5, color: 'rgba(236, 244, 255, 0.8)',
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
    leaveTo,
    solarReady = true,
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
    const tooltipRef = useRef(null);
    const tooltipTextRef = useRef(null);
    const engineRef = useRef(null);
    const [unavailable, setUnavailable] = useState(false);
    const [proximityPlanet, setProximityPlanet] = useState(null);

    const callbacksRef = useRef({});
    useLayoutEffect(() => {
        callbacksRef.current = { focusStarSystem, focusNeighborhood, focusPlanet, focusAsteroid, focusMoon, leaveTo };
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
        let engine;
        try {
            engine = new SpaceEngine(mountRef.current);
        } catch (err) {
            // sans WebGL, menus, fiches et catalogue restent utilisables
            console.error('Scène 3D indisponible :', err);
            setUnavailable(true);
            return undefined;
        }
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
        engine.on('leave', ({ to }) => callbacksRef.current.leaveTo?.(to));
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
        engineRef.current?.setData({ starSystems, galaxies });
    }, [starSystems, galaxies]);
    useEffect(() => {
        // le système solaire n'est construit qu'une fois, avec toutes ses données
        if (solarReady) engineRef.current?.setData({ planets, asteroids });
    }, [solarReady, planets, asteroids]);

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

    // zoom au clavier : + et −, au centre de l'écran
    useEffect(() => {
        if (paused) return undefined;
        const onKeyDown = (e) => {
            if (e.ctrlKey || e.metaKey || e.altKey || ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
            if (e.key === '+' || e.key === '=') engineRef.current?.zoomBy(-1);
            else if (e.key === '-') engineRef.current?.zoomBy(1);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [paused]);

    return (
        <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
            <div ref={mountRef} style={{ position: 'absolute', inset: 0, cursor: 'grab' }} />
            <div ref={tooltipRef} data-role="tooltip" style={TOOLTIP_STYLE}>
                <span ref={tooltipTextRef} />
            </div>
            {unavailable && (
                <p role="alert" style={UNAVAILABLE_STYLE}>
                    La vue 3D ne peut pas s&apos;afficher : ce navigateur n&apos;a pas accès à WebGL. Le catalogue et les fiches restent disponibles.
                </p>
            )}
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
                    <ViewToolbar context="milkyway" onView={(name) => {
                        setArrival(null);
                        if (name === 'sun') engineRef.current?.goToSystem('solar'); // jusqu'au Soleil, d'un seul mouvement
                        else engineRef.current?.flyToView(name);
                    }} />
                    <PickList
                        list={pickList}
                        onChoose={(id) => engineRef.current?.choosePick(id)}
                        onClose={() => engineRef.current?.closePickList()}
                    />
                </>
            )}
            {!unavailable && !paused && <GestureHint />}
            {activeSystem != null && (
                <ViewToolbar context="system" onView={onSystemView} showHZ={showHZ} onToggleHZ={onToggleHZ} />
            )}
        </div>
    );
}
