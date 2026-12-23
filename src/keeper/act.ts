import "./keeper.css"
import { formatDay, t } from "../shared/i18n.ts"
import { keeper, type Stop, STOPS } from "../shared/keeper.ts"
import { reducedMotion } from "../shared/loop.ts"
import { damping } from "../shared/math.ts"
import { signal } from "../shared/signal.ts"
import { playNoise } from "../shared/sound.ts"
import { animate, createButton, createSurface, element, openDialog } from "./dom.ts"
import { Dust, paintDust } from "./figures.ts"
import { NOTES, strike } from "./notes.ts"
import { belongingOf, BOLTS, opensBolts, ORDERS } from "./pages.ts"
import { openPlates } from "./plates.ts"
import { paintThing } from "./things.ts"

/** What the furniture shows of all this. There is one way with a graphics card and another without. */
export interface View {
  /** The dust of a drawer draws the figure of its note. */
  sound(drawer: string): void
  /** Knocks on a drawer from the inside. */
  knock(drawer: string): void
  /** Turns the small furniture, in radians from its front. */
  turn(yaw: number): void
  /** Something has moved behind the furniture. */
  refresh(): void
  /** Goes behind the furniture, for the first time or not. */
  goBehind(): void
}

interface Host {
  say(text: string): void
  /** The links of the front page. What was picked up is put next to them. */
  links: HTMLElement
  /** The position has been taken. */
  onKeeper(): void
  /** Names of the places, for the links. */
  places: readonly { id: string; title: string; path: string }[]
}

const FACES: [reach: number, name: string][] = [
  [0.45, t("de face", "from the front")],
  [2.2, t("de profil", "from the side")],
  [Infinity, t("de dos : une petite porte, cinq verrous, une serrure", "from behind: a little door, five bolts, a lock")],
]
/** How far the small one has to be turned before its back is there to be seen. */
const BEHIND = 2.2

/** What happens once the position of keeper is open, whatever it looks like. */
export class Act {
  readonly controls = element("div", "small-controls visually-hidden")
  view: View | null = null
  private readonly host: Host
  private readonly slider = element("input")
  private readonly door = createButton(t("La petite porte", "The little door"), "button is-quiet")
  private readonly rack = element("div", "keeper-rack")
  private readonly passage = createButton(t("Passer derrière le meuble", "Go round the back"), "text-button")
  /** Last drawers that sounded. */
  private played: string[] = []
  private hasFollowed = false
  private hasTurned = false
  private isBusy = false

  constructor(host: Host) {
    this.host = host
    // Bolts that nobody has opened are shut, whatever the memory says.
    if (!opensBolts(keeper.read().tune)) keeper.write({ tune: [] })
    this.slider.type = "range"
    this.slider.min = "-180"
    this.slider.max = "180"
    this.slider.step = "15"
    this.slider.value = "0"
    this.slider.setAttribute("aria-label", t("Tourner le petit cabinet", "Turn the small cabinet"))
    this.slider.addEventListener("input", () => {
      this.view?.turn((Number(this.slider.value) * Math.PI) / 180)
      this.turned((Number(this.slider.value) * Math.PI) / 180)
    })
    this.door.addEventListener("click", () => this.tryDoor())
    this.controls.append(this.slider, this.door)
    this.controls.hidden = true
    this.rack.role = "group"
    this.rack.ariaLabel = t("Ce que vous avez ramassé", "What you picked up")
    this.passage.addEventListener("click", () => this.view?.goBehind())
    this.passage.hidden = !this.isKeeper
    host.links.append(this.passage)
    host.links.after(this.rack)
    this.fillRack()
    // Something may have been found, or lent, in another tab or since this page was left.
    for (const kind of ["pageshow", "focus"]) addEventListener(kind, () => this.refresh())
  }

  /** A door that would give way if somebody pushed it. */
  get isUnlocked(): boolean {
    const { tune, other } = keeper.read()
    return tune.length === BOLTS && other !== null
  }

  get isKeeper(): boolean {
    return keeper.read().since !== null
  }

  refresh(): void {
    this.fillRack()
    this.view?.refresh()
    if (!this.isKeeper || !this.passage.hidden) return
    this.passage.hidden = false
    this.host.onKeeper()
  }

  /** Back in front of the furniture. */
  comeBack(): void {
    this.refresh()
    const next = this.passage.hidden ? document.querySelector<HTMLElement>(".board button[tabindex='0']") : this.passage
    next?.focus({ preventScroll: true })
  }

  // The five things

  /** A drawer has been pulled: it sounds, and the bolts listen. */
  pulled(drawer: string): void {
    const note = NOTES[drawer]
    if (!note || this.isBusy) return
    strike(note.step)
    this.view?.sound(drawer)
    this.played = [...this.played, drawer].slice(-BOLTS)
    if (!keeper.read().tune.length && opensBolts(this.played)) this.openBolts(this.played)
  }

  /** The figure in words, for whoever cannot see it. */
  shapeOf(drawer: string): string {
    const note = NOTES[drawer]
    return note ? t(`La poussière dessine ${note.shape}.`, `The dust draws ${note.shape}.`) : ""
  }

  private openBolts(tune: string[]): void {
    keeper.write({ tune })
    signal("five-bolts")
    this.isBusy = true
    tune.forEach((drawer, i) => setTimeout(() => {
      strike(NOTES[drawer].step, { gain: 0.8 })
      this.view?.knock(drawer)
    }, 1500 + i * 420))
    for (let i = 0; i < BOLTS; i++) playNoise({ frequency: 240 + i * 25, duration: 0.14, gain: 1, q: 2.4, delay: 4.1 + i * 0.17 })
    setTimeout(() => {
      this.isBusy = false
      this.view?.refresh()
      this.host.say(t("Cinq verrous ont glissé, derrière le meuble.", "Five bolts have slid, behind the furniture."))
    }, 4100)
  }

  describeEmptyDrawer(): string {
    const left = STOPS.length - keeper.read().found.length
    if (left === STOPS.length) return t("Vide. Enfin, presque : cinq traces dans la poussière. Rouvrez pour les examiner.", "Empty. Well, almost: five marks in the dust. Click again to examine them.")
    if (left) return t(`Encore ${left} trace${left > 1 ? "s" : ""} dans la poussière. Rouvrez pour les examiner.`, `${left} mark${left > 1 ? "s" : ""} left in the dust. Click again to examine them.`)
    return t("Vide. Il a tout laissé derrière lui.", "Empty. Everything was left behind.")
  }

  /** Marks of things that are not there any more. */
  examineMarks(): void {
    if (document.querySelector("dialog[open]")) return
    const { found } = keeper.read()
    const list = element("ul", "marks")
    for (const stop of STOPS) {
      const place = this.host.places.find(({ id }) => id === stop)!
      const item = element("li")
      const { canvas, context } = createSurface(52, 52)
      const words = element("div")
      const link = element("a", "", place.title)
      link.href = place.path
      words.append(link)
      if (found.includes(stop)) {
        const { thing, page } = belongingOf(stop)
        paintThing(context, thing, 26, 26, 19, 0)
        words.append(element("span", "page", page))
      } else {
        // A lighter patch, all of them alike: something lay here for a long time.
        const patch = context.createRadialGradient(26, 26, 6, 26, 26, 24)
        patch.addColorStop(0, "rgba(0, 0, 0, 0.75)")
        patch.addColorStop(0.72, "rgba(0, 0, 0, 0.6)")
        patch.addColorStop(0.86, "rgba(255, 207, 133, 0.42)")
        patch.addColorStop(1, "rgba(255, 207, 133, 0)")
        context.fillStyle = patch
        context.fillRect(0, 0, 52, 52)
        words.append(element("span", "", ORDERS[stop]))
      }
      item.append(canvas, words)
      list.append(item)
    }
    const close = createButton(t("Refermer", "Close"), "button is-quiet")
    const title = found.length === STOPS.length ? t("Plus rien dans la poussière", "Nothing left in the dust") : t("Des traces dans la poussière", "Marks in the dust")
    const dialog = openDialog("shard-note marks-note", [
      element("h2", "", title),
      element("blockquote", "", t("J’ai toujours fait ce qu’on me disait. Sauf en partant.", "I always did as I was told. Except on my way out.")),
      list,
      close,
    ])
    close.addEventListener("click", () => dialog.close())
    close.focus()
  }

  /** Each thing can be rung again, next to the drawers. */
  private fillRack(): void {
    const { found } = keeper.read()
    this.rack.hidden = !found.length
    if (this.rack.childElementCount === found.length) return
    this.rack.replaceChildren(...found.map((stop) => this.createSlot(stop)))
  }

  private createSlot(stop: Stop): HTMLButtonElement {
    const { thing, drawer, name, page } = belongingOf(stop)
    const { step, figure } = NOTES[drawer]
    const side = 68
    const { canvas, context } = createSurface(side, side)
    const slot = createButton("", "keeper-slot")
    slot.ariaLabel = name
    slot.append(canvas)
    const dust = new Dust(420)
    let isRinging = false
    let until = 0
    const paint = (time: number, amount: number): void => {
      context.clearRect(0, 0, side, side)
      context.fillStyle = "#ffcf85"
      context.globalAlpha = amount
      if (amount) paintDust(context, dust, 4, 4, side - 8, 1.25)
      context.globalAlpha = 1
      if (amount < 1) paintThing(context, thing, side / 2, side / 2, 21, time, 1 - amount)
    }
    paint(0, 0)
    slot.addEventListener("click", () => {
      strike(step)
      dust.scatter()
      if (reducedMotion) for (let i = 0; i < 90; i++) dust.settle(figure, 1 / 60)
      until = performance.now() + 5200
      this.host.say(`${page} ${this.shapeOf(drawer)}`)
      if (isRinging) return
      isRinging = true
      let amount = 0
      animate(canvas, (dt, time) => {
        if (!isRinging) return
        const isOver = performance.now() > until
        if (!reducedMotion && !isOver) dust.settle(figure, dt, 6)
        amount += (Number(!isOver) - amount) * (reducedMotion ? 1 : damping(7, dt))
        if (isOver && amount < 0.01) {
          isRinging = false
          amount = 0
        }
        paint(reducedMotion ? 0 : time, amount)
      })
    })
    return slot
  }

  // The small furniture

  describeSmall(): string {
    if (this.isUnlocked && !this.isKeeper) return t("Un cabinet. Il y a du courant d’air dedans.", "A cabinet. There is a draught in it.")
    return t("Un cabinet. Quelqu’un vient d’y ouvrir un tiroir.", "A cabinet. Somebody has just opened a drawer in it.")
  }

  showControls(isOpen: boolean): void {
    if (this.controls.hidden === !isOpen) return
    // Whoever is using them has not finished.
    if (!isOpen && this.controls.contains(document.activeElement)) return
    this.controls.hidden = !isOpen
    if (!isOpen) this.slider.value = "0"
    this.turned(0)
  }

  /** The small one has been turned that far, by a hand or by a key. */
  turned(yaw: number): void {
    const away = Math.abs(yaw)
    this.slider.value = String(Math.round((yaw * 180) / Math.PI))
    this.slider.setAttribute("aria-valuetext", FACES.find(([reach]) => away < reach)![1])
    this.door.hidden = away < BEHIND
    if (away > 0.7 && !this.hasFollowed) {
      this.hasFollowed = true
      playNoise({ frequency: 130, duration: 0.5, gain: 0.6, q: 0.8 })
      this.host.say(t("Le grand a suivi. Un peu.", "The big one followed. A little."))
    }
    if (away < BEHIND || this.hasTurned) return
    this.hasTurned = true
    keeper.write({ isBehindKnown: true })
    this.host.say(t("Le dos n’est pas verni. Il y a une porte.", "The back is not varnished. There is a door."))
  }

  tryDoor(): void {
    const { tune, other, since } = keeper.read()
    if (since || this.isUnlocked) return this.view?.goBehind()
    playNoise({ frequency: 420, duration: 0.09, gain: 0.8, q: 2 })
    if (tune.length) this.host.say(t("Les verrous sont ouverts. Pas la serrure, et la clé n’est pas ici.", "The bolts are open. The lock is not, and the key is not here."))
    else if (other) this.host.say(t("La serrure est ouverte. Les cinq verrous tremblent dès qu’un tiroir sonne, sans plus.", "The lock is open. The five bolts tremble whenever a drawer rings, and no more."))
    else this.host.say(t("Une serrure, et cinq verrous qui tremblent dès qu’un tiroir sonne.", "A lock, and five bolts that tremble whenever a drawer rings."))
  }

  // The plate of glass

  /** A line and a button on the label of the last specimen. */
  furnishCard(card: HTMLDialogElement): void {
    const { since, other } = keeper.read()
    const line = element("p", "", t("Préparé entre deux plaques de verre. Il n’y en a qu’une.", "Mounted between two plates of glass. There is only one."))
    if (other) line.textContent = t("Préparé entre deux plaques de verre. L’une des deux n’est pas à vous.", "Mounted between two plates of glass. One of them is not yours.")
    const button = createButton(t("Regarder le verre", "Look at the glass"), "button is-quiet")
    button.addEventListener("click", () => {
      card.close()
      this.showPlates(null)
    })
    const rest = card.querySelector("blockquote")!
    rest.before(line)
    if (since) rest.after(element("p", "", t(`Prise le ${formatDay(since)}.`, `Filled on ${formatDay(since)}.`)))
    card.querySelector(".card-actions")!.children[0].after(button)
  }

  showPlates(received: string | null): void {
    openPlates(received, {
      onKey: () => {
        playNoise({ frequency: 700, duration: 0.1, gain: 0.8, q: 3, delay: 1.1 })
        playNoise({ frequency: 380, duration: 0.16, gain: 1, q: 2, delay: 1.24 })
        this.view?.refresh()
      },
    })
  }

  /** What the occupant of the drawer "Chut" knows about it. */
  whispers(): string[] {
    const { tune, other, since, found } = keeper.read()
    if (since) return [t("Chut. Le nouveau gardien est là. C’est vous, je crois.", "Shh. The new keeper is here. I think it is you.")]
    const lines: string[] = []
    if (!other) lines.push(t("Tout le monde a une plaque de verre. Il n’y en a pas deux pareilles, et aucune ne montre rien toute seule.", "Everybody has a plate of glass. No two are alike, and none of them shows anything on its own."))
    if (!tune.length) {
      if (found.length < STOPS.length) lines.push(t("Il est parti en vidant ses poches. Regardez dans « Vide ».", "The keeper’s pockets were emptied on the way out. Look in “Empty”."))
      lines.push(t("Il sifflait le même air tous les soirs. Cinq notes, dans l’ordre où il posait ses affaires.", "I heard the same tune whistled every evening. Five notes, in the order the things were put down."))
    }
    lines.push(t("Le petit fait tout comme le grand. Ou l’inverse.", "The small one does everything the big one does. Or the other way round."))
    return lines
  }
}
