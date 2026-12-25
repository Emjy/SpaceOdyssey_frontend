'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { MdInfo, MdInfoOutline } from 'react-icons/md';

import styles from '../styles/HomePage.module.css';

import useSpaceData    from '../hooks/useSpaceData';
import useFocusManager from '../hooks/useFocusManager';

import NavigationMenu   from './NavigationMenu';
import Informations     from './Informations';
import CatalogView      from './catalog/CatalogView';
import InfinityLoader   from './InfinityLoader';
import usePreventPageZoom from '../hooks/usePreventPageZoom';

// Le moteur 3D commence à se charger tout de suite, sans attendre les données.
const SpaceScene = dynamic(() => import('./SpaceScene'), {
    ssr: false,
    loading: () => <div className={styles.loadingState}><InfinityLoader size={64} /></div>,
});

export default function HomePage() {
    // Petit écran : le choix de vue passe sous le fil d'Ariane (rendu par NavigationMenu).
    const [mobileInfoOpen, setMobileInfoOpen] = useState(false);
    const [resetViewNonce, setResetViewNonce] = useState(0);
    const [topDownNonce, setTopDownNonce] = useState(0);
    const [sideViewNonce, setSideViewNonce] = useState(0);
    const [viewMode, setViewMode] = useState('orbital'); // 'orbital' | 'catalog'
    const [showHZ, setShowHZ] = useState(true);

    const { planets, asteroids, exoplanetSystems, galaxies, loading, loadingExo } = useSpaceData();

    const {
        setFocusOnPlanet,
        setFocusOnMoon,
        setFocusOnAsteroid,
        setFocusSA,
        setFocusSolarSystem,

        focusOneMoon,
        focusOnPlanet,
        selectedMilkyWay, setSelectedMilkyWay,
        selectedSolarSystem, setSelectedSolarSystem,
        selectedPlanet,
        selectedAsteroid, setSelectedAsteroid,
        selectedMoon,
        infos,
        moons, setMoons,
        nbMoons,
        allExtraSystems,

        focusMilkyWay,
        focusNeighborhood,
        flyNeighborhoodNonce,
        flyToStarSystem,
        flyToSystemRequest,
        focusCatalogGalaxy,
        patchGalaxyInfos,
        focusSagittarusA,
        focusOnSolarSystem,
        focusStarSystem,
        focusPlanet,
        focusAsteroid,
        focusMoon,
        leaveTo,
        focusStarNonce,
    } = useFocusManager(planets, asteroids, exoplanetSystems);

    const selectedExternalGalaxy = infos?.bodyType === 'Galaxy' && infos?.id !== 'milkyway' ? infos : null;
    const orbitalGalaxyImage = selectedExternalGalaxy?.image ?? selectedExternalGalaxy?.orbitalImage ?? null;
    usePreventPageZoom();
    const isCatalog = viewMode === 'catalog';
    // Catalogue : rechoisir la lune affichée ne la désélectionne pas (le carrousel resterait sans lune)
    const focusMoonInCatalog = useCallback((moon, planet) => focusMoon(moon, planet, { toggle: false }), [focusMoon]);
    const shouldUseExternalGalaxyHero = !isCatalog && !!selectedExternalGalaxy && !!orbitalGalaxyImage;

    // Raccourcis clavier globaux
    useEffect(() => {
        function onKeyDown(e) {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+R recharge la page, rien d'autre
            if (e.key === 'r' || e.key === 'R') {
                if (viewMode === 'orbital') setResetViewNonce(v => v + 1);
            }
            if (e.key === 'h' || e.key === 'H') {
                if (viewMode === 'orbital') setShowHZ(v => !v);
            }
        }
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [viewMode]);

    /** Vues du système visité (barre des vues). */
    const handleSystemView = (view) => {
        if (view === 'reset') setResetViewNonce((n) => n + 1);
        else if (view === 'side') setSideViewNonce((n) => n + 1);
        else if (view === 'top') setTopDownNonce((n) => n + 1);
    };

    const modeTabs = (
        <div className={styles.modeTabs}>
            <button
                type="button"
                aria-pressed={!isCatalog}
                aria-label="Vue orbitale"
                className={`${styles.modeTab} ${!isCatalog ? styles.modeTabActive : ''}`}
                onClick={() => setViewMode('orbital')}
            >
                <span className={styles.modeTabLong}>Vue orbitale</span>
                <span className={styles.modeTabShort} aria-hidden>3D</span>
            </button>
            <button
                type="button"
                aria-pressed={isCatalog}
                className={`${styles.modeTab} ${isCatalog ? styles.modeTabActive : ''}`}
                onClick={() => setViewMode('catalog')}
            >
                Catalogue
            </button>
        </div>
    );

    return (
        <div className={`${styles.pageBackground} ${isCatalog ? styles.pageBackgroundCatalog : styles.pageBackgroundOrbital}`}>

            {/* Scène 3D — toujours montée, masquée en mode catalogue */}
            <div
                className={styles.sceneLayer}
                style={isCatalog || shouldUseExternalGalaxyHero ? { visibility: 'hidden' } : undefined}
            >
                <SpaceScene
                    planets={planets}
                    asteroids={asteroids}
                    exoplanetSystems={exoplanetSystems}
                    galaxies={galaxies}
                    infos={infos}
                    focusOnPlanet={focusOnPlanet}
                    resetViewNonce={resetViewNonce}
                    selectedMilkyWay={selectedMilkyWay}
                    selectedPlanet={selectedPlanet}
                    selectedAsteroid={selectedAsteroid}
                    selectedMoon={selectedMoon}
                    moons={moons}
                    nbMoons={nbMoons}
                    focusStarSystem={focusStarSystem}
                    focusNeighborhood={focusNeighborhood}
                    focusPlanet={focusPlanet}
                    focusAsteroid={focusAsteroid}
                    focusMoon={focusMoon}
                    leaveTo={leaveTo}
                    solarReady={!loading}
                    focusStarNonce={focusStarNonce}
                    showHZ={showHZ}
                    topDownNonce={topDownNonce}
                    sideViewNonce={sideViewNonce}
                    flyNeighborhoodNonce={flyNeighborhoodNonce}
                    flyToSystemRequest={flyToSystemRequest}
                    onSystemView={handleSystemView}
                    onToggleHZ={() => setShowHZ((v) => !v)}
                    paused={isCatalog || shouldUseExternalGalaxyHero}
                />
            </div>

            {shouldUseExternalGalaxyHero && (
                <div className={styles.externalGalaxyShell} aria-hidden="true">
                    <div className={styles.externalGalaxyVignette}>
                        <img
                            className={styles.externalGalaxyImage}
                            src={orbitalGalaxyImage}
                            alt=""
                        />
                    </div>
                </div>
            )}

            {/* Vue catalogue — couvre la scène 3D */}
            {isCatalog && (
                <CatalogView
                    allExtraSystems={allExtraSystems}
                    galaxies={galaxies}
                    infos={infos}
                    solarPlanets={planets}
                    moons={moons}
                    selectedMilkyWay={selectedMilkyWay}
                    selectedPlanet={selectedPlanet}
                    selectedMoon={selectedMoon}
                    focusMilkyWay={focusMilkyWay}
                    focusCatalogGalaxy={focusCatalogGalaxy}
                    focusStarSystem={focusStarSystem}
                    focusOnSolarSystem={focusOnSolarSystem}
                    focusPlanet={focusPlanet}
                    focusMoon={focusMoonInCatalog}
                />
            )}

            <NavigationMenu
                planets={planets}
                asteroids={asteroids}
                moons={moons}
                exoplanetSystems={exoplanetSystems}
                loadingExo={loadingExo}
                galaxies={galaxies}
                infos={infos}
                selectedMilkyWay={selectedMilkyWay}
                selectedSolarSystem={selectedSolarSystem}
                selectedPlanet={selectedPlanet}
                selectedAsteroid={selectedAsteroid}
                selectedMoon={selectedMoon}
                focusMilkyWay={focusMilkyWay}
                focusCatalogGalaxy={focusCatalogGalaxy}
                focusSagittarusA={focusSagittarusA}
                focusOnSolarSystem={focusOnSolarSystem}
                focusStarSystem={isCatalog ? focusStarSystem : flyToStarSystem}
                focusNeighborhood={focusNeighborhood}
                focusPlanet={focusPlanet}
                focusAsteroid={focusAsteroid}
                focusMoon={isCatalog ? focusMoonInCatalog : focusMoon}
                setFocusSA={setFocusSA}
                setFocusSolarSystem={setFocusSolarSystem}
                setFocusOnPlanet={setFocusOnPlanet}
                setFocusOnAsteroid={setFocusOnAsteroid}
                setFocusOnMoon={setFocusOnMoon}
                setSelectedMilkyWay={setSelectedMilkyWay}
                setSelectedSolarSystem={setSelectedSolarSystem}
                setSelectedAsteroid={setSelectedAsteroid}
                setMoons={setMoons}
                bodyCount={planets.length + asteroids.length}
                modeTabs={modeTabs}
                currentView={selectedSolarSystem || 'Soleil'}
                currentTarget={selectedPlanet || selectedAsteroid || selectedMoon || '—'}
            />

            {/* Panneau infos — visible dans les deux modes */}
            <aside className={`${styles.rightDock} ${isCatalog ? styles.rightDockCatalog : ''}`}>
                <div className={styles.rightContainer}>
                    {infos ? (
                        <Informations infos={infos} />
                    ) : (
                        <div className={`${styles.panel} ${styles.emptyInfo}`}>
                            Sélectionne un objet depuis la scène ou le menu pour afficher sa fiche.
                        </div>
                    )}
                </div>
            </aside>

            {/* Mobile info panel */}
            <>
                <div className={`${styles.mobileInfoPanel} ${!mobileInfoOpen ? styles.mobileInfoPanelHidden : ''}`}>
                    {infos ? (
                        <Informations infos={infos} />
                    ) : (
                        <div className={`${styles.panel} ${styles.emptyInfo}`}>
                            Sélectionne un objet pour afficher sa fiche.
                        </div>
                    )}
                </div>
                <button
                    className={styles.mobileInfoFab}
                    onClick={() => { setMobileInfoOpen(v => !v); }}
                    type="button"
                    aria-label="Informations"
                    aria-expanded={mobileInfoOpen}
                >
                    {mobileInfoOpen ? <MdInfo /> : <MdInfoOutline />}
                </button>
            </>

        </div>
    );
}
