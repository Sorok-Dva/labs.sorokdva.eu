import { clamp } from "../../shared/math.ts"
import type { Drawing } from "./pen.ts"

/** Signed shortest way from one direction to another, in degrees. */
export const turnBetween = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180

/** Degrees per second nobody goes beyond, not even with a very long finger. */
const TOP_SPEED = 1500
/** Seconds of the past that are worth remembering. */
const MEMORY = 3
/** Slower than this, the head has stopped. */
const AT_REST = 45

/** A head that turns, keeps turning a little, and is timed. */
export class Head {
  /** Never folded back to 0: five turns to the right are 1800 degrees. */
  heading = 0
  pitch = 0
  speed = 0
  /** Milliseconds of the quickest half-turn since the last rest, if there was one. */
  halfTurn = Infinity
  /** Whether that half-turn was made by the visitor, and not by a button. */
  isOwn = true
  private time = 0
  private readonly past: { time: number; heading: number }[] = [{ time: 0, heading: 0 }]
  private moved = 0
  private wanted: number | null = null
  /** Degrees per second on the way there. */
  private pace = 0

  /** Follows a finger or a mouse. */
  drag(degrees: number, up: number): void {
    this.moved += degrees
    this.pitch = clamp(this.pitch + up, -24, 26)
  }

  /** Half a turn all by itself. */
  spin(seconds: number): void {
    this.isOwn = false
    if (!seconds) {
      this.heading += 180
      this.halfTurn = 0
      this.past.length = 0
      return
    }
    this.wanted = this.heading + 180
    this.pace = 180 / seconds
  }

  /** Turned gently towards a direction, by the shortest way. */
  turnTo(heading: number, seconds: number): void {
    const left = turnBetween(this.heading, heading)
    this.isOwn = false
    this.moved = this.speed = 0
    if (seconds) {
      this.wanted = this.heading + left
      this.pace = Math.max(30, Math.abs(left) / seconds)
    } else this.heading += left
  }

  get isResting(): boolean {
    return Math.abs(this.speed) < AT_REST && this.wanted === null
  }

  /** `push` is where the keys are pulling, from -1 to 1. While held, the head follows the hand and nothing else. */
  update(dt: number, isHeld: boolean, push = 0, friction = 3.2): void {
    if (dt <= 0) return
    const before = this.heading
    if (this.wanted !== null) {
      const left = this.wanted - this.heading
      const step = clamp(left, -this.pace * dt, this.pace * dt)
      this.heading += step
      if (Math.abs(left - step) < 0.01) this.wanted = null
      this.speed = this.wanted === null ? 0 : step / dt
      this.moved = 0
    } else if (isHeld) {
      const step = clamp(this.moved, -TOP_SPEED * dt, TOP_SPEED * dt)
      this.moved = 0
      this.heading += step
      // What the hand was doing over the last instants is what it leaves behind when it lets go.
      this.speed += (step / dt - this.speed) * (1 - Math.exp(-28 * dt))
    } else {
      this.moved = 0
      if (push) this.speed = clamp(this.speed * (Math.sign(push) === Math.sign(this.speed) ? 1 : 0.6) + push * 1150 * dt, -680, 680)
      else this.speed *= Math.exp(-friction * dt)
      if (Math.abs(this.speed) < 0.4) this.speed = 0
      this.heading += this.speed * dt
    }
    this.time += dt
    if (this.heading !== before) this.measure()
  }

  /** Turned by a whole body, with a phone held up. */
  face(heading: number, pitch: number, dt: number): void {
    const step = turnBetween(this.heading, heading)
    this.heading += step
    this.pitch = pitch
    this.time += dt
    if (dt > 0) this.speed += (step / dt - this.speed) * (1 - Math.exp(-12 * dt))
    this.measure()
  }

  /** The shortest time in which the last 180 degrees went by. */
  private measure(): void {
    const { past, time, heading } = this
    past.push({ time, heading })
    while (past[0].time < time - MEMORY) past.shift()
    for (let i = past.length - 2; i >= 0; i--) {
      const gone = Math.abs(heading - past[i].heading)
      if (gone < 180) continue
      // Between two images, somewhere, it was exactly 180.
      const next = Math.abs(heading - past[i + 1].heading)
      const share = (180 - next) / (gone - next)
      const from = past[i + 1].time - share * (past[i + 1].time - past[i].time)
      this.halfTurn = Math.min(this.halfTurn, (time - from) * 1000)
      return
    }
  }

  /** The turn is over and has been looked at: the next one starts from here. */
  forget(): void {
    this.halfTurn = Infinity
    this.isOwn = true
    this.past.length = 0
    this.past.push({ time: this.time, heading: this.heading })
  }
}

/** Where the back of a phone points, from what its sensors say: clockwise from the north, and above the horizon. */
export function facing(alpha: number, beta: number, gamma: number): { heading: number; pitch: number } {
  const [a, b, c] = [alpha, beta, gamma].map((angle) => (angle * Math.PI) / 180)
  const east = -(Math.cos(a) * Math.sin(c) + Math.sin(a) * Math.sin(b) * Math.cos(c))
  const north = -(Math.sin(a) * Math.sin(c) - Math.cos(a) * Math.sin(b) * Math.cos(c))
  const up = -Math.cos(b) * Math.cos(c)
  return { heading: (Math.atan2(east, north) * 180) / Math.PI, pitch: (Math.asin(clamp(up, -1, 1)) * 180) / Math.PI }
}

/** Something that can be drawn when somebody looks that way. */
export interface Place {
  at: number
  /** Half of what it takes up in the view, in degrees. */
  spread: number
  /** Some come and go: while they are away, nobody can see them. */
  isAway?: () => boolean
}

/** Somewhere somebody is looking. */
export interface Gaze {
  heading: number
  half: number
  /** How far outside of it things begin to be drawn. */
  margin: number
}

/** Half of the view of somebody whose eyes are closed. */
export const CLOSED = Number.NEGATIVE_INFINITY

export interface Work {
  /** Null as long as nothing has been drawn: a word is all there is. */
  drawing: Drawing | null
  /** From 0, blank paper, to 1. */
  progress: number
  isWanted: boolean
}

/** Things that begin this far outside of the view are already being drawn. */
export const MARGIN = 34
/** A little later to throw away than to begin, or whoever hesitates at the edge would wear out the pencil. */
const REGRET = 5
/** How many things are drawn at the same time. */
const HANDS = 5
/** Seconds one hand needs for a drawing of a hundred strokes. */
const PACE = 0.62

/** Hands get tired: the more somebody turns around, the later the scenery. Everybody ends up faster than it. */
export const zealAfter = (attempts: number): number => Math.max(0.3, 2.6 * 0.66 ** attempts)

/** Draws what is being looked at, throws away the rest. */
export class Workshop {
  readonly works: Work[]
  /** Goes down when the hands get tired. */
  zeal = zealAfter(0)
  private readonly places: readonly Place[]
  private readonly draw: (index: number) => Drawing
  /** First come, first served. */
  private queue: number[] = []
  onDrop: (index: number) => void = () => {}

  constructor(places: readonly Place[], draw: (index: number) => Drawing) {
    this.places = places
    this.draw = draw
    this.works = places.map(() => ({ drawing: null, progress: 0, isWanted: false }))
  }

  /** Throws a drawing away because the thing itself has changed. It will be drawn again if somebody is looking. */
  redo(index: number): void {
    const work = this.works[index]
    this.queue = this.queue.filter((other) => other !== index)
    if (work.drawing) this.onDrop(index)
    Object.assign(work, { drawing: null, progress: 0, isWanted: false })
  }

  /** `half` is half of the view, in degrees. Others may be looking too. Returns how many strokes were made. */
  update(dt: number, heading: number, half: number, others: readonly Gaze[] = []): number {
    const gazes = [{ heading, half, margin: MARGIN }, ...others]
    this.places.forEach(({ at, spread, isAway }, i) => {
      const work = this.works[i]
      const away = isAway?.() ? Number.POSITIVE_INFINITY : Math.min(...gazes.map((gaze) => Math.abs(turnBetween(gaze.heading, at)) - spread - gaze.half - gaze.margin))
      if (!work.isWanted && away < 0) {
        work.isWanted = true
        this.queue.push(i)
      } else if (work.isWanted && away > REGRET) {
        work.isWanted = false
        this.queue = this.queue.filter((index) => index !== i)
        if (work.drawing) this.onDrop(i)
        work.drawing = null
        work.progress = 0
      }
    })
    let made = 0
    let time = HANDS * dt
    // Each hand gives its time to one thing. What is left of it goes to whoever is next.
    for (let i = 0; i < this.queue.length && time > 1e-9; i++) {
      const index = this.queue[i]
      const work = this.works[index]
      work.drawing ??= this.draw(index)
      const { strokes } = work.drawing
      const takes = (PACE * Math.sqrt(strokes.length / 100)) / this.zeal
      const given = Math.min(time, dt, (1 - work.progress) * takes)
      const before = countStrokes(work)
      work.progress = Math.min(1, work.progress + given / takes)
      if (work.progress > 1 - 1e-6) work.progress = 1
      made += countStrokes(work) - before
      time -= given
    }
    this.queue = this.queue.filter((index) => this.works[index].progress < 1)
    return made
  }

  /** Strokes that exist right now, anywhere. */
  get strokes(): number {
    return this.works.reduce((sum, work) => sum + countStrokes(work), 0)
  }

  /** Strokes of what can be seen in one direction. */
  strokesIn(heading: number, half: number): number {
    return this.works.reduce((sum, work, i) => sum + (Math.abs(turnBetween(heading, this.places[i].at)) - this.places[i].spread < half ? countStrokes(work) : 0), 0)
  }

  get isDone(): boolean {
    return this.queue.length === 0
  }

  /** The least finished thing within a few degrees of where one looks, from 0 to 1. */
  worst(heading: number, within: number, count = this.works.length): number {
    let worst = 1
    for (let i = 0; i < count; i++) {
      const { at, spread } = this.places[i]
      if (Math.abs(turnBetween(heading, at)) - spread * 0.5 < within) worst = Math.min(worst, this.works[i].progress)
    }
    return worst
  }
}

function countStrokes({ drawing, progress }: Work): number {
  if (!drawing) return 0
  let count = 0
  for (const { from } of drawing.strokes) if (from < progress) count++
  return count
}
