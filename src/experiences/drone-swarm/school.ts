import { angleDelta, clamp, TAU } from "../../shared/math.ts"
import { createRandom, gaussian, type Random } from "../../shared/random.ts"

export const STEP = 1 / 30
const PERSONAL_SPACE = 15
const SOCIAL_RANGE = 40
const SPEED = 105
const TURN_RATE = 3.1
const WALL = 130
/** Beyond this many candidates, a fish only looks at an even sample of them. */
const ATTENTION = 26

export const Loyalty = { None: 0, Visitor: 1, Rival: 2 } as const
export type Loyalty = (typeof Loyalty)[keyof typeof Loyalty]

/**
 * Each fish avoids, aligns with and stays near its neighbours. A few informed ones also know a goal.
 * The others adopt it by quorum, as real shoals do (Ward et al., PNAS, 2008): a lone voice is ignored,
 * but once enough neighbours are convinced, a fish follows, and the conviction spreads by itself.
 */
export class School {
  readonly count: number
  readonly width: number
  readonly height: number
  readonly x: Float32Array
  readonly y: Float32Array
  readonly heading: Float32Array
  readonly turning: Float32Array
  readonly loyalty: Uint8Array
  /** The fish that always swims against its neighbours. */
  readonly strayIndex: number
  readonly target = { x: 0, y: 0 }
  readonly rivalTarget = { x: 0, y: 0 }
  readonly center = { x: 0, y: 0 }
  /** Mean distance of the fish to the centre of the school. */
  spread = 0
  /** How convinced each fish is by the visitor and by the rival, from 0 to 1. */
  readonly belief: Float32Array
  readonly rivalBelief: Float32Array
  /** Share of convinced neighbours at which a fish starts to give in. */
  quorum = 0.3
  /** How many ordinary neighbours an informed fish is worth. */
  influence = 3

  private readonly random: Random
  private readonly columns: number
  private readonly rows: number
  private readonly cellStart: Int32Array
  private readonly sorted: Int32Array
  private readonly cellOf: Int32Array
  private readonly nextHeading: Float32Array
  private readonly headingX: Float32Array
  private readonly headingY: Float32Array

  constructor(count: number, width: number, height: number, seed: number) {
    this.count = count
    this.width = width
    this.height = height
    this.random = createRandom(seed)
    this.x = new Float32Array(count)
    this.y = new Float32Array(count)
    this.heading = new Float32Array(count)
    this.turning = new Float32Array(count)
    this.nextHeading = new Float32Array(count)
    this.headingX = new Float32Array(count)
    this.headingY = new Float32Array(count)
    this.loyalty = new Uint8Array(count)
    this.belief = new Float32Array(count)
    this.rivalBelief = new Float32Array(count)
    this.strayIndex = count - 1
    this.columns = Math.ceil(width / SOCIAL_RANGE) + 1
    this.rows = Math.ceil(height / SOCIAL_RANGE) + 1
    this.cellStart = new Int32Array(this.columns * this.rows + 1)
    this.sorted = new Int32Array(count)
    this.cellOf = new Int32Array(count)
    const spread = Math.sqrt(count) * 6.4
    const direction = this.random() * TAU
    for (let i = 0; i < count; i++) {
      const angle = this.random() * TAU
      const radius = Math.sqrt(this.random()) * spread
      this.x[i] = clamp(width * 0.5 + Math.cos(angle) * radius, 5, width - 5)
      this.y[i] = clamp(height * 0.5 + Math.sin(angle) * radius, 5, height - 5)
      this.heading[i] = direction + gaussian(this.random) * 0.4
    }
    this.target.x = width / 2
    this.target.y = height / 2
    this.measureCenter()
  }

  countLoyal(loyalty: Loyalty): number {
    let total = 0
    for (let i = 0; i < this.count; i++) if (this.loyalty[i] === loyalty) total++
    return total
  }

  /** Share of the school that swims towards a point or already surrounds it. */
  following(point: { x: number; y: number }): number {
    let total = 0
    for (let i = 0; i < this.count; i++) {
      const dx = point.x - this.x[i]
      const dy = point.y - this.y[i]
      const distance = Math.hypot(dx, dy)
      if (distance < 190 || (Math.cos(this.heading[i]) * dx + Math.sin(this.heading[i]) * dy) / distance > 0.72) total++
    }
    return total / this.count
  }

  shareWithin(point: { x: number; y: number }, radius: number): number {
    let total = 0
    for (let i = 0; i < this.count; i++) if (Math.hypot(point.x - this.x[i], point.y - this.y[i]) < radius) total++
    return total / this.count
  }

  /** Closest fish to a point that satisfies a condition, or -1. */
  nearest(x: number, y: number, range: number, accept: (index: number) => boolean): number {
    let best = -1
    let bestDistance = range
    for (let i = 0; i < this.count; i++) {
      const distance = Math.hypot(this.x[i] - x, this.y[i] - y)
      if (distance < bestDistance && accept(i)) {
        best = i
        bestDistance = distance
      }
    }
    return best
  }

  step(): void {
    this.sortIntoCells()
    const { x, y, heading, headingX, headingY, nextHeading, loyalty, belief, rivalBelief, columns, rows, cellStart, sorted, cellOf } = this
    for (let i = 0; i < this.count; i++) {
      headingX[i] = Math.cos(heading[i])
      headingY[i] = Math.sin(heading[i])
    }
    for (let i = 0; i < this.count; i++) {
      const xi = x[i]
      const yi = y[i]
      let awayX = 0
      let awayY = 0
      let alignX = 0
      let alignY = 0
      let nearX = 0
      let nearY = 0
      let neighbours = 0
      let voices = 0
      let heard = 0
      let heardRival = 0
      const cell = cellOf[i]
      const column = cell % columns
      const row = (cell - column) / columns
      for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
        const from = cellStart[r * columns + Math.max(0, column - 1)]
        const to = cellStart[r * columns + Math.min(columns - 1, column + 1) + 1]
        const stride = Math.max(1, Math.floor((to - from) / (ATTENTION / 3)))
        for (let k = from + (i % stride); k < to; k += stride) {
          const j = sorted[k]
          if (j === i) continue
          const dx = x[j] - xi
          const dy = y[j] - yi
          const squared = dx * dx + dy * dy
          if (squared > SOCIAL_RANGE * SOCIAL_RANGE) continue
          const distance = Math.sqrt(squared) + 0.001
          if (distance < PERSONAL_SPACE) {
            const push = 1 - distance / PERSONAL_SPACE
            awayX -= (dx / distance) * push
            awayY -= (dy / distance) * push
          }
          alignX += headingX[j]
          alignY += headingY[j]
          nearX += dx
          nearY += dy
          neighbours++
          const weight = loyalty[j] === Loyalty.None ? 1 : this.influence
          voices += weight
          heard += weight * belief[j]
          heardRival += weight * rivalBelief[j]
        }
      }
      let wantX = headingX[i] * 0.35
      let wantY = headingY[i] * 0.35
      if (neighbours) {
        const align = Math.hypot(alignX, alignY) || 1
        const near = Math.hypot(nearX, nearY) || 1
        // Fish on the edge see everyone on one side and are pulled back harder than those in the middle.
        const edge = Math.min(1, near / neighbours / 14)
        const social = i === this.strayIndex ? -1 : 1
        wantX += (alignX / align) * social + (nearX / near) * 0.62 * edge + awayX * 2.6
        wantY += (alignY / align) * social + (nearY / near) * 0.62 * edge + awayY * 2.6
      } else {
        // Lost: swim back towards the others.
        const dx = this.center.x - xi
        const dy = this.center.y - yi
        const distance = Math.hypot(dx, dy) || 1
        wantX += (dx / distance) * 0.8
        wantY += (dy / distance) * 0.8
      }
      if (i !== this.strayIndex) {
        this.listen(i, voices ? heard / voices : 0, voices ? heardRival / voices : 0)
        const isRival = rivalBelief[i] > belief[i]
        const goal = isRival ? this.rivalTarget : this.target
        const certainty = isRival ? rivalBelief[i] : belief[i]
        if (certainty > 0.03) {
          const dx = goal.x - xi
          const dy = goal.y - yi
          const backX = this.center.x - xi
          const backY = this.center.y - yi
          const current = Math.atan2(wantY, wantX)
          // An informed fish that has left the school leads nobody: it turns back to fetch the others.
          const isLost = loyalty[i] !== Loyalty.None && Math.hypot(backX, backY) > this.spread * 1.3
          const wish = isLost ? Math.atan2(backY, backX) : Math.atan2(dy, dx)
          const strength = isLost ? 1.4 : certainty * 0.95 * Math.min(1, Math.hypot(dx, dy) / 60)
          const bend = clamp(angleDelta(current, wish), -strength, strength)
          wantX = Math.cos(current + bend)
          wantY = Math.sin(current + bend)
        }
      }
      if (xi < WALL) wantX += ((WALL - xi) / WALL) ** 2 * 4
      if (xi > this.width - WALL) wantX -= ((xi - this.width + WALL) / WALL) ** 2 * 4
      if (yi < WALL) wantY += ((WALL - yi) / WALL) ** 2 * 4
      if (yi > this.height - WALL) wantY -= ((yi - this.height + WALL) / WALL) ** 2 * 4

      const desired = Math.atan2(wantY, wantX) + gaussian(this.random) * 0.17
      const turn = clamp(angleDelta(heading[i], desired) * 0.55, -TURN_RATE * STEP, TURN_RATE * STEP)
      nextHeading[i] = heading[i] + turn
      this.turning[i] += (Math.abs(turn) / (TURN_RATE * STEP) - this.turning[i]) * 0.2
    }
    for (let i = 0; i < this.count; i++) {
      heading[i] = nextHeading[i]
      const speed = SPEED * (0.94 + ((i * 7919) % 13) * 0.01)
      x[i] = clamp(x[i] + Math.cos(heading[i]) * speed * STEP, 1, this.width - 1)
      y[i] = clamp(y[i] + Math.sin(heading[i]) * speed * STEP, 1, this.height - 1)
    }
    this.measureCenter()
  }

  private listen(i: number, heard: number, heardRival: number): void {
    if (this.loyalty[i] !== Loyalty.None) {
      this.belief[i] = this.loyalty[i] === Loyalty.Visitor ? 1 : 0
      this.rivalBelief[i] = this.loyalty[i] === Loyalty.Rival ? 1 : 0
      return
    }
    const threshold = this.quorum ** 3
    const swayed = heard ** 3 / (heard ** 3 + threshold + heardRival ** 3 * 1.2)
    const swayedByRival = heardRival ** 3 / (heardRival ** 3 + threshold + heard ** 3 * 1.2)
    this.belief[i] += (swayed - this.belief[i]) * 1.8 * STEP
    this.rivalBelief[i] += (swayedByRival - this.rivalBelief[i]) * 1.8 * STEP
  }

  private measureCenter(): void {
    let sumX = 0
    let sumY = 0
    for (let i = 0; i < this.count; i++) {
      sumX += this.x[i]
      sumY += this.y[i]
    }
    this.center.x = sumX / this.count
    this.center.y = sumY / this.count
    let distances = 0
    for (let i = 0; i < this.count; i++) distances += Math.hypot(this.x[i] - this.center.x, this.y[i] - this.center.y)
    this.spread = distances / this.count
  }

  /** Counting sort of the fish into a uniform grid. */
  private sortIntoCells(): void {
    const { cellStart, cellOf, sorted, columns, count } = this
    cellStart.fill(0)
    for (let i = 0; i < count; i++) {
      const cell = Math.floor(this.y[i] / SOCIAL_RANGE) * columns + Math.floor(this.x[i] / SOCIAL_RANGE)
      cellOf[i] = cell
      cellStart[cell + 1]++
    }
    for (let c = 0; c < cellStart.length - 1; c++) cellStart[c + 1] += cellStart[c]
    const cursor = cellStart.slice()
    for (let i = 0; i < count; i++) sorted[cursor[cellOf[i]]++] = i
  }
}
