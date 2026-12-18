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
