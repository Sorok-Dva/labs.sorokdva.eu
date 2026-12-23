import { reducedMotion } from "../../shared/loop.ts"
import { clamp } from "../../shared/math.ts"
import { byId } from "../../shared/page.ts"
import { Compass, type Answer } from "./compass.ts"
import type { Front } from "./front.ts"
import type { Hand } from "./hand.ts"
import { type Permit, Permits } from "./permits.ts"
import { play } from "./sound.ts"
import type { Stage } from "./stage.ts"
import { LEDGER, type Line, NO, SILENCE, speak, YES } from "./words.ts"

/** What the page looks like: each part of the visit has its own inks and its own voice. */
export type Chapter = "neutral" | "absurd" | "dark" | "dawn" | "evening"

interface Waiting {
  test: () => boolean
  until: number
  resolve: (isTrue: boolean) => void
}

interface HalvesOptions {
  yes: Line
  no: Line
  /** Seconds before a silence counts as one. Without it, the page waits for as long as it takes. */
  patience?: number
  /** Lets the silence be chosen, for those who would rather not wait. */
  skip?: HTMLButtonElement
}

/** Everything the parts of the visit share: time, permissions, voices, the two halves. */
export class Show {
  readonly permits = new Permits()
  compass = new Compass()
  /** Arrives a little after the first question. Without WebGL, it never does. */
  stage: Stage | null = null
  readonly front: Front
  readonly hand: Hand
  /** Seconds of visit, pauses not included. */
  now = 0
  /** Only for tests: how many times faster everything goes. */
  haste = 1
  /** Whether questions are still welcome. */
  isAsking = true
  private readonly waiting = new Set<Waiting>()
  private readonly watchers = new Set<(dt: number) => void>()
  private readonly voice = byId("voice")
  private readonly aside = byId("aside")
  private readonly halves = byId("halves")
  private readonly ledger = byId("ledger")
  private voiceAt = 0
  private spoken: Line | null = null
  private silences = 0
  private hasChanged = false
  private readonly yesFirst = Math.random() < 0.5
  private asideEnds = 0

  constructor(front: Front, hand: Hand) {
    this.front = front
    this.hand = hand
    this.permits.onChange((permit, isGranted) => this.obey(permit, isGranted))
    this.drawLedger()
  }

  /** Nothing moves by itself, either because nobody allowed it or because the device asked first. */
  get isStill(): boolean {
    return reducedMotion || !this.permits.has("movement")
  }

  /** Gives the page something to show, with everything that was already allowed. */
  open(stage: Stage): void {
    this.stage = stage
    stage.lampGoal = Number(this.permits.has("light"))
    stage.hueGoal = Number(this.permits.has("colour"))
    stage.isStill = this.isStill
  }

  text(line: Line): string {
    return speak(line, this.permits.has("you") || !this.permits.isAsked("you"))
  }

  set chapter(chapter: Chapter) {
    document.body.dataset.chapter = chapter
  }

  private obey(permit: Permit, isGranted: boolean): void {
    const { stage } = this
    if (stage) {
      if (permit === "light") stage.lampGoal = isGranted ? 1 : 0
      if (permit === "colour") stage.hueGoal = isGranted ? 1 : 0
      if (permit === "movement") stage.isStill = this.isStill
      stage.refresh()
    }
    document.body.classList.toggle("is-unlit", !this.permits.has("light"))
    document.body.classList.toggle("is-grey", !this.permits.has("colour"))
    document.body.classList.toggle("is-still", this.isStill)
    if (permit === "you" && this.spoken) this.voice.textContent = this.text(this.spoken)
    this.drawLedger()
  }

  /** The list of what was allowed, at the bottom of the page. Every word of it can be taken back. */
  private drawLedger(): void {
    const asked = (["light", "colour", "sound", "movement", "closeness", "you"] as const).filter((permit) => this.permits.isAsked(permit))
    this.ledger.hidden = !asked.length
    this.ledger.setAttribute("aria-label", this.text(LEDGER.title))
    for (const permit of asked) {
      let button = this.ledger.querySelector<HTMLButtonElement>(`[data-permit="${permit}"]`)
      if (!button) {
        button = document.createElement("button")
        button.type = "button"
        button.dataset.permit = permit
        button.addEventListener("click", () => this.reconsider(permit))
        this.ledger.append(button)
      }
      button.textContent = this.text(LEDGER[permit])
      button.ariaPressed = String(this.permits.has(permit))
      button.disabled = permit === "movement" && reducedMotion
    }
  }

  private reconsider(permit: Permit): void {
    this.compass.changeMind()
    this.permits.set(permit, !this.permits.has(permit))
    play.lamp()
    if (this.hasChanged) return
    this.hasChanged = true
    this.whisper(LEDGER.changed)
  }

  forget(): void {
    this.permits.forget()
    this.compass = new Compass()
    this.isAsking = true
    this.silences = 0
    this.ledger.replaceChildren()
    this.drawLedger()
    if (this.stage) this.stage.lampGoal = this.stage.hueGoal = 0
  }

  update(dt: number): void {
    const step = dt * this.haste
    this.now += step
    for (const watcher of this.watchers) watcher(step)
    for (const wait of this.waiting) {
      const isTrue = wait.test()
      if (!isTrue && this.now < wait.until) continue
      this.waiting.delete(wait)
      wait.resolve(isTrue)
    }
    if (this.asideEnds && this.now > this.asideEnds) {
      this.asideEnds = 0
      this.aside.classList.remove("is-visible")
    }
  }

  wait(seconds: number): Promise<boolean> {
    return this.until(() => false, seconds)
  }

  /** Waits for something to be true, or gives up after a while. */
  until(test: () => boolean, limit = Infinity): Promise<boolean> {
    return new Promise((resolve) => this.waiting.add({ test, until: this.now + limit, resolve }))
  }

  /** Does something at every frame, until told to stop. */
  each(watcher: (dt: number) => void): () => void {
    this.watchers.add(watcher)
    return () => this.watchers.delete(watcher)
  }

  /** Goes from 0 to 1 in a given time. Without movement, it is there at once. */
  async glide(seconds: number, onProgress: (share: number) => void, ease = (u: number) => u * u * (3 - 2 * u)): Promise<void> {
    if (this.isStill) {
      onProgress(1)
      this.stage?.refresh()
      return
    }
    const from = this.now
    const stop = this.each(() => onProgress(ease(clamp((this.now - from) / seconds, 0, 1))))
    await this.wait(seconds)
    stop()
    onProgress(1)
  }

  /** Time needed to read a sentence, at the pace of whoever reads it. */
  reading(text: string): number {
    return (0.9 + text.length * 0.047) * this.compass.tempo
  }

  /** Says one sentence, and leaves the time to read it. */
  async say(line: Line, extra = 0): Promise<void> {
    await this.hush()
    this.show(line)
    await this.wait(this.reading(this.voice.textContent!) + extra)
  }

  /** Shows a sentence that stays there. */
  show(line: Line): void {
    this.spoken = line
    this.voice.textContent = this.text(line)
    this.voice.classList.add("is-visible")
    this.voiceAt = this.now
  }

  async hush(): Promise<void> {
    if (!this.voice.classList.contains("is-visible")) return
    this.voice.classList.remove("is-visible")
    await this.wait(this.isStill ? 0.05 : 0.28)
    this.voice.textContent = ""
    this.spoken = null
  }

  /** A smaller sentence, out of the way, that asks for nothing. */
  whisper(line: Line, seconds = 0): void {
    this.aside.textContent = this.text(line)
    this.aside.classList.add("is-visible")
    this.asideEnds = this.now + (seconds || this.reading(this.aside.textContent) + 1.2)
  }

  /** Two answers of the same size, one on each side. Which one is on the left was drawn at random. */
  async choose({ yes, no, patience = Infinity, skip }: HalvesOptions): Promise<{ answer: Answer; after: number }> {
    const { halves } = this
    halves.replaceChildren()
    const given: { answer: Answer | null } = { answer: null }
    const create = (kind: "yes" | "no", line: Line): HTMLButtonElement => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "half"
      const word = document.createElement("span")
      word.textContent = this.text(line)
      button.append(word)
      button.dataset.answer = kind
      button.addEventListener("click", () => (given.answer ??= kind))
      return button
    }
    const pair = [create("yes", yes), create("no", no)]
    if (!this.yesFirst) pair.reverse()
    pair.forEach((button, i) =>
      button.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") pair[1 - i].focus()
      }),
    )
    halves.append(...pair)
    // A pointer that was already there has not chosen a side: nothing lights up until it moves.
    halves.classList.add("is-fresh")
    const stir = (event: PointerEvent): void => {
      if (!event.movementX && !event.movementY) return
      halves.classList.remove("is-fresh")
      removeEventListener("pointermove", stir)
    }
    addEventListener("pointermove", stir)
    halves.hidden = false
    const even = (): void => evenOut(pair.map((button) => button.firstElementChild as HTMLElement))
    even()
    // The first question may well be there before its letters.
    if (document.fonts.status !== "loaded") void document.fonts.ready.then(even)
    addEventListener("resize", even)
    if (skip) skip.onclick = () => (given.answer ??= "silence")
    else if (this.hand.isKeyboard) this.voice.focus({ preventScroll: true })
    // Reading is not hesitating.
    const ready = Math.max(this.now, this.voiceAt + this.reading(this.voice.textContent ?? "") * 0.45)
    await this.until(() => given.answer !== null, ready - this.now + patience)
    const answer: Answer = given.answer ?? "silence"
    removeEventListener("pointermove", stir)
    removeEventListener("resize", even)
    halves.hidden = true
    halves.replaceChildren()
    if (answer !== "silence") play[answer]()
    return { answer, after: Math.max(0, this.now - ready) }
  }

  /** What is said when nobody answers. It is never a yes. */
  async acceptSilence(): Promise<void> {
    const line = SILENCE[this.silences++]
    if (line) return this.say(line, 0.6)
    // Everything has been said about it. Keeping quiet together is fine.
    await this.hush()
    await this.wait(1.2)
  }
}

export const PLAIN = { yes: YES, no: NO }

/** Neither answer may take more room than the other: the shorter word is set in wider letters. */
export function evenOut(words: HTMLElement[]): void {
  for (const word of words) word.style.fontSize = ""
  const widthAt = (word: HTMLElement, stretch: number): number => {
    word.style.fontStretch = `${stretch}%`
    return word.getBoundingClientRect().width
  }
  const widths = words.map((word) => widthAt(word, 100))
  const room = words[0].parentElement!.clientWidth * 0.8
  const longest = Math.max(...widths)
  if (longest > room) {
    const size = (Number.parseFloat(getComputedStyle(words[0]).fontSize) * room) / longest
    words.forEach((word, i) => {
      word.style.fontSize = `${size}px`
      widths[i] *= room / longest
    })
  }
  const goal = Math.min(longest, room)
  words.forEach((word, i) => {
    if (widths[i] >= goal) return
    let [low, high] = [100, 150]
    for (let step = 0; step < 8; step++) {
      const middle = (low + high) / 2
      if (widthAt(word, middle) < goal) low = middle
      else high = middle
    }
    widthAt(word, low)
  })
}
