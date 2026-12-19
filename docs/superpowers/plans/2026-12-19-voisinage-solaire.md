# Voisinage solaire réel — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter un niveau « Voisinage solaire » : les ~4 060 étoiles HYG à moins de 100 al et les systèmes NASA à leur vraie position, voyage d'étoile en étoile, recherche, et placement réel des systèmes lointains sur la carte de la galaxie.

**Architecture:** Un fichier statique `public/data/neighborhood.json` est produit par un script à partir du CSV HYG. Un hook React le charge à l'entrée du niveau et le pousse au moteur via `setData`. Le moteur gagne un monde `NeighborhoodWorld` (un seul `THREE.Points`) et un contrôleur de vol `StarTravel` ; le mode est `view.system === 'neighborhood'`. Les positions viennent d'une seule fonction de conversion équatorial → galactique, partagée par le script, l'API NASA et le moteur.

**Tech Stack:** Next.js 16, React 19, Three.js 0.184, Jest 29 + Testing Library, Node 22 (scripts ESM).

**Spec:** `docs/superpowers/specs/2026-12-19-voisinage-solaire-design.md`

## Global Constraints

- `engine/` : aucun import React, aucun `fetch` ; nouveau monde conforme au contrat de `ARCHITECTURE.md` (build/update/getInteractiveObjects/setVisible/dispose).
- Échelle réelle entre étoiles dans le voisinage : **1 unité de scène = 1 année-lumière**. Échelle des systèmes inchangée.
- Coordonnées galactiques : `x` vers le centre galactique (l = 0°, b = 0°), `y` vers le pôle nord galactique (b = +90°), `z` vers l = 90°. 1 pc = 3,26156 al.
- Rayon du voisinage : **100 al** (`NEIGHBORHOOD_RADIUS_LY = 100`).
- HYG : distance `dist` en parsecs ; `dist <= 0` ou `>= 100000` = inconnue → étoile exclue (jamais de position inventée).
- Attribution visible dans l'app : « Étoiles : HYG Database (astronexus), CC BY-SA 4.0 » ; le JSON porte `source` et `license`.
- Les données du voisinage ne sont chargées qu'en entrant dans le niveau.
- Banc : +10 % maximum sur `npm run bench` ; mode `?test=1` déterministe.
- Textes de l'interface en français. Commits en français, avec les lignes Co-Authored-By/Claude-Session.

## Review Focus

1. Système NASA absent de HYG (ou non apparié) à moins de 100 al : il apparaît une seule fois, avec son anneau, à la position NASA — test Task 5.
2. Données NASA arrivées après l'entrée dans le voisinage : les anneaux apparaissent, aucune étoile en double — test Task 5.
3. Clic sur une autre étoile pendant un vol : le vol repart de la position courante, sans saut — test Task 6.
4. Quitter le voisinage pendant un vol (menu → galaxie) : vol annulé, aucun événement `select` tardif — test Task 6.
5. Échec du chargement du JSON : le voisinage montre le Soleil et les systèmes NASA, un message s'affiche, pas d'exception ; recherche insensible aux accents (« vega » trouve « Véga ») — tests Task 7.

---

### Task 1: Conversion de coordonnées et couleur des étoiles

**Files:**
- Create: `lib/astro/coordinates.js`
- Test: `__tests__/lib/coordinates.test.js`

**Interfaces:**
- Produces: `PC_TO_LY = 3.26156` ; `equatorialToGalactic(raDeg: number, decDeg: number, distLy: number) -> {x, y, z}` (al, conventions ci-dessus, matrice J2000 standard) ; `galacticLonLat({x,y,z}) -> {l, b}` en degrés (l dans [0, 360)) ; `bvToColor(bv: number|null) -> number` (hex 0xRRGGBB, null → 0xfff4e8).

- [ ] **Step 1: Write the failing tests**

```js
test('Sirius : l ≈ 227,23°, b ≈ −8,89°, 8,6 al', () => {
    const p = equatorialToGalactic(101.2872, -16.7161, 8.6);
    const { l, b } = galacticLonLat(p);
    expect(l).toBeCloseTo(227.23, 1); expect(b).toBeCloseTo(-8.89, 1);
    expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(8.6, 6);
});
test('le centre galactique est sur +x', () => {
    const p = equatorialToGalactic(266.405, -28.936, 26000);
    expect(p.x / 26000).toBeCloseTo(1, 3);
});
test('le pôle nord galactique est sur +y', () => {
    expect(equatorialToGalactic(192.859, 27.128, 1).y).toBeCloseTo(1, 3);
});
test('bvToColor : étoile chaude bleutée, froide rougeâtre, inconnue blanc chaud', () => {
    const blue = bvToColor(-0.3), red = bvToColor(1.8);
    expect(blue & 0xff).toBeGreaterThan(blue >> 16);
    expect(red >> 16).toBeGreaterThan(red & 0xff);
    expect(bvToColor(null)).toBe(0xfff4e8);
});
```

- [ ] **Step 2: Run** `npx jest __tests__/lib/coordinates.test.js` — Expected: FAIL (module absent).
- [ ] **Step 3: Implement** in `lib/astro/coordinates.js` (ESM, aucune dépendance). `bvToColor` : interpolation par paliers B-V → température (formule de Ballesteros) → couleur du corps noir approchée.
- [ ] **Step 4: Run** the same command — Expected: PASS, 4 tests.
- [ ] **Step 5: Commit** `feat(astro): conversion équatorial → galactique et couleur B-V`.

### Task 2: Données du voisinage (script HYG → JSON)

**Files:**
- Create: `scripts/data/neighborhoodBuilder.js`, `scripts/data/build-neighborhood.mjs`, `public/data/neighborhood.json`
- Modify: `package.json` (script `"data:neighborhood": "node scripts/data/build-neighborhood.mjs"`)
- Test: `__tests__/scripts/neighborhoodBuilder.test.js`

**Interfaces:**
- Consumes: Task 1 `equatorialToGalactic`, `PC_TO_LY`.
- Produces: `buildNeighborhood(rows: object[], { maxLy = 100 }) -> { version: 1, source: 'HYG Database v4.1 (astronexus)', license: 'CC BY-SA 4.0', stars: Star[] }` avec `Star = { id: string ('hyg:<id>'), name: string, x, y, z (al, arrondis à 0,01), mag, absmag, bv|null, spect|null, hip|null, hd|null, gl|null }`. Le Soleil : `{ id: 'hyg:0', name: 'Soleil', x: 0, y: 0, z: 0, … }`. Le JSON servi : `/data/neighborhood.json`.

- [ ] **Step 1: Write the failing tests** (lignes CSV factices au format HYG, champs texte)

```js
test('garde les étoiles ≤ 100 al et exclut les distances inconnues', () => {
    const out = buildNeighborhood([
        row({ id: '0', proper: 'Sol', dist: '0' }),
        row({ id: '1', proper: 'Sirius', ra: '6.7525', dec: '-16.7161', dist: '2.6371' }), // ra HYG en heures
        row({ id: '2', proper: 'Loin', ra: '1', dec: '1', dist: '40' }),          // 130 al
        row({ id: '3', proper: 'Inconnue', ra: '1', dec: '1', dist: '100000' }),
    ]);
    expect(out.stars.map((s) => s.name)).toEqual(['Soleil', 'Sirius']);
    expect(out.license).toBe('CC BY-SA 4.0');
});
test('nom : proper, puis Bayer + constellation, puis Gliese, puis HD, puis HIP', () => {
    expect(nameOf(row({ bayer: 'Alp', con: 'Cen' }))).toBe('α Cen');
    expect(nameOf(row({ gl: 'Gl 699' }))).toBe('Gl 699');
    expect(nameOf(row({ hd: '10700' }))).toBe('HD 10700');
    expect(nameOf(row({ hip: '87937' }))).toBe('HIP 87937');
});
test('position de Sirius en al galactiques', () => {
    const [, sirius] = buildNeighborhood([row({ id: '0', dist: '0' }), row({ id: '1', proper: 'Sirius', ra: '6.7525', dec: '-16.7161', dist: '2.6371' })]).stars;
    expect(Math.hypot(sirius.x, sirius.y, sirius.z)).toBeCloseTo(8.6, 1);
});
```

- [ ] **Step 2: Run** `npx jest __tests__/scripts/neighborhoodBuilder.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `buildNeighborhood` et `nameOf` dans `neighborhoodBuilder.js` (attention : `ra` HYG est en heures → ×15). Lettres de Bayer → grec (`Alp`→α, `Bet`→β… table des 24). `build-neighborhood.mjs` télécharge `https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv`, parse le CSV (petit parseur maison avec guillemets, pas de dépendance), écrit `public/data/neighborhood.json` (une étoile par ligne).
- [ ] **Step 4: Run** the test — Expected: PASS. Then `npm run data:neighborhood` — Expected: environ 4 059 étoiles, fichier < 400 Ko ; `Proxima Centauri` à 4,2 ± 0,1 al.
- [ ] **Step 5: Commit** le builder, le script, le test et le JSON : `feat(données): voisinage solaire depuis le catalogue HYG`.

### Task 3: Positions réelles des systèmes NASA

**Files:**
- Modify: `app/api/exoplanets/route.js` (colonnes `ra,dec,hd_name,hip_name` dans le `select`), `lib/exoplanetUtils.js`
- Test: `__tests__/lib/exoplanetUtils.test.js` (créer s'il n'existe pas)

**Interfaces:**
- Consumes: Task 1.
- Produces: chaque système de `parseExoplanetSystems` gagne `distanceLy: number|null`, `galactic: {x,y,z}|null` (null si ra, dec ou sy_dist manquent), `hd: string|null`, `hip: string|null` (numéros seuls, ex. `'10700'`). `hostnameToGalaxyConfig`, `galaxyArmIndex` et `galaxyOrbitRadius` sont supprimés.

- [ ] **Step 1: Write the failing tests** : une ligne factice avec `ra: 101.2872, dec: -16.7161, sy_dist: 2.6371, hd_name: 'HD 48915'` → `distanceLy ≈ 8.6`, `galactic` non nul, `hd === '48915'` ; une ligne sans `ra` → `galactic === null`.
- [ ] **Step 2: Run** `npx jest __tests__/lib/exoplanetUtils.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**, puis retirer les usages de `galaxyArmIndex` / `galaxyOrbitRadius` (`grep -rn galaxyArm engine components lib`) ; la vue galaxie est traitée en Task 4, dans le même commit si le build l'exige.
- [ ] **Step 4: Run** `npm test` — Expected: tout vert.
- [ ] **Step 5: Commit** `feat(exoplanètes): direction et distance réelles des systèmes NASA`.

### Task 4: Carte de la galaxie à l'échelle réelle

**Files:**
- Create: `engine/geometry/galacticMap.js`
- Modify: `engine/worlds/GalaxyWorld.js` (`addStarMarkers`)
- Test: `__tests__/engine/galacticMap.test.js`, `__tests__/engine/GalaxyWorld.test.js`

**Interfaces:**
- Consumes: Task 3 `system.galactic`, `system.distanceLy`.
- Produces: `SUN_TO_CENTER_LY = 26000` ; `toGalaxyMap(galactic, sunPoint: {x,z}, centerPoint: {x,z}) -> {x, z}` : l'axe `x` galactique pointe du Soleil vers le centre de la carte, l'échelle est `|centerPoint − sunPoint| / 26000` unités par al, `z` galactique tourne de +90° dans le plan de la carte. `addStarMarkers` ignore les systèmes sans `galactic` ou à `distanceLy <= 100` (ils sont dans le voisinage).

- [ ] **Step 1: Write the failing tests** : un point à 26 000 al vers +x tombe sur `centerPoint` (à 1e-6 près) ; un point à 13 000 al vers +z est à mi-distance, perpendiculaire à l'axe Soleil-centre ; `GalaxyWorld.addStarMarkers` avec un système à 50 al et un autre sans `galactic` n'ajoute aucun marqueur ; avec un système à 2 000 al, ajoute un marqueur à `toGalaxyMap(...)`.
- [ ] **Step 2: Run** `npx jest __tests__/engine/galacticMap.test.js __tests__/engine/GalaxyWorld.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** ; `sunPoint` est la position du marqueur du Soleil existant, `centerPoint` est `(0, 0)` dans le disque.
- [ ] **Step 4: Run** `npm test` — Expected: tout vert (adapter les helpers `makeSystems` pour fournir `galactic` et `distanceLy`).
- [ ] **Step 5: Commit** `feat(galaxie): systèmes à leur vraie place sur la carte`.

### Task 5: Monde « voisinage »

**Files:**
- Create: `engine/worlds/NeighborhoodWorld.js`, `engine/worlds/neighborhoodLabels.js`
- Test: `__tests__/engine/NeighborhoodWorld.test.js`

**Interfaces:**
- Consumes: Task 1 `bvToColor`, Task 2 `Star`, Task 3 systèmes.
- Produces: `class NeighborhoodWorld { constructor(ctx); setData({ stars?: Star[], systems?: System[] }); getStar(id) -> Entry|null; getEntries() -> Entry[]; getInteractiveObjects() -> [THREE.Points]; pick(intersection) -> Entry|null; update(frame, camera); setVisible(bool); dispose() }`, avec `Entry = { id, name, position: THREE.Vector3 (al), hasPlanets: boolean, systemId: string|null, distanceLy: number, spect: string|null }`. Le Soleil a `systemId: 'solar'`. Appariement NASA → HYG : même `hd`, sinon même `hip`, sinon étoile HYG à moins de 0,5 al ; sans correspondance, le système devient une entrée à part (`id: system.id`). Systèmes NASA à `distanceLy > 100` ou sans `galactic` ignorés. `neighborhoodLabels.js` : `pickLabels(entries, camera, max = 30) -> Entry[]` (priorité : systèmes à planètes, puis noms propres, puis éclat ; seulement devant la caméra) ; rendu en sprites canvas, `sizeAttenuation: false`.

- [ ] **Step 1: Write the failing tests**
  - `setData({ stars })` avec 3 étoiles → un seul `THREE.Points` de 3 sommets, couleurs issues de `bvToColor`.
  - Appariement : étoile `hd: '10700'` + système `hd: '10700'` → une entrée, `hasPlanets` vrai, `systemId` du système (Review Focus 1, cas apparié).
  - Système sans correspondance à 30 al → une entrée supplémentaire à sa position NASA (Review Focus 1).
  - `setData({ stars })` puis `setData({ systems })` (arrivée tardive) → les entrées appariées passent à `hasPlanets`, le nombre de sommets ne change pas (Review Focus 2).
  - Système à 200 al ignoré ; `pick` sur l'index 1 renvoie la 2ᵉ entrée ; `pickLabels` renvoie au plus `max` entrées et place les systèmes à planètes en tête ; `dispose` libère géométrie, matériau et textures des étiquettes.
- [ ] **Step 2: Run** `npx jest __tests__/engine/NeighborhoodWorld.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** ; seuil du raycaster sur les points : `1` al ; anneau des systèmes à planètes en sprite partagé.
- [ ] **Step 4: Run** the test — Expected: PASS.
- [ ] **Step 5: Commit** `feat(moteur): monde du voisinage solaire`.

### Task 6: Vol entre étoiles et mode « neighborhood » du moteur

**Files:**
- Create: `engine/camera/StarTravel.js`
- Modify: `engine/SpaceEngine.js`, `engine/input/sceneInteraction.js`, `engine/camera/CameraRig.js` (preset `'neighborhood'`)
- Test: `__tests__/engine/StarTravel.test.js`, `__tests__/engine/SpaceEngine.test.js`

**Interfaces:**
- Consumes: Task 5 `NeighborhoodWorld`, `Entry`.
- Produces:
  - `travelDuration(distanceLy) -> ms = clamp(1200 + 900 * log10(1 + distanceLy), 1200, 4000)`.
  - `class StarTravel { start(from: Vector3, to: Entry, now); update(now) -> { position: Vector3, progress: 0..1, traveledLy, totalLy, done, target: Entry } | null; cancel(); get active }` — courbe ease-in-out ; un `start` pendant un vol repart de la position courante.
  - `SpaceEngine` : `view.system === 'neighborhood'` affiche le voisinage (preset caméra `'neighborhood'` : cible le Soleil, distance 30 al) ; `setData({ neighborhood: { stars } })` ; `travelTo(entryId)` ; événement `'travel'` `{ id, name, progress, traveledLy, totalLy } | null` (émis à chaque image d'un vol, `null` à la fin) ; à l'arrivée `'select'` `{ type: 'neighborhood-star', id, systemId }`. `isGalaxyMode()` reste faux en voisinage ; quitter le mode annule le vol.
  - Interaction : clic sur un point du voisinage → `travelTo` ; survol → infobulle avec le nom et la distance (« Sirius · 8,6 al ») ; molette = zoom libre (min 0,5 al, max 250 al).

- [ ] **Step 1: Write the failing tests**
  - `travelDuration(0) === 1200`, `travelDuration(8.6) ≈ 2084`, `travelDuration(1e6) === 4000`.
  - `StarTravel` : à mi-durée, `progress` = 0,5 et la position est au milieu du segment ; à la fin, `done` vrai et `traveledLy === totalLy`.
  - Re-ciblage : `start` vers B à mi-vol vers A → la première position du nouveau vol égale la dernière de l'ancien (Review Focus 3).
  - Moteur (helpers `fakeScheduler`) : `setView({ system: 'neighborhood' })` + `setData({ neighborhood: { stars } })`, `travelTo('hyg:1')`, avancer de 5 000 ms → un `'select'` `{ type: 'neighborhood-star', id: 'hyg:1', systemId: null }` et un dernier `'travel'` à `null`.
  - `travelTo` puis `setView({ system: null })` puis avancer → aucun `'select'` (Review Focus 4).
- [ ] **Step 2: Run** `npx jest __tests__/engine/StarTravel.test.js __tests__/engine/SpaceEngine.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** ; la boucle reste à 60 FPS pendant un vol (`isActive`).
- [ ] **Step 4: Run** `npm test` — Expected: tout vert.
- [ ] **Step 5: Commit** `feat(moteur): voyage d'étoile en étoile`.

### Task 7: Interface — entrée dans le voisinage, recherche, panneau de voyage

**Files:**
- Create: `hooks/useNeighborhoodData.js`, `components/NeighborhoodPanel.js`, `styles/NeighborhoodPanel.module.css`, `lib/search.js`
- Modify: `hooks/useFocusManager.js` (`focusNeighborhood`), `components/SpaceScene.js`, `components/HomePage.js`, `components/NavigationMenu.js` (entrée « Voisinage solaire »)
- Test: `__tests__/components/NeighborhoodPanel.test.js`, `__tests__/components/SpaceScene.test.js`, `__tests__/lib/search.test.js`

**Interfaces:**
- Consumes: Task 6 (`travelTo`, `'travel'`, `'select'` `neighborhood-star`), Task 2 (`/data/neighborhood.json`).
- Produces:
  - `useNeighborhoodData(active: boolean) -> { stars: Star[], status: 'idle'|'loading'|'ready'|'error' }` (un seul fetch, en cache module).
  - `focusNeighborhood()` : `selectedMilkyWay = 'Neighborhood'`, sélections remises à zéro. `SpaceScene` : `activeSystem = 'neighborhood'` dans ce cas ; `select` `galaxy-star` avec `systemId === 'solar'` → `focusNeighborhood` ; `select` `neighborhood-star` avec `systemId` → `focusStarSystem(systemId)`.
  - `normalizeName(s)` (minuscules, sans accents ni espaces superflus) ; `searchEntries(entries, query, limit = 8)` (commence par > contient).
  - `NeighborhoodPanel` : champ de recherche (8 suggestions, Entrée = première), compteur pendant un vol (« 3,2 / 8,6 al »), panneau d'arrivée (nom, type, distance au Soleil, bouton « Entrer dans le système » quand `hasPlanets`), message en cas d'erreur de chargement, ligne d'attribution HYG.
- [ ] **Step 1: Write the failing tests**
  - `searchEntries` : « vega » trouve « Véga », « prox » trouve « Proxima Centauri » en tête, requête vide → `[]` (Review Focus 5).
  - `SpaceScene` (moteur simulé) : `select` `{ type: 'galaxy-star', systemId: 'solar' }` → `focusNeighborhood` appelé, pas `focusStarSystem` ; `select` `{ type: 'neighborhood-star', systemId: 'exo_x' }` → `focusStarSystem('exo_x')`.
  - `NeighborhoodPanel` : choisir une suggestion appelle `onTravel(id)` ; `status: 'error'` affiche « Le catalogue d'étoiles n'a pas pu être chargé » et la recherche des systèmes NASA reste utilisable (Review Focus 5) ; la ligne « HYG Database (astronexus), CC BY-SA 4.0 » est présente.
- [ ] **Step 2: Run** `npx jest __tests__/lib/search.test.js __tests__/components` — Expected: FAIL.
- [ ] **Step 3: Implement** dans le style des menus existants (`styles/*.module.css`) ; le panneau n'est rendu qu'en mode voisinage.
- [ ] **Step 4: Run** `npm test` puis `npm run lint` — Expected: tests verts, 0 erreur de lint.
- [ ] **Step 5: Commit** `feat(interface): voisinage solaire, recherche et voyage`.

### Task 8: Vérification finale

**Files:**
- Modify: `ARCHITECTURE.md` (monde voisinage, données HYG et licence, conventions de coordonnées), `scripts/visual/parity.mjs` (scénario `12-voisinage`), références de parité.

- [ ] **Step 1:** `npm run build` — Expected: build OK.
- [ ] **Step 2:** parité : capturer `main` et la branche ; les scénarios de la vue galaxie (01, 02, 09) changent volontairement — vérifier à l'œil que seuls les marqueurs ont bougé, puis régénérer leurs références ; les autres sous 0,5 %. Le nouveau scénario `12-voisinage` produit une capture non vide.
- [ ] **Step 3:** `npm run bench -- --port 3202 --runs 3 --compare scripts/bench/out/reference.json` — Expected: temps et mémoire ≤ +10 % (le JSON n'est pas chargé au démarrage).
- [ ] **Step 4:** mettre à jour `ARCHITECTURE.md` ; `npm test` vert.
- [ ] **Step 5: Commit** `docs: architecture du voisinage solaire` et push.
