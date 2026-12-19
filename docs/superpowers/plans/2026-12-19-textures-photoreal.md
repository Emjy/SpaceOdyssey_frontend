# Textures photoréalistes — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Planètes, lunes et exoplanètes d'aspect photographique en gros plan, sans ralentir le démarrage.

**Architecture:** Un script Python hors ligne prépare les cartes (Solar System Scope 8K → 4K, mosaïques USGS → 2K) dans `public/textures/`. Le moteur garde les matériaux Three standard (approche A) enrichis : cartes de relief, carte spéculaire, lumières de nuit et ombres d'anneaux injectées par `onBeforeCompile`, halo d'atmosphère en shader de Fresnel, couche de nuages. Les cartes 4K sont chargées à la sélection d'une planète via un chargeur injectable (`ctx.loadTexture`). Les exoplanètes passent à un bruit fractal 3D échantillonné sur la sphère.

**Tech Stack:** Three.js 0.184, Jest 29 + jsdom + jest-canvas-mock, Python 3 + Pillow (script de préparation seulement), Playwright (parité, bench).

**Spec:** `docs/superpowers/specs/2026-12-19-textures-photoreal-design.md`

## Global Constraints

- Moteur `engine/` en JS pur : ni React, ni appel réseau hors `public/`.
- Aucune texture 8K servie ; 4K au plus (planètes, Lune), 2K pour les autres lunes.
- Démarrage et mémoire : `npm run bench -- --port 3202 --runs 3 --compare scripts/bench/out/reference.json` ≤ +10 %.
- 4K jamais chargée si `maxTextureSize < 4096`.
- Parité : galaxie (01), catalogue (08), voisinage (12) sous 0,5 % ; scénarios planètes/lunes changent volontairement (vérification à l'œil).
- Crédit exact : « Textures : Solar System Scope (CC BY 4.0), NASA / USGS ».
- Commits en français, se terminant par les deux lignes d'attribution de la session.

## Review Focus

1. Changer de planète pendant qu'une 4K se charge (ou quitter le système) : la texture arrivée tard ne s'applique pas à la mauvaise planète ni à un monde libéré, et elle est libérée — test Task 3.
2. Une 4K qui échoue (404, réseau) : la 2K reste, pas d'exception, pas de nouvel essai en boucle — test Task 3.
3. Vue d'ensemble du système solaire : le côté nuit n'est pas noir (ambiance remontée loin des planètes) — test Task 2.
4. Couture des exoplanètes : la première et la dernière colonne de la texture se raccordent ; les pôles ne sont pas pincés — test Task 7.
5. Reconstruction du système solaire (`setData` avec de nouvelles planètes) : les cartes 4K déjà chargées ne fuient pas et la sélection courante est réappliquée — test Task 3.

---

### Task 1: Préparation des cartes et manifeste

**Files:**
- Create: `scripts/data/build-textures.py`, `engine/materials/textureManifest.js`, `public/textures/CREDITS.md`
- Create (générés) : `public/textures/planets/hd/{mercure,venus,terre,mars,jupiter,saturne}.jpg` (4096×2048), `public/textures/planets/terre_{nuit,nuages,speculaire,normale}.jpg`, `public/textures/planets/hd/saturne_anneaux.png`, `public/textures/moons/hd/lune.jpg` (4096×2048)
- Modify (régénérés en 2048×1024) : `public/textures/moons/{io,europe,ganymede,callisto,titan,encelade,rhea,dione,tethys,japet,triton,charon}.jpg`, `public/textures/planets/pluton.jpg`
- Test: `__tests__/engine/textureManifest.test.js`

**Interfaces:**
- Produces: `PLANET_TEXTURES: Record<planetName, { base: string, hd?: string, bump?: number, extras?: { night, clouds, specular, normal } }>` ; `MOON_HD: Record<moonId, string>` (seulement `lune`) ; `TEXTURE_CREDIT = 'Textures : Solar System Scope (CC BY 4.0), NASA / USGS'`.

- [ ] **Step 1: Write the failing test** `textureManifest.test.js` :
  - `test('chaque fichier du manifeste existe dans public/')` — parcourt `PLANET_TEXTURES` (base, hd, extras) et `MOON_HD`, `fs.existsSync(path.join('public', url))` vrai.
  - `test('hd seulement pour les planètes sources 8K')` — `Object.keys(PLANET_TEXTURES).filter(k => PLANET_TEXTURES[k].hd)` égale `['mercure','venus','terre','mars','jupiter','saturne']`.
  - `test('extras seulement pour la Terre')`.
  - `test('relief : mercure, mars, pluton ont bump > 0 ; géantes gazeuses non')`.
- [ ] **Step 2: Run** `npx jest __tests__/engine/textureManifest.test.js` — Expected: FAIL (module absent).
- [ ] **Step 3: Implement** le script `build-textures.py` (Pillow, `Image.MAX_IMAGE_PIXELS = None`, téléchargement dans un dossier de cache passé en argument, sortie JPEG qualité 85 progressif, PNG pour l'anneau) :
  - Solar System Scope `https://www.solarsystemscope.com/textures/download/` : `8k_mercury.jpg`, `4k_venus_atmosphere.jpg`, `8k_earth_daymap.jpg`, `8k_mars.jpg`, `8k_jupiter.jpg`, `8k_saturn.jpg` → hd 4096×2048 ; `8k_earth_nightmap.jpg`, `8k_earth_clouds.jpg` → 4096×2048 ; `8k_earth_specular_map.tif`, `8k_earth_normal_map.tif` → 2048×1024 ; `8k_saturn_ring_alpha.png` → largeur 4096 ; `8k_moon.jpg` → lune hd.
  - USGS `https://planetarymaps.usgs.gov/mosaic/` (redirige vers S3) → 2048×1024 : Europa_Voyager_GalileoSSI_global_mosaic_500m, Ganymede_Voyager_GalileoSSI_global_mosaic_1km, Callisto_Voyager_GalileoSSI_global_mosaic_1km, Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km, Titan_ISS_P19658_Mosaic_Global_4km, Enceladus_Cassini_mosaic_global_110m, Rhea_Cassini_Voyager_mosaic_global_417m, Dione_Cassini_Voyager_mosaic_global_154m, Tethys_Cassini_mosaic_global_293m, Iapetus_Cassini_Voyager_mosaic_global_783m, Triton_Voyager2_ClrMosaic_GlobalFill_600m, Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit, Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit (`.tif`). Une source qui échoue garde le fichier actuel et l'indique en sortie.
  - Puis le manifeste (`bump` : mercure 0.02, mars 0.015, pluton 0.01, venus 0) et `CREDITS.md` (source, licence et URL par fichier).
- [ ] **Step 4: Run** `python3 scripts/data/build-textures.py /tmp/<cache>` puis le test — Expected: PASS ; `du -sh public/textures` < 40 Mo.
- [ ] **Step 5: Commit** `feat(textures): cartes 4K des planètes et 2K des lunes (SSS, NASA/USGS)`.

### Task 2: Éclairage jour/nuit

**Files:**
- Modify: `engine/worlds/starLight.js`, `engine/SpaceEngine.js`
- Create: `engine/materials/nightSide.js`
- Test: `__tests__/engine/lighting.test.js`

**Interfaces:**
- Produces: `ambientForDistance(distance: number): number` (dans `starLight.js`) ; `withNightLights(material: THREE.MeshPhongMaterial): material` (dans `nightSide.js`) — l'`emissiveMap` n'éclaire que le côté nuit.

- [ ] **Step 1: Write the failing tests** :
  - `ambientForDistance(2)` = 0.35 ; `ambientForDistance(200)` = 1.2 ; monotone croissante entre 8 et 120 (lissage `smoothstep`).
  - `withNightLights(mat)` : appeler `mat.onBeforeCompile(shader)` avec `shader.fragmentShader` contenant `#include <lights_fragment_end>` → le code injecté contient `totalEmissiveRadiance *=` et `pointLights[ 0 ].position` ; `mat.customProgramCacheKey()` renvoie `'night-lights'`.
  - SpaceEngine : après un rendu caméra à distance 200 de la cible, `engine.ambient.intensity` ≈ 1.2 ; à distance 2, ≈ 0.35.
- [ ] **Step 2: Run** `npx jest __tests__/engine/lighting.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** : ambiance initiale 0.35 ; `this.ambient` gardé par SpaceEngine et mis à jour dans `renderFrame` à partir de `camera.position.distanceTo(controls.target)`. Facteur nuit dans le shader : `1.0 - smoothstep(-0.15, 0.2, dot(normal, normalize(pointLights[0].position + vViewPosition)))`.
- [ ] **Step 4: Run** `npm test` — Expected: tout vert.
- [ ] **Step 5: Commit** `feat(moteur): vrai côté nuit, ambiance selon la distance`.

### Task 3: Surfaces du système solaire et passage en 4K

**Files:**
- Modify: `engine/SpaceEngine.js` (ctx), `engine/worlds/SolarSystemWorld.js`
- Create: `engine/materials/planetSurface.js`
- Test: `__tests__/engine/planetSurface.test.js`

**Interfaces:**
- Consumes: `PLANET_TEXTURES` (Task 1), `withNightLights` (Task 2).
- Produces: `ctx.loadTexture(url, onLoad, onError)` (défaut : `THREE.TextureLoader`, couleur sRGB) ; `ctx.maxTextureSize` (`renderer.capabilities?.maxTextureSize ?? 4096`) ; `SolarSystemWorld.upgradeToHd(name)` ; `makeCloudLayer(radius, texture): THREE.Mesh` (rayon × 1.008, `alphaMap`, `depthWrite: false`) ; entrée planète `clouds` (Terre, après passage 4K).

- [ ] **Step 1: Write the failing tests** (chargeur factice qui enregistre les URL et rend la main au test) :
  - 2K chargées au build avec `bumpMap` = la même texture et `bumpScale` du manifeste pour mercure/mars/pluton.
  - `setSelection({ planet: 'terre' })` → charge `hd/terre.jpg`, `terre_nuit`, `terre_nuages`, `terre_speculaire`, `terre_normale` une seule fois ; re-sélection → aucune nouvelle requête ; à l'arrivée, `map` remplacée et l'ancienne 2K libérée (`dispose` appelé) ; la Terre a `specularMap`, `normalMap`, `emissiveMap` (nuit, via `withNightLights`) et un mesh de nuages qui tourne plus vite que la surface.
  - `maxTextureSize = 2048` → aucune requête 4K.
  - Focus 1 : texture 4K arrivée après `dispose()` ou après une reconstruction → libérée, non appliquée.
  - Focus 2 : `onError` → la 2K reste, re-sélection ne relance pas la requête.
  - Focus 5 : `setData` avec de nouvelles planètes alors que la Terre est en 4K et sélectionnée → les textures 4K de l'ancienne génération sont libérées et la 4K est redemandée pour la Terre.
- [ ] **Step 2: Run** `npx jest __tests__/engine/planetSurface.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** ; `setSelection` déclenche `upgradeToHd(selection.planet)` ; suivi par génération comme `loadTextures`.
- [ ] **Step 4: Run** `npm test` — Expected: tout vert.
- [ ] **Step 5: Commit** `feat(moteur): relief, océans, nuages et cartes 4K au zoom`.

### Task 4: Halo d'atmosphère

**Files:**
- Modify: `engine/materials/planetSurface.js`, `engine/config.js` (champ `atmosphere` de `PLANET_DATA`), `engine/worlds/SolarSystemWorld.js`, `engine/worlds/MoonSystem.js` (Titan)
- Test: `__tests__/engine/planetSurface.test.js`

**Interfaces:**
- Produces: `makeAtmosphereHalo(radius, { color, intensity }): THREE.Mesh` — `ShaderMaterial` additif, rayon × 1.025, uniforms `uColor`, `uIntensity`, `uSunPosition` (monde) ; `updateHalo(mesh, sunWorldPosition)`.
- Valeurs : terre `#6fa8ff` 1.0, venus `#ffd9a0` 0.8, mars `#ff9a6a` 0.35, jupiter `#ffe0b0` 0.25, saturne `#ffe8b0` 0.25, uranus `#a8f0ff` 0.35, neptune `#7090ff` 0.35 ; Titan `#e0a050` 0.9 ; mercure et pluton sans halo.

- [ ] **Step 1: Write the failing tests** : 7 planètes ont un halo (pas mercure ni pluton) avec la couleur du tableau ; `blending === THREE.AdditiveBlending`, `depthWrite === false` ; le halo n'est pas dans `getInteractiveObjects()` ; Titan a un halo, la Lune non ; `updateHalo` copie la position du soleil.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** : intensité `pow(1 - dot(N, V), 3)` multipliée par `smoothstep(-0.3, 0.4, dot(N, L))` pour éteindre le halo côté nuit.
- [ ] **Step 4: Run** `npm test` — Expected: tout vert.
- [ ] **Step 5: Commit** `feat(moteur): halo d'atmosphère au limbe`.

### Task 5: Ombres des anneaux de Saturne

**Files:**
- Create: `engine/materials/ringShadows.js`
- Modify: `engine/worlds/SolarSystemWorld.js`
- Test: `__tests__/engine/ringShadows.test.js`

**Interfaces:**
- Produces: `planetShadowOnRing(point, sun, center, radius): number` (0 = ombre, 1 = éclairé) ; `ringShadowOnPlanet(point, sun, ring: { center, normal, inner, outer, alphaAt(r) }): number` ; `patchRingShadow(material, uniforms)` et `patchPlanetShadow(material, uniforms)` (GLSL équivalent par `onBeforeCompile`) ; uniforms mis à jour dans `update`.

- [ ] **Step 1: Write the failing tests** :
  - Soleil en (100,0,0), planète en (0,0,0) rayon 1 : point d'anneau (-1.5,0,0) → 0 ; (1.5,0,0) → 1 ; (0,0,1.5) → 1.
  - Anneau plan y = 0, inner 1.2, outer 2.4, `alphaAt` = 0.8 ; soleil en (100,50,0) : point de planète sous l'anneau dont le rayon vers le soleil coupe le plan à r = 1.8 → 0.2 ; coupe à r = 3 → 1 ; rayon parallèle au plan → 1.
  - Les deux patchs injectent leur code et ont une `customProgramCacheKey` distincte.
- [ ] **Step 2: Run** `npx jest __tests__/engine/ringShadows.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** ; texture alpha de l'anneau 4K (Task 1) chargée au passage 4K de Saturne, la 2K au démarrage.
- [ ] **Step 4: Run** `npm test` — Expected: tout vert.
- [ ] **Step 5: Commit** `feat(moteur): ombres réciproques de Saturne et de ses anneaux`.

### Task 6: Lunes

**Files:**
- Modify: `engine/worlds/MoonSystem.js`, `engine/SpaceEngine.js` (passage de `ctx` à `MoonSystem`)
- Test: `__tests__/engine/worlds.test.js` (bloc MoonSystem)

**Interfaces:**
- Consumes: `MOON_HD` (Task 1), `ctx.loadTexture`, `ctx.maxTextureSize` (Task 3), `makeAtmosphereHalo` (Task 4).
- Produces: `new MoonSystem(ctx)` ; lunes avec `bumpMap` (même texture, `bumpScale` 0.01).

- [ ] **Step 1: Write the failing tests** : lune texturée → `bumpMap` présent ; sélection de `lune` → `moons/hd/lune.jpg` demandée une fois, appliquée, l'ancienne libérée seulement si elle n'est pas dans le cache partagé ; `maxTextureSize = 2048` → pas de requête.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — Expected: tout vert.
- [ ] **Step 5: Commit** `feat(moteur): relief des lunes et Lune en 4K`.

### Task 7: Surfaces des exoplanètes en bruit fractal

**Files:**
- Modify: `engine/materials/exoPlanetTexture.js`
- Create: `engine/utils/noise.js`
- Test: `__tests__/engine/exoPlanetTexture.test.js`

**Interfaces:**
- Produces: `fbm3(x, y, z, seed, octaves = 5): number` dans [0, 1], déterministe ; `renderExoSurface(visualType, baseColor, seed, width, height): Uint8ClampedArray` (RVBA) ; `makeExoPlanetTexture(visualType, baseColor, seed, size = 512)` garde sa signature et son cache, texture 512×256 équirectangulaire.
- Rendus par type : `gas-giant` bandes en latitude perturbées par le bruit ; `temperate` océans/continents (seuil 0.52) + calottes au-delà de |lat| > 70° ; `rocky` terrain + cratères doux ; `ice-world` blanc-bleu fissuré ; `lava-world` croûte sombre + veines lumineuses.

- [ ] **Step 1: Write the failing tests** : `fbm3` même entrée → même sortie, valeurs dans [0,1] sur 1 000 points ; `renderExoSurface` déterministe ; Focus 4 : écart moyen RVB entre colonne 0 et colonne `width-1` < 8, et écart-type de la ligne 0 < 6 ; les tests existants (cache, 5 types dessinent) restent verts.
- [ ] **Step 2: Run** `npx jest __tests__/engine/exoPlanetTexture.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** : bruit de valeur 3D (hachage entier + interpolation quintique), point de la sphère `(cos φ cos λ, sin φ, cos φ sin λ)` pour chaque pixel ; écrit par `putImageData`.
- [ ] **Step 4: Run** `npm test` — Expected: tout vert. Mesure : génération d'une texture < 60 ms (`console.time` jetable dans un test local, non committé).
- [ ] **Step 5: Commit** `feat(moteur): exoplanètes en bruit fractal sans couture`.

### Task 8: Océans vivants (demande utilisateur du 2026-12-19)

**Files:**
- Create: `engine/materials/oceanGlint.js`
- Modify: `engine/worlds/SolarSystemWorld.js`
- Test: `__tests__/engine/oceanGlint.test.js`

**Interfaces:**
- Consumes: carte spéculaire de la Terre (Task 3, blanc = océan).
- Produces: `withOceanGlint(material: THREE.MeshPhongMaterial, uniforms): material` (patch `onBeforeCompile` composable avec `withNightLights`) ; `makeOceanUniforms(): { uTime, uWaveScale, uWaveStrength }` ; `oceanFresnel(cosTheta: number): number` (référence JS, Schlick avec F0 = 0.02).

- [ ] **Step 1: Write the failing tests** : `oceanFresnel(1)` ≈ 0.02, `oceanFresnel(0)` = 1, décroissante ; le patch injecte une perturbation de normale masquée par `specularMap` (le code contient `specularStrength` et `uWaveScale`), un terme de Fresnel qui éclaircit le limbe des océans, et compose un `onBeforeCompile` existant (la clé contient `night-lights` et `ocean-glint`) ; `uTime` avance dans `update`.
- [ ] **Step 2: Run** `npx jest __tests__/engine/oceanGlint.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** : bruit de vagues procédural en GLSL (somme de 3 octaves de sinus/bruit sur la position objet, animé lentement par `uTime`) qui perturbe la normale **seulement sur l'eau** ; brillance abaissée (reflet large et fragmenté) ; Fresnel de Schlick ajouté à la lumière spéculaire et une légère teinte de ciel au limbe des océans. Appliqué à la Terre quand la carte spéculaire arrive.
- [ ] **Step 4: Run** `npm test` — Expected: tout vert ; capture visuelle de la Terre avec le Soleil de biais : reflet visible et fragmenté.
- [ ] **Step 5: Commit** `feat(moteur): reflet du soleil et vagues sur les océans`.

### Task 9: Vraies formes de Phobos et Deimos (demande utilisateur du 2026-12-19)

**Files:**
- Create: `scripts/data/build-shapes.py`, `engine/geometry/shapeModel.js`, `public/models/{phobos,deimos}.bin`, `public/textures/moons/{phobos,deimos}.jpg` (remplacés)
- Modify: `engine/worlds/MoonSystem.js`, `engine/config.js` (`SHAPE_MODELS`), `public/textures/CREDITS.md`
- Test: `__tests__/engine/shapeModel.test.js`

**Interfaces:**
- Produces: format `.bin` = en-tête `Uint32[2]` (nombre de sommets, nombre d'indices), puis `Float32[3n]` positions (km, repère du corps), `Float32[2n]` UV, `Uint16|Uint32` indices (Uint16 si n < 65536) ; `parseShapeModel(buffer: ArrayBuffer): THREE.BufferGeometry` (normales calculées, `boundingSphere`) ; `SHAPE_MODELS = { phobos: '/models/phobos.bin', deimos: '/models/deimos.bin' }`.
- Sources (NASA NAIF, données publiques) : `https://naif.jpl.nasa.gov/pub/naif/MEX/kernels/dsk/PHOBOS_K137_DLR_V01.OBJ` (DLR, Mars Express) et `DEIMOS_K005_THO_V02.OBJ` (Thomas, Viking). Textures : NASA 3D Resources (`Images and Textures/Mars - Phobos`, `Mars - Deimos`).

- [ ] **Step 1: Write the failing tests** : `parseShapeModel` d'un tétraèdre écrit dans un buffer → 4 sommets, 12 indices, UV présentes, normales calculées ; indices Uint32 quand n ≥ 65536 ; `MoonSystem` : pour `phobos`, la géométrie vient du chargeur de modèle injecté (`ctx.loadShape(url, onLoad, onError)`), mise à l'échelle pour que le rayon moyen égale le rayon affiché ; échec → la forme procédurale actuelle reste ; le modèle n'est chargé qu'une fois (cache partagé).
- [ ] **Step 2: Run** `npx jest __tests__/engine/shapeModel.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** le script (Python, `fast-simplification` depuis PyPI pour réduire Phobos à ~12 000 triangles ; Deimos gardé tel quel ; UV planétocentriques longitude/latitude avec duplication des sommets sur la couture), puis `parseShapeModel` et le branchement dans `MoonSystem`.
- [ ] **Step 4: Run** `npm test` — Expected: tout vert ; fichiers `.bin` < 400 Ko chacun ; capture visuelle de Phobos (cratère Stickney visible).
- [ ] **Step 5: Commit** `feat(moteur): formes réelles de Phobos et Deimos (modèles NAIF)`.

### Task 10: Crédit, vérification finale, documentation

**Files:**
- Modify: `components/HomePage.js` (+ son module CSS), `ARCHITECTURE.md`
- Test: `__tests__/components/HomePage.test.js` (ou le test existant de la page)

**Interfaces:**
- Consumes: `TEXTURE_CREDIT` (Task 1).

- [ ] **Step 1: Write the failing test** : en vue du système solaire, le texte exact « Textures : Solar System Scope (CC BY 4.0), NASA / USGS » est affiché sous le panneau d'informations ; absent dans la vue galaxie.
- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement**, puis `npm test` vert.
- [ ] **Step 4:** `npm run build` ; parité : capturer la branche, comparer à `scripts/visual/out/reference-voisinage` — Expected: 01, 08, 12 < 0,5 % ; 02–07, 09–11 changent : vérifier à l'œil (côté nuit, halo, nuages en 03, anneaux en vue d'ensemble), puis enregistrer les nouvelles références.
- [ ] **Step 5:** `npm run bench -- --port 3202 --runs 3 --compare scripts/bench/out/reference.json` — Expected: ≤ +10 %.
- [ ] **Step 6:** `ARCHITECTURE.md` : section textures (sources, licences, script, 2K → 4K, `ctx.loadTexture`), `npm test` vert, commit `docs: architecture des textures photoréalistes`, push.
