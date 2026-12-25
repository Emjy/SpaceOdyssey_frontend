'use client';

import { useEffect, useState } from 'react';
import styles from '../styles/GestureHint.module.css';

const SEEN_KEY = 'gestes-vus';
const SHOW_MS = 7000;

const seen = () => {
    try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
};

/** Rappel des gestes sur écran tactile, une seule fois ; il ne bloque aucun geste. */
export default function GestureHint() {
    const [visible, setVisible] = useState(() => !!window.matchMedia?.('(pointer: coarse)').matches && !seen());
    useEffect(() => {
        if (!visible) return undefined;
        const timer = setTimeout(() => {
            setVisible(false);
            try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* navigation privée : le rappel reviendra */ }
        }, SHOW_MS);
        return () => clearTimeout(timer);
    }, [visible]);
    if (!visible) return null;
    return (
        <p className={styles.hint} role="status">
            <span>Un doigt : se déplacer</span>
            <span>Deux doigts : pivoter et zoomer</span>
        </p>
    );
}
