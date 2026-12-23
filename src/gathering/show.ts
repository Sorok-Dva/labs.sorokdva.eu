import "./style.css"
import { ACTS, END, type Gathering, LIGHTS } from "../shared/gathering.ts"
import { formatDay, formatNumber, lang, t } from "../shared/i18n.ts"
import { createInvitation } from "../shared/invitation.ts"
import { fitCanvas, reducedMotion, startLoop } from "../shared/loop.ts"
import { clamp, damping, lerp, smoothstep, TAU } from "../shared/math.ts"
import { touch } from "../shared/presence.ts"
import { createRandom } from "../shared/random.ts"
import { keepLight } from "../shared/trail.ts"
import { BONDS, figureOf, type Light, placeLight, ringAt, secondOf, type Stage } from "./dance.ts"
import { Bells } from "./melody.ts"
import { type Color, SHAPE, Sky } from "./sky.ts"

/** The visitor's own light answers this often at most, in milliseconds. */
const BREATH = 260
/** How long the gestures of the others are held back, on top of the time between two calls, so that all pages show them together. */
const MARGIN = 450
const SPARK = 420
const RIPPLE = 1900
const NIGHT_TINTS: Color[] = [[0.95, 0.94, 0.9], [0.72, 0.85, 1], [1, 0.86, 0.8], [0.86, 0.82, 1], [0.8, 0.97, 0.95]]
/** How long the last one waits before following the others. */
const PATIENCE = 84_000

interface Star {
  x: number
  y: number
  size: number
  rank: number
  phase: number
  tint: Color
  sector: number
}

/** From the shining of an instant to nothing, without ever jumping. */
function glowOf(age: number, length: number): number {
  return age < 0 ? 0 : Math.min(1, age / 110) * Math.exp(-age / length)
}

function readColor(name: string): Color {
  const probe = document.createElement("i")
  probe.style.color = `var(${name})`
  document.body.append(probe)
  const [red, green, blue] = (getComputedStyle(probe).color.match(/[\d.]+/g) ?? ["0", "0", "0"]).map(Number)
  probe.remove()
  return [red / 255, green / 255, blue / 255]
}

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.className = className
  return element
}

export class Show {
  private readonly root = create("div", "gathering")
  private readonly line = create("p", "gathering-line")
  private readonly you = create("span", "gathering-you")
  private readonly leave = create("button", "gathering-leave")
  private readonly bells = new Bells()
  private readonly sky: Sky | null
  private readonly startAt: number
  private readonly onGone: () => void
  private readonly joinedAt: number
  private readonly tints: Color[]
  private readonly own: Color
  private state: Gathering
  private stage: Stage = { width: 1, height: 1, top: 60, isStill: reducedMotion }
  private stars: Star[] = []
  private lights: Light[] = []
  /** Last time each light shone, and how strongly. */
  private readonly shone = Array.from({ length: LIGHTS }, () => ({ at: -Infinity, power: 0 }))
  private readonly awaited: { light: number; at: number }[] = []
  private readonly known = new Set<string>()
  private readonly ripples: { light: number; at: number; isOwn: boolean }[] = []
  private readonly sparks: { x: number; y: number; at: number }[] = []
  private readonly told: number[] = []
  private ownAt = -Infinity
  private chorusAt = -Infinity
  private chorusKnown: number | null = null
  private isKept = false
  private glow = 0
  private share = 0
  private previous: number
  private written = ""
  private writing = 0
  private readonly stopLoop: () => void
  private readonly cleanUp = new AbortController()

  constructor(state: Gathering, startAt: number, onGone: () => void) {
    this.state = state
    this.startAt = startAt
    this.onGone = onGone
    this.previous = this.joinedAt = Math.max(0, this.now())
    const ground = readColor("--ground")
    const isDay = ground[0] * 0.21 + ground[1] * 0.72 + ground[2] * 0.07 > 0.35
    const ink: Color = isDay ? [0.07, 0.13, 0.32] : [0.74, 0.85, 1]
    this.own = isDay ? [0.83, 0.2, 0.04] : [1, 0.74, 0.36]
    this.tints = isDay ? [ink] : NIGHT_TINTS

    const canvas = create("canvas", "gathering-sky")
    canvas.ariaHidden = "true"
    this.you.ariaHidden = "true"
    this.you.textContent = t("vous", "you")
    this.leave.type = "button"
    this.leave.textContent = t("Laisser partir les lumières", "Let the lights go")
    this.leave.addEventListener("click", () => this.dismiss())
    const voice = create("p", "visually-hidden")
    voice.role = "status"
    this.root.popover = "manual"
    this.root.append(canvas, this.line, this.you, this.leave, voice)
    document.body.append(this.root)
    this.rise()

    let sky: Sky | null = null
    try {
      sky = new Sky(canvas, isDay, { ground, ink, own: this.own })
    } catch (error) {
      // The words and the bells are still there.
      console.warn(error)
      canvas.remove()
    }
    this.sky = sky
    fitCanvas(canvas, ({ width, height }) => this.resize(width, height), 1.5)
    this.update(state)
    this.listen()
    // A live region only speaks about what changes once it is there.
    setTimeout(() => (voice.textContent = this.describe()), Math.max(0, -this.now()) + 600)
    this.stopLoop = startLoop((dt) => this.frame(dt))
  }

  private now(): number {
    return performance.now() - this.startAt
  }

  /** Above everything, a full screen included, and without taking anything away from it. */
  private rise(): void {
    if (!this.root.showPopover) return
    if (this.root.matches(":popover-open")) this.root.hidePopover()
    this.root.showPopover()
  }

  private listen(): void {
    const { signal } = this.cleanUp
    addEventListener("pointerdown", (event) => event.isTrusted && event.target !== this.leave && this.gesture(event.clientX, event.clientY), { capture: true, passive: true, signal })
    addEventListener("keydown", (event) => {
      if (!event.isTrusted || event.repeat) return
      // An open dialog is what Escape closes first.
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        // One step back at a time: whatever goes on underneath is not over.
        event.stopPropagation()
        event.preventDefault()
        return this.dismiss()
      }
      if (!["Shift", "Control", "Alt", "Meta", "Tab", "Escape"].includes(event.key)) this.gesture()
    }, { capture: true, signal })
    document.addEventListener("fullscreenchange", () => this.rise(), { signal })
  }

  private describe(): string {
    const { light } = this.state
    return [
      t("Vous êtes quarante-deux ici, en même temps. Autour de la page, une lumière pour chacun, pendant une minute et demie.", "There are forty-two of you here, at the same time. Around the page, one light for each, for a minute and a half."),
      light === undefined ? "" : t("Vos touches font briller la vôtre.", "Your keys make yours shine."),
      t("Échap les laisse partir. Combien faut-il de personnes pour rallumer les étoiles ? Quarante-deux.", "Escape lets them go. How many people does it take to relight the stars? Forty-two."),
    ].join(" ")
  }

  /** News from the server: who is there, and what they have done since last time. */
  update(state: Gathering): void {
    this.state = state
    const now = this.now()
    const delay = state.pace + MARGIN
    for (const [light, at] of state.rings) {
      const key = `${light}:${at}`
      if (this.known.has(key)) continue
      this.known.add(key)
      // The visitor's own gestures have already been shown here.
      if (light === state.light && this.told.some((time) => Math.abs(time - at) < 900)) continue
      if (at + delay > now - 1200) this.awaited.push({ light, at: Math.max(now, at + delay) })
    }
    if (state.chorus !== null && state.chorus !== this.chorusKnown) {
      this.chorusKnown = state.chorus
      if (state.chorus + delay > now - 4000) this.chorusAt = Math.max(now, state.chorus + delay)
    }
  }

  private resize(width: number, height: number): void {
    const bar = document.querySelector<HTMLElement>(".bar, .hub-bar")?.offsetHeight ?? 60
    this.stage = { ...this.stage, width, height, top: bar + (width <= 640 ? 40 : 0) }
    this.sky?.resize(width, height)
    const random = createRandom(4242)
    const count = clamp(Math.round((width * height) / 3000), 170, 480)
    const homes = Array.from({ length: LIGHTS }, (_, i) => ringAt(this.stage, (i + 0.5) / LIGHTS))
    this.stars = []
    for (let i = 0; i < count; i++) {
      let best = { x: 0, y: 0, room: -1 }
      // The emptiest of a few places, so that no two stars touch.
      for (let trial = 0; trial < 5; trial++) {
        const [x, y] = [random() * width, random() * height]
        const room = this.stars.reduce((least, star) => Math.min(least, (star.x - x) ** 2 + (star.y - y) ** 2), Infinity)
        if (room > best.room) best = { x, y, room }
      }
      let sector = 0
      homes.forEach((home, light) => {
        if (Math.hypot(home.x - best.x, home.y - best.y) < Math.hypot(homes[sector].x - best.x, homes[sector].y - best.y)) sector = light
      })
      this.stars.push({ x: best.x, y: best.y, size: random() ** 3, rank: random(), phase: random() * TAU, tint: this.tints[Math.floor(random() ** 1.5 * this.tints.length)], sector })
    }
  }

  private gesture(x?: number, y?: number): void {
    const now = this.now()
    const { light } = this.state
    if (light === undefined || now < 0 || now >= END - 1500 || now < this.ownAt + BREATH) return
    this.ownAt = now
    this.told.push(now)
    touch()
    if (x === undefined || y === undefined) this.shine(light, now, true)
    else {
      this.sparks.push({ x, y, at: now })
      this.awaited.push({ light, at: now + SPARK })
    }
  }

  private shine(light: number, at: number, isOwn: boolean): void {
    this.shone[light] = { at, power: 1 }
    this.ripples.push({ light, at, isOwn })
    this.bells.ring(light, at, isOwn ? 0.07 : 0.035)
  }

  /** What is written, at any moment. */
  private lineAt(at: number): string {
    const { light, times, first, people } = this.state
    const isMine = light !== undefined
    const until = (from: number, length: number) => at >= from && at < from + length
    if (at < ACTS.together) {
      if (isMine && until(secondOf(light) - 1300, 3300)) return t("C’est à vous.", "Your turn.")
      if (until(700, 4700)) return t("Ça y est, vous êtes assez nombreux.", "There are enough of you now.")
      if (until(Math.max(ACTS.yours, this.joinedAt + 500), 4700))
        return isMine ? t("L’une de ces lumières, c’est vous.", "One of these lights is you.") : t("Personne ne vous a compté. Vous êtes là quand même.", "Nobody counted you. You are here all the same.")
      if (until(ACTS.round + 200, 4400)) return t("Une seconde pour chacun.", "One second for each of you.")
      return ""
    }
    if (at < ACTS.answer) return at > this.chorusAt + 300 && at < this.chorusAt + 6000 ? t("Voilà. Ensemble.", "There. Together.") : t("Et maintenant, tous ensemble.", "And now, all together.")
    if (at < ACTS.answer + 3900) return t("La réponse, on l’avait déjà.", "We already had the answer.")
    if (at < ACTS.question) return t("Il manquait la question.", "Only the question was missing.")
    if (at < ACTS.farewell) return t("Combien faut-il de personnes pour rallumer les étoiles ?", "How many people does it take to relight the stars?")
    if (at > END - 900) return ""
    if (times > 1) return t(`C’est la ${times}e fois. La première, c’était le ${formatDay(first)}.`, `This is time number ${times}. The first was on ${formatDay(first)}.`)
    const when = new Date(Date.now() - at)
    const locale = lang === "fr" ? "fr-FR" : "en-GB"
    const [day, hour] = [when.toLocaleDateString(locale, { dateStyle: "long" }), when.toLocaleTimeString(locale, { timeStyle: "short" })]
    return t(`Le record de personnes en ligne est de ${formatNumber(Math.max(LIGHTS, people))}, le ${day} à ${hour}.`, `Most people ever online was ${formatNumber(Math.max(LIGHTS, people))}, on ${day} at ${hour}.`)
  }

  private write(at: number): void {
    const text = this.lineAt(at)
    if (text === this.written) return
    this.written = text
    clearTimeout(this.writing)
    const wasEmpty = !this.line.classList.contains("is-visible")
    this.line.classList.remove("is-visible")
    if (!text) return
    this.writing = window.setTimeout(() => {
      this.line.textContent = text
      this.line.classList.toggle("is-question", at >= ACTS.question && at < ACTS.farewell)
      this.line.classList.toggle("is-below", at >= ACTS.answer)
      this.line.classList.toggle("is-record", at >= ACTS.farewell)
      this.line.classList.add("is-visible")
    }, wasEmpty ? 0 : 380)
  }

  private frame(dt: number): void {
    const at = this.now()
    if (at < 0) return
    if (at >= END) return this.finish()
    this.root.classList.add("is-visible")
    // A song is playing: the lights are enough.
    this.bells.isHushed = document.body.classList.contains("is-showing")
    for (const ring of this.awaited.filter((entry) => entry.at <= at)) {
      this.awaited.splice(this.awaited.indexOf(ring), 1)
      this.shine(ring.light, at, ring.light === this.state.light)
    }
    if (this.previous < this.chorusAt && at >= this.chorusAt) this.bells.chorus(at)
    if (at >= ACTS.question && !this.isKept && this.state.light !== undefined) {
      this.isKept = true
      keepLight(this.state.light)
    }
    // Whatever a hidden page has missed stays silent.
    if (at - this.previous < 400) this.bells.play(this.previous, at)
    this.previous = at
    this.write(at)
    this.paint(at, dt)
  }

  /** How strongly a light shines: on its second, when somebody touches, or with all the others. */
  private levelOf(light: number, at: number): number {
    const { at: last, power } = this.shone[light]
    const own = glowOf(at - last, 760) * power
    const second = glowOf(at - secondOf(light), 800)
    // Before the figure, they breathe together, whether or not anybody touches anything.
    const breath = at > ACTS.together && at < ACTS.answer + 1500 ? 0.5 - 0.5 * Math.cos(((at - ACTS.together) / 2000) * TAU) : 0
    const chorus = glowOf(at - this.chorusAt - (this.stage.isStill ? 0 : light * 12), 2200)
    return Math.max(own, second, breath * 0.55, chorus)
  }

  private paint(at: number, dt: number): void {
    const { stage, sky, state } = this
    const time = at / 1000
    this.lights = Array.from({ length: LIGHTS }, (_, light) => this.place(light, at))
    const levels = this.lights.map((_, light) => this.levelOf(light, at))
    const leaving = 1 - smoothstep(END - 2600, END - 200, at)
    const finale = smoothstep(ACTS.answer, ACTS.answer + 2500, at)
    this.placeLabel(at)
    // By then they are leaving anyway, and one of them needs the room.
    this.leave.classList.toggle("is-useless", at > ACTS.farewell + 1500)
    if (!sky) return

    const recent = this.shone.filter((entry) => at - entry.at < 3500).length / LIGHTS
    const chorus = glowOf(at - this.chorusAt, 5200)
    const goal = clamp(0.12 + 0.3 * smoothstep(ACTS.round, ACTS.together, at) + recent * 0.6 + chorus * 0.6 + finale * 0.25, 0, 1)
    this.glow = lerp(this.glow, goal, damping(1.1, dt))
    this.share = lerp(this.share, 0.4 + 0.6 * (1 - Math.exp(-state.touches / 60)), damping(0.8, dt))

    const isFigure = finale * leaving
    this.paintStars(at, time, finale, leaving)
    if (at < ACTS.answer + 1200) this.paintThread(at, levels)
    if (!stage.isStill) this.paintMeteors(at)
    this.paintLights(at, levels, finale)
    this.paintBonds(at)
    const isIn = smoothstep(0, 3500, at) * leaving
    sky.draw({
      time,
      edge: lerp(0.26, 0.5, isFigure) * isIn,
      middle: lerp(0, 0.44, isFigure) * isIn,
      glow: this.glow * isIn,
      wave: this.stage.isStill ? 0 : clamp((at - this.chorusAt) / 2800, 0, 1) % 1,
    })
  }

  /** One of them does not leave with the others. */
  private get last(): number {
    return ((this.state.light ?? 0) + LIGHTS / 2) % LIGHTS
  }

  private get doorstep(): { x: number; y: number } {
    const { width, top } = this.stage
    return width <= 640 ? { x: width - 34, y: top - 22 } : { x: width - clamp(width * 0.03, 16, 36) - 22, y: top + 26 }
  }

  private place(light: number, at: number): Light {
    if (light !== this.last || at < ACTS.farewell) return placeLight(this.stage, light, at)
    const from = placeLight(this.stage, light, ACTS.farewell - 1)
    const to = this.doorstep
    const part = smoothstep(ACTS.farewell + 1200, END - 700, at)
    return { x: lerp(from.x, to.x, part), y: lerp(from.y, to.y, part) - Math.sin(part * Math.PI) * 26, presence: 1 }
  }

  private paintStars(at: number, time: number, finale: number, leaving: number): void {
    const { width, height } = this.stage
    const figure = figureOf(this.stage)
    for (const star of this.stars) {
      const lit = smoothstep(0, 1800, at - secondOf(star.sector))
      const flash = glowOf(at - this.shone[star.sector].at - star.rank * 500, 1700)
      const chorus = glowOf(at - this.chorusAt - star.rank * 900, 5000)
      const isShown = clamp((this.share - star.rank) * 9, 0, 1)
      const far = Math.max(Math.abs(star.x / width - 0.5), Math.abs(star.y / height - 0.5)) * 2
      const room = lerp(0.22 + 0.78 * smoothstep(0.25, 0.85, far), 1, finale)
      const twinkle = this.stage.isStill ? 0.9 : 0.78 + 0.22 * Math.sin(time * (1 + star.rank * 1.8) + star.phase)
      const isBehind = finale * leaving * (1 - smoothstep(0.75, 1.25, Math.hypot((star.x - figure.x) / figure.size / 1.15, (star.y - figure.y) / figure.size / 0.75)))
      const alpha = (1 - isBehind * 0.85) * Math.max(lit * isShown * twinkle * (0.4 + star.size * 0.6), Math.max(flash, chorus) * 0.95) * room * leaving
      this.sky!.mark(SHAPE.star, star.x, star.y, 4.2 + star.size * 7 + Math.max(flash, chorus) * 3.5, star.tint, alpha)
    }
  }

  /** Where the thread goes between a light and the next one, from 0 to 1. */
  private along(light: number, part: number): { x: number; y: number } {
    const at = (i: number) => this.lights[(((light + i) % LIGHTS) + LIGHTS) % LIGHTS]
    const [a, b, c, d] = [at(-1), at(0), at(1), at(2)]
    const curve = (p: number, q: number, r: number, s: number) => 0.5 * (2 * q + (r - p) * part + (2 * p - 5 * q + 4 * r - s) * part ** 2 + (3 * q - p - 3 * r + s) * part ** 3)
    return { x: curve(a.x, b.x, c.x, d.x), y: curve(a.y, b.y, c.y, d.y) }
  }

  private paintThread(at: number, levels: number[]): void {
    const steps = 8
    const fading = 1 - smoothstep(ACTS.answer - 300, ACTS.answer + 900, at)
    const strengths = levels.map((level, light) => (0.3 * smoothstep(0, 900, at - secondOf(light) - 400) + 0.75 * Math.min(level, levels[(light + 1) % LIGHTS])) * fading)
    const { light: mine } = this.state
    for (let light = 0; light < LIGHTS; light++) {
      for (let step = 0; step < steps; step++) {
        const here = this.along(light, step / steps)
        const next = this.along(light, (step + 0.5) / steps)
        const length = Math.hypot(next.x - here.x, next.y - here.y) || 1
        const before = strengths[(light + LIGHTS - 1) % LIGHTS]
        const strength = step ? strengths[light] : (before + strengths[light]) / 2
        const near = mine === light ? 1 - step / steps : mine === (light + 1) % LIGHTS ? step / steps : 0
        this.sky!.spin(here.x, here.y, (here.y - next.y) / length, (next.x - here.x) / length, 9, strength, near)
      }
    }
    // The last point is the first one.
    const [start, next] = [this.along(0, 0), this.along(0, 0.5 / steps)]
    const length = Math.hypot(next.x - start.x, next.y - start.y) || 1
    this.sky!.spin(start.x, start.y, (start.y - next.y) / length, (next.x - start.x) / length, 9, (strengths[LIGHTS - 1] + strengths[0]) / 2, 0)

    // What they hand on to each other, one second at a time.
    const turn = (at - ACTS.round) / 1000
    if (turn < 0 || turn > LIGHTS - 1 || this.stage.isStill) return
    for (let i = 0; i < 16; i++) {
      const behind = turn - i * 0.035
      if (behind < 0) break
      const spot = this.along(Math.floor(behind), behind % 1)
      this.sky!.mark(SHAPE.star, spot.x, spot.y, (13 - i * 0.6) * (i ? 0.8 : 1), this.tints[0], (1 - i / 16) ** 2 * 0.9)
    }
  }

  /** Once in place, they draw the lines of the figure like those of a constellation. */
  private paintBonds(at: number): void {
    const settled = smoothstep(ACTS.answer + 3200, ACTS.answer + 5200, at) * (1 - smoothstep(ACTS.farewell - 300, ACTS.farewell + 700, at))
    if (!settled) return
    for (const [from, to] of BONDS) {
      const [a, b] = [this.lights[from], this.lights[to]]
      const steps = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 1.8))
      for (let step = 1; step < steps; step++) this.sky!.mark(SHAPE.star, lerp(a.x, b.x, step / steps), lerp(a.y, b.y, step / steps), 4.4, this.tints[0], 0.26 * settled)
    }
  }

  private paintLights(at: number, levels: number[], finale: number): void {
    const sky = this.sky!
    const { light: mine, lights: people } = this.state
    const figure = figureOf(this.stage)
    // On a small screen the points of the figure are close to each other.
    const room = clamp((this.stage.width + this.stage.height) / 1700, 0.74, 1)
    const closeness = lerp(room, clamp(figure.size / 230, 0.62, 1.3), finale)
    this.lights.forEach(({ x, y, presence }, light) => {
      const isOwn = light === mine
      const color = isOwn ? this.own : this.tints[(light * 7) % this.tints.length]
      const level = levels[light]
      // Nobody behind it any more: it stays, a little lower.
      const crowd = people[light] ? 1 + Math.min(0.5, (people[light] - 1) * 0.1) : 0.72
      const size = (isOwn ? 62 : 48) * closeness * crowd
      if (!this.stage.isStill && at < ACTS.round) {
        for (let i = 1; i < 7; i++) {
          const past = placeLight(this.stage, light, at - i * 38)
          const travel = Math.hypot(past.x - x, past.y - y)
          if (travel > 3) sky.mark(SHAPE.star, past.x, past.y, size * 0.2, color, past.presence * (0.5 - i * 0.07) * Math.min(1, travel / 30))
        }
      }
      sky.mark(SHAPE.light, x, y, size * (1 + level * 0.9), color, presence * (people[light] ? 0.82 : 0.5) * (1 + level * 0.35), level)
      if (isOwn) {
        const hello = glowOf(at - Math.max(ACTS.yours, this.joinedAt), 2600)
        sky.mark(SHAPE.orbit, x, y, (24 + hello * 26) * closeness, color, presence * (0.6 + hello * 0.4), this.stage.isStill ? 0 : at / 900)
      }
    })
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const { light, at: from, isOwn } = this.ripples[i]
      const part = (at - from) / RIPPLE
      if (part >= 1) {
        this.ripples.splice(i, 1)
        continue
      }
      if (this.stage.isStill) continue
      const { x, y } = this.lights[light]
      sky.mark(SHAPE.ripple, x, y, 12 + (isOwn ? 120 : 84) * (1 - (1 - part) ** 2.4), isOwn ? this.own : this.tints[0], (1 - part) ** 2 * (isOwn ? 0.6 : 0.42))
    }
    if (mine === undefined) return
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i]
      const age = (at - spark.at) / SPARK
      if (age >= 1.4) this.sparks.splice(i, 1)
      if (age >= 1.4 || this.stage.isStill) continue
      for (let step = 0; step < 14; step++) {
        const part = clamp(age - step * 0.028, 0, 1)
        const eased = part * part * (3 - 2 * part)
        const { x, y } = this.lights[mine]
        const bend = Math.sin(eased * Math.PI) * 0.12
        sky.mark(SHAPE.star, lerp(spark.x, x, eased) - (y - spark.y) * bend, lerp(spark.y, y, eased) + (x - spark.x) * bend, 13 - step * 0.6, this.own, (1 - step / 14) * (age - step * 0.028 > 1 ? 0 : 0.9))
      }
    }
  }

  /** Only when most of them shine at once. */
  private paintMeteors(at: number): void {
    const age = at - this.chorusAt
    if (age < 0 || age > 7000) return
    const random = createRandom(LIGHTS)
    const { width, height } = this.stage
    const reach = Math.hypot(width, height)
    for (let i = 0; i < 21; i++) {
      const [delay, x, y, speed] = [i * 210 + random() * 260, random() * 1.3, random() * 0.7 - 0.25, 0.8 + random() * 0.5]
      const part = (age - delay) / 1100
      if (part <= 0 || part >= 1) continue
      for (let step = 0; step < 16; step++) {
        const way = (part * speed - step * 0.012) * reach * 0.42
        this.sky!.mark(SHAPE.star, x * width - way * 0.82, y * height + way * 0.57, 9.5 - step * 0.35, this.tints[i % this.tints.length], Math.sin(part * Math.PI) * (1 - step / 16) ** 1.5 * 0.85)
      }
    }
  }

  private placeLabel(at: number): void {
    const { light } = this.state
    const from = Math.max(ACTS.yours, this.joinedAt + 500)
    const isNamed = light !== undefined && at < ACTS.answer && ((at > from && at < from + 5500) || (at > secondOf(light) - 1500 && at < secondOf(light) + 2200))
    this.you.classList.toggle("is-visible", isNamed)
    if (light === undefined) return
    const { x, y } = this.lights[light]
    const { width, height } = this.stage
    // Always on the side where there is room.
    const [dx, dy] = [width / 2 - x, height / 2 - y]
    const isBeside = Math.abs(dx) / width > Math.abs(dy) / height
    this.you.style.transform = `translate(${x + (isBeside ? Math.sign(dx) * 44 : 0)}px, ${y + (isBeside ? 0 : Math.sign(dy) * 36)}px) translate(-50%, -50%)`
  }

  /** One gesture is enough, and they do not come back. */
  dismiss(): void {
    this.end()
    this.root.classList.remove("is-visible")
    setTimeout(() => this.remove(), 600)
  }

  private end(): void {
    clearTimeout(this.writing)
    this.stopLoop()
    this.bells.stop()
    this.cleanUp.abort()
    this.onGone()
  }

  private remove(): void {
    this.sky?.close()
    this.root.remove()
  }

  /** It is over, except for the one that stayed. */
  private finish(): void {
    this.end()
    const door = createInvitation("gathering-door", t("Une lumière est restée", "One light has stayed"))
    const words = create("span", "gathering-words")
    words.textContent = t("Celle-ci est restée. On se retrouve sur Discord ?", "This one stayed. Shall we meet again on Discord?")
    const { x, y } = this.doorstep
    door.style.left = `${x}px`
    door.style.top = `${y}px`
    door.append(words)
    this.root.classList.add("is-over")
    this.root.replaceChildren(door)
    this.sky?.close()
    const leave = () => {
      // Nobody takes a door away from somebody who is standing in it.
      if (door.matches(":hover, :focus-visible")) return void setTimeout(leave, 4000)
      door.classList.add("is-leaving")
      setTimeout(() => this.root.remove(), 2600)
    }
    setTimeout(leave, PATIENCE)
  }
}
