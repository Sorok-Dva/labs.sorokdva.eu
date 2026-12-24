import { clamp, lerp } from "../../shared/math.ts"
import { LAST, SLICES, type Spot, type Track } from "./life.ts"

/** Slices over which a gesture is rounded off, on each side. */
const ROUNDING = 2.1
/** Points looked at between two slices before choosing where the thread needs a circle. */
const DETAIL = 6
/** Share of its width that a thread keeps when it is stretched as far as it can be. */
const STRETCHED = 0.45
/** Slices before and after a moment that say how much it is stretched there. */
const PULL = 4

/** Numbers that describe a circle, in this order: place on the page, second, radius, then the direction of the path. */
export const NUMBERS = 7

/**
 * What somebody leaves in the block: the same path as on the page, without its sharpest corners.
 * A pile of flat circles comes apart as soon as they slide too far from each other. A thread holds.
 */
export class Thread {
  private readonly path = new Float32Array((LAST + 1) * 2)
  private readonly slices: Float32Array

  constructor({ slices }: Track) {
    this.slices = slices
    const reach = Math.ceil(ROUNDING * 3)
    for (let slice = 0; slice <= LAST; slice++) {
      // The first moment and the last one stay exactly where they were.
      const width = Math.max(1e-3, Math.min(ROUNDING, slice / 2, (LAST - slice) / 2))
      let x = 0
      let y = 0
      let sum = 0
      for (let near = Math.max(0, slice - reach); near <= Math.min(LAST, slice + reach); near++) {
        // Whoever was not there yet, or no longer, pulls on nothing.
        if (near !== slice && !slices[near * 3 + 2]) continue
        const weight = Math.exp(-0.5 * ((near - slice) / width) ** 2)
        x += slices[near * 3] * weight
        y += slices[near * 3 + 1] * weight
        sum += weight
      }
      this.path[slice * 2] = x / sum
      this.path[slice * 2 + 1] = y / sum
    }
  }

  /** Where the thread goes through the sheet at a given second. */
  at(second: number): Spot {
    const place = second * SLICES
    const before = clamp(Math.floor(place), 0, LAST - 1)
    return { x: this.read(place, 0), y: this.read(place, 1), r: lerp(this.slices[before * 3 + 2], this.slices[before * 3 + 5], clamp(place - before, 0, 1)) }
  }

  /** Smooth between two slices too: straight lines end to end would show. */
  private read(place: number, axis: 0 | 1): number {
    const { path } = this
    const before = clamp(Math.floor(place), 0, LAST - 1)
    const share = clamp(place - before, 0, 1)
    const b = path[before * 2 + axis]
    const c = path[before * 2 + 2 + axis]
    const a = before ? path[before * 2 - 2 + axis] : b
    const d = before < LAST - 1 ? path[before * 2 + 4 + axis] : c
    return 0.5 * (2 * b + (c - a) * share + (2 * a - 5 * b + 4 * c - d) * share * share + (3 * b - a - 3 * c + d) * share * share * share)
  }

  /**
   * Circles to thread one after the other, each square to the path. `thickness` is the depth of one second.
   * There is always the same number of them: many where the path turns, few where it goes straight,
   * and none before somebody comes or after they stop.
   */
  circles(count: number, thickness: number): Float32Array {
    const { slices } = this
    let first = 0
    let last = LAST
    while (first < LAST && !slices[first * 3 + 5]) first++
    while (last > first && !slices[last * 3 - 1]) last--
    const total = Math.max(1, (last - first) * DETAIL)
    const step = thickness / SLICES / DETAIL
    const [x, y, r, wx, wy, wz, arc, effort] = Array.from({ length: 8 }, () => new Float64Array(total + 1))
    for (let i = 0; i <= total; i++) {
      const place = first + i / DETAIL
      const before = Math.min(LAST - 1, Math.floor(place))
      x[i] = this.read(place, 0)
      y[i] = this.read(place, 1)
      r[i] = lerp(slices[before * 3 + 2], slices[before * 3 + 5], place - before)
      if (i) arc[i] = arc[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1], step)
    }
    for (let i = 0; i <= total; i++) {
      const [a, b] = [Math.max(0, i - 1), Math.min(total, i + 1)]
      const length = Math.hypot(x[b] - x[a], y[b] - y[a], step * (b - a))
      wx[i] = (x[b] - x[a]) / length
      wy[i] = (y[b] - y[a]) / length
      wz[i] = (step * (b - a)) / length
      if (!i) continue
      const bend = Math.acos(clamp(wx[i] * wx[i - 1] + wy[i] * wy[i - 1] + wz[i] * wz[i - 1], -1, 1))
      // Where it swells or shrinks, its shape has to be followed closely too.
      effort[i] = effort[i - 1] + step + (arc[i] - arc[i - 1]) * 0.3 + bend * 0.25 + Math.abs(r[i] - r[i - 1]) * 2
    }
    const circles = new Float32Array(count * NUMBERS)
    for (let n = 0, i = 0; n < count; n++) {
      const goal = (effort[total] * n) / (count - 1)
      while (i < total - 1 && effort[i + 1] < goal) i++
      const share = clamp((goal - effort[i]) / (effort[i + 1] - effort[i] || 1), 0, 1)
      const mix = (values: Float64Array): number => lerp(values[i], values[i + 1], share)
      const [low, high] = [Math.max(0, i - PULL * DETAIL), Math.min(total, i + PULL * DETAIL)]
      // Pulled sideways, it gets thinner, like anything that is pulled.
      const pulled = (step * (high - low)) / (arc[high] - arc[low])
      const length = Math.hypot(mix(wx), mix(wy), mix(wz))
      circles.set([mix(x), mix(y), (first + (i + share) / DETAIL) / SLICES, mix(r) * lerp(STRETCHED, 1, pulled), mix(wx) / length, mix(wy) / length, mix(wz) / length], n * NUMBERS)
    }
    return circles
  }
}
