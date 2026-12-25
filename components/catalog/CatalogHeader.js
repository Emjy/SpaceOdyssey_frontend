'use client';

import { useEffect, useRef, useState } from 'react';
import { MdTune } from 'react-icons/md';
import styles from '../../styles/CatalogView.module.css';
import useMediaQuery from '../../hooks/useMediaQuery';

/**
 * En-tête d'un niveau du catalogue : titre, nombre, tris, puis filtres (`children`).
 * Sur téléphone, tris et filtres sont rangés dans un panneau ouvert par un bouton : la place va à l'astre.
 * @param {{ title: string, count: string|number, sorts: [string, string][], sort: string, sortDir: 'asc'|'desc',
 *   onSort: (key: string) => void, activeFilters?: number, children?: (compact: boolean) => React.ReactNode }} props
 */
export default function CatalogHeader({ title, count, sorts, sort, sortDir, onSort, activeFilters = 0, children = null }) {
    const compact = useMediaQuery('(max-width: 980px)');
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const onPointer = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('pointerdown', onPointer, { capture: true });
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointer, { capture: true });
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const controls = (
        <div className={styles.sortControls}>
            {sorts.map(([key, label]) => (
                <button
                    key={key}
                    className={`${styles.sortBtn} ${sort === key ? styles.sortBtnActive : ''}`}
                    onClick={() => onSort(key)}
                    type="button"
                    aria-label={`Trier par ${label}`}
                >
                    {label}{sort === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                </button>
            ))}
        </div>
    );

    if (!compact) {
        return (
            <>
                <div className={styles.sectionHeader}>
                    <span className={styles.sectionTitle}>{title}</span>
                    <span className={styles.count}>{count}</span>
                    {controls}
                </div>
                {children?.(false)}
            </>
        );
    }

    const name = children ? 'Trier et filtrer' : 'Trier';
    return (
        <div className={`${styles.sectionHeader} ${styles.sectionHeaderCompact}`} ref={ref}>
            <span className={styles.sectionTitle}>{title}</span>
            <span className={styles.count}>{count}</span>
            <button
                type="button"
                className={`${styles.toolsButton} ${open || activeFilters ? styles.toolsButtonOn : ''}`}
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
            >
                <MdTune aria-hidden />
                {name}{activeFilters > 0 ? ` (${activeFilters})` : ''}
            </button>
            {open && (
                <>
                {/* toucher à côté ferme le panneau, sans rien choisir dans le carrousel */}
                <div className={styles.toolsBackdrop} onClick={() => setOpen(false)} />
                <div className={styles.toolsPanel}>
                    <div className={styles.toolsLabel}>Trier par</div>
                    {controls}
                    {children?.(true)}
                </div>
                </>
            )}
        </div>
    );
}
