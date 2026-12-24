import { clamp, lerp } from "../../shared/math.ts"
import { SQUARE, type Thing } from "./square.ts"
import { RADIANS } from "./view.ts"

/** One line of the typewriter: a word, and under it what is noted about it. */
export const CELL = { width: 680, height: 144, word: 58, note: 27 }
/** Width of what is typed, in heights of a cell. */
export const widthOf = (text: string, size: number): number => Math.min(CELL.width - 16, text.length * size * 0.6) / CELL.height

/** Half-opening of the eye once it is up there, and how steeply it looks down, in degrees. */
export const LENS = 17
export const SLOPE = 56

/** Share of the picture kept free on each side. */
export interface Margins {
  top: number
  bottom: number
  left: number
  right: number
}

/** Something that stands on the ground: to the right of whoever sits, further up the picture, and how tall it is. */
export interface Post {
  x: number
  y: number
  tall: number
}

/** How far the eye goes up, and how much the picture slides, for everything to stand in the free part of it. */
export interface Framing {
  distance: number
  shiftX: number
  shiftY: number
  aspect: number
  margins: Margins
}

const [SIN, COS, OPEN] = [Math.sin(SLOPE * RADIANS), Math.cos(SLOPE * RADIANS), Math.tan(LENS * RADIANS)]

/** Where a post ends up in the picture, from -1 to 1 both ways, before it slides. */
function look({ x, y, tall }: Post, distance: number, aspect: number): [number, number] {
  const depth = distance + y * COS - tall * SIN
  return [x / (depth * OPEN * aspect), (y * SIN + tall * COS) / (depth * OPEN)]
}

export function frameSquare(posts: readonly Post[], aspect: number, margins: Margins): Framing {
  const room = [2 * (1 - margins.left - margins.right), 2 * (1 - margins.top - margins.bottom)]
  const around = (distance: number): [number, number, number, number] => {
    const seen = posts.map((post) => look(post, distance, aspect))
    const [xs, ys] = [seen.map(([x]) => x), seen.map(([, y]) => y)]
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  }
  let [low, high] = [60, 800]
  for (let i = 0; i < 24; i++) {
    const distance = (low + high) / 2
    const [left, right, bottom, top] = around(distance)
    if (right - left > room[0] || top - bottom > room[1]) low = distance
    else high = distance
  }
  const [left, right, bottom, top] = around(high)
  return { distance: high, aspect, margins, shiftX: margins.left - margins.right - (left + right) / 2, shiftY: margins.bottom - margins.top - (bottom + top) / 2 }
}

/** What the free part of the picture shows of the ground. */
export interface Room {
  bottom: number
  top: number
  /** Metres per point of the picture, for a picture one unit high, at a given height of it. */
  scale(y: number): number
  left(y: number): number
  right(y: number): number
}

export function roomOf({ distance, shiftX, shiftY, aspect, margins }: Framing): Room {
  const along = (seen: number): number => {
    const rise = (seen - shiftY) * OPEN
    return (rise * distance) / (SIN - rise * COS)
  }
  const across = (seen: number) => (y: number) => (seen - shiftX) * OPEN * aspect * (distance + y * COS)
  return {
    bottom: along(2 * margins.bottom - 1),
    top: along(1 - 2 * margins.top),
    scale: (y) => 2 * OPEN * (distance + y * COS),
    left: across(2 * margins.left - 1),
    right: across(1 - 2 * margins.right),
  }
}

/** A word lying on the ground: where it would like to be, and half of what it takes up. */
export interface Label {
  x: number
  y: number
  halfWidth: number
  halfHeight: number
}

const ROUNDS = 420
/** Nobody waits longer than this for the last two words. */
const PATIENCE = 2400

/** Pushes words apart until none touches another, none covers what is fixed, and none leaves the room. */
export function spread(labels: readonly Label[], fixed: readonly Label[], room: Room): { x: number; y: number }[] {
  const spots = labels.map(({ x, y }) => ({ x, y }))
  let isCrowded = true
  for (let round = 0; round < ROUNDS || (isCrowded && round < PATIENCE); round++) {
    isCrowded = false
    // At first everybody pulls towards their own place. In the end, only what touches still moves.
    const pull = 0.12 * Math.max(0, 1 - round / (ROUNDS * 0.6))
    // Between two edges, sideways is not a way out. In a full column, upwards is not one either: they take turns.
    const isUpwards = round > ROUNDS * 0.75 && round % 40 < 34
    const isSideways = round > ROUNDS && !isUpwards
    spots.forEach((spot, i) => {
      spot.x += (labels[i].x - spot.x) * pull
      spot.y += (labels[i].y - spot.y) * pull
    })
    for (let i = 0; i < labels.length; i++) {
      const [a, one] = [spots[i], labels[i]]
      for (let j = i + 1; j < labels.length + fixed.length; j++) {
        const isFixed = j >= labels.length
        const other = isFixed ? fixed[j - labels.length] : labels[j]
        const b = isFixed ? other : spots[j]
        const overX = one.halfWidth + other.halfWidth - Math.abs(a.x - b.x)
        const overY = one.halfHeight + other.halfHeight - Math.abs(a.y - b.y)
        if (overX <= 0 || overY <= 0) continue
        if (Math.min(overX, overY) > one.halfHeight * 0.05) isCrowded = true
        const share = isFixed ? 1 : 0.5
        if (isUpwards || (overY < overX && !isSideways)) {
          const push = (a.y >= b.y ? overY : -overY) * share * 1.02
          a.y += push
          if (!isFixed) b.y -= push
        } else {
          const push = (a.x >= b.x ? overX : -overX) * share * 1.02
          a.x += push
          if (!isFixed) b.x -= push
        }
      }
    }
    spots.forEach((spot, i) => {
      const { halfWidth, halfHeight } = labels[i]
      spot.y = Math.min(room.top - halfHeight, Math.max(room.bottom + halfHeight, spot.y))
      spot.x = Math.min(room.right(spot.y) - halfWidth, Math.max(room.left(spot.y) + halfWidth, spot.x))
    })
  }
  return spots
}

/** When there really is no room left, the smallest words give way. */
export function leaveOut(words: readonly Label[]): Set<number> {
  const out = new Set<number>()
  words.forEach((a, i) => {
    for (let j = i + 1; j < words.length; j++) {
      const b = words[j]
      const over = Math.min(a.halfWidth + b.halfWidth - Math.abs(a.x - b.x), a.halfHeight + b.halfHeight - Math.abs(a.y - b.y))
      if (over > Math.min(a.halfHeight, b.halfHeight) * 0.1 && !out.has(i) && !out.has(j)) out.add(a.halfHeight < b.halfHeight ? i : j)
    }
  })
  return out
}

/** Radius of the sheet of paper, in metres. */
export const SHEET = 58

/**
 * The sheet lies on a table, whose edge must not run through a sentence.
 * It gets larger towards the corners where sentences stand, and stays where it was on the other side.
 */
export function sheetUnder({ distance, shiftX, shiftY, aspect, margins }: Framing): { x: number; y: number; radius: number } {
  const isBeside = margins.left > margins.bottom
  const corners = (isBeside ? [-1] : [-1, 1]).map((x) => {
    const rise = (-1 - shiftY) * OPEN
    const y = (rise * distance) / (SIN - rise * COS)
    return { x: (x - shiftX) * OPEN * aspect * (distance + y * COS), y }
  })
  const [x, y] = [corners.reduce((sum, corner) => sum + corner.x, 0), corners.reduce((sum, corner) => sum + corner.y, 0)]
  const length = Math.hypot(x, y)
  const inside = SHEET - 2
  const growths = corners.map((corner) => (corner.x ** 2 + corner.y ** 2 - inside ** 2) / (2 * (inside + (corner.x * x + corner.y * y) / length)))
  const growth = Math.max(0, ...growths)
  return { x: (x / length) * growth, y: (y / length) * growth, radius: SHEET + growth }
}

/** Further than this from the stool, there is room for remarks, even seen from above. */
const ROOMY = 18
/** The sky and the hills are out of the picture. What is written about them is not. */
const EDGE = 27

/** Seen from above, things are to the right or to the left, and up or down the picture. */
function lay({ at }: Thing, azimuth: number, far: number, aside = 0): { x: number; y: number } {
  const angle = (at - azimuth) * RADIANS
  return { x: Math.sin(angle) * far + Math.cos(angle) * aside, y: Math.cos(angle) * far - Math.sin(angle) * aside }
}

export interface Placed extends Label {
  /** Height of its line on the ground, in metres. */
  size: number
  hasNote: boolean
  /** There was no room for it. */
  isLeftOut: boolean
  /** Things that stand behind this word: once they are drawn, it can no longer be read. */
  behind: number[]
}

export interface Plan {
  framing: Framing
  words: Placed[]
}

/** Finds a height from which every house can be seen, wherever one looks, and a place for each word. */
export function planSquare(width: number, height: number, margins: Margins, azimuth: number, language: 0 | 1, isPostcard = false): Plan {
  const houses = SQUARE.filter(({ far, up }) => !up && far < 40)
  const posts = houses.flatMap((thing) => [-1, 1].flatMap((side) => [0, thing.tall ?? (thing.far > ROOMY ? 9 : 0)].map((tall): Post => ({ ...lay(thing, azimuth, thing.far, side * thing.half), tall }))))
  const framing = frameSquare(posts, width / height, margins)
  const room = roomOf(framing)
  // A postcard is looked at from further away: larger words, and no remarks.
  const large = isPostcard ? Math.min(width, height) * 0.034 : clamp(width * 0.0155, 13, 23)
  const labels = SQUARE.map((thing) => {
    const spot = lay(thing, azimuth, Math.min(thing.far, EDGE))
    const letters = Math.max(10, large * lerp(0.66, 1, clamp((thing.far - 4) / 14, 0, 1)))
    const size = ((letters * CELL.height) / CELL.word) * (room.scale(spot.y) / height)
    const hasNote = Boolean(thing.note) && thing.far > ROOMY && large > 15 && !isPostcard
    const wide = Math.max(widthOf(thing.word[language], CELL.word), hasNote ? widthOf(thing.note![language], CELL.note) : 0)
    return { ...spot, halfWidth: (wide / 2 + 0.17) * size, halfHeight: size * (hasNote ? 0.46 : 0.27), size, hasNote }
  })
  const somebody = { x: 0, y: 1.2, halfWidth: 1.7, halfHeight: 2.6 }
  const spots = spread(labels, [somebody], room)
  const walls = SQUARE.map((thing) => {
    const [across, along] = [Math.cos((thing.at - azimuth) * RADIANS), Math.sin((thing.at - azimuth) * RADIANS)].map((share) => Math.abs(share) * thing.half)
    const { x, y } = lay(thing, azimuth, thing.far)
    // What stands up covers the ground behind it.
    const shade = ((thing.tall ?? thing.half * 2.2) * COS) / SIN
    return { x, y: y + shade / 2, halfWidth: across, halfHeight: along + shade / 2 }
  })
  const out = leaveOut(labels.map((label, i) => ({ ...label, ...spots[i] })))
  const words = labels.map((label, i): Placed => {
    const word = { ...label, ...spots[i], isLeftOut: out.has(i) }
    const isBehind = (wall: Label, j: number): boolean => j !== i && !SQUARE[j].up && Math.abs(wall.x - word.x) < wall.halfWidth + word.halfWidth * 0.9 && Math.abs(wall.y - word.y) < wall.halfHeight + word.halfHeight * 0.8
    return { ...word, behind: walls.flatMap((wall, j) => (isBehind(wall, j) ? [j] : [])) }
  })
  return { framing, words }
}
