# Catalogue = vue orbitale — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** rendre planètes, lunes et exoplanètes du catalogue avec exactement le code de la vue orbitale.

**Architecture:** fabriques de corps partagées (`engine/bodies/`), un rendu WebGL hors écran unique
(`engine/preview/`) qui recopie chaque aperçu dans un canvas 2D, un composant `BodyCanvas` dans le catalogue.

**Tech Stack:** Three.js 0.184, React 19, Jest 29 (jsdom, jest-canvas-mock).

**Spec:** `docs/superpowers/specs/2026-12-19-catalogue-comme-orbital-design.md`

## Global Constraints
- Aucune 4K dans le catalogue ; un seul contexte WebGL pour tous les aperçus.
- Parité du moteur (`scripts/visual/out/reference-textures`) : 01–07, 09–12 < 0,5 % ; 08 (catalogue) change : vérifier à l'œil.
- Bench ≤ +10 % ; commits en français.

## Review Focus
1. Un aperçu démonté pendant le chargement d'une texture : texture libérée, pas d'erreur.
2. Beaucoup d'éléments (95 lunes) : seuls les visibles sont rendus ; mémoire libérée au démontage.
3. Pas de WebGL (ou échec de création) : la vignette CSS reste, aucune exception.
4. Les mondes orbitaux gardent exactement leur comportement (parité 01–07 identique).
5. Exoplanète du catalogue et en orbite : même texture (même graine).

---

### Task 1: Fabriques de corps partagées
**Files:** Create `engine/bodies/solarPlanet.js`, `engine/bodies/exoPlanet.js`, `engine/bodies/moon.js`; Modify `SolarSystemWorld.js`, `ExoSystemWorld.js`, `MoonSystem.js`; Test `__tests__/engine/bodies.test.js`.
**Produces:**
- `buildSolarPlanetBody(cfg) → { tiltGroup, mesh, halo, ring, shadow }` (maillage 48, nuit, halo, anneau, ombres).
- `applySolarBase(body, set, tex)`, `applyEarthExtra(kind, body, tex)` (kind ∈ night|specular|normal|clouds) — utilisés par `SolarSystemWorld` et l'aperçu.
- `loadSolarSurface(body, name, loadTexture, isAlive) → void` : 2K + cartes de la Terre (aperçu).
- `buildExoPlanetBody(cfg, index, sysSeed) → { tiltGroup, mesh, atmosphere, clouds, ring }` et `applyExoTexture(mesh, cfg, index)`.
- `buildMoonBody(moon, size) → { mesh, halo }` ; texture/forme : `loadMoonSurface(mesh, id, { loadTexture, loadShape, isAlive })`.
- Steps: tests (structure : Saturne a ring+shadow+halo, Terre a nightLights, exo à nuages/anneaux, Titan halo) RED → extraire → GREEN → suite complète verte (comportement des mondes inchangé) → commit.

### Task 2: Rendu partagé des aperçus
**Files:** Create `engine/preview/PreviewRenderer.js`, `engine/preview/BodyPreview.js`; Test `__tests__/engine/preview.test.js`.
**Produces:**
- `new BodyPreview({ kind: 'planet'|'exo'|'moon', body, loadTexture?, loadShape? })` : `.scene`, `.camera`, `.update(dt)`, `.dispose()`.
- `getPreviewRenderer({ rendererFactory? }) → { register(canvas, preview) → unregister, setVisible(canvas, bool) }` ; une boucle rAF, 30 i/s, rend chaque aperçu visible dans une zone (scissor) puis `drawImage` dans son canvas ; `null` si WebGL indisponible.
- Tests : Terre → nuit/nuages demandés ; Saturne → anneau + ombres ; exo → texture de même graine que l'orbite ; lune Phobos → forme demandée ; démontage pendant chargement → texture libérée ; renderer : seuls les visibles rendus, unregister libère, factory qui lève → null.

### Task 3: Composant catalogue
**Files:** Create `components/catalog/BodyCanvas.js`; Modify `BodyVisual.js`; Test `__tests__/components/catalog.test.js`.
- `BodyCanvas({ body, kind, size })` : canvas 2D (DPR ≤ 2), enregistrement à l'affichage, IntersectionObserver, retour à la vignette CSS si le rendu partagé est `null`.
- `BodyVisual` : planète solaire, lune, exoplanète → `BodyCanvas` par-dessus la vignette CSS (qui reste en secours) ; anneaux 3D (plus de `RingCanvas` pour ces cas).
- Tests : BodyCanvas monté → register appelé ; démonté → unregister ; rendu null → vignette seule.

### Task 4: Vérification et documentation
- `npm test`, `npm run lint`, build, parité (08 à l'œil), bench, capture du catalogue (Terre, Saturne, lunes de Jupiter, exoplanète) ; `ARCHITECTURE.md` (section catalogue) ; commit, push.
