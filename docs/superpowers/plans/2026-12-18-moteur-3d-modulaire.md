# Moteur 3D modulaire — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer `components/SolarSystemScene.js` (3 845 lignes) par un moteur Three.js en JS pur (`engine/`) piloté par un adaptateur React mince, et découper `CatalogView.js`, sans aucun changement visible ni régression de performance.

**Architecture:** `SpaceEngine` possède renderer, caméra, boucle et des *worlds* (galaxie, système solaire, lunes, exo-système) au contrat commun `build/update/getInteractiveObjects/dispose`. L'adaptateur `components/SpaceScene.js` traduit props → `setData`/`setView`/commandes et événements → callbacks existants. Le moteur est construit à côté de l'ancien composant (tâches 4-7) puis branché d'un coup (tâche 8) : l'app fonctionne à chaque commit.

**Tech Stack:** Next.js 16, React 19, Three.js 0.184, Jest 29 + jsdom + jest-canvas-mock, ESLint 9 (flat), Playwright (préinstallé) + pixelmatch.

**Spec:** `docs/superpowers/specs/2026-12-18-moteur-3d-modulaire-design.md`

## Global Constraints

- Parité totale : même rendu, mêmes interactions ; aucune nouvelle fonctionnalité.
- Perf : temps d'affichage et mémoire **pas plus de 10 % moins bons** que la référence (moyenne de 3 passages).
- Chaque commit : `npm run lint`, `npm test`, `npm run build` passent ; l'app fonctionne.
- Le moteur (`engine/**`) n'importe ni React ni `lib/solarApi` et ne fait aucun appel réseau.
- Aucun composant React ne manipule Three.js, sauf `components/catalog/StarCanvas.js` (exception actée).
- Fichiers < 400 lignes visés, aucun > 600 (hors `data/`).
- Pas de TypeScript ; JSDoc sur l'API publique de `SpaceEngine`.
- Gestionnaire de paquets : **npm uniquement** (`yarn.lock` supprimé, plus besoin de `--legacy-peer-deps`).
- Hook de test `window.__SPACE_TEST__` actif **uniquement** avec `?test=1`.
- Messages de commit en français, terminés par les lignes d'attribution de la session.

## Review Focus

1. **Données arrivant après le montage** (exoplanètes/galaxies vides puis remplies) : les marqueurs d'étoiles apparaissent, rien n'est reconstruit en double. → test dans la tâche 5 (`setData incrémental`).
2. **Changement de système pendant une transition galaxie → système** : la transition est annulée, un seul exo-système existe ensuite. → test dans la tâche 7.
3. **Double montage (React StrictMode) / démontage pendant le chargement des textures** : un seul canvas dans le conteneur, aucune erreur. → test dans la tâche 8.
4. **Conteneur de taille nulle** (scène masquée, redimensionnement) : aspect de caméra fini, pas de `NaN`. → test dans la tâche 5.
5. **API des planètes en échec** (`planets = []`) : le système solaire se construit avec les valeurs par défaut sans exception. → test dans la tâche 6.

---

## Structure des fichiers

```
engine/
  SpaceEngine.js            façade publique
  config.js                 constantes (lignes 10-66 de SolarSystemScene.js)
  core/events.js            Emitter
  core/RenderLoop.js        boucle à FPS adaptatif
  core/createRenderer.js    WebGLRenderer + resize
  camera/CameraRig.js       distances, suivi, zoom curseur/pinch, vues prédéfinies
  camera/GalaxyTransition.js approche galaxie → système, intro système solaire
  input/PointerInput.js     survol / clic / drag galaxie
  worlds/GalaxyWorld.js  worlds/SolarSystemWorld.js  worlds/MoonSystem.js  worlds/ExoSystemWorld.js
  materials/starShader.js   materials/exoPlanetTexture.js   materials/planetLayers.js (atmosphère, nuages, anneaux)
  materials/sprites.js      (anneau de sélection, sprite d'étoile, disque doux, bande lumineuse, vignette galaxie)
  geometry/primitives.js    (makeSphere, makeTrailArc, makeDashedCircle)
  geometry/moonShape.js     (étirement + déformation + couleur des lunes)
  geometry/boiling.js       (surface « bouillonnante » du Soleil)
  scale/compressedScale.js  scale/screenFraction.js
  utils/random.js           utils/dispose.js
lib/testMode.js             hook ?test=1 (graine + horloge)
lib/bodies.js               parseBodyDimensions, getMoonStretch (partagé moteur + catalogue)
components/SpaceScene.js    adaptateur React
components/catalog/         CatalogView découpé + StarCanvas déplacé
hooks/useMoonBodies.js      chargement des lunes
scripts/bench/              fixtures + perf.mjs
scripts/visual/parity.mjs   captures + comparaison
__tests__/                  tests Jest (miroir de l'arborescence)
```

---

### Task 1: Outillage (npm, Jest, ESLint)

**Files:**
- Modify: `package.json`, `jest.config.js`
- Create: `eslint.config.mjs`, `jest.setup.js`, `__tests__/smoke.test.js`
- Delete: `yarn.lock`

**Interfaces:**
- Produces: scripts `npm test`, `npm run lint`, `npm run build` ; environnement Jest jsdom avec canvas simulé (`jest-canvas-mock`), utilisé par toutes les tâches suivantes.

- [ ] **Step 1: Mettre à jour les dépendances de dev** : `@testing-library/react@^16`, `@testing-library/dom`, `@testing-library/jest-dom@^6`, `jest@^29`, `jest-environment-jsdom@^29`, `jest-canvas-mock`, `pixelmatch`, `pngjs`, `eslint@^9`, `eslint-config-next@^16`. Supprimer `yarn.lock`, régénérer `package-lock.json` avec `npm install` (sans `--legacy-peer-deps`).
- [ ] **Step 2: Scripts** : `"lint": "eslint ."`, `"test": "jest"`, `"test:visual": "node scripts/visual/parity.mjs"`, `"bench": "node scripts/bench/perf.mjs"`. `jest.setup.js` importe `jest-canvas-mock` et `@testing-library/jest-dom` ; `jest.config.js` le référence (`setupFiles` pour jest-canvas-mock, `setupFilesAfterEnv` pour jest-dom) et ignore `scripts/`.
- [ ] **Step 3: `eslint.config.mjs`** en config flat avec `eslint-config-next` (core-web-vitals), ignorer `.next/`, `public/`, `scripts/visual/out/`.
- [ ] **Step 4: Test de fumée** `__tests__/smoke.test.js` :

```js
test('jsdom fournit un contexte canvas 2D', () => {
  const ctx = document.createElement('canvas').getContext('2d');
  expect(ctx).not.toBeNull();
});
```

- [ ] **Step 5: Vérifier** : `npm ci && npm test && npm run lint && npm run build` → tout passe. Corriger les erreurs de lint existantes uniquement si elles bloquent (sinon désactiver la règle concernée avec un commentaire en tête de `eslint.config.mjs` et une note pour plus tard).
- [ ] **Step 6: Commit** `chore: outillage npm, Jest (React 19) et ESLint 9`

---

### Task 2: Mode test, banc de perf et parité visuelle de référence

**Files:**
- Create: `lib/testMode.js`, `__tests__/lib/testMode.test.js`, `scripts/bench/fixtures.mjs`, `scripts/bench/perf.mjs`, `scripts/visual/parity.mjs`, `scripts/visual/scenarios.mjs`
- Modify: `components/SolarSystemScene.js` (remplacer `Math.random()` → `random()`, `performance.now()` → `now()` ; ~64 occurrences)
- Modify: `.gitignore` (ajouter `scripts/visual/out/`, `scripts/bench/out/`)

**Interfaces:**
- Produces: `lib/testMode.js` → `isTestMode(): boolean`, `random(): number` (dans [0,1)), `now(): number`, `advanceClock(ms: number): void`. Hors mode test : `random = Math.random`, `now = performance.now`. En mode test : mulberry32 graine `1234`, horloge manuelle partant de `0`, exposée via `window.__SPACE_TEST__ = { advanceClock, ready: boolean }`.
- Produces: `scripts/bench/fixtures.mjs` → `writeFixtures(outDir)` écrit `planets.json`, `asteroids.json`, `exo.json` (400 systèmes, graine 42) — reprendre le générateur utilisé pour la branche perf.
- Produces: `node scripts/visual/parity.mjs --capture <dir> --port <p>` et `--compare <dirA> <dirB>` (pixelmatch, seuil 0.1, échec si > 0,5 % de pixels différents par capture).

- [ ] **Step 1: Test** `testMode.test.js` : sans `?test=1`, `random` est `Math.random` ; avec `window.history.pushState({}, '', '/?test=1')` puis `jest.isolateModules`, deux imports successifs donnent la même suite de 5 valeurs `random()` ; `now()` vaut `0` puis `16` après `advanceClock(16)`.
- [ ] **Step 2:** lancer `npx jest __tests__/lib/testMode.test.js` → FAIL (module absent).
- [ ] **Step 3: Implémenter** `lib/testMode.js`. En mode test, la boucle `requestAnimationFrame` continue mais `now()` n'avance que via `advanceClock`.
- [ ] **Step 4:** test → PASS.
- [ ] **Step 5: Brancher** `random`/`now` dans `SolarSystemScene.js` (les `Date.now()` éventuels aussi). Le paramètre `now` du callback rAF de la boucle est remplacé par `now()`.
- [ ] **Step 6: Scénarios** (`scenarios.mjs`), chacun = actions UI + `advanceClock` fixe + capture : `01-voie-lactee`, `02-systeme-solaire` (menu → Soleil), `03-focus-terre`, `04-focus-lune`, `05-exo-HOST-0003`, `06-exoplanete-HOST-0003-b`, `07-retour-solaire`, `08-catalogue`, `09-vue-dessus` (touche/bouton), `10-vue-cote`, `11-reset` (touche R). Les routes `/api/*` sont simulées avec les fixtures, tout autre hôte est bloqué.
- [ ] **Step 7: Capturer la référence** : `npm run build && npx next start -p 3201 &` puis `node scripts/visual/parity.mjs --capture scripts/visual/out/reference --port 3201` ; relancer une deuxième capture dans `out/reference-2` et `--compare` les deux → 0 différence (déterminisme prouvé). Si différence : rendre déterministe ce qui varie avant de continuer.
- [ ] **Step 8: Référence perf** : `npm run bench -- --port 3201 --runs 3 --out scripts/bench/out/reference.json` (mesures : `tCanvasMs`, `heapMB`).
- [ ] **Step 9: Commit** `test: mode test déterministe, banc de perf et parité visuelle`

---

### Task 3: Extraction des modules purs + suppression du code mort

**Files:**
- Create: `engine/config.js`, `engine/utils/random.js`, `engine/utils/dispose.js`, `engine/scale/compressedScale.js`, `engine/scale/screenFraction.js`, `engine/geometry/primitives.js`, `engine/geometry/moonShape.js`, `engine/geometry/boiling.js`, `engine/materials/starShader.js`, `engine/materials/exoPlanetTexture.js`, `engine/materials/planetLayers.js`, `engine/materials/sprites.js`, `lib/bodies.js`
- Tests: `__tests__/engine/scale.test.js`, `__tests__/engine/moonShape.test.js`, `__tests__/engine/exoPlanetTexture.test.js`, `__tests__/engine/dispose.test.js`, `__tests__/lib/bodies.test.js`
- Modify: `components/SolarSystemScene.js`, `components/StarCanvas.js`, `components/CatalogView.js`

**Interfaces:**
- Produces (signatures reprises à l'identique de `SolarSystemScene.js`, déplacées) :
  - `config.js` : toutes les constantes lignes 12-66 sauf `USE_3D_GALAXY` (supprimée), + `PLANET_DATA`, `MOON_TEXTURE_BASE`.
  - `utils/random.js` : `mulberry32(seed) → () => number`, `hashString(str) → number` (remplace `_mulberry32`, `_hashStr`, `hashStr`, `_rng32` du catalogue).
  - `utils/dispose.js` : `disposeObject3D(root)`.
  - `scale/compressedScale.js` : `getCompressedPlanetRadius(name, planets)`, `getCompressedPlanetSpeed(name, planets)`, `getCompressedMoonRadius(a, min, max)`, `getCompressedMoonSpeed(period, min, max)`, `getOrbitalInclination(body, fallback)`.
  - `scale/screenFraction.js` : `getDistanceForScreenFraction(radius, camera, fraction)`, `getObjectRenderRadius(mesh)`.
  - `geometry/primitives.js` : `makeSphere(radius, color, emissive, segments?)`, `makeTrailArc(radius, color?, opacity?, reversed?)`, `makeDashedCircle(radius, color, opacity)` (dédoublonne les deux copies de la zone habitable).
  - `geometry/moonShape.js` : `makeMoonMesh(moonId, moonBody, radius, color, emissive, segments?)`, `getMoonColor(moonBody)`.
  - `geometry/boiling.js` : `primeBoilingMesh(mesh, amplitude?)`, `updateBoilingMesh(mesh, timeMs)`.
  - `materials/starShader.js` : `makeStarShaderMaterial(hexColor, hexEmissive, activity, radius)` — **une seule copie**, utilisée par la scène et `StarCanvas.js`.
  - `materials/exoPlanetTexture.js` : `drawExoPlanet(ctx, visualType, baseColor, seed, size)` (le dessin 2D) et `makeExoPlanetTexture(visualType, baseColor, seed, size?) → THREE.CanvasTexture` (cache). `CatalogView` utilise `drawExoPlanet` : **une seule copie** de l'algorithme. Si les deux versions actuelles diffèrent, garder celle de la scène et vérifier visuellement le catalogue (scénario 08).
  - `materials/planetLayers.js` : `makePlanetAtmosphere(radius, hexColor)`, `makePlanetClouds(radius, seed, size?)`, `makePlanetRings(radius, rings)`.
  - `materials/sprites.js` : `makeStarSpriteTexture()`, `makeSelectionRingTexture()`, `makeSoftDiscTexture(opts)`, `makeGlowBandTexture(opts)`, `makeExternalGalaxyVignette(aspect?)`, `computeGalaxyPlaneSize(camera)`.
  - `lib/bodies.js` : `parseBodyDimensions(dimension) → [x,y,z]|null`, `getMoonStretch(body) → {x,y,z}` (dédoublonne scène + catalogue).

- [ ] **Step 1: Tests** (valeurs à calculer avec le code actuel avant déplacement et figées dans les tests) :
  - `scale.test.js` : `getCompressedPlanetRadius('mercure', fixturePlanets)` = `10` (= `PLANET_ORBIT_MIN`) ; `'neptune'` ≤ `58` ; ordre croissant des 9 planètes ; `getDistanceForScreenFraction(1, cameraFov50, 0.5)` = valeur figée.
  - `moonShape.test.js` : même `moonId` → mêmes positions de sommets (déterminisme) ; `getMoonStretch({ dimension: '27x22x18' })` normalisé (max = 1).
  - `exoPlanetTexture.test.js` : deux appels identiques → même objet (cache) ; `drawExoPlanet` appelle `ctx.fillRect`/`arc` (jest-canvas-mock `__getEvents()` non vide) pour chaque `visualType` de `['gas-giant','lava-world','ice-world','temperate','rocky']`.
  - `dispose.test.js` : un groupe avec 2 meshes partageant une géométrie + une texture `userData.shared` → géométrie disposée une fois, texture partagée non disposée.
  - `bodies.test.js` : `parseBodyDimensions('27x22x18')` → `[27,22,18]`, `parseBodyDimensions(null)` → `null`.
- [ ] **Step 2:** `npx jest __tests__/engine __tests__/lib/bodies.test.js` → FAIL.
- [ ] **Step 3: Déplacer** les fonctions vers leurs modules (copier-coller, adapter les imports) ; `SolarSystemScene.js`, `StarCanvas.js`, `CatalogView.js` importent les modules.
- [ ] **Step 4: Supprimer le code mort** dans `SolarSystemScene.js` : la branche `if (USE_3D_GALAXY)` (lignes ~1996-2400) et toute fonction/constante qui n'y servait qu'elle ; remplacer les conditions `!USE_3D_GALAXY` par `true` puis simplifier ; supprimer les props `viewMode`, `catalogSort` et le bloc de tri catalogue de la boucle (`isCatalog`, `catalogOrder`).
- [ ] **Step 5: Vérifier** : `npm test && npm run lint && npm run build` → PASS ; `node scripts/visual/parity.mjs --capture scripts/visual/out/t3 --port 3201` (après rebuild + restart) puis `--compare out/reference out/t3` → PASS.
- [ ] **Step 6: Commit** `refactor: extraire les modules purs du moteur et supprimer le code mort`

---

### Task 4: Noyau du moteur (événements, boucle, renderer)

**Files:**
- Create: `engine/core/events.js`, `engine/core/RenderLoop.js`, `engine/core/createRenderer.js`
- Tests: `__tests__/engine/core.test.js`

**Interfaces:**
- Produces:
  - `class Emitter { on(type, fn) → () => void ; off(type, fn) ; emit(type, payload) }`
  - `class RenderLoop { constructor({ onFrame, scheduler = { request: requestAnimationFrame, cancel: cancelAnimationFrame }, now = lib/testMode.now, idleFps = 36 }) ; start() ; stop() ; setPaused(bool) ; setHidden(bool) ; boost(ms = INTERACTION_BOOST_MS) ; setIdleFps(fps) }` — `onFrame({ now, deltaMs, deltaFrames, damp })` avec `damp(base) = 1 - (1 - base) ** deltaFrames`, `deltaMs` plafonné à 100 ; 60 FPS pendant un boost, `idleFps` sinon ; aucun appel à `onFrame` en pause ou onglet caché.
  - `createRenderer(container) → { renderer, resize(): {width, height}, dispose() }` — `antialias: true`, `pixelRatio = min(devicePixelRatio, 2)`, fond noir ; `resize` utilise `max(1, clientWidth/Height)`.

- [ ] **Step 1: Tests** (`scheduler` et `now` factices) :
  - `Emitter` : `on` retourne une fonction de désabonnement effective ; `emit` sans abonné ne lève pas.
  - `RenderLoop` : à `idleFps = 30`, 6 ticks de 16,7 ms → `onFrame` appelé 3 fois ; après `boost(900)`, chaque tick appelle `onFrame` ; `setPaused(true)` → 0 appel ; `deltaMs` d'un tick après 5 s de pause ≤ 100.
  - `createRenderer` avec un conteneur 0×0 → `resize()` renvoie `{ width: 1, height: 1 }` (Review Focus 4). Le `WebGLRenderer` est simulé via `jest.mock('three', …)` partiel.
- [ ] **Step 2:** FAIL. **Step 3:** implémenter. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(engine): noyau événements, boucle de rendu et renderer`

---

### Task 5: SpaceEngine (façade) et GalaxyWorld

**Files:**
- Create: `engine/SpaceEngine.js`, `engine/worlds/GalaxyWorld.js`
- Tests: `__tests__/engine/SpaceEngine.test.js`, `__tests__/engine/GalaxyWorld.test.js`

**Interfaces:**
- Consumes: Task 3 (modules purs), Task 4 (`Emitter`, `RenderLoop`, `createRenderer`).
- Produces:
  - Contrat commun des worlds : `build()`, `update(frame)`, `getInteractiveObjects() → Object3D[]`, `setVisible(bool)`, `dispose()` ; constructeur `(ctx)` avec `ctx = { scene, camera, sharedTextures: { selectionRing, starSprite } }`.
  - `class GalaxyWorld` : `addStarMarkers(systems)` (idempotent par `system.id`, géométrie partagée), `getStarMarker(systemId)` (`'solar'` = Soleil), `setSelection({ selectedMilkyWay, externalGalaxy, galaxies })` (logique de l'effet lignes ~1299-1346 : image externe, visibilité annotations/vignette/étoiles), `spinBy(deltaX)` (drag), `update(frame)` (rotation, étoiles flottantes, étoiles qui s'échappent, pulsations).
  - `class SpaceEngine` (JSDoc) : `constructor(container, { rendererFactory = createRenderer } = {})`, `on/off`, `setData({ planets, asteroids, starSystems, galaxies })`, `setMoons({ hostPlanet, moons, count })`, `setView({ system, selection, externalGalaxy, showHabitableZone, paused })`, `resetView()`, `topView()`, `sideView()`, `focusStar()`, `dispose()`. À cette tâche, seuls `setData` (marqueurs), `setView({ paused })` et `dispose` sont réels ; le reste est branché aux tâches 6-7.
  - Événements : `'select'` `{ type: 'planet'|'moon'|'asteroid'|'star'|'galaxy-star', id, systemId, parentId? }`, `'proximityPlanet'` `(id|null)`, `'overlay'` `(opacity 0-1)`, `'tooltip'` `({ text, x, y } | null)`.

- [ ] **Step 1: Tests** (`rendererFactory` factice : `{ renderer: { domElement: canvas, render: jest.fn(), setSize(){}, dispose: jest.fn() }, resize: () => ({ width: 800, height: 600 }), dispose: jest.fn() }`) :
  - `setData({ starSystems: [] })` puis `setData({ starSystems: fixtures400 })` → 400 marqueurs + le Soleil ; rappeler `setData` avec les mêmes systèmes → toujours 400 (Review Focus 1).
  - `dispose()` → `renderer.dispose` appelé, canvas retiré du conteneur, `scene.children.length === 0`.
  - `setView({ paused: true })` → `RenderLoop` en pause (aucun `render` après 3 ticks).
- [ ] **Step 2:** FAIL. **Step 3:** implémenter en déplaçant le code galaxie du gros `useEffect` (construction de l'image, annotations, vignette, étoiles flottantes, `escStars`, marqueurs) et sa partie de boucle. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(engine): façade SpaceEngine et monde galaxie`

---

### Task 6: SolarSystemWorld, MoonSystem, ExoSystemWorld

**Files:**
- Create: `engine/worlds/SolarSystemWorld.js`, `engine/worlds/MoonSystem.js`, `engine/worlds/ExoSystemWorld.js`
- Modify: `engine/SpaceEngine.js`
- Tests: `__tests__/engine/worlds.test.js`

**Interfaces:**
- Consumes: Task 5 (contrat des worlds, `SpaceEngine`).
- Produces:
  - `SolarSystemWorld` : `setData({ planets, asteroids })`, `getPlanetEntry(id) → { orbitGroup, group, mesh, arc, ring, proxy, hoverSprite, angle, r, speed }`, `getStar()`, `setShowHabitableZone(bool)`, `setSelection({ planet, moon, asteroid })` (opacités), `findNearestPlanet(cameraPosition) → { id, distanceToSurface }`.
  - `MoonSystem` : `setMoons({ hostEntry, hostBody, moons, count, selectedMoon })` (logique de l'effet « Lunes », lignes ~3636-3760), `getMoonEntry(id)`, `getInteractiveObjects()`, `dispose()`.
  - `ExoSystemWorld` : `constructor(ctx, system)` construit le système (code de `buildExtraSystem`), `getPlanetEntry(name)`, `getStar()`, `setShowHabitableZone(bool)`, `setSelection(planetName|null)`.
  - `SpaceEngine.setView({ system })` : un seul `ExoSystemWorld` vivant ; changer de système dispose le précédent (remplace `ensureExtraSystem`). Le moteur émet `'proximityPlanet'` quand la planète la plus proche (≤ 10 unités) change.

- [ ] **Step 1: Tests** :
  - `setData({ planets: [], asteroids: [] })` → construit 9 planètes avec rayons par défaut, aucune exception (Review Focus 5).
  - `setView({ system: 'exo_host_0001' })` puis `'exo_host_0002'` → un seul `ExoSystemWorld` dans la scène, `disposeObject3D` appelé sur le premier.
  - `setMoons({ hostPlanet: 'terre', moons: [{ id: 'lune', meanRadius: 1737, semimajorAxis: 384400, sideralOrbit: 27.3 }], count: 1 })` → 1 lune ; rappel avec `hostPlanet: null` → 0 lune, géométries disposées.
  - Caméra placée à 5 unités de la Terre → un événement `'proximityPlanet'` `'terre'`, un seul même si 3 frames passent.
- [ ] **Step 2:** FAIL. **Step 3:** implémenter en déplaçant le code (construction + parties de boucle). **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(engine): mondes système solaire, lunes et exo-système`

---

### Task 7: Caméra, transitions et entrées

**Files:**
- Create: `engine/camera/CameraRig.js`, `engine/camera/GalaxyTransition.js`, `engine/input/PointerInput.js`
- Modify: `engine/SpaceEngine.js`
- Tests: `__tests__/engine/camera.test.js`, `__tests__/engine/input.test.js`

**Interfaces:**
- Consumes: Tasks 5-6.
- Produces:
  - `CameraRig` : `constructor(camera, controls)`, `setDistances({ target?, min? })`, `focusOn(object3D, { screenFraction = 0.3, minFraction = 0.5 })`, `followTarget(worldPosition, smoothing)`, `preset('solar-default'|'top'|'side'|'galaxy'|'reset')` (positions des effets `resetViewNonce`, `topDownNonce`, `sideViewNonce`, `focusCameraOnGalaxy`), `zoomAt(ndcX, ndcY, deltaY, mode)` et `pinch(scale)` (logique `onWheel`/`onTouch*`, bornes `MAX_DIST_SOLAR = 180`, `MAX_DIST_GALAXY = 360`, `MIN_DIST_GALAXY = 75`), `update(frame)`.
  - `GalaxyTransition` : `phase: 'idle'|'galaxy-approach'|'await-solar-system'|'solar-arrival'`, `startApproach(starMarker, systemId)`, `cancel()`, `update(frame) → { overlay: number|null, done: systemId|null }` (logique lignes ~3257-3345).
  - `PointerInput` : `constructor(element, { getObjects, camera, onHover, onClick, onGalaxyDrag })`, `dispose()` ; clic = pointerdown/up sans déplacement > 4 px (reprendre le seuil actuel) ; `onClick(hit.object.userData)`.
  - `SpaceEngine` : `setView` déclenche focus/transitions selon le diff d'état ; `'select'` émis depuis `onClick` (mapping actuel : `galaxy-star` → approche puis `select`, `star`, `planet`, `asteroid`, `moon`) ; `'tooltip'` pour le Soleil/les étoiles ; `'overlay'` pendant les transitions.

- [ ] **Step 1: Tests** :
  - `preset('top')` → caméra en `(0, 110, 0)`, `up = (0,0,-1)` ; `preset('side')` → `(0, 4, 90)`.
  - `zoomAt` en mode galaxie ne descend jamais sous 75 ni au-dessus de 360.
  - Transition : `startApproach(marker, 'exo_a')`, 10 frames, puis `setView({ system: 'exo_b' })` → `phase === 'idle'`, un seul exo-système (`exo_b`) existe (Review Focus 2).
  - `PointerInput` : pointerdown/pointerup au même point sur un mesh simulé → `onClick` avec ses `userData` ; déplacement de 20 px → pas de clic.
- [ ] **Step 2:** FAIL. **Step 3:** implémenter en déplaçant le code. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(engine): caméra, transitions galaxie et entrées pointeur`

---

### Task 8: Adaptateur React et bascule

**Files:**
- Create: `components/SpaceScene.js`, `hooks/useMoonBodies.js`
- Tests: `__tests__/components/SpaceScene.test.js`
- Modify: `components/HomePage.js` (import dynamique de `SpaceScene` au lieu de `SolarSystemScene`)
- Delete: `components/SolarSystemScene.js`

**Interfaces:**
- Consumes: API complète de `SpaceEngine` (tâches 5-7).
- Produces:
  - `SpaceScene` : **mêmes props** que `SolarSystemScene` aujourd'hui (moins `viewMode`/`catalogSort`) ; crée le moteur dans un `useEffect` de montage, appelle `setData`/`setView`/`setMoons` dans des effets, transforme chaque nonce > 0 en commande (`resetViewNonce` → `resetView()`, `topDownNonce` → `topView()`, `sideViewNonce` → `sideView()`, `focusStarNonce` → `focusStar()`) ; `'select'` → `focusPlanet(id, systemId)` / `focusMoon(id, parentId)` / `focusAsteroid(id)` / `focusStarSystem(systemId)` ; `'overlay'` et `'tooltip'` → styles des deux `div` via refs (même JSX/CSS qu'aujourd'hui, sans re-render React par frame).
  - `useMoonBodies({ hostPlanet, selectedPlanet, planets, moons, nbMoons }) → moonBodies[]` : la récupération `fetchBody` aujourd'hui dans la scène.

- [ ] **Step 1: Test** `SpaceScene.test.js` (moteur simulé par `jest.mock('../engine/SpaceEngine')`) : rendu en `<React.StrictMode>` → après démontage du premier montage, une seule instance vivante et `dispose` appelé sur l'autre (Review Focus 3) ; incrémenter `topDownNonce` → `topView` appelé une fois ; un `'select'` `{ type: 'planet', id: 'mars', systemId: 'solar' }` → `focusPlanet('mars', 'solar')`.
- [ ] **Step 2:** FAIL. **Step 3:** implémenter, brancher `HomePage`, supprimer `SolarSystemScene.js`. **Step 4:** PASS.
- [ ] **Step 5: Parité** : rebuild, `next start -p 3202`, `parity.mjs --capture out/t8 --port 3202`, `--compare out/reference out/t8` → PASS (11 scénarios).
- [ ] **Step 6: Perf** : `npm run bench -- --port 3202 --runs 3 --compare scripts/bench/out/reference.json` → `tCanvasMs` et `heapMB` ≤ référence × 1,10.
- [ ] **Step 7: Commit** `refactor: brancher le moteur via l'adaptateur SpaceScene et retirer l'ancien composant`

---

### Task 9: Découpage de CatalogView

**Files:**
- Create: `components/catalog/CatalogView.js` (orchestration, état, niveaux), `components/catalog/CarouselRow.js`, `components/catalog/BodyVisual.js` (avec `ExoPlanetSphere`, `RingCanvas`), `components/catalog/GalaxyVisual.js`, `components/catalog/visuals.js` (`getBodyVisual`, couleurs, `getSpectralClass`, tons des lunes), `components/catalog/scale.js` (échelles comparatives, `getNiceScaleKm`, formats galaxie)
- Move: `components/StarCanvas.js` → `components/catalog/StarCanvas.js`
- Delete: `components/CatalogView.js`
- Modify: `components/HomePage.js` (import)
- Tests: `__tests__/components/catalog.test.js`

**Interfaces:**
- Produces: `CatalogView` garde exactement les props actuelles (`allExtraSystems`, `galaxies`, `infos`, `solarPlanets`, `moons`, `selectedMilkyWay`, `selectedPlanet`, `selectedMoon`, `focus*`).

- [ ] **Step 1: Tests** : `getNiceScaleKm(12345)` → valeur figée (calculée avant déplacement) ; `formatGalaxyDistance({ distanceMly: 2.537 })` → chaîne figée ; rendu de `CatalogView` avec fixtures (StarCanvas simulé) → affiche le nom du premier système.
- [ ] **Step 2:** FAIL. **Step 3:** déplacer (copier-coller + imports). **Step 4:** PASS.
- [ ] **Step 5: Parité** scénario `08-catalogue` → PASS.
- [ ] **Step 6: Commit** `refactor: découper la vue catalogue en composants`

---

### Task 10: Vérification finale et documentation

**Files:**
- Modify: `ARCHITECTURE.md` (section moteur : arborescence, API, contrat des worlds, règles de perf, comment lancer tests/parité/bench)

- [ ] **Step 1:** `wc -l engine/**/*.js components/**/*.js` → aucun fichier > 600 lignes (hors `data/`) ; `grep -rn "from 'react'" engine/` → vide ; `grep -rn "three" components/ --include=*.js -l` → uniquement `components/catalog/StarCanvas.js`.
- [ ] **Step 2:** `npm ci && npm run lint && npm test && npm run build` → PASS.
- [ ] **Step 3:** parité complète (11 scénarios) + bench → PASS.
- [ ] **Step 4:** Mettre à jour `ARCHITECTURE.md`.
- [ ] **Step 5: Commit** `docs: architecture du moteur 3D` puis `git push`.
- [ ] **Step 6:** Vérifier la prévisualisation Vercel de la branche (état READY).
