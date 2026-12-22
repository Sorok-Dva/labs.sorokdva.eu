import { clamp, lerp, smoothstep } from "../../shared/math.ts"
import { childCount, childFrame, childScale, type Flower, HEART } from "./flower.ts"
import { apply, compose, invert, type Similarity, similarity } from "./similarity.ts"

const SPIN_PER_FLOOR = 0.32

/**
 * The way down. The visitor is always somewhere between a flower and one of its copies,
 * so whatever the scroll does, the screen is centred on a flower and never on emptiness.
 */
export class Descent {
  readonly path: number[] = []
  /** Copy the visitor is heading for. */
  target = HEART
  /** From 0, facing the current flower, to 1, facing the target. */
  progress = 0
  /** Rotation of the view, in radians. */
  spin = 0
  /** Logarithm of the scale of the current flower compared with the first one. */
  logScale = 0
  private readonly flower: Flower

  constructor(flower: Flower) {
    this.flower = flower
  }

  get floor(): number {
    return this.path.length + (this.progress > 0.5 ? 1 : 0)
  }

  /** Moves by a fraction of a floor. `choose` is asked for the next copy each time a flower is reached. */
  advance(amount: number, choose: () => number): void {
    this.progress += amount
    this.spin += amount * SPIN_PER_FLOOR
    while (this.progress >= 1) {
      const frame = childFrame(this.flower, this.target)
      this.spin += Math.atan2(frame.b, frame.a)
      this.logScale += Math.log(childScale(this.flower, this.target))
      this.path.push(this.target)
      this.progress -= 1
      this.target = choose()
    }
    while (this.progress < 0) {
      const last = this.path.pop()
      if (last === undefined) {
        this.spin -= this.progress * SPIN_PER_FLOOR
        this.progress = 0
        return
      }
      const frame = childFrame(this.flower, last)
      this.spin -= Math.atan2(frame.b, frame.a)
      this.logScale -= Math.log(childScale(this.flower, last))
      this.target = last
      this.progress += 1
    }
  }

  private fit(floor: number, unit: number): number {
    return (unit * (floor === 0 ? 0.47 : 0.6)) / this.flower.radius
  }

  /** Pixels covered by one unit of the current flower. */
  scale(unit: number): number {
    const from = this.fit(this.path.length, unit)
    const to = this.fit(this.path.length + 1, unit) / childScale(this.flower, this.target)
    return from ** (1 - this.progress) * to ** this.progress
  }

  /** From the frame of the current flower to the screen, relative to the middle of the screen. */
  view(unit: number): Similarity {
    const scale = this.scale(unit)
    const frame = childFrame(this.flower, this.target)
    // The target glides to the centre while the zoom keeps a constant pace.
    const remaining = (1 - smoothstep(0, 1, this.progress)) * (this.fit(this.path.length, unit) / scale)
    const [x, y] = apply(similarity(scale, this.spin, 0, 0), frame.tx * (1 - remaining), frame.ty * (1 - remaining))
    return similarity(scale, this.spin, -x, -y)
  }

  /** The copy whose disc is the closest to a point given relative to the middle of the screen. */
  nearest(x: number, y: number, unit: number): number {
    const view = this.view(unit)
    let best = HEART
    let bestDistance = Infinity
    for (let child = 0; child < childCount(this.flower); child++) {
      const frame = childFrame(this.flower, child)
      const [cx, cy] = apply(view, frame.tx, frame.ty)
      const distance = Math.hypot(cx - x, cy - y) / (childScale(this.flower, child) * this.flower.radius)
      if (distance < bestDistance) {
        bestDistance = distance
        best = child
      }
    }
    return best
  }

  /** Frame of an ancestor, `levels` floors above, seen from the screen. */
  ancestor(view: Similarity, levels: number): Similarity {
    let frame = view
    for (let i = 0; i < levels; i++) frame = compose(frame, invert(childFrame(this.flower, this.path[this.path.length - 1 - i])))
    return frame
  }

  /** How many times larger the first flower would be if the current one kept its size. */
  get magnification(): number {
    return Math.exp(-this.logScale - lerp(0, Math.log(childScale(this.flower, this.target)), clamp(this.progress, 0, 1)))
  }
}
