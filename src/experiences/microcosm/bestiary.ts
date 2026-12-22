import "./bestiary.css"
import { formatNumber, lang, t } from "../../shared/i18n.ts"
import { reducedMotion } from "../../shared/loop.ts"
import { clamp } from "../../shared/math.ts"
import { NIGHT } from "../../shared/postcard.ts"
import { offerShare, type Shareable } from "../../shared/share.ts"
import { bodyColor, type Disguise, drawFramedPortrait } from "./anatomy.ts"
import { paintBestiary } from "./card.ts"
import type { Collection, Page } from "./collection.ts"
import type { Genome } from "./genome.ts"
import { describeRarity, type Kind, KINDS, SHAPES, typicalGenome, WAYS } from "./kinds.ts"

/** What the bestiary needs to know about the drop behind it. */
export interface Drop {
  countAlive(kind: Kind): number
  follow(kind: Kind): void
}

export interface Opening {
  collection: Collection
  drop: Drop
  /** Page shown first. */
  first: Kind
  /** Kinds met since the last visit. */
  fresh: ReadonlySet<string>
  onClose(): void
}

export const SHADOW: Disguise = { body: "#243050", eyes: "#9aa6c2" }

const GAUGES: { gene: keyof Genome; name: string }[] = [
  { gene: "size", name: t("Taille", "Size") },
  { gene: "speed", name: t("Vitesse", "Speed") },
  { gene: "sense", name: t("Vue", "Sight") },
  { gene: "armor", name: t("Piquants", "Spikes") },
  { gene: "tail", name: t("Queue", "Tail") },
  { gene: "diet", name: t("Chasse", "Hunting") },
]

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (text) element.textContent = text
  return element
}

function drawIn(canvas: HTMLCanvasElement, genome: Genome, phase: number, disguise?: Disguise): void {
  const ratio = Math.min(2, devicePixelRatio || 1)
  const width = Math.round(canvas.clientWidth * ratio)
  const height = Math.round(canvas.clientHeight * ratio)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const context = canvas.getContext("2d")!
  context.clearRect(0, 0, width, height)
  drawFramedPortrait(context, genome, { x: 0, y: 0, width, height }, phase, disguise)
}

function describeProgress(collection: Collection): string {
  if (collection.isComplete) return t("42 espèces sur 42. Vous aviez la réponse, il ne manquait plus que les questions.", "42 species out of 42. You had the answer, only the questions were missing.")
  return t(
    `${collection.size} ${collection.size > 1 ? "espèces rencontrées" : "espèce rencontrée"} sur ${KINDS.length}. Pour en ajouter une, laissez-la s’installer dans la goutte ou touchez-la.`,
    `${collection.size} species met out of ${KINDS.length}. To add one, let it settle in the drop or touch it.`,
  )
}

function describeMeeting({ metAt, settled, peak }: Page): string {
  const date = new Date(metAt).toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long", year: "numeric" })
  if (!settled) return t(`Aperçue le ${date}. Elle ne s’est encore jamais installée dans vos gouttes.`, `Glimpsed on ${date}. It has never settled in your drops yet.`)
  const crowd = formatNumber(peak)
  return t(
    `Rencontrée le ${date}. Elle s’est installée ${settled === 1 ? "une" : settled} fois dans vos gouttes, jusqu’à ${crowd} à la fois.`,
    `Met on ${date}. It settled in your drops ${settled === 1 ? "once" : `${settled} times`}, up to ${crowd} at once.`,
  )
}

function describeCollection(collection: Collection): Shareable {
  const headline = collection.isComplete ? t("J’ai rencontré les 42 espèces d’une goutte d’eau.", "I met all 42 species of a drop of water.") : t("Mon bestiaire tient dans une goutte d’eau.", "My bestiary fits in a drop of water.")
  const facts = [{ value: formatNumber(collection.size), label: t(collection.size > 1 ? "espèces rencontrées" : "espèce rencontrée", "species met") }]
  if (!collection.isComplete) facts.push({ value: formatNumber(KINDS.length - collection.size), label: t("encore dans l’ombre", "still in the dark") })
  return {
    file: "microcosm-bestiaire",
    text: headline,
    card: {
      title: "Microcosm",
      headline,
      facts,
      colors: NIGHT,
      paint: (surface, view) =>
        paintBestiary(
          surface,
          view,
          KINDS.map((kind) => {
            const page = collection.page(kind)
            return page ? { genome: page.genome } : { genome: typicalGenome(kind), disguise: SHADOW }
          }),
          SHAPES.length,
        ),
    },
  }
}

/** Every kind of creature in one table: ways of life from top to bottom, shapes from left to right. */
export function openBestiary({ collection, drop, first, fresh, onClose }: Opening): void {
  const dialog = create("dialog", "bestiary")
  const title = create("h2", "", t("Bestiaire", "Bestiary"))
  dialog.setAttribute("aria-label", title.textContent)

  const head = create("header", "bestiary-head")
  const share = create("button", "text-button", t("Partager mon bestiaire", "Share my bestiary"))
  const close = create("button", "text-button", t("Fermer", "Close"))
  share.type = close.type = "button"
  close.addEventListener("click", () => dialog.close())
  const actions = create("div", "bestiary-actions")
  actions.append(share, close)
  head.append(title, create("p", "bestiary-progress", describeProgress(collection)), actions)

  // On a phone the rows are laid out as a grid, which would hide the table from screen readers without its roles.
  const table = create("table", "bestiary-table")
  table.setAttribute("role", "table")
  const thead = create("thead")
  thead.setAttribute("role", "rowgroup")
  const names = create("tr")
  names.setAttribute("role", "row")
  names.append(create("td"))
  for (const shape of SHAPES) {
    const cell = create("th", "", shape.name)
    cell.scope = "col"
    cell.setAttribute("role", "columnheader")
    names.append(cell)
  }
  thead.append(names)
  const tbody = create("tbody")
  tbody.setAttribute("role", "rowgroup")
  const buttons: HTMLButtonElement[] = []
  const pictures: HTMLCanvasElement[] = []
  WAYS.forEach((way, row) => {
    const line = create("tr")
    line.setAttribute("role", "row")
    const heading = create("th", "", way.name)
    heading.scope = "row"
    heading.setAttribute("role", "rowheader")
    line.append(heading)
    SHAPES.forEach((shape, column) => {
      const kind = KINDS[row * SHAPES.length + column]
      const page = collection.page(kind)
      const button = create("button", "specimen")
      button.type = "button"
      const picture = create("canvas")
      picture.setAttribute("aria-hidden", "true")
      button.append(picture)
      if (page) {
        button.classList.add("is-met")
        button.classList.toggle("is-fresh", fresh.has(kind.id))
        button.style.setProperty("--tint", bodyColor(page.genome.hue, 1, 0.3))
        button.append(create("span", "", kind.name))
        button.setAttribute("aria-label", fresh.has(kind.id) ? t(`${kind.name}, nouvelle`, `${kind.name}, new`) : kind.name)
      } else {
        button.append(create("span", "", "?"))
        button.setAttribute("aria-label", t(`Inconnue : ${way.name}, ${shape.name}`, `Unknown: ${way.name}, ${shape.name}`))
      }
      const index = buttons.length
      button.addEventListener("click", () => choose(index))
      buttons.push(button)
      pictures.push(picture)
      const cell = create("td")
      cell.setAttribute("role", "cell")
      cell.append(button)
      line.append(cell)
    })
    tbody.append(line)
  })
  table.append(thead, tbody)
  const plate = create("div", "bestiary-plate")
  plate.append(table)

  const sheet = create("section", "bestiary-sheet")
  sheet.setAttribute("aria-live", "polite")
  const portrait = create("canvas")
  portrait.setAttribute("aria-hidden", "true")
  const text = create("div")
  sheet.append(portrait, text)

  let chosen = KINDS.indexOf(first)

  function describeKnown(kind: Kind, page: Page): HTMLElement[] {
    const name = create("h3", "", kind.name)
    name.style.color = bodyColor(page.genome.hue, 1, 0.3)
    const latin = create("p", "bestiary-latin")
    latin.append(t("La première s’appelait ", "The first one was called "), create("em", "", page.species), ".")
    const gauges = create("dl", "gauges")
    for (const { gene, name: label } of GAUGES) {
      const value = Math.round(page.genome[gene] * 100)
      const gauge = create("div")
      gauge.style.setProperty("--value", `${value}%`)
      gauge.append(create("dt", "", label), create("dd", "", String(value)))
      gauges.append(gauge)
    }
    const parts: HTMLElement[] = [name, latin, create("p", "", `${kind.way.habit} ${kind.shape.trade}`), gauges, create("p", "", describeMeeting(page)), create("p", "", describeRarity(kind))]
    const alive = drop.countAlive(kind)
    if (alive) {
      const follow = create("button", "button is-quiet", t(alive > 1 ? `En suivre une, parmi ${alive}` : "La suivre dans la goutte", alive > 1 ? `Follow one of the ${alive} alive` : "Follow it in the drop"))
      follow.type = "button"
      follow.addEventListener("click", () => {
        dialog.close()
        drop.follow(kind)
      })
      parts.push(follow)
    }
    return parts
  }

  function describeUnknown(kind: Kind): HTMLElement[] {
    const parts = [
      create("h3", "", t("Encore inconnue", "Still unknown")),
      create("p", "bestiary-latin", `${kind.way.name}, ${kind.shape.name.toLowerCase()}.`),
      create("p", "", `${kind.shape.clue} ${kind.way.clue}`),
      create("p", "", describeRarity(kind)),
    ]
    const alive = drop.countAlive(kind)
    if (alive) {
      const sighting =
        alive > 1
          ? t(`Il y en a ${alive} dans votre goutte en ce moment. Trouvez-en une et touchez-la.`, `There are ${alive} in your drop right now. Find one and touch it.`)
          : t("Il y en a une dans votre goutte en ce moment. Trouvez-la et touchez-la.", "There is one in your drop right now. Find it and touch it.")
      parts.push(create("p", "bestiary-sighting", sighting))
    }
    return parts
  }

  function drawPage(phase: number): void {
    const kind = KINDS[chosen]
    const page = collection.page(kind)
    drawIn(portrait, page?.genome ?? typicalGenome(kind), phase, page ? undefined : SHADOW)
  }

  function choose(index: number): void {
    chosen = index
    buttons.forEach((button, i) => {
      button.tabIndex = i === index ? 0 : -1
      if (i === index) button.setAttribute("aria-current", "true")
      else button.removeAttribute("aria-current")
    })
    const kind = KINDS[index]
    const page = collection.page(kind)
    text.replaceChildren(...(page ? describeKnown(kind, page) : describeUnknown(kind)))
    text.scrollTop = 0
    if (dialog.open) drawPage(0)
  }

  dialog.addEventListener("keydown", (event) => {
    // The drop also listens to the keyboard.
    event.stopPropagation()
    const current = buttons.indexOf(event.target as HTMLButtonElement)
    if (current < 0) return
    const columns = SHAPES.length
    const column = current % columns
    const steps: Record<string, number> = {
      ArrowLeft: column > 0 ? -1 : 0,
      ArrowRight: column < columns - 1 ? 1 : 0,
      ArrowUp: current >= columns ? -columns : 0,
      ArrowDown: current < KINDS.length - columns ? columns : 0,
      Home: -column,
      End: columns - 1 - column,
    }
    if (!(event.key in steps)) return
    event.preventDefault()
    const next = clamp(current + steps[event.key], 0, KINDS.length - 1)
    choose(next)
    buttons[next].focus()
  })
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close())

  dialog.append(head, plate, sheet)
  document.body.append(dialog)
  offerShare(share, () => describeCollection(collection))
  choose(chosen)
  dialog.showModal()
  buttons[chosen].focus()

  const drawAll = () =>
    KINDS.forEach((kind, i) => {
      const page = collection.page(kind)
      drawIn(pictures[i], page?.genome ?? typicalGenome(kind), i * 1.7, page ? undefined : SHADOW)
    })
  const observer = new ResizeObserver(() => {
    drawAll()
    drawPage(0)
  })
  observer.observe(plate)
  let handle = 0
  if (!reducedMotion) {
    handle = requestAnimationFrame(function swim(now) {
      drawPage(now / 250)
      handle = requestAnimationFrame(swim)
    })
  }
  dialog.addEventListener("close", () => {
    cancelAnimationFrame(handle)
    observer.disconnect()
    dialog.remove()
    onClose()
  })
}
