# L'énigme et les surprises (attention, tout est dévoilé)

La poignée du tiroir « Vrai » est cassée en six éclats, un par expérience. Chacun porte une lettre et une page du carnet du gardien. L'état vit dans `localStorage` (`labs:trail`), géré par `src/shared/trail.ts`.

| Expérience | Où est l'éclat |
| --- | --- |
| Microcosm | La créature sans ancêtre, dans l'ombre, après 50 s |
| Swarm Intel | Le poisson qui nage à l'envers des autres |
| Forêt procédurale | La fenêtre allumée dans un arbre, après 18 s d'immobilité, à rejoindre doucement |
| Illusions visuelles | La forme cachée dans le bruit, deux écrans après le bilan |
| Fractales vivantes | L'étage 42 |
| Lettres muettes | Écrire « oiseau » |

« Non » cède au septième essai et rend une page arrachée du carnet, qui donne la première lettre du mot. « Chut » se ferme si on le fixe ; si on regarde ailleurs, il chuchote ce que font les autres, et son tiroir mène au registre.

Les six lettres, remises dans l'ordre dans le tiroir « Vide », forment MIROIR (MIRROR en anglais). La poignée revient, « Vrai » s'ouvre, et il contient le visiteur.

## Le bestiaire de Microcosm

Une page s'écrit de deux façons : une espèce s'installe dans la goutte (six vivantes en même temps), ou le visiteur touche une créature d'une sorte encore inconnue. La seconde est bien plus rapide pour les plus rares, qui naissent souvent mais survivent peu.

La lumière choisit qui apparaît : immobile au milieu, elle favorise les espèces de lumière ; dans un coin, celles d'ombre ; souvent déplacée, celles du crépuscule. Sans rien toucher, il faut environ 3 gouttes de six minutes pour en rencontrer la moitié, et 80 pour les 42.

## Les rendez-vous de la forêt

La forêt compte le temps depuis le dernier geste, à l'heure de l'ordinateur du visiteur (`patience.ts`). Un onglet caché, un ordinateur en veille ou une page fermée comptent aussi.

| Attente | Ce qui se passe |
| --- | --- |
| 42 secondes | Les lucioles écrivent 42 |
| 42 minutes, page ouverte | La nuit tombe et tous les arbres rallument leurs fenêtres |
| 42 heures, en revenant | La même forêt vous attend et a commencé à manger l'interface, à désherber à la main |
| 42 ans | Le cabinet en ruine et la dernière page du carnet |

Pour les 42 ans, il suffit de tricher : ouvrir la forêt, avancer l'horloge du système de 42 ans sans fermer ni recharger la page (le certificat HTTPS serait refusé), puis revenir. Remettre l'horloge à l'heure provoque un paradoxe.

Les jours spéciaux sont dans `src/shared/occasions.ts` : le 10 juillet 2040 (42 bougies à souffler), toute l'année 2042 (une constellation) et le 4/2/42 (42 étoiles filantes). La page d'accueil les fête aussi.

Autres surprises : taper `42` sur la page d'accueil, la console, le code source, l'onglet quand on le quitte, le cabinet dans le cabinet, une visite entre minuit et cinq heures.

Pour repartir de zéro : `localStorage.removeItem("labs:trail")`, et `labs:forest` pour la mémoire de la forêt.
