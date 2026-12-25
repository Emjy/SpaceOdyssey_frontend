'use client';

import React, { useMemo, useState, memo, useEffect, useRef, useCallback } from 'react';
import { MdChevronRight, MdKeyboardArrowDown, MdSearch } from 'react-icons/md';
import styles from '../styles/HomePage.module.css';
import { displayName } from '../lib/bodyNames';
import useMediaQuery from '../hooks/useMediaQuery';
import { GALAXIES, isGalaxyOverviewSelection } from '../data/galaxies';

const formatLy = (ly) => ly.toLocaleString('fr-FR', { maximumFractionDigits: ly < 100 ? 1 : 0 });
/** « 12,5 al · 3 planètes » (distance inconnue : planètes seules). */
function systemMeta(sys) {
    const n = sys.planets?.length ?? 0;
    const planets = `${n} planète${n > 1 ? 's' : ''}`;
    return Number.isFinite(sys.distanceLy) ? `${formatLy(sys.distanceLy)} al · ${planets}` : planets;
}

// ─── Dropdown générique avec recherche ───────────────────────────────────────

function Dropdown({ items, onClose, searchThreshold = 8, embedded = false }) {
    const [query, setQuery] = useState('');
    const inputRef = useRef(null);

    useEffect(() => {
        // sur téléphone, le clavier ne s'ouvre qu'à la demande : il cacherait la liste
        if (!embedded && items.length >= searchThreshold) inputRef.current?.focus();
    }, [items.length, searchThreshold, embedded]);

    const filtered = useMemo(() => {
        if (!query) return items;
        const q = query.toLowerCase();
        return items.filter((item) =>
            item.kind === 'label' || item.label?.toLowerCase().includes(q)
        );
    }, [items, query]);

    // Filtre les labels orphelins (label suivi d'un autre label ou rien)
    const visible = useMemo(() => {
        return filtered.filter((item, i) => {
            if (item.kind !== 'label') return true;
            const next = filtered[i + 1];
            return next && next.kind !== 'label';
        });
    }, [filtered]);

    return (
        <div className={embedded ? styles.navList : styles.navDropdown}>
            {items.length >= searchThreshold && (
                <div className={styles.navDropdownSearch}>
                    <MdSearch className={styles.navDropdownSearchIcon} />
                    <input
                        ref={inputRef}
                        type="text"
                        className={styles.navDropdownSearchInput}
                        placeholder="Rechercher…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                    />
                </div>
            )}
            {visible.map((item) =>
                item.kind === 'label' ? (
                    <div key={item.id} className={styles.navDropdownSection}>
                        {item.label}
                    </div>
                ) : (
                    <button
                        key={item.id}
                        type="button"
                        className={`${styles.navDropdownItem} ${item.active ? styles.navDropdownItemActive : ''}`}
                        onClick={() => { item.onClick(); onClose(); }}
                    >
                        {item.dot && (
                            <span className={styles.navDropdownDot} style={{ background: item.dot }} />
                        )}
                        <span className={styles.navDropdownLabel}>{item.label}</span>
                        {item.meta && <span className={styles.navDropdownMeta}>{item.meta}</span>}
                        {item.active && <span className={styles.navDropdownTick}>•</span>}
                    </button>
                )
            )}
            {visible.length === 0 && (
                <div className={styles.navDropdownEmpty}>Aucun résultat</div>
            )}
        </div>
    );
}

// ─── Bouton de section breadcrumb ────────────────────────────────────────────

function NavSegment({ caption, label, isOpen, onClick }) {
    return (
        <button
            type="button"
            className={`${styles.navTrigger} ${isOpen ? styles.navTriggerOpen : ''}`}
            onClick={onClick}
            aria-label={`${caption} : ${label}`}
            aria-expanded={isOpen}
        >
            <span className={styles.navTriggerText}>
                <span className={styles.navTriggerCaption} aria-hidden>{caption}</span>
                <span className={styles.navTriggerLabel}>{label}</span>
            </span>
            <MdKeyboardArrowDown className={`${styles.navTriggerIcon} ${isOpen ? styles.navTriggerIconOpen : ''}`} />
        </button>
    );
}

// ─── Téléphone : une ligne, et un panneau par niveau ─────────────────────────

/** Niveau ouvert d'emblée : celui de l'astre choisi, ou le premier qui reste à choisir. */
function defaultLevel(segments) {
    const last = segments.findLastIndex((segment) => segment.chosen);
    const { id } = segments[last];
    return id === 'planet' || id === 'moon' ? id : (segments[last + 1] ?? segments[last]).id;
}

function CompactNav({ segments, openMenu, setOpenMenu, onClose, modeTabs }) {
    const chosen = segments.filter((segment) => segment.chosen);
    const current = chosen[chosen.length - 1];
    const path = chosen.slice(0, -1).map((segment) => segment.label).join(' › ');
    const open = segments.find((segment) => segment.id === openMenu);
    return (
        <>
            <div className={styles.compactBar}>
                <button
                    type="button"
                    className={styles.compactTrigger}
                    aria-expanded={!!open}
                    aria-label={`Changer de lieu, ici : ${chosen.map((segment) => segment.label).join(', ')}`}
                    onClick={() => setOpenMenu(open ? null : defaultLevel(segments))}
                >
                    <span className={styles.compactText}>
                        <span className={styles.compactPath}>{path || current.caption}</span>
                        <span className={styles.compactTitle}>{current.label}</span>
                    </span>
                    <MdKeyboardArrowDown className={`${styles.navTriggerIcon} ${open ? styles.navTriggerIconOpen : ''}`} aria-hidden />
                </button>
                {modeTabs}
            </div>
            {open && (
                <div className={styles.compactSheet}>
                    {segments.length > 1 && (
                        <div className={styles.compactLevels} role="group" aria-label="Niveau">
                            {segments.map((segment) => (
                                <button
                                    key={segment.id}
                                    type="button"
                                    aria-pressed={segment === open}
                                    className={`${styles.compactLevel} ${segment === open ? styles.compactLevelActive : ''}`}
                                    onClick={() => setOpenMenu(segment.id)}
                                >
                                    {segment.short}
                                </button>
                            ))}
                        </div>
                    )}
                    <Dropdown key={open.id} items={open.items} onClose={onClose} embedded />
                </div>
            )}
        </>
    );
}

// ─── Composant principal ──────────────────────────────────────────────────────

const NavigationMenu = memo(({
    planets = [],
    asteroids = [],
    moons = [],
    exoplanetSystems = [],
    loadingExo = false,
    galaxies = [],
    infos,
    selectedMilkyWay,
    selectedSolarSystem,
    selectedPlanet,
    selectedAsteroid,
    selectedMoon,
    focusMilkyWay,
    focusCatalogGalaxy,
    focusSagittarusA,
    focusOnSolarSystem,
    focusStarSystem,
    focusNeighborhood,
    focusPlanet,
    focusAsteroid,
    focusMoon,
    setSelectedMilkyWay,
    modeTabs = null,
}) => {
    const [openMenu, setOpenMenu] = useState(null);
    const navRef = useRef(null);
    const compact = useMediaQuery('(max-width: 980px)');

    // Hauteur occupée en haut de l'écran (fil d'Ariane, ou barre du téléphone) :
    // le catalogue s'en sert pour ne pas passer dessous (variable CSS --top-chrome-h).
    useEffect(() => {
        const el = navRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const root = document.documentElement;
        const sync = () => root.style.setProperty('--top-chrome-h', `${Math.round(el.getBoundingClientRect().bottom)}px`);
        const observer = new ResizeObserver(sync);
        observer.observe(el);
        sync();
        return () => { observer.disconnect(); root.style.removeProperty('--top-chrome-h'); };
    }, [compact]);

    // Hauteur réellement visible (clavier ouvert sur téléphone) : borne les menus déroulants (--vv-h)
    useEffect(() => {
        const vv = typeof window !== 'undefined' ? window.visualViewport : null;
        if (!vv) return undefined;
        const root = document.documentElement;
        const sync = () => root.style.setProperty('--vv-h', `${Math.round(vv.height)}px`);
        vv.addEventListener('resize', sync);
        sync();
        return () => { vv.removeEventListener('resize', sync); root.style.removeProperty('--vv-h'); };
    }, []);

    // Lunes filtrées (sans les lunes "S/...")
    const moonItems = useMemo(
        () => moons.filter((item) => !item.name?.startsWith('S/')),
        [moons]
    );

    // Système actif (solar | exo_xxx | null)
    const activeSystemId = useMemo(() => {
        if (selectedMilkyWay === 'Solar System') return 'solar';
        if (!selectedMilkyWay) return null;
        return exoplanetSystems.find((s) => s.milkyWayKey === selectedMilkyWay)?.id ?? null;
    }, [selectedMilkyWay, exoplanetSystems]);

    const activeExoSystem = useMemo(
        () => exoplanetSystems.find((s) => s.id === activeSystemId) ?? null,
        [exoplanetSystems, activeSystemId]
    );

    const isMilkyWayGalaxyActive = useMemo(() => {
        if (infos?.bodyType === 'Galaxy') {
            return infos.id === 'milkyway';
        }
        return selectedMilkyWay == null;
    }, [infos, selectedMilkyWay]);

    const closeMenu = useCallback(() => setOpenMenu(null), []);

    const toggleMenu = useCallback((id) => {
        setOpenMenu((cur) => cur === id ? null : id);
    }, []);

    // Ferme sur clic extérieur
    useEffect(() => {
        if (!openMenu) return;
        const handler = (e) => {
            if (navRef.current && !navRef.current.contains(e.target)) closeMenu();
        };
        document.addEventListener('pointerdown', handler, { capture: true });
        return () => document.removeEventListener('pointerdown', handler, { capture: true });
    }, [openMenu, closeMenu]);

    // Escape ferme le menu
    useEffect(() => {
        const handler = (e) => { if (e.key === 'Escape') closeMenu(); };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [closeMenu]);

    // ── Niveau 1 : Voie Lactée ────────────────────────────────────────────────

    const catalogGalaxies = useMemo(() => {
        const knownIds = new Set(GALAXIES.map((galaxy) => galaxy.id));
        return [
            ...GALAXIES,
            ...galaxies.filter((galaxy) => !knownIds.has(galaxy.id)),
        ];
    }, [galaxies]);

    const galaxyLabel = useMemo(() => {
        if (infos?.bodyType === 'Galaxy' && infos?.name) return infos.name;
        return 'Voie Lactée';
    }, [infos, selectedMilkyWay]);

    const galaxyEntries = useMemo(() => catalogGalaxies.map((galaxy) => ({
        id: galaxy.id,
        label: galaxy.name,
        active:
            galaxy.selectionValue == null
                ? (infos?.bodyType === 'Galaxy'
                    ? infos?.id === galaxy.id
                    : (selectedMilkyWay == null && galaxy.id === 'milkyway'))
                : selectedMilkyWay === galaxy.selectionValue,
        onClick:
            galaxy.id === 'milkyway'
                ? focusMilkyWay
                : () => focusCatalogGalaxy?.(galaxy),
    })), [catalogGalaxies, infos, selectedMilkyWay, focusMilkyWay, focusCatalogGalaxy]);

    // Notre galaxie d'abord, puis les autres (rubriques)
    const galaxyItems = useMemo(() => {
        const ours = galaxyEntries.filter((g) => g.id === 'milkyway');
        const others = galaxyEntries.filter((g) => g.id !== 'milkyway');
        return [
            { id: 'gal-ours', label: 'Notre galaxie', kind: 'label' },
            ...ours,
            { id: 'gal-others', label: 'Autres galaxies', kind: 'label' },
            ...others,
        ];
    }, [galaxyEntries]);

    // ── Niveau 2 : Étoile ────────────────────────────────────────────────────

    const starLabel = useMemo(() => {
        if (isMilkyWayGalaxyActive) return 'Choisir une étoile';
        if (isGalaxyOverviewSelection(selectedMilkyWay)) return 'Choisir une étoile';
        if (selectedMilkyWay === 'Solar System') return 'Soleil';
        return selectedMilkyWay; // hostname de l'exoétoile
    }, [selectedMilkyWay, isMilkyWayGalaxyActive]);

    // Exoétoiles de la plus proche à la plus lointaine (distance inconnue en dernier)
    const sortedExoSystems = useMemo(() => [...exoplanetSystems].sort(
        (a, b) => (a.distanceLy ?? Infinity) - (b.distanceLy ?? Infinity)
    ), [exoplanetSystems]);

    const starItems = useMemo(() => [
        { id: 'near-label', label: 'Près de nous', kind: 'label' },
        {
            id: 'solar',
            label: 'Soleil',
            active: selectedMilkyWay === 'Solar System',
            dot: '#ffe880',
            meta: 'G2V · notre étoile',
            onClick: () => focusStarSystem('solar'),
        },
        ...(focusNeighborhood ? [{
            id: 'neighborhood',
            label: 'Voisinage solaire',
            active: false,
            dot: '#7fd4ff',
            meta: '100 al autour',
            onClick: focusNeighborhood,
        }] : []),
        {
            id: 'exo-divider',
            label: loadingExo && exoplanetSystems.length === 0
                ? 'Exoétoiles (chargement…)'
                : `Exoétoiles (${exoplanetSystems.length}) · de la plus proche à la plus lointaine`,
            kind: 'label',
        },
        ...sortedExoSystems.map((sys) => ({
            id: sys.id,
            label: sys.name,
            active: selectedMilkyWay === sys.milkyWayKey,
            dot: sys.starColor,
            meta: systemMeta(sys),
            onClick: () => focusStarSystem(sys.id),
        })),
    ], [exoplanetSystems.length, sortedExoSystems, loadingExo, selectedMilkyWay, focusStarSystem, focusNeighborhood]);

    // ── Niveau 3 : Planète / corps ───────────────────────────────────────────

    const planetLabel = useMemo(() => {
        if (selectedAsteroid) {
            return displayName(asteroids.find((a) => a.id === selectedAsteroid)) || selectedAsteroid;
        }
        if (selectedPlanet) {
            if (activeSystemId === 'solar') {
                return displayName(planets.find((p) => p.id === selectedPlanet)) || selectedPlanet;
            }
            return selectedPlanet; // nom de la planète exo
        }
        if (selectedSolarSystem === 'Asteroid Belt') return "Ceinture d'astéroïdes";
        return 'Choisir un corps';
    }, [selectedPlanet, selectedAsteroid, selectedSolarSystem, planets, asteroids, activeSystemId]);

    const planetItems = useMemo(() => {
        if (activeSystemId === 'solar') {
            return [
                { id: 'pl-label', label: 'Planètes', kind: 'label' },
                ...planets.map((p) => ({
                    id: p.id,
                    label: displayName(p),
                    active: selectedPlanet === p.id,
                    onClick: () => focusPlanet(p.id, 'solar'),
                })),
                { id: 'ast-label', label: 'Astéroïdes', kind: 'label' },
                {
                    id: 'asteroid-belt',
                    label: "Ceinture d'astéroïdes",
                    active: selectedSolarSystem === 'Asteroid Belt' && !selectedAsteroid,
                    onClick: () => focusAsteroid(''),
                },
                ...asteroids.map((a) => ({
                    id: a.id,
                    label: displayName(a),
                    active: selectedAsteroid === a.id,
                    onClick: () => focusAsteroid(a.id),
                })),
            ];
        }
        if (activeExoSystem) {
            return [
                { id: 'exo-pl-label', label: `Planètes de ${activeExoSystem.name}`, kind: 'label' },
                ...activeExoSystem.planets.map((p) => ({
                    id: p.name,
                    label: p.name,
                    active: selectedPlanet === p.name,
                    meta: p.meanRadius ? `${Math.round(p.meanRadius / 6371 * 10) / 10}× Terre` : undefined,
                    onClick: () => focusPlanet(p.name, activeExoSystem.id),
                })),
            ];
        }
        return [];
    }, [activeSystemId, activeExoSystem, planets, asteroids, selectedPlanet, selectedAsteroid, selectedSolarSystem, focusPlanet, focusAsteroid]);

    // ── Niveau 4 : Lune ──────────────────────────────────────────────────────

    const moonLabel = useMemo(() => {
        if (!selectedMoon) return 'Choisir une lune';
        return displayName(moonItems.find((m) => m.id === selectedMoon)) || selectedMoon;
    }, [selectedMoon, moonItems]);

    const moonDropItems = useMemo(() =>
        moonItems.map((m) => ({
            id: m.id,
            label: displayName(m),
            active: selectedMoon === m.id,
            onClick: () => focusMoon(m.id, selectedPlanet),
        })),
        [moonItems, selectedMoon, selectedPlanet, focusMoon]
    );

    // ── Construction des segments breadcrumb ──────────────────────────────────

    const segments = useMemo(() => {
        const list = [
            { id: 'galaxy', caption: 'Galaxie', short: 'Galaxies', chosen: true, label: galaxyLabel, items: galaxyItems },
        ];

        // Niveau étoile : visible seulement quand un système stellaire est actif
        if (
            isMilkyWayGalaxyActive
            || selectedMilkyWay === 'Solar System'
            || (!!selectedMilkyWay && !isGalaxyOverviewSelection(selectedMilkyWay))
        ) {
            list.push({
                id: 'star', caption: 'Étoile', short: 'Étoiles', chosen: !isMilkyWayGalaxyActive && !!activeSystemId,
                label: starLabel, items: starItems,
            });
        }

        // Niveau planète : visible si un système stellaire est actif
        if (activeSystemId && planetItems.length > 0) {
            list.push({
                id: 'planet', caption: 'Corps céleste', short: 'Planètes',
                chosen: !!(selectedPlanet || selectedAsteroid || selectedSolarSystem === 'Asteroid Belt'),
                label: planetLabel, items: planetItems,
            });
        }

        // Niveau lune : visible si des lunes sont disponibles
        if (activeSystemId === 'solar' && moonDropItems.length > 0) {
            list.push({ id: 'moon', caption: 'Lune', short: 'Lunes', chosen: !!selectedMoon, label: moonLabel, items: moonDropItems });
        }

        return list;
    }, [
        galaxyLabel, galaxyItems,
        selectedMilkyWay, starLabel, starItems, isMilkyWayGalaxyActive,
        activeSystemId, planetLabel, planetItems,
        moonDropItems, moonLabel,
        selectedPlanet, selectedAsteroid, selectedSolarSystem, selectedMoon,
    ]);

    if (compact) {
        return (
            <nav className={styles.topNavShell} ref={navRef} aria-label="Navigation spatiale">
                <CompactNav segments={segments} openMenu={openMenu} setOpenMenu={setOpenMenu} onClose={closeMenu} modeTabs={modeTabs} />
            </nav>
        );
    }

    return (
        <div className={styles.topNavShell} ref={navRef}>
            <nav className={styles.topNav} aria-label="Navigation spatiale">
                {segments.map((seg, i) => (
                    <React.Fragment key={seg.id}>
                        <div className={styles.navGroup}>
                            <NavSegment
                                caption={seg.caption}
                                label={seg.label}
                                isOpen={openMenu === seg.id}
                                onClick={() => toggleMenu(seg.id)}
                            />
                            {openMenu === seg.id && (
                                <Dropdown items={seg.items} onClose={closeMenu} />
                            )}
                        </div>
                        {i < segments.length - 1 && (
                            <MdChevronRight className={styles.navChevron} aria-hidden />
                        )}
                    </React.Fragment>
                ))}
            </nav>
            {modeTabs && <div className={styles.modeTabsInline}>{modeTabs}</div>}
        </div>
    );
});

NavigationMenu.displayName = 'NavigationMenu';
export default NavigationMenu;
