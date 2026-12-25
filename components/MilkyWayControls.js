'use client';

import { MdPublic, MdViewStream, MdWbSunny, MdBlurOn } from 'react-icons/md';
import styles from '../styles/MilkyWayControls.module.css';

const VIEWS = [
    { view: 'overview', label: "Vue d'ensemble", Icon: MdPublic },
    { view: 'edge', label: 'Par la tranche', Icon: MdViewStream },
    { view: 'sun', label: 'Aller au Soleil', Icon: MdWbSunny },
    { view: 'neighborhood', label: 'Voisinage solaire', Icon: MdBlurOn },
];

/** Vols rapides vers les vues clés de la Voie lactée. */
export default function MilkyWayControls({ onView }) {
    return (
        <div className={styles.bar} role="toolbar" aria-label="Vues de la Voie lactée">
            {VIEWS.map(({ view, label, Icon }) => (
                <button key={view} type="button" className={styles.button} aria-label={label} title={label} onClick={() => onView?.(view)}>
                    <Icon aria-hidden className={styles.icon} />
                    <span className={styles.label}>{label}</span>
                </button>
            ))}
        </div>
    );
}
