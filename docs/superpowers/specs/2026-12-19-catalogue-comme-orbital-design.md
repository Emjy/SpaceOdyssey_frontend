# Catalogue = vue orbitale — design

## Intention
L'utilisateur veut que les corps célestes du catalogue soient rendus exactement comme dans la vue
orbitale : planètes du système solaire, lunes et exoplanètes. Aujourd'hui le catalogue fait défiler
une carte plate dans un disque CSS (pas de courbure, d'éclairage, de côté nuit, de nuages, de halo,
d'ombres d'anneaux) et dessine les exoplanètes avec un autre algorithme 2D.

## Objectifs
- Même rendu qu'en orbite : mêmes fonctions de construction (maillage, textures 2K, cartes de la Terre,
  halo, anneaux et leurs ombres, vagues, nuages ; textures fBm et couches des exoplanètes ; textures,
  relief et vraies formes des lunes, dont Phobos et Deimos en 3D).
- Corps qui tournent lentement, éclairés du haut à gauche (comme le reflet CSS actuel).
- Fluide avec beaucoup d'éléments (Jupiter : ~95 lunes) et sans multiplier les contextes WebGL.

## Non-objectifs
- Pas de 4K dans le catalogue. Étoiles inchangées (déjà en 3D via StarCanvas).

## Approches
1. **Un contexte WebGL partagé** qui rend chaque aperçu à tour de rôle et le recopie dans le canvas 2D
   de l'élément — **choisie** : nombre d'éléments illimité, un seul contexte.
2. Un contexte WebGL par élément (comme StarCanvas) : limite des navigateurs (~16 contextes) dépassée
   avec les lunes de Jupiter.
3. Images pré-rendues : pas d'animation, et ce ne serait plus « le même » rendu.

## Conception
- `engine/bodies/` : fabriques partagées par les mondes et le catalogue —
  `buildSolarPlanetBody(cfg)`, `applySolarSurface(body, name, loadTexture)` (2K + cartes de la Terre),
  `buildExoPlanetBody(cfg, index, seed)`, `buildMoonBody(moon, size, loaders)`. `SolarSystemWorld`,
  `ExoSystemWorld` et `MoonSystem` les utilisent : une seule source de vérité.
- `engine/preview/` : `PreviewRenderer` (un `WebGLRenderer` hors écran, boucle unique, rend les
  aperçus visibles à 30 i/s dans leur canvas 2D) et `BodyPreview` (scène, caméra, lumière, corps,
  rotation, mise à jour des halos, ombres d'anneaux, vagues).
- `components/catalog/BodyCanvas.js` : canvas 2D enregistré auprès du rendu partagé ; visible
  seulement quand il est à l'écran (IntersectionObserver). `BodyVisual` le choisit pour planètes,
  lunes et exoplanètes ; la vignette CSS reste en secours (pas de WebGL, ou en attendant).
- Exoplanètes : l'algorithme 2D du catalogue (`drawExoPlanetCanvas`) n'est plus utilisé.

## Contraintes
Tests Jest sans WebGL (rendu injecté), parité et bench du moteur inchangés.
