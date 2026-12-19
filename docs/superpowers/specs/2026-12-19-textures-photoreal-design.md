# Textures photoréalistes — design

Statut : validé par l'utilisateur (« Yes ») le 2026-12-19.

## Intention

En gros plan, les planètes doivent ressembler à de vraies photos, pas à un jeu vidéo.
Aujourd'hui : cartes 2K affichées « à plat » (ambiance 1,8 → presque pas de côté nuit),
aucun relief, aucune lumière de ville, aucun nuage ni reflet pour la Terre, atmosphère = voile
coloré ; lunes en 640×320 (sauf la Lune) ; exoplanètes peintes en taches sur canvas 256 px.

## Objectifs

1. **Système solaire** : cartes 4K chargées seulement quand on zoome sur une planète
   (2K actuelle au démarrage) ; vrai côté nuit avec terminateur doux ; relief (bump/normal)
   sur les rocheuses et les lunes ; halo d'atmosphère réaliste au limbe (Terre, Vénus, Mars,
   Titan ; Jupiter/Saturne/Uranus/Neptune légèrement).
2. **Terre** : nuages animés (couche séparée, rotation propre), lumières des villes côté nuit,
   reflet spéculaire sur les océans seulement (carte spéculaire).
3. **Saturne** : anneaux 8K→4K avec transparence réelle, ombre des anneaux sur la planète et
   ombre de la planète sur les anneaux.
4. **Lunes principales en 2K** depuis les mosaïques NASA/USGS (domaine public) :
   Io, Europe, Ganymède, Callisto, Titan, Encelade, Mimas, Rhéa, Dioné, Téthys, Japet, Triton,
   Charon ; Pluton (planète naine) aussi. Lune en 4K (LROC) au zoom.
5. **Exoplanètes** : surfaces générées par bruit fractal (continents/océans, bandes gazeuses
   turbulentes, glace, lave) selon le type visuel existant, la température et la taille —
   toujours déterministes (graine par système), mises en cache.
6. **Crédits** affichés : « Textures : Solar System Scope (CC BY 4.0), NASA / USGS ».

## Non-objectifs

- Pas de texture 8K servie au navigateur ; pas de géométrie déplacée (displacement) ;
  pas de diffusion atmosphérique physique complète (Rayleigh/Mie par rayon) — un shader de
  limbe suffit.
- Pas de changement des écrans hors planètes (galaxie, voisinage, catalogue sauf l'aperçu
  des exoplanètes qui réutilise la texture).

## Anti-objectifs (échec même si « ça marche »)

- Démarrage plus lent ou mémoire au démarrage > +10 % (bench).
- Saccade au moment du passage 2K → 4K (le chargement ne doit pas bloquer l'image).
- Côté nuit si noir qu'on ne voit plus la planète en vue d'ensemble.

## Contraintes

- Three.js 0.184, moteur `engine/` pur JS (pas de React, pas d'appel réseau hors `public/`).
- Fichiers préparés hors ligne par un script `scripts/data/build-textures.mjs` (téléchargement
  des sources, redimensionnement, JPEG/WebP) et committés dans `public/textures/`.
- Sources : Solar System Scope (CC BY 4.0, 8K redimensionnées en 4K), USGS Astrogeology
  (domaine public). Hôtes autorisés dans l'environnement.
- Parité visuelle : les scénarios planètes changent volontairement ; galaxie, voisinage,
  catalogue (hors exoplanètes) sous 0,5 %.

## Approches considérées

- **A — Matériaux Three standard enrichis (retenue)** : `MeshStandardMaterial`/`Phong` avec
  `normalMap`, `emissiveMap` (nuit), `specularMap`/`roughnessMap`, couche nuages séparée,
  halo par shader de Fresnel. Simple, rapide, testable avec le renderer simulé.
- B — Shader planète unique sur mesure (jour/nuit/nuages/diffusion dans un seul shader) :
  plus beau, mais gros code GLSL difficile à tester et à maintenir.
- C — Textures 8K partout : coûteux en réseau et mémoire, contraire aux anti-objectifs.

## Décisions de réalisation (mes choix, approuvés avec le design)

- Ambiance abaissée pour un vrai côté nuit, compensée par un léger éclairage d'appoint en vue
  d'ensemble (anti-objectif « trop noir ») — valeur réglée par vérification visuelle.
- Chargement 4K déclenché par la sélection/focus d'une planète, une seule fois, avec
  libération de la 2K après remplacement ; jamais sur mobile si `maxTextureSize < 4096`.
- Bruit fractal des exoplanètes calculé sur canvas 512 px (fBm 3D échantillonné sur la sphère
  pour éviter la couture), dans le même cache.

## Laissé au constructeur

Noms de fichiers, valeurs de bump/normal, intensités, découpage en tâches.
