import * as THREE from "three"
import { clamp, lerp, smoothstep } from "../../../shared/math.ts"
import { LANDMARKS, type LandmarkId } from "../thrust.ts"

/** What the light and the air are like around something of a given size. */
export interface Mood {
  /** Sky above, and haze in which everything ends up vanishing. */
  sky: THREE.Color
  haze: THREE.Color
  /** Clouds in the distance. */
  veil: THREE.Color
  key: THREE.Color
  rim: THREE.Color
  dust: THREE.Color
  /** Thickness of the haze, per unit of length. */
  density: number
  keyPower: number
  rimPower: number
  ambient: number
  /** Reflections. */
  gloss: number
  stars: number
  /** How many grains are floating around, how large they are, and how far out of focus. */
  grains: number
  grain: number
  blur: number
  exposure: number
}

type Hex = `#${string}`
type Shade = [sky: Hex, haze: Hex, veil: Hex, key: Hex, rim: Hex, dust: Hex]

function mood([sky, haze, veil, key, rim, dust]: Shade, [density, keyPower, rimPower, ambient, gloss, stars, grains, grain, blur, exposure]: number[]): Mood {
  const color = (hex: Hex) => new THREE.Color(hex)
  return { sky: color(sky), haze: color(haze), veil: color(veil), key: color(key), rim: color(rim), dust: color(dust), density, keyPower, rimPower, ambient, gloss, stars, grains, grain, blur, exposure }
}

/** Before it is let go: nothing around but the night. */
export const SPACE = mood(["#010205", "#03050c", "#121b48", "#cdd8ff", "#6f8fe8", "#c9d4ff"], [0.006, 0.9, 3, 0.2, 0.7, 1.6, 0.25, 0.5, 0.2, 1])

/** From the probabilities of the atom to the emptiness between planets, each size has its own weather. */
export const MOODS: Record<LandmarkId, Mood> = {
  atom: mood(["#070318", "#1b0b46", "#5a2bd8", "#c3b0ff", "#52c8ff", "#a88cff"], [0.03, 0.8, 2.4, 0.5, 0.5, 0.35, 1, 0.5, 0.35, 1.05]),
  dna: mood(["#030a1c", "#072a4a", "#1583c9", "#d9ecff", "#46d4ff", "#8fdcff"], [0.032, 1.5, 3.2, 0.5, 0.6, 0.15, 0.9, 0.6, 0.6, 1.05]),
  virus: mood(["#12030a", "#4a0a1e", "#c22348", "#ffe0d2", "#ff5d7c", "#ff9a92"], [0.034, 1.7, 3.6, 0.45, 0.5, 0.05, 0.9, 0.8, 1.6, 1.05]),
  bacterium: mood(["#02120d", "#0b3d2c", "#3fae62", "#eaffd8", "#8cffb0", "#d6ffb4"], [0.034, 1.4, 3, 0.55, 0.5, 0, 1, 1.1, 2.6, 1.05]),
  hair: mood(["#150a04", "#4a2409", "#d98a2c", "#ffe6c2", "#ffab4d", "#ffd79a"], [0.032, 1.9, 4, 0.4, 0.5, 0, 0.8, 0.9, 2.2, 1]),
  sand: mood(["#140b06", "#50290f", "#e09a4a", "#fff0d8", "#ffbc6b", "#ffe0ac"], [0.03, 1.9, 4, 0.4, 0.9, 0.05, 0.8, 0.8, 1.8, 1]),
  ant: mood(["#0b1006", "#2c3a12", "#94a83a", "#fff6d6", "#e9ff9c", "#f2ffb8"], [0.03, 2, 4.2, 0.4, 0.9, 0.08, 0.7, 0.7, 1.8, 1]),
  coin: mood(["#0a0b10", "#26221c", "#8a7040", "#fff3dc", "#ffd48a", "#ffe9bd"], [0.026, 1.8, 3.6, 0.35, 1.25, 0.15, 0.5, 0.5, 1.4, 1]),
  guitar: mood(["#0c0709", "#3a1d12", "#b0592a", "#ffdcb0", "#ff9d5c", "#ffd2a0"], [0.026, 2, 3.6, 0.35, 0.9, 0.2, 0.5, 0.45, 1.2, 1]),
  bus: mood(["#050a1a", "#152748", "#3f6fc4", "#c4d8ff", "#ffb46a", "#ffd9a8"], [0.028, 1.3, 2.8, 0.4, 0.9, 0.5, 0.5, 0.4, 1, 1.05]),
  tower: mood(["#040817", "#14213f", "#4060a8", "#b9ccff", "#ffa860", "#ffd0a0"], [0.024, 1.4, 3.2, 0.35, 0.8, 0.8, 0.4, 0.35, 0.8, 1.05]),
  paris: mood(["#03050f", "#101a34", "#32508f", "#a9c0ff", "#ff9c52", "#ffc68c"], [0.017, 1.1, 1.8, 0.35, 0.6, 1, 0.25, 0.3, 0.5, 1.05]),
  france: mood(["#02030a", "#080f22", "#1d3a78", "#b6ccff", "#6f9dff", "#bcd0ff"], [0.0085, 1.5, 2.4, 0.3, 0.5, 1.1, 0.14, 0.25, 0.3, 1.1]),
  earth: mood(["#010208", "#040814", "#15295c", "#fff6ea", "#8ab4ff", "#c8d8ff"], [0.0022, 2.6, 1.2, 0.12, 0.4, 1.3, 0.1, 0.22, 0.2, 1.05]),
  moon: mood(["#010206", "#03050d", "#1b2140", "#fff8ee", "#9fb6ff", "#dfe6ff"], [0.0011, 3, 0.8, 0.08, 0.4, 1.4, 0.1, 0.22, 0.2, 1.05]),
  sun: mood(["#050204", "#100604", "#5a2208", "#ffdfb4", "#ff9a48", "#ffc890"], [0.0006, 1.6, 1.6, 0.12, 0.5, 1.1, 0.16, 0.25, 0.3, 1]),
}

const COLORS = ["sky", "haze", "veil", "key", "rim", "dust"] as const
const LEVELS = ["density", "keyPower", "rimPower", "ambient", "gloss", "stars", "grains", "grain", "blur", "exposure"] as const

/** Things give their light a little before they are crossed. */
const STATIONS = LANDMARKS.map(({ id, size }) => ({ at: Math.log10(size) - 0.3, mood: MOODS[id] }))

export const blankMood = (): Mood => mood(["#000000", "#000000", "#000000", "#000000", "#000000", "#000000"], new Array<number>(10).fill(0))

function blend(target: Mood, from: Mood, to: Mood, amount: number): void {
  for (const name of COLORS) target[name].lerpColors(from[name], to[name], amount)
  // Haze goes over several sizes: its thickness is eased in proportions.
  for (const name of LEVELS) target[name] = name === "density" ? from[name] ** (1 - amount) * to[name] ** amount : lerp(from[name], to[name], amount)
}

/** The weather after so many metres. `launch` goes from the night to where the way begins. */
export function readMood(target: Mood, distance: number, launch: number): Mood {
  const exponent = Math.log10(Math.max(1e-13, distance))
  const next = STATIONS.findIndex(({ at }) => at > exponent)
  if (next === 0) blend(target, STATIONS[0].mood, STATIONS[0].mood, 0)
  else if (next < 0) blend(target, STATIONS.at(-1)!.mood, STATIONS.at(-1)!.mood, 0)
  else {
    const [before, after] = [STATIONS[next - 1], STATIONS[next]]
    blend(target, before.mood, after.mood, smoothstep(0, 1, (exponent - before.at) / (after.at - before.at)))
  }
  if (launch < 1) blend(target, SPACE, copy(target), clamp(launch, 0, 1))
  return target
}

const spare = blankMood()
function copy(source: Mood): Mood {
  for (const name of COLORS) spare[name].copy(source[name])
  for (const name of LEVELS) spare[name] = source[name]
  return spare
}
