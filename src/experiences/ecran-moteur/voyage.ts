import { clamp, damping, lerp } from "../../shared/math.ts"
import { type Landmark, lastCrossed, nextToCross, sizeOf, timeToCover } from "./thrust.ts"

export const YEAR = 365.25 * 86400

/** Where time stops by itself. */
export type Stop = "year" | "moon" | "sun"

/** Seconds spent on the way to each thing while time is being hurried, at first and once it has been for long. */
const LEG = [2.9, 1.7]
const LONG = 14

export interface Step {
  crossed: Landmark | null
  stop: Stop | null
}

/** A device alone in empty space, and the time that goes by for it: sometimes ours, sometimes much faster. */
export class Voyage {
  distance = 0
  speed = 0
  elapsed = 0
  /** Share of the elapsed time added every second, on top of real time. */
  pace = 0
  hurriedFor = 0
  /** Time at which the last thing was crossed. */
  private crossedAt = 0.3

  /** Seconds that go by up there for each of ours. */
  get rate(): number {
    return 1 + this.pace * this.elapsed
  }

  timeTo(distance: number, acceleration: number): number {
    return timeToCover(distance - this.distance, acceleration, this.speed)
  }

  /** Moves on by `dt` of our seconds. */
  advance(dt: number, acceleration: number, isHurried: boolean): Step {
    this.hurriedFor = isHurried ? this.hurriedFor + dt : 0
    this.pace = lerp(this.pace, isHurried ? this.wantedPace(acceleration) : 0, damping(isHurried ? 3 : 5, dt))
    let span = dt * this.rate
    let stop: Stop | null = null
    const limits: [Stop, number][] = [
      ["year", this.elapsed < YEAR ? YEAR - this.elapsed : Infinity],
      ["moon", this.distance < sizeOf("moon") ? this.timeTo(sizeOf("moon"), acceleration) : Infinity],
      ["sun", this.distance < sizeOf("sun") ? this.timeTo(sizeOf("sun"), acceleration) : Infinity],
    ]
    for (const [name, left] of limits) {
      if (left > span) continue
      span = left
      stop = name
    }
    const before = lastCrossed(this.distance)
    // Exact whatever the length of the step: some of them last for years.
    this.distance += this.speed * span + (acceleration * span * span) / 2
    this.speed += acceleration * span
    this.elapsed = stop === "year" ? YEAR : this.elapsed + span
    if (stop === "moon" || stop === "sun") this.distance = sizeOf(stop)
    const after = lastCrossed(this.distance)
    const crossed = after !== before ? after : null
    if (crossed) {
      this.crossedAt = Math.max(0.3, this.elapsed)
      // Time to look at what has just been crossed.
      this.pace *= 0.3
    }
    if (stop) this.pace = this.hurriedFor = 0
    return { crossed, stop }
  }

  /** Every leg lasts about as long for the visitor, however many years it takes. */
  private wantedPace(acceleration: number): number {
    const next = nextToCross(this.distance)
    if (!next) return 0
    const folds = Math.log((this.elapsed + this.timeTo(next.size, acceleration)) / this.crossedAt)
    return clamp(folds / lerp(LEG[0], LEG[1], Math.min(1, this.hurriedFor / LONG)), 0.35, 2)
  }
}
