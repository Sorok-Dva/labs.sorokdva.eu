import type { Vec } from "../kit.ts"
import { voiceAt } from "./round.ts"

/** From 0 to 1 between two bounds, which can be given in any order. */
export function ease(from: number, to: number, value: number): number {
  const u = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return u * u * (3 - 2 * u)
}
/** Something that wanders between -1 and 1 and never comes back the same way. */
export const wander = (time: number, seed: number): number => Math.sin(time * 0.61 + seed * 40) * 0.5 + Math.sin(time * 0.37 + seed * 91) * 0.32 + Math.sin(time * 1.13 + seed * 17) * 0.18
/** Always the same luck for the same numbers, from 0 to 1. */
export function luck(seed: number, n: number): number {
  const value = Math.sin(seed * 997 + n * 78.233) * 43758.5453
  return value - Math.floor(value)
}

export type Target = "iren" | "crowd" | "lens"
const GLANCE = 1.45
const glanceFrom = (index: number): number => (index + luck(0.37, index) * 0.7) * GLANCE

/** Who he looks at. His eyes jump from one to the other and never slide. */
export function glanceAt(time: number, isClose: boolean): { from: Target; to: Target; amount: number; index: number } {
  let index = Math.floor(time / GLANCE)
  if (time < glanceFrom(index)) index--
  const who = (n: number): Target => {
    const chance = luck(0.61, n)
    return chance < (isClose ? 0.46 : 0.58) ? "iren" : chance < 0.8 ? (isClose ? "lens" : "crowd") : isClose ? "crowd" : "lens"
  }
  return { from: who(index - 1), to: who(index), amount: ease(0, 0.09, time - glanceFrom(index)), index }
}

/** How much air he has: he takes it while he is silent, and spends it on the words he pushes. */
export function breathAt(time: number): number {
  let voice = 0
  for (let i = 0; i < 8; i++) voice += voiceAt(Math.max(0, time - 0.15 + i * 0.09)) / 8
  return Math.min(1, Math.max(0, 1.15 - voice * 1.5)) * 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(time * 2.6))
}

export interface Reaction {
  smile: number
  /** Eyebrows: up when positive, frowning when negative. */
  brow: number
  squint: number
  open: number
  /** Where the head goes, away from him, and how it leans. */
  turn: number
  tilt: number
  /** Shoulders that shake. */
  shake: number
}

/** What a line does to somebody of the first rows. Nobody reacts at the same moment, nor in the same way. */
export function reactionOf(seed: number, time: number, shock: number, isStill: boolean): Reaction {
  const kind = luck(seed, 20)
  const force = ease(0.12 + luck(seed, 21) * 0.2, 0.3 + luck(seed, 21) * 0.2, shock) * (isStill ? 0.55 : 1)
  const out: Reaction = { smile: 0, brow: 0.12 * wander(time * 0.8, seed), squint: 0, open: 0, turn: 0, tilt: 0, shake: 0 }
  if (isStill) Object.assign(out, { smile: 0.55 * force, brow: out.brow + 0.8 * force, tilt: 0.06 * force })
  else if (kind < 0.42) Object.assign(out, { smile: force, brow: out.brow + 0.5 * force, squint: 0.42 * force, open: 0.75 * force, tilt: -0.08 * force, shake: force })
  else if (kind < 0.7) Object.assign(out, { smile: -0.7 * force, brow: out.brow - force, squint: 0.6 * force, turn: (luck(seed, 22) > 0.5 ? 0.42 : -0.42) * force, tilt: 0.12 * force })
  else Object.assign(out, { brow: out.brow + force, open: 0.7 * force, tilt: 0.03 * force })
  // Between two lines, everybody lives their own life: a word to somebody, a smile, a doubt.
  const lap = 6.5 + luck(seed, 23) * 8
  const turn = Math.floor(time / lap + seed)
  const since = (time / lap + seed - turn) * lap
  const aside = ease(0, 0.35, since) * ease(1.7 + luck(seed, turn) * 0.9, 1.3, since) * (1 - force)
  const what = luck(seed + 0.17, turn)
  if (what < 0.36 && !isStill) {
    out.turn += (luck(seed, turn + 40) > 0.5 ? 0.62 : -0.62) * aside
    out.smile += 0.6 * aside
    out.open += 0.25 * aside * (0.5 + 0.5 * Math.sin(time * 13 + seed * 9))
  } else if (what < 0.56) out.brow += 0.8 * aside
  else if (what < 0.76) Object.assign(out, { brow: out.brow - 0.8 * aside, squint: out.squint + 0.35 * aside })
  else out.smile += 0.7 * aside
  return out
}

/** What an arm does in the air: where the hand goes, for somebody of 1.75 m, how closed it is, and how it moves with the beat. */
export interface Raise {
  goal: Vec
  pole: Vec
  curl: number
  /** Whether the other arm does the same. */
  isBoth?: boolean
  /** Beats a full movement takes. */
  beats: number
  /** How far the hand goes, and whether it strikes or sways. */
  swing: Vec
  isStruck?: boolean
}
export const RAISES: Raise[] = [
  { goal: [0.2, 2.0, 0.1], pole: [1, -0.1, 0.2], curl: 1.25, beats: 2, swing: [0.02, -0.34, 0.1], isStruck: true },
  { goal: [0.3, 1.94, 0.04], pole: [1, 0, -0.2], curl: 0.12, beats: 4, swing: [0.17, -0.05, 0.02] },
  { goal: [0.16, 1.66, 0.52], pole: [0.8, -0.8, 0], curl: 1.1, beats: 2, swing: [0, -0.13, -0.14], isStruck: true },
  { goal: [0.36, 1.68, 0.24], pole: [1, -0.7, 0], curl: 0.45, beats: 2, swing: [0.05, 0.1, 0.04] },
  { goal: [0.28, 1.98, 0.08], pole: [1, 0.1, 0], curl: 0.2, isBoth: true, beats: 4, swing: [0.12, -0.08, 0] },
  { goal: [0.27, 1.5, 0.44], pole: [0.9, -0.9, 0], curl: 0.1, beats: 1, swing: [0, 0.19, -0.02], isStruck: true },
  { goal: [0.1, 1.86, 0.34], pole: [0.8, -0.8, 0.1], curl: 0.7, beats: 8, swing: [0.02, 0.015, 0.02] },
  { goal: [0.24, 1.82, 0.2], pole: [1, -0.4, 0], curl: 0.75, beats: 2, swing: [0.03, -0.18, 0.05], isStruck: true },
  { goal: [0.33, 1.78, -0.02], pole: [1, 0, -0.6], curl: 1.2, beats: 4, swing: [0.04, 0.09, 0.05] },
  { goal: [0.21, 1.9, 0.14], pole: [1, -0.1, 0.2], curl: 0.3, isBoth: true, beats: 1, swing: [0.06, -0.03, 0.02] },
]

/** Where a hand is on its way, from -1 to 1. A strike is quick, and comes back slowly. */
export function swingAt(raise: Raise, beat: number, phase: number): number {
  const part = (beat / raise.beats + phase) % 1
  const at = part < 0 ? part + 1 : part
  if (!raise.isStruck) return Math.sin(at * Math.PI * 2)
  return at < 0.22 ? ease(0, 0.22, at) : ease(1, 0.3, at)
}
