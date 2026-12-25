export function getComparativeScale(value, referenceValue, minScale = 0.12, maxScale = 8, exponent = 0.5) {
    if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(referenceValue) || referenceValue <= 0) {
        return 1;
    }
    const ratio = value / referenceValue;
    return Math.max(minScale, Math.min(maxScale, Math.pow(ratio, exponent)));
}

export function safeSize(value, fallback) {
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function mixScale(from, to, weight) {
    const t = Math.max(0, Math.min(1, weight));
    return from + (to - from) * t;
}

export function getNiceScaleKm(rawKm) {
    if (!Number.isFinite(rawKm) || rawKm <= 0) return null;
    const exponent = Math.floor(Math.log10(rawKm));
    const base = Math.pow(10, exponent);
    const normalized = rawKm / base;

    let niceNormalized = 1;
    if (normalized >= 5) niceNormalized = 5;
    else if (normalized >= 2) niceNormalized = 2;
    else niceNormalized = 1;

    return niceNormalized * base;
}

export function formatGalaxyAngularSize(galaxy) {
    const major = galaxy?.majorAxisDeg;
    if (!Number.isFinite(major) || major <= 0) return null;
    // La Lune pleine mesure ~0,5° de diamètre apparent
    const moonRatio = major / 0.5;
    if (moonRatio >= 0.1) {
        return `${moonRatio.toFixed(1)}× la Lune pleine dans le ciel`;
    }
    return `${(major * 60).toFixed(1)}′ (plus petit que la Lune)`;
}

export function formatGalaxyStarCount(galaxy) {
    const n = galaxy?.starCount ?? galaxy?.numberOfStars;
    if (!Number.isFinite(n) || n <= 0) return null;
    if (n >= 1e12) return `${(n / 1e12).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} billion d'étoiles`;
    if (n >= 1e9)  return `${Math.round(n / 1e9).toLocaleString('fr-FR')} milliard${n >= 2e9 ? 's' : ''} d'étoiles`;
    if (n >= 1e6)  return `${Math.round(n / 1e6).toLocaleString('fr-FR')} million${n >= 2e6 ? 's' : ''} d'étoiles`;
    return `${n.toLocaleString('fr-FR')} étoiles`;
}

export function formatGalaxySizeKly(galaxy) {
    const kly = galaxy?.sizeKly;
    if (!Number.isFinite(kly) || kly <= 0) return null;
    const ly = kly * 1000;
    if (ly >= 1e6) return `${(ly / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} millions d'années-lumière`;
    return `${Math.round(ly / 1000).toLocaleString('fr-FR')} milliers d'années-lumière`;
}

export function formatGalaxyDistance(galaxy) {
    const mly = galaxy?.distanceMly;
    if (!Number.isFinite(mly) || mly <= 0) return null;
    if (mly >= 1000) return `à ${(mly / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} milliards d'années-lumière`;
    return `à ${mly.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} millions d'années-lumière`;
}

export function formatScaleExponent(value) {
    if (!Number.isFinite(value) || value <= 0) return null;
    const exponent = Math.floor(Math.log10(value));
    const mantissa = value / Math.pow(10, exponent);
    const roundedMantissa = mantissa >= 9.95 ? 10 : Math.round(mantissa * 10) / 10;
    if (roundedMantissa === 10) {
        return '10^' + (exponent + 1);
    }
    if (Math.abs(roundedMantissa - 1) < 0.05) {
        return '10^' + exponent;
    }
    return `${String(roundedMantissa).replace('.', ',')} × 10^${exponent}`;
}

export function getStarRelativeScale(sys, centeredKey, sortedSystems) {
    const getRadius = (s) => s?.starInfo?.meanRadius ?? (s?.isSolar ? 695700 : 695700);
    const focusedSys = sortedSystems.find(s => String(s.id) === String(centeredKey)) ?? sys;
    return getComparativeScale(getRadius(sys), getRadius(focusedSys), 0.1, 5, 0.4);
}

export function getPlanetRelativeScale(planet, centeredKey, sortedPlanets) {
    const sizeRatio = planet.size ?? (planet.meanRadius ? planet.meanRadius / 6371 : 0);
    const focusedPlanet = sortedPlanets.find((candidate) => (
        (candidate.name ?? candidate.englishName ?? candidate.id) === centeredKey
    )) ?? planet;
    const focusedSize = focusedPlanet.size ?? (focusedPlanet.meanRadius ? focusedPlanet.meanRadius / 6371 : 0);
    return getComparativeScale(sizeRatio, focusedSize, 0.08, 24, 1);
}

export function getMoonRelativeScale(moon, centeredKey, visibleMoons) {
    const focusedMoon = visibleMoons.find((candidate) => (
        String(candidate.id ?? candidate.englishName ?? candidate.name) === centeredKey
    )) ?? moon;
    return getComparativeScale(
        moon.meanRadius ?? 0,
        focusedMoon.meanRadius ?? 0,
        0.06,
        20,
        1
    );
}

export function getAdaptivePairGap(sizeA, sizeB, baseGap) {
    void sizeA;
    void sizeB;
    return baseGap;
}

/**
 * Diamètre du corps centré du carrousel, réduit pour tenir dans les petits écrans
 * (téléphone en paysage : la hauteur ; en portrait : la largeur). Inchangé sur ordinateur.
 * @param {number} base diamètre prévu sur ordinateur (px)
 * @param {{ width: number, height: number }} viewport taille de la fenêtre (px CSS)
 */
export function getFocusDiameter(base, { width, height }) {
    // la légende et l'en-tête prennent ~275 px de hauteur
    const available = Math.min(height * 0.45, height - 275, width * 0.62);
    return Math.round(Math.max(110, Math.min(base, available)));
}
