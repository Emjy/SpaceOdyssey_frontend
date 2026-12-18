'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import styles from '../../styles/CatalogView.module.css';
import { safeSize, getNiceScaleKm, formatScaleExponent, getAdaptivePairGap } from './scale';

export const CAROUSEL_STEP_GAP = 92;
export const CAROUSEL_VISIBLE_RADIUS_DEFAULT = 2;
export const CAROUSEL_VISIBLE_RADIUS_STARS   = 1;

export default function CarouselRow({
    items,
    getKey,
    activeKey = null,
    onFocusItem,
    onSelect,
    renderItem,
    getRenderedSize,
    getPhysicalDiameterKm,
    getItemFootprintSize,
    focusDiameter = 280,
    visibleRadius = CAROUSEL_VISIBLE_RADIUS_DEFAULT,
    edgeGap = CAROUSEL_STEP_GAP,
    centerShift = 0,
    shellClassName = '',
}) {
    const shellRef = useRef(null);
    const wheelLockRef = useRef(false);
    const wheelUnlockTimerRef = useRef(null);
    const [centeredKey, setCenteredKey] = useState(activeKey ?? (items[0] ? getKey(items[0]) : null));
    const centeredIndex = Math.max(0, items.findIndex((item) => String(getKey(item)) === String(centeredKey)));

    useEffect(() => {
        if (items.length === 0) {
            setCenteredKey(null);
            return;
        }
        setCenteredKey((current) => {
            if (current && items.some((item) => getKey(item) === current)) return current;
            if (activeKey && items.some((item) => getKey(item) === activeKey)) return activeKey;
            return getKey(items[0]);
        });
    }, [items, getKey, activeKey]);

    useEffect(() => () => {
        if (wheelUnlockTimerRef.current) window.clearTimeout(wheelUnlockTimerRef.current);
    }, []);

    useEffect(() => {
        const shell = shellRef.current;
        if (!shell) return undefined;

        const onNativeWheel = (event) => {
            const absX = Math.abs(event.deltaX);
            const absY = Math.abs(event.deltaY);
            if (absY < 4 || absY < absX) return;
            event.preventDefault();
            moveByStep(event.deltaY > 0 ? 1 : -1);
        };

        shell.addEventListener('wheel', onNativeWheel, { passive: false });
        return () => {
            shell.removeEventListener('wheel', onNativeWheel);
        };
    }, [centeredIndex, items]);

    useEffect(() => {
        const shell = shellRef.current;
        if (!shell) return undefined;
        let startX = 0;
        let startY = 0;
        let swiping = false;
        const onTouchStart = (e) => {
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            swiping = false;
        };
        const onTouchMove = (e) => {
            const dx = e.touches[0].clientX - startX;
            const dy = e.touches[0].clientY - startY;
            if (!swiping && Math.abs(dy) > Math.abs(dx)) return; // scroll vertical
            swiping = true;
            e.preventDefault(); // bloquer le scroll de page
        };
        const onTouchEnd = (e) => {
            if (!swiping) return;
            const dx = e.changedTouches[0].clientX - startX;
            if (Math.abs(dx) > 40) moveByStep(dx < 0 ? 1 : -1);
        };
        shell.addEventListener('touchstart', onTouchStart, { passive: true });
        shell.addEventListener('touchmove', onTouchMove, { passive: false });
        shell.addEventListener('touchend', onTouchEnd);
        return () => {
            shell.removeEventListener('touchstart', onTouchStart);
            shell.removeEventListener('touchmove', onTouchMove);
            shell.removeEventListener('touchend', onTouchEnd);
        };
    }, [centeredIndex, items]); // mêmes deps que le useEffect wheel

    const onFocusItemRef = useRef(onFocusItem);
    onFocusItemRef.current = onFocusItem;

    // Sync initiale : rapporte l'élément centré au montage (sauf si activeKey déjà connu)
    useEffect(() => {
        if (activeKey) return;
        const item = items[centeredIndex];
        if (item) onFocusItemRef.current?.(item);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const skipFocusRef = useRef(false);
    useEffect(() => {
        if (!activeKey) return;
        skipFocusRef.current = true;
        setCenteredKey(activeKey);
    }, [activeKey]);

    useEffect(() => {
        if (skipFocusRef.current) {
            skipFocusRef.current = false;
            return;
        }
        const centeredItem = items[centeredIndex];
        if (centeredItem) onFocusItemRef.current?.(centeredItem);
    }, [centeredKey]); // eslint-disable-line react-hooks/exhaustive-deps

    function goToIndex(nextIndex) {
        const boundedIndex = Math.max(0, Math.min(items.length - 1, nextIndex));
        if (boundedIndex === centeredIndex) return;
        const nextItem = items[boundedIndex];
        setCenteredKey(getKey(nextItem));
    }

    function moveByStep(direction) {
        if (wheelLockRef.current) return;
        const nextIndex = Math.max(0, Math.min(items.length - 1, centeredIndex + direction));
        if (nextIndex === centeredIndex) return;
        wheelLockRef.current = true;
        goToIndex(nextIndex);
        if (wheelUnlockTimerRef.current) window.clearTimeout(wheelUnlockTimerRef.current);
        wheelUnlockTimerRef.current = window.setTimeout(() => {
            wheelLockRef.current = false;
        }, 280);
    }

    const renderedSizes = useMemo(() => (
        items.map((item, index) => safeSize(
            getRenderedSize?.(item, centeredKey, {
                isCentered: index === centeredIndex,
                index,
                centeredIndex,
                distanceFromCenter: Math.abs(index - centeredIndex),
            }) ?? focusDiameter,
            focusDiameter
        ))
    ), [items, getRenderedSize, centeredKey, centeredIndex, focusDiameter]);

    const footprintSizes = useMemo(() => (
        items.map((item, index) => {
            const renderedSize = renderedSizes[index] ?? focusDiameter;
            return safeSize(
                getItemFootprintSize?.(item, renderedSize) ?? renderedSize,
                renderedSize
            );
        })
    ), [items, renderedSizes, focusDiameter, getItemFootprintSize]);

    const visibleIndices = useMemo(() => {
        if (centeredIndex < 0) return [];
        const list = [];
        for (let offset = -visibleRadius; offset <= visibleRadius; offset += 1) {
            const index = centeredIndex + offset;
            if (index >= 0 && index < items.length) {
                list.push(index);
            }
        }
        return list;
    }, [centeredIndex, items.length, visibleRadius]);

    const centeredScale = useMemo(() => {
        if (centeredIndex < 0 || !items[centeredIndex]) return null;
        const centeredItem = items[centeredIndex];
        const renderedSize = renderedSizes[centeredIndex] ?? focusDiameter;
        const physicalDiameterKm = getPhysicalDiameterKm?.(centeredItem);
        if (!Number.isFinite(physicalDiameterKm) || physicalDiameterKm <= 0 || !Number.isFinite(renderedSize) || renderedSize <= 0) {
            return null;
        }

        const kmPerPx = physicalDiameterKm / renderedSize;
        const targetPx = 128;
        const targetKm = kmPerPx * targetPx;
        const niceKm = getNiceScaleKm(targetKm);
        if (!Number.isFinite(niceKm) || niceKm <= 0) return null;
        const rulerPx = 128;
        const subdivisions = niceKm >= Math.pow(10, Math.floor(Math.log10(niceKm))) * 5 ? 5 : 4;
        return {
            rulerPx: Math.round(rulerPx),
            rulerKm: niceKm,
            kmPerPx,
            subdivisions,
            exponentLabel: formatScaleExponent(niceKm),
        };
    }, [centeredIndex, items, renderedSizes, focusDiameter, getPhysicalDiameterKm]);

    return (
        <div
            ref={shellRef}
            className={[styles.carouselShell, shellClassName].filter(Boolean).join(' ')}
            style={{
                '--carousel-focus-diameter': `${focusDiameter}px`,
                '--carousel-edge-gap': `${edgeGap}px`,
                '--carousel-center-shift': `${centerShift}px`,
            }}
        >
            <div className={styles.carouselStage}>
                {visibleIndices.map((index) => {
                    const item = items[index];
                    const key = String(getKey(item));
                    const isCentered = centeredKey === key;
                    const isActive = activeKey != null && String(activeKey) === key;
                    const renderedSize = renderedSizes[index] ?? focusDiameter;
                    const footprintSize = footprintSizes[index] ?? renderedSize;
                    const direction = index - centeredIndex;
                    let offsetX = 0;

                    if (direction !== 0) {
                        const step = direction > 0 ? 1 : -1;
                        let previousSize = footprintSizes[centeredIndex] ?? focusDiameter;

                        for (let cursor = centeredIndex + step; step > 0 ? cursor <= index : cursor >= index; cursor += step) {
                            const currentSize = footprintSizes[cursor] ?? (renderedSizes[cursor] ?? focusDiameter);
                            const pairGap = getAdaptivePairGap(previousSize, currentSize, edgeGap);
                            offsetX += step * (((previousSize + currentSize) / 2) + pairGap);
                            previousSize = currentSize;
                        }
                    }
                    return (
                        <div
                            key={key}
                            role="button"
                            tabIndex={0}
                            data-carousel-key={key}
                            className={[
                                styles.carouselItem,
                                isCentered ? styles.carouselItemCentered : '',
                                isActive ? styles.carouselItemActive : '',
                            ].filter(Boolean).join(' ')}
                            style={{
                                width: `${Math.max(footprintSize, 180)}px`,
                                '--item-size': `${renderedSize}px`,
                                '--item-offset-x': `${offsetX}px`,
                            }}
                            onClick={() => {
                                if (isCentered) {
                                    onFocusItem?.(item);
                                    onSelect?.(item);
                                    return;
                                }
                                setCenteredKey(key);
                                onFocusItem?.(item);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    if (isCentered) { onFocusItem?.(item); onSelect?.(item); }
                                    else { setCenteredKey(key); onFocusItem?.(item); }
                                }
                            }}
                        >
                            {renderItem(item, { isCentered, isActive, centeredKey, renderedSize, index, centeredIndex })}
                        </div>
                    );
                })}
            </div>
            {centeredScale && (
                <div className={styles.carouselScale}>
                    <div className={styles.carouselScaleRule}>
                        <div
                            className={styles.carouselScaleLine}
                            style={{ width: `${centeredScale.rulerPx}px` }}
                        >
                            {Array.from({ length: centeredScale.subdivisions + 1 }).map((_, index) => (
                                <span
                                    key={index}
                                    className={`${styles.carouselScaleTick} ${index === 0 || index === centeredScale.subdivisions ? styles.carouselScaleTickMajor : ''}`}
                                    style={{ left: `${(index / centeredScale.subdivisions) * 100}%` }}
                                />
                            ))}
                        </div>
                        <div className={styles.carouselScaleReadout}>
                            {Math.round(centeredScale.rulerKm).toLocaleString('fr-FR')} km
                        </div>
                        <div className={styles.carouselScalePower}>
                            {centeredScale.exponentLabel}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
