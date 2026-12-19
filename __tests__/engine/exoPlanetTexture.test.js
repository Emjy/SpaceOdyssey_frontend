import { makeExoPlanetTexture } from '../../engine/materials/exoPlanetTexture';

const TYPES = ['gas-giant', 'lava-world', 'ice-world', 'temperate', 'rocky'];

test('même type et même graine → même texture (cache)', () => {
    expect(makeExoPlanetTexture('rocky', '#8c7a55', 7)).toBe(makeExoPlanetTexture('rocky', '#8c7a55', 7));
});

test.each(TYPES)('le type %s dessine sur le canvas', (type) => {
    const tex = makeExoPlanetTexture(type, '#557799', 99);
    const events = tex.image.getContext('2d').__getEvents();
    expect(events.length).toBeGreaterThan(0);
});

describe('bruit fractal', () => {
    const { fbm3 } = require('../../engine/utils/noise');
    const { renderExoSurface } = require('../../engine/materials/exoPlanetTexture');

    test('fbm3 déterministe et dans [0, 1]', () => {
        expect(fbm3(0.3, -1.2, 2.5, 7)).toBe(fbm3(0.3, -1.2, 2.5, 7));
        expect(fbm3(0.3, -1.2, 2.5, 7)).not.toBe(fbm3(0.3, -1.2, 2.5, 8));
        for (let i = 0; i < 1000; i++) {
            const v = fbm3(Math.sin(i) * 3, Math.cos(i * 1.3) * 3, (i % 17) / 3, 42);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
        }
    });

    test.each(TYPES)('%s : déterministe, sans couture, pôles non pincés', (type) => {
        const w = 128, h = 64;
        const a = renderExoSurface(type, '#557799', 1234, w, h);
        expect(a).toHaveLength(w * h * 4);
        expect(renderExoSurface(type, '#557799', 1234, w, h)).toEqual(a);
        // la couture (dernière → première colonne) ne diffère pas plus que deux colonnes voisines ailleurs
        const colDiff = (x1, x2) => {
            let d = 0;
            for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) d += Math.abs(a[(y * w + x1) * 4 + c] - a[(y * w + x2) * 4 + c]);
            return d / (h * 3);
        };
        let typical = 0;
        for (let x = 0; x < w - 1; x++) typical += colDiff(x, x + 1);
        typical /= w - 1;
        expect(colDiff(w - 1, 0)).toBeLessThan(typical * 1.5 + 2);
        // pôle : la première ligne est un minuscule cercle de la sphère → couleurs continues le long de la ligne
        const W = 512, H = 256;
        const full = renderExoSurface(type, '#557799', 1234, W, H);
        const lum = (x) => (full[x * 4] + full[x * 4 + 1] + full[x * 4 + 2]) / 3;
        let maxJump = 0;
        for (let x = 0; x < W; x++) maxJump = Math.max(maxJump, Math.abs(lum(x) - lum((x + 1) % W)));
        expect(maxJump).toBeLessThan(10);
    });

    test('texture 512×256', () => {
        const tex = makeExoPlanetTexture('temperate', '#3366aa', 5);
        expect([tex.image.width, tex.image.height]).toEqual([512, 256]);
    });
});

describe('génération progressive dans ExoSystemWorld', () => {
    const THREE = require('three');
    const { ExoSystemWorld } = require('../../engine/worlds/ExoSystemWorld');
    test('une texture d’exoplanète par image, la planète sélectionnée d’abord', () => {
        const planets = ['b', 'c', 'd'].map((n, i) => ({ name: `X ${n}`, r: 10 + i * 5, speed: 0.1, size: 0.5, color: '#557799', emissive: '#000000', visualType: 'rocky' }));
        const world = new ExoSystemWorld({ scene: new THREE.Scene(), sharedTextures: { selectionRing: new THREE.Texture(), starSprite: new THREE.Texture() } },
            { id: 'x', name: 'X', starRadius: 2, starColor: '#ffffff', habitableZone: { innerR: 8, outerR: 12 }, planets });
        const maps = () => world.planets.map((p) => Boolean(p.mesh.material.map));
        expect(maps()).toEqual([false, false, false]);
        world.setSelection('X d');
        const frame = { now: 0, deltaFrames: 1, damp: (b) => b };
        world.update(frame);
        expect(maps()).toEqual([false, false, true]);
        world.update(frame);
        world.update(frame);
        expect(maps()).toEqual([true, true, true]);
        world.dispose();
    });
});
