import { clamp, lerp, TAU } from "../../shared/math.ts"
import { type Similarity, similarity } from "./similarity.ts"
import { type Point, strokeLength } from "./stroke.ts"

/**
 * The stroke and its reflection make a petal, petals make a flower, and every flower carries smaller
 * copies of itself: one in its heart, one at the tip of each petal, one bud between two petals.
 */
export interface Flower {
  /** Half of a petal, from the heart (0, 0) to the tip (1, 0). */
  outline: Point[]
  petals: number
  /** Scale of the copies found in the heart, at the tips and in the buds. */
  heart: number
  tip: number
  bud: number
  /** Distance of the buds from the heart. */
  budReach: number
  /** Radius of the disc that contains the flower and all its descendants. */
  radius: number
  dimension: number
  shape: "line" | "loop" | "curve"
}

/** Children are numbered: 0 is the heart, then the tips, then the buds. */
export const HEART = 0

/** Solves sum(scale^d) = 1, the similarity dimension of the set. */
export function similarityDimension(scales: number[]): number {
  let low = 0
  let high = 6
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2
    const sum = scales.reduce((total, scale) => total + scale ** middle, 0)
    if (sum > 1) low = middle
    else high = middle
  }
  return low
}

/** Rounds the corners left by the sampling of the hand, without moving the two ends. */
function soften(points: Point[], passes = 3): Point[] {
  let current = points
  for (let pass = 0; pass < passes; pass++) {
    const next = [current[0]]
    for (let i = 1; i < current.length; i++) {
      const from = current[i - 1]
      const to = current[i]
      next.push({ x: lerp(from.x, to.x, 0.25), y: lerp(from.y, to.y, 0.25) }, { x: lerp(from.x, to.x, 0.75), y: lerp(from.y, to.y, 0.75) })
    }
    next.push(current[current.length - 1])
    current = next
  }
  return current
}

export function createFlower(stroke: Point[]): Flower {
  const length = strokeLength(stroke)
  const end = stroke[stroke.length - 1]
  const belly = Math.max(...stroke.map((point) => Math.abs(point.y)))
  const shape = length < 1.03 ? "line" : Math.hypot(end.x, end.y) < 0.3 ? "loop" : "curve"
  // A petal needs a little flesh, even when the hand was perfectly straight.
  const flesh = clamp(0.15 - belly, 0, 0.15)
  const outline = soften(stroke, 2).map(({ x, y }) => ({ x, y: Math.abs(y) < 1e-9 && flesh === 0 ? 0 : y + flesh * Math.sin(Math.PI * clamp(x, 0, 1)) * (y < 0 ? -1 : 1) }))

  // Wide petals leave room for few of them, narrow ones for many.
  let halfAngle = 0
  for (const { x, y } of outline) if (Math.hypot(x, y) > 0.42) halfAngle = Math.max(halfAngle, Math.atan2(Math.abs(y), Math.abs(x)))
  const petals = clamp(Math.round((1.08 * Math.PI) / Math.max(0.2, halfAngle)), 5, 9)

  // Copies at the tips are as large as they can be without touching. Nervous strokes get fuller flowers.
  const nerve = clamp((length - 1) / 1.6, 0, 1)
  const room = Math.sin(Math.PI / petals) * (0.74 + nerve * 0.18)
  const tip = room / (1 + room)
  const radius = 1 / (1 - tip)
  const heart = Math.min(0.3 + nerve * 0.06, (0.94 * (1 - room)) / radius)
  let budReach = 1
  let budRoom = 0
  for (let reach = 0.5; reach < radius; reach += 0.005) {
    const gap = Math.sqrt(1 + reach * reach - 2 * reach * Math.cos(Math.PI / petals)) - room
    const free = Math.min(gap, radius - reach, reach - heart * radius, reach * Math.sin(Math.PI / petals)) * 0.96
    if (free > budRoom) {
      budRoom = free
      budReach = reach
    }
  }
  const bud = budRoom / radius
  const scales = [heart, ...Array.from({ length: petals }, () => tip), ...Array.from({ length: petals }, () => bud)]
  return { outline, petals, heart, tip, bud, budReach, radius, dimension: similarityDimension(scales), shape }
}

export function childCount(flower: Flower): number {
  return 1 + flower.petals * 2
}

export function childScale(flower: Flower, child: number): number {
  if (child === HEART) return flower.heart
  return child <= flower.petals ? flower.tip : flower.bud
}

/** Placement of a copy inside its parent. The shader computes the same thing the other way round. */
export function childFrame(flower: Flower, child: number): Similarity {
  const sector = TAU / flower.petals
  if (child === HEART) return similarity(flower.heart, sector / 2, 0, 0)
  if (child <= flower.petals) {
    const angle = (child - 1) * sector
    return similarity(flower.tip, angle, Math.cos(angle), Math.sin(angle))
  }
  const angle = (child - flower.petals - 0.5) * sector
  return similarity(flower.bud, angle, Math.cos(angle) * flower.budReach, Math.sin(angle) * flower.budReach)
}

export const FIELD = { width: 384, height: 256, left: -0.35, right: 1.15, top: 1 }

/**
 * Distance from every point to the edge of the petal, negative inside, with its direction.
 * Only the upper half is stored: the petal is its own reflection.
 */
export function createPetalField(outline: Point[]): Float32Array {
  const { width, height, left, right, top } = FIELD
  const field = new Float32Array(width * height * 4)
  const edges: [number, number, number, number][] = []
  for (let i = 1; i < outline.length; i++) {
    const from = outline[i - 1]
    const to = outline[i]
    edges.push([from.x, from.y, to.x, to.y], [from.x, -from.y, to.x, -to.y])
  }
  const last = outline[outline.length - 1]
  const closing: [number, number, number, number] = [last.x, last.y, last.x, -last.y]
  for (let row = 0; row < height; row++) {
    const y = ((row + 0.5) / height) * top
    for (let column = 0; column < width; column++) {
      const x = left + ((column + 0.5) / width) * (right - left)
      let nearest = Infinity
      let awayX = 0
      let awayY = 0
      let isInside = false
      for (const [ax, ay, bx, by] of edges) {
        const ex = bx - ax
        const ey = by - ay
        const amount = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1), 0, 1)
        const dx = x - ax - ex * amount
        const dy = y - ay - ey * amount
        const square = dx * dx + dy * dy
        if (square < nearest) {
          nearest = square
          awayX = dx
          awayY = dy
        }
        if (ay > y !== by > y && x < ax + ((y - ay) * ex) / ey) isInside = !isInside
      }
      const [ax, ay, , by] = closing
      if (ay > y !== by > y && x < ax) isInside = !isInside
      const distance = Math.sqrt(nearest)
      const sign = isInside ? -1 : 1
      const at = (row * width + column) * 4
      field[at] = distance * sign
      field[at + 1] = clamp(x, 0, 1)
      field[at + 2] = distance ? (awayX / distance) * sign : 0
      field[at + 3] = distance ? (awayY / distance) * sign : 0
    }
  }
  softenDirections(field)
  return field
}

/** The direction to the edge flips along the spine of the petal: blurring it hides the steps of the grid. */
function softenDirections(field: Float32Array): void {
  const { width, height } = FIELD
  const line = new Float32Array(Math.max(width, height))
  const blur = (start: number, step: number, count: number) => {
    const reach = 5
    let sum = 0
    const at = (i: number) => field[start + clamp(i, 0, count - 1) * step]
    for (let i = -reach; i <= reach; i++) sum += at(i)
    for (let i = 0; i < count; i++) {
      line[i] = sum / (reach * 2 + 1)
      sum += at(i + reach + 1) - at(i - reach)
    }
    for (let i = 0; i < count; i++) field[start + i * step] = line[i]
  }
  for (const channel of [2, 3]) {
    for (let pass = 0; pass < 2; pass++) {
      for (let row = 0; row < height; row++) blur(row * width * 4 + channel, 4, width)
      for (let column = 0; column < width; column++) blur(column * 4 + channel, width * 4, height)
    }
  }
}
