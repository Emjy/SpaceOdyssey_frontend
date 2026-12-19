import fs from 'node:fs';
import path from 'node:path';
import { PLANET_TEXTURES, MOON_HD, TEXTURE_CREDIT } from '../../engine/materials/textureManifest';

const urls = () => [
    ...Object.values(PLANET_TEXTURES).flatMap((t) => [t.base, t.hd, t.ringHd, ...Object.values(t.extras ?? {})]),
    ...Object.values(MOON_HD),
].filter(Boolean);

describe('manifeste des textures', () => {
    test('chaque fichier du manifeste existe dans public/', () => {
        const missing = urls().filter((u) => !fs.existsSync(path.join(process.cwd(), 'public', u)));
        expect(missing).toEqual([]);
    });

    test('hd seulement pour les planètes sources 8K', () => {
        expect(Object.keys(PLANET_TEXTURES).filter((k) => PLANET_TEXTURES[k].hd))
            .toEqual(['mercure', 'venus', 'terre', 'mars', 'jupiter', 'saturne']);
    });

    test('extras seulement pour la Terre', () => {
        expect(Object.keys(PLANET_TEXTURES).filter((k) => PLANET_TEXTURES[k].extras)).toEqual(['terre']);
        expect(Object.keys(PLANET_TEXTURES.terre.extras).sort()).toEqual(['clouds', 'night', 'normal', 'specular']);
    });

    test('relief : mercure, mars, pluton ont bump > 0 ; géantes gazeuses non', () => {
        ['mercure', 'mars', 'pluton'].forEach((k) => expect(PLANET_TEXTURES[k].bump).toBeGreaterThan(0));
        ['jupiter', 'saturne', 'uranus', 'neptune'].forEach((k) => expect(PLANET_TEXTURES[k].bump ?? 0).toBe(0));
    });

    test('crédit exact', () => {
        expect(TEXTURE_CREDIT).toBe('Textures : Solar System Scope (CC BY 4.0), NASA / USGS');
        expect(MOON_HD).toEqual({ lune: '/textures/moons/hd/lune.jpg' });
    });
});
