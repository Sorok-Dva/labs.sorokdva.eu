import { LIGHT_SPEED } from "./thrust.ts"

/** Past a million years, nothing is simple any more: space itself grows, and light starts to be a limit. */
const YEAR = 365.25 * 86400
export const LIGHT_YEAR = LIGHT_SPEED * YEAR

/** Expansion as measured by the Planck satellite: a share of matter, the rest being dark energy. */
const HUBBLE = 67_400 / 3.0857e22
const MATTER = 0.315
const DARK = 1 - MATTER
const BEAT = 1.5 * Math.sqrt(DARK) * HUBBLE

/** Seconds since the beginning. */
export const AGE = Math.asinh(Math.sqrt(DARK / MATTER)) / BEAT

/** Size of the universe at an age, compared with today. */
export const sizeAt = (age: number): number => (MATTER / DARK) ** (1 / 3) * Math.sinh(BEAT * age) ** (2 / 3)
/** Share by which every distance grows each second, at an age. */
export const growthAt = (age: number): number => HUBBLE * Math.sqrt(MATTER / sizeAt(age) ** 3 + DARK)

export interface Course {
  /** Metres covered, counted as if space had kept its size of today. */
  distance: number
  /** Metres per second, compared with the galaxies around. */
  speed: number
  /** Seconds since the start, which is today. */
  elapsed: number
}

/** The course after another `span` seconds: always pushed, never faster than light, and held back by a space that stretches. */
export function drift({ distance, speed, elapsed }: Course, acceleration: number, span: number): Course {
  const steps = Math.min(400, Math.max(1, Math.ceil(span / (0.01 * (elapsed + 1e13)))))
  const dt = span / steps
  const push = acceleration / LIGHT_SPEED
  const share = speed / LIGHT_SPEED
  let momentum = share / Math.sqrt(1 - share * share)
  const slope = (value: number, at: number) => push - growthAt(AGE + at) * value
  for (let i = 0; i < steps; i++) {
    const half = momentum + (slope(momentum, elapsed) * dt) / 2
    const middle = elapsed + dt / 2
    distance += ((LIGHT_SPEED * half) / Math.sqrt(1 + half * half) / sizeAt(AGE + middle)) * dt
    momentum += slope(half, middle) * dt
    elapsed += dt
  }
  return { distance, speed: (LIGHT_SPEED * momentum) / Math.sqrt(1 + momentum * momentum), elapsed }
}

const FOREVER = 400e9 * YEAR

/** Seconds until a far away place, or Infinity if space grows too fast for it to be ever reached. */
export function timeToReach(target: number, course: Course, acceleration: number): number {
  let here = course
  while (here.elapsed < FOREVER) {
    const next = drift(here, acceleration, 0.02 * (here.elapsed + 1e13))
    if (next.distance >= target) return here.elapsed + ((next.elapsed - here.elapsed) * (target - here.distance)) / (next.distance - here.distance) - course.elapsed
    here = next
  }
  return Infinity
}

/** Where the device is in its course once it has covered a distance, always pushed. The furthest it can go if that is too far. */
export function courseTo(target: number, acceleration: number): Course {
  const plain = Math.sqrt((2 * target) / acceleration)
  if (plain < 1e5 * YEAR) return { distance: target, speed: acceleration * plain, elapsed: plain }
  let here: Course = { distance: 0, speed: 0, elapsed: 0 }
  while (here.elapsed < FOREVER) {
    const next = drift(here, acceleration, 0.004 * (here.elapsed + 1e13))
    if (next.distance >= target) {
      const share = (target - here.distance) / (next.distance - here.distance)
      return { distance: target, speed: here.speed + (next.speed - here.speed) * share, elapsed: here.elapsed + (next.elapsed - here.elapsed) * share }
    }
    here = next
  }
  return here
}

const limits = new Map<number, number>()

/** The furthest place that can ever be reached from here with this push, in metres of today. */
export function limitOf(acceleration: number): number {
  let limit = limits.get(acceleration)
  if (limit === undefined) {
    let here: Course = { distance: 0, speed: 0, elapsed: 0 }
    while (here.elapsed < FOREVER) here = drift(here, acceleration, 0.02 * (here.elapsed + 1e13))
    limits.set(acceleration, (limit = here.distance))
  }
  return limit
}
