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

Fichier statique `public/data/neighborhood.json` : ~4 060 étoiles à moins de 100 al, tirées du
catalogue **HYG Database v4.1** (astronexus, licence **CC BY-SA 4.0**, crédit affiché dans le panneau
du voisinage). Régénéré par `npm run data:neighborhood [csv local]`
(`scripts/data/build-neighborhood.mjs` + `neighborhoodBuilder.js`). Chargé à la demande par
`hooks/useNeighborhoodData.js`, seulement à l'entrée dans le voisinage (≈ 130 Ko gzip).

`/api/exoplanets` sélectionne aussi `ra`, `dec`, `hd_name`, `hip_name` : chaque système porte
`distanceLy`, `galactic` (position réelle, `null` sans ra/dec/distance), `hd` et `hip`.

### Coordonnées (`lib/astro/coordinates.js`)

Repère galactique en années-lumière, Soleil à l'origine : **x vers le centre galactique**,
**y vers le pôle nord galactique**, **z vers l = 90°**. `equatorialToGalactic(raDeg, decDeg, distLy)`
(matrice J2000), `PC_TO_LY = 3.26156`, `bvToColor(bv)` (indice B-V → couleur RVB).
Dans le voisinage, 1 unité de scène = 1 al. Sur la carte de la galaxie, `engine/geometry/galacticMap.js`
place les systèmes au-delà de 100 al depuis le marqueur du Soleil (26 000 al du centre).

`hooks/useSpaceData.js` charge tout en parallèle mais **n'attend que le système solaire**
(planètes + astéroïdes) pour afficher l'app. Exoplanètes et galaxies arrivent ensuite.

## Composants React

- `components/HomePage.js` — page principale, état de vue (orbital / catalogue), raccourcis clavier.
- `components/SpaceScene.js` — **adaptateur** du moteur 3D : traduit les props en appels
  `setData` / `setView` / `setMoons` / commandes, et les événements du moteur en callbacks.
  Aucun Three.js ici ; overlay et infobulle sont mis à jour via des refs (pas de re-render par image).
- `hooks/useMoonBodies.js` — lunes de la planète hôte, complétées par `/api/bodies/[id]`.
- `components/catalog/` — vue catalogue : `CatalogView` (niveaux, synchronisation avec la navigation),
  `StarsLevel` (tri / recherche / filtres), `CarouselRow`, `BodyVisual`, `GalaxyVisual`,
  `exoPlanetCanvas`, `visuals` (couleurs, classes spectrales), `scale` (échelles, formats),
  `StarCanvas` (seul composant autorisé à utiliser Three.js : l'étoile en shader du carrousel).
- `components/NavigationMenu.js`, `components/Informations.js` — menus et panneau d'infos.
- `hooks/useFocusManager.js` — sélection / focus des objets (`focusNeighborhood` pour le voisinage).
- `components/NeighborhoodPanel.js` — recherche d'étoile (`lib/search.js`), compteur de voyage,
  fiche d'arrivée ; rendu seulement en mode voisinage (menu Étoiles → « Voisinage solaire »).

## Moteur 3D (`engine/`)

JavaScript pur : **ni React, ni appel réseau** (les textures sont chargées depuis `public/`).

```
engine/
  SpaceEngine.js          façade publique (seul point d'entrée de l'interface)
  config.js               constantes (échelles, caméra, animations, PLANET_DATA)
  core/                   events.js (Emitter), RenderLoop.js (FPS adaptatif), createRenderer.js
  camera/                 CameraRig.js (vues, distance, suivi, zoom), GalaxyTransition.js
                          (galaxie → système), StarTravel.js (vol d'étoile en étoile),
                          focus.js (distances liées à la sélection)
  input/                  PointerInput.js (survol, clic, glisser, molette, pincement),
                          sceneInteraction.js (gestes → actions du moteur)
  worlds/                 GalaxyWorld, SolarSystemWorld, MoonSystem, ExoSystemWorld,
                          NeighborhoodWorld (+ neighborhoodLabels.js),
                          planetParts.js (pièces communes), starLight.js (lumière de l'étoile)
  materials/  geometry/   textures canvas, shaders, sphères, lunes irrégulières, fond d'étoiles
  scale/  utils/          échelle compressée, taille à l'écran, aléatoire, libération GPU
```

### API de `SpaceEngine`

```js
const engine = new SpaceEngine(container);           // crée canvas, caméra, boucle
engine.setData({ planets, asteroids, starSystems, galaxies, neighborhood: { stars } });   // partiel, idempotent
engine.setView({ system, galaxyKey, externalGalaxy, selection: { planet, moon, asteroid },
                 showHabitableZone, paused });       // partiel ; system null = Voie lactée,
                                                     // 'neighborhood' = voisinage solaire
engine.travelTo(entryId); engine.cancelTravel();     // vol dans le voisinage (false hors mode)
engine.getNeighborhoodStar(id);                      // fiche simple d'une étoile du voisinage
engine.on('travel', (t) => …);                       // { id, name, progress, traveledLy, totalLy } puis null
engine.setMoons({ hostPlanet, moons, count });       // appliqué à l'image suivante
engine.resetView(); engine.topView(); engine.sideView(); engine.focusStar();
engine.on('select', ({ type, id, systemId, parentId }) => …);   // renvoie un désabonnement
engine.on('proximityPlanet', (id) => …);
engine.on('overlay', (opacity) => …);                // voile des transitions
engine.on('tooltip', (tip) => …);                    // { text, x, y } ou null
engine.dispose();                                    // libère tout, retire le canvas
```

### Voisinage solaire

`NeighborhoodWorld` dessine les étoiles HYG en un seul `THREE.Points` (taille fixe à l'écran,
couleur B-V modulée par la magnitude absolue) et un anneau pour chaque étoile ayant des planètes.
Les systèmes NASA sont rattachés à une étoile HYG par HD, puis HIP, puis à la plus proche
(≤ 0,5 al) ; sinon ils forment leur propre entrée. Étiquettes : 18 au plus, devant la caméra,
priorité aux systèmes à planètes puis aux noms propres. Un clic lance `StarTravel`
(durée 1,2 à 4 s selon la distance) ; à l'arrivée, `select` `{ type: 'neighborhood-star', id, systemId }`
fait entrer dans le système s'il a des planètes, sinon affiche la fiche d'arrivée.

### Contrat des mondes

Chaque monde reçoit `ctx = { scene, camera, sharedTextures }` et expose
`update(frame)`, `getInteractiveObjects()`, `setVisible(bool)`, `dispose()`.
`frame = { now, deltaMs, deltaFrames, damp }` ; `damp(base)` corrige un amortissement
« par image à 60 FPS » pour la durée réelle écoulée.

## Règles de performance de la scène 3D

- **Un seul système exoplanétaire existe à la fois** : `SpaceEngine.syncExoSystem()` construit le
  système visité et libère le précédent. Seuls les marqueurs d'étoiles de la galaxie (géométrie
  partagée) existent pour tous les systèmes.
- La boucle de rendu passe à 60 FPS pendant une interaction ou une transition, baisse au repos
  (48 FPS en galaxie, 36 en système), s'arrête quand l'onglet est caché et quand la scène est
  masquée (`paused` : catalogue ou galaxie externe en plein écran).
- Au démontage, toute la scène est libérée (géométries, matériaux, textures).
- Textures : JPEG progressifs (≤ 2048 px). Les images Wikipédia des galaxies sont limitées à 1600 px.

## Tests et vérifications

| Commande | Rôle |
|----------|------|
| `npm test` | tests Jest (moteur avec renderer simulé, adaptateur, catalogue) |
| `npm run lint` | ESLint 9 (config Next) |
| `npm run build` puis `npx next start -p 3202` | serveur pour les deux outils suivants |
| `node scripts/visual/parity.mjs --capture scripts/visual/out/<nom> --port 3202` | captures des 12 scénarios en mode test (`?test=1` : aléatoire à graine fixe, horloge manuelle) |
| `node scripts/visual/parity.mjs --compare <dirA> <dirB>` | comparaison pixel (≤ 0,5 % de pixels différents) |
| `npm run bench -- --port 3202 --runs 3 --compare scripts/bench/out/reference.json` | temps d'affichage et mémoire retenue (après GC), tolérance +10 % |

Les scripts de parité et de bench simulent les API (`scripts/bench/fixtures.mjs`), aucun réseau
n'est nécessaire. Le hook `window.__SPACE_TEST__` n'existe qu'avec `?test=1`.
