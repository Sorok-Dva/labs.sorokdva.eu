import { playNoise, playTone } from "../../shared/sound.ts"

let sinceScratch = 0
/** The lead on the paper: the more strokes, the busier. */
export function playPencil(dt: number, strokes: number): void {
  sinceScratch += dt
  if (!strokes || sinceScratch < 0.035 + Math.random() * 0.05) return
  sinceScratch = 0
  playNoise({ frequency: 2400 + Math.random() * 2600, duration: 0.04 + Math.random() * 0.09, gain: Math.min(0.16, 0.05 + strokes * 0.008), q: 0.9 })
}

/** A sparrow, somewhere, once somebody has drawn a tree for it. */
export function playBird(): void {
  const base = 2900 + Math.random() * 1300
  const count = 2 + Math.floor(Math.random() * 4)
  for (let i = 0; i < count; i++) {
    const delay = i * (0.09 + Math.random() * 0.05)
    playTone({ frequency: base * (1 + 0.16 * (i % 2)), duration: 0.07, gain: 0.018, delay })
    playTone({ frequency: base * (1.22 + 0.1 * (i % 2)), duration: 0.045, gain: 0.012, delay: delay + 0.022 })
  }
}

/** One key of a typewriter. */
export function playKey(): void {
  playNoise({ frequency: 1700, duration: 0.03, gain: 0.35, q: 2.2 })
  playNoise({ frequency: 320, duration: 0.05, gain: 0.3, q: 1.5, delay: 0.006 })
}

/** A newspaper, opened or folded. */
export function playPage(): void {
  playNoise({ frequency: 3400, duration: 0.22, gain: 0.16, q: 0.7 })
  playNoise({ frequency: 2100, duration: 0.3, gain: 0.12, q: 0.6, delay: 0.14 })
}

/** Somewhere behind, a door that has a colour closes gently. */
export function playDoor(): void {
  playNoise({ frequency: 190, duration: 0.16, gain: 0.3, q: 1.1 })
  playTone({ frequency: 1180, duration: 0.6, gain: 0.03, delay: 0.1 })
}

/** The eye leaves the head. */
export function playRise(): void {
  playNoise({ frequency: 500, duration: 2.4, gain: 0.16, q: 0.5 })
}
