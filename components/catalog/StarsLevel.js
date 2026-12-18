'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import styles from '../../styles/CatalogView.module.css';
import CarouselRow, { CAROUSEL_VISIBLE_RADIUS_STARS } from './CarouselRow';
import { SPECTRAL_LABELS, getSpectralClass } from './visuals';
import { getStarRelativeScale } from './scale';

const StarCanvas = dynamic(() => import('./StarCanvas'), { ssr: false });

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
            <div className={styles.sectionHeader}>
                <span className={styles.sectionTitle}>Étoiles</span>
                <span className={styles.count}>{sortedSystems.length} systèmes</span>
                <div className={styles.sortControls}>
                    {[['temperature', 'Froid → chaud'], ['size', 'Taille'], ['planets', 'Planètes'], ['name', 'Nom']].map(([key, label]) => (
                        <button
                            key={key}
                            className={`${styles.sortBtn} ${starSort === key ? styles.sortBtnActive : ''}`}
                            onClick={() => onSortChange(key)}
                            type="button"
                            aria-label={`Trier par ${label}`}
                        >
                            {label}{starSort === key ? (starSortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                        </button>
                    ))}
                </div>
            </div>
            <div className={styles.filtersBar}>
                <input
                    className={styles.searchInput}
                    type="text"
                    placeholder="Rechercher…"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    aria-label="Rechercher un système"
                />
                <div className={styles.filterChips}>
                    {['M','K','G','F','A','B','O'].map(cls => (
                        <button
                            key={cls}
                            type="button"
                            className={`${styles.filterChip} ${filterSpectral === cls ? styles.filterChipActive : ''}`}
                            onClick={() => setFilterSpectral(v => v === cls ? '' : cls)}
                            aria-label={`Type spectral ${cls}`}
                        >
                            {cls}
                        </button>
                    ))}
                    <button
                        type="button"
                        className={`${styles.filterChip} ${filterHZ ? styles.filterChipActive : ''}`}
                        onClick={() => setFilterHZ(v => !v)}
                        aria-label="Zone habitable"
                    >
                        HZ
                    </button>
                    {[2, 5, 8].map(n => (
                        <button
                            key={n}
                            type="button"
                            className={`${styles.filterChip} ${filterPlanetsMin === n ? styles.filterChipActive : ''}`}
                            onClick={() => setFilterPlanetsMin(v => v === n ? 0 : n)}
                            aria-label={`Au moins ${n} planètes`}
                        >
                            {n}+ ♁
                        </button>
                    ))}
                </div>
            </div>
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
                focusDiameter={300}
                visibleRadius={CAROUSEL_VISIBLE_RADIUS_STARS}
                edgeGap={120}
                getRenderedSize={(sys, centeredKey, ctx) => {
                    const relativeScale = getStarRelativeScale(sys, centeredKey, sortedSystems);
                    const distance = ctx?.distanceFromCenter ?? 0;
                    if (distance === 0) return 300;
                    // Étoiles adjacentes : taille relative au focus, plafonnée
                    const scaled = 300 * Math.min(Math.max(relativeScale, 0.2), 0.6);
                    return Math.max(Math.round(scaled), 100);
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
