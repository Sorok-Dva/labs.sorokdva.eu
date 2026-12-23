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

/** From the probabilities of the atom to the grass of an ant, each size has its own weather. */
const MOODS: Partial<Record<LandmarkId, Mood>> = {
  atom: mood(["#070318", "#1b0b46", "#5a2bd8", "#c3b0ff", "#52c8ff", "#a88cff"], [0.03, 0.8, 2.4, 0.5, 0.5, 0.35, 1, 0.5, 0.35, 1.05]),
  dna: mood(["#030a1c", "#072a4a", "#1583c9", "#d9ecff", "#46d4ff", "#8fdcff"], [0.032, 1.5, 3.2, 0.5, 0.6, 0.15, 0.9, 0.6, 0.6, 1.05]),
  virus: mood(["#12030a", "#4a0a1e", "#c22348", "#ffe0d2", "#ff5d7c", "#ff9a92"], [0.034, 1.7, 3.6, 0.45, 0.5, 0.05, 0.9, 0.8, 1.6, 1.05]),
  bacterium: mood(["#02120d", "#0b3d2c", "#3fae62", "#eaffd8", "#8cffb0", "#d6ffb4"], [0.034, 1.4, 3, 0.55, 0.5, 0, 1, 1.1, 2.6, 1.05]),
  hair: mood(["#150a04", "#4a2409", "#d98a2c", "#ffe6c2", "#ffab4d", "#ffd79a"], [0.032, 1.9, 4, 0.4, 0.5, 0, 0.8, 0.9, 2.2, 1]),
  sand: mood(["#140b06", "#50290f", "#e09a4a", "#fff0d8", "#ffbc6b", "#ffe0ac"], [0.03, 1.9, 4, 0.4, 0.9, 0.05, 0.8, 0.8, 1.8, 1]),
  ant: mood(["#0b1006", "#2c3a12", "#94a83a", "#fff6d6", "#e9ff9c", "#f2ffb8"], [0.03, 2, 4.2, 0.4, 0.9, 0.08, 0.7, 0.7, 1.8, 1]),
}

const COLORS = ["sky", "haze", "veil", "key", "rim", "dust"] as const
const LEVELS = ["density", "keyPower", "rimPower", "ambient", "gloss", "stars", "grains", "grain", "blur", "exposure"] as const

/** Things give their light a little before they are crossed. */
const STATIONS = LANDMARKS.flatMap(({ id, size }) => (MOODS[id] ? [{ at: Math.log10(size) - 0.3, mood: MOODS[id] }] : []))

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

/** What lights the device once it is among things of their own size. */
export interface Shine {
  key: THREE.Color
  rim: THREE.Color
  /** From above and from below. */
  over: THREE.Color
  under: THREE.Color
  keyPower: number
  rimPower: number
  ambient: number
  gloss: number
  exposure: number
}

const shine = ([key, rim, over, under]: [Hex, Hex, Hex, Hex], [keyPower, rimPower, ambient, gloss, exposure]: number[]): Shine => ({ key: new THREE.Color(key), rim: new THREE.Color(rim), over: new THREE.Color(over), under: new THREE.Color(under), keyPower, rimPower, ambient, gloss, exposure })

/** By order of magnitude: the street and its lamps, the night over the town, the Sun, then stars, then nothing much. */
const SHINES: readonly (readonly [at: number, shine: Shine])[] = [
  [-2.9, shine(["#ffd8a4", "#a9bcff", "#4a5478", "#3a2a1a"], [2.2, 3, 0.7, 0.5, 0.5])],
  [-2, shine(["#ffd8a4", "#a9bcff", "#4a5478", "#3a2a1a"], [2.2, 3, 0.7, 0.5, 0.5])],
  [-0.8, shine(["#ffd8a4", "#a9bcff", "#4a5478", "#3a2a1a"], [2.4, 3, 0.8, 0.6, 1])],
  [1.5, shine(["#ffd0a0", "#a9bcff", "#46527a", "#5a3a1c"], [2, 3, 0.9, 0.6, 1])],
  [3, shine(["#c8d4ff", "#ffb074", "#3a4672", "#7a4218"], [1.7, 2.2, 0.9, 0.6, 1])],
  [4.7, shine(["#ffd9b4", "#8fb4ff", "#2c3a66", "#5a3818"], [2.2, 2, 0.6, 0.6, 1])],
  [6, shine(["#ffe9d0", "#7fb0ff", "#141c30", "#28508c"], [3.2, 2, 0.9, 0.7, 1])],
  [8, shine(["#fff4e6", "#7fa0ff", "#10131c", "#16233c"], [3.4, 1.2, 0.5, 0.7, 1])],
  [13, shine(["#fff4e6", "#7f98ff", "#10131c", "#0c0e16"], [2.6, 1.4, 0.5, 0.6, 1])],
  [17, shine(["#cddcff", "#ffb8a0", "#1a2034", "#22141c"], [1.2, 1.6, 0.7, 0.5, 1])],
  [19.5, shine(["#ffdcb4", "#8fb0ff", "#1c2238", "#2a1e16"], [1.2, 1.8, 0.8, 0.5, 1])],
  [23, shine(["#d4dcff", "#a08cff", "#1a1c34", "#181424"], [0.9, 1.6, 0.7, 0.45, 1])],
]
/** On the way back to the beginning, all the light comes from the first one. */
const DAWN: readonly (readonly [at: number, shine: Shine])[] = [
  [0, SHINES.at(-1)![1]],
  [2.4, shine(["#8c9cff", "#6070c0", "#0a0a12", "#0a0a12"], [0.35, 0.8, 0.4, 0.3, 1])],
  [4, shine(["#ffb070", "#ff8a48", "#8a3c14", "#6a2c10"], [1.6, 2.2, 1.4, 0.4, 1])],
  [5.5, shine(["#ffe2b8", "#ffc98c", "#b07a48", "#8a5a34"], [2, 2.4, 1.8, 0.4, 1])],
  [7, shine(["#e8eeff", "#dfe6ff", "#8890b4", "#70789c"], [2, 2.4, 1.8, 0.4, 1])],
  [9, shine(["#f2f0ff", "#c8d0ff", "#1c1c28", "#14141c"], [1.6, 2.4, 0.6, 0.4, 1])],
]

const lit = shine(["#000000", "#000000", "#000000", "#000000"], [0, 0, 0, 0, 0])
export function readShine(exponent: number, rewind: number): Shine {
  const [table, at] = rewind > 0 ? [DAWN, rewind] : [SHINES, exponent]
  const found = table.findIndex(([x]) => x > at)
  const next = found < 0 ? table.length - 1 : Math.max(1, found)
  const [[x0, a], [x1, b]] = [table[next - 1], table[next]]
  const amount = smoothstep(x0, x1, at)
  for (const name of ["key", "rim", "over", "under"] as const) lit[name].lerpColors(a[name], b[name], amount)
  for (const name of ["keyPower", "rimPower", "ambient", "gloss", "exposure"] as const) lit[name] = lerp(a[name], b[name], amount)
  return lit
}
