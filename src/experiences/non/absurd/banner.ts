import { clamp, damping, lerp } from "../../../shared/math.ts"
import type { Show } from "../show.ts"
import { loops, play } from "../sound.ts"
import { ABSURD, type Line, NO, YES } from "../words.ts"
import { make, settle, SILENCE } from "./paper.ts"

const { banner: WORDS } = ABSURD

type Mood = "proud" | "eager" | "sulking" | "crying" | "flat"

const MOUTHS: Record<Mood, string> = {
  proud: "M8 14 Q50 44 92 14",
  eager: "M30 22 Q50 34 70 22",
  sulking: "M26 24 L74 24",
  crying: "M14 34 Q32 10 50 24 T86 34",
  flat: "M20 26 L80 26",
}

/** A biscuit that gets smaller at every offer, down to its smell. */
const COOKIES = [
  `<circle cx="50" cy="50" r="42"/><g fill="var(--bake)"><circle cx="36" cy="36" r="7"/><circle cx="62" cy="42" r="6"/><circle cx="44" cy="62" r="7"/><circle cx="66" cy="66" r="5"/></g>`,
  `<path d="M50 8 A42 42 0 0 0 50 92 l-7-13 9-12-8-14 9-13-8-14z"/><g fill="var(--bake)"><circle cx="32" cy="38" r="7"/><circle cx="34" cy="64" r="6"/></g>`,
  `<path d="M44 48 l9-4 7 7-4 8-10 0-5-6z"/>`,
  `<g fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"><path d="M34 74 q-10-12 0-24 t0-24"/><path d="M52 74 q-10-12 0-24 t0-24"/><path d="M70 74 q-10-12 0-24 t0-24"/></g>`,
]

/**
 * The last one in the hall. It grows, begs, sulks and cries.
 * Whatever is clicked on it changes nothing anywhere: it is made of cardboard, and so are its buttons.
 */
export class Banner {
  readonly element = make("section", "banner")
  private readonly show: Show
  private readonly face = make("div", "banner-face")
  private readonly title = make("h2", "banner-title")
  private readonly body = make("div", "banner-body")
  private readonly back = make("p", "banner-back")
  private readonly mouth: SVGPathElement
  private readonly stop: () => void
  /** Water in the hall, from 0 to 1 of the height of the page. */
  private water = 0
  waterGoal = 0
  private readonly tears: { x: number; y: number; speed: number }[] = []
  private readonly drain: () => void
  private mood: Mood = "proud"

  constructor(show: Show, desk: HTMLElement) {
    this.show = show
    const { element, face } = this
    element.setAttribute("aria-label", show.text(WORDS.name))
    element.tabIndex = -1
    face.ariaHidden = "true"
    face.innerHTML = `<i class="eye"><b></b></i><i class="eye"><b></b></i><svg viewBox="0 0 100 48"><path fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>`
    this.mouth = face.querySelector("path")!
    const front = make("div", "banner-front")
    front.append(face, this.title, this.body)
    element.append(front, this.back)
    desk.append(element)
    this.feel("proud")
    const pupils = [...face.querySelectorAll<HTMLElement>(".eye b")]
    this.stop = show.each(() => {
      const box = face.getBoundingClientRect()
      const angle = Math.atan2(show.hand.y - box.top - box.height / 2, show.hand.x - box.left - box.width / 2)
      for (const pupil of pupils) pupil.style.translate = `${Math.cos(angle) * 28}% ${Math.sin(angle) * 28}%`
      element.style.setProperty("--float", String(this.water))
    })
    this.drain = show.front.add(({ context, width, height }, dt) => this.pour(context, width, height, dt))
  }

  private feel(mood: Mood): void {
    this.mood = mood
    this.element.dataset.mood = mood
    this.mouth.setAttribute("d", MOUTHS[mood])
  }

  private button(kind: "yes" | "no", line: Line, className: string, onAnswer: (kind: "yes" | "no") => void): HTMLButtonElement {
    const button = make("button", className, this.show.text(line))
    button.type = "button"
    button.dataset.answer = kind
    button.addEventListener("click", () => onAnswer(kind))
    return button
  }

  /** Full of itself, as large as the page. The other word is hidden in the small print. */
  async boast(): Promise<"yes" | "no"> {
    const { show, title, body, element } = this
    const given: { answer: "yes" | "no" | null } = { answer: null }
    this.feel("proud")
    title.textContent = show.text(WORDS.title)
    const print = make("p", "banner-print")
    const refuse = show.text(WORDS.refuse)
    const [before, after] = show.text(WORDS.print).split(new RegExp(`${refuse}(?=[. ])`))
    print.append(before, this.button("no", WORDS.refuse, "banner-refuse", (kind) => (given.answer ??= kind)), after)
    body.replaceChildren(this.button("yes", WORDS.accept, "banner-accept", (kind) => (given.answer ??= kind)), print)
    settle(element)
    play.pop()
    await show.wait(1.1)
    element.classList.add("is-huge")
    if (show.hand.isKeyboard) element.focus({ preventScroll: true })
    // It claims that thinking about something else is a yes. It is not.
    await show.until(() => given.answer !== null, SILENCE)
    return given.answer ?? "no"
  }

  /** A yes said to a machine that insists is worth nothing. It is told so. */
  async celebrate(): Promise<void> {
    this.element.classList.remove("is-huge")
    const colors = ["#f4a9b8", "#f6d96b", "#9cc8e8", "#3f2b86"]
    const bits = Array.from({ length: 90 }, (_, i) => ({ x: innerWidth / 2, y: innerHeight * 0.7, vx: (Math.random() - 0.5) * 900, vy: -300 - Math.random() * 800, spin: Math.random() * 7, color: colors[i % 4] }))
    let age = 0
    if (!this.show.isStill)
      this.show.front.add(({ context, height }, dt) => {
        age += dt
        for (const bit of bits) {
          bit.vy += 1500 * dt
          bit.x += bit.vx * dt
          bit.y += bit.vy * dt
          context.save()
          context.translate(bit.x, bit.y)
          context.rotate(bit.spin + age * 6)
          context.fillStyle = bit.color
          context.fillRect(-6, -3 * Math.cos(age * 9 + bit.spin), 12, 6 * Math.cos(age * 9 + bit.spin))
          context.restore()
        }
        return age < 2.6 && bits.some(({ y }) => y < height)
      })
    play.bell()
    await this.show.wait(0.8)
    await this.show.say(ABSURD.untrapped)
    void this.show.hush()
  }

  /** Smaller and smaller offers, by a smaller and smaller banner. */
  async bargain(): Promise<void> {
    const { show, title, body, element } = this
    element.classList.remove("is-huge")
    this.feel("eager")
    for (const [i, offer] of WORDS.bargains.entries()) {
      const given: { answer: "yes" | "no" | null } = { answer: null }
      element.style.setProperty("--size", String(1 - i * 0.15))
      title.textContent = show.text(offer)
      const cookie = make("div", "banner-cookie")
      cookie.innerHTML = `<svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">${COOKIES[i]}</svg>`
      const row = make("div", "banner-answers")
      const answers = [this.button("yes", YES, "banner-small", (kind) => (given.answer ??= kind)), this.button("no", NO, "banner-small", (kind) => (given.answer ??= kind))]
      row.append(...answers)
      body.replaceChildren(cookie, row)
      if (show.hand.isKeyboard) answers[0].focus({ preventScroll: true })
      play.pop()
      await show.until(() => given.answer !== null, SILENCE / 3)
      if (given.answer === "yes") {
        await this.celebrate()
        this.feel("eager")
      } else play.whine()
      await show.wait(0.12)
    }
  }

  /** It turns its back. The only thing to do is nothing. */
  async sulk(): Promise<void> {
    const { show, element, back } = this
    this.feel("sulking")
    this.body.replaceChildren()
    this.title.textContent = ""
    back.textContent = show.text(WORDS.sulk)
    element.style.setProperty("--size", "0.62")
    element.classList.add("is-turned")
    let calm = 0
    let pokes = 0
    const poke = (): void => {
      calm = 0
      pokes++
      back.textContent = show.text(WORDS.sulkPoked)
      element.classList.remove("is-poked")
      settle(element, "is-poked")
      play.whine()
    }
    element.addEventListener("click", poke)
    const stop = show.each((dt) => (calm += dt))
    // Sulking never outlasts the audience for long.
    await show.until(() => calm > 4.2 || pokes > 7)
    stop()
    element.removeEventListener("click", poke)
    element.classList.remove("is-turned", "is-poked")
  }

  /** It cries so much that the word it was hiding floats back up. */
  async cry(desk: HTMLElement): Promise<void> {
    const { show } = this
    this.feel("crying")
    this.title.textContent = show.text(WORDS.cry)
    const sob = async (): Promise<void> => {
      while (this.mood === "crying") {
        play.sob()
        await show.wait(1.5)
      }
    }
    void sob()
    await show.wait(1.2)
    this.waterGoal = 0.56
    loops.water.level = 0.5
    await show.until(() => this.water > 0.3, 6)
    const cork = make("button", "cork", show.text(WORDS.refuse))
    cork.type = "button"
    desk.append(cork)
    let isTaken = false
    cork.addEventListener("click", () => (isTaken = true))
    const from = show.now
    const stop = show.each(() => {
      const time = show.now - from
      const rise = show.isStill ? 1 : clamp(time / 1.4, 0, 1)
      const bob = show.isStill ? 0 : Math.sin(time * 2.3) * 9
      const x = innerWidth * (0.77 + (show.isStill ? 0 : Math.sin(time * 0.6) * 0.07))
      const y = lerp(innerHeight + 60, innerHeight * (1 - this.water) - 8, rise) + bob
      cork.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${show.isStill ? -4 : Math.sin(time * 1.7) * 9}deg)`
    })
    if (show.hand.isKeyboard) cork.focus({ preventScroll: true })
    show.whisper(WORDS.float)
    await show.until(() => isTaken, SILENCE)
    stop()
    play.pop()
    cork.classList.add("is-caught")
    void show.wait(0.4).then(() => cork.remove())
  }

  async deflate(): Promise<void> {
    this.feel("flat")
    this.title.textContent = ""
    this.waterGoal = 0
    loops.water.level = 0
    play.deflate()
    this.element.classList.add("is-empty")
    await this.show.wait(1.5)
  }

  remove(): void {
    this.stop()
    this.drain()
    this.element.remove()
  }

  private pour(context: CanvasRenderingContext2D, width: number, height: number, dt: number): void {
    const { show, tears } = this
    this.water += (this.waterGoal - this.water) * (show.isStill ? 1 : damping(0.75, dt))
    const level = height * (1 - this.water)
    if (this.mood === "crying" && !show.isStill) {
      const box = this.face.getBoundingClientRect()
      for (const side of [0.22, 0.78]) if (Math.random() < dt * 22) tears.push({ x: box.left + box.width * side + (Math.random() - 0.5) * 12, y: box.top + box.height * 0.45, speed: 60 })
    }
    context.fillStyle = "#4f86d9"
    for (let i = tears.length - 1; i >= 0; i--) {
      const tear = tears[i]
      tear.speed += 1100 * dt
      tear.y += tear.speed * dt
      if (tear.y > level) {
        tears.splice(i, 1)
        continue
      }
      context.beginPath()
      context.ellipse(tear.x, tear.y, 5, 5 + tear.speed * 0.012, 0, 0, 7)
      context.fill()
    }
    if (this.water < 0.004) return
    const time = show.isStill ? 0 : show.now
    for (const [shift, color, alpha] of [[-9, "#8db9ee", 0.55], [0, "#4f86d9", 0.62]] as const) {
      context.globalAlpha = alpha
      context.fillStyle = color
      context.beginPath()
      context.moveTo(0, height)
      for (let x = 0; x <= width + 20; x += 20) context.lineTo(x, level + shift + Math.sin(x * 0.011 + time * 1.7 + shift) * 7 + Math.sin(x * 0.027 - time * 2.3) * 3)
      context.lineTo(width, height)
      context.fill()
    }
  }
}
