# Galaxie complète et navigable — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer la photo de la Voie lactée par une galaxie simulée (exemple validé) dans un seul espace continu à 1 unité = 1 al, où l'on zoome de la galaxie entière jusqu'au voisinage du Soleil, avec tous les systèmes d'exoplanètes cliquables.

**Architecture:** Un monde `MilkyWayWorld` (origine au Soleil, repère galactique direct) remplace la partie Voie lactée de `GalaxyWorld` ; il réunit les couches de la galaxie (modèle pur `milkyWayModel.js`, textures précalculées, nuages d'étoiles générés par tranches), les marqueurs des systèmes NASA (prise au pointeur en espace écran) et, de près, la couche HYG de `NeighborhoodWorld`. `CameraRig` gagne un mode `'milkyway'` (zoom multiplicatif ancré, plans de coupe adaptatifs) et un vol `CameraFlight` interpolé en distance logarithmique. L'interface React perd le niveau « Voisinage solaire » séparé.

**Tech Stack:** Next.js 16, React 19, Three.js 0.184, Jest 29 (jsdom, jest-canvas-mock), Testing Library, ESLint 9, Playwright (swiftshader), sharp (déjà présent via Next) pour le script hors ligne.

**Spec:** `docs/superpowers/specs/2026-12-25-galaxie-complete-design.md` (lire en entier avant la tâche 1). Référence visuelle : `docs/superpowers/specs/assets/2026-12-25-galaxie-exemple-valide.html`.

## Global Constraints

- 1 unité de scène = 1 année-lumière ; origine = Soleil ; repère **direct** : x → centre galactique (l = 0°), y → pôle nord galactique, **z → l = 270°** (après la tâche 1).
- Centre galactique à 26 000 al du Soleil (`SUN_TO_CENTER_LY`).
- Zoom : distance caméra–cible entre **0,5 al** et **150 000 al**.
- Prise au pointeur : rayon **14 px CSS** ; ≥ 2 systèmes dans le rayon → liste de choix.
- Points résolus : ≤ **200 000** sur ordinateur, ≤ **80 000** sur téléphone (`matchMedia('(max-width: 768px)')` ou `navigator.hardwareConcurrency <= 4`).
- Le moteur (`engine/`) reste sans React et sans appel réseau ; textures chargées depuis `public/`.
- Bench : `tCanvasMs` ≤ référence de départ × 1,10 ; parité : scènes 02–11 < 0,5 % de la référence de départ.
- Code, commentaires, messages de commit en français ; aucun identifiant de modèle dans les commits ou le code ; pas de PR sans demande ; **ne jamais fusionner sur `main` ni déployer** sans accord explicite de l'utilisateur (push sur `main` = déploiement Vercel).
- Avant chaque `next start` : `pkill -f next-server; pkill -f "next start"`.

## Review Focus

1. Deux systèmes à la même position écran (binaires, doublons NASA à distance identique) → la liste les montre tous les deux, sans plantage ni sélection arbitraire. (Tâche 5)
2. Caméra à 0,5 al d'une étoile ou à 150 000 al du Soleil → rien n'est coupé par les plans near/far, le fond d'étoiles reste visible. (Tâche 7)
3. Redimensionnement de la fenêtre ou changement de `devicePixelRatio` → le rayon de prise et la projection utilisent la taille courante. (Tâche 5)
4. Galaxie externe affichée puis retour à la Voie lactée → couches restaurées, liste de choix fermée, caméra en vue d'ensemble. (Tâche 9)
5. Données qui arrivent après le montage (NASA en retard, HYG chargé à l'inactivité) ou deux fois → marqueurs et entrées de recherche mis à jour sans doublon ni reconstruction de la galaxie. (Tâches 8 et 9)

---

### Task 0: Préparation et références de départ

**Files:** aucun fichier suivi par git.

- [ ] **Step 1:** `git fetch origin && git checkout -b feat/galaxie-complete origin/docs/galaxie-complete` (la branche contient ce plan, le design, l'exemple et `__tests__/fixtures/nasa-hosts-2026-12-25.json`). Vérifier qu'elle est à jour de `origin/main` (`git merge-base --is-ancestor origin/main HEAD`, sinon `git merge origin/main`).
- [ ] **Step 2:** `npm ci && npm test` — Expected : `Tests: 218 passed` (ou le total courant, 0 échec).
- [ ] **Step 3:** `pkill -f next-server; pkill -f "next start"; npm run build && (npx next start -p 3202 &)` puis `node scripts/visual/parity.mjs --capture scripts/visual/out/reference-main --port 3202` — Expected : 12 lignes `capturé …`.
- [ ] **Step 4:** `npm run bench -- --port 3202 --runs 3 --out scripts/bench/out/reference.json` — Expected : un JSON avec `tCanvasMs`. Noter la valeur dans le ledger.
- [ ] **Step 5:** Ouvrir l'exemple validé dans Playwright (fichier local, il charge Three.js r128 depuis un CDN : si le réseau le refuse, servir `node_modules/three/build/three.module.js` n'est pas compatible — se contenter de lire le code) et capturer « Vue d'ensemble », « Par la tranche », « Plonger vers le Soleil » dans `scripts/visual/out/exemple/` pour comparaison à l'œil.

### Task 1: Repère galactique direct

**Files:**
- Modify: `lib/astro/coordinates.js` (`equatorialToGalactic`, `galacticLonLat`, commentaire d'en-tête)
- Modify: `public/data/neighborhood.json` (régénéré)
- Test: `__tests__/lib/coordinates.test.js` (créer ou compléter le test existant du même module)

**Interfaces:**
- Produces: `equatorialToGalactic(raDeg, decDeg, distLy) → { x, y, z }` avec `z = −yg·d` ; `galacticLonLat({x,y,z}) → { l, b }` avec `l = atan2(−z, x)` ramené dans [0, 360).

- [ ] **Step 1: Tests qui échouent**

```js
test('repère direct : x × y = z', () => {
    const X = equatorialToGalactic(266.405, -28.936, 1);      // vers Sgr A* (l≈0)
    const Y = equatorialToGalactic(192.859, 27.128, 1);       // pôle nord galactique
    const Z = equatorialToGalactic(318.004, 48.330, 1);       // l = 270°, b = 0
    const cross = { x: X.y * Y.z - X.z * Y.y, y: X.z * Y.x - X.x * Y.z, z: X.x * Y.y - X.y * Y.x };
    expect(cross.x).toBeCloseTo(Z.x, 1); expect(cross.y).toBeCloseTo(Z.y, 1); expect(cross.z).toBeCloseTo(Z.z, 1);
});
test.each([
    ['Sirius', 101.287, -16.716, 227.2], ['Proxima', 217.429, -62.680, 313.9], ['Pléiades', 56.75, 24.117, 166.6],
])('%s à sa longitude galactique', (_, ra, dec, l) => {
    expect(galacticLonLat(equatorialToGalactic(ra, dec, 10)).l).toBeCloseTo(l, 0);
});
```

- [ ] **Step 2:** `npx jest __tests__/lib/coordinates.test.js` — Expected : FAIL sur « repère direct » (le z actuel vaut +yg).
- [ ] **Step 3:** Changer `z: yg * distLy` en `z: -yg * distLy` et `galacticLonLat` en `atan2(-z, x)`. Mettre à jour le commentaire d'en-tête (z → l = 270°).
- [ ] **Step 4:** `npm run data:neighborhood` (télécharge HYG depuis raw.githubusercontent.com). Si le réseau le refuse : script ponctuel qui inverse le signe de `z` de chaque étoile de `public/data/neighborhood.json` (et rien d'autre).
- [ ] **Step 5:** `npm test` — Expected : tout passe ; corriger les tests du voisinage qui figeaient un signe de `z` (le comportement ne change pas, seul le miroir).
- [ ] **Step 6:** Commit `fix(repère): repère galactique direct (z vers l = 270°), voisinage régénéré`.

### Task 2: Modèle de la Voie lactée, placé selon la réalité

**Files:**
- Create: `engine/geometry/milkyWayModel.js`
- Test: `__tests__/engine/milkyWayModel.test.js`

**Interfaces:**
- Produces:
  - `MODEL_UNIT_LY = 100`
  - `ARMS: { name, off, w }[]` (noms : `'Bras Scutum-Centaure'`, `'Bras de Persée'`, `'Bras du Sagittaire'`, `'Bras de la Règle'`)
  - `fbm(x, z) → number`, `armAngle(arm, r) → rad`, `model(x, z) → { r, disk, bulge, arms, dust }` (unités du modèle, centre à l'origine, comme l'exemple)
  - `armProfile(armIndex, x, z) → number` (contribution d'un seul bras, même formule que dans `model`)
  - `SUN_MODEL: { r: 260, theta }` (position du Soleil dans le modèle)
  - `modelToScene(mx, mz, my = 0) → { x, y, z }` (al, origine Soleil, centre en +x) et `sceneToModel(x, z) → { x, z }`
  - `BAR_ANGLE` (rad, dans le modèle)

- [ ] **Step 1: Tests qui échouent**

```js
const alongSunLine = (armIndex, fromLy, toLy) => { /* échantillonne armProfile tous les 50 al sur la droite centre→Soleil→anticentre (via sceneToModel), renvoie les rayons (al, depuis le centre) des maxima locaux */ };
test('déterministe', () => expect(model(123, -45)).toEqual(model(123, -45)));
test('Soleil à 26 000 al, centre en +x', () => {
    const c = modelToScene(0, 0); expect(c.x).toBeCloseTo(26000, -1); expect(Math.abs(c.z)).toBeLessThan(1);
    const s = modelToScene(Math.cos(SUN_MODEL.theta) * 260, Math.sin(SUN_MODEL.theta) * 260);
    expect(Math.hypot(s.x, s.z)).toBeLessThan(1);
});
test('Sagittaire à l\'intérieur (crête à 5 000–6 500 al du Soleil)', () => {
    const peaks = alongSunLine(2, 10000, 26000);
    expect(peaks.some((r) => r >= 19500 && r <= 21000)).toBe(true);
    expect(peaks.filter((r) => r > 21000)).toEqual([]);
});
test('Persée à l\'extérieur (crête à 6 000–7 000 al du Soleil)', () => {
    const peaks = alongSunLine(1, 26000, 45000);
    expect(peaks.some((r) => r >= 32000 && r <= 33000)).toBe(true);
    expect(peaks.filter((r) => r < 32000)).toEqual([]);
});
test('barre à 27° ± 10° de la ligne Soleil–centre, extrémité proche côté l ∈ ]0°, 90°[', () => { /* direction de la barre via modelToScene, angle avec −x vu du centre ; extrémité la plus proche du Soleil a z < 0 */ });
test('bras traînants : la rotation fait croître atan2(z, x) (centre pris pour origine) et l\'angle des bras décroît avec le rayon', () => { /* pour chaque bras : angle scène d'un point de crête à R=15 000 puis 30 000 al ; la différence (ramenée dans ]-π, π]) est < 0 */ });
```

- [ ] **Step 2:** `npx jest __tests__/engine/milkyWayModel.test.js` — Expected : FAIL (module absent).
- [ ] **Step 3:** Porter `h2`, `vnoise`, `fbm`, `ARMS`, `armAngle`, `wrap`, `model` de l'exemple **sans changer les formes** (largeurs, grumeaux, poussière, bulbe). Puis ajuster uniquement `sunT`/`SUN_MODEL.theta`, les `off` des bras, `BAR` et, pour le sens d'enroulement, une symétrie (`z → −z` dans `modelToScene`) jusqu'à ce que les cinq tests passent. Si un ajustement permute deux bras, renommer (Ruling dans le ledger). Ne pas toucher `PITCH`, `R0`, les largeurs.
- [ ] **Step 4:** `npx jest __tests__/engine/milkyWayModel.test.js` — Expected : PASS.
- [ ] **Step 5:** Commit `feat(galaxie): modèle de densité de la Voie lactée, placé selon la réalité`.

### Task 3: Textures lueur et poussière précalculées

**Files:**
- Create: `scripts/data/galaxyMaps.js` (pur : calcul des pixels), `scripts/data/build-galaxy.mjs` (encodage sharp + écriture)
- Create: `public/textures/galaxy/glow.webp`, `public/textures/galaxy/dust.webp` (sorties versionnées)
- Modify: `package.json` (script `"data:galaxy": "node scripts/data/build-galaxy.mjs"`), `public/textures/CREDITS.md` (une ligne : textures générées, modèle maison)
- Test: `__tests__/scripts/galaxyMaps.test.js`

**Interfaces:**
- Consumes: `model`, `fbm`, `MODEL_UNIT_LY` (tâche 2).
- Produces: `renderGalaxyMaps({ size = 1024, extent = 560, seed = 7 }) → { glow: Uint8ClampedArray, dust: Uint8ClampedArray }` (RGBA, `size²×4`), avec le même tonemapping, les mêmes couleurs, les 380 régions HII additives et le flou (glow 5 px, dust 3 px à 1024) que l'exemple. Le plan de rendu couvre ±56 000 al autour du **centre galactique**.

- [ ] **Step 1: Tests qui échouent** — `renderGalaxyMaps({ size: 64 })` : deux appels donnent des tableaux égaux ; luminance du pixel central > 4 × celle d'un pixel à 48 000 al du centre ; alpha de la poussière = 0 au-delà de 50 000 al ; longueur `64*64*4`.
- [ ] **Step 2:** `npx jest __tests__/scripts/galaxyMaps.test.js` — Expected : FAIL.
- [ ] **Step 3:** Implémenter (flou : noyau gaussien séparable maison dans `galaxyMaps.js`, pas de canvas). `build-galaxy.mjs` encode en WebP qualité 85 avec `sharp(raw, { raw: { width, height, channels: 4 } })`.
- [ ] **Step 4:** Tests PASS ; `npm run data:galaxy` — Expected : deux fichiers < 600 Ko chacun ; les ouvrir (Read) et comparer à la capture « Vue d'ensemble » de l'exemple.
- [ ] **Step 5:** Commit `feat(galaxie): textures lueur et poussière précalculées`.

### Task 4: Nuages d'étoiles générés par tranches

**Files:**
- Create: `engine/geometry/milkyWayStars.js`
- Test: `__tests__/engine/milkyWayStars.test.js`

**Interfaces:**
- Consumes: `model`, `modelToScene`, `SUN_MODEL`, `ARMS` (tâche 2).
- Produces:
  - `STAR_LAYER_COUNTS = { desktop: { disk: 30000, giants: 700, bulge: 30000, orion: 5000, local: 4000, background: 6000 }, mobile: { disk: 12000, giants: 300, bulge: 12000, orion: 2500, local: 2000, background: 3000 } }` (ordinateur ≤ 200 000 : marge pour une densification ultérieure)
  - `function* starLayerChunks({ profile = 'desktop', seed = 7, chunk = 4000 })` qui produit `{ layer, offset, positions: Float32Array, colors: Float32Array }` (positions en al, repère scène), même tirage que l'exemple (`sampleDisk`, bulbe en cacahuète, bras d'Orion, champ local ~300 al), couleurs identiques.
  - `backgroundShell` : la couche `background` est une sphère unitaire (rayon 1) ; le monde la met à l'échelle autour de la caméra (tâche 7).

- [ ] **Step 1: Tests qui échouent** — le total par couche égale `STAR_LAYER_COUNTS[profile]` ; deux générations identiques ; toutes les positions finies ; 95 % du bulbe à moins de 12 000 al du centre (26 000, 0, 0) ; 95 % du champ `local` à moins de 1 200 al du Soleil ; `mobile` ≤ 80 000 au total ; aucun chunk > `chunk` points.
- [ ] **Step 2:** FAIL attendu ; **Step 3:** implémenter ; **Step 4:** PASS ; **Step 5:** commit `feat(galaxie): étoiles du disque, du bulbe et du bras d'Orion, par tranches`.

### Task 5: Prise au pointeur en espace écran

**Files:**
- Create: `engine/input/screenPick.js`
- Test: `__tests__/engine/screenPick.test.js`

**Interfaces:**
- Produces: `pickOnScreen({ positions: Float32Array, camera, cursor: { x, y } /* px CSS */, viewport: { width, height } /* px CSS */, radiusPx = 14 }) → { index, distPx }[]` triés par `distPx` croissant ; ignore les points derrière la caméra ou hors du cône (`z` NDC > 1) ; `radiusPx` est en px CSS (la projection se fait en px CSS : le `devicePixelRatio` n'intervient pas, à vérifier par un test).

- [ ] **Step 1: Tests qui échouent** — caméra perspective de test : un point au centre de l'écran, curseur au centre → `[{ index: 0, distPx: ~0 }]` ; deux points à 5 px → deux résultats triés ; un point à 20 px → `[]` ; un point derrière la caméra exactement sur l'axe → `[]` ; **deux points à la même position** → les deux, indices stables (Review Focus 1) ; **même scène, `viewport` doublé** → `distPx` doublé (Review Focus 3).
- [ ] **Step 2–4:** FAIL → implémenter (projection `Vector3.project`, boucle simple ; 1 000 points suffisent, pas d'index spatial) → PASS.
- [ ] **Step 5:** Commit `feat(galaxie): prise des étoiles au pointeur en espace écran`.

### Task 6: Niveaux de détail selon la distance

**Files:**
- Create: `engine/worlds/milkyWayLod.js`
- Test: `__tests__/engine/milkyWayLod.test.js`

**Interfaces:**
- Produces: `layerOpacities(distanceLy) → { glow, dust, disk, bulge, orion, local, hyg, labelsGalaxy, labelsLocal }` (0..1), avec `smoothstep` :
  - `glow`, `dust` : 0 sous 2 500 al, 1 au-dessus de 11 500 al (formule de l'exemple `clamp((d − 25)/90)` en unités de 100 al) ;
  - `orion` : 1 sous 40 000 al, 0 au-dessus de 60 000 al ;
  - `local` : 1 entre 1 000 et 4 000 al, 0 sous 400 al et au-dessus de 6 000 al ;
  - `hyg` : 1 sous 600 al, 0 au-dessus de 1 000 al ;
  - `disk`, `bulge` : 1 partout ;
  - `labelsGalaxy` (Sgr A*, bras) : 1 au-dessus de 25 000 al ; `labelsLocal` (Pléiades, Orion, Carène, bras d'Orion) : 1 sous 60 000 al ; Proxima : visible sous 300 al.

- [ ] **Step 1: Tests qui échouent** — valeurs aux points cités ; **continuité** : pour d de 0,5 à 150 000 al par pas ×1,01, aucune opacité ne varie de plus de 0,05 entre deux pas ; à toute distance, `glow + local + hyg > 0` (jamais d'espace vide).
- [ ] **Step 2–4:** FAIL → implémenter → PASS. **Step 5:** commit `feat(galaxie): fondus des couches selon la distance`.

### Task 7: Caméra : mode Voie lactée, vols, plans de coupe

**Files:**
- Modify: `engine/camera/CameraRig.js`
- Create: `engine/camera/CameraFlight.js`
- Test: `__tests__/engine/cameraRig.test.js` (compléter), `__tests__/engine/cameraFlight.test.js`

**Interfaces:**
- Produces:
  - `MIN_DIST_MILKYWAY = 0.5`, `MAX_DIST_MILKYWAY = 150000`, `ZOOM_STEP_MILKYWAY = 0.15`
  - `rig.zoomAt(ndcX, ndcY, sign, { mode: 'milkyway', anchor?: THREE.Vector3 })` : distance × (1 ± 0,15), bornée ; si `anchor` est fourni, la cible glisse vers lui (même formule que l'ancrage actuel), sinon ancrage actuel (plan perpendiculaire au regard passant par la cible).
  - `rig.preset('milkyway-overview' | 'milkyway-edge' | 'milkyway-sun' | 'milkyway-neighborhood')` — positions **relatives au centre galactique C = (26000, 0, 0)** pour les deux premières : overview cible C, caméra C + (0, 90000, 52000) ; edge cible C, caméra C + (0, 4000, 110000) ; sun cible (0,0,0), caméra (1000, 600, 1400) ; neighborhood cible (0,0,0), caméra (18, 12, 24). `controls.enabled = true` ; `controls.enableZoom = false` ; `mouseButtons = { LEFT: PAN, MIDDLE: DOLLY, RIGHT: ROTATE }` ; `touches = { ONE: PAN, TWO: DOLLY_ROTATE }` ; `screenSpacePanning = true`.
  - `rig.presetTarget(name) → { position: Vector3, target: Vector3 }` (sans bouger la caméra, pour les vols)
  - `clipPlanesFor(distance) → { near, far }` : `near = clamp(distance / 1000, 0.0005, 50)`, `far = clamp(distance * 60, 2000, 600000)` ; `rig.updateClipPlanes()` l'applique et appelle `updateProjectionMatrix()` seulement si la valeur change de plus de 10 %.
  - `class CameraFlight { start({ fromPos, fromTarget, toPos, toTarget, now, durationMs }) ; step(now) → { position, target, done } ; get active }` : interpolation de la cible en ligne droite, de la **distance caméra–cible en logarithme**, de la direction de vue en slerp ; easing `easeInOut` de `StarTravel` ; durée par défaut `clamp(1200 + 700·|log10(d1/d0)|, 1200, 4500)` ms.
- Supprimer les modes `'galaxy'` et `'neighborhood'` et leurs constantes **à la tâche 11**, pas ici (le reste du moteur les utilise encore).

- [ ] **Step 1: Tests qui échouent** — zoom refusé sous 0,5 et au-delà de 150 000 ; ~90 crans pour passer de 150 000 à 0,5 (`Math.log(3e5)/Math.log(1/0.85)` ≈ 78–90) ; zoom ancré sur `anchor` : après 10 crans vers l'avant, la cible s'est rapprochée de `anchor` ; `clipPlanesFor(0.5).near ≤ 0.0005` et `clipPlanesFor(150000).far ≥ 600000·0.9` (Review Focus 2) ; `CameraFlight` : à mi-parcours (t = 0,5 avant easing appliqué par la fonction, tester avec `durationMs` et `now` choisis pour un easing de 0,5) la distance vaut `sqrt(d0·d1)` à 1 % près ; `done` à la fin, position finale exacte.
- [ ] **Step 2–4:** FAIL → implémenter → PASS. **Step 5:** commit `feat(caméra): mode Voie lactée, zoom ancré, vols logarithmiques, plans de coupe adaptatifs`.

### Task 8: Monde `MilkyWayWorld`

**Files:**
- Create: `engine/worlds/MilkyWayWorld.js`, `engine/materials/fixedSizePoints.js` (matériau de points à taille fixe en px, couleur par sommet, opacité uniforme)
- Modify: `engine/worlds/NeighborhoodWorld.js` (retirer les anneaux de systèmes ; exposer `setOpacity(v)`)
- Test: `__tests__/engine/milkyWayWorld.test.js`

**Interfaces:**
- Consumes: tâches 2 à 7 (`starLayerChunks`, `layerOpacities`, `pickOnScreen`, `modelToScene`).
- Produces (contrat des mondes + API) :
  - `new MilkyWayWorld(ctx)` ; `build()` (charge `/textures/galaxy/glow.webp` et `dust.webp` via `ctx.loadTexture` injectable, crée les plans 112 000 al centrés sur C, les objets `THREE.Points` vides par couche, Sgr A*, le marqueur doré du Soleil, les repères) ;
  - `update(frame, camera)` : consomme `starLayerChunks` avec un budget de **4 ms par image** (mesuré avec `frame.now`/`performance.now` injectable) ; applique `layerOpacities(distance caméra–cible)` ; place la couche `background` autour de la caméra à `0,5 × far` ;
  - `setSystems(systems)` : un point par système ayant `galactic` (position = `galactic`, couleur `starColor`), idempotent (même liste → rien ne change ; nouvelle liste → remplacement sans doublon) (Review Focus 5) ;
  - `pickSystems(camera, cursor, viewport) → { systemId, name, distanceLy, distPx }[]` (utilise `pickOnScreen`, le Soleil inclus avec `systemId: 'solar'`) ;
  - `getSystemPosition(systemId) → THREE.Vector3 | null` ;
  - `setVisible(bool)`, `dispose()` (arrête la génération : un `update` après `dispose` ne consomme plus le générateur), `getInteractiveObjects() → []` (la prise passe par `pickSystems`).
  - Repères (sprites `makeLabelSprite` de `neighborhoodLabels.js`, `sizeAttenuation: false`) aux vraies coordonnées : Pléiades RA 56,75° Dec +24,117° 444 al ; nébuleuse d'Orion RA 83,822° Dec −5,391° 1 344 al ; nébuleuse de la Carène RA 161,265° Dec −59,867° 7 500 al ; Proxima RA 217,429° Dec −62,680° 4,24 al ; Sgr A* = C ; bras : point de crête de chaque bras à 40 000 al du centre ; bras d'Orion : point (−1 500, 0, 1 000) ajusté au modèle. Texte « Soleil — vous êtes ici » sur le Soleil.

- [ ] **Step 1: Tests qui échouent** (renderer non requis : tester la scène) — après `build()` et des `update` successifs, le total de points par couche atteint `STAR_LAYER_COUNTS.desktop` ; une image ne génère jamais plus que ce que le budget permet (horloge injectée qui avance de 1 ms par chunk → ≤ 4 chunks par image) ; `setSystems` deux fois avec la même liste → même nombre de points, puis avec une liste plus longue → nouveau total ; `pickSystems` trouve le système projeté sous le curseur ; `dispose()` puis `update()` ne lève pas d'erreur et ne génère rien ; `layerOpacities` appliquées aux matériaux (glow à 0 quand la caméra est à 1 000 al).
- [ ] **Step 2–4:** FAIL → implémenter → PASS. **Step 5:** commit `feat(galaxie): monde Voie lactée (couches, systèmes, repères)`.

### Task 9: Intégration dans `SpaceEngine` et les gestes

**Files:**
- Modify: `engine/SpaceEngine.js`, `engine/input/sceneInteraction.js`, `engine/input/PointerInput.js` (si la position curseur en px CSS n'est pas déjà transmise), `engine/camera/GalaxyTransition.js`, `engine/worlds/GalaxyWorld.js` (ne garde que les galaxies externes)
- Test: `__tests__/engine/spaceEngine.milkyway.test.js` (nouveau), adapter les tests existants du moteur

**Interfaces:**
- Consumes: `MilkyWayWorld` (tâche 8), `CameraFlight`, presets et `zoomAt` (tâche 7).
- Produces:
  - `engine.isMilkyWayMode()` : `view.system == null && !view.externalGalaxy` ; `isGalaxyMode()` et `isNeighborhoodMode()` supprimés (remplacer leurs usages).
  - `engine.flyToView(name: 'overview' | 'edge' | 'sun' | 'neighborhood')` ; touche `r` → `'overview'`.
  - `engine.goToSystem(systemId)` : vol (`CameraFlight`) jusqu'à ~30 al de l'étoile, puis `transition.startApproach` vers sa position (adapter `GalaxyTransition` pour accepter une position `Vector3` au lieu d'un marqueur), puis l'événement `select` habituel `{ type: 'galaxy-star', systemId }`. `'solar'` → même chose vers l'origine.
  - `engine.travelTo(entryId)` : fonctionne en mode Voie lactée pour les étoiles HYG **et** les systèmes (les entrées de recherche incluent les deux ; un système → `goToSystem`).
  - Événement `pickList` : `{ x, y, items: [{ systemId, name, distanceLy }] }` ou `null` (fermeture : clic ailleurs, Échap, début d'un déplacement ou d'un zoom, changement de mode) ; `engine.choosePick(systemId)` → `goToSystem`.
  - Survol : `tooltip` avec le nom du système le plus proche (`pickSystems`), sinon étoile HYG (`neighborhood.pick`) comme aujourd'hui.
  - Molette : `zoomAt(..., { mode: 'milkyway', anchor })` avec `anchor` = position du système survolé s'il y en a un.
  - Retour d'un système vers la Voie lactée : la caméra se place à ~30 al du dernier système quitté (`lastSystemId`), direction de vue conservée ; sans dernier système → `'overview'`.
  - Galaxie externe : `MilkyWayWorld.setVisible(false)`, `pickList` → `null` ; au retour, `setVisible(true)` et `'overview'` (Review Focus 4).
  - Événement `neighborhoodEntries` : entrées HYG + systèmes, émis à chaque arrivée de données (sans doublon).
  - `update` appelle `rig.updateClipPlanes()` en mode Voie lactée.

- [ ] **Step 1: Tests qui échouent** (moteur avec renderer factice comme dans les tests existants) — au démarrage, mode Voie lactée et preset overview ; `flyToView('neighborhood')` amène la caméra à ~32 al de l'origine après la durée du vol ; clic sur un point où deux systèmes se superposent → `pickList` avec 2 items ; `choosePick` lance le vol puis `select` ; retour depuis un système → caméra à 30 al ± 5 du système ; galaxie externe puis retour → `pickList` nul, monde visible, overview ; `setData` NASA deux fois → `neighborhoodEntries` sans doublon.
- [ ] **Step 2–4:** FAIL → implémenter → PASS ; `npm test` entier vert.
- [ ] **Step 5:** Commit `feat(galaxie): un seul espace — navigation, vols et choix multiples dans le moteur`.

### Task 10: Interface React

**Files:**
- Create: `components/MilkyWayControls.js` (3 boutons), `components/PickList.js`, styles `styles/MilkyWayControls.module.css`, `styles/PickList.module.css`
- Modify: `components/SpaceScene.js`, `components/NavigationMenu.js`, `hooks/useFocusManager.js`, `hooks/useNeighborhoodData.js`, `components/NeighborhoodPanel.js` (titre « Recherche d'étoiles »), `components/HomePage.js`
- Test: `__tests__/components/PickList.test.js`, `__tests__/components/MilkyWayControls.test.js`, adapter les tests de `NavigationMenu` / `SpaceScene` existants

**Interfaces:**
- Consumes: `engine.flyToView`, `engine.choosePick`, `engine.travelTo`, événements `pickList`, `neighborhoodEntries`, `tooltip`, `travel` (tâche 9).
- Produces:
  - `<MilkyWayControls onView={(name) => …} />` : boutons « Vue d'ensemble » (`'overview'`), « Par la tranche » (`'edge'`), « Aller au Soleil » (`'sun'`), cibles tactiles ≥ 44 px, `aria-label`.
  - `<PickList list={{ x, y, items }} onChoose={(systemId) => …} onClose={() => …} />` : titre « N systèmes ici », items triés par `distanceLy`, navigation clavier (flèches, Entrée), Échap ferme, positionnée près de `(x, y)` sans sortir de l'écran.
  - `useNeighborhoodData(active)` : chargé quand `active` (mode Voie lactée) **après** `requestIdleCallback` (repli `setTimeout(…, 1500)`).
  - `NavigationMenu` : l'entrée « Voisinage solaire » appelle `focusNeighborhood`, qui passe en mode Voie lactée et déclenche `flyToView('neighborhood')` (commande par nonce comme `useNonceCommand`) ; le niveau `NEIGHBORHOOD_KEY` disparaît de `activeSystem` et du fil d'Ariane.
  - Crédit HYG affiché en mode Voie lactée.

- [ ] **Step 1: Tests qui échouent** — `PickList` : rend N boutons triés, Échap appelle `onClose`, clic appelle `onChoose(systemId)` ; `MilkyWayControls` : chaque bouton appelle `onView` avec le bon nom ; `NavigationMenu` : « Voisinage solaire » appelle `focusNeighborhood` et n'affiche plus de niveau « Voisinage solaire » dans le fil d'Ariane.
- [ ] **Step 2–4:** FAIL → implémenter → PASS ; `npm test` et `npx eslint .` (0 erreur).
- [ ] **Step 5:** Commit `feat(galaxie): boutons de vue, liste de choix et recherche dans la Voie lactée`.

### Task 11: Nettoyage et documentation

**Files:**
- Delete ou réduire : code photo/annotation/vignette de `GalaxyWorld.js`, `engine/materials/galaxyOverlays.js` (si plus importé), étoiles « qui jaillissent » / « flottantes », `GALAXY_ROTATION_SPEED`, `GALAXY_HALO_ROTATION_SPEED`, `GALAXY_SUN_ORBIT_RADIUS`, `engine/geometry/galacticMap.js` (`toGalaxyMap`) et `galaxyArms.js` s'ils ne servent plus, modes caméra `'galaxy'`/`'neighborhood'` et leurs constantes, `public/milkyway_background.jpg` si plus référencé (`grep -r milkyway_background`).
- Modify: `ARCHITECTURE.md` (section « Voie lactée : un seul espace » : repère, modèle, couches et fondus, textures précalculées, génération par tranches, prise écran, vols ; mise à jour de l'arborescence et de la section « Voisinage solaire »), `scripts/visual/scenarios.mjs`.
- Test: suite complète.

- [ ] **Step 1:** Supprimer le code mort et les tests qui ne testaient que lui ; `npm test` vert, `npx eslint .` 0 erreur, `npm run build` OK.
- [ ] **Step 2:** Scénarios de parité : `12-voisinage` passe par le menu « Voisinage solaire » (vol) ; ajouter `13-vue-ensemble` (bouton), `14-par-la-tranche`, `15-pres-du-soleil` (bouton « Aller au Soleil » puis attente du vol), `16-liste-choix` (clic sur le point projeté d'un système dont un voisin est à moins de 14 px, repéré via `engine` exposé en mode test ou par coordonnées calculées dans le script). Les fixtures (`scripts/bench/fixtures.mjs`) ont déjà `ra`, `dec`, `sy_dist` : vérifier que des systèmes apparaissent.
- [ ] **Step 3:** Commit `chore(galaxie): suppression de la photo et de l'ancien voisinage séparé, documentation`.

### Task 12: Vérification finale et compte rendu

- [ ] **Step 1:** `npm test` (tout vert), `npx eslint .` (0 erreur), `npm run build` (OK).
- [ ] **Step 2:** Parité : `--capture scripts/visual/out/galaxie` puis `--compare scripts/visual/out/reference-main scripts/visual/out/galaxie` — Expected : 02–11 `OK` (< 0,5 %) ; 01 et 12 différents par conception, à vérifier à l'œil ; 13–16 nouveaux.
- [ ] **Step 3:** Bench : `npm run bench -- --port 3202 --runs 3 --compare scripts/bench/out/reference.json` — Expected : `perf OK (≤ +10 %)`. Noter la mémoire.
- [ ] **Step 4:** À l'œil (Playwright swiftshader, 1280×800, `deviceScaleFactor: 2`) : vue d'ensemble / par la tranche / près du Soleil comparées aux captures de l'exemple ; zoom molette depuis la vue d'ensemble jusqu'à Proxima sans couture ; cliquer réellement 3 systèmes après zoom ; ouvrir la liste de choix ; aller-retour galaxie → système → galaxie (retour près de l'étoile) ; Andromède puis retour.
- [ ] **Step 5:** Relecture de toute la branche par un relecteur frais (superpowers:requesting-code-review), corrections Critical/Important avec test RED→GREEN.
- [ ] **Step 6:** `git push -u origin feat/galaxie-complete`. **Ne pas fusionner ni déployer** : envoyer à l'utilisateur les captures, les chiffres (tests, parité, bench) et la liste des Rulings, puis lui demander s'il faut fusionner sur `main` et déployer.
