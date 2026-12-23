import { lerp } from "../../shared/math.ts"
import { type LandmarkId, sizeOf } from "./thrust.ts"

/** From here on, nothing is resized any more: what is around the device is at its own size, at its own distance. */
export const TRUE_SCALE = 1e-3

/** Something the device goes past. Lengths are in metres. */
export interface Body {
  id: LandmarkId
  /** Distance from the start. */
  at: number
  radius: number
  /** How close to its middle the device goes. */
  aside: number
}

const body = (id: LandmarkId, radius: number, radii: number): Body => ({ id, at: sizeOf(id), radius, aside: radius * radii })

/** Mean radii, from the fact sheets of NASA. */
export const BODIES: readonly Body[] = [
  body("moon", 1.7374e6, 2.9),
  body("venus", 6.0518e6, 2.9),
  body("mercury", 2.4397e6, 2.9),
  body("sun", 6.957e8, 2.6),
  body("mars", 3.3895e6, 2.8),
  // Ceres, the largest thing in the main belt.
  body("asteroids", 4.697e5, 2.9),
  body("jupiter", 6.9911e7, 2.7),
  body("saturn", 5.8232e7, 4.6),
  body("uranus", 2.5362e7, 3.1),
  body("neptune", 2.4622e7, 2.8),
  // Arrokoth, the furthest world ever visited by a probe.
  body("kuiper", 1.6e4, 2.9),
  // Voyager 1, whose dish is 3.7 metres wide.
  body("voyager", 4.2, 2.6),
  body("star", 1.07e8, 2.8),
  body("nebula", 1.135e17, 1.9),
]

/** How many times the distance grows every second, by its order of magnitude, when there is nothing to stop for. */
const GROWTH: readonly (readonly [exponent: number, growth: number])[] = [
  [-3, 0.62], [-2.2, 0.5], [-1.5, 0.75], [0, 0.72], [1.2, 0.62], [2.6, 0.55], [4, 0.6], [5.6, 0.62], [6.2, 0.5], [7.3, 0.55], [8.6, 1.3], [16, 1.7], [18, 1], [20, 0.55], [21, 0.5], [22, 0.8], [23, 0.55], [25, 0.5],
]
function growthOf(distance: number): number {
  const exponent = Math.log10(distance)
  const next = GROWTH.findIndex(([at]) => at > exponent)
  if (next <= 0) return GROWTH[next < 0 ? GROWTH.length - 1 : 0][1]
  const [[x0, y0], [x1, y1]] = [GROWTH[next - 1], GROWTH[next]]
  return lerp(y0, y1, (exponent - x0) / (x1 - x0))
}

/** Beside a body, its size is what counts: so many of its closest distances each second. Further away, the gap shrinks by so much. */
const [SLOW, FAST] = [0.62, 6]

/**
 * Metres to be covered in one of our seconds, for the way to be seen: slowly next to things, quickly between them.
 * Everything else, years included, follows from it.
 */
export function sightSpeed(distance: number): number {
  let speed = distance * growthOf(Math.max(1e-12, distance))
  for (const { at, aside } of BODIES) {
    const gap = Math.abs(at - distance) / aside
    speed = Math.min(speed, aside * Math.hypot(SLOW, FAST * Math.max(0, gap - 0.9)))
  }
  return speed
}
