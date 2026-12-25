'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import styles from '../../styles/CatalogView.module.css';
import { getMoonStubsFromPlanet, fetchMoons } from '../../lib/solarApi';
import { displayName } from '../../lib/bodyNames';
import { GALAXIES, isGalaxyOverviewSelection } from '../../data/galaxies';
import { SOLAR_COLORS, VISUAL_TYPE_LABELS, getBodyVisual } from './visuals';
import { safeSize, formatGalaxyAngularSize, formatGalaxyStarCount, formatGalaxySizeKly, formatGalaxyDistance, getPlanetRelativeScale, getMoonRelativeScale, getFocusDiameter } from './scale';
import CarouselRow from './CarouselRow';
import BodyVisual from './BodyVisual';
import GalaxyVisual from './GalaxyVisual';
import StarsLevel from './StarsLevel';
import useViewportSize from '../../hooks/useViewportSize';

// ── Composant principal ───────────────────────────────────────────────────

export default function CatalogView({
    allExtraSystems,
    galaxies = [],
    infos = null,
    solarPlanets,
    moons,
    selectedMilkyWay,
    selectedPlanet,
    selectedMoon,
    focusMilkyWay,
    focusCatalogGalaxy,
    focusStarSystem,
    focusOnSolarSystem,
    focusPlanet,
    focusMoon,
}) {
    const overlayRef = useRef(null);
    const skipMilkyWaySyncRef = useRef(false);
    const skipPlanetSyncRef   = useRef(null);
    const skipGalaxyFallbackRef = useRef(false);
    const skipMoonsLevelRevertRef = useRef(false);
    const [isMobile, setIsMobile] = useState(false);
    useEffect(() => {
        const mq = window.matchMedia('(max-width: 720px)');
        setIsMobile(mq.matches);
        const handler = (e) => setIsMobile(e.matches);
        mq.addEventListener('change', handler);
        return () => mq.removeEventListener('change', handler);
    }, []);
    // Taille de la fenêtre : le corps centré doit tenir dans un téléphone (paysage ou portrait).
    const viewport = useViewportSize();
    const planetFocus = getFocusDiameter(280, viewport);
    const moonFocus = getFocusDiameter(250, viewport);
    const galaxyFocus = getFocusDiameter(isMobile ? 200 : 360, viewport);

    const [level, setLevel]               = useState('galaxies');
    const [activeSystemId, setActiveSystemId] = useState(null);
    const [activePlanetName, setActivePlanetName] = useState(null);
    const [sort, setSort]                 = useState('distance'); // distance | size | mass
    const [sortDir, setSortDir]           = useState('asc');
    const [starSort, setStarSort]         = useState('temperature'); // temperature | size | planets | name
    const [starSortDir, setStarSortDir]   = useState('asc');

    const [moonDetails, setMoonDetails] = useState({});

    const [favorites, setFavorites] = useState(() => {
        try { return JSON.parse(localStorage.getItem('spaceodyssey_favorites') ?? '[]'); }
        catch { return []; }
    });
    const catalogGalaxies = useMemo(() => {
        const knownIds = new Set(GALAXIES.map((galaxy) => galaxy.id));
        return [
            ...GALAXIES,
            ...galaxies.filter((galaxy) => !knownIds.has(galaxy.id)),
        ];
    }, [galaxies]);
    const toggleFavorite = (id) => {
        setFavorites(prev => {
            const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
            localStorage.setItem('spaceodyssey_favorites', JSON.stringify(next));
            return next;
        });
    };


    // ── solarMoonMap — doit être avant les useEffect de sync ────────────

    const solarMoonMap = useMemo(() => Object.fromEntries(
        solarPlanets.map((planet) => [
            planet.englishName ?? planet.id,
            getMoonStubsFromPlanet(planet),
        ])
    ), [solarPlanets]);

    // ── Sync depuis la nav bar ───────────────────────────────────────────

    useEffect(() => {
        if (!selectedMilkyWay) return;
        if (skipMilkyWaySyncRef.current) { skipMilkyWaySyncRef.current = false; return; }
        if (String(selectedMilkyWay).startsWith('galaxy:')) {
            setActiveSystemId(null);
            setActivePlanetName(null);
            setLevel('galaxies');
            return;
        }
        if (selectedMilkyWay === 'Solar System') {
            setActiveSystemId('solar');
            setActivePlanetName(null);
            setLevel('stars');
        } else {
            const sys = allExtraSystems.find(s => s.milkyWayKey === selectedMilkyWay);
            if (sys) {
                setActiveSystemId(sys.id);
                setActivePlanetName(null);
                setLevel('stars');
            }
        }
    }, [selectedMilkyWay, allExtraSystems]);

    useEffect(() => {
        if (!selectedPlanet) return;
        if (skipPlanetSyncRef.current && skipPlanetSyncRef.current === selectedPlanet) {
            skipPlanetSyncRef.current = null;
            return;
        }
        const exoSys = allExtraSystems.find(sys => sys.planets.some(p => p.name === selectedPlanet));
        const solarPlanet = solarPlanets.find((planet) => (
            planet.id === selectedPlanet
            || planet.englishName === selectedPlanet
            || planet.name === selectedPlanet
        ));
        setActiveSystemId(exoSys ? exoSys.id : 'solar');
        setActivePlanetName(
            exoSys
                ? selectedPlanet
                : (solarPlanet?.englishName ?? solarPlanet?.name ?? solarPlanet?.id ?? selectedPlanet)
        );
        setLevel('planets');
    }, [selectedPlanet, allExtraSystems, solarPlanets]);

    useEffect(() => {
        if (!selectedMoon) return;
        setLevel('moons');
        setActiveSystemId('solar');
        const entry = Object.entries(solarMoonMap).find(([, moons]) =>
            moons.some(m => (m.id ?? m.englishName) === selectedMoon)
        );
        if (entry) setActivePlanetName(entry[0]);
    }, [selectedMoon, solarMoonMap]);

    useEffect(() => {
        if (selectedMoon) return;

        if (selectedPlanet) {
            if (skipMoonsLevelRevertRef.current) {
                skipMoonsLevelRevertRef.current = false;
                return;
            }
            setLevel('planets');
            return;
        }

        if (selectedMilkyWay && !isGalaxyOverviewSelection(selectedMilkyWay)) {
            setLevel('stars');
            setActivePlanetName(null);
            return;
        }

        if (skipGalaxyFallbackRef.current) {
            skipGalaxyFallbackRef.current = false;
            setLevel('stars');
            setActivePlanetName(null);
            return;
        }

        setLevel('galaxies');
        setActiveSystemId(null);
        setActivePlanetName(null);
    }, [selectedMilkyWay, selectedPlanet, selectedMoon]);

    // ── Système actif ────────────────────────────────────────────────────

    const activeSystem = useMemo(() => {
        if (!activeSystemId) return null;
        if (activeSystemId === 'solar') {
            return {
                id: 'solar',
                name: 'Soleil',
                planets: solarPlanets.map(p => ({
                    name: p.englishName,
                    label: displayName(p), // `name` reste la clé du carrousel
                    id: p.id,
                    color: SOLAR_COLORS[p.id] ?? SOLAR_COLORS[p.englishName?.toLowerCase()] ?? '#888',
                    size: p.meanRadius ? p.meanRadius / 6371 : 1,
                    meanRadius: p.meanRadius,
                    avgTemp: p.avgTemp,
                    bodyType: 'Planet',
                    visualType: p.bodyType ?? 'Planet',
                    massEarth: p.mass ? (p.mass.massValue * Math.pow(10, p.mass.massExponent) / 5.972e24) : 0,
                    sideralOrbit: p.sideralOrbit,
                })),
            };
        }
        return allExtraSystems.find(s => s.id === activeSystemId) ?? null;
    }, [activeSystemId, allExtraSystems, solarPlanets]);

    // ── Planètes triées ──────────────────────────────────────────────────

    const sortedPlanets = useMemo(() => {
        const list = activeSystem?.planets ?? [];
        const copy = [...list];
        if (sort === 'size') copy.sort((a, b) => (a.size ?? 0) - (b.size ?? 0));
        else if (sort === 'mass') copy.sort((a, b) => (a.massEarth ?? 0) - (b.massEarth ?? 0));
        else copy.sort((a, b) => (a.r ?? 0) - (b.r ?? 0));
        if (sortDir === 'desc') copy.reverse();
        return copy;
    }, [activeSystem, sort, sortDir]);

    // ── Étoiles filtrées ─────────────────────────────────────────────────

    const allSystems = useMemo(() => [
        { id: 'solar', name: 'Soleil', starColor: '#ffe880', isSolar: true, planets: solarPlanets },
        ...allExtraSystems,
    ], [allExtraSystems, solarPlanets]);


    const activePlanet = useMemo(
        () => solarPlanets.find((planet) => (planet.englishName ?? planet.id) === activePlanetName) ?? null,
        [solarPlanets, activePlanetName]
    );

    const visibleMoons = useMemo(() => {
        if (activeSystemId !== 'solar' || !activePlanetName) return [];
        return solarMoonMap[activePlanetName] ?? [];
    }, [activeSystemId, activePlanetName, solarMoonMap]);

    const visibleMoonsDetailed = useMemo(() => (
        visibleMoons.map((moon) => ({
            ...moon,
            ...(moonDetails[moon.id] ?? {}),
        }))
    ), [visibleMoons, moonDetails]);

    useEffect(() => {
        if (level !== 'moons' || visibleMoons.length === 0) return;
        let cancelled = false;
        if (visibleMoons.every((moon) => moonDetails[moon.id])) return;

        fetchMoons(activePlanet?.id)
            .then((bodies) => {
                // une lune absente de la réponse ne doit pas relancer l'effet en boucle
                const news = bodies.filter((body) => !moonDetails[body.id]);
                if (cancelled || !news.length) return;
                setMoonDetails((current) => ({ ...current, ...Object.fromEntries(news.map((body) => [body.id, body])) }));
            })
            .catch(() => {}); // les noms restent affichés, sans détails

        return () => {
            cancelled = true;
        };
    }, [level, visibleMoons, moonDetails, activePlanet]);

    const activePlanetCarouselKey = useMemo(() => {
        const match = sortedPlanets.find((planet) => (
            selectedPlanet === planet.id
            || selectedPlanet === planet.name
            || selectedPlanet === planet.englishName
        ));
        return match ? (match.name ?? match.englishName ?? match.id) : null;
    }, [sortedPlanets, selectedPlanet]);

    function getPlanetSelectionValue(planet) {
        if (activeSystemId === 'solar') {
            return planet.id ?? planet.englishName ?? planet.name;
        }
        return planet.name ?? planet.englishName ?? planet.id;
    }

    // ── Handlers ─────────────────────────────────────────────────────────

    function focusGalaxyOnly(galaxy) {
        if (galaxy.id === 'milkyway') focusMilkyWay?.();
        else focusCatalogGalaxy?.(galaxy);
        setLevel('galaxies');
        setActiveSystemId(null);
        setActivePlanetName(null);
    }

    function goGalaxy(galaxy) {
        focusGalaxyOnly(galaxy);
        if (galaxy.hasStars) {
            skipGalaxyFallbackRef.current = true;
            setLevel('stars');
        }
    }

    function goStar(sys) {
        skipMilkyWaySyncRef.current = true;
        setActiveSystemId(sys.id);
        setLevel('planets');
        if (sys.id === 'solar') focusOnSolarSystem?.();
        else focusStarSystem?.(sys.id);
    }

    function focusStarOnly(sys) {
        setActiveSystemId(sys.id);
        if (sys.id === 'solar') focusOnSolarSystem?.();
        else focusStarSystem?.(sys.id);
    }

    function goPlanet(planet) {
        const name = planet.name ?? planet.englishName ?? planet.id;
        const selectionValue = getPlanetSelectionValue(planet);
        setActivePlanetName(name);
        if (activeSystemId === 'solar') {
            const planetMoons = solarMoonMap[name] ?? [];
            if (planetMoons.length > 0) {
                skipPlanetSyncRef.current = selectionValue;
                skipMoonsLevelRevertRef.current = true;
                setLevel('moons');
                if (activePlanetCarouselKey !== name) focusPlanet?.(selectionValue, activeSystemId);
                const firstMoon = planetMoons[0];
                focusMoon?.(firstMoon.id ?? firstMoon.englishName, name);
                return;
            }
        }
        if (activePlanetCarouselKey !== name) focusPlanet?.(selectionValue, activeSystemId);
    }

    function focusPlanetOnly(planet) {
        const name = planet.name ?? planet.englishName ?? planet.id;
        const selectionValue = getPlanetSelectionValue(planet);
        setActivePlanetName(name);
        if (activePlanetCarouselKey !== name) {
            focusPlanet?.(selectionValue, activeSystemId);
        }
    }

    function goMoon(moon) {
        focusMoon?.(moon.id ?? moon.englishName, activePlanetName);
    }

    // Bloquer tout scroll de page quand le catalogue est ouvert
    useEffect(() => {
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, []);

    useEffect(() => {
        const overlay = overlayRef.current;
        if (!overlay) return undefined;

        const blockScroll = (event) => {
            event.preventDefault();
        };

        overlay.addEventListener('wheel', blockScroll, { passive: false });
        return () => {
            overlay.removeEventListener('wheel', blockScroll);
        };
    }, []);

    // ── Render ────────────────────────────────────────────────────────────

    return (
        <div ref={overlayRef} className={styles.overlay}>

            {/* ── Galaxies ── */}
            {level === 'galaxies' && (
                <>
                    <div className={styles.sectionHeader}>
                        <span className={styles.sectionTitle}>Galaxies</span>
                        <span className={styles.count}>{catalogGalaxies.length} répertoriées</span>
                    </div>
                    <CarouselRow
                        items={catalogGalaxies}
                        getKey={(galaxy) => galaxy.id}
                        activeKey={infos?.bodyType === 'Galaxy' ? infos.id : 'milkyway'}
                        onFocusItem={focusGalaxyOnly}
                        onSelect={goGalaxy}
                        shellClassName={styles.galaxyCarouselShell}
                        getPhysicalDiameterKm={(galaxy) => galaxy?.id === 'milkyway' ? 946073047258080 : 2081172703967776}
                        focusDiameter={galaxyFocus}
                        getRenderedSize={() => galaxyFocus}
                        renderItem={(galaxy, { isCentered }) => (
                            <>
                                <div className={styles.carouselCaption}>
                                    <GalaxyVisual galaxy={galaxy} />
                                    <div className={styles.carouselTitle}>{galaxy.name}</div>
                                    <div className={`${styles.carouselInfo} ${isCentered ? styles.carouselInfoVisible : ''}`}>
                                        <div className={styles.carouselMeta}>{galaxy.subtitle}</div>
                                        <div className={styles.carouselAccent}>{galaxy.accent}</div>
                                        {formatGalaxyStarCount(galaxy) && (
                                            <div className={styles.carouselMeta}>{formatGalaxyStarCount(galaxy)}</div>
                                        )}
                                        {formatGalaxySizeKly(galaxy) && (
                                            <div className={styles.carouselMeta}>{formatGalaxySizeKly(galaxy)} de diamètre</div>
                                        )}
                                        {formatGalaxyDistance(galaxy) && (
                                            <div className={styles.carouselMeta}>Distante {formatGalaxyDistance(galaxy)}</div>
                                        )}
                                        {formatGalaxyAngularSize(galaxy) && (
                                            <div className={styles.carouselMeta}>{formatGalaxyAngularSize(galaxy)}</div>
                                        )}
                                        <div className={styles.carouselMeta}>{galaxy.meta}</div>
                                    </div>
                                </div>
                            </>
                        )}
                    />
                </>
            )}

            {/* ── Étoiles ── */}
            {level === 'stars' && (
                <StarsLevel
                    allSystems={allSystems}
                    starSort={starSort}
                    starSortDir={starSortDir}
                    onSortChange={(key) => {
                        if (starSort === key) setStarSortDir(d => d === 'asc' ? 'desc' : 'asc');
                        else { setStarSort(key); setStarSortDir('asc'); }
                    }}
                    activeSystemId={activeSystemId}
                    onFocus={focusStarOnly}
                    onSelect={goStar}
                    favorites={favorites}
                    onToggleFavorite={toggleFavorite}
                />
            )}

            {/* ── Planètes ── */}
            {level === 'planets' && activeSystem && (
                <>
                    <div className={styles.sectionHeader}>
                        <span className={styles.sectionTitle}>{activeSystem.id === 'solar' ? 'Planètes du Soleil' : `Planètes de ${activeSystem.name}`}</span>
                        <span className={styles.count}>{sortedPlanets.length}</span>
                        <div className={styles.sortControls}>
                            {[['distance', 'Distance'], ['size', 'Taille'], ['mass', 'Masse']].map(([key, label]) => (
                                <button
                                    key={key}
                                    className={`${styles.sortBtn} ${sort === key ? styles.sortBtnActive : ''}`}
                                    onClick={() => {
                                        if (sort === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
                                        else { setSort(key); setSortDir('asc'); }
                                    }}
                                    type="button"
                                    aria-label={`Trier par ${label}`}
                                >
                                    {label}{sort === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                                </button>
                            ))}
                        </div>
                    </div>
                    <CarouselRow
                        items={sortedPlanets}
                        getKey={(planet) => planet.name ?? planet.englishName ?? planet.id}
                        activeKey={activePlanetCarouselKey}
                        onFocusItem={focusPlanetOnly}
                        onSelect={goPlanet}
                        getPhysicalDiameterKm={(planet) => (
                            Number.isFinite(planet?.meanRadius) ? planet.meanRadius * 2 : null
                        )}
                        getItemFootprintSize={(planet, renderedSize) => {
                            const ringData = getBodyVisual(planet, 'planet')?.ringData;
                            if (!ringData) return renderedSize;
                            return (renderedSize * ringData.outerScale) + 36;
                        }}
                        focusDiameter={planetFocus}
                        edgeGap={72}
                        getRenderedSize={(planet, centeredKey, ctx) => {
                            const relativeScale = getPlanetRelativeScale(planet, centeredKey, sortedPlanets);
                            const distance = ctx?.distanceFromCenter ?? 0;
                            if (distance === 0) return planetFocus;
                            const falloff = distance === 1 ? 1 : distance === 2 ? 0.88 : 0.74;
                            return safeSize(planetFocus * relativeScale * falloff, planetFocus);
                        }}
                        renderItem={(planet, { isCentered, renderedSize }) => {
                            const name = planet.name ?? planet.englishName ?? planet.id;
                            const tempC = planet.avgTemp > 0 ? `${(planet.avgTemp - 273.15).toFixed(0)} °C` : null;
                            const typeLabel = VISUAL_TYPE_LABELS[planet.visualType] ?? VISUAL_TYPE_LABELS[planet.bodyType] ?? 'Planète';
                            const sizeRatio = planet.size ?? (planet.meanRadius ? planet.meanRadius / 6371 : 0);
                            const massLabel = planet.massEarth > 0 ? `${planet.massEarth.toFixed(2)}× la masse de la Terre` : null;
                            const orbitLabel = (() => {
                                const v = planet.sideralOrbit;
                                if (!v) return null;
                                return v >= 730 ? `${(v / 365.25).toFixed(1)} ans` : `${v.toFixed(0)} j`;
                            })();
                            return (
                                <>
                                    <div className={styles.carouselVisualStage}>
                                        <BodyVisual body={planet} kind="planet" size={renderedSize} />
                                    </div>
                                    <div className={styles.carouselCaption}>
                                        <div className={styles.carouselTitle}>{planet.label ?? name}</div>
                                        <div className={`${styles.carouselInfo} ${isCentered ? styles.carouselInfoVisible : ''}`}>
                                            <div className={styles.carouselMeta}>{typeLabel}</div>
                                            {sizeRatio > 0 && (
                                                <div className={styles.carouselAccent}>{sizeRatio.toFixed(2)}× Terre</div>
                                            )}
                                            {massLabel && <div className={styles.carouselMeta}>{massLabel}</div>}
                                            {tempC && <div className={styles.carouselMeta}>{tempC}</div>}
                                            {orbitLabel && <div className={styles.carouselMeta}>{orbitLabel}</div>}
                                        </div>
                                        {isCentered && (
                                            <button
                                                type="button"
                                                className={`${styles.favBtn} ${favorites.includes(planet.name ?? planet.id) ? styles.favBtnActive : ''}`}
                                                onClick={e => { e.stopPropagation(); toggleFavorite(planet.name ?? planet.id); }}
                                                aria-label={favorites.includes(planet.name ?? planet.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                                            >
                                                {favorites.includes(planet.name ?? planet.id) ? '★' : '☆'}
                                            </button>
                                        )}
                                    </div>
                                </>
                            );
                        }}
                    />
                </>
            )}

            {/* ── Lunes ── */}
            {level === 'moons' && (
                <>
                    <div className={styles.sectionHeader}>
                        <span className={styles.sectionTitle}>Lunes de {displayName(activePlanet) || activePlanetName}</span>
                        <span className={styles.count}>{visibleMoonsDetailed.length}</span>
                    </div>
                    {visibleMoonsDetailed.length === 0 ? (
                        <div className={styles.empty}>Aucune lune répertoriée pour cette planète.</div>
                    ) : (
                        <CarouselRow
                            items={visibleMoonsDetailed}
                            getKey={(moon) => moon.id ?? moon.englishName ?? moon.name}
                            activeKey={selectedMoon ?? null}
                            onFocusItem={goMoon}
                            onSelect={goMoon}
                            getPhysicalDiameterKm={(moon) => (
                                Number.isFinite(moon?.meanRadius) ? moon.meanRadius * 2 : null
                            )}
                            focusDiameter={moonFocus}
                            getRenderedSize={(moon, centeredKey, ctx) => {
                                const relativeScale = getMoonRelativeScale(moon, centeredKey, visibleMoonsDetailed);
                                const distance = ctx?.distanceFromCenter ?? 0;
                                if (distance === 0) return moonFocus;
                                const falloff = distance === 1 ? 1 : distance === 2 ? 0.88 : 0.74;
                                return safeSize(moonFocus * relativeScale * falloff, moonFocus);
                            }}
                            renderItem={(moon, { isCentered, renderedSize }) => {
                                const mName = displayName(moon);
                                const sizeRatio = moon.meanRadius ? (moon.meanRadius / 6371).toFixed(3) : null;
                                return (
                                    <>
                                        <div className={styles.carouselVisualStage}>
                                            <BodyVisual body={moon} kind="moon" size={renderedSize} />
                                        </div>
                                        <div className={styles.carouselCaption}>
                                            <div className={styles.carouselTitle}>{mName}</div>
                                            <div className={`${styles.carouselInfo} ${isCentered ? styles.carouselInfoVisible : ''}`}>
                                                <div className={styles.carouselMeta}>Lune</div>
                                                {sizeRatio && (
                                                    <div className={styles.carouselAccent}>{sizeRatio}× Terre</div>
                                                )}
                                                {moon.meanRadius && (
                                                    <div className={styles.carouselMeta}>{moon.meanRadius.toLocaleString('fr-FR')} km</div>
                                                )}
                                                {moon.discoveredBy && (
                                                    <div className={styles.carouselMeta}>Déc. {moon.discoveredBy}</div>
                                                )}
                                            </div>
                                        </div>
                                    </>
                                );
                            }}
                        />
                    )}
                </>
            )}
        </div>
    );
}
