import { clamp } from "../../shared/math.ts"

export interface Point {
  x: number
  y: number
}

const SAMPLES = 28
const RANGE = 1.05

export function strokeLength(points: Point[]): number {
  let length = 0
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  return length
}

/** Spreads `count` points evenly along the stroke. */
export function resample(points: Point[], count = SAMPLES): Point[] {
  const step = strokeLength(points) / (count - 1)
  const result: Point[] = [{ ...points[0] }]
  let travelled = 0
  let next = step
  for (let i = 1; i < points.length && result.length < count - 1; i++) {
    const from = points[i - 1]
    const to = points[i]
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    while (length > 0 && next <= travelled + length && result.length < count - 1) {
      const amount = (next - travelled) / length
      result.push({ x: from.x + (to.x - from.x) * amount, y: from.y + (to.y - from.y) * amount })
      next += step
    }
    travelled += length
  }
  while (result.length < count) result.push({ ...points[points.length - 1] })
  return result
}

/** Moves the stroke so that it starts at the origin, points to the right and has a reach of 1. */
export function normalize(points: Point[]): Point[] {
  const [start] = points
  let reach = 0
  let farthest = points[points.length - 1]
  for (const point of points) {
    const distance = Math.hypot(point.x - start.x, point.y - start.y)
    if (distance > reach) {
      reach = distance
      farthest = point
    }
  }
  const angle = Math.atan2(farthest.y - start.y, farthest.x - start.x)
  const cos = Math.cos(-angle) / (reach || 1)
  const sin = Math.sin(-angle) / (reach || 1)
  return points.map((point) => {
    const x = point.x - start.x
    const y = point.y - start.y
    return { x: x * cos - y * sin, y: x * sin + y * cos }
  })
}

const DIGITS = 36 ** 2 - 1

/** Packs a normalized stroke into a short text that fits in an address. */
export function encodeStroke(points: Point[]): string {
  const pack = (value: number) =>
    Math.round(((clamp(value, -RANGE, RANGE) + RANGE) / (2 * RANGE)) * DIGITS)
      .toString(36)
      .padStart(2, "0")
  return points.map((point) => pack(point.x) + pack(point.y)).join("")
}

export function decodeStroke(text: string): Point[] | null {
  if (!/^[0-9a-z]+$/.test(text) || text.length !== SAMPLES * 4) return null
  const unpack = (start: number) => (parseInt(text.slice(start, start + 2), 36) / DIGITS) * 2 * RANGE - RANGE
  const points = Array.from({ length: SAMPLES }, (_, i) => ({ x: unpack(i * 4), y: unpack(i * 4 + 2) }))
  return strokeLength(points) > 0.5 ? points : null
}
