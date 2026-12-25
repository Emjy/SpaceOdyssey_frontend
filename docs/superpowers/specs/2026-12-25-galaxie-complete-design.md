# Galaxie complète et navigable — design

Date : 2026-12-25 · Branche de travail : `feat/galaxie-complete` (à créer depuis `main`) ·
Statut : approche et design validés par l'utilisateur (« un seul espace »)

Ce document est autonome : il est écrit pour être repris dans une autre session ou un autre
compte, sans accès à la conversation d'origine. Le plan d'exécution est
`docs/superpowers/plans/2026-12-25-galaxie-complete.md` (même branche).

## Intention

Aujourd'hui, la Voie lactée est une **photo** posée à plat (`/milkyway_background.jpg`,
`engine/worlds/GalaxyWorld.js`). On ne peut pas y zoomer (la molette est ignorée en vue galaxie,
`engine/input/sceneInteraction.js`), et la caméra reste figée au-dessus du centre. Les systèmes
d'exoplanètes y sont placés à leur vraie position (`toGalaxyMap`, `engine/geometry/galacticMap.js`),
mais à cette échelle (1 unité ≈ 406 al) **les 756 systèmes réels tiennent dans un rond d'environ 35 px
autour du Soleil et 754 se chevauchent** : l'utilisateur ne peut plus cliquer sur les étoiles. Le
voisinage solaire (100 al autour du Soleil) est un écran à part, dans une autre échelle
(`engine/worlds/NeighborhoodWorld.js`, 1 unité = 1 al).

L'utilisateur veut :

1. remplacer la photo par une **galaxie simulée**, réaliste, dont il a validé l'exemple :
   `docs/superpowers/specs/assets/2026-12-25-galaxie-exemple-valide.html` (à ouvrir dans un
   navigateur ; c'est la référence visuelle) ;
2. pouvoir **zoomer, dézoomer et voyager librement**, « juste comme ça » ;
3. que le voisinage solaire « ne fasse plus un gros paquet » ;
4. pouvoir **cliquer sur les étoiles** des systèmes d'exoplanètes.

Décision de l'utilisateur : **un seul espace continu**. On zoome depuis la galaxie entière
(~100 000 al) jusqu'aux étoiles à quelques années-lumière du Soleil sans changer d'écran. Le
voisinage solaire n'est plus un niveau séparé : c'est ce qu'on voit de près.

## Ce que l'utilisateur voit et fait

- **À l'ouverture** : la galaxie simulée, vue de dessus et légèrement inclinée (comme la vue
  « Vue d'ensemble » de l'exemple). On voit la lueur des étoiles non résolues, la poussière sombre
  le long des bras, les régions roses de formation d'étoiles, le bulbe et la barre centrale,
  Sagittarius A* au centre. Le Soleil est marqué (« Soleil — vous êtes ici »), et les quatre grands
  bras portent leur nom.
- **Molette / pincement** : zoom vers le point sous le curseur, sur toute la plage (galaxie entière
  ↔ ~0,5 al). **Glisser (clic gauche, un doigt)** : déplace la vue dans le plan de la galaxie.
  **Clic droit glissé, ou deux doigts** : fait pivoter la vue (jusqu'à voir la galaxie par la
  tranche).
- **En zoomant**, la galaxie se densifie : la lueur et la poussière s'effacent progressivement et
  laissent place aux étoiles individuelles. Le bras d'Orion (local) puis le champ d'étoiles proche
  du Soleil apparaissent. Sous ~1 000 al, les **4 060 étoiles réelles du voisinage (HYG)**
  apparaissent avec leurs noms (Sirius, Véga, Proxima…), comme dans le voisinage actuel.
- **Systèmes d'exoplanètes** (NASA, ~830 systèmes, dont ~760 au-delà de 100 al) : tous affichés à
  leur **vraie position**, avec une **taille fixe à l'écran** (ils ne grossissent pas en zoomant).
  Survol : le nom s'affiche. Clic : on prend **le système le plus proche du curseur** (rayon de
  prise ~14 px CSS). S'il y en a plusieurs dans ce rayon, une **petite liste** s'ouvre près du
  curseur (« 14 systèmes ici » + noms, triés par distance au Soleil) et on choisit.
- **Choisir un système** (clic, liste, menu « Étoiles », recherche) : la caméra **vole jusqu'à
  l'étoile** dans l'espace, puis plonge dans le système (transition actuelle : voile qui
  s'assombrit, ouverture du système). **Revenir à la galaxie** (fil d'Ariane « Voie Lactée »)
  ramène la caméra **près de l'étoile qu'on vient de quitter**, pas à la vue d'ensemble.
- **Choisir une étoile sans planète** (clic, recherche) : la caméra vole jusqu'à elle et affiche la
  fiche d'arrivée actuelle (nom, type, distance au Soleil), comme dans le voisinage actuel.
- **Recherche** (panneau actuel du voisinage, `components/NeighborhoodPanel.js`) : disponible en
  permanence dans la Voie lactée ; elle cherche dans les étoiles HYG et dans tous les systèmes
  NASA ; le compteur de voyage (« Vers Sirius · 3,2 / 8,6 al ») est conservé.
- **Boutons** (au-dessus de la scène, en vue Voie lactée) : « Vue d'ensemble », « Par la tranche »,
  « Aller au Soleil ». Les touches actuelles restent : `r` = vue d'ensemble.
- **Repères nommés** (étiquettes HTML ou sprites, visibles selon la distance, comme dans
  l'exemple) : Soleil, Sagittarius A*, les 4 bras, bras d'Orion, Pléiades (444 al), nébuleuse
  d'Orion (1 344 al), nébuleuse de la Carène (7 500 al), Proxima du Centaure (4,2 al). Placés à
  leurs **vraies coordonnées** (ascension droite / déclinaison / distance converties par
  `equatorialToGalactic`), pas aux positions approximatives de l'exemple.
- **Menu « Étoiles » / entrée « Voisinage solaire »** : l'entrée reste, mais au lieu d'ouvrir un
  écran séparé elle fait **voler la caméra jusqu'au Soleil, à l'échelle du voisinage** (~32 al,
  comme le preset `neighborhood` actuel).
- **Galaxies externes** (Andromède…, menu des galaxies) : inchangées (image). Quand une galaxie
  externe est affichée, toutes les couches de la Voie lactée sont masquées.

## Objectifs

- Rendu fidèle à l'exemple validé (mêmes couches, mêmes couleurs, même modèle de densité).
- Un seul espace, à l'échelle réelle **1 unité de scène = 1 année-lumière**, origine au Soleil,
  repère galactique de l'application (voir « Repère »).
  Mesure faite sur les données réelles du 2026-12-25 : 756 systèmes au-delà de 100 al, distances
  p10 / p50 / p90 / max = 194 / 1 498 / 3 670 / 7 616 al ; plus proche voisin dans le plan
  p10 / p50 / p90 = 8 / 28 / 88 al. Séparer les systèmes demande donc de voir ~30 al par
  quinzaine de pixels, soit une caméra à quelques centaines d'al. Les données existantes (voisinage HYG,
  systèmes NASA) s'y placent sans conversion.
- Toutes les étoiles d'exoplanètes cliquables, à toute distance de zoom.
- Navigation fluide : 60 i/s visés sur ordinateur, ≥ 30 i/s sur un téléphone récent.
- Ouverture de l'app pas plus lente qu'aujourd'hui (bench, voir « Vérifications »).

## Non-objectifs

- Pas d'étoiles Gaia réelles au-delà de 100 al dans cette version (prévu plus tard) : la structure
  de la galaxie reste un **modèle** ; seules les étoiles HYG (< 100 al) et les systèmes NASA sont
  réels.
- Pas de changement des systèmes planétaires (échelles compressées internes inchangées), du
  catalogue, des galaxies externes, des textures des planètes.
- Pas de rotation physique de la galaxie (les positions réelles doivent rester fixes ; l'actuelle
  rotation continue du disque, `GALAXY_ROTATION_SPEED`, disparaît).

## Anti-objectifs (échec même si « ça marche »)

- Retrouver un paquet d'étoiles inséparables, à n'importe quel niveau de zoom.
- Une couture visible (saut, fondu noir, changement d'écran) entre galaxie et voisinage.
- Bloquer le premier affichage plusieurs secondes pour générer la galaxie.
- Une galaxie floue ou pixelisée en zoomant (c'est ce qui disqualifie la photo).
- Inventer des positions : un système sans coordonnées réelles n'est pas affiché dans l'espace
  (il reste accessible par le menu, comme aujourd'hui).

## Contraintes et existant à respecter

- Stack : Next.js 16, React 19, Three.js 0.184, Jest 29 (jsdom), ESLint 9, Playwright
  (swiftshader). Le moteur (`engine/`) est du JavaScript pur, **sans React ni appel réseau**
  (règle d'`ARCHITECTURE.md`).
- Contrat des mondes (`ARCHITECTURE.md`) : `update(frame)`, `getInteractiveObjects()`,
  `setVisible(bool)`, `dispose()` ; `frame = { now, deltaMs, deltaFrames, damp }`.
- Façade unique `SpaceEngine` (`engine/SpaceEngine.js`) : l'interface React ne parle qu'à elle
  (événements `select`, `tooltip`, `travel`, `overlay`, `neighborhoodEntries`…).
- Code et commentaires en français, comme le reste du dépôt. Tests d'abord (TDD).
- Performance (`ARCHITECTURE.md`, « Règles de performance ») : géométries et matériaux partagés,
  libération GPU au `dispose`, FPS adaptatif au repos (`GALAXY_IDLE_FPS`).

### Repère (point à corriger)

Le repère galactique de l'application (`lib/astro/coordinates.js`) est
x → centre galactique, y → pôle nord galactique, z → l = 90°. Il est obtenu en **échangeant**
deux axes du repère galactique standard (X → centre, Y → l = 90°, Z → pôle nord) : il est donc
**indirect (miroir)** dans Three.js, qui est direct. Aujourd'hui cela passe inaperçu ; dans un
espace continu avec une galaxie qui tourne dans le bon sens et des bras qui s'enroulent dans le
bon sens, le miroir se voit.

**Décision (à valider à la relecture, proposée par l'auteur du design)** : corriger le repère en
prenant **z → l = 270°** (`z = −yg`), ce qui le rend direct, et régénérer
`public/data/neighborhood.json` (`npm run data:neighborhood`) ou, à défaut, en inverser le signe
de `z` par un script. Conséquence attendue : la vue du ciel depuis le Soleil n'est plus en miroir.
Vu depuis le pôle nord galactique (y+), la Voie lactée tourne alors dans le sens des aiguilles
d'une montre et les bras sont traînants (ils s'enroulent vers l'extérieur dans le sens inverse de
la rotation). Un test doit le vérifier (voir « Vérifications »).

## Approches envisagées

1. **Un seul espace continu (choisie par l'utilisateur)** : un monde « Voie lactée » à 1 unité =
   1 al, qui contient la galaxie simulée, les systèmes NASA et, de près, les étoiles HYG.
   Plus de travail (échelle de 1 à 10⁵, niveaux de détail, précision numérique), mais c'est
   exactement « zoomer et voyager juste comme ça ».
2. **Deux vues reliées** : galaxie simulée d'un côté, voisinage actuel de l'autre, avec un fondu
   enchaîné au passage. Plus rapide, mais laisse une couture (anti-objectif). Écartée.
3. **Garder la photo et seulement zoomer** : la photo devient floue dès un zoom ×10 ; or il faut
   un zoom ×45 au minimum pour séparer les étoiles. Écartée.

## Le design retenu

### Mondes et modules

- `engine/geometry/milkyWayModel.js` (nouveau, pur, testé) : le modèle de densité de l'exemple
  — `model(x, z)` → `{ r, disk, bulge, arms, dust }`, `armAngle(arm, r)`, `ARMS` (noms,
  décalages, poids), constantes `PITCH`, `R0`, `BAR`, bruit `fbm`. On garde ses formes et son
  rendu (largeur des bras, grumeaux, poussière décalée, bulbe, barre), son unité interne
  (1 = 100 al) et une fonction d'échelle vers les années-lumière. Toute la galaxie est translatée
  et tournée pour que le Soleil soit à l'origine et le centre galactique dans la direction +x, à
  26 000 al.
- **La réalité astronomique prime sur l'exemple** (choix de l'auteur du design, cohérent avec la
  demande répétée de l'utilisateur d'un rendu « réaliste ») : la relecture a montré que dans
  l'exemple, le long de la direction du Soleil, la crête du bras de Persée est à l'**intérieur**
  (R ≈ 17 300 al) et celle du Sagittaire à l'**extérieur** (R ≈ 31 200 al), que les bras sont
  menants au lieu de traînants, et que la barre fait ~75° avec la ligne Soleil–centre au lieu de
  ~27°. Un miroir ou une rotation ne change pas l'ordre radial : il faut **ajuster les paramètres
  de placement** (`sunT`, décalages des bras `off`, angle `BAR`, et la symétrie pour le sens
  d'enroulement) jusqu'à ce que les tests suivants passent, en gardant le rendu d'ensemble de
  l'exemple :
  - le Soleil est entre le bras du Sagittaire–Carène (à l'intérieur, crête à ~5 000–6 500 al du
    Soleil vers le centre) et le bras de Persée (à l'extérieur, crête à ~6 000–7 000 al du Soleil
    vers l'anticentre) ; le bras d'Orion (éperon local) passe par le Soleil ;
  - la barre fait ~27° (±10°) avec la ligne Soleil–centre, son extrémité proche du Soleil du côté
    des longitudes galactiques positives (premier quadrant, l entre 0° et 90°) ;
  - vue depuis le pôle nord galactique (y+, repère corrigé), la rotation est horaire et les bras
    sont traînants.
  Les noms des quatre bras sont conservés ; si un ajustement les permute, renommer plutôt que
  d'inverser la géométrie. Capturer la vue d'ensemble avant / après pour l'utilisateur.
- `engine/worlds/MilkyWayWorld.js` (nouveau ; remplace la partie « Voie lactée » de
  `GalaxyWorld`) : couches de rendu (ci-dessous), marqueurs des systèmes, repères nommés, niveaux
  de détail selon la distance caméra. `GalaxyWorld` ne garde que les galaxies externes (image),
  ou est fusionné — au choix du constructeur, tant que la façade reste simple.
- `NeighborhoodWorld` : conservé comme **couche** de l'espace (même repère, déjà 1 unité = 1 al,
  déjà origine au Soleil) ; son opacité dépend de la distance caméra. Ses anneaux de systèmes
  < 100 al sont remplacés par les marqueurs communs des systèmes (une seule façon de cliquer).
- `engine/camera/CameraRig.js` : nouveau mode `'milkyway'` (remplace `'galaxy'` et
  `'neighborhood'`) : distances min/max ~0,5 al / ~150 000 al. **Ancrage** : le zoom vise le
  système ou l'étoile survolé(e) s'il y en a un sous le curseur (rayon de prise écran), sinon le
  point du plan perpendiculaire au regard passant par la cible actuelle (comportement actuel de
  `zoomAt`) — ainsi les étoiles loin du plan galactique restent atteignables, et la vue par la
  tranche fonctionne. Le **déplacement** se fait dans le plan de l'écran à la profondeur de la
  cible (`screenSpacePanning`), pas dans le plan galactique. Zoom zoom vers le curseur
  **multiplicatif** (le cran doit permettre de parcourir toute la plage en ~8 s de molette
  continue ; un cran fixe de 6 % demanderait ~200 crans), déplacement dans le plan, rotation.
  Presets `'milkyway-overview'`, `'milkyway-edge'`, `'milkyway-sun'`. Plans de coupe `near`/`far`
  de la caméra **adaptés à la distance** à chaque image (par ex. near = d/1000, far = d×50 +
  marge, bornés), sinon les étoiles proches sont coupées ou la profondeur déborde.
- Vols : `StarTravel` (déjà là, vol de la cible caméra en al) est réutilisé pour tous les vols ;
  `GalaxyTransition` est adaptée pour partir de n'importe où (vol jusqu'à l'étoile, puis plongée
  et voile). Les presets volent aussi (pas de saut).

### Couches de rendu de la Voie lactée (reprises de l'exemple)

| Couche | Exemple | Visible |
|---|---|---|
| Lueur des étoiles non résolues (texture 1024², additive) | `glow` | de loin ; s'efface sous ~11 500 al de distance caméra (formule de l'exemple : `f = clamp((d − 25)/90)` en unités de 100 al) |
| Poussière (texture 1024², normale) | `dustP` | idem |
| Régions HII roses | peintes dans `glow` | idem |
| Étoiles du disque (30 000) + géantes bleues (700) | `stars`, `giants` | toujours ; taille fixe à l'écran |
| Bulbe en cacahuète (30 000) | `bul` | toujours |
| Bras d'Orion local (5 000) | `cloud(5000…)` | sous ~60 000 al |
| Champ proche du Soleil (4 000, ~300 al) | `cloud(4000…)` | sous ~6 000 al ; s'efface quand HYG apparaît |
| Étoiles HYG réelles (4 060) | `NeighborhoodWorld` | sous ~1 000 al, fondu |
| Fond d'étoiles lointaines (6 000) | `cloud(6000…)` | toujours, très loin |
| Sagittarius A* (sprite) | `sgr` | toujours |

Les seuils sont indicatifs : le critère est l'absence de couture visible et la lisibilité.

**Coût de génération** : les deux textures 1024² demandent ~1 M d'appels à `model()` (plusieurs
centaines de ms) et le tirage des étoiles par rejet coûte aussi. Pour ne pas ralentir l'ouverture :
- **les textures lueur + poussière sont précalculées hors ligne** par un script
  `scripts/data/build-galaxy.mjs` (même modèle, graine fixe 7), écrites dans
  `public/textures/galaxy/` (WebP ou PNG, versionnées comme les autres textures) ;
- **les nuages d'étoiles** sont générés à l'exécution avec une graine fixe, **par tranches entre
  les images** ou dans un Web Worker, la lueur s'affichant dès la première image ; ou bien
  précalculés en binaire comme `public/models/*.bin` — au choix du constructeur, le critère est le
  bench.
- Téléphones (petit écran ou peu de cœurs) : nombre d'étoiles réduit (ordre de grandeur : ≤ 80 000
  points résolus au total ; ≤ 200 000 sur ordinateur).

### Systèmes d'exoplanètes (marqueurs)

- Un seul objet de rendu pour tous les marqueurs (par ex. `THREE.Points` avec un shader à taille
  fixe en pixels, ou des sprites instanciés), couleur = `starColor` du système. Le Soleil a son
  propre marqueur doré (comme `sunMark` dans l'exemple).
- **Prise au pointeur en espace écran** (nouveau module pur et testé, par ex.
  `engine/input/screenPick.js`) : projeter les positions, garder celles à moins de `R` px du
  curseur (R ≈ 14 px CSS, ajusté au `devicePixelRatio`), devant la caméra, triées par distance
  écran. 0 → rien ; 1 → sélection ; ≥ 2 → événement moteur (par ex. `pickList`) avec la liste et
  la position écran, rendu en React (petite liste cliquable, fermée par Échap, clic ailleurs ou
  déplacement de la caméra). Le survol réutilise l'événement `tooltip` existant.
- Les systèmes sans `galactic` (coordonnées manquantes) ne sont pas affichés (règle actuelle).

### Interface React

- `components/SpaceScene.js` : `activeSystem === 'neighborhood'` disparaît ; la vue Voie lactée
  affiche en permanence le panneau de recherche (`NeighborhoodPanel`, renommé si besoin), les
  trois boutons de vue et la liste de choix multiples.
- `hooks/useNeighborhoodData.js` : les étoiles HYG (570 Ko) se chargent **après le premier
  affichage** (inactivité) ou dès que la caméra passe sous ~5 000 al, pas à l'ouverture.
- `components/NavigationMenu.js` : l'entrée « Voisinage solaire » vole au Soleil (voir plus haut)
  ; le libellé « Voisinage solaire » du fil d'Ariane disparaît.
- Les crédits restent : HYG (CC BY-SA 4.0) affiché quand les étoiles HYG sont visibles.

### Ce qui disparaît

La photo `/milkyway_background.jpg` (le fichier peut rester dans `public/` s'il sert ailleurs ;
sinon le supprimer), les plans d'annotation et de vignette (`galaxyOverlays.js` si plus utilisé),
les étoiles « qui jaillissent » et « flottantes » de `GalaxyWorld`, la rotation du disque,
`toGalaxyMap` (remplacé par l'identité), `GALAXY_SUN_ORBIT_RADIUS`, le mode caméra
`'neighborhood'` séparé. Supprimer le code mort et ses tests ; mettre à jour `ARCHITECTURE.md`.

## Vérifications attendues

- **Tests Jest** (tous verts, les 218 actuels inclus ou adaptés) :
  - modèle : `model()` déterministe ; Soleil à 26 000 al du centre ; centre dans la direction +x ;
    les trois critères de placement réel ci-dessus (ordre radial des bras, angle de la barre,
    bras traînants dans le repère direct) ;
  - repère : `equatorialToGalactic` direct (produit vectoriel x × y = z) ; Sirius, Proxima,
    Pléiades à leurs longitudes galactiques connues (Sirius l ≈ 227,2°, Proxima l ≈ 313,9°,
    Pléiades l ≈ 166,6°) ;
  - prise écran : plus proche dans le rayon, liste si plusieurs, rien derrière la caméra, rayon
    ajusté au `devicePixelRatio` ;
  - caméra : bornes du zoom, zoom vers le curseur sur toute la plage, near/far suivent la
    distance ;
  - niveaux de détail : opacités des couches en fonction de la distance (continues, sans saut) ;
  - **sur les données réelles** : avec l'échantillon figé des 832 systèmes NASA
    (`__tests__/fixtures/nasa-hosts-2026-12-25.json` : `hostname`, `ra`, `dec`, `sy_dist`, `st_teff`,
    nombre de planètes ; déjà dans le dépôt), il existe pour chaque système un niveau de zoom autorisé où il est à
    plus de 14 px de tous les autres (sinon : le signaler, et la liste de choix multiples prend le
    relais).
- **Références de départ** : `scripts/visual/out/` et `scripts/bench/out/` sont ignorés par git.
  Avant toute modification, capturer depuis `main` une référence de parité et une référence de
  bench sur la machine d'exécution (commandes ci-dessous, avec `--capture
  scripts/visual/out/reference-main` et `npm run bench -- --port <p> --runs 3 --out
  scripts/bench/out/reference.json`) ; les seuils s'appliquent
  à ces références, pas aux chiffres de ce document.
- **Parité visuelle** (`node scripts/visual/parity.mjs --capture <dir> --port <p>` puis
  `--compare scripts/visual/out/reference-main <dir>`) : les scènes 02 à 11 doivent rester
  sous 0,5 % ; 01 (Voie lactée) et 12 (voisinage) changent par conception — les vérifier à l'œil et
  capturer une nouvelle référence. Ajouter des scènes : vue d'ensemble, par la tranche, zoom près
  du Soleil (HYG visibles), liste de choix multiples ouverte. Les données de test du parcours
  (`scripts/bench/fixtures.mjs`) ont déjà `ra`, `dec` et `sy_dist` (systèmes entre ~30 et
  ~1 700 al) : vérifier que des systèmes apparaissent dans l'espace.
- **Bench** (`npm run bench -- --port <p> --runs 3 --compare scripts/bench/out/reference.json`) :
  pas plus de +10 % sur `tCanvasMs` (référence 1 668 ms) ; la mémoire peut augmenter, à justifier
  (ordre de grandeur attendu : quelques dizaines de Mo pour les étoiles et textures).
- **Lint** : 0 erreur ; `npm run build` passe.
- **À l'œil** (Playwright avec `--use-angle=swiftshader`, viewport 1280×800, captures à
  `deviceScaleFactor: 2` pour l'utilisateur) : comparer à l'exemple validé (vue d'ensemble, par la
  tranche, près du Soleil) ; cliquer réellement sur plusieurs systèmes après zoom ; vérifier la
  liste de choix multiples ; aller-retour galaxie → système → galaxie (retour près de l'étoile).

## Laissé au constructeur

- Le découpage exact des fichiers au-delà de ceux nommés ici ; le choix Points-shader vs sprites
  instanciés ; worker vs tranches vs binaire précalculé pour les étoiles ; les seuils exacts des
  fondus ; le format des textures précalculées.
- Le style de la liste de choix multiples et des boutons de vue, dans le style existant de l'app
  (`styles/*.module.css`).

## Règles du dépôt (rappel pour une autre session)

- Messages de commit en français ; aucune mention d'identifiant de modèle dans les commits ou le
  code. Pas de pull request sans demande. Ne jamais fusionner sur `main` ni déployer sans l'accord
  explicite de l'utilisateur (un push sur `main` déploie automatiquement la production Vercel).
- Avant `next start` : `pkill -f next-server; pkill -f "next start"`.
- Le code est sur GitHub : `Emjy/SpaceOdyssey_frontend`. Ce design, l'exemple HTML, l'échantillon
  NASA et le plan sont sur la branche `docs/galaxie-complete` (à fusionner ou à prendre comme
  point de départ de `feat/galaxie-complete`).
- `galacticLonLat` (`lib/astro/coordinates.js`) doit suivre la correction du repère (z → l = 270°).
- Les données NASA réelles viennent de `exoplanetarchive.ipac.caltech.edu` (requête dans
  `app/api/exoplanets/route.js`) ; l'environnement doit autoriser ce site pour figer l'échantillon
  de test.
