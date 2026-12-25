'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import styles from '../styles/PickList.module.css';

const formatLy = (ly) => (ly === 0 ? 'ici' : `${ly.toLocaleString('fr-FR', { maximumFractionDigits: ly < 10 ? 2 : 0 })} al`);
const WIDTH = 260;
const MARGIN = 12;
const ITEM_H = 44;
const LIST_MAX_H = 320; // comme max-height de la liste (CSS)

/**
 * Plusieurs systèmes sous le clic : liste à choisir, près du curseur, au clavier comme à la souris.
 * @param {{ list: { x: number, y: number, items: { systemId: string, name: string, distanceLy: number }[] } | null,
 *           onChoose: (systemId: string) => void, onClose: () => void }} props
 */
export default function PickList({ list, onChoose, onClose }) {
    const [active, setActive] = useState(0);
    const boxRef = useRef(null);
    const items = useMemo(
        () => (list ? [...list.items].sort((a, b) => a.distanceLy - b.distanceLy) : []),
        [list]
    );
    const [lastList, setLastList] = useState(list);
    if (list !== lastList) { setLastList(list); setActive(0); } // nouvelle liste : premier élément actif

    useEffect(() => { if (list) boxRef.current?.focus(); }, [list]);
    // l'élément actif reste visible quand on descend au clavier dans un grand groupe
    useEffect(() => {
        if (!list) return;
        boxRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
    }, [active, list]);

    if (!list) return null;
    const left = Math.max(MARGIN, Math.min(list.x + MARGIN, (typeof window === 'undefined' ? 1280 : window.innerWidth) - WIDTH - MARGIN));
    const top = Math.max(MARGIN, Math.min(list.y + MARGIN, (typeof window === 'undefined' ? 800 : window.innerHeight) - 60 - Math.min(items.length * ITEM_H, LIST_MAX_H)));

    const onKeyDown = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); onClose?.(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(items.length - 1, i + 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
        else if (e.key === 'Enter' && e.target === boxRef.current) { e.preventDefault(); onChoose?.(items[active].systemId); } // sur un bouton : son propre clic
    };

    return (
        <div className={styles.panel} style={{ left, top, width: WIDTH }}>
            <div className={styles.title}>{items.length} systèmes ici</div>
            <div
                ref={boxRef}
                role="listbox"
                tabIndex={-1}
                aria-label="Systèmes sous le pointeur"
                aria-activedescendant={`pick-${items[active]?.systemId}`}
                className={styles.list}
                onKeyDown={onKeyDown}
            >
                {items.map((item, i) => (
                    <button
                        key={item.systemId}
                        id={`pick-${item.systemId}`}
                        type="button"
                        role="option"
                        aria-selected={i === active}
                        className={`${styles.item} ${i === active ? styles.itemActive : ''}`}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => onChoose?.(item.systemId)}
                    >
                        <span className={styles.name}>{item.name}</span>
                        <span className={styles.meta}>{formatLy(item.distanceLy)}</span>
                    </button>
                ))}
            </div>
            <button type="button" className={styles.close} onClick={() => onClose?.()} aria-label="Fermer la liste">×</button>
        </div>
    );
}
