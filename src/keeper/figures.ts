import { clamp } from "../shared/math.ts"
import type { Random } from "../shared/random.ts"

/**
 * What dust does on a plate that sounds: it leaves the places that move and gathers where nothing does.
 * Ernst Chladni drew these figures in 1787 with sand, a brass plate and the bow of a violin.
 * Two numbers of waves, and the sign with which the two ways of folding the plate are added.
 */
export type Figure = readonly [n: number, m: number, sign: 1 | -1]

/** How much the plate moves at a point, from 0 to 1 on each side. */
export function swing([n, m, sign]: Figure, x: number, y: number): number {
  const wave = (a: number, b: number): number => Math.cos(a * Math.PI * x) * Math.cos(b * Math.PI * y)
  return wave(n, m) + sign * wave(m, n)
}

/** Grains on a square plate. */
export class Dust {
  /** Two coordinates per grain, from 0 to 1. */
  readonly grains: Float32Array
  readonly count: number
  private readonly random: Random

  constructor(count: number, random: Random = Math.random) {
    this.count = count
    this.random = random
    this.grains = new Float32Array(count * 2)
    this.scatter()
  }

  scatter(): void {
    for (let i = 0; i < this.grains.length; i++) this.grains[i] = this.random()
  }

  /** The plate sounds: every grain slides towards a line that stays still, trembling less and less. */
  settle(figure: Figure, dt: number, haste = 7): void {
    const { grains, random } = this
    const step = 0.004
    const amount = 1 - Math.exp(-haste * dt)
    for (let i = 0; i < grains.length; i += 2) {
      const [x, y] = [grains[i], grains[i + 1]]
      const here = swing(figure, x, y)
      const [dx, dy] = [(swing(figure, x + step, y) - here) / step, (swing(figure, x, y + step) - here) / step]
      const pull = (amount * here) / (dx * dx + dy * dy + 2)
      const shake = Math.min(0.02, Math.abs(here) * 0.05 * amount) + 0.0009
      grains[i] = clamp(x - dx * pull + (random() - 0.5) * shake, 0, 1)
      grains[i + 1] = clamp(y - dy * pull + (random() - 0.5) * shake, 0, 1)
    }
  }
}

/** Dust seen from above, on a flat picture. */
export function paintDust(context: CanvasRenderingContext2D, { grains }: Dust, left: number, top: number, side: number, grain = 1.4): void {
  for (let i = 0; i < grains.length; i += 2) context.fillRect(left + grains[i] * side - grain / 2, top + grains[i + 1] * side - grain / 2, grain, grain)
}
