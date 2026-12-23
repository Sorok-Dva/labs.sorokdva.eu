import { clamp, damping, lerp } from "../../shared/math.ts"
import { sightSpeed, TRUE_SCALE } from "./atlas.ts"
import { drift, timeToReach } from "./expansion.ts"
import { type Landmark, type LandmarkId, lastCrossed, nextToCross, sizeOf, timeToCover } from "./thrust.ts"

export const YEAR = 365.25 * 86400

/** Where time stops by itself. */
export type Stop = "year" | "moon" | "sun" | "star" | "galaxy" | "web"
export const PLACES_TO_STOP = ["moon", "sun", "star", "galaxy", "web"] as const satisfies readonly (Stop & LandmarkId)[]

/** Seconds spent on the way to each small thing while time is being hurried, at first and once it has been for long. */
const LEG = [2.9, 1.7]
const LONG = 14
/** Before that, neither the growth of space nor the speed of light change anything that could be seen. */
const PLAIN = 1e6 * YEAR

export interface Step {
  crossed: Landmark | null
  stop: Stop | null
}

/** A device alone in empty space, and the time that goes by for it: sometimes ours, sometimes much faster. */
export class Voyage {
  distance = 0
  speed = 0
  elapsed = 0
  /** Share of the elapsed time added every second, on top of real time. Below zero, everything goes by in slow motion. */
  pace = 0
  hurriedFor = 0
  /** How much of the wanted pace is there, from 0 to 1. */
  private grip = 0
  /** Time at which the last thing was crossed. */
  private crossedAt = 0.3

  /** Seconds that go by up there for each of ours. */
  get rate(): number {
    return 1 + this.pace * this.elapsed
  }

  timeTo(distance: number, acceleration: number): number {
    const plain = timeToCover(distance - this.distance, acceleration, this.speed)
    return this.elapsed + plain < PLAIN ? plain : timeToReach(distance, this, acceleration)
  }

  /** Moves on by `dt` of our seconds. */
  advance(dt: number, acceleration: number, isHurried: boolean): Step {
    this.hurriedFor = isHurried ? this.hurriedFor + dt : 0
    this.grip = lerp(this.grip, Number(isHurried), damping(isHurried ? 3 : 5, dt))
    this.pace = this.grip < 1e-3 ? 0 : this.grip * this.wantedPace(acceleration)
    const before = lastCrossed(this.distance)
    const stop = this.elapsed + dt * this.rate < PLAIN ? this.fall(dt * this.rate, acceleration) : this.sail(dt * this.rate, acceleration)
    const after = lastCrossed(this.distance)
    const crossed = after !== before ? after : null
    if (crossed) {
      this.crossedAt = Math.max(0.3, this.elapsed)
      // Time to look at what has just been crossed.
      if (this.distance < TRUE_SCALE) this.grip *= 0.3
    }
    if (stop) this.pace = this.grip = this.hurriedFor = 0
    return { crossed, stop }
  }

  /** Exact whatever the length of the step: some of them last for years. */
  private fall(span: number, acceleration: number): Stop | null {
    let stop: Stop | null = null
    const limits: [Stop, number][] = [
      ["year", this.elapsed < YEAR ? YEAR - this.elapsed : Infinity],
      ...PLACES_TO_STOP.map((id): [Stop, number] => [id, this.distance < sizeOf(id) ? timeToCover(sizeOf(id) - this.distance, acceleration, this.speed) : Infinity]),
    ]
    for (const [name, left] of limits) {
      if (left > span) continue
      span = left
      stop = name
    }
    this.distance += this.speed * span + (acceleration * span * span) / 2
    this.speed += acceleration * span
    this.elapsed = stop === "year" ? YEAR : this.elapsed + span
    if (stop && stop !== "year") this.distance = sizeOf(stop)
    return stop
  }

  /** The same through a space that grows. */
  private sail(span: number, acceleration: number): Stop | null {
    const next = drift(this, acceleration, span)
    const stop = PLACES_TO_STOP.find((id) => this.distance < sizeOf(id) && next.distance >= sizeOf(id)) ?? null
    const share = stop ? (sizeOf(stop) - this.distance) / (next.distance - this.distance) : 1
    this.speed = lerp(this.speed, next.speed, share)
    this.elapsed = lerp(this.elapsed, next.elapsed, share)
    this.distance = stop ? sizeOf(stop) : next.distance
    return stop
  }

  /** Every leg lasts about as long for the visitor, however many years it takes. In the world at its true size, the eye sets the pace: something small may even have to go past in slow motion. */
  private wantedPace(acceleration: number): number {
    if (this.distance >= TRUE_SCALE) return (sightSpeed(this.distance) / Math.max(1e-30, this.speed) - 1) / Math.max(1, this.elapsed)
    const next = nextToCross(this.distance)!
    const folds = Math.log((this.elapsed + timeToCover(next.size - this.distance, acceleration, this.speed)) / this.crossedAt)
    return clamp(folds / lerp(LEG[0], LEG[1], Math.min(1, this.hurriedFor / LONG)), 0.35, 2)
  }
}
