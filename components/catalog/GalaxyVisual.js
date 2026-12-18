'use client';

import { useState } from 'react';
import styles from '../../styles/CatalogView.module.css';
import InfinityLoader from '../InfinityLoader';

export default function GalaxyVisual({ galaxy }) {
    const imageSrc = galaxy.image ?? null;
    const [loaded, setLoaded] = useState(false);
    const [errored, setErrored] = useState(false);
    const showLoader = imageSrc && !loaded && !errored;
    const showPlaceholder = !imageSrc || errored;
    return (
        <div className={styles.galaxyHero}>
            {showPlaceholder ? (
                <div
                    className={styles.galaxyHeroImage}
                    aria-label={galaxy.name}
                    style={{
                        background:
                            'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.28) 0%, rgba(120,170,255,0.12) 18%, rgba(16,26,56,0.94) 52%, rgba(5,8,18,1) 100%)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                />
            ) : (
                <>
                    {showLoader && (
                        <div className={styles.galaxyHeroLoader}>
                            <InfinityLoader size={40} />
                        </div>
                    )}
                    <img
                        className={styles.galaxyHeroImage}
                        src={imageSrc}
                        alt={galaxy.name}
                        loading="lazy"
                        style={loaded ? {} : { opacity: 0 }}
                        onLoad={() => setLoaded(true)}
                        onError={() => setErrored(true)}
                    />
                </>
            )}
            <div className={styles.galaxyHeroOverlay} />
        </div>
    );
}
