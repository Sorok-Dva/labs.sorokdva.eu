# Labs, cabinet de curiosités numériques

Le site https://labs.sorokdva.eu : un cabinet d'apothicaire en 3D, six expériences plein écran et un registre anonyme de ce que font les visiteurs.

```sh
npm install
npm run dev       # serveur de développement
npm test          # tests des moteurs (simulations, fractales, lettres muettes)
npm run build     # vérifie les types puis écrit le site dans build/
npm run preview   # sert build/ en local
npm run census    # le serveur du registre, en production
```

`build/` est à servir tel quel. Chaque expérience existe à la fois en `experiences/nom.html` et en `experiences/nom/index.html`, donc aucune règle de réécriture n'est nécessaire. Rien n'est chargé depuis un autre domaine. Les seules requêtes du site sont `/api/census` et `/api/presence`, sur le même domaine.

## Le registre (statistiques de la communauté)

Le serveur ne publie que des histogrammes : « un trait de plus à sept pétales ». Pour chaque réponse, il garde sa colonne et l'empreinte d'un reçu tiré au hasard par le navigateur. Pas de compte, pas de cookie, pas d'adresse, pas de date par réponse, et rien ne relie deux réponses du même visiteur. Les reçus restent dans le navigateur (`localStorage`, `labs:census`) : sans eux, personne ne peut déplacer ou retirer une réponse. Le visiteur peut tout reprendre depuis `/registre/`.

| Fichier | Rôle |
| --- | --- |
| `src/shared/census.ts` | Les questions et leurs colonnes, communes aux pages et au serveur |
| `src/shared/community.ts` | Enregistrer une réponse, lire le registre, en sortir |
| `src/shared/standings.ts` | Les phrases (« 12 % des visiteurs ont fait pareil ») |
| `src/shared/presence.ts` | Signaler la page ouverte et savoir qui d'autre est là |
| `server/` | Le serveur : Node seul, sans dépendance, données dans un fichier SQLite |

Une comparaison ne s'affiche qu'à partir de 20 autres personnes. Sans serveur, le site fonctionne normalement et n'affiche aucune comparaison. Il n'y a pas de compte, donc quelqu'un d'obstiné peut toujours gonfler les chiffres, mais pas effacer les réponses des autres. Le serveur limite à 40 envois par minute et par réseau (un /64 en IPv6), gardé en mémoire une minute.

**Le compteur en direct.** Chaque page visible se signale toutes les 20 secondes avec un numéro tiré au hasard à son ouverture. Le serveur le garde en mémoire, jamais dans le fichier, et l'oublie quand la page se ferme ou se cache, ou après 50 secondes de silence. Le total des visiteurs est la question `visit` du registre : un navigateur compte une fois, à son premier geste, et les robots ne comptent pas. Qui sort du registre n'est plus compté du tout.

En développement, `npm run dev` sert aussi le registre, avec son propre fichier (`data/development.sqlite`).

En production, il faut Node 22.18 ou plus récent (ou `server/Dockerfile`) et une règle nginx, à placer dans le `server` du site :

```nginx
location ~ ^/api/(census|presence)$ {
    access_log off;  # le registre promet de ne garder aucune adresse
    proxy_pass http://127.0.0.1:4242;
    proxy_set_header X-Real-IP $remote_addr;
    client_max_body_size 4k;
}
```

Variables : `PORT` (4242), `HOST` (127.0.0.1), `LABS_CENSUS` (chemin du fichier SQLite, à sauvegarder). Avec Docker, ne publier le port que sur `127.0.0.1`.

Pour ajouter une question : une ligne dans `QUESTIONS`, un `record("ma-question", valeur)` dans l'expérience, une phrase dans `PHRASES`. Ne jamais changer l'ordre ou les limites des colonnes d'une question déjà en ligne : créer une nouvelle question.

## Ajouter une expérience

1. Créer `experiences/<nom>.html` et `src/experiences/<nom>/main.ts` (Vite trouve la page tout seul).
2. Appeler `mountChrome({ slug, title, notice })` pour la barre, la notice, le son et la langue.
3. Ajouter son nom à la fin de `PLACES` (`src/shared/census.ts`), l'entrée dans `EXPERIENCES` et son tiroir dans `DRAWERS` (`src/hub/catalog.ts`).

4. Partage : `offerShare(bouton, …)` avec la phrase, les chiffres et la scène à peindre, puis une entrée dans `SCENES` de `tools/draw_previews.mjs` pour l'aperçu des liens. Sans cette image, le build s'arrête.

Les textes français et anglais s'écrivent côte à côte : `t("français", "english")` dans le code, `data-en="…"` dans le HTML (balises `<title>` et `<meta>` comprises).

## Microcosm : le bestiaire

Les espèces d'une goutte sont sans fin et leurs noms tirés au sort. Le bestiaire les range dans 42 cases : six modes de vie (lumière, crépuscule ou ombre, brouteuse ou chasseuse) et sept silhouettes. `kindOf` (`src/experiences/microcosm/kinds.ts`) donne sa case à chaque génome. Les pages restent dans le navigateur du visiteur (`localStorage`, `labs:bestiary`). Le bestiaire n'aide jamais : une espèce inconnue n'est qu'une ombre, et les façons de la rencontrer sont dans [SPOILERS.md](SPOILERS.md).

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

## L'énigme et les surprises

Tout est expliqué dans [SPOILERS.md](SPOILERS.md). Mieux vaut avoir ouvert le tiroir « Vrai » avant de le lire.

## Lettres muettes : la prononciation

`src/experiences/lettres-muettes/silence.ts` contient les règles, `exceptions.ts` les mots qu'elles ratent. Ce fichier est généré à partir de [Lexique 3.83](http://www.lexique.org) (Boris New et Christophe Pallier, CC BY-SA 4.0) et reste donc sous la même licence.

```sh
python3 tools/align_lexique.py Lexique383.tsv > aligned.txt
node tools/find_exceptions.ts aligned.txt
```
