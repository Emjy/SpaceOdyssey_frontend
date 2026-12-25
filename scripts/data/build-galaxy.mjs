// Génère public/textures/galaxy/glow.webp et dust.webp depuis le modèle de la Voie lactée.
// Usage : npm run data:galaxy
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { renderGalaxyMaps } from './galaxyMaps.js';

const SIZE = 1024;
const OUT_DIR = new URL('../../public/textures/galaxy/', import.meta.url);

await mkdir(OUT_DIR, { recursive: true });
const maps = renderGalaxyMaps({ size: SIZE });
for (const name of ['glow', 'dust']) {
    const file = fileURLToPath(new URL(`${name}.webp`, OUT_DIR));
    const info = await sharp(Buffer.from(maps[name].buffer), { raw: { width: SIZE, height: SIZE, channels: 4 } })
        .webp({ quality: 85, alphaQuality: 90 })
        .toFile(file);
    console.log(`${name}.webp : ${Math.round(info.size / 1024)} Ko`);
}
