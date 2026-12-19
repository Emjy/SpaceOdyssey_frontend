#!/usr/bin/env python3
"""Prépare les textures des planètes et des lunes dans public/textures/.

Usage : python3 scripts/data/build-textures.py <dossier-cache>

Sources :
  - Solar System Scope (CC BY 4.0) : cartes 8K redimensionnées en 4K (2K pour les cartes techniques).
  - NASA / USGS Astrogeology (domaine public) : mosaïques globales des lunes, redimensionnées en 2K.
Une source qui échoue laisse le fichier existant en place (signalé en sortie).
"""
import os
import sys
import urllib.request

from PIL import Image

Image.MAX_IMAGE_PIXELS = None

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'textures')
SSS = 'https://www.solarsystemscope.com/textures/download/'
USGS = 'https://planetarymaps.usgs.gov/mosaic/'

HD = (4096, 2048)
SD = (2048, 1024)

# (url, sortie relative à public/textures, taille)
JOBS = [
    (SSS + '8k_mercury.jpg', 'planets/hd/mercure.jpg', HD),
    (SSS + '4k_venus_atmosphere.jpg', 'planets/hd/venus.jpg', HD),
    (SSS + '8k_earth_daymap.jpg', 'planets/hd/terre.jpg', HD),
    (SSS + '8k_mars.jpg', 'planets/hd/mars.jpg', HD),
    (SSS + '8k_jupiter.jpg', 'planets/hd/jupiter.jpg', HD),
    (SSS + '8k_saturn.jpg', 'planets/hd/saturne.jpg', HD),
    (SSS + '8k_earth_nightmap.jpg', 'planets/terre_nuit.jpg', HD),
    (SSS + '8k_earth_clouds.jpg', 'planets/terre_nuages.jpg', HD),
    (SSS + '8k_earth_specular_map.tif', 'planets/terre_speculaire.jpg', SD),
    (SSS + '8k_earth_normal_map.tif', 'planets/terre_normale.jpg', SD),
    (SSS + '8k_saturn_ring_alpha.png', 'planets/hd/saturne_anneaux.png', None),
    (SSS + '8k_moon.jpg', 'moons/hd/lune.jpg', HD),
    (USGS + 'Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif', 'moons/io.jpg', SD),
    (USGS + 'Europa_Voyager_GalileoSSI_global_mosaic_500m.tif', 'moons/europe.jpg', SD),
    (USGS + 'Ganymede_Voyager_GalileoSSI_global_mosaic_1km.tif', 'moons/ganymede.jpg', SD),
    (USGS + 'Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif', 'moons/callisto.jpg', SD),
    (USGS + 'Titan_ISS_P19658_Mosaic_Global_4km.tif', 'moons/titan.jpg', SD),
    (USGS + 'Enceladus_Cassini_mosaic_global_110m.tif', 'moons/encelade.jpg', SD),
    (USGS + 'Rhea_Cassini_Voyager_mosaic_global_417m.tif', 'moons/rhea.jpg', SD),
    (USGS + 'Dione_Cassini_Voyager_mosaic_global_154m.tif', 'moons/dione.jpg', SD),
    (USGS + 'Tethys_Cassini_mosaic_global_293m.tif', 'moons/tethys.jpg', SD),
    (USGS + 'Iapetus_Cassini_Voyager_mosaic_global_783m.tif', 'moons/japet.jpg', SD),
    (USGS + 'Triton_Voyager2_ClrMosaic_GlobalFill_600m.tif', 'moons/triton.jpg', SD),
    (USGS + 'Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif', 'moons/charon.jpg', SD),
    (USGS + 'Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif', 'planets/pluton.jpg', SD),
]


def download(url, cache):
    dest = os.path.join(cache, url.rsplit('/', 1)[1])
    if not os.path.exists(dest):
        tmp = dest + '.part'
        req = urllib.request.Request(url, headers={'User-Agent': 'texture-builder'})
        with urllib.request.urlopen(req, timeout=600) as r, open(tmp, 'wb') as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
        os.replace(tmp, dest)
    return dest


def to_8bit(img):
    """Mosaïques 16 bits ou flottantes → 8 bits par étirement des valeurs."""
    if img.mode in ('I;16', 'I;16B', 'I', 'F'):
        img = img.convert('F')
        lo, hi = img.getextrema()
        scale = 255.0 / (hi - lo) if hi > lo else 1.0
        img = img.point(lambda v: (v - lo) * scale).convert('L')
    return img


# Mosaïques avec un hémisphère jamais photographié (zones noires) : comblées par la teinte médiane.
FILL_NODATA = {'moons/triton.jpg', 'moons/charon.jpg', 'planets/pluton.jpg'}


def fill_nodata(img):
    gray = img.convert('L')
    mask = gray.point(lambda v: 255 if v < 4 else 0)
    valid = [p for p, m in zip(img.resize((256, 128)).getdata(), mask.resize((256, 128)).getdata()) if m == 0]
    if not valid:
        return img
    median = tuple(sorted(c[i] for c in valid)[len(valid) // 2] for i in range(3))
    from PIL import ImageFilter
    soft = mask.filter(ImageFilter.GaussianBlur(6))
    return Image.composite(Image.new('RGB', img.size, median), img, soft)


def convert(src, out, size, rel=''):
    img = to_8bit(Image.open(src))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if out.endswith('.png'):
        img = img.convert('RGBA')
        w = 4096
        img = img.resize((w, max(1, round(img.height * w / img.width))), Image.LANCZOS)
        img.save(out, optimize=True)
        return img.size
    img = img.convert('RGB').resize(size, Image.LANCZOS)
    if rel in FILL_NODATA:
        img = fill_nodata(img)
    img.save(out, 'JPEG', quality=85, progressive=True, optimize=True)
    return img.size


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    cache = sys.argv[1]
    os.makedirs(cache, exist_ok=True)
    failed = []
    for url, rel, size in JOBS:
        out = os.path.join(OUT, rel)
        try:
            final = convert(download(url, cache), out, size, rel)
            print(f'ok    {rel} {final[0]}x{final[1]} {os.path.getsize(out) // 1024} Ko')
        except Exception as e:  # noqa: BLE001 — on garde le fichier existant
            failed.append(rel)
            print(f'ÉCHEC {rel} : {e}')
    if failed:
        print(f'{len(failed)} source(s) en échec, fichiers existants conservés : {", ".join(failed)}')


if __name__ == '__main__':
    main()
