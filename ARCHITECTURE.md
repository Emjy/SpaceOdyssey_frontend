# SpaceOdyssey — architecture

Application Next.js (App Router) + Three.js. Le dépôt `SpaceOdyssey_backend` (Express/MongoDB)
n'est plus utilisé : toutes les données passent par les routes `app/api/*`.

## Données

| Route              | Source                                   | Cache                         |
|--------------------|------------------------------------------|-------------------------------|
| `/api/planets`     | catalogue solaire (`lib/server/solarBodies.js`) | navigateur 1 h, CDN 24 h + SWR 7 j |
| `/api/asteroids`   | idem                                     | idem                          |
| `/api/moons/[planet]` | idem : toutes les lunes nommées d'une planète en une requête | idem    |
| `/api/bodies/[id]` | idem : un corps                          | idem                          |
| `/api/exoplanets`  | NASA Exoplanet Archive (TAP)             | mémoire 24 h + CDN 24 h       |
| `/api/galaxies`    | OpenNGC + Wikipédia / NASA Images / NED  | ISR (≈ 12 h), enrichissement borné (8 en parallèle, timeout 5 s) |

`lib/server/solarBodies.js` télécharge en **une** requête tout le catalogue d'api.le-systeme-solaire.net
(≈ 500 Ko, mémoire 24 h). En cas de panne : dernière copie connue, sinon `data/solarFallback.json`
(planètes et astéroïdes) ; les réponses de secours ne restent que 60 s dans le CDN. L'API écrit 0 pour une
valeur inconnue : `normalizeBody` la retire. Les noms affichés et les titres Wikipédia viennent de `lib/bodyNames.js`.

`/api/exoplanets` ne demande que les systèmes d'au moins deux planètes, sans `top N` (triée par nom, une
limite coupait la fin de l'alphabet).

Fichier statique `public/data/neighborhood.json` : ~4 060 étoiles à moins de 100 al, tirées du
catalogue **HYG Database v4.1** (astronexus, licence **CC BY-SA 4.0**, crédit affiché dans le panneau
de recherche). Régénéré par `npm run data:neighborhood [csv local]`
(`scripts/data/build-neighborhood.mjs` + `neighborhoodBuilder.js`). Chargé par
`hooks/useNeighborhoodData.js` dans la Voie lactée, une fois la page au repos (`requestIdleCallback`,
≈ 130 Ko gzip).

Textures précalculées de la galaxie : `public/textures/galaxy/glow.webp` et `dust.webp` (2048², WebP),
générées par `npm run data:galaxy` (`scripts/data/build-galaxy.mjs` + `galaxyMaps.js`) à partir du
même modèle que le moteur (`engine/geometry/milkyWayModel.js`).

`/api/exoplanets` sélectionne aussi `ra`, `dec`, `hd_name`, `hip_name` : chaque système porte
`distanceLy`, `galactic` (position réelle, `null` sans ra/dec/distance), `hd` et `hip`.

### Coordonnées (`lib/astro/coordinates.js`)

Repère galactique en années-lumière, Soleil à l'origine : **x vers le centre galactique**,
**y vers le pôle nord galactique**, **z vers l = 270°** (repère direct). `equatorialToGalactic(raDeg, decDeg, distLy)`
(matrice J2000), `PC_TO_LY = 3.26156`, `bvToColor(bv)` (indice B-V → couleur RVB).
Toute la Voie lactée est **un seul espace** à 1 unité de scène = 1 al ; centre galactique en (26 000, 0, 0).

`hooks/useSpaceData.js` charge tout en parallèle et **ne bloque jamais l'affichage** :
la scène apparaît tout de suite, les données la complètent à leur arrivée.

## Composants React

- `components/HomePage.js` — page principale, état de vue (orbital / catalogue), raccourcis clavier.
- `components/SpaceScene.js` — **adaptateur** du moteur 3D : traduit les props en appels
  `setData` / `setView` / `setMoons` / commandes, et les événements du moteur en callbacks.
  Aucun Three.js ici ; l'infobulle est mise à jour via des refs (pas de re-render par image).
- `hooks/useMoonBodies.js` — lunes de la planète hôte, complétées par `/api/moons/[planet]`.
- `components/catalog/` — vue catalogue : `CatalogView` (niveaux, synchronisation avec la navigation),
  `StarsLevel` (tri / recherche / filtres), `CarouselRow`, `BodyVisual`, `GalaxyVisual`,
  `exoPlanetCanvas`, `visuals` (couleurs, classes spectrales), `scale` (échelles, formats),
  `StarCanvas` (seul composant autorisé à utiliser Three.js : l'étoile en shader du carrousel).
- `components/NavigationMenu.js`, `components/Informations.js` — menus et panneau d'infos.
- `hooks/useFocusManager.js` — sélection / focus des objets (`focusNeighborhood` : retour dans la
  Voie lactée et vol vers le Soleil, via `flyNeighborhoodNonce`).
- `components/NeighborhoodPanel.js` — « Recherche d'étoiles » (étoiles HYG et systèmes, `lib/search.js`),
  repliée en un bouton, ouverte d'office pendant un voyage et à l'arrivée ; compteur de voyage, fiche
  d'arrivée ; affiché dans la Voie lactée.
- `components/ViewToolbar.js` — barre des vues, en bas au centre, selon le contexte : Voie lactée (vue
  d'ensemble, par la tranche, Soleil, voisinage) ou système visité (vue par défaut, de face, du dessus,
  zone habitable) ; `components/PickList.js` — liste de choix quand plusieurs systèmes sont sous le clic.
- Mise en page : sur ordinateur, fil d'Ariane légendé puis choix Vue orbitale / Catalogue en haut à gauche,
  fiche à droite, recherche en bas à gauche. Sous 980 px, une rangée unique en bas (recherche, vues, fiche)
  et, en haut, une seule ligne (`CompactNav`) : l'astre choisi et son chemin, puis 3D / Catalogue ; toucher
  l'astre ouvre un panneau avec un onglet par niveau (galaxies, étoiles, planètes, lunes). Dans le catalogue, tris et filtres sont derrière un
  bouton (`CatalogHeader`).

## Moteur 3D (`engine/`)

JavaScript pur : **ni React, ni appel réseau** (les textures sont chargées depuis `public/`).

```
engine/
  SpaceEngine.js          façade publique (seul point d'entrée de l'interface)
  config.js               constantes (échelles, caméra, animations, PLANET_DATA)
  core/                   events.js (Emitter), RenderLoop.js (FPS adaptatif), createRenderer.js,
                          AdaptiveResolution.js (baisse la résolution si l'appareil peine)
  camera/                 CameraRig.js (vues, distance, suivi, zoom, plans de coupe), CameraFlight.js
                          (vols), zoomPath.js (trajectoire de van Wijk et Nuij), Navigator.js (déplacement, rotation, élan), SystemGlide.js (d'une vue d'un système à l'autre), ContinuousZoom.js (molette et
                          pincement, de la galaxie à une lune), scaleBridge.js (passage d'échelle),
                          StarTravel.js (vol d'étoile en étoile), focus.js (distances liées à la sélection)
  input/                  PointerInput.js (survol, clic, glisser, molette, pincement),
                          sceneInteraction.js (gestes → actions du moteur), screenPick.js (prise écran)
  worlds/                 MilkyWayWorld (+ milkyWayLod.js), ExternalGalaxyWorld, SolarSystemWorld,
                          MoonSystem, ExoSystemWorld, NeighborhoodWorld (+ neighborhoodLabels.js),
                          planetParts.js (pièces communes), starLight.js (lumière de l'étoile)
  bodies/                 construction des corps partagée par les mondes et le catalogue :
                          solarPlanet.js, exoPlanet.js, moon.js
  preview/                aperçus 3D du catalogue : BodyPreview.js, PreviewRenderer.js
  materials/  geometry/   textures canvas, shaders, sphères, lunes irrégulières, fond d'étoiles
  scale/  utils/          échelle compressée, taille à l'écran, aléatoire, libération GPU
```

### API de `SpaceEngine`

```js
const engine = new SpaceEngine(container);           // crée canvas, caméra, boucle
engine.setData({ planets, asteroids, starSystems, galaxies, neighborhood: { stars } });   // partiel, idempotent
engine.setView({ system, galaxyKey, externalGalaxy, selection: { planet, moon, asteroid },
                 showHabitableZone, paused });       // partiel ; system null = Voie lactée
engine.flyToView(name);                              // 'overview' | 'edge' | 'sun' | 'neighborhood'
engine.goToSystem(id);                               // un seul vol jusqu'au système (select galaxy-star en route)
engine.choosePick(id); engine.closePickList();       // liste de choix
engine.on('pickList', (list) => …);                  // { x, y, items: [{ systemId, name, distanceLy }] } ou null
engine.travelTo(entryId); engine.cancelTravel();     // vol vers une étoile HYG ou un système (Voie lactée)
engine.getNeighborhoodStar(id);                      // fiche simple d'une étoile du voisinage
engine.on('travel', (t) => …);                       // { id, name, progress, traveledLy, totalLy } puis null
engine.on('neighborhoodEntries', (entries) => …);    // [{ id, name, aliases }] pour la recherche par nom
engine.setMoons({ hostPlanet, moons, count });       // appliqué à l'image suivante
engine.resetView(); engine.topView(); engine.sideView(); engine.focusStar();
engine.on('select', ({ type, id, systemId, parentId }) => …);   // renvoie un désabonnement
engine.on('proximityPlanet', (id) => …);
engine.on('leave', ({ to }) => …);                   // zoom arrière : 'planet' | 'system' | 'galaxy'
engine.zoomBy(steps);                                // zoom au clavier
engine.on('tooltip', (tip) => …);                    // { text, x, y } ou null
engine.dispose();                                    // libère tout, retire le canvas
```

### Vue unique : de la galaxie à une lune

Aucune coupure ni fondu au noir entre la Voie lactée et un système.

- **Deux scènes, une image** : `engine.sky` (Voie lactée et étoiles, 1 unité = 1 al) puis, après `clearDepth`,
  `engine.scene` (système visité). Les deux caméras sont équivalentes, à deux échelles
  (`SYSTEM_UNITS_PER_LY`, `scaleBridge.js`) : la précision des nombres reste bonne partout.
- **Passage** : le système apparaît à moins de 30 al de son étoile, s'ouvre (`select` `galaxy-star`) sous
  ~0,92 al et se referme (`leave` `{ to: 'galaxy' }`) vers 1 al. L'image est la même avant et après.
- **`ContinuousZoom`** : les crans vont dans une réserve consommée en douceur (7 % par cran dans la galaxie) ;
  le pincement suit les doigts. Le zoom s'accroche à l'astre sous le curseur ; de loin, le Soleil est prioritaire
  car des milliers d'étoiles tiennent dans les mêmes pixels.
- **Mêmes gestes à toutes les échelles** (`Navigator.js`, `PointerInput.js`), sur le modèle des cartes. Doigts : un
  pour se déplacer, deux pour zoomer (écart) et pivoter (glisser ou tourner les doigts). Souris : glisser pour se
  déplacer, clic droit ou Maj pour pivoter, molette pour zoomer. OrbitControls ne gère plus aucun geste. Dans un
  système, on glisse sur le plan des orbites, à 110 unités au plus de l'étoile. Un astre suivi se décale à l'écran,
  puis se libère au bord du cadre. « Vue par défaut » ramène au centre.
- **Choisir un astre** : à moins de 28 px au doigt, 10 px à la souris. Noms des planètes : `BodyLabels.js`.
- **Portrait** : les vues d'un système reculent (`systemFit`) pour montrer les orbites jusqu'à Jupiter.
- **Allure** : le zoom ralentit entre 12 et 1 al jusqu'à celle du système (3,5 % par cran, pincement 1:1). Atteindre
  une planète au zoom la sélectionne sans approche automatique ; après un clic, l'approche est plafonnée.
- **Changements de vue** (`SystemGlide.js`) : vues du dessus, de face et par défaut sont rejointes en glissant.
- **Interruption** : tout geste reprend la main sur un vol en cours.

### Voie lactée : un seul espace

- **Repère** : Soleil à l'origine, 1 unité = 1 al, x → centre galactique, y → pôle nord, z → l = 270°.
- **Modèle** (`engine/geometry/milkyWayModel.js`, pur) : barre, quatre bras (Persée, Sagittaire,
  Scutum-Centaure, Règle) en spirales logarithmiques bruitées (fBm), éperon d'Orion ; unités de 100 al,
  `modelToScene` fait la réflexion vers la scène (bras traînants vus du nord).
- **Couches** (`MilkyWayWorld`) : lumière et poussière rendues **en volume** (`engine/materials/galaxyVolume.js` :
  un triangle plein écran, lancer de rayons à travers le disque mince lu dans les deux textures, plus bulbe,
  barre et disque épais analytiques ; la poussière absorbe et rougit, d'où la bande sombre par la tranche), nuages de
  points (disque, géantes, bulbe, fond, éperon d'Orion, étoiles locales) générés **par tranches** de 500
  dans un budget de 4 ms par image (échantillonnage d'importance sur une grille 256²), Sagittarius A*,
  marqueur du Soleil, libellés, un point par système NASA. Budgets : 200 000 points sur ordinateur,
  80 000 sur téléphone.
- **Fondus** (`milkyWayLod.js`, `layerOpacities(distance)`) : chaque couche apparaît ou s'efface selon la
  distance caméra–cible ; de près, les étoiles HYG (`NeighborhoodWorld`) prennent le relais.
- **Caméra** : zoom multiplicatif ancré à l'astre visé, déplacement au glisser,
  plans near/far adaptés à la distance ; vues larges reculées sur écran étroit.
- **Prise** : en espace écran (`screenPick.js`, rayon 14 px) ; un système → vol jusqu'à lui, plusieurs
  → `pickList`.
- **Noms cliquables** : un clic sur un repère (bras, Sagittarius A*, nébuleuse…) vole jusqu'à sa région
  (`pickLabel` → `flyToRegion`) ; dans un système, le nom d'une planète la sélectionne. Double clic ou double
  appui : quatre crans de zoom vers le point visé.
- **Sagittarius A*** : anneau dessiné (`makeBlackHoleTexture`), de taille apparente presque constante.
- **Vols** : `CameraFlight` suit `zoomPath` (vitesse apparente constante, durée 1,2 à 6,5 s).
- **Galaxies externes** : `ExternalGalaxyWorld` affiche seulement leur image.

### Étoiles proches (HYG)

`NeighborhoodWorld` dessine les étoiles HYG en un seul `THREE.Points` (taille fixe à l'écran,
couleur B-V modulée par la magnitude absolue), en fondu dans la Voie lactée à moins de ~1 000 al.
Les systèmes NASA sont rattachés à une étoile HYG par HD, puis HIP, puis à la plus proche
(≤ 0,5 al) ; sinon (ou si l'étoile est déjà prise par un autre système) ils forment leur propre
entrée. Le nom NASA d'un système rattaché devient un alias de l'étoile : la recherche ne propose
qu'une suggestion par étoile. Étiquettes : 18 au plus, devant la caméra,
priorité aux systèmes à planètes puis aux noms propres. Un clic lance `StarTravel`
(durée 1,2 à 4 s selon la distance) ; à l'arrivée, `select` `{ type: 'neighborhood-star', id, systemId }`
fait entrer dans le système s'il a des planètes, sinon affiche la fiche d'arrivée.

### Textures photoréalistes

- **Sources et licences** : Solar System Scope (CC BY 4.0) pour les planètes, NASA (Terre nuit/nuages/spéculaire/normale, Lune), USGS Astrogeology pour les lunes, NAIF (kernels DSK MEX) pour les formes de Phobos et Deimos. Le détail est dans `public/textures/CREDITS.md` ; le crédit s'affiche dans le système solaire (`TEXTURE_CREDIT`).
- **Génération hors ligne** : `scripts/data/build-textures.py <cache>` télécharge, réduit et nomme les images ; `scripts/data/build-shapes.py` convertit les modèles OBJ en binaire (`public/models/*.bin`, format lu par `engine/geometry/shapeModel.js`). Les sorties sont versionnées, le site ne dépend d'aucun service tiers.
- **Manifeste** (`engine/materials/textureManifest.js`) : par planète `base` (2K), `hd` (4K), `bump`, `extras` (Terre), `ringHd` (Saturne).
- **2K → 4K** : `SolarSystemWorld.upgradeToHd` à la sélection, si `ctx.maxTextureSize ≥ 4096` ; l'ancienne texture est libérée, un échec garde la 2K (pas de nouvel essai avant reconstruction). Au plus 2 planètes restent en 4K (`MAX_HD_PLANETS`) : la plus ancienne repasse en 2K, sa 4K est libérée ; les cartes de la Terre (nuit, nuages…) restent. Même logique pour la Lune dans `MoonSystem`. `ctx.loadTexture` et le chargeur de formes sont injectables (tests).
- **Shaders** (via `onBeforeCompile`, clés de cache composées) :
  - `nightSide.js` : lumières nocturnes masquées côté jour ;
  - `planetSurface.js` : couche de nuages, halo atmosphérique de Fresnel (`PLANET_DATA.atmosphere`) ;
  - `ringShadows.js` : ombre de l'anneau sur Saturne et de Saturne sur l'anneau ;
  - `oceanGlint.js` : vagues en bruit 3D et reflet de Fresnel, masqués par la carte spéculaire ;
  - l'éclairage ambiant dépend de la distance au Soleil (`starLight.ambientForDistance`).
- **Exoplanètes** : `exoPlanetTexture.js` échantillonne un bruit fBm 3D (`engine/utils/noise.js`) sur la sphère, donc sans couture ni pincement aux pôles ; une texture par image, la planète sélectionnée d'abord.
- **Phobos et Deimos** : modèles de forme réels (`SHAPE_MODELS`), mis à l'échelle par leur rayon moyen ; en cas d'échec, la forme procédurale reste. Le catalogue les affiche en 3D (voir ci-dessous) ; les vignettes PNG (`SHAPE_THUMBS`, `scripts/data/render-shape-thumbs.mjs`) ne servent plus qu'en secours, sans WebGL.

### Catalogue rendu comme la vue orbitale

- **Mêmes constructeurs** : `engine/bodies/` fabrique planètes solaires (`buildSolarPlanetBody`, `animateSolarBody`, `EARTH_EXTRAS`), exoplanètes (`buildExoPlanetBody`, `animateExoBody`) et lunes (`buildMoonBody`, `fitShape`). `SolarSystemWorld`, `ExoSystemWorld`, `MoonSystem` et le catalogue les utilisent tous : une modification du rendu orbital s'applique au catalogue.
- **Lunes** : photo seulement si l'identifiant figure dans `MOON_PHOTOS` (aucune requête sinon). Sans photo, `engine/materials/moonRelief.js` génère couleur et relief (collines fBm, cratères à rebord, graine = identifiant), mis en cache et posés une lune par image. Les petits corps (rayon réel < 190 km, `ROUND_MOON_RADIUS_KM`) prennent leurs vraies proportions (`getMoonStretch`, dimensions de l'API, axe court vers le pôle) et un relief déformant le maillage ; Phobos et Deimos gardent leur modèle de forme réel. Rotation synchrone (`orientMoon` : la longitude 0 regarde la planète), sauf Hypérion qui culbute.
- **`BodyPreview`** (`kind: 'planet' | 'exo' | 'moon'`) : une petite scène par corps (lumière du Soleil fixe, caméra cadrée sur le corps et ses anneaux ; `extent` = taille du cadre / taille de la sphère). Textures 2K seulement, jamais de 4K ; la texture d'exoplanète est générée dans `work()`.
- **`PreviewRenderer`** : un seul contexte WebGL hors écran pour tous les aperçus (les navigateurs limitent le nombre de contextes). À 30 i/s, chaque aperçu visible est rendu dans un coin du tampon (viewport + scissor) puis recopié dans son canvas 2D (`drawImage`) ; au plus un `work()` lourd par image. Les aperçus hors écran (IntersectionObserver) ne sont pas rendus.
- **`components/catalog/BodyCanvas.js`** : crée l'aperçu dans un effet, l'inscrit, le libère au démontage. La place occupée reste `size` ; le canvas déborde de `extent` pour les anneaux et le halo. Résolution plafonnée à 1024 px : à l'échelle, un voisin géant (Jupiter vu depuis Mars) mesurerait des milliers de pixels et ferait perdre le contexte WebGL.
- **Secours** : sans WebGL, `BodyVisual` revient à la vignette plate (`FlatBodyVisual`).

### Contrat des mondes

Chaque monde reçoit `ctx = { scene, camera, sharedTextures }` et expose
`update(frame)`, `getInteractiveObjects()`, `setVisible(bool)`, `dispose()`.
`frame = { now, deltaMs, deltaFrames, damp }` ; `damp(base)` corrige un amortissement
« par image à 60 FPS » pour la durée réelle écoulée.

## Règles de performance de la scène 3D

- **Un seul système exoplanétaire existe à la fois** : `SpaceEngine.syncExoSystem()` construit le
  système visité et libère le précédent. Dans la Voie lactée, tous les systèmes tiennent dans un seul
  `THREE.Points`.
- La boucle de rendu passe à 60 FPS pendant une interaction ou une transition, baisse au repos
  (48 FPS en galaxie, 36 en système), s'arrête quand l'onglet est caché et quand la scène est
  masquée (`paused` : catalogue ou galaxie externe en plein écran).
- Au démontage, toute la scène est libérée (géométries, matériaux, textures).
- Textures : JPEG progressifs, 2K au chargement ; le 4K ne se charge qu'à la sélection (voir « Textures photoréalistes »). Les images Wikipédia des galaxies sont limitées à 1600 px.

## Tests et vérifications

| Commande | Rôle |
|----------|------|
| `npm test` | tests Jest (moteur avec renderer simulé, adaptateur, catalogue) |
| `npm run lint` | ESLint 9 (config Next) |
| `npm run build` puis `npx next start -p 3202` | serveur pour les deux outils suivants |
| `node scripts/visual/parity.mjs --capture scripts/visual/out/<nom> --port 3202` | captures des 16 scénarios en mode test (`?test=1` : aléatoire à graine fixe, horloge manuelle) |
| `node scripts/visual/parity.mjs --compare <dirA> <dirB>` | comparaison pixel (≤ 0,5 % de pixels différents) |
| `npm run bench -- --port 3202 --runs 3 --compare scripts/bench/out/reference.json` | temps d'affichage et mémoire retenue (après GC), tolérance +10 % |

Les scripts de parité et de bench simulent les API (`scripts/bench/fixtures.mjs`), aucun réseau
n'est nécessaire. Le hook `window.__SPACE_TEST__` n'existe qu'avec `?test=1`.
