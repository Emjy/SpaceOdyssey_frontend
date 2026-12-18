# SpaceOdyssey — architecture

Application Next.js (App Router) + Three.js. Le dépôt `SpaceOdyssey_backend` (Express/MongoDB)
n'est plus utilisé : toutes les données passent par les routes `app/api/*`.

## Données

| Route              | Source                                   | Cache                         |
|--------------------|------------------------------------------|-------------------------------|
| `/api/planets`     | api.le-systeme-solaire.net               | 1 h (+ CDN 24 h SWR)          |
| `/api/asteroids`   | api.le-systeme-solaire.net               | 1 h (+ CDN 24 h SWR)          |
| `/api/bodies/[id]` | api.le-systeme-solaire.net (lunes, à la demande) | 1 h                   |
| `/api/exoplanets`  | NASA Exoplanet Archive (TAP)             | mémoire 24 h + CDN 24 h       |
| `/api/galaxies`    | OpenNGC + Wikipédia / NASA Images / NED  | ISR (≈ 12 h), enrichissement borné (8 en parallèle, timeout 5 s) |

`hooks/useSpaceData.js` charge tout en parallèle mais **n'attend que le système solaire**
(planètes + astéroïdes) pour afficher l'app. Exoplanètes et galaxies arrivent ensuite.

## Composants

- `components/HomePage.js` — page principale, état de vue (orbital / catalogue), raccourcis clavier.
- `components/SolarSystemScene.js` — toute la scène Three.js (galaxie, système solaire, exoplanètes).
- `components/CatalogView.js` — vue catalogue (carrousels de galaxies, systèmes, planètes).
- `components/NavigationMenu.js`, `components/Informations.js` — menus et panneau d'infos.
- `hooks/useFocusManager.js` — sélection / focus des objets.

## Règles de performance de la scène 3D

- **Un seul système exoplanétaire existe à la fois** : `ensureExtraSystem(id)` construit le
  système actif à la demande et libère les autres (`disposeObject3D`). Seuls les marqueurs
  d'étoiles dans la galaxie (géométrie partagée) sont créés pour tous les systèmes.
- La boucle de rendu baisse les FPS au repos, s'arrête quand l'onglet est caché
  et quand la scène est masquée (prop `paused` : catalogue ou galaxie externe en plein écran).
- Au démontage, toute la scène est libérée (géométries, matériaux, textures).
- Textures : JPEG progressifs (≤ 2048 px). Les images Wikipédia des galaxies sont limitées à 1600 px.
