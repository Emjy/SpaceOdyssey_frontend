'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MdSearch, MdClose } from 'react-icons/md';
import { searchEntries } from '../lib/search';
import styles from '../styles/NeighborhoodPanel.module.css';

const formatLy = (ly) => ly.toLocaleString('fr-FR', { maximumFractionDigits: ly < 10 ? 2 : 1 });

/**
 * Recherche d'étoiles dans la Voie lactée (étoiles proches et systèmes à exoplanètes), repliée
 * en un bouton ; compteur de voyage et fiche d'arrivée (le panneau s'ouvre alors de lui-même).
 * Le compteur est écrit directement dans le DOM par la scène (travelRef), sans re-render.
 */
export default function NeighborhoodPanel({ status, entries = [], onTravel, arrival = null, traveling = false, travelRef }) {
    const [query, setQuery] = useState('');
    // voyage en cours ou arrivée : panneau ouvert (ajustement pendant le rendu)
    const busy = traveling || !!arrival;
    const [open, setOpen] = useState(busy);
    const inputRef = useRef(null);
    const results = useMemo(() => searchEntries(entries, query), [entries, query]);
    const [wasBusy, setWasBusy] = useState(busy);
    if (busy !== wasBusy) {
        setWasBusy(busy);
        if (busy) setOpen(true);
    }

    const [focusNonce, setFocusNonce] = useState(0);
    useEffect(() => { if (focusNonce) inputRef.current?.focus(); }, [focusNonce]);

    const openSearch = () => { setOpen(true); setFocusNonce((n) => n + 1); };
    const close = () => { setOpen(false); setQuery(''); };
    const go = (id) => {
        onTravel?.(id);
        setQuery('');
    };

    if (!open) {
        return (
            <section className={`${styles.panel} ${styles.collapsed}`} aria-label="Recherche d'étoiles">
                <button type="button" className={styles.toggle} aria-expanded="false" aria-label="Rechercher une étoile" onClick={openSearch}>
                    <MdSearch aria-hidden className={styles.toggleIcon} />
                    <span className={styles.toggleLabel}>Rechercher une étoile</span>
                </button>
                <div className={styles.travel} ref={travelRef} hidden />
            </section>
        );
    }

    return (
        <section className={styles.panel} aria-label="Recherche d'étoiles">
            <div className={styles.header}>
                <div className={styles.title}>Recherche d&apos;étoiles</div>
                <button type="button" className={styles.close} aria-label="Fermer la recherche" onClick={close}>
                    <MdClose aria-hidden />
                </button>
            </div>
            <form role="search" onSubmit={(e) => { e.preventDefault(); if (results[0]) go(results[0].id); }}>
                <input
                    ref={inputRef}
                    id="neighborhood-search"
                    className={styles.search}
                    type="search"
                    placeholder="Étoile ou système (Sirius, Kepler-90…)"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } }}
                    autoComplete="off"
                />
            </form>
            {results.length > 0 && (
                <ul className={styles.suggestions}>
                    {results.map((entry) => (
                        <li key={entry.id}>
                            <button type="button" className={styles.suggestion} onClick={() => go(entry.id)}>
                                {entry.name}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {status === 'loading' && <div className={styles.muted}>Chargement des étoiles…</div>}
            {status === 'error' && <div className={styles.error}>Le catalogue d&apos;étoiles n&apos;a pas pu être chargé.</div>}
            <div className={styles.travel} ref={travelRef} hidden={!traveling} />
            {arrival && !traveling && (
                <div className={styles.arrival}>
                    <span className={styles.arrivalName}>{arrival.name}</span>
                    <span className={styles.muted}>
                        {[arrival.spect?.replace(/\.+$/, ''), arrival.distanceLy > 0 ? `${formatLy(arrival.distanceLy)} al du Soleil` : 'Notre étoile'].filter(Boolean).join(' · ')}
                    </span>
                </div>
            )}
            <div className={styles.credit}>Étoiles : HYG Database (astronexus), CC BY-SA 4.0</div>
        </section>
    );
}
