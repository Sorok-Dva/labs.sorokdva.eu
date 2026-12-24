import { playNoise, playTone } from "../../shared/sound.ts"
import type { EventKind, LifeEvent } from "./life.ts"

/** Notes of the comb, from the lowest tooth to the highest. */
const COMB = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880, 1047, 1175]

function pluck(height: number, gain: number, lift = 0): void {
  const frequency = COMB[Math.min(COMB.length - 1, Math.max(0, Math.round(height * (COMB.length - 1)) + lift))]
  playTone({ frequency, duration: 1.5, gain })
  playTone({ frequency: frequency * 3.01, duration: 0.35, gain: gain * 0.22 })
  playNoise({ frequency: 5200, duration: 0.012, gain: gain * 0.7, q: 2 })
}

const LOUDNESS: Record<EventKind, number> = { ring: 0.13, reached: 0.1, turn: 0.075, hop: 0.07, fright: 0.05, arrival: 0.09, pair: 0.028, bounce: 0.022, late: 0.08, dodge: 0.04, caught: 0.12, found: 0.12, touch: 0.07 }

/** The block is the cylinder and the present moment is the comb: whatever goes past it is heard, in one direction or the other. */
export function playBetween(events: readonly LifeEvent[], from: number, to: number): void {
  const [low, high] = from < to ? [from, to] : [to, from]
  let played = 0
  for (const { kind, second, height } of events) {
    if (second <= low || second > high || played > 5) continue
    played++
    pluck(height, LOUDNESS[kind], kind === "ring" ? -3 : kind === "hop" || kind === "turn" ? 2 : 0)
    if (kind === "reached" || kind === "caught" || kind === "found") pluck(height, LOUDNESS[kind], 4)
    if (kind === "caught" || kind === "found") pluck(height, LOUDNESS[kind], 7)
  }
}

/** The page turns. */
export function playTurning(): void {
  playNoise({ frequency: 420, duration: 1.6, gain: 0.35, q: 0.6 })
  for (const [i, tooth] of [0, 0.36, 0.55, 0.82, 1].entries()) setTimeout(() => pluck(tooth, 0.09), 500 + i * 340)
}
