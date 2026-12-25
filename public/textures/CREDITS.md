# Crédits des textures

Fichiers régénérés par `python3 scripts/data/build-textures.py <cache>`.

## Solar System Scope — CC BY 4.0

https://www.solarsystemscope.com/textures/ (licence : https://creativecommons.org/licenses/by/4.0/)

| Fichier | Source |
|---------|--------|
| `planets/*.jpg` (2K, hors `pluton.jpg`) | cartes 2K Solar System Scope |
| `planets/hd/mercure.jpg` | `8k_mercury.jpg` réduite en 4096×2048 |
| `planets/hd/venus.jpg` | `4k_venus_atmosphere.jpg` |
| `planets/hd/terre.jpg` | `8k_earth_daymap.jpg` réduite en 4096×2048 |
| `planets/hd/mars.jpg` | `8k_mars.jpg` réduite en 4096×2048 |
| `planets/hd/jupiter.jpg` | `8k_jupiter.jpg` réduite en 4096×2048 |
| `planets/hd/saturne.jpg` | `8k_saturn.jpg` réduite en 4096×2048 |
| `planets/hd/saturne_anneaux.png` | `8k_saturn_ring_alpha.png` réduite à 4096 px de large |
| `planets/terre_nuit.jpg` | `8k_earth_nightmap.jpg` réduite en 4096×2048 |
| `planets/terre_nuages.jpg` | `8k_earth_clouds.jpg` réduite en 4096×2048 |
| `planets/terre_speculaire.jpg` | `8k_earth_specular_map.tif` réduite en 2048×1024 |
| `planets/terre_normale.jpg` | `8k_earth_normal_map.tif` réduite en 2048×1024 |
| `moons/hd/lune.jpg` | `8k_moon.jpg` réduite en 4096×2048 |

## NASA / USGS Astrogeology — domaine public

https://planetarymaps.usgs.gov/mosaic/ — mosaïques globales réduites en 2048×1024.

| Fichier | Mosaïque |
|---------|----------|
| `moons/io.jpg` | Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km |
| `moons/europe.jpg` | Europa_Voyager_GalileoSSI_global_mosaic_500m |
| `moons/ganymede.jpg` | Ganymede_Voyager_GalileoSSI_global_mosaic_1km |
| `moons/callisto.jpg` | Callisto_Voyager_GalileoSSI_global_mosaic_1km |
| `moons/titan.jpg` | Titan_ISS_P19658_Mosaic_Global_4km |
| `moons/encelade.jpg` | Enceladus_Cassini_mosaic_global_110m |
| `moons/rhea.jpg` | Rhea_Cassini_Voyager_mosaic_global_417m |
| `moons/dione.jpg` | Dione_Cassini_Voyager_mosaic_global_154m |
| `moons/tethys.jpg` | Tethys_Cassini_mosaic_global_293m |
| `moons/japet.jpg` | Iapetus_Cassini_Voyager_mosaic_global_783m |
| `moons/triton.jpg` | Triton_Voyager2_ClrMosaic_GlobalFill_600m |
| `moons/charon.jpg` | Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit |
| `planets/pluton.jpg` | Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit |

Les autres lunes (`moons/*.jpg` en 640×320) proviennent des fichiers d'origine du dépôt.

## Phobos et Deimos

- Formes (`public/models/phobos.bin`, `deimos.bin`, préparées par `scripts/data/build-shapes.py`) :
  NASA NAIF, noyaux DSK de Mars Express (https://naif.jpl.nasa.gov/pub/naif/MEX/kernels/dsk/) —
  `PHOBOS_K137_DLR_V01` (DLR, imagerie HRSC de Mars Express, simplifié à 12 000 triangles) et
  `DEIMOS_K005_THO_V02` (P. Thomas, imagerie Viking).
- Textures (`moons/phobos.jpg`, `moons/deimos.jpg`) : NASA 3D Resources
  (https://github.com/nasa/NASA-3D-Resources, « Images and Textures »).
- Vignettes du catalogue (`moons/shape/phobos.png`, `deimos.png`) : rendues hors ligne à partir des
  formes et textures ci-dessus par `scripts/data/render-shape-thumbs.mjs`.

- `galaxy/glow.webp`, `galaxy/dust.webp` : générées par `npm run data:galaxy` depuis le modèle maison de la Voie lactée (`engine/geometry/milkyWayModel.js`), sans source externe.
