// Mode test déterministe, activé uniquement en ouvrant la page avec `?test=1`.
// Il fige le hasard (graine fixe) et l'horloge (avancée manuellement) pour que
// les captures de parité visuelle soient reproductibles. Sans `?test=1`, ce module
// délègue simplement à Math.random et performance.now.

const TEST_SEED = 1234;

function detectTestMode() {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('test') === '1';
}

function mulberry32(seed) {
    let a = seed;
    return function next() {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const testMode = detectTestMode();
const seededRandom = testMode ? mulberry32(TEST_SEED) : null;
let manualClock = 0;

export function isTestMode() {
    return testMode;
}

export function random() {
    return testMode ? seededRandom() : Math.random();
}

/**
 * Suite aléatoire propre à un monde : en mode test, graine fixe dérivée du nom, indépendante
 * des tirages des autres mondes ; sinon Math.random.
 * @param {string} name
 * @returns {() => number}
 */
export function randomStream(name) {
    if (!testMode) return Math.random;
    let h = TEST_SEED;
    for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
    return mulberry32(h);
}

export function now() {
    return testMode ? manualClock : performance.now();
}

export function advanceClock(ms) {
    manualClock += ms;
}

if (testMode) {
    window.__SPACE_TEST__ = { advanceClock, now, ready: false };
}
