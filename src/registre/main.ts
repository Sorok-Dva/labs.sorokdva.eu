import { type Census, DEEDS, MIN_OTHERS, type QuestionId } from "../shared/census.ts"
import { mountChrome } from "../shared/chrome.ts"
import "./style.css"
import { answerTo, isCounted, readCensus, setCounted, standing } from "../shared/community.ts"
import { DETAIL_DAYS, FOLLOWING, MEMORY_MONTHS } from "../shared/consent.ts"
import { formatDay, formatNumber, t } from "../shared/i18n.ts"
import { gatherStars, paintConstellation } from "../shared/constellation.ts"
import { byId, setAwayTitle } from "../shared/page.ts"
import { NIGHT } from "../shared/postcard.ts"
import { refreshAttendance } from "../shared/presence.ts"
import { askOnce, createPrivacyNote } from "../shared/privacy.ts"
import { isFollowed, onFollowChange } from "../shared/follow.ts"
import { LEAVE_REGISTER } from "../shared/refusal.ts"
import { offerShare } from "../shared/share.ts"
import { columnLabels, DEED_TEXTS, deedShare, describe, percent, visitorCount } from "../shared/standings.ts"

/** How long the cabinet remembers, in both languages. */
const FORGETTING = [
  `Votre adresse n’y est pas, votre appareil non plus. Ces détails s’effacent après ${DETAIL_DAYS} jours, le numéro ${MEMORY_MONTHS} mois après votre dernière visite, et tout de suite si vous changez d’avis.`,
  `Your address is not in there, nor is your device. These details are erased after ${DETAIL_DAYS} days, the number ${MEMORY_MONTHS} months after your last visit, and all of it at once if you change your mind.`,
]

mountChrome({
  slug: "registre",
  title: t("Le registre", "The register"),
  notice: [
    t(
      "Le cabinet compte les gestes, pas les gens. Quand vous répondez à une question sans le savoir, une colonne grandit d’une unité : « un trait de plus à sept pétales ». C’est tout ce que le registre garde.",
      "The cabinet counts gestures, not people. When you answer a question without knowing it, a column grows by one: “one more line with seven petals”. That is all the register keeps.",
    ),
    t(
      "Aucun nom, aucun cookie, aucune adresse. Chaque réponse a son propre reçu, tiré au hasard et gardé par votre navigateur : lui seul peut la déplacer ou la retirer. Rien ne relie vos réponses entre elles, ni à vos visites.",
      "No name, no cookie, no address. Each answer has its own random receipt, kept by your browser: nothing else can move or withdraw it. Nothing links your answers together, nor to your visits.",
    ),
    t(
      "Pour savoir combien de personnes sont là en ce moment, chaque page visible se signale avec un numéro tiré au hasard. Il n’est écrit nulle part et disparaît quand la page se ferme. Le cabinet en tire des totaux, heure par heure : quelle page, combien de temps, jusqu’où. Il arrive aussi qu’une page dise aux autres qu’on vient de la toucher : jamais où, ni avec quelle touche, ni qui.",
      "To know how many people are here right now, each visible page makes itself known with a random number. It is not written down anywhere and disappears when the page closes. The cabinet only draws totals from it, hour by hour: which page, for how long, how far. Now and then, a page may also tell the others that it has just been touched: never where, nor with which key, nor by whom.",
    ),
    FOLLOWING === "ask"
      ? t(
          `Si vous avez accepté d’être reconnu, votre navigateur garde un numéro tiré au hasard, et le cabinet en fait un nom d’étoile. L’auteur voit sous ce nom vos visites : quels tiroirs, combien de temps, jusqu’où, ce que vous y trouvez, et les avis que vous donnez. ${FORGETTING[0]}`,
          `If you agreed to be recognised, your browser keeps a number drawn at random, and the cabinet makes the name of a star out of it. Under that name, the author sees your visits: which drawers, for how long, how far, what you find in them, and the opinions you give. ${FORGETTING[1]}`,
        )
      : t(
          `Votre navigateur garde un numéro tiré au hasard, sauf si vous refusez, et le cabinet en fait un nom d’étoile. L’auteur voit sous ce nom vos visites : quels tiroirs, combien de temps, jusqu’où, ce que vous y trouvez, et les avis que vous donnez. ${FORGETTING[0]}`,
          `Your browser keeps a number drawn at random, unless you refuse, and the cabinet makes the name of a star out of it. Under that name, the author sees your visits: which drawers, for how long, how far, what you find in them, and the opinions you give. ${FORGETTING[1]}`,
        ),
    t("Les avis sur les expériences ne sont lus que par l’auteur.", "Opinions on the experiences are only read by the author."),
    t(
      "Comme sur la plupart des sites, le serveur tient aussi un journal de sécurité : l’adresse et le navigateur de qui demande une page, effacés au bout de deux semaines. Rien n’en passe dans le registre, ni dans les visites.",
      "As on most sites, the server also keeps a security log: the address and the browser of whoever asks for a page, erased after two weeks. Nothing in it goes into the register, nor into the visits.",
    ),
    t(
      "Quand quelqu’un arrive, répond ou trouve un secret, le cabinet le raconte aussitôt à son propriétaire, dans un salon Discord : « quelqu’un vient d’ouvrir un tiroir ». Il n’y dit jamais qui.",
      "When somebody arrives, answers or finds a secret, the cabinet immediately tells its owner, in a Discord channel: “somebody has just opened a drawer”. It never says who.",
    ),
    t(
      `Une comparaison ne s’affiche qu’à partir de ${MIN_OTHERS} autres personnes.`,
      `A comparison only shows up once there are at least ${MIN_OTHERS} other people.`,
    ),
  ],
})
setAwayTitle("Quelqu’un vient d’être compté", "Someone has just been counted")

interface Entry {
  question: QuestionId
  title: string
  path: string
  /** Where to go when the visitor has no answer yet. */
  invitation: string
}

const ENTRIES: Entry[] = [
  { question: "first-drawer", title: t("Quel tiroir ont-ils ouvert en premier ?", "Which drawer did they open first?"), path: "/", invitation: t("Ouvrir un tiroir", "Open a drawer") },
  { question: "fractal-shape", title: t("Quel trait ont-ils tiré ?", "What line did they draw?"), path: "/experiences/fractales-vivantes", invitation: t("Tirer un trait", "Draw a line") },
  { question: "fractal-petals", title: t("Combien de pétales en est-il sorti ?", "How many petals came out of it?"), path: "/experiences/fractales-vivantes", invitation: t("Tirer un trait", "Draw a line") },
  { question: "fractal-depth", title: t("Combien d’étages ont-ils descendus dans leur fleur ?", "How many floors did they go down their flower?"), path: "/experiences/fractales-vivantes", invitation: t("Descendre dans une fleur", "Go down a flower") },
  { question: "stillness", title: t("Combien de temps ont-ils laissé la forêt tranquille ?", "How long did they leave the forest alone?"), path: "/experiences/foret-procedurale", invitation: t("Aller ne rien faire", "Go and do nothing") },
  { question: "fish-convinced", title: t("Combien de complices pour retourner 1 500 poissons ?", "How many accomplices to turn 1,500 fish?"), path: "/experiences/drone-swarm", invitation: t("Convaincre des poissons", "Convince some fish") },
  { question: "eye-error", title: t("De combien le décor les trompe-t-il ?", "How far off does the scenery put them?"), path: "/experiences/illusions-visuelles", invitation: t("Se faire avoir", "Get fooled") },
  { question: "extinct-species", title: t("Combien d’espèces ont-ils laissé mourir ?", "How many species did they let die?"), path: "/experiences/microcosm", invitation: t("Éclairer une goutte d’eau", "Light a drop of water") },
  { question: "silent-letters", title: t("Combien de lettres ont-ils fait tomber ?", "How many letters did they drop?"), path: "/experiences/lettres-muettes", invitation: t("Écrire une phrase", "Write a sentence") },
  { question: "detour-most", title: t("À quoi ont-ils laissé le plus de place ?", "What did they leave the most room to?"), path: "/experiences/le-detour", invitation: t("Traverser l’écran", "Cross the screen") },
  { question: "dark-first", title: t("Qu’ont-ils trouvé en premier dans le noir ?", "What did they find first in the dark?"), path: "/experiences/personne-1-resultat", invitation: t("Chercher dans le noir", "Search in the dark") },
  { question: "dark-depth", title: t("Combien de portes ont-ils passées dans le noir ?", "How many doors did they go through in the dark?"), path: "/experiences/personne-1-resultat", invitation: t("Entrer dans quelque chose", "Go inside something") },
  { question: "screen-guess", title: t("En un an dans l’espace, jusqu’où un écran allumé se pousserait-il ?", "How far would a lit screen push itself in a year in space?"), path: "/experiences/ecran-moteur", invitation: t("Voir jusqu’où il va", "See how far it gets") },
  { question: "ant-overshoot", title: t("De combien ont-ils dépassé le nid ?", "How far past the nest did they go?"), path: "/experiences/les-echasses", invitation: t("Rentrer au nid", "Go back to the nest") },
  { question: "jam-slowest", title: t("Jusqu’où ont-ils ralenti ?", "How slow did they get?"), path: "/experiences/bouchon-fantome", invitation: t("Prendre le volant", "Take the wheel") },
  { question: "time-together", title: t("Combien de temps ont-ils tenu compagnie au petit bleu ?", "How long did they keep the little blue one company?"), path: "/experiences/un-peu-plus-tot", invitation: t("Aller le voir", "Go and see it") },
  { question: "turn-fastest", title: t("En combien de temps se sont-ils retournés ?", "How fast did they turn around?"), path: "/experiences/retournez-vous", invitation: t("Se retourner", "Turn around") },
]

/** Longest row, in stars. */
const LONGEST = 36

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag)
  if (className) created.className = className
  if (text) created.textContent = text
  return created
}

/** People as stars: one row per answer, one star for `worth` people, the golden one being the visitor. */
function createRow(label: string, count: number, total: number, worth: number, isYours: boolean): HTMLTableRowElement {
  const row = element("tr", isYours ? "is-yours" : "")
  const name = element("th", "", label)
  name.scope = "row"
  if (isYours) name.append(element("span", "you", t("vous", "you")))
  const sky = element("td", "sky")
  const stars = element("span", "stars")
  // A handful of people still deserves one star.
  const visible = count ? Math.max(1, Math.round(count / worth)) : 0
  stars.style.setProperty("--stars", String(Math.max(0, visible - (isYours ? 1 : 0))))
  if (isYours) sky.append(element("i", "star"))
  sky.append(stars)
  sky.ariaHidden = "true"
  const share = element("td", "share", percent(total ? count / total : 0))
  row.title = t(`${formatNumber(count)} personne${count > 1 ? "s" : ""}`, `${formatNumber(count)} ${count === 1 ? "person" : "people"}`)
  row.append(name, sky, share)
  return row
}

function createHead(what: string): HTMLTableSectionElement {
  const head = element("thead", "visually-hidden")
  const row = element("tr")
  for (const text of [what, t("Visiteurs, en étoiles", "Visitors, as stars"), t("Part", "Share")]) {
    const cell = element("th", "", text)
    cell.scope = "col"
    row.append(cell)
  }
  head.append(row)
  return head
}

function createEntry(entry: Entry, census: Census, worth: number): HTMLElement {
  const section = element("section", "entry")
  const tally = census.tallies[entry.question] ?? []
  const total = tally.reduce((sum, count) => sum + count, 0)
  const yours = answerTo(entry.question)
  const text = element("div", "entry-text")
  text.append(element("h3", "", entry.title))
  const sentence = describe(entry.question, standing(entry.question, census))
  if (sentence) text.append(element("p", "", sentence))
  if (yours === undefined) {
    const link = element("a", "text-button", entry.invitation)
    link.href = entry.path
    text.append(link)
  }
  section.append(text)
  if (total < MIN_OTHERS) {
    const missing = MIN_OTHERS - total
    section.append(element("p", "too-few", t(`Encore ${missing} réponse${missing > 1 ? "s" : ""} avant de pouvoir comparer.`, `${missing} more answer${missing > 1 ? "s" : ""} before anything can be compared.`)))
    return section
  }
  const labels = columnLabels(entry.question)
  const rows = labels.map((label, i) => ({ label, count: tally[i] ?? 0, isYours: yours === i }))
  // Drawers have no natural order: the most opened come first.
  if (entry.question === "first-drawer") rows.sort((a, b) => b.count - a.count)
  const table = element("table")
  const body = element("tbody")
  body.append(...rows.map((row) => createRow(row.label, row.count, total, worth, row.isYours)))
  table.append(createHead(t("Réponse", "Answer")), body)
  section.append(table)
  return section
}

function createDeeds(census: Census, worth: number): HTMLElement {
  const section = element("section", "entry")
  const text = element("div", "entry-text")
  text.append(element("h3", "", t("Ce qu’ils n’avoueront pas", "What they will not admit")))
  text.append(element("p", "", t("Sur l’ensemble des visiteurs.", "Out of all visitors.")))
  section.append(text)
  const visitors = visitorCount(census)
  if (visitors < MIN_OTHERS) {
    section.append(element("p", "too-few", t("Trop peu de visiteurs pour dénoncer qui que ce soit.", "Too few visitors to tell on anybody.")))
    return section
  }
  const table = element("table", "deeds")
  const body = element("tbody")
  for (const deed of DEEDS) {
    const share = deedShare(census, deed) ?? 0
    const sentence = DEED_TEXTS[deed]
    body.append(createRow(sentence[0].toUpperCase() + sentence.slice(1), Math.round(share * visitors), visitors, worth, answerTo(deed) !== undefined))
  }
  table.append(createHead(t("Bêtise", "Mischief")), body)
  section.append(table)
  return section
}

/** The same star is worth the same number of people on the whole page. */
function starWorth(census: Census): number {
  const largest = Math.max(1, ...ENTRIES.flatMap(({ question }) => census.tallies[question] ?? []), ...DEEDS.map((deed) => census.tallies[deed]?.[0] ?? 0))
  const exact = largest / LONGEST
  if (exact <= 1) return 1
  const magnitude = 10 ** Math.floor(Math.log10(exact))
  return ([1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((step) => step * magnitude >= exact) ?? 10) * magnitude
}

function renderLeave(): void {
  const isIn = isCounted()
  byId("leave").hidden = false
  byId("visites").hidden = !isIn
  byId("leave-text").textContent = isIn
    ? t("Vous êtes compté, sans votre nom. Vous pouvez sortir du registre : vos étoiles s’éteignent aussitôt, vos visites et vos avis sont effacés.", "You are counted, without your name. You can leave the register: your stars go out at once, your visits and your opinions are erased.")
    : t("Vous n’êtes plus dans le registre. Le cabinet ne compte plus rien de ce que vous faites.", "You are no longer in the register. The cabinet does not count anything you do.")
  byId("leave-button").textContent = isIn ? t("Sortir du registre", "Leave the register") : t("Revenir dans le registre", "Come back to the register")
}

async function render(): Promise<void> {
  const census = await readCensus()
  const lede = byId("lede")
  renderLeave()
  if (!census) {
    lede.textContent = t("Le registre ne répond pas pour l’instant. Le cabinet, lui, reste ouvert.", "The register is not answering right now. The cabinet itself is still open.")
    return
  }
  const visitors = visitorCount(census)
  const since = formatDay(census.since)
  lede.textContent =
    visitors < MIN_OTHERS
      ? t(
          `Le registre est ouvert depuis le ${since}, et vous êtes parmi les tout premiers. Les comparaisons commencent à ${MIN_OTHERS} visiteurs.`,
          `The register has been open since ${since}, and you are among the very first. Comparisons start at ${MIN_OTHERS} visitors.`,
        )
      : t(
          `${formatNumber(visitors)} personnes ont touché au cabinet depuis le ${since}. L’occupant de « Chut » a tout compté, sans noter un seul nom.`,
          `${formatNumber(visitors)} people have touched the cabinet since ${since}. Whoever lives in “Shh” counted everything, without writing down a single name.`,
        )
  const worth = starWorth(census)
  const scale = byId("scale")
  scale.hidden = visitors < MIN_OTHERS
  scale.replaceChildren(element("i", "star is-other"), worth === 1 ? t("une personne", "one person") : t(`environ ${formatNumber(worth)} personnes`, `about ${formatNumber(worth)} people`), element("i", "star"), t("vous", "you"))
  byId("entries").replaceChildren(...ENTRIES.map((entry) => createEntry(entry, census, worth)), createDeeds(census, worth))
}

byId("leave-button").addEventListener("click", async (event) => {
  if (isFollowed()) {
    location.assign(LEAVE_REGISTER)
    return
  }
  const button = event.currentTarget as HTMLButtonElement
  button.disabled = true
  await setCounted(!isCounted())
  void refreshAttendance()
  await render()
  button.disabled = false
})

byId("visites-note").append(createPrivacyNote({ hasWayOut: false }))
onFollowChange(renderLeave)
askOnce()

// A single star does not make a constellation.
byId("share").hidden = gatherStars(null).length < 2
offerShare(byId("share"), ({ census }) => {
  const stars = gatherStars(census)
  const headline = t("Ma constellation au cabinet.", "My constellation in the cabinet.")
  return {
    file: "constellation",
    text: t("Voilà ce que j’ai fait dans un cabinet de curiosités numériques.", "Here is what I did in a cabinet of digital curiosities."),
    path: "/",
    card: { title: t("Le registre", "The register"), headline, facts: [], colors: NIGHT, paint: (surface, view) => paintConstellation(surface, view, stars) },
  }
})

void render().then(() => {
  // The page has only just found its length.
  if (location.hash === "#visites") byId("visites").scrollIntoView()
})
