# Moteur 3D modulaire — design

Date : 2026-12-18 · Branche : `refactor/moteur-3d` (partie de `perf/fluidite-etapes-1-2`)

## Intention

Rendre le code de SpaceOdyssey **maintenable et propre**, et poser la fondation des trois chantiers
qui suivent : (1) voisinage solaire réel + voyage étoile par étoile, (2) textures photoréalistes,
(3) galaxie complète. Ces chantiers ont besoin d'un moteur 3D qu'on peut piloter par commandes
(« ouvrir ce système », « voyager vers cette étoile »), ce que l'actuel `SolarSystemScene.js`
(3 845 lignes, un composant React, ~20 `useEffect` qui communiquent par refs) ne permet pas proprement.

Décision d'échelle pour la suite (prise par Claude, l'utilisateur n'a pas tranché) : échelle réelle
entre les étoiles, échelle compressée à l'intérieur de chaque système. Ce refactoring ne change pas
les échelles, mais l'API du moteur ne doit pas l'empêcher.

## Objectifs

- **Parité totale** : même rendu, mêmes interactions, mêmes performances qu'avant (mesurées).
- Logique 3D dans un **moteur en JavaScript pur** (`SpaceEngine`), indépendant de React.
- Composant React de la scène réduit à un **adaptateur mince** (~150-250 lignes).
- Fichiers courts à responsabilité unique (repère : < 400 lignes, aucun > 600).
- **Tests automatiques** sur la logique pure et le cycle de vie du moteur.
- Suppression du code mort.
- `CatalogView.js` (1 978 lignes) découpé en composants, même logique.

## Non-objectifs

- Aucune nouvelle fonctionnalité, aucun changement visuel.
- Pas de migration TypeScript (appel de Claude : JSDoc sur l'API publique du moteur suffit).
- Pas de React Three Fiber.
- `HomePage`, `NavigationMenu`, `Informations`, `useFocusManager` : on ne les touche que pour
  le branchement au nouveau composant.

## Anti-objectifs (échec même si « ça marche »)

- Une régression de fluidité ou de mémoire (le gain de la branche perf doit rester).
- Un état intermédiaire où l'app est cassée : **chaque commit doit builder et fonctionner**.
- Un moteur qui dépend de React, ou un composant React qui manipule directement Three.js.

## Approches considérées

| | Approche | Compromis |
|---|---|---|
| A | Extraire les fonctions pures, garder React comme chef d'orchestre | Rapide, peu risqué ; mais voyage / origine flottante / LOD resteraient pilotés par des refs |
| **B** | **Moteur `SpaceEngine` en JS pur + adaptateur React** | Frontière nette, testable, forme exacte des chantiers suivants ; plus de travail, fait par étapes |
| C | Réécriture React Three Fiber | Réécriture totale, risque élevé, contrôle de boucle/caméra moins fin |

**Choisie : B** (choix de l'utilisateur), réalisée incrémentalement en commençant par les extractions de A.

## Architecture cible

```
engine/
  SpaceEngine.js            façade publique : cycle de vie, commandes, événements
  config.js                 constantes (aujourd'hui en tête de SolarSystemScene.js)
  core/
    RenderLoop.js           boucle à FPS adaptatif, pause, onglet caché
    Renderer.js             création WebGLRenderer + resize (injectable pour les tests)
    events.js               petit émetteur d'événements
  camera/
    CameraRig.js            cible, distance visée/minimale, suivi, zoom vers curseur/pinch, vues prédéfinies
    GalaxyTransition.js     approche galaxie → système et intro du système solaire
  input/
    PointerInput.js         raycasting survol/clic, drag galaxie, tooltips
  worlds/
    GalaxyWorld.js          Voie lactée (image + annotations + étoiles flottantes), marqueurs d'étoiles, galaxie externe
    SolarSystemWorld.js     Soleil, planètes, astéroïdes, zone habitable
    MoonSystem.js           lunes de la planète hôte
    ExoSystemWorld.js       un système exoplanétaire (construit à la demande, libéré ensuite)
  materials/                starShader, exoPlanetTexture, atmosphere, clouds, rings, sprites (anneau de sélection, disque doux…)
  geometry/                 sphere, trailArc, moonShape (étirement + déformation), dashedCircle
  scale/                    échelles compressées (orbites, vitesses, lunes), distance pour une fraction d'écran
  utils/                    dispose, random (mulberry32, hash)
components/
  SpaceScene.js             adaptateur React (remplace SolarSystemScene.js)
  catalog/                  CatalogView découpé (carrousel, cartes, sphère texturée, listes…)
hooks/
  useMoonBodies.js          chargement des données des lunes (aujourd'hui fait dans la scène)
```

### API publique du moteur (contrat)

```js
const engine = new SpaceEngine(container, { rendererFactory? });
engine.on('select', ({ type, id, systemId }) => …);   // clic sur un objet
engine.on('proximityPlanet', (planetId | null) => …); // planète proche de la caméra
engine.on('transitionEnd', (phase) => …);

engine.setData({ planets, asteroids, starSystems, galaxies });   // idempotent, incrémental
engine.setMoons({ hostPlanet, moons, count });
engine.setView({
  system,                 // 'solar' | id d'exo-système | null (Voie lactée)
  selection,              // { planet, moon, asteroid } ou null
  externalGalaxy,         // objet galaxie ou null
  showHabitableZone, paused,
});
engine.resetView(); engine.topView(); engine.sideView(); engine.focusStar();
engine.dispose();
```

Règles :
- Le moteur **ne fait aucun appel réseau** et ne connaît pas React.
- `setView` est déclaratif : le moteur compare à l'état précédent et déclenche transitions/focus.
- L'adaptateur React traduit props → `setData` / `setView` / commandes (les « nonces » actuels
  deviennent des appels de commande) et événements → callbacks existants (`focusPlanet`, etc.).
- Chaque *world* expose `build()`, `update(dt, now, ctx)`, `getInteractiveObjects()`, `dispose()`.

### Code mort à supprimer

- Branche `USE_3D_GALAXY` (galaxie 3D procédurale désactivée, ~400 lignes) et tout ce qui n'y sert qu'elle.
- Props `viewMode` / `catalogSort` de la scène et le tri « catalogue » dans la boucle (jamais transmis par `HomePage`).

## Outillage

- Tests : mettre à jour `@testing-library/react` (→ 16) et Jest pour React 19 ; supprimer le
  besoin de `--legacy-peer-deps`. Garder un seul gestionnaire de paquets (appel de Claude : **npm**,
  supprimer `yarn.lock` ; deux fichiers de verrouillage rendent le choix de Vercel ambigu).
- Lint : `next lint` n'existe plus en Next 16 → ESLint 9 en config « flat » avec `eslint-config-next`.
- Script `npm test` et `npm run lint` qui passent.

## Tests

- **Unitaires (Jest, sans WebGL)** : échelles compressées, distance pour fraction d'écran, déformation
  des lunes (déterminisme), textures procédurales (seed → même sortie), `dispose` (tout est libéré),
  émetteur d'événements, comparaison d'état de `setView`.
- **Moteur avec renderer factice** (injecté) : `setData` puis `setView({ system })` construit un seul
  exo-système et libère le précédent ; `dispose` vide la scène ; pas d'erreur sur séquences de commandes.
- **Parité visuelle (Playwright, données simulées)** : scénarios scriptés sur l'ancienne et la nouvelle
  version (accueil Voie lactée, système solaire, focus planète + lunes, exo-système, exoplanète, retour,
  catalogue, vues dessus/côté/reset) ; captures comparées, les animations étant figées par une graine
  et un temps contrôlé (hook de test `window.__SPACE_TEST__`, inactif en production).
- **Perf** : même banc que la branche perf (temps d'affichage, mémoire) — pas pire qu'avant.

## Étapes (chaque étape = un ou plusieurs commits, app fonctionnelle)

1. Outillage (Jest, ESLint, gestionnaire de paquets) + banc de parité Playwright sur la version actuelle.
2. Extraction des fonctions pures (`config`, `scale`, `geometry`, `materials`, `utils`) + tests.
3. Suppression du code mort.
4. Création de `SpaceEngine` et des *worlds* en y déplaçant la logique du gros `useEffect` et des effets.
5. Adaptateur `SpaceScene.js` + `useMoonBodies`, suppression de `SolarSystemScene.js`.
6. Découpage de `CatalogView`.
7. Parité visuelle + perf + build, mise à jour de `ARCHITECTURE.md`.

## Décisions complémentaires (appels de Claude après relecture)

- **Banc de perf** : les scripts utilisés pour la branche perf (Playwright, données simulées :
  400 systèmes, délais réseau imités) sont versionnés dans `scripts/bench/`. Base de référence
  mesurée sur la version actuelle à l'étape 1. Tolérance : temps d'affichage et mémoire
  **pas plus de 10 % moins bons** que la référence (moyenne de 3 passages).
- **Hook de test sur l'ancienne version** : autorisé. Premier commit de l'étape 1 = ajout de
  `window.__SPACE_TEST__` (graine aléatoire + horloge contrôlée) dans `SolarSystemScene.js`, actif
  uniquement si la page est ouverte avec `?test=1` ; comportement inchangé sinon. Les captures de
  référence sont prises après ce commit.
- **`StarCanvas.js`** (petit rendu Three.js des étoiles dans le catalogue) : hors périmètre de
  l'anti-objectif, c'est un widget d'interface autonome. Il est déplacé tel quel dans `catalog/`.
- **Où tourne la parité** : en local (pas de CI dans le dépôt), via `npm run test:visual`.
  Captures de référence non versionnées (générées depuis le commit de référence), comparaison
  avec tolérance de pixels adaptée au rendu logiciel. Chaque commit : `npm run lint`, `npm test`,
  `npm run build` doivent passer.
- **Branches et déploiement** : `refactor/moteur-3d` part de `perf/fluidite-etapes-1-2` et y sera
  proposée en PR (ou dans `main` si la branche perf est fusionnée avant). Le projet Vercel n'impose
  pas de commande d'installation : la suppression de `yarn.lock` est sans risque, et la
  prévisualisation Vercel de la branche servira de vérification finale avec les vraies données.

## Laissé au constructeur

Noms et découpage exacts des fichiers internes, structure des tests, détail de l'émetteur
d'événements, découpage fin de `CatalogView`, tolérance de comparaison des captures.
