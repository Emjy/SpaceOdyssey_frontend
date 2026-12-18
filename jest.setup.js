import 'jest-canvas-mock';

// jsdom n'implémente pas matchMedia (utilisé par le catalogue pour le mode mobile).
if (typeof window !== 'undefined' && !window.matchMedia) {
    window.matchMedia = (query) => ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
    });
}
