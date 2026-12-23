/** Speed of light, in metres per second. */
export const LIGHT_SPEED = 299_792_458

/** Lumens carried by one watt of the light of a white screen. An order of magnitude: it depends on the panel. */
export const LUMENS_PER_WATT = 300

/** Push of the Sun on a perfectly dark surface facing it, near the Earth, in newtons per square metre. */
export const SUN_PRESSURE = 1361 / LIGHT_SPEED

const INCH = 0.0254

export interface Device {
  /** Diagonal of the screen, in inches. */
  diagonal: number
  /** Long side of the screen over its short one. */
  ratio: number
  /** In kilograms. */
  mass: number
  /** Brightness of a white page, in candelas per square metre. */
  nits: number
}

/** Ordinary devices, screens turned up. Nothing here is measured on the visitor's own. */
export const DEVICES = {
  phone: { diagonal: 6.1, ratio: 19.5 / 9, mass: 0.17, nits: 600 },
  tablet: { diagonal: 11, ratio: 4 / 3, mass: 0.47, nits: 500 },
  laptop: { diagonal: 14, ratio: 16 / 10, mass: 1.5, nits: 400 },
  monitor: { diagonal: 27, ratio: 16 / 9, mass: 6, nits: 300 },
} satisfies Record<string, Device>

export type DeviceId = keyof typeof DEVICES

/** In square metres, from the diagonal and the ratio between the long side and the short one. */
export function screenArea(diagonal: number, ratio: number): number {
  const shortSide = (diagonal * INCH) / Math.hypot(1, ratio)
  return shortSide * shortSide * ratio
}

/** Watts of light leaving a screen that looks equally bright from every side. */
export function lightPower(nits: number, area: number): number {
  return (Math.PI * nits * area) / LUMENS_PER_WATT
}

/** Newtons. Light leaves in every direction in front of the screen: two thirds of its push go straight back. */
export function thrustOf(power: number): number {
  return (2 / 3) * (power / LIGHT_SPEED)
}

/** Share of the light of a white page given by a grey one, from its sRGB value between 0 and 1. */
export function luminance(grey: number): number {
  return grey <= 0.04045 ? grey / 12.92 : ((grey + 0.055) / 1.055) ** 2.4
}

/** What a white page does to a device, in metres per second squared. */
export function fullAcceleration(id: DeviceId): number {
  const { diagonal, ratio, mass, nits } = DEVICES[id]
  return thrustOf(lightPower(nits, screenArea(diagonal, ratio))) / mass
}

/** Seconds needed to cover a distance under a constant acceleration. */
export function timeToCover(distance: number, acceleration: number, speed = 0): number {
  if (distance <= 0) return 0
  const pull = speed + Math.sqrt(speed * speed + 2 * acceleration * distance)
  return pull > 0 ? (2 * distance) / pull : Infinity
}

/**
 * Things to cross from one side to the other, in metres, then places to go past, by their distance from here.
 * Planets are counted as if they were all in line behind the Sun, each one at its mean distance from it.
 */
export const LANDMARKS = [
  { id: "atom", size: 1e-10 },
  { id: "dna", size: 2e-9 },
  { id: "virus", size: 1e-7 },
  { id: "bacterium", size: 2e-6 },
  { id: "hair", size: 7e-5 },
  { id: "sand", size: 5e-4 },
  { id: "ant", size: 5e-3 },
  { id: "coin", size: 2.325e-2 },
  { id: "guitar", size: 1 },
  { id: "bus", size: 12 },
  { id: "tower", size: 330 },
  { id: "paris", size: 1.1e4 },
  { id: "france", size: 9.5e5 },
  { id: "earth", size: 1.2742e7 },
  { id: "moon", size: 3.844e8 },
  { id: "venus", size: 4.14e10 },
  { id: "mercury", size: 9.17e10 },
  { id: "sun", size: 1.496e11 },
  { id: "mars", size: 3.776e11 },
  { id: "asteroids", size: 5.64e11 },
  { id: "jupiter", size: 9.28e11 },
  { id: "saturn", size: 1.576e12 },
  { id: "uranus", size: 3.02e12 },
  { id: "neptune", size: 4.648e12 },
  { id: "kuiper", size: 6.82e12 },
  { id: "voyager", size: 2.6e13 },
  { id: "star", size: 4.0175e16 },
  { id: "nebula", size: 1.2715e19 },
  { id: "galaxy", size: 9.46073e20 },
  { id: "andromeda", size: 2.365e22 },
  { id: "group", size: 9.46073e22 },
  { id: "virgo", size: 5.11e23 },
  { id: "laniakea", size: 4.92e24 },
  { id: "web", size: 9.460731e24 },
] as const

export type Landmark = (typeof LANDMARKS)[number]
export type LandmarkId = Landmark["id"]

export const sizeOf = (id: LandmarkId): number => LANDMARKS.find((landmark) => landmark.id === id)!.size

/** The widest thing already crossed, if any. */
export function lastCrossed(distance: number): Landmark | null {
  return LANDMARKS.findLast(({ size }) => distance >= size) ?? null
}

/** The next thing to cross, or null past the last one. */
export function nextToCross(distance: number): Landmark | null {
  return LANDMARKS.find(({ size }) => distance < size) ?? null
}
