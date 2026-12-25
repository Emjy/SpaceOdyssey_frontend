'use client';

import {
    MdPublic, MdViewStream, MdWbSunny, MdBlurOn, MdCenterFocusStrong, MdCropLandscape, MdGridOn, MdEco,
} from 'react-icons/md';
import styles from '../styles/ViewToolbar.module.css';

const VIEWS = {
    milkyway: [
        { view: 'overview', label: "Vue d'ensemble", hint: 'R', Icon: MdPublic },
        { view: 'edge', label: 'Par la tranche', Icon: MdViewStream },
        { view: 'sun', label: 'Aller au Soleil', Icon: MdWbSunny },
        { view: 'neighborhood', label: 'Voisinage solaire', Icon: MdBlurOn },
    ],
    system: [
        { view: 'reset', label: 'Vue par défaut', hint: 'R', Icon: MdCenterFocusStrong },
        { view: 'side', label: 'Vue de face', Icon: MdCropLandscape },
        { view: 'top', label: 'Vue du dessus', Icon: MdGridOn },
    ],
};

/**
 * Barre des vues, au même endroit partout : vols de la Voie lactée, ou vues du système visité
 * (avec la zone habitable en bascule).
 * @param {{ context: 'milkyway'|'system', onView: (view: string) => void, showHZ?: boolean, onToggleHZ?: () => void }} props
 */
export default function ViewToolbar({ context, onView, showHZ = false, onToggleHZ }) {
    const label = context === 'milkyway' ? 'Vues de la Voie lactée' : 'Vues du système';
    return (
        <div className={styles.bar} role="toolbar" aria-label={label}>
            {VIEWS[context].map(({ view, label: name, hint, Icon }) => (
                <button
                    key={view}
                    type="button"
                    className={styles.button}
                    aria-label={name}
                    title={hint ? `${name} (${hint})` : name}
                    onClick={() => onView?.(view)}
                >
                    <Icon aria-hidden className={styles.icon} />
                    <span className={styles.label}>{name}</span>
                </button>
            ))}
            {context === 'system' && onToggleHZ && (
                <>
                    <span className={styles.separator} aria-hidden />
                    <button
                        type="button"
                        className={`${styles.button} ${showHZ ? styles.buttonOn : ''}`}
                        aria-label="Zone habitable"
                        aria-pressed={showHZ}
                        title="Zone habitable (H)"
                        onClick={onToggleHZ}
                    >
                        <MdEco aria-hidden className={styles.icon} />
                        <span className={styles.label}>Zone habitable</span>
                    </button>
                </>
            )}
        </div>
    );
}
