'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import styles from '../../styles/CatalogView.module.css';
import CatalogHeader from './CatalogHeader';
import CarouselRow, { CAROUSEL_VISIBLE_RADIUS_STARS } from './CarouselRow';
import { SPECTRAL_LABELS, getSpectralClass } from './visuals';
import { getFocusDiameter, getStarRelativeScale } from './scale';
import useViewportSize from '../../hooks/useViewportSize';

const StarCanvas = dynamic(() => import('./StarCanvas'), { ssr: false });

const SORTS = [['temperature', 'Température'], ['size', 'Taille'], ['planets', 'Planètes'], ['name', 'Nom']];
/** « Étoile jaune » → « Jaune ». */
const shortColor = (cls) => {
    const label = (SPECTRAL_LABELS[cls] ?? cls).replace(/^(Étoile|Naine) /, '');
    return label[0].toUpperCase() + label.slice(1);
};

/**
 * Niveau « Étoiles » du catalogue : tri, recherche et filtres (type spectral, zone habitable,
 * nombre de planètes), puis le carrousel des systèmes. Les filtres sont propres à ce niveau :
 * ils repartent de zéro à chaque retour (le composant est démonté en quittant le niveau).
 */
export default function StarsLevel({
    allSystems, starSort, starSortDir, onSortChange, activeSystemId, onFocus, onSelect, favorites, onToggleFavorite,
}) {
    const [searchQuery, setSearchQuery]       = useState('');
    const [filterSpectral, setFilterSpectral] = useState(''); // 'O'|'B'|'A'|'F'|'G'|'K'|'M'|''
    const [filterHZ, setFilterHZ]             = useState(false);
    const [filterPlanetsMin, setFilterPlanetsMin] = useState(0);

    const focusDiameter = getFocusDiameter(300, useViewportSize());

    const sortedSystems = useMemo(() => {
        const systems = [...allSystems];
        const getTemp = (system) => system?.starInfo?.avgTemp ?? (system.isSolar ? 5778 : -Infinity);
        const getRadius = (system) => system?.starInfo?.meanRadius ?? (system.isSolar ? 695700 : -Infinity);
        const getPlanets = (system) => system?.planets?.length ?? 0;

        if (starSort === 'size') {
            systems.sort((a, b) => getRadius(a) - getRadius(b));
        } else if (starSort === 'planets') {
            systems.sort((a, b) => getPlanets(a) - getPlanets(b));
        } else if (starSort === 'name') {
            systems.sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr', { sensitivity: 'base' }));
        } else {
            systems.sort((a, b) => getTemp(a) - getTemp(b));
        }
        if (starSortDir === 'desc') systems.reverse();

        let result = systems;
        if (searchQuery.trim()) {
            const q = searchQuery.trim().toLowerCase();
            result = result.filter(s => s.name?.toLowerCase().includes(q));
        }
        if (filterSpectral) {
            result = result.filter(s => {
                const teff = s?.starInfo?.avgTemp ?? (s.isSolar ? 5778 : null);
                return getSpectralClass(teff) === filterSpectral;
            });
        }
        if (filterHZ) {
            result = result.filter(s => s.habitableZone ?? s.isSolar);
        }
        if (filterPlanetsMin > 0) {
            result = result.filter(s => (s.planets?.length ?? 0) >= filterPlanetsMin);
        }
        return result;
    }, [allSystems, starSort, starSortDir, searchQuery, filterSpectral, filterHZ, filterPlanetsMin]);

    return (
        <>
            <CatalogHeader
                title="Étoiles"
                count={`${sortedSystems.length} système${sortedSystems.length > 1 ? 's' : ''}`}
                sorts={SORTS}
                sort={starSort}
                sortDir={starSortDir}
                onSort={onSortChange}
                activeFilters={[searchQuery.trim(), filterSpectral, filterHZ, filterPlanetsMin].filter(Boolean).length}
            >
                {(compact) => (
                    <div className={styles.filtersBar}>
                        <input
                            className={styles.searchInput}
                            type="text"
                            placeholder="Rechercher…"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            aria-label="Rechercher un système"
                        />
                        {compact && <div className={styles.toolsLabel}>Filtrer</div>}
                        <div className={styles.filterChips}>
                            {['M','K','G','F','A','B','O'].map(cls => (
                                <button
                                    key={cls}
                                    type="button"
                                    className={`${styles.filterChip} ${filterSpectral === cls ? styles.filterChipActive : ''}`}
                                    onClick={() => setFilterSpectral(v => v === cls ? '' : cls)}
                                    aria-label={`Type spectral ${cls}`}
                                    aria-pressed={filterSpectral === cls}
                                >
                                    {compact ? shortColor(cls) : cls}
                                </button>
                            ))}
                            <button
                                type="button"
                                className={`${styles.filterChip} ${filterHZ ? styles.filterChipActive : ''}`}
                                onClick={() => setFilterHZ(v => !v)}
                                aria-label="Zone habitable"
                                aria-pressed={filterHZ}
                            >
                                {compact ? 'Zone habitable' : 'HZ'}
                            </button>
                            {[2, 5, 8].map(n => (
                                <button
                                    key={n}
                                    type="button"
                                    className={`${styles.filterChip} ${filterPlanetsMin === n ? styles.filterChipActive : ''}`}
                                    onClick={() => setFilterPlanetsMin(v => v === n ? 0 : n)}
                                    aria-label={`Au moins ${n} planètes`}
                                    aria-pressed={filterPlanetsMin === n}
                                >
                                    {compact ? `${n}+ planètes` : `${n}+ ♁`}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </CatalogHeader>
            {sortedSystems.length === 0 && <div className={styles.empty}>Aucune étoile ne correspond à ces filtres.</div>}
            <CarouselRow
                items={sortedSystems}
                getKey={(sys) => sys.id}
                activeKey={activeSystemId}
                onFocusItem={onFocus}
                onSelect={onSelect}
                getPhysicalDiameterKm={(sys) => {
                    const radiusKm = sys?.starInfo?.meanRadius ?? (sys?.isSolar ? 695700 : null);
                    return Number.isFinite(radiusKm) ? radiusKm * 2 : null;
                }}
                focusDiameter={focusDiameter}
                visibleRadius={CAROUSEL_VISIBLE_RADIUS_STARS}
                edgeGap={120}
                getRenderedSize={(sys, centeredKey, ctx) => {
                    const relativeScale = getStarRelativeScale(sys, centeredKey, sortedSystems);
                    const distance = ctx?.distanceFromCenter ?? 0;
                    if (distance === 0) return focusDiameter;
                    // Étoiles adjacentes : taille relative au focus, plafonnée
                    const scaled = focusDiameter * Math.min(Math.max(relativeScale, 0.2), 0.6);
                    return Math.max(Math.round(scaled), focusDiameter / 3);
                }}
                renderItem={(sys, { isCentered, renderedSize }) => {
                    const temp = sys.starInfo?.avgTemp ?? (sys.isSolar ? 5778 : null);
                    const spectralClass = getSpectralClass(temp);
                    const nbPlanetes = sys.planets?.length ?? 0;
                    const radiusKm = sys.starInfo?.meanRadius ?? (sys.isSolar ? 695700 : null);
                    const radiusSol = radiusKm ? radiusKm / 695700 : null;
                    const distLy = sys.sy_dist ? Math.round(sys.sy_dist * 3.2616) : null;
                    const tempC = temp ? Math.round(temp - 273.15) : null;
                    return (
                        <>
                            <div className={styles.carouselVisualStage}>
                                <StarCanvas sys={sys} size={Math.round(renderedSize)} />
                            </div>
                            <div className={styles.carouselCaption}>
                                <div className={styles.carouselTitle}>{sys.name}</div>
                                <div className={`${styles.carouselInfo} ${isCentered ? styles.carouselInfoVisible : ''}`}>
                                    <div className={styles.carouselMeta}>{SPECTRAL_LABELS[spectralClass] || 'Étoile'} · {nbPlanetes} planète{nbPlanetes !== 1 ? 's' : ''}</div>
                                    {tempC != null && (
                                        <div className={styles.carouselAccent}>
                                            {tempC.toLocaleString('fr-FR')} °C
                                        </div>
                                    )}
                                    {radiusSol != null && (
                                        <div className={styles.carouselMeta}>{radiusSol.toFixed(2)}× le Soleil</div>
                                    )}
                                    {distLy && (
                                        <div className={styles.carouselMeta}>à {distLy.toLocaleString('fr-FR')} années-lumière</div>
                                    )}
                                </div>
                                {isCentered && (
                                    <button
                                        type="button"
                                        className={`${styles.favBtn} ${favorites.includes(sys.id) ? styles.favBtnActive : ''}`}
                                        onClick={e => { e.stopPropagation(); onToggleFavorite(sys.id); }}
                                        aria-label={favorites.includes(sys.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                                    >
                                        {favorites.includes(sys.id) ? '★' : '☆'}
                                    </button>
                                )}
                            </div>
                        </>
                    );
                }}
            />
        </>
    );
}
