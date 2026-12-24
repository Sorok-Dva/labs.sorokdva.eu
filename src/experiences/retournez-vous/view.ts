import { clamp, lerp, smoothstep, TAU } from "../../shared/math.ts"
import type { Workshop } from "./gaze.ts"
import type { Margins } from "./layout.ts"

export const RADIANS = TAU / 360
/** Height of the eyes of somebody sitting, in metres. */
export const EYES = 1.15

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** A hand mirror held up in front of the eyes. */
export interface Mirror {
  /** Where the hand is, from the left of the picture, -1, to its right, 1. */
  at: number
  /** What it shows, clockwise from the fountain. */
  heading: number
  /** From 0, in a pocket, to 1. */
  shown: number
}

/** Half of what a round mirror shows, in degrees. */
export const GLASS = { half: 15 }
/** Degrees gained behind for a hand that goes from the middle to the edge. */
export const SWEEP = 74

/** Seen from above: what somebody else is looking at, or what goes through a mirror. */
export interface Beam {
  /** Where it starts from, clockwise from the fountain and in metres. */
  at: number
  far: number
  heading: number
  half: number
}

/** A way to show the square. There are two: with depth, and without. */
export interface View {
  /** Whether it can hold a mirror, and show people who come and go. */
  readonly hasDepth: boolean
  mirror: Mirror | null
  beam: Beam | null
  /** From day, 0, to night, 1. */
  night: number
  /** Nobody is looking at all. */
  isAsleep: boolean
  /** Something new has been noted: the words have to be typed again. */
  retype(): void
  /** From the stool, 0, to the ceiling, 1. */
  lift: number
  /** Which way is up, seen from the ceiling. */
  azimuth: number
  /** Share of the picture kept free for words, seen from the ceiling. */
  margins: Margins
  /** Part of the picture where a sentence stands: no other word may be read there. */
  taken: Box | null
  readonly legible: Legible
  /** Half of what the eye sees from left to right, in degrees. */
  readonly half: number
  resize(width: number, height: number, ratio: number): void
  render(shop: Workshop, heading: number, pitch: number): void
  /** Forgets a drawing. */
  drop(index: number): void
  /** The direction of a point of the picture, for whoever is down there. */
  pointedAt(x: number, y: number): number
  /** The picture to share, in another size. */
  photograph(target: CanvasRenderingContext2D, box: Box, margins: Margins, shop: Workshop, heading: number): void
}

/** Degrees above the horizon that eyes rest on: there is more to see in the sky than on the ground. */
export const GAZE = 4

/** Pixels between a sentence and the nearest word that can still be read. On the same line, both would be read together. */
const AIR = { beside: 64, above: 26 }

/** Whether a word, as a box on the screen, keeps its distance from a sentence. */
export function isClear(taken: Box | null, left: number, top: number, right: number, bottom: number): boolean {
  return !taken || Math.max(taken.x - right, left - taken.x - taken.width) > AIR.beside || Math.max(taken.y - bottom, top - taken.y - taken.height) > AIR.above
}

/** Which words can be read. They come and go gently, without ever staying halfway. */
export class Legible {
  /** Words nobody can read right now. */
  readonly covered = new Set<number>()
  /** Some are coming or going: the next picture will be different. */
  isMoving = false
  private readonly shown: number[] = []
  private last = 0
  private step = 0

  /** Before each picture. A photograph does not wait. */
  begin(isAtOnce = false): void {
    const now = performance.now()
    this.step = isAtOnce ? 1 : Math.min(0.05, (now - this.last) / 1000) / 0.22
    this.last = now
    this.isMoving = false
    this.covered.clear()
  }

  /** How much of a word shows, from 0 to 1. */
  of(index: number, canBeRead: boolean): number {
    const goal = Number(canBeRead)
    const before = this.shown[index] ?? goal
    const shown = clamp(goal, before - this.step, before + this.step)
    this.shown[index] = shown
    if (shown !== goal) this.isMoving = true
    if (!canBeRead) this.covered.add(index)
    return shown
  }
}

/** Vertical opening of the eye, in degrees, for whoever sits. A narrow window needs a taller one. */
export const openingOf = (aspect: number): number => (aspect > 1 ? 54 : lerp(74, 54, smoothstep(0.45, 1, aspect)))
