// Outils partagés par les tests du moteur (pas un fichier de test).
export function fakeScheduler() {
    let pending = null;
    return {
        request: (fn) => { pending = fn; return 1; },
        cancel: () => { pending = null; },
        tick: () => { const fn = pending; pending = null; if (fn) fn(); },
    };
}

export function fakeRendererFactory(size = { width: 800, height: 600 }) {
    const made = [];
    const factory = (container) => {
        const canvas = document.createElement('canvas');
        container.appendChild(canvas);
        const renderer = { domElement: canvas, render: jest.fn(), clear: jest.fn(), clearDepth: jest.fn(), setSize() {}, dispose: jest.fn() };
        const entry = {
            renderer,
            resize: () => ({ ...size }),
            dispose: jest.fn(() => {
                renderer.dispose();
                if (container.contains(canvas)) container.removeChild(canvas);
            }),
        };
        made.push(entry);
        return entry;
    };
    factory.made = made;
    return factory;
}

export function makeSystems(count) {
    return Array.from({ length: count }, (_, i) => ({
        id: `HOST-${String(i).padStart(4, '0')}`,
        name: `HOST-${i}`,
        milkyWayKey: `host-${i}`,
        starColor: '#ffcc88',
        starEmissive: '#ff9944',
        distanceLy: 1000 + i * 10,
        galactic: { x: Math.cos(i) * (1000 + i * 10), y: 0, z: Math.sin(i) * (1000 + i * 10) },
        planets: [],
    }));
}
