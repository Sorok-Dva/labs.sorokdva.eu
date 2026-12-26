# Labs, cabinet de curiosités numériques

Le site https://labs.sorokdva.eu : un cabinet d'apothicaire en 3D, quatorze expériences plein écran et un registre anonyme de ce que font les visiteurs.

```sh
npm install
npm run dev       # serveur de développement
npm test          # tests des moteurs (simulations, fractales, lettres muettes)
npm run build     # vérifie les types puis écrit le site dans build/
npm run preview   # sert build/ en local
npm run census    # le serveur du registre, en production
```

`build/` est à servir tel quel. Chaque expérience existe à la fois en `experiences/nom.html` et en `experiences/nom/index.html`, donc aucune règle de réécriture n'est nécessaire. Rien n'est chargé depuis un autre domaine. Les seules requêtes du site sont `/api/census`, `/api/presence`, `/api/road`, `/api/moment`, `/api/visit`, `/api/opinion` et `/api/guestbook`, sur le même domaine.

## Le registre (statistiques de la communauté)

Le serveur ne publie que des histogrammes : « un trait de plus à sept pétales ». Pour chaque réponse, il garde sa colonne et l'empreinte d'un reçu tiré au hasard par le navigateur. Pas de compte, pas de cookie, pas d'adresse, pas de date par réponse, et rien ne relie deux réponses du même visiteur. Les reçus restent dans le navigateur (`localStorage`, `labs:census`) : sans eux, personne ne peut déplacer ou retirer une réponse. Le visiteur peut tout reprendre depuis `/registre/`.

| Fichier | Rôle |
| --- | --- |
| `src/shared/census.ts` | Les questions et leurs colonnes, communes aux pages et au serveur |
| `src/shared/community.ts` | Enregistrer une réponse, lire le registre, en sortir |
| `src/shared/standings.ts` | Les phrases (« 12 % des visiteurs ont fait pareil ») |
| `src/shared/presence.ts` | Signaler la page ouverte et savoir qui d'autre est là |
| `src/shared/gathering.ts`, `src/gathering/`, `server/gathering.ts` | Ce que les pages ouvertes partagent en direct, certains jours |
| `src/shared/road.ts` | Ce qu'est un trajet recevable dans Le bouchon fantôme, pour la page et le serveur |
| `src/shared/moments.ts`, `signal.ts` | Les trouvailles que la page signale au fil |
| `server/` | Le serveur : Node seul, sans dépendance, données dans un fichier SQLite |

Une comparaison ne s'affiche qu'à partir de 20 autres personnes. Sans serveur, le site fonctionne normalement et n'affiche aucune comparaison. Il n'y a pas de compte, donc quelqu'un d'obstiné peut toujours gonfler les chiffres, mais pas effacer les réponses des autres. Le serveur limite à 40 envois par minute et par réseau (un /64 en IPv6), gardé en mémoire une minute.

**Le compteur en direct.** Chaque page visible se signale toutes les 20 secondes avec un numéro tiré au hasard à son ouverture. Le serveur le garde en mémoire, jamais dans le fichier, et l'oublie quand la page se ferme ou se cache, ou après 50 secondes de silence. Une page peut aussi dire depuis combien de millisecondes on l'a touchée, et rien de plus. Pour ne pas prendre une seule personne pour plusieurs, le serveur regarde parfois de quel réseau viennent les pages, en mémoire et tant qu'elles sont ouvertes. Le fichier n'en retient qu'un jour et un nombre. Le total des visiteurs est la question `visit` du registre : un navigateur compte une fois, à son premier geste, et les robots ne comptent pas. Qui sort du registre n'est plus compté du tout.

**La file du bouchon fantôme.** Chaque visiteur suit la voiture du précédent, puis la sienne est suivie par le suivant. Le serveur garde pour cela 91 positions par trajet (une toutes les demi-secondes) et sa place dans la file, sans date, sans reçu et sans lien avec le registre. Il refuse un trajet impossible : trop rapide, en marche arrière, à travers la voiture de devant ou trop loin d'elle. Après 22 conducteurs, une nouvelle file commence, et seules les trois dernières sont gardées. Le trajet d'un visiteur sorti du registre n'est pas envoyé.

**Le fil.** Avec `LABS_FEED`, le serveur raconte en direct ce qui se passe dans un salon Discord : une arrivée, une première réponse, un trajet, un secret trouvé (`server/feed.ts`). Il dit toujours « quelqu'un » : ni adresse, ni numéro, ni nom d'étoile, ni mot tapé. Les messages partent groupés, toutes les cinq secondes au plus. L'adresse du webhook est un secret : elle ne vit que dans l'environnement du serveur, jamais dans le dépôt, la page ou les journaux. Sans elle, il n'y a pas de fil. Qui sort du registre n'y apparaît plus.

## Les visites, les avis et le livre d'or

Ils ont leur propre fichier SQLite, que le registre n'ouvre jamais, et inversement. Rien n'y relie une visite à une réponse du registre.

**Les visites.** Chaque page visible signale toutes les 20 secondes sa position et l'étape atteinte. Son numéro temporaire reste en mémoire. Par défaut (`FOLLOWING = "unless-refused"` dans `src/shared/consent.ts`), le cabinet reconnaît aussi le navigateur dès la première page, sauf refus ou sortie du registre. Le navigateur conserve un numéro aléatoire. La régie associe son empreinte à un nom d'étoile et aux passages, sans adresse, navigateur, taille d'écran, pays ni site d'origine. Les détails s'effacent après 90 jours et le numéro 13 mois après la dernière visite.

Le bandeau présente le nom d'étoile. Le fermer ne vaut pas accord. « Gérer le suivi » ouvre directement la question finale de [Non](/experiences/non?suivi), également accessible dans les notices et le registre. « Oui, arrêter » efface le numéro et l'historique et laisse uniquement le comptage. « Non, continuer » conserve le suivi. L'absence de réponse ne modifie rien. La sortie complète du registre retire aussi les réponses et les avis. Revenir dans le registre ne réactive pas le suivi. Les anciens refus sont conservés.

Le mode `"ask"` reste disponible pour demander un accord avant d'attribuer un numéro. Le suivi individuel par pseudonyme produit des parcours consultables en régie. Vérifier les conditions de [l'exemption de consentement pour la mesure d'audience](https://www.cnil.fr/fr/cookies-solutions-pour-les-outils-de-mesure-daudience) avant toute mise en ligne.

**Les avis.** Une note, un « j'aime », un commentaire, une réponse par navigateur et par expérience, modifiable et retirable grâce à un reçu. Seul l'auteur les lit.

**Le livre d'or** (`/livre-d-or/`). Il ne se montre pas d'emblée. Rien n'y paraît avant d'avoir été lu. Les adresses y sont refusées, et rien ne relie un message à une visite. Qui a écrit peut reprendre ses mots depuis le livre.

**La régie** (`/regie/`) montre tout cela à l'auteur, en direct. Elle n'existe que si `LABS_PANEL` contient l'empreinte d'une phrase secrète, faite par `node --no-warnings tools/hash_passphrase.ts`. La phrase n'est écrite nulle part. Changer la clé ou redémarrer le serveur ferme toutes les sessions.

| Fichier | Rôle |
| --- | --- |
| `src/shared/consent.ts` | Ce qui est demandé, et combien de temps c'est gardé |
| `src/shared/follow.ts` | Dire où est la page, `reach("étape")`, accepter ou refuser |
| `src/shared/stages.ts` | Les étapes de chaque expérience, et le moment de demander un avis |
| `src/shared/privacy.ts`, `refusal.ts` | Le bandeau, les notices et les liens vers la question finale |
| `src/shared/opinion.ts` | Le tiroir où l'on range son avis |
| `server/archive.ts` | Le fichier et ses versions |
| `server/visits.ts`, `writings.ts`, `reports.ts` | Les passages et leur oubli, ce qui est écrit, ce que lit la régie |
| `server/desk.ts`, `panel.ts` | Les requêtes des visiteurs, celles de l'auteur |

Pour voir tout cela plein de monde, sur cet ordinateur seulement :

```sh
node --no-warnings tools/crowd.ts history 45   # 45 jours inventés, serveur arrêté
LABS_PANEL="$(node --no-warnings tools/hash_passphrase.ts)" npm run dev
node --no-warnings tools/crowd.ts live 40 5173  # 40 promeneurs, dans un autre terminal
```

En développement, `npm run dev` sert aussi le registre et les visites, avec leurs propres fichiers (`data/development.sqlite` et `data/development-visits.sqlite`). Pour voir le site avec du monde dedans, `node tools/visitors.ts 12 http://localhost:5173` fait venir douze visiteurs fictifs, et Ctrl+C les fait partir. Le script refuse tout serveur qui n'est pas sur cet ordinateur.

En production, il faut Node 22.18 ou plus récent (ou `server/Dockerfile`) et une règle nginx, à placer dans le `server` du site :

```nginx
location ~ ^/api/(census|presence|road|moment|visit|opinion|guestbook|admin/[a-z]+)$ {
    access_log off;  # le registre promet de ne garder aucune adresse
    proxy_pass http://127.0.0.1:4242;
    proxy_set_header X-Real-IP $remote_addr;
    client_max_body_size 4k;
}
```

Variables : `PORT` (4242), `HOST` (127.0.0.1), `LABS_CENSUS` (chemin du fichier du registre, à sauvegarder), `LABS_VISITS` (chemin du fichier des visites, des avis et du livre d'or, à sauvegarder aussi ; par défaut `visits.sqlite` à côté du registre), `LABS_PANEL` (la clé de la régie, facultative et secrète), `LABS_FEED` (adresse du webhook Discord, facultative et secrète). Avec Docker, ne publier le port que sur `127.0.0.1`.

Pour ajouter une question : une ligne dans `QUESTIONS`, un `record("ma-question", valeur)` dans l'expérience, une phrase dans `PHRASES`. Ne jamais changer l'ordre ou les limites des colonnes d'une question déjà en ligne : créer une nouvelle question.

## Ajouter une expérience

1. Créer `experiences/<nom>.html` et `src/experiences/<nom>/main.ts` (Vite trouve la page tout seul).
2. Appeler `mountChrome({ slug, title, notice })` pour la barre, la notice, le son et la langue.
3. Ajouter ses étapes dans `STAGES` et `RIPE` (`src/shared/stages.ts`), et un `reach("étape")` à chacune : la régie sait alors jusqu'où vont les visiteurs, et l'avis est proposé au bon moment.
4. Ajouter son nom à la fin de `PLACES` (`src/shared/census.ts`), l'entrée dans `EXPERIENCES` et son tiroir dans `DRAWERS` (`src/hub/catalog.ts`). Tout tiroir a aussi sa ligne dans `src/keeper/notes.ts`, un test le rappelle.
5. Partage : `offerShare(bouton, …)` avec la phrase, les chiffres et la scène à peindre, puis une entrée dans `SCENES` de `tools/draw_previews.mjs` pour l'aperçu des liens. Sans cette image, le build s'arrête.

Les textes français et anglais s'écrivent côte à côte : `t("français", "english")` dans le code, `data-en="…"` dans le HTML (balises `<title>` et `<meta>` comprises).

**Les textes scellés** : quelques phrases de `src/keeper/` ne se lisent pas dans le code, pour ne rien gâcher à qui le parcourt. `tools/seal.ts` ferme un texte avec sa clé et donne la ligne à mettre dans `sealed.ts`. Un nouveau texte ne s'écrit pas en clair dans le dépôt.

## Les essais

`trials/` contient des pages servies par `npm run dev` mais jamais publiées : `/trials/<nom>.html`. Elles n'ont ni tiroir, ni question au registre.

La clé des rues, Murmuration et Julia y attendent d'être retravaillées. Elles partagent le rendu Three.js et les commandes WebXR de `src/shared/instrument.ts`. Un casque compatible propose « Entrer en VR » en contexte sécurisé (HTTPS ou localhost). La gâchette sert à viser les objets et les commandes. Dans la rue, viser le sol téléporte le visiteur. Avec deux manettes suivies, « En main » pose la maquette sur la manette gauche.

Sur écran, les flèches permettent de tailler la clé, de tourner la maquette et de marcher sur le quai. Julia accepte la molette, le pincement et les touches + et −. « Suivre le courant » recalcule un point de la frontière à la précision du zoom. Murmuration conserve le dernier dessin quand les oiseaux se dispersent.

Le fragment du lien partagé contient la clé et ses histoires, les coordonnées de Julia ou les traits de Murmuration.

## Microcosm : le bestiaire

Les espèces d'une goutte sont sans fin et leurs noms tirés au sort. Le bestiaire les range dans 42 cases : six modes de vie (lumière, crépuscule ou ombre, brouteuse ou chasseuse) et sept silhouettes. `kindOf` (`src/experiences/microcosm/kinds.ts`) donne sa case à chaque génome. Les pages restent dans le navigateur du visiteur (`localStorage`, `labs:bestiary`). Le bestiaire n'aide jamais : une espèce inconnue n'est qu'une ombre, et rien n'explique comment la rencontrer.

Les raretés affichées viennent de gouttes simulées. À remesurer après tout changement des règles de vie dans `world.ts` :

```sh
node --no-warnings tools/measure_species.ts 96   # environ une minute
```

## Partager

**Les images avec les résultats** (publication 1080 × 1350, story 1080 × 1920) sont dessinées dans le navigateur du visiteur et n'en sortent que s'il les partage. `src/shared/postcard.ts` compose l'image, `share.ts` ouvre la fenêtre, et chaque expérience peint sa scène dans son `card.ts` ou son `main.ts`.

**Les aperçus de liens** (Open Graph, 1200 × 630) existent en français et en anglais dans `public/og/`. Les robots qui les affichent n'exécutent pas les scripts et ne disent pas leur langue : c'est donc l'adresse qui la porte. Le build écrit chaque page une seconde fois sous `/en/`, l'adresse suit la langue du visiteur, et celui qui ouvre un lien lit toujours la page dans sa propre langue.

Pour refaire les aperçus à partir des vraies scènes, avec Google Chrome et le serveur de développement lancé :

```sh
npm install --no-save playwright-core
node tools/draw_previews.mjs http://localhost:5173            # toutes les pages
node tools/draw_previews.mjs http://localhost:5173 microcosm  # une seule
```

## Les secrets

Le site en cache quelques-uns. Il dit qu'ils existent, jamais comment les trouver, et ce dépôt non plus.

## Personne : 1 résultat, le monde dans le noir

Quinze lieux en 3D, chacun vu de l'intérieur d'une chose de la pièce ou d'un autre lieu. Tout se trouve dans `src/experiences/personne-1-resultat/` :

| Fichier | Rôle |
| --- | --- |
| `places/<lieu>.ts` | Un lieu : `names` (ce qu'on peut y nommer), `line` (la phrase d'entrée) et `build` (ce qu'on y voit) |
| `places.ts` | La liste des lieux, leurs titres, et `name()` pour déclarer une chose |
| `kit.ts` | De quoi construire : `World`, `Thing`, formes et matières |
| `stage.ts` | Le rendu : contours à l'encre, lumière qui part du cœur des choses, halo |
| `journey.ts`, `worlds.ts` | Le zoom d'un lieu à l'autre, et l'image de chaque lieu dans sa porte |
| `ambience.ts` | La musique du lieu où l’on est, si le son est activé |
| `dust.ts` | La poussière, qui flotte autrement là où il y a quelque chose |
| `chase.ts`, `eyes.ts` | La poursuite |
| `words.ts` | Reconnaître un mot, ses pluriels et ses fautes |

**Ajouter une chose** : une ligne `name("clé", t("mots français", "english words"), t("phrase", "sentence"))` dans `names`, puis `world.thing("clé", { at, pool, reach, anchor, heart })` dans `build`. Le premier mot est celui qui s'affiche une fois la chose trouvée. `door` en fait une entrée vers un autre lieu, `isVague` la retire de la poussière, `isSecret` la cache aussi du plan, `isGiven` la montre dès l’entrée. Une `door` avec `needs: "clé"` reste fermée tant que cette autre chose du même lieu n’est pas trouvée. Les noms ne s’affichent qu’au survol (au premier toucher sur un téléphone).

**S’approcher dans un lieu** : `world.view.closer` donne une suite de points de vue, du plus loin au plus près. La molette les parcourt, et on tourne librement autour. `floor` empêche de passer sous le sol. `world.music` donne sa musique au lieu, et `load` va chercher ses fichiers lourds seulement pour qui y entre. `reached` dit à quelle proximité chaque point de vue est atteint, de 0 à 1. `world.actions` ajoute des boutons, visibles de près.

**Les fichiers `.pack`** sont des modèles GLB compressés avec gzip (`gzip -9`), que `places/packs.ts` décompresse dans le navigateur.

**Rien ne se montre avant d'être nommé** : ni silhouette, ni nombre de lettres. La poussière dit où, jamais quoi. Un décor (`world.set`) ne doit donc pas trahir la forme d'une chose encore cachée.

**Les mots qui ne poussent pas** : `src/shared/weeds.ts` les range par thème (haine, guerre, pouvoir, tristesse…), et chaque thème a ses phrases, qui répondent par la lumière sans jamais répéter le mot. La détresse et les violences subies donnent aussi un numéro à appeler. Les mots les plus durs y sont chiffrés (`turn`), pour ne pas avoir à les lire. `FINE` et `ACCENTED` laissent passer ceux qui leur ressemblent, comme « pique-nique ».

**Ajouter un lieu** : son fichier, sa ligne dans `PLACES` et `TITLES`, et une chose dont la `door` y mène. `npm test` vérifie que tout lieu est accessible et qu'aucun mot ne désigne deux choses.

Une adresse (`#/picture/island`) est faite des clés des portes. En renommer une casse les liens déjà partagés.

**Les chansons** : `places/songs.ts` dit quoi jouer, `deck.ts` le joue, `karaoke.ts` affiche les mots. Dans `public/songs/`, un `.json` contient les lignes d'une chanson : ses mots avec leur début et leur fin en secondes, et leur traduction. Les scènes se règlent sur ces secondes (`STEPS` et `PATH` dans `unison.ts` et `visions.ts`). Sans le fichier son, le lecteur de YouTube prend le relais, sans karaoké. Les enregistrements, les paroles et leur traduction appartiennent à leurs auteurs : ils ne sont donc pas dans ce dépôt, seulement sur le serveur. Le site fonctionne sans eux.

Le piano joue la Gnossienne n° 1 d'Erik Satie, d'après la partition de [Mutopia](https://www.mutopiaproject.org) gravée par Knute Snortum (CC BY-SA 4.0), avec les sons du [Salamander Grand Piano](https://sfzinstruments.github.io/pianos/salamander) d'Alexander Holm (CC BY 3.0).

Le round 3 est rejoué en 3D : les coupes, la caméra et les gestes ont été relevés sur la vidéo, aucune image n'en est reprise. Les corps viennent de [MakeHuman](https://github.com/makehumancommunity/makehuman) (CC0 1.0).

Les modèles et décors de `public/allods/` viennent d'[Allodex](https://allodex.eu). Allods Online et ses images appartiennent à leurs ayants droit, ces fichiers ne sont donc pas réutilisables ailleurs.

## Votre écran est un moteur : des atomes au commencement

`src/experiences/ecran-moteur/world` contient le monde en 3D, presque entièrement calculé. Jusqu'au grain de sable, les choses sont agrandies et rapetissent vers le départ. À partir de la fourmi (`TRUE_SCALE`), plus rien ne change de taille : l'écran traverse une rue (`street.ts`), survole Paris (`town.ts`), puis tout le reste (`heaven.ts`), jusqu'à la toile cosmique. Ensuite c'est le regard qui continue, et qui remonte le temps (`rewind.ts`).

- `thrust.ts` a les distances et la poussée, `expansion.ts` l'Univers qui grandit (mesures du satellite Planck), `atlas.ts` la taille des astres et le rythme du voyage.
- Trois libertés, dites aussi dans la notice : les astres sont alignés sur la route, l'écran passe tout près d'eux, et le temps accélère entre deux.
- Le ciel lointain ne tient pas dans une seule scène : chaque chose est placée par rapport à l'œil, puis ramenée à une distance que la carte graphique sait mesurer.

**Deux façons de le traverser** : en gardant le bouton enfoncé, ou en laissant faire (`autopilot.ts`), en plein écran quand le navigateur le permet (`fullscreen.ts`). Le mode automatique suit le même chemin et s'arrête aux mêmes endroits, le temps de lire (`readingTime`).

**Le film de la fin**, du Big Bang à l'écran qu'on regarde, dure deux minutes et demie. Il est dans `film/` et n'est chargé qu'aux abords de la fin du voyage.

- `reel.ts` a les chapitres, leur durée, leur date et l'horloge ; `lines.ts` les phrases ; `score.ts` les sons. `npm test` vérifie que le temps ne recule jamais, que les dates sont les bonnes et que chaque phrase reste assez longtemps pour être lue.
- `cinema.ts` dit quelle image joue quel chapitre (`CAST`) et dessine chacune une fois à l'avance, hors de vue, pour que rien n'accroche. Une image est un `Canvas` (`optics.ts`) : un décor peint point par point, et des silhouettes par-dessus (`figures.ts`).
- Presque tout y est calculé : les terres de la jeune Terre n'appartiennent à aucune carte, et les animaux sont des silhouettes d'après les fossiles. Seules exceptions, les côtes d'il y a 66 millions d'années et le Yucatán d'aujourd'hui, crédités plus bas.
- `bang.ts` est le Big Bang vu de l'intérieur. `evening.ts` est l'impact de l'astéroïde vécu depuis le sol, en une seule prise, à 1 200 km environ : les délais du son, du séisme et du souffle viennent de l'[Earth Impact Effects Program](https://impact.ese.ic.ac.uk/). `aftermath.ts` montre ensuite la planète, le cratère et ce qu'il en reste.
- Les deux derniers chapitres reprennent la Terre, Paris et la rue du voyage, dans l'autre sens (`homeward.ts`). L'écran qui s'allume montre la page d'accueil des Labs, vivante (`lab.ts`) : le vrai meuble de `src/hub`, et ses textes recopiés aux tailles de `hub.css`. Si la page d'accueil change, il faut y repasser.

Images et relevés, réduits et hébergés ici :

- [Blue Marble](https://visibleearth.nasa.gov/collection/1484/blue-marble) et [Black Marble 2016](https://earthobservatory.nasa.gov/features/NightLights) (NASA Earth Observatory), [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720) et [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851) (NASA's Scientific Visualization Studio, d'après ESA/Gaia/DPAC), le relief de [NOAA NCEI](https://www.ncei.noaa.gov) (exagéré dix fois environ) et le contour de [Natural Earth](https://www.naturalearthdata.com), dans le domaine public.
- Le Yucatán vu de haut : Blue Marble, relief et fonds marins, par [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/), dans le domaine public.
- Les côtes d'il y a 66 millions d'années : modèle de plaques de [Müller et al. 2019](https://doi.org/10.5281/zenodo.11601026) (EarthByte, université de Sydney), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), calculées avec GPlates, simplifiées, le Yucatán et le golfe remis sous l'eau.
- Mercure, Vénus, Mars, Jupiter, Saturne et ses anneaux, Neptune, les nuages et l'Europe vue de haut : [Solar System Scope](https://www.solarsystemscope.com/textures/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), recadrés, réduits et recolorés.

Uranus, les astéroïdes, Voyager 1, les étoiles, la nébuleuse d'Orion, les galaxies et la toile cosmique sont calculés : ils ressemblent aux vrais, ce ne sont pas des photos. Sans WebGL, l'expérience retombe sur un dessin en 2D, film compris.

## Lettres muettes : la prononciation

`src/experiences/lettres-muettes/silence.ts` contient les règles, `exceptions.ts` les mots qu'elles ratent. Ce fichier est généré à partir de [Lexique 3.83](http://www.lexique.org) (Boris New et Christophe Pallier, CC BY-SA 4.0) et reste donc sous la même licence.

```sh
python3 tools/align_lexique.py Lexique383.tsv > aligned.txt
node tools/find_exceptions.ts aligned.txt
```

## Un peu plus tôt : 42 secondes en volume

Tout ce qui bouge sur la page pendant 42 secondes est gardé, à raison de trente tranches par seconde, puis montré d'un bloc : deux dimensions d'espace, une de temps. Dans `src/experiences/un-peu-plus-tot/`, `life.ts` contient les règles, sans aucune image (`npm test` vérifie que personne ne saute ni ne sort de la page, et que la fin du petit bleu est tirée au sort avant le premier geste). `solid.ts` montre le bloc en 3D. Un empilement strict se déchire dès qu'un geste est brusque : `thread.ts` arrondit donc chaque trajet sur un dixième de seconde environ, puis en fait un fil qui s'amincit quand on le tire. Le début et la fin n'y changent pas de place, les gestes calmes à peine. `flat.ts` montre les tranches elles-mêmes, sans WebGL.

Pendant la première vie, `guide.ts` choisit la phrase qui dit ce qui se passe, et le petit bleu joue (`life.ts`). Les jeux n'allongent jamais les 42 secondes : leurs durées sont des parts du temps qui lui reste. À la fin, le bloc se rejoue seul dans les deux sens, sauf si le visiteur a demandé moins d'animations.

## Retournez-vous : ce qui n'est pas dessiné

Une place de 42 choses autour d'un tabouret (`src/experiences/retournez-vous/square.ts`), dessinées trait par trait par du code (`pen.ts`, `drawings.ts`). `Workshop` (`gaze.ts`) ne garde en mémoire que ce qui est devant les yeux, avec 34° de marge, et le dessine à la vitesse de cinq mains. Le reste n'est qu'un mot. Les mains se fatiguent à chaque demi-tour (`zealAfter`), pour que tout le monde finisse par aller plus vite qu'elles. `paper.ts` montre la place en 3D, `plain.ts` sans WebGL. Vue d'en haut, `layout.ts` cherche la hauteur d'où toutes les maisons tiennent dans l'image et une place pour chaque mot (`npm test` vérifie qu'aucun n'en touche un autre, du téléphone au grand écran).

Viennent ensuite trois objections, dans `doubts.ts` : un passant, un miroir, une nuit de sommeil. Chacune oblige la place à retenir une chose de plus (`facts.ts`), et rien de ce qui a été dit ne change après coup. Aucun texte n'avance tout seul : c'est le visiteur qui passe à la suite.

## Non : une expérience sur le consentement

La page n'a pas de tiroir. Tout se trouve dans `src/experiences/non/` :

| Fichier | Rôle |
| --- | --- |
| `choice.ts` | Le réglage en vigueur et la réponse à la question finale |
| `permits.ts` | Ce que le visiteur permet (lumière, couleur, son, mouvement, proximité, « vous »), et qu'il peut reprendre à tout moment |
| `compass.ts` | Où mènent les réponses, sans rien qui dépende de la page |
| `words.ts` | Toutes les phrases, avec leur version pour qui ne veut pas être appelé « vous » |
| `room.ts`, `hall.ts`, `hill.ts` | Les trois lieux, dessinés à l'encre pulvérisée par `ink.ts` |
| `cat/` | Le chat : `anatomy.ts` et `rig.ts` pour le corps et la marche, `coat.ts` pour le poil, `mind.ts` pour ce qu'il décide |

Les réponses aux questions du jeu restent sur la page, à l'exception du réglage du son, commun à tout le site. Seule la question finale modifie le suivi. Le lien `/experiences/non?suivi` la présente sans les scènes ni le délai de 45 secondes. Le lien `/experiences/non?suivi=registre` y demande confirmation pour quitter aussi le registre. Une phrase qui dit « vous » doit avoir sa version sans (`apart`) : les tests le vérifient.

Caractère : [Anybody](https://github.com/Etcetera-Type-Co/Anybody) (The Anybody Project Authors, [SIL OFL 1.1](https://openfontlicense.org)), servi depuis le site.
