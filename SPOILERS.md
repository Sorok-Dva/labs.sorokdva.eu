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

Autres surprises : taper `42` sur la page d'accueil, la console, le code source, l'onglet quand on le quitte, le cabinet dans le cabinet, une visite entre minuit et cinq heures, l’écran-moteur quand son horloge passe 42 ans.

Pour repartir de zéro : `localStorage.removeItem("labs:trail")`, et `labs:forest` pour la mémoire de la forêt.

## Personne : 1 résultat

- « personne » ne donne aucun résultat avant seize choses trouvées, tous lieux confondus. Ensuite, un seul : quelqu'un, assis au bureau.
- À partir de quatre choses trouvées dans la pièce, la poussière bouge sous le bureau : il y a une signature. L'éclairer (« Liightman », « signature », « papier »…) fait tomber les points des deux i. Ils filent sous la porte : ce sont les yeux de Lyra.
- La poursuite : dans chaque lieu, les yeux se cachent derrière une chose. La nommer les fait filer ailleurs, et nommer trois autres choses autour aussi. Pendant ce temps, le chat n'est plus dans la pièce. À la septième cachette, Lyra ne s'enfuit plus et ronronne. L'avancée est gardée dans le navigateur.
- « chat » et « lyra » font ronronner, si le son est activé.
- La porte de la pièce est fermée à clé : il faut avoir cherché « clé ». Un lien partagé vers le désert y mène quand même.
- Le désert, derrière la porte : n'importe quel mot écrit là pousse, même un mot qui n'existe pas. Le même mot pousse de la même façon pour tout le monde, et le jour se lève avec eux.
- Ehdia : son nom (« Ehdia », « druide »…) la fait apparaître dans le tableau d'Allods. Rien ne l'annonce, ni contour ni plan. Un clic sur elle mène à son allod, une vraie île du jeu, avec sa musique si le son est activé. On s'y approche à la molette jusqu'à son visage. La pierre, les cristaux et la brume y restent à trouver. On peut y arriver tout droit par `#/picture/island/ehdia`. De près, deux boutons : l'un change sa tenue, et Elise, son familier, ne vient que pour la bleue ; l'autre l'envoie s'asseoir sur un trône. Elle y va aussi toute seule après quinze secondes près d'elle. « Elise » et « trône » (ou « dragon », « trésor »…) font la même chose.
- La lettre : dans le cosmos (la fenêtre, puis le télescope), une étoile bouge, et c'est la seule. « lettre », « avion en papier », « humanité », « Dyson », « 2018 »… la montrent telle qu'elle est : une lettre d'août 2018, pliée en avion, qu'on peut déplier et lire. Rien d'autre ne l'annonce, et « Tout est éclairé, ici. » se dit sans elle. Adresse directe : `#/window/telescope/letter`.
- Le passage depuis Allodex : dans la recherche du Lorebook, « personne », « nobody », « никто », « ehdia » ou « эхдиа » font apparaître un lien discret vers cette adresse. Ehdia, elle, ramène à Allodex.
