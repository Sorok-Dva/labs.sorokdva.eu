import { createRandom, pick } from "../../../shared/random.ts"
import type { Print } from "./battle-looks.ts"
import { follow } from "./songs.ts"

/** The music under the words: 146 beats a minute, and the first one falls here. Measured on the track without the voice. */
const [BEAT, FIRST] = [60 / 146, 0.72]
/** Beats gone by, with what is left of the last one after the comma. */
export const beatAt = (time: number): number => (time - FIRST) / BEAT

type Steps = [at: number, value: number][]
/** What the crowd does, as seen on the video and heard on the track without the voice. */
const MOODS = {
  /** Arms in the air. */
  up: [[33.4, 0], [34.2, 0.24], [37.6, 0.24], [38.6, 0], [110.4, 0], [112, 0.22], [116.6, 0.2], [117.6, 0], [125.4, 0], [127.2, 0.86], [136, 0.9], [138.4, 0.3], [140.4, 0], [161.4, 0], [165.8, 0.7], [172, 0.95], [178.8, 0.85], [182, 0.42], [187.4, 0.46], [189.2, 1], [193.6, 0.8], [195, 0.3], [197, 0.45], [200, 0.8], [207, 0.75], [212, 0.4]],
  /** A line that hurts: hands on mouths, faces that turn to each other. */
  shock: [[10, 0], [10.7, 0.54], [13.2, 0.36], [14.6, 0], [57, 0], [57.8, 0.36], [60.2, 0.32], [61.6, 0], [66.2, 0], [66.8, 0.4], [68.6, 0.22], [69.8, 0], [86, 0], [86.7, 0.5], [89, 0.29], [90.6, 0], [99.2, 0], [100, 0.4], [102.4, 0.22], [103.6, 0], [117, 0], [117.6, 0.43], [119.8, 0.29], [121, 0.14], [122.6, 0.81], [125.6, 0.54], [127, 0], [141.8, 0], [142.5, 0.58], [145, 0.29], [146.4, 0], [156.6, 0], [157.4, 0.36], [160.4, 0.29], [161.6, 0], [195.4, 0], [196.2, 0.29], [198, 0]],
  clap: [[0, 0.5], [3.6, 0.35], [5.4, 0], [188.2, 0], [190, 0.55], [196.4, 0.4], [199, 0.1], [202, 0.5], [208, 0.4], [213, 0.2]],
  /** Mouths open. */
  shout: [[0, 0.3], [4, 0], [10.4, 0], [11, 0.4], [13, 0], [57.2, 0], [58, 0.4], [60, 0], [86.2, 0], [87, 0.4], [89, 0], [122.4, 0], [123.2, 0.8], [130, 0.75], [137, 0.5], [139, 0], [142, 0], [142.6, 0.6], [144.6, 0], [164, 0], [166, 0.7], [179, 0.7], [182, 0.2], [188, 0.4], [189.4, 1], [195, 0.6], [198, 0.3], [202.2, 0.9], [207, 0.5], [211, 0]],
  /** How much the heads follow the beat. It rests with the drums. */
  nod: [[16, 0.2], [18, 1], [61.4, 1], [62.6, 0.25], [68.6, 0.25], [69.6, 1], [115.6, 1], [116.6, 0.2], [121, 0.2], [122, 1], [155.6, 1], [156.6, 0.25], [163, 0.25], [164, 1], [187, 1], [190, 0.3]],
} satisfies Record<string, Steps>
export type Mood = Record<keyof typeof MOODS, number>
export const moodAt = (time: number): Mood => Object.fromEntries(Object.entries(MOODS).map(([key, steps]) => [key, follow(time, steps)])) as Mood

/** Beams from the back, red ones, as often as on the video. */
const RED: Steps = [[21, 0], [22.6, 0.8], [27, 1], [35, 0.9], [43.4, 1], [45, 0], [70.6, 0], [72, 0.9], [73.6, 0], [80, 0], [81, 0.8], [83, 0], [98.8, 0], [100.4, 0.8], [108.6, 1], [110, 0], [125.8, 0], [127, 1], [139.6, 0.9], [141, 0], [163.6, 0], [165.4, 1], [172.4, 1], [174, 0.4], [189, 0.6], [191, 0]]
export const redAt = (time: number): number => follow(time, RED)
/** White flashes of the photographers. */
const FLASHES = [26.2, 63.8, 78.4, 93.3, 110.9, 152.3, 167.2, 170.4, 178, 198.4]
export const flashAt = (time: number): number => Math.max(0, ...FLASHES.map((at) => (time < at ? 0 : Math.exp(-(time - at) * 9))))

/** What arms do when nothing happens. */
export type Stance = "down" | "front" | "crossed" | "chin" | "phone" | "cheek" | "heart" | "pocket"
export interface Look {
  skin: string
  hair: string
  top: string
  legs: string
  print?: Print
}
export interface Guest extends Look {
  name: string
  model: string
  at: [x: number, z: number]
  /** How high their eyes are. */
  eyes: number
  stance: Stance
  /** How easily they move, and what they never do. */
  warmth: number
  isStill?: boolean
}

const [DARK, BLACK, WHITE] = ["#17171b", "#0c0c0f", "#dcdad6"]
/** The first rows, from left to right. Where they stand was worked out from how the camera moves around them. */
export const GUESTS: Guest[] = [
  { name: "leaning", model: "shaved", at: [-1.56, -0.5], eyes: 1.7, skin: "#d9a184", hair: "#6b4a30", top: BLACK, legs: DARK, stance: "crossed", warmth: 0.5 },
  { name: "cap", model: "cap1", at: [-1.34, -1.24], eyes: 1.63, skin: "#dda488", hair: "#4a3524", top: BLACK, legs: "#1d2027", print: "open", stance: "pocket", warmth: 0.8 },
  { name: "far cap", model: "cap2", at: [-1.24, -1.84], eyes: 1.65, skin: "#cf9678", hair: "#2a1d14", top: BLACK, legs: DARK, stance: "down", warmth: 0.45 },
  { name: "tall", model: "w1", at: [-1.92, -1.62], eyes: 1.55, skin: "#dcab91", hair: "#33231a", top: DARK, legs: BLACK, stance: "front", warmth: 0.6 },
  { name: "redhead", model: "red", at: [-0.76, -1.72], eyes: 1.49, skin: "#e6b8a0", hair: "#c2430f", top: "#cfcac4", legs: "#23252d", stance: "front", warmth: 0.85 },
  { name: "behind the redhead", model: "brown", at: [-0.62, -2.26], eyes: 1.57, skin: "#e0b098", hair: "#4b2f1d", top: "#2b2a2e", legs: DARK, stance: "down", warmth: 0.6 },
  { name: "shaved", model: "shaved", at: [-0.24, -2.0], eyes: 1.56, skin: "#d59c80", hair: "#3b2a1f", top: BLACK, legs: DARK, print: "crest", stance: "front", warmth: 0.4 },
  { name: "small one", model: "girl", at: [0.02, -2.46], eyes: 1.46, skin: "#e2b79f", hair: "#171114", top: DARK, legs: DARK, stance: "phone", warmth: 0.6 },
  { name: "host", model: "host", at: [0.34, -1.94], eyes: 1.66, skin: "#dcaa84", hair: "#0d0a0a", top: WHITE, legs: "#15161b", print: "lines", stance: "front", warmth: 0.9 },
  { name: "blonde", model: "blonde", at: [0.66, -2.4], eyes: 1.57, skin: "#e7bda6", hair: "#9c7a45", top: BLACK, legs: DARK, stance: "down", warmth: 0.6 },
  { name: "bob", model: "girl", at: [0.9, -2.0], eyes: 1.4, skin: "#e6b9a4", hair: "#7c1f0e", top: "#d5d3d0", legs: BLACK, print: "crest", stance: "down", warmth: 0.5 },
  { name: "iren", model: "iren", at: [1.05, -1.14], eyes: 1.51, skin: "#e3b7a3", hair: "#0b090b", top: "#0b0b0e", legs: BLACK, print: "chain", stance: "crossed", warmth: 0.3, isStill: true },
  { name: "curly", model: "curly", at: [1.3, -2.2], eyes: 1.67, skin: "#d7a185", hair: "#1d130d", top: "#23252b", legs: DARK, stance: "down", warmth: 0.6 },
  { name: "sunglasses", model: "shades", at: [1.36, -1.72], eyes: 1.67, skin: "#d59d7f", hair: "#120d0b", top: "#26262b", legs: BLACK, print: "stripes", stance: "crossed", warmth: 0.55 },
  { name: "stripes", model: "round", at: [1.86, -1.6], eyes: 1.55, skin: "#dda68b", hair: "#4e3a28", top: "#1e2126", legs: DARK, stance: "down", warmth: 0.6 },
  { name: "word", model: "pari", at: [1.62, -0.92], eyes: 1.57, skin: "#e3b498", hair: "#6d4020", top: "#1f2227", legs: "#17181d", print: "word", stance: "heart", warmth: 0.8 },
  { name: "dark hair", model: "brown", at: [2.34, -1.2], eyes: 1.53, skin: "#dba78c", hair: "#120c0c", top: "#d8c9c0", legs: BLACK, stance: "down", warmth: 0.6 },
  // The one who films, that only the crane sees
  { name: "operator", model: "cap1", at: [30, 30], eyes: 1.62, skin: "#c98f72", hair: "#17100c", top: "#08080a", legs: BLACK, stance: "phone", warmth: 0.1, isStill: true },
  { name: "fringe", model: "fringe", at: [2.12, -0.52], eyes: 1.6, skin: "#dfac92", hair: "#38241a", top: "#1b1d22", legs: DARK, stance: "down", warmth: 0.6 },
]

/** From the crane they stand closer to him, not twice in the same place: once for each time it flies over. */
export const FROM_ABOVE: Record<string, [x: number, z: number][]> = {
  "leaning": [[-2.19, -0.45], [-0.77, -0.32], [-1.26, -0.35]],
  "cap": [[-1.58, -1.20], [-0.75, -0.97], [-1.13, -1.31]],
  "far cap": [[-1.06, -1.59], [-0.78, -1.49], [-0.90, -1.72]],
  "tall": [[-2.13, -0.85], [-1.30, -0.69], [-1.70, -0.78]],
  "redhead": [[-0.13, -1.25], [-0.18, -1.41], [-0.36, -1.52]],
  "behind the redhead": [[0.11, -1.58], [-0.25, -1.81], [-0.42, -1.98]],
  "shaved": [[0.49, -1.48], [0.15, -1.85], [-0.01, -1.96]],
  "small one": [[0.63, -2.08], [0.34, -2.35], [0.07, -2.54]],
  "host": [[1.21, -1.36], [0.86, -1.74], [0.51, -1.97]],
  "blonde": [[1.26, -1.75], [0.70, -2.17], [0.43, -2.36]],
  "bob": [[1.62, -1.56], [1.13, -2.04], [1.01, -2.04]],
  "iren": [[1.53, -0.69], [1.31, -0.98], [1.16, -1.07]],
  "curly": [[1.92, -1.83], [1.73, -2.14], [1.41, -2.24]],
  "sunglasses": [[1.97, -1.34], [1.47, -1.84], [1.72, -1.63]],
  "stripes": [[2.47, -1.22], [2.23, -1.46], [2.12, -1.65]],
  "word": [[2.23, -0.54], [1.99, -0.78], [1.73, -0.96]],
  "dark hair": [[2.95, -0.82], [2.71, -1.06], [2.45, -1.24]],
  "fringe": [[2.73, -0.14], [2.49, -0.38], [2.23, -0.56]],
  "operator": [[0.62, 0.88], [0.93, 0.99], [0.61, 1.14]],
}

/** Two of them make room for the one who films over his shoulder. */
export const FROM_BEHIND: Record<string, [x: number, z: number]> = { leaning: [-2.5, -0.45], cap: [-2.35, -1.75] }

export interface Extra extends Look {
  model: string
  at: [x: number, z: number]
  scale: number
  yaw: number
  seed: number
}

const NEAR = ["cap1", "cap2", "shaved", "shades", "round", "curly", "fringe", "brown", "blonde", "girl", "curly", "fringe"]
const FAR = ["m1", "m2", "m3", "m4", "m5", "m6", "m1", "m4", "w1", "w2", "w3", "w1"]
const HAIRS = ["#0e0a09", "#17100c", "#2a1b12", "#3a2618", "#4c3320", "#6a4a2a", "#8a6a3c", "#5d1f10"]
const SKINS = ["#dca58a", "#d3977a", "#e2b39b", "#c98c6e", "#e6bba5"]
const TOPS = [BLACK, BLACK, BLACK, DARK, DARK, "#202228", "#1a2230", "#26221f", "#3a3b40", WHITE, "#b9b4aa", "#4a1d1b", "#25352f", "#5b5349"]

/** Where people can stand: everywhere, except in the ring and where somebody films. */
export function gather(count: number, eyes: readonly [x: number, z: number][], seed = 146): Extra[] {
  const random = createRandom(seed)
  const people: Extra[] = []
  const taken: [number, number][] = GUESTS.map(({ at }) => at)
  for (let tries = 0; tries < 60000 && people.length < count; tries++) {
    // The closest places are taken first.
    const far = 1.9 + Math.sqrt(tries / 60000) * 9.5
    const angle = random() * Math.PI * 2
    const spread = 1.7 + (far - 1.7) * Math.sqrt(random())
    const [x, z] = [0.15 + Math.cos(angle) * spread * 1.08, -0.7 + Math.sin(angle) * spread]
    if (z < -10.2 || z > 6 || Math.abs(x) > 8.6) continue
    // In front, people who work: a gap, then a few rows.
    if (z > -0.35 && Math.abs(x) < 2.2 && z < 2.7) continue
    if (z > 0.6 && z < 3.1 && x > -3.4 && x < 2.4) continue
    if (Math.hypot(x - 0.15, z + 0.75) < 1.85) continue
    const room = 0.36 + 0.022 * Math.hypot(x, z)
    if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < room)) continue
    if (eyes.some(([a, b]) => Math.hypot(a - x, b - z) < 0.85)) continue
    taken.push([x, z])
    const isNear = Math.hypot(x - 0.15, z + 0.75) < 3.1 && z < 0.4
    people.push({
      model: pick(random, isNear ? NEAR : FAR), at: [x, z], seed: random(),
      scale: 0.95 + random() * 0.1,
      yaw: Math.atan2(0.1 - x, -0.6 - z) + (random() - 0.5) * 0.35,
      skin: pick(random, SKINS), hair: pick(random, HAIRS), top: pick(random, TOPS), legs: pick(random, [BLACK, DARK, "#1c2230"]),
    })
  }
  return people
}
