import { type Census, DEEDS, MIN_OTHERS, type QuestionId } from "../shared/census.ts"
import { mountChrome } from "../shared/chrome.ts"
import "./style.css"
import { answerTo, isCounted, readCensus, setCounted, standing } from "../shared/community.ts"
import { formatDay, formatNumber, t } from "../shared/i18n.ts"
import { gatherStars, paintConstellation } from "../shared/constellation.ts"
import { byId, setAwayTitle } from "../shared/page.ts"
import { NIGHT } from "../shared/postcard.ts"
import { refreshAttendance } from "../shared/presence.ts"
import { offerShare } from "../shared/share.ts"
import { columnLabels, DEED_TEXTS, deedShare, describe, percent, visitorCount } from "../shared/standings.ts"

mountChrome({
  slug: "registre",
  title: t("Le registre", "The register"),
  notice: [
    t(
      "Le cabinet compte les gestes, pas les gens. Quand vous répondez à une question sans le savoir, une colonne grandit d’une unité : « un trait de plus à sept pétales ». C’est tout ce qui est gardé.",
      "The cabinet counts gestures, not people. When you answer a question without knowing it, a column grows by one: “one more line with seven petals”. That is all that is kept.",
    ),
    t(
      "Aucun nom, aucun cookie, aucune adresse. Chaque réponse a son propre reçu, tiré au hasard et gardé par votre navigateur : lui seul peut la déplacer ou la retirer, et rien ne relie vos réponses entre elles.",
      "No name, no cookie, no address. Each answer has its own random receipt, kept by your browser: nothing else can move or withdraw it, and nothing links your answers together.",
    ),
    t(
      "Pour savoir combien de personnes sont là en ce moment, chaque page visible se signale avec un numéro tiré au hasard. Il n’est écrit nulle part et disparaît quand la page se ferme. Il arrive aussi qu’une page dise aux autres qu’on vient de la toucher : jamais où, ni avec quelle touche, ni qui.",
      "To know how many people are here right now, each visible page makes itself known with a random number. It is not written down anywhere and disappears when the page closes. Now and then, a page may also tell the others that it has just been touched: never where, nor with which key, nor by whom.",
    ),
    t(
      "Quand quelqu’un arrive, répond ou trouve un secret, le cabinet le raconte aussitôt à son propriétaire, dans un salon Discord : « quelqu’un vient d’ouvrir un tiroir ». Il ne dit jamais qui, parce qu’il ne le sait pas.",
      "When somebody arrives, answers or finds a secret, the cabinet immediately tells its owner, in a Discord channel: “somebody has just opened a drawer”. It never says who, because it does not know.",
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
  byId("leave-text").textContent = isIn
    ? t("Vous êtes compté, sans votre nom. Vous pouvez sortir du registre : vos étoiles s’éteignent aussitôt.", "You are counted, without your name. You can leave the register: your stars go out at once.")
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
  const button = event.currentTarget as HTMLButtonElement
  button.disabled = true
  await setCounted(!isCounted())
  void refreshAttendance()
  await render()
  button.disabled = false
})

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

void render()
