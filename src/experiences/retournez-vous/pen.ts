import { clamp, lerp, TAU } from "../../shared/math.ts"
import { createRandom, type Random } from "../../shared/random.ts"

export type Point = [x: number, y: number]

/** When each kind of mark is made, in shares of the time a drawing takes. */
export const TIMES = { pencil: [0, 0.16], back: [0.1, 0.24], ink: [0.12, 0.74], wash: [0.5, 1] } as const

export interface Stroke {
  points: Point[]
  /** Half-width at each point, in metres. */
  widths: number[]
  color: string
  isPencil: boolean
  /** When it begins and ends, from 0 to 1. */
  from: number
  to: number
}

export interface Wash {
  points: Point[]
  color: string
  from: number
}

/** Everything a hand does to draw one thing, in order. */
export interface Drawing {
  strokes: Stroke[]
  washes: Wash[]
  /** Outlines filled with paper, so that what is behind does not show through. */
  backs: Point[][]
}

export const INK = "#23252e"
const GRAPHITE = "#b3b5bc"

interface Style {
  /** 1 is the usual line. */
  weight?: number
  color?: string
}

/** Letters made of strokes, on a grid 4 wide and 6 high. */
const LETTERS: Record<string, string> = {
  A: "0,0 2,6 4,0|1,2 3,2", B: "0,0 0,6 3,6 3,3 0,3|3,3 4,2 4,1 3,0 0,0", C: "4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1", D: "0,0 0,6 2,6 4,4 4,2 2,0 0,0", E: "4,6 0,6 0,0 4,0|0,3 3,3", F: "4,6 0,6 0,0|0,3 3,3", G: "4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,3 2,3",
  H: "0,0 0,6|4,0 4,6|0,3 4,3", I: "2,0 2,6", L: "0,6 0,0 4,0", M: "0,0 0,6 2,3 4,6 4,0", N: "0,0 0,6 4,0 4,6", O: "1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0", P: "0,0 0,6 3,6 4,5 4,4 3,3 0,3", Q: "1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0|3,1 4,-1",
  R: "0,0 0,6 3,6 4,5 4,4 3,3 0,3|2,3 4,0", S: "4,5 3,6 1,6 0,5 0,4 1,3 3,3 4,2 4,1 3,0 1,0 0,1", T: "0,6 4,6|2,0 2,6", U: "0,6 0,1 1,0 3,0 4,1 4,6", V: "0,6 2,0 4,6", "É": "4,6 0,6 0,0 4,0|0,3 3,3|1.5,7 3,8", "È": "4,6 0,6 0,0 4,0|0,3 3,3|1.5,8 3,7", "4": "3,0 3,6 0,2 4,2", "2": "0,5 1,6 3,6 4,5 4,4 0,0 4,0",
}

/** A hand with a pen: it trembles a little, goes slightly past the corners, and never draws the same line twice. */
export class Pen {
  readonly random: Random
  private readonly strokes: { points: Point[]; weight: number; color: string; isPencil: boolean }[] = []
  private readonly washes: { points: Point[]; color: string }[] = []
  private readonly backs: Point[][] = []
  /** Size, in metres, of a thousandth of the view at this distance. Lines keep the same width for the eye, however far they are. */
  readonly unit: number

  constructor(seed: number, distance: number) {
    this.random = createRandom(seed)
    this.unit = distance / 1000
  }

  /** A number between two others. */
  between(from: number, to: number): number {
    return from + this.random() * (to - from)
  }

  /** The line as the hand makes it, from the line as it was meant. */
  private tremble(points: readonly Point[], reach: number): Point[] {
    const step = 16 * this.unit
    const [phase, other] = [this.random() * TAU, this.random() * TAU]
    const result: Point[] = []
    let along = 0
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, ay] = points[i]
      const [bx, by] = points[i + 1]
      const length = Math.hypot(bx - ax, by - ay)
      if (!length) continue
      const count = Math.max(1, Math.min(60, Math.ceil(length / step)))
      const [nx, ny] = [-(by - ay) / length, (bx - ax) / length]
      for (let k = i ? 1 : 0; k <= count; k++) {
        const share = k / count
        const way = (along + length * share) / this.unit
        const shake = (Math.sin(way * 0.031 + phase) * 1.3 + Math.sin(way * 0.083 + other) * 0.6) * this.unit
        result.push([lerp(ax, bx, share) + nx * shake, lerp(ay, by, share) + ny * shake])
      }
      along += length
    }
    if (reach && result.length > 1) {
      const stretch = (from: Point, to: Point): Point => {
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
        const past = this.random() * reach * this.unit
        return [to[0] + ((to[0] - from[0]) / length) * past, to[1] + ((to[1] - from[1]) / length) * past]
      }
      result[0] = stretch(result[1], result[0])
      result[result.length - 1] = stretch(result[result.length - 2], result[result.length - 1])
    }
    return result
  }

  private trace(points: readonly Point[], { weight = 1, color = INK }: Style, reach: number, isPencil = false): this {
    this.strokes.push({ points: this.tremble(points, reach), weight, color, isPencil })
    return this
  }

  line(x1: number, y1: number, x2: number, y2: number, style: Style = {}): this {
    return this.trace([[x1, y1], [x2, y2]], style, 7)
  }

  /** Straight segments, one after the other. */
  path(points: readonly Point[], style: Style = {}): this {
    return this.trace(points, style, 3)
  }

  /** A line that goes smoothly through every point. */
  curve(points: readonly Point[], style: Style = {}): this {
    return this.trace(smooth(points), style, 0)
  }

  /** Four separate strokes, the way everybody draws a box. */
  rect(x: number, y: number, width: number, height: number, style: Style = {}): this {
    return this.line(x, y, x, y + height, style)
      .line(x, y + height, x + width, y + height, style)
      .line(x + width, y + height, x + width, y, style)
      .line(x + width, y, x, y, style)
  }

  ellipse(x: number, y: number, rx: number, ry: number, style: Style = {}, from = 0.1, to = 1.13): this {
    return this.trace(arc(x, y, rx, ry, from, to), style, 0)
  }

  /** Parallel strokes inside a box. */
  hatch(x: number, y: number, width: number, height: number, gap: number, style: Style = {}): this {
    for (let at = gap * 0.5; at < width + height; at += gap * this.between(0.8, 1.2)) {
      const [x1, y1] = at < height ? [x, y + at] : [x + at - height, y + height]
      const [x2, y2] = at < width ? [x + at, y] : [x + width, y + at - width]
      this.trace([[x1, y1], [x2, y2]], { weight: 0.55, ...style }, 0)
    }
    return this
  }

  write(text: string, x: number, y: number, height: number, style: Style = {}): this {
    const scale = height / 6
    const step = scale * 5.6
    let left = x - (text.length * step - scale * 1.6) / 2
    for (const letter of text) {
      for (const part of LETTERS[letter]?.split("|") ?? []) {
        const points = part.split(" ").map((pair): Point => {
          const [u, v] = pair.split(",").map(Number)
          return [left + u * scale, y + v * scale]
        })
        this.strokes.push({ points, weight: 0.85, color: INK, isPencil: false, ...style })
      }
      left += step
    }
    return this
  }

  /** Watercolour, a little beside the lines. */
  wash(points: readonly Point[], color: string): this {
    const [dx, dy] = [this.between(-4, 4) * this.unit, this.between(-4, 2) * this.unit]
    this.washes.push({ points: points.map(([x, y]): Point => [x + dx + this.between(-2.5, 2.5) * this.unit, y + dy + this.between(-2.5, 2.5) * this.unit]), color })
    return this
  }

  washRect(x: number, y: number, width: number, height: number, color: string): this {
    return this.wash([[x, y], [x + width / 2, y], [x + width, y], [x + width, y + height / 2], [x + width, y + height], [x + width / 2, y + height], [x, y + height], [x, y + height / 2]], color)
  }

  washEllipse(x: number, y: number, rx: number, ry: number, color: string): this {
    return this.wash(arc(x, y, rx, ry, 0, 1).slice(0, -1), color)
  }

  /** Paper cut along an outline. */
  back(points: readonly Point[]): this {
    this.backs.push([...points])
    return this
  }

  backRect(x: number, y: number, width: number, height: number): this {
    return this.back([[x, y], [x + width, y], [x + width, y + height], [x, y + height]])
  }

  /** The few straight lines that come before everything else. */
  private pencil(): void {
    let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const { points } of this.strokes) {
      for (const [x, y] of points) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        low = Math.min(low, y)
        high = Math.max(high, y)
      }
    }
    if (left > right) return
    const [more, taller] = [(right - left) * 0.05, (high - low) * 0.035]
    const middle = (left + right) / 2
    const style: Style = { weight: 0.6, color: GRAPHITE }
    const marks: Point[][] = [
      [[left - more, low], [right + more, low]],
      [[middle, low - taller], [middle, high + taller]],
      [[left, low - taller], [left, high + taller]],
      [[right, low - taller], [right, high + taller]],
      [[left - more, high], [right + more, high]],
    ]
    for (const mark of marks) this.trace(mark, style, 12, true)
  }

  /** Puts down the pen. Every mark then knows when it was made. */
  finish(): Drawing {
    this.pencil()
    const lengthOf = (points: readonly Point[]): number => points.reduce((sum, [x, y], i) => (i ? sum + Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) : 0), 0)
    const strokes: Stroke[] = []
    for (const isPencil of [true, false]) {
      const [first, last] = isPencil ? TIMES.pencil : TIMES.ink
      const kind = this.strokes.filter((stroke) => stroke.isPencil === isPencil)
      // A pen in a hurry: long strokes go faster than short ones.
      const costs = kind.map(({ points }) => Math.sqrt(lengthOf(points) / this.unit) + 2)
      const total = costs.reduce((sum, cost) => sum + cost, 0)
      let spent = 0
      kind.forEach(({ points, weight, color }, i) => {
        const from = lerp(first, last, spent / total)
        spent += costs[i]
        const end = points.length - 1
        const heavy = this.between(0.85, 1.15)
        const widths = points.map((_, k) => {
          const share = end ? k / end : 0
          const tip = clamp(Math.min(share, 1 - share) * 7, 0.35, 1)
          return 1.05 * this.unit * weight * heavy * tip * (1 + 0.22 * Math.sin(share * 5 + i))
        })
        strokes.push({ points, widths, color, isPencil, from, to: lerp(first, last, spent / total) })
      })
    }
    const [first, last] = TIMES.wash
    const washes = this.washes.map(({ points, color }, i) => ({ points, color, from: lerp(first, last - 0.2, this.washes.length > 1 ? i / (this.washes.length - 1) : 0) }))
    return { strokes, washes, backs: this.backs }
  }
}

export function arc(x: number, y: number, rx: number, ry: number, from: number, to: number): Point[] {
  const count = Math.max(6, Math.ceil(Math.abs(to - from) * 26))
  return Array.from({ length: count + 1 }, (_, i): Point => {
    const angle = lerp(from, to, i / count) * TAU
    return [x + Math.cos(angle) * rx, y + Math.sin(angle) * ry]
  })
}

/** Catmull-Rom: goes through every point without a corner. */
export function smooth(points: readonly Point[], detail = 7): Point[] {
  const at = (i: number): Point => points[clamp(i, 0, points.length - 1)]
  const result: Point[] = [points[0]]
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    for (let k = 1; k <= detail; k++) {
      const s = k / detail
      const mix = (j: 0 | 1): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * s + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * s * s + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * s * s * s)
      result.push([mix(0), mix(1)])
    }
  }
  return result
}

/** A closed outline made of bumps: leaves, or a cloud. */
export function bumps(random: Random, x: number, y: number, rx: number, ry: number, count: number, depth = 0.16): Point[] {
  const result: Point[] = []
  const start = random() * TAU
  for (let i = 0; i < count; i++) {
    const [from, to] = [(i / count) * TAU + start, ((i + 1) / count) * TAU + start]
    const swell = 1 + depth * (0.6 + random() * 0.8)
    for (let k = 0; k < 6; k++) {
      const share = k / 6
      const angle = lerp(from, to, share)
      const reach = lerp(1 - depth * 0.3, swell, Math.sin(share * Math.PI))
      result.push([x + Math.cos(angle) * rx * reach, y + Math.sin(angle) * ry * reach])
    }
  }
  result.push(result[0])
  return result
}
