import { readCensus, record, recordOnce } from "../shared/community.ts"
import { t } from "../shared/i18n.ts"
import { playNoise } from "../shared/sound.ts"
import { trail } from "../shared/trail.ts"
import type { Act, View } from "../keeper/act.ts"
import { Board, keyOf } from "./board.ts"
import { DRAWERS, type DrawerSpec, EXPERIENCES } from "./catalog.ts"
import { openCard, openTornPage, openWheel } from "./riddle.ts"
import { whispers } from "./whispers.ts"

const STUCK_PULLS = 5
const NO_PULLS = 7
const WHISPER_SECONDS = 6.4

interface Host {
  say(text: string): void
  /** The label of the last specimen has been read for the first time. */
  onFinished(): void
}

/** The furniture of a browser without 3D: the same drawers, that do the same things. */
export class FlatFurniture {
  readonly board = new Board((key) => this.pull(key))
  act: Act | null = null
  view: View | null = null
  private readonly host: Host
  private active: string | null = null
  private pulls = 0
  private refusals = 0
  private whispering = 0

  constructor(host: Host) {
    this.host = host
    this.board.element.className = "board is-flat"
  }

  private open(key: string | null): void {
    clearInterval(this.whispering)
    this.active = key
    for (const spec of DRAWERS) this.board.button(keyOf(spec)).classList.toggle("is-open", keyOf(spec) === key)
    this.act?.showControls(key === "recursive")
    if (key) playNoise({ frequency: 520, duration: 0.42, gain: 0.35, q: 0.7 })
  }

  isOpen(key: string): boolean {
    return this.active === key
  }

  examineShards(): void {
    openWheel(() => {
      trail.mendKnob()
      this.host.say(t("La poignée est revenue sur « Vrai ».", "The knob is back on “Real”."))
    })
  }

  readCard(): void {
    openCard(
      () => this.board.refresh(),
      () => this.host.onFinished(),
      (card) => this.act?.furnishCard(card),
    )
  }

  private pull(key: string): void {
    const spec = DRAWERS.find((entry) => keyOf(entry) === key)!
    const wasOpen = this.active === key
    recordOnce("first-drawer", key)
    const leaves = wasOpen && (spec.kind === "experience" || spec.kind === "eyes" || spec.kind === "about")
    if (!leaves && !(wasOpen && spec.kind === "empty")) this.act?.pulled(key)
    const said = this.react(spec, wasOpen)
    if (said) this.host.say(said)
    this.board.announce(this.act?.shapeOf(key) ?? "")
  }

  /** Does what the drawer does, and returns what is said about it. */
  private react(spec: DrawerSpec, wasOpen: boolean): string {
    const key = keyOf(spec)
    switch (spec.kind) {
      case "experience":
        if (wasOpen) location.href = spec.experience!.path
        this.open(key)
        return `${spec.experience!.title}. ${spec.experience!.line}`
      case "random": {
        const experience = EXPERIENCES[Math.floor(Math.random() * EXPERIENCES.length)]
        this.open(experience.id)
        this.board.button(experience.id).focus()
        return `${experience.title}. ${experience.line}`
      }
      case "fake":
        return this.pullFake()
      case "stuck":
        return this.pullStuck(wasOpen)
      case "slam":
        return this.insist(wasOpen)
      case "eyes":
        if (wasOpen) location.href = "/registre/"
        this.open(key)
        this.listen()
        return ""
      case "recursive":
        this.open(wasOpen ? null : key)
        if (wasOpen) return t("Vous êtes dans le tiroir du cabinet. C’est le même cabinet.", "You are inside the cabinet’s drawer. It is the same cabinet.")
        return this.act?.describeSmall() ?? t("Un cabinet. Rouvrez-le pour entrer dedans.", "A cabinet. Click again to go inside.")
      case "empty":
        return this.lookInside(wasOpen)
      case "about":
        if (wasOpen) location.href = "https://sorokdva.eu"
        this.open(key)
        return t("Sorok-Dva, quarante-deux en russe. C’est lui qui range. Rouvrez pour aller le voir.", "Sorok-Dva, Russian for forty-two. He keeps the place tidy. Click again to visit him.")
    }
  }

  private pullFake(): string {
    if (trail.knobMended) {
      this.open("fake")
      setTimeout(() => this.active === "fake" && this.readCard(), 2600)
      return t("Il n’a jamais été faux. Il attendait d’avoir quelqu’un à mettre dedans.", "It was never fake. It was waiting to have someone to put inside.")
    }
    this.open(null)
    if (trail.knobBroken) return t("Sans poignée, ça n’ouvre plus.", "Without a knob, it will not open.")
    trail.breakKnob()
    record("broke-knob")
    return trail.found.length
      ? t("C’était un faux tiroir. Et voilà d’où viennent vos éclats.", "That was a fake drawer. And that is where your shards come from.")
      : t("C’était un faux tiroir. Vous avez cassé la poignée.", "That was a fake drawer. You broke the knob.")
  }

  private pullStuck(wasOpen: boolean): string {
    if (this.pulls >= STUCK_PULLS) {
      this.open(wasOpen ? null : "stuck")
      return ""
    }
    playNoise({ frequency: 160 + this.pulls * 40, duration: 0.16, gain: 0.8 })
    if (++this.pulls < STUCK_PULLS) return this.pulls === STUCK_PULLS - 1 ? t("Presque.", "Almost.") : t("Il résiste.", "It resists.")
    record("freed-marbles")
    this.open("stuck")
    return t("42 billes. Elles étaient triées.", "42 marbles. They used to be sorted.")
  }

  private insist(wasOpen: boolean): string {
    if (trail.noConvinced) {
      if (wasOpen) openTornPage()
      this.open("slam")
      return t("Une page arrachée. Rouvrez pour la lire.", "A torn page. Click again to read it.")
    }
    this.open(null)
    if (++this.refusals < NO_PULLS) return this.refusals > NO_PULLS - 3 ? t("Il hésite.", "It hesitates.") : t("Il a dit non.", "It said no.")
    trail.convinceNo()
    record("convinced-no")
    this.board.refresh()
    this.open("slam")
    return t("Bon. D’accord. Il cachait une page arrachée, rouvrez pour la lire.", "Fine. All right. It was hiding a torn page, click again to read it.")
  }

  private lookInside(wasOpen: boolean): string {
    if (wasOpen && this.act) this.act.examineMarks()
    else if (wasOpen && trail.found.length) this.examineShards()
    this.open(wasOpen ? null : "empty")
    if (wasOpen) return ""
    if (this.act) return this.act.describeEmptyDrawer()
    const count = trail.found.length
    if (trail.knobMended) return t("Vide, pour de bon cette fois.", "Empty, for good this time.")
    if (!count) return t("Vide. Quelque chose de rond y a laissé une trace.", "Empty. Something round left a mark in it.")
    return t(`${count} éclat${count > 1 ? "s" : ""} sur 6. Rouvrez pour les examiner.`, `${count} shard${count > 1 ? "s" : ""} out of 6. Click again to examine them.`)
  }

  /** Nobody can look away from a word: it waits for a moment, then talks. */
  private listen(): void {
    let index = 0
    let secrets = this.act?.whispers() ?? []
    void readCensus().then((census) => (secrets = [...secrets, ...whispers(census)]))
    const speak = (): void => {
      if (secrets.length) this.host.say(secrets[index++ % secrets.length])
    }
    this.whispering = window.setInterval(speak, WHISPER_SECONDS * 1000)
    setTimeout(() => this.active === "eyes" && !index && speak(), 1800)
  }
}
