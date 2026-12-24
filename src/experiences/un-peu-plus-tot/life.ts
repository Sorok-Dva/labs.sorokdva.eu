import { angleDelta, clamp, damping, lerp, smoothstep, TAU } from "../../shared/math.ts"
import { createRandom, type Random } from "../../shared/random.ts"

/** Length of a life, in seconds. */
export const SECONDS = 42
/** Slices kept for each second. */
export const SLICES = 30
export const LAST = SECONDS * SLICES
const STEPS = 60
const DT = 1 / STEPS

/** The page: its shortest half measures 1. */
export interface Page {
  width: number
  height: number
}

export type Who = "you" | "blue" | "still" | "sun" | "moon" | "passer" | "restless" | "late"
/** From the bottom of the pile to the top: the blue one can slip under anybody, and hide there. */
export const EVERYBODY: readonly Who[] = ["blue", "still", "passer", "restless", "sun", "moon", "late", "you"]

export interface Spot {
  x: number
  y: number
  /** Zero before somebody comes and after they stop. */
  r: number
}

/** Everything somebody did, slice after slice: x, y and radius. */
export class Track {
  readonly slices = new Float32Array((LAST + 1) * 3)

  write(slice: number, { x, y, r }: Spot): void {
    this.slices.set([x, y, r], slice * 3)
  }

  /** Where somebody is at a given second. */
  at(second: number): Spot {
    const place = clamp(second, 0, SECONDS) * SLICES
    const before = Math.min(LAST - 1, Math.floor(place))
    const share = place - before
    const read = (offset: number): number => lerp(this.slices[before * 3 + offset], this.slices[before * 3 + 3 + offset], share)
    return { x: read(0), y: read(1), r: read(2) }
  }
}

/** A click, or its answer: a ring that grows until it fades. Piled up, it is a cone. */
export interface Ring {
  x: number
  y: number
  born: number
  by: "you" | "blue"
}
export const RING_SPEED = 0.45
export const RING_LIFE = 2.6
export const MAX_RINGS = 48

export type EventKind = "ring" | "reached" | "turn" | "hop" | "fright" | "arrival" | "pair" | "bounce" | "late" | "dodge" | "caught" | "found" | "touch"
/** What a music box would play. */
export interface LifeEvent {
  kind: EventKind
  second: number
  /** Where on the page, from 0 at the bottom to 1 at the top. */
  height: number
}

export const BLUE_COMES = 2.5
export const LATE_COMES = 38.4

/** What the blue one is up to. It proposes one game after the other, so that nobody has time to wonder why they are here. */
export type Act = "shy" | "still" | "call" | "tag" | "hide" | "dance" | "gone"
/** Seconds it spends looking from a distance. */
const SHY = 2.2
/** Seconds kept for the last one, when it simply follows. */
const CLOSE = 6
/** The share of the time left for games by which each one is over, won or not. */
const GAMES: readonly (readonly [Act, number])[] = [["still", 0.21], ["call", 0.45], ["tag", 0.75], ["hide", 1]]
/** Seconds to enjoy a game that has been won. */
const BEAT = 1.3
/** Times it lets itself be caught. */
export const CATCHES = 3
/** Between two centres. Closer than this, two discs are together. */
export const TOGETHER = 0.5
/** Seconds the blue one needs to stop. */
const STOPPING = 2.4
/** Half-pages the visitor can cross in a second. */
const TOP_SPEED = 9

const triangle = (value: number): number => {
  const turn = ((value % 4) + 4) % 4
  return turn < 2 ? turn - 1 : 3 - turn
}

/** One life of 42 seconds on a page. The end of the blue one is drawn at the same time as everything else: before it begins. */
export class Life {
  readonly page: Page
  /** Second at which the blue one stops. */
  readonly end: number
  readonly tracks: Record<Who, Track>
  readonly rings: Ring[] = []
  readonly events: LifeEvent[] = []
  /** Size of the visitor's disc, larger under a finger. */
  readonly size: number
  second = 0
  /** Seconds spent close to each other. */
  together = 0
  isCircling = false
  act: Act = "shy"
  /** Second at which it began. */
  actBegan = BLUE_COMES
  /** Second at which the game was won, if it was. */
  wonAt = Number.POSITIVE_INFINITY
  catches = 0
  private step = 0
  private readonly random: Random
  private readonly you = { x: 0, y: 0, vx: 0, vy: 0, speed: 0, still: 0 }
  private readonly blue = { x: 0, y: 0, vx: 0, vy: 0, trust: 0.12, fright: 0, hop: 0, angle: 0, turned: 0, side: 1, called: 0, tired: 0, safe: 0, hidden: 0, breath: 0 }
  private readonly call = { x: 0, y: 0 }
  /** Where the blue one runs to. */
  private readonly spot = { x: 0, y: 0 }
  private readonly late = { x: 0, y: 0, speed: 0, isHere: false }
  /** Whoever has just been touched swells for a moment, from 1 down to 0. */
  private readonly touched = new Map<Who, number>()
  private readonly touching = new Set<Who>()
  private readonly heard = new Set<Ring>()
  /** Where everybody is right now, between two slices. */
  private present!: Record<Who, Spot>
  private readonly phase: number
  private readonly slant: number
  private wasRising = true
  private pairTurns = 0

  constructor(seed: number, page: Page, size = 0.085) {
    this.page = page
    this.size = size
    this.random = createRandom(seed)
    this.end = Math.round((27 + this.random() * 5) * 10) / 10
    this.phase = this.random() * TAU
    this.slant = this.random() * 2 - 1
    this.blue.side = this.random() < 0.5 ? -1 : 1
    this.blue.x = (this.random() < 0.5 ? -1 : 1) * page.width * 0.86
    this.blue.y = (this.random() * 2 - 1) * page.height * 0.5
    this.tracks = Object.fromEntries(EVERYBODY.map((who) => [who, new Track()])) as Record<Who, Track>
    this.settle()
  }

  get isOver(): boolean {
    return this.step >= SECONDS * STEPS
  }

  /** Number of slices that exist so far. */
  get written(): number {
    return Math.floor((this.step * SLICES) / STEPS) + 1
  }

  /** Puts the visitor somewhere before anything starts. */
  place(x: number, y: number): void {
    if (this.step) return
    Object.assign(this.you, this.hold(x, y, this.size))
    this.settle()
  }

  /** Lives one more moment, the visitor going towards a point of the page. */
  live(towards: { x: number; y: number }): void {
    if (this.isOver) return
    this.step++
    this.second = this.step / STEPS
    this.moveYou(towards)
    this.moveBlue()
    this.moveLate()
    this.listen()
    this.settle()
  }

  /** Somebody at a given second. The latest one may not have its slice yet. */
  at(who: Who, second: number): Spot {
    return second >= this.second ? this.present[who] : this.tracks[who].at(second)
  }

  ring(): boolean {
    const last = this.rings.at(-1)
    if (this.isOver || this.rings.length >= MAX_RINGS || (last?.by === "you" && this.second - last.born < 0.3)) return false
    this.rings.push({ x: this.you.x, y: this.you.y, born: this.second, by: "you" })
    this.note("ring", this.you.y)
    return true
  }

  private note(kind: EventKind, y: number): void {
    this.events.push({ kind, second: this.second, height: clamp((y / this.page.height + 1) / 2, 0, 1) })
  }

  private hold(x: number, y: number, r: number): { x: number; y: number } {
    return { x: clamp(x, r - this.page.width, this.page.width - r), y: clamp(y, r - this.page.height, this.page.height - r) }
  }

  private moveYou(towards: { x: number; y: number }): void {
    const { you } = this
    const goal = this.hold(towards.x, towards.y, this.size)
    let share = damping(15, DT)
    // Nobody can be everywhere at once.
    share = Math.min(share, (TOP_SPEED * DT) / (Math.hypot(goal.x - you.x, goal.y - you.y) || 1))
    const dx = (goal.x - you.x) * share
    const dy = (goal.y - you.y) * share
    you.x += dx
    you.y += dy
    you.vx = dx / DT
    you.vy = dy / DT
    you.speed = lerp(you.speed, Math.hypot(you.vx, you.vy), damping(12, DT))
    you.still = you.speed < 0.12 ? you.still + DT : 0
  }

  private begin(act: Act): void {
    const { you, blue, page } = this
    this.act = act
    this.actBegan = this.second
    this.wonAt = Number.POSITIVE_INFINITY
    blue.tired = blue.hidden = 0
    blue.safe = 0.4
    blue.breath = 1
    if (act === "dance") blue.angle = Math.atan2(blue.y - you.y, blue.x - you.x)
    // Far enough to need calling, on the side where there is room.
    if (act === "call") Object.assign(this.spot, this.hold(you.x + (you.x > 0 ? -0.55 : 0.55), you.y + (you.y > 0 ? -0.3 : 0.3) * Math.min(1, page.height), 0.1))
  }

  private win(): void {
    this.wonAt = Math.min(this.wonAt, this.second)
  }

  get isWon(): boolean {
    return this.second >= this.wonAt
  }

  /** From one game to the next: when it is won, or when it has lasted long enough. */
  private moveOn(): void {
    const { second } = this
    if (second >= this.end) {
      if (this.act !== "gone") this.begin("gone")
      return
    }
    const opening = BLUE_COMES + SHY
    if (this.act === "shy") {
      if (second >= opening) this.begin(GAMES[0][0])
      return
    }
    const game = GAMES.findIndex(([act]) => act === this.act)
    if (game < 0) return
    const deadline = opening + GAMES[game][1] * (this.end - CLOSE - opening)
    if (second >= this.wonAt + BEAT || second >= deadline) this.begin(GAMES[game + 1]?.[0] ?? "dance")
  }

  /** Curious and shy: slowness attracts it, abrupt gestures frighten it, and it goes round whoever stops. Then it wants to play. */
  private moveBlue(): void {
    const { you, blue, second } = this
    if (second < BLUE_COMES) return
    this.moveOn()
    const left = this.end - second
    if (left <= 0) return
    const dx = blue.x - you.x
    const dy = blue.y - you.y
    const distance = Math.hypot(dx, dy) || 1e-6
    blue.fright = Math.max(0, blue.fright - DT)
    blue.hop = Math.max(0, blue.hop - DT / 0.45)
    blue.called = Math.max(0, blue.called - DT)
    blue.tired = Math.max(0, blue.tired - DT)
    blue.safe = Math.max(0, blue.safe - DT)
    const isPlaying = this.act === "tag" || this.act === "hide" || this.act === "dance"
    if (you.speed > 2.6 && distance < 0.6 && !isPlaying && !blue.fright && left > STOPPING) {
      blue.fright = 0.8
      blue.trust = Math.max(0.05, blue.trust - 0.16)
      this.note("fright", blue.y)
    }
    if (distance < 0.9 && (isPlaying || you.speed < 1.4)) blue.trust = Math.min(1, blue.trust + 0.085 * DT)

    let goal = { x: blue.x + (dx / distance) * 0.7, y: blue.y + (dy / distance) * 0.7 }
    let pull = blue.fright ? 34 : 22
    let limit = lerp(1.5, 2.3, blue.trust)
    if (blue.fright && !isPlaying) this.isCircling = false
    else if (this.act === "shy") {
      // It looks first, from a distance.
      const far = 0.62
      goal = { x: you.x + (dx / distance) * far, y: you.y + (dy / distance) * far }
    } else if (this.act === "dance") {
      // Round them wherever they go: two threads and one braid.
      const gap = this.size + 0.14
      blue.angle += blue.side * 3.6 * DT
      goal = { x: you.x + Math.cos(blue.angle) * gap, y: you.y + Math.sin(blue.angle) * gap }
      pull = 70
      limit = 3.4
    } else if (this.isWon || this.act === "still") goal = this.keepCompany(dx, dy, distance)
    else if (this.act === "call") {
      goal = { x: this.spot.x + Math.sin(second * 2.3) * 0.07, y: this.spot.y + Math.cos(second * 1.7) * 0.07 }
      limit = 1.1
    } else if (this.act === "tag") {
      goal = this.runAway(dx, dy, distance)
      pull = 46
      limit = blue.safe ? 3.3 : blue.tired ? 0.5 : 1.6
    } else {
      goal = this.hide()
      pull = 40
      limit = 2.6
    }
    if (this.act !== "still" && !this.isWon) this.isCircling = false

    // Nothing announces it. It slows down, and that is all.
    const strength = smoothstep(0, STOPPING, left)
    const stiffness = pull * strength
    const brake = lerp(5.5, pull > 34 ? 12 : 8, strength)
    blue.vx += ((goal.x - blue.x) * stiffness - blue.vx * brake) * DT
    blue.vy += ((goal.y - blue.y) * stiffness - blue.vy * brake) * DT
    const speed = Math.hypot(blue.vx, blue.vy)
    const most = limit * strength + 0.02
    if (speed > most) {
      blue.vx *= most / speed
      blue.vy *= most / speed
    }
    blue.x += blue.vx * DT
    blue.y += blue.vy * DT
    Object.assign(blue, this.hold(blue.x, blue.y, 0.05))
    if (Math.hypot(blue.x - you.x, blue.y - you.y) < TOGETHER) this.together += DT
    if (Math.floor((second - DT) / 5.2) !== Math.floor(second / 5.2) && blue.trust > 0.35 && !blue.hop && left > STOPPING) {
      blue.hop = 1
      this.note("hop", blue.y)
    }
  }

  /** Close by, and round and round as soon as they stop. */
  private keepCompany(dx: number, dy: number, distance: number): { x: number; y: number } {
    const { you, blue } = this
    const gap = this.size + lerp(0.34, 0.13, blue.trust)
    const wasCircling = this.isCircling
    this.isCircling = you.still > 0.5 && distance < gap + 0.3
    if (!this.isCircling) return blue.called ? { ...this.call } : { x: you.x + (dx / distance) * gap, y: you.y + (dy / distance) * gap }
    if (!wasCircling) {
      blue.angle = Math.atan2(dy, dx)
      blue.turned = 0
    }
    blue.angle += blue.side * lerp(1.9, 2.9, blue.trust) * DT
    const turned = blue.turned
    blue.turned += Math.abs(angleDelta(blue.angle - blue.side * 2 * DT, blue.angle))
    if (Math.floor(turned / (TAU / 3)) !== Math.floor(blue.turned / (TAU / 3))) this.note("turn", blue.y)
    if (blue.turned > TAU * 0.7 && this.act === "still") this.win()
    return { x: you.x + Math.cos(blue.angle) * gap, y: you.y + Math.sin(blue.angle) * gap }
  }

  /** It slips away once or twice, then it is out of breath: that is when it can be caught. */
  private runAway(dx: number, dy: number, distance: number): { x: number; y: number } {
    const { you, blue } = this
    if (distance < this.size + 0.08 && blue.tired && !blue.safe) {
      this.catches++
      blue.hop = 1
      // Better at it each time.
      blue.breath = 2
      this.note("caught", blue.y)
      this.answer()
      if (this.catches >= CATCHES) this.win()
      else this.run()
    } else if (distance < this.size + 0.24 && blue.breath && !blue.safe) {
      this.run()
      this.note("dodge", blue.y)
    } else if (!blue.tired && !blue.breath) blue.breath = 1
    if (blue.tired) return { ...this.spot }
    const gap = this.size + 0.34
    const swing = Math.sin(this.second * 6) * 0.35
    const angle = Math.atan2(dy, dx) + swing
    return { x: you.x + Math.cos(angle) * gap, y: you.y + Math.sin(angle) * gap }
  }

  /** Of a few places drawn at random, the one that is furthest from the visitor. */
  private run(): void {
    const { you, blue } = this
    let best = -1
    for (let i = 0; i < 6; i++) {
      const angle = this.random() * TAU
      const place = this.hold(blue.x + Math.cos(angle) * 0.6, blue.y + Math.sin(angle) * 0.6, 0.14)
      const far = Math.hypot(place.x - you.x, place.y - you.y)
      if (far <= best) continue
      best = far
      Object.assign(this.spot, place)
    }
    blue.breath--
    blue.safe = 0.34
    blue.tired = blue.breath ? 0.34 : 1.6
  }

  /** Under the big one, which never moves. It cannot help looking out now and then. */
  private hide(): { x: number; y: number } {
    const { you, blue } = this
    const { x, y, r } = this.present.still
    if (Math.hypot(blue.x - x, blue.y - y) < 0.05) blue.hidden += DT
    else if (blue.hidden) blue.hidden += DT
    const distance = Math.hypot(you.x - x, you.y - y) || 1e-6
    if (blue.hidden > 0.35 && distance < r + this.size * 0.5) {
      blue.hop = 1
      this.note("found", blue.y)
      this.answer()
      this.win()
    }
    const isLooking = blue.hidden % 1.7 > 1.2
    const out = isLooking ? 0.16 : 0
    return { x: x + ((you.x - x) / distance) * out, y: y + ((you.y - y) / distance) * out }
  }

  /** It has no voice either: a ring, like theirs. */
  private answer(): void {
    const last = this.rings.findLast(({ by }) => by === "blue")
    if (this.rings.length >= MAX_RINGS || (last && this.second - last.born < 0.5)) return
    this.rings.push({ x: this.blue.x, y: this.blue.y, born: this.second, by: "blue" })
  }

  /** The last to come hurries towards the visitor, and time stops just before it gets there. */
  private moveLate(): void {
    const { you, late, page, second } = this
    if (second < LATE_COMES) return
    if (!late.isHere) Object.assign(late, { x: (you.x > 0 ? -0.9 : 0.9) * page.width, y: (you.y > 0 ? -0.5 : 0.5) * page.height, isHere: true })
    const dx = you.x - late.x
    const dy = you.y - late.y
    const distance = Math.hypot(dx, dy) || 1e-6
    const missing = Math.max(0, distance - this.size - 0.062)
    late.speed = lerp(late.speed, Math.min(1.6, missing / Math.max(0.12, SECONDS - second)), damping(7, DT))
    const step = Math.min(missing, late.speed * DT)
    late.x += (dx / distance) * step
    late.y += (dy / distance) * step
  }

  /** A ring has to reach somebody before they can know about it. */
  private listen(): void {
    const { blue, second } = this
    if (second < BLUE_COMES || second > this.end - STOPPING) return
    for (const ring of [...this.rings]) {
      const age = second - ring.born
      if (ring.by === "blue" || this.heard.has(ring) || age > RING_LIFE) continue
      if (Math.hypot(blue.x - ring.x, blue.y - ring.y) > age * RING_SPEED) continue
      this.heard.add(ring)
      blue.hop = 1
      blue.called = 0.9
      blue.trust = Math.min(1, blue.trust + 0.1)
      const angle = Math.atan2(blue.y - ring.y, blue.x - ring.x)
      this.call.x = ring.x + Math.cos(angle) * (this.size + 0.12)
      this.call.y = ring.y + Math.sin(angle) * (this.size + 0.12)
      this.note("reached", blue.y)
      this.answer()
      if (this.act === "call") this.win()
    }
  }

  private radiusOfBlue(): number {
    const { second, blue } = this
    if (second < BLUE_COMES || second >= this.end) return 0
    const breath = 1 + 0.05 * Math.sin(second * 7.5)
    const hop = 1 + 0.55 * Math.sin(Math.PI * blue.hop)
    const comes = smoothstep(0, 0.5, second - BLUE_COMES)
    // A tip, not a cut.
    const stops = Math.sqrt(clamp((this.end - second) / 0.9, 0, 1))
    return 0.05 * breath * hop * comes * stops
  }

  /** The others have their own business. They swell a little when somebody bumps into them, and go on. */
  private others(): Record<Exclude<Who, "you" | "blue">, Spot> {
    const { second, page, phase, slant } = this
    const { width: w, height: h } = page
    const small = Math.min(w, h)
    const turn = phase + second * 1.75
    // Once outside, the page is seen from its left edge if it is wide, from its lower one if it is tall.
    // They keep to the other side, so as not to stand in front of the two who matter.
    const isWide = w >= h
    const put = (far: number, along: number, r: number): Spot => (isWide ? { x: far * w, y: along * h, r } : { x: along * w, y: far * h, r })
    const middle = put(0.5 + Math.sin(second * 0.17 + phase) * 0.14, 0.5 + Math.cos(second * 0.13 + phase) * 0.14, 0)
    const orbit = 0.15 * small
    const crossing = clamp((second - 8) / 15, 0, 1)
    const isCrossing = second >= 8 && second <= 23 ? smoothstep(8, 8.4, second) * (1 - smoothstep(22.6, 23, second)) : 0
    const lane = -0.74 + slant * 0.08
    const bounce = second * 0.21 + phase
    const late = second > LATE_COMES ? smoothstep(LATE_COMES, LATE_COMES + 0.7, second) : 0
    return {
      // Upright, sentences stand at the top of the page: its hiding place stays below them.
      still: put(isWide ? 0.7 : 0.42, -0.56, 0.14),
      passer: put(lerp(-0.93, 0.93, crossing), lane + crossing * 0.22, 0.085 * isCrossing),
      restless: put(0.22 + triangle(bounce * 0.7) * 0.18, triangle(bounce * 1.7) * 0.95, 0.04),
      sun: { x: middle.x + Math.cos(turn) * orbit, y: middle.y + Math.sin(turn) * orbit, r: 0.075 },
      moon: { x: middle.x - Math.cos(turn) * orbit, y: middle.y - Math.sin(turn) * orbit, r: 0.055 },
      late: { x: this.late.x, y: this.late.y, r: 0.048 * late },
    }
  }

  /** The visitor runs into somebody: a note, and a bulge that stays in the block. */
  private touch(): void {
    const { present, touched, touching, you } = this
    for (const who of EVERYBODY) {
      if (who === "you" || who === "blue") continue
      const spot = present[who]
      const left = Math.max(0, (touched.get(who) ?? 0) - DT / 0.55)
      touched.set(who, left)
      const isTouching = spot.r > 0 && Math.hypot(spot.x - you.x, spot.y - you.y) < spot.r + this.size
      if (isTouching && !touching.has(who) && !left && this.step) {
        touched.set(who, 1)
        // The bigger they are, the lower they sound.
        this.events.push({ kind: "touch", second: this.second, height: clamp(1 - spot.r / 0.15, 0, 1) })
      }
      if (isTouching) touching.add(who)
      else touching.delete(who)
      spot.r *= 1 + 0.32 * Math.sin(Math.PI * (touched.get(who) ?? 0))
    }
  }

  /** Everybody has moved: this is how things stand now. One moment out of two is kept. */
  private settle(): void {
    const { you, blue } = this
    this.present = { ...this.others(), you: { x: you.x, y: you.y, r: this.size }, blue: { x: blue.x, y: blue.y, r: this.radiusOfBlue() } }
    this.touch()
    if (this.step % (STEPS / SLICES)) return
    const slice = this.step / (STEPS / SLICES)
    for (const who of EVERYBODY) this.tracks[who].write(slice, this.present[who])
    if (!slice) return
    this.noteOthers()
    if (this.present.blue.r > 0 && !this.events.some(({ kind }) => kind === "arrival")) this.note("arrival", blue.y)
  }

  private noteOthers(): void {
    const { second, page, tracks } = this
    const turns = Math.floor((second * 1.75) / TAU)
    if (turns !== this.pairTurns) this.note("pair", page.height * 0.42)
    this.pairTurns = turns
    const along = (at: number): number => (page.width >= page.height ? tracks.restless.at(at).y : tracks.restless.at(at).x)
    const isRising = along(second) >= along(second - 1 / SLICES)
    if (second > 0.2 && isRising !== this.wasRising) this.note("bounce", isRising ? -page.height * 0.6 : -page.height * 0.2)
    this.wasRising = isRising
    if (Math.abs(second - LATE_COMES) < 0.5 / SLICES) this.note("late", 0)
  }
}

/** Rings that can be seen at a given second. */
export function ringsAt(rings: readonly Ring[], second: number): { x: number; y: number; r: number; alpha: number; by: Ring["by"] }[] {
  return rings.flatMap(({ x, y, born, by }) => {
    const age = second - born
    return age < 0 || age > RING_LIFE ? [] : [{ x, y, by, r: age * RING_SPEED, alpha: 1 - smoothstep(RING_LIFE * 0.35, RING_LIFE, age) }]
  })
}
