# Voisinage solaire réel — design

Date : 2026-12-19 · Branche : `feat/voisinage-solaire` · Statut : validé par l'utilisateur

## Intention

Aujourd'hui, la carte de la galaxie est décorative : chaque système d'exoplanètes est rangé sur
un bras d'après un hachage de son nom (`hostnameToGalaxyConfig`, `lib/exoplanetUtils.js`), et les
étoiles sans planète connue (Sirius, Véga…) n'existent pas. L'utilisateur veut voir les étoiles
connues à leur vraie position et leur vraie distance, et voyager de l'une à l'autre : une vraie
sensation de distance et de place dans l'espace. C'est le premier des trois chantiers (voisinage,
textures réalistes, galaxie complète) ; la galaxie complète réutilisera ce monde, ce voyage et
cette gestion des échelles.

## Ce que l'utilisateur voit

- Un **nouveau niveau « Voisinage solaire »**, entre la galaxie et les systèmes. On y arrive en
  zoomant/cliquant sur le Soleil dans la vue galaxie. C'est une vue 3D de ~100 années-lumière
  autour du Soleil.
- **Les étoiles** : toutes celles du catalogue HYG à moins de 100 al (≈ 4 060), colorées selon
  leur type (indice de couleur B-V), taille selon leur éclat. Les plus brillantes, celles qui ont
  un nom propre (≈ 140) et tous les systèmes à planètes portent une étiquette ; le nombre
  d'étiquettes affichées à la fois est limité pour rester lisible.
- **Les systèmes à planètes** (NASA) à moins de 100 al sont à leur vraie position, signalés par un
  anneau. Ceux au-delà restent sur la carte de la galaxie, mais à leur **vraie direction et
  distance** depuis le Soleil (fin du placement par hachage).
- **Le voyage** : clic sur une étoile → la caméra vole jusqu'à elle ; un compteur affiche la
  distance parcourue en années-lumière. À l'arrivée, un panneau montre l'étoile (nom, type,
  distance au Soleil). Si l'étoile a des planètes (Soleil compris), on entre dans son système
  comme aujourd'hui.
- **Une recherche par nom** (« Proxima », « TRAPPIST-1 », « Sirius ») qui lance le voyage.
- **La source est citée** dans l'app : « Étoiles : HYG Database (astronexus), CC BY-SA 4.0 ».

## Objectifs

- Positions réelles : coordonnées galactiques (plan galactique horizontal, cohérent avec la vue
  galaxie). **Échelle réelle entre les étoiles, compressée dans chaque système** (décision déjà
  prise, l'échelle des systèmes ne change pas).
- Voyage fluide d'étoile en étoile, recherche, entrée dans les systèmes à planètes.
- Aucun ralentissement de l'ouverture de l'app : les données du voisinage ne sont chargées qu'en
  entrant dans ce niveau.

## Non-objectifs

- Les données Gaia et les étoiles au-delà de 100 al (hormis les systèmes NASA sur la carte de la
  galaxie) : c'est le chantier « galaxie complète ».
- Le mouvement propre des étoiles dans le temps, les orbites des étoiles doubles.
- Les textures réalistes des planètes (chantier séparé).
- Une refonte de l'interface mobile.

## Anti-objectifs (échec même si ça marche)

- Présenter une position inventée comme réelle : une étoile sans distance fiable n'apparaît pas.
- Ralentir l'ouverture de l'app ou la fluidité actuelle (banc : +10 % maximum, comme le refactor).
- Casser les vues existantes (système solaire, exo-systèmes, catalogue, galaxies externes).

## Contraintes

- Moteur pur JS dans `engine/` (aucun import React, aucun `fetch`) ; le voisinage est un nouveau
  « monde » qui respecte le contrat des mondes décrit dans `ARCHITECTURE.md`. Le chargement des
  données se fait côté React/hook et est poussé au moteur via `setData`.
- Une étoile = un point dans un seul `THREE.Points` (un appel de dessin) ; sélection par
  raycaster sur les points.
- Mode test `?test=1` déterministe conservé.
- Le catalogue HYG est sous **CC BY-SA 4.0** : attribution obligatoire, et le fichier dérivé
  reste sous la même licence (le signaler dans le fichier et dans `ARCHITECTURE.md`).
- L'archive d'exoplanètes NASA est bloquée depuis ce conteneur : les tests utilisent des données
  factices ; la vraie requête tourne sur Vercel.

## Approches envisagées

1. **Fichier statique précalculé (retenue).** Un script lit le CSV HYG (raw.githubusercontent.com,
   accessible), garde les étoiles ≤ 100 al, convertit en coordonnées galactiques en années-lumière
   et écrit un JSON compact versionné dans le dépôt (~160 Ko, chargé à la demande). Rapide,
   hors-ligne, déterministe, testable.
2. Requête en direct à un service (Gaia, SIMBAD) à chaque visite : données plus riches mais hôtes
   bloqués ici, lenteur, dépendance réseau. Écartée.
3. Liste écrite à la main d'une centaine d'étoiles célèbres : simple mais pas d'impression de
   « nuage » réel, et l'utilisateur a validé les milliers d'étoiles. Écartée.

## Décisions de réalisation

- Script `scripts/data/build-neighborhood.mjs` → `public/data/neighborhood.json` (commité).
  Champs par étoile : id, nom (proper ou désignation Bayer/Flamsteed/Gliese/HD), x, y, z
  galactiques en al, magnitude apparente et absolue, indice B-V, type spectral, identifiants
  HIP/HD/Gliese pour l'appariement.
- Requête NASA : ajout des colonnes `ra` et `dec` ; position galactique calculée depuis
  ra/dec/`sy_dist`. Les systèmes NASA sont appariés aux étoiles HYG (identifiant HD/HIP, sinon
  proximité de position) pour qu'une étoile à planètes n'apparaisse qu'une fois.
- Le clic sur le Soleil dans la vue galaxie ouvre le voisinage ; dans le voisinage, le clic sur le
  Soleil ouvre le système solaire. Le clic sur un système lointain dans la galaxie entre toujours
  directement dans son système.
- Les scénarios de parité visuelle touchant la vue galaxie changeront volontairement (marqueurs
  à leur vraie place) : leurs références sont régénérées et l'écart est noté.

## Laissé au constructeur

Durée et courbe du vol (proportionnelles au logarithme de la distance, par exemple), règle exacte
de choix des étiquettes visibles, unité interne de la scène, forme du panneau d'arrivée et de la
recherche (dans le style des menus existants), seuil d'appariement HYG ↔ NASA, conversion B-V →
couleur.
