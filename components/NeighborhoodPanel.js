'use client';

import { useMemo, useState } from 'react';
import { searchEntries } from '../lib/search';
import styles from '../styles/NeighborhoodPanel.module.css';

const formatLy = (ly) => ly.toLocaleString('fr-FR', { maximumFractionDigits: ly < 10 ? 2 : 1 });

/**
 * Recherche d'étoiles dans la Voie lactée (étoiles proches et systèmes à exoplanètes),
 * compteur de voyage, fiche d'arrivée.
 * Le compteur est écrit directement dans le DOM par la scène (travelRef), sans re-render.
 */
export default function NeighborhoodPanel({ status, entries = [], onTravel, arrival = null, traveling = false, travelRef }) {
    const [query, setQuery] = useState('');
    const results = useMemo(() => searchEntries(entries, query), [entries, query]);

    const go = (id) => {
        onTravel?.(id);
        setQuery('');
    };

    return (
        <section className={styles.panel} aria-label="Recherche d'étoiles">
            <div className={styles.title}>Recherche d&apos;étoiles</div>
            <form role="search" onSubmit={(e) => { e.preventDefault(); if (results[0]) go(results[0].id); }}>
                <input
                    id="neighborhood-search"
                    className={styles.search}
                    type="search"
                    placeholder="Étoile ou système (Sirius, Kepler-90…)"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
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
