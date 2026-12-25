# Vue unique et audit complet

## Demande

Audit complet, corrections et améliorations (UX, latence, zoom) sans changer l'identité visuelle ; puis : zoom moins
brutal, utilisable au téléphone, continu de la galaxie jusqu'au Soleil, dans une vue unique.

## Constats et corrections

| Constat | Correction |
|---|---|
| La galaxie et le système étaient deux scènes séparées par un fondu au noir | Deux passes dans la même image, passage d'échelle invisible (`scaleBridge.js`) |
| 12 % par cran, sans inertie | 7 % par cran, réserve adoucie, accélération seulement sur un long défilement |
| Au téléphone, le pincement faisait aussi tourner la vue | Pincement géré à part, il suit les doigts |
| De loin, le zoom s'accrochait à une étoile voisine du Soleil | Soleil prioritaire au-delà de 600 al, cible gardée pendant une pause |
| Liste NASA coupée à 5 000 lignes : TRAPPIST-1 absent | Filtre `sy_pnum > 1`, plus de limite |
| Une erreur de l'API solaire vidait planètes et astéroïdes | Une seule requête, copie de secours versionnée |
| Une requête par lune (jusqu'à 63 pour Saturne) | `/api/moons/[planet]` |
| Températures à −273 °C (0 = inconnu dans l'API) | Valeurs inconnues retirées |
| Masse des étoiles divisée par deux | Conversion en masses solaires corrigée |
| Fiches en anglais, lignes « Étoiles » en double | Noms français, un libellé par ligne |
| Images sautées à 60 Hz pendant une interaction | Chaque rafraîchissement est rendu |
| Médias revalidés à chaque visite | Cache navigateur d'un jour |

## Hors périmètre, à proposer

Prolonger le zoom arrière au-delà de la Voie lactée, vers les autres galaxies.
