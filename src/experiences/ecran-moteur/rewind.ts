import { clamp, damping, lerp } from "../../shared/math.ts"
import { AGE } from "./expansion.ts"

const YEAR = 365.25 * 86400

/** What there is to see on the way back to the beginning, by the age of the universe, in seconds. */
export const MOMENTS = [
  { id: "stars", age: 3e9 * YEAR },
  { id: "galaxies", age: 2.8e8 * YEAR },
  { id: "dark", age: 5e7 * YEAR },
  { id: "glow", age: 3.8e5 * YEAR },
  { id: "nuclei", age: 180 },
  { id: "second", age: 1 },
  { id: "protons", age: 1e-5 },
  { id: "fog", age: 1e-32 },
  { id: "beginning", age: 0 },
] as const
export type MomentId = (typeof MOMENTS)[number]["id"]

/** The last light, then the end of the way. */
export type Pause = "glow" | "beginning"

/** Seconds spent on the way to each of them. */
const LEGS = [4.6, 5, 4.4, 4.8, 4.6, 3.6, 3.4, 4, 7]
/** Under this, clocks do not mean anything any more. */
const LAST = 1e-43

/**
 * The eye goes where the device never will: far away is long ago. Light takes time to come,
 * so that looking further and further leads to the beginning, everywhere at once.
 */
export class Rewind {
  /** How many moments have been reached. In between, a share of the way to the next one. */
  position = 0
  hurriedFor = 0
  private grip = 0

  /** Seconds since the beginning, for what is being looked at. */
  get age(): number {
    if (this.position >= MOMENTS.length) return 0
    const i = Math.floor(this.position)
    const [from, to] = [i ? MOMENTS[i - 1].age : AGE, Math.max(LAST, MOMENTS[i].age)]
    return from * (to / from) ** (this.position - i)
  }

  /** The last moment reached, if any. */
  get moment(): MomentId | null {
    return MOMENTS[Math.floor(this.position) - 1]?.id ?? null
  }

  get next(): MomentId | null {
    return MOMENTS[Math.floor(this.position)]?.id ?? null
  }

  /** Moves on by `dt` of our seconds. */
  advance(dt: number, isHurried: boolean): { reached: MomentId | null; pause: Pause | null } {
    this.hurriedFor = isHurried ? this.hurriedFor + dt : 0
    this.grip = lerp(this.grip, Number(isHurried), damping(isHurried ? 2.5 : 5, dt))
    const i = Math.floor(this.position)
    if (i >= MOMENTS.length || this.grip < 1e-3) return { reached: null, pause: null }
    this.position = clamp(this.position + (dt * this.grip) / LEGS[i], 0, i + 1)
    if (this.position < i + 1) return { reached: null, pause: null }
    const { id } = MOMENTS[i]
    const pause = id === "glow" || id === "beginning" ? id : null
    if (pause) this.grip = this.hurriedFor = 0
    return { reached: id, pause }
  }
}
