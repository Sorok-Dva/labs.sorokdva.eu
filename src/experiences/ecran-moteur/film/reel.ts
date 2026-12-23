import { clamp, lerp, smoothstep } from "../../../shared/math.ts"
import { AGE } from "../expansion.ts"

const YEAR = 365.25 * 86400

interface Beat {
  id: string
  /** Seconds it lasts on the screen. */
  seconds: number
  /** Seconds the picture before takes to give way to this one. */
  melt: number
  /** Age of the Universe, in years, from the start to the end of the chapter. */
  since?: readonly [number, number]
  /** Or how long ago it was, in years. */
  ago?: readonly [number, number]
  /** Second at which the clock has got to the end of it, when it does not take the whole chapter. */
  by?: number
  /** A look at something else, that the clock does not count. */
  isAside?: true
}

/**
 * The whole story, forwards. Nothing here goes at a steady pace: the clock leaps from one moment to the next,
 * then holds its breath while there is something to see.
 */
export const CHAPTERS = [
  { id: "hush", seconds: 2.8, melt: 0.8, since: [0, 0] },
  { id: "birth", seconds: 6.6, melt: 0, since: [1e-35 / YEAR, 1e-5 / YEAR], by: 3.5 },
  { id: "nuclei", seconds: 4.2, melt: 0, since: [1.02 / YEAR, 182 / YEAR] },
  { id: "glow", seconds: 5, melt: 0, since: [380_010, 380_010] },
  { id: "stars", seconds: 6.6, melt: 1.2, since: [2e7, 2e8], by: 3.4 },
  { id: "galaxies", seconds: 6.2, melt: 1, since: [8e8, 3e9] },
  { id: "sun", seconds: 6.2, melt: 0.9, ago: [4.6e9, 4.567e9] },
  { id: "moon", seconds: 6.8, melt: 0.7, ago: [4.51e9, 4.5e9] },
  { id: "sea", seconds: 4.8, melt: 0.8, ago: [4.4e9, 4.4e9] },
  { id: "cells", seconds: 5.8, melt: 0.7, ago: [3.5e9, 3.5e9] },
  { id: "oxygen", seconds: 5, melt: 0.8, ago: [2.5e9, 2.3e9] },
  { id: "ice", seconds: 4.4, melt: 0.8, ago: [7.17e8, 6.6e8] },
  { id: "cambrian", seconds: 6, melt: 0.8, ago: [5.2e8, 5.2e8] },
  { id: "land", seconds: 6, melt: 0.9, ago: [3.9e8, 3.7e8], by: 3 },
  // One evening, and what came of it: nothing in there is long enough for the clock to move.
  { id: "dinosaurs", seconds: 6.8, melt: 0.7, ago: [6.61e7, 6.6e7], by: 3 },
  { id: "flash", seconds: 6.4, melt: 0, ago: [6.6e7, 6.6e7] },
  { id: "blast", seconds: 5.2, melt: 0, ago: [6.6e7, 6.6e7] },
  { id: "fire", seconds: 5.2, melt: 0, ago: [6.6e7, 6.6e7] },
  { id: "shroud", seconds: 6.2, melt: 0.9, ago: [6.6e7, 6.6e7] },
  { id: "crater", seconds: 6.6, melt: 0.9, ago: [6.6e7, 6.6e7] },
  { id: "scar", seconds: 5, melt: 1.2, ago: [0, 0], isAside: true },
  { id: "mammals", seconds: 5, melt: 1.2, ago: [6.59e7, 6.55e7] },
  { id: "hands", seconds: 6.6, melt: 0.8, ago: [4.0001e5, 4.0001e4], by: 2.6 },
  { id: "cities", seconds: 4.8, melt: 0.9, ago: [148, 3] },
  { id: "home", seconds: 13.6, melt: 0, ago: [0, 0] },
] as const satisfies readonly Beat[]

export type Chapter = (typeof CHAPTERS)[number]["id"]

/** When each chapter starts, in seconds of film. */
const STARTS = CHAPTERS.map((_, i) => CHAPTERS.slice(0, i).reduce((sum, { seconds }) => sum + seconds, 0))
export const RUNNING_TIME = STARTS.at(-1)! + CHAPTERS.at(-1)!.seconds
export const startOf = (id: Chapter): number => STARTS[CHAPTERS.findIndex((chapter) => chapter.id === id)]

/** Seconds the clock takes to leap to the next moment. */
const LEAP = 1.15
/** Under this, clocks do not mean anything any more, in years. */
const LAST = 1e-43 / YEAR
const TODAY = AGE / YEAR

/** What the clock shows: the age of the Universe at first, then how long ago it was. In years. */
export interface Stamp {
  years: number
  isAgo: boolean
}

/** Spans of time go by powers of ten, except the last ones, that have to get to zero. */
const between = (from: number, to: number, u: number): number => (to < 1 && from > 1 ? lerp(from, to, u) : Math.max(LAST, from) * (Math.max(LAST, to) / Math.max(LAST, from)) ** u)

/** A pair of ages told the other way round. */
const flip = ([from, to]: readonly [number, number]): [number, number] => [TODAY - from, TODAY - to]

/** The film itself, as far as time is concerned: nothing in here knows about pictures. */
export class Reel {
  /** Seconds of film gone by. */
  at = 0

  get index(): number {
    return Math.max(0, STARTS.findLastIndex((start) => this.at >= start))
  }

  get chapter(): Chapter {
    return CHAPTERS[this.index].id
  }

  /** Seconds since the chapter began. */
  get seconds(): number {
    return this.at - STARTS[this.index]
  }

  /** Share of the chapter gone by. */
  get progress(): number {
    return this.seconds / CHAPTERS[this.index].seconds
  }

  get isOver(): boolean {
    return this.at >= RUNNING_TIME
  }

  /** How far a chapter has gone: past 1 while the next one comes over it. */
  progressOf(id: Chapter): number {
    const i = CHAPTERS.findIndex((chapter) => chapter.id === id)
    return Math.max(0, (this.at - STARTS[i]) / CHAPTERS[i].seconds)
  }

  /** The chapter before, while it can still be seen, and how much of the new one covers it. */
  get melting(): { from: Chapter; share: number } | null {
    const { index, seconds } = this
    const { melt } = CHAPTERS[index]
    return index && seconds < melt ? { from: CHAPTERS[index - 1].id, share: smoothstep(0, 1, seconds / melt) } : null
  }

  get stamp(): Stamp {
    const { index, seconds } = this
    const beat: Beat = CHAPTERS[index]
    const isAgo = !!beat.ago
    const [from, to] = beat.ago ?? beat.since!
    const before: Beat | undefined = CHAPTERS[index - 1]
    const leap = before && !beat.isAside && !before.isAside ? clamp(seconds / LEAP, 0, 1) : 1
    if (leap === 1 || !before) return { years: between(from, to, smoothstep(0, 1, (seconds - LEAP) / Math.max(0.1, (beat.by ?? beat.seconds - 0.6) - LEAP))), isAgo }
    const eased = smoothstep(0, 1, leap)
    if (before.ago || !isAgo) return { years: between((before.ago ?? before.since!)[1], from, eased), isAgo }
    // The clock turns round on the way: it stops counting from the beginning, and starts counting back from today.
    return { years: between(before.since![1], flip([from, to])[0], eased), isAgo: false }
  }

  /** Moves on by `dt` seconds. Says which chapter has just begun, if any. */
  advance(dt: number): Chapter | null {
    const { index, isOver } = this
    this.at = Math.min(RUNNING_TIME, this.at + dt)
    return !isOver && this.index !== index ? this.chapter : null
  }
}
