export interface Point {
  x: number
  y: number
}

/** Shortest distance from a point to the segment going from `a` to `b`. */
export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const along = length ? Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)) : 0
  return Math.hypot(point.x - a.x - dx * along, point.y - a.y - dy * along)
}

export interface Passage {
  /** Whether the path went over the thing. */
  isOver: boolean
  /** Room left between the path and the edge of the thing, in widths of the thing. */
  room: number
}

/** How a path went past a round thing. Everything on the page has the same width, so that passages can be compared. */
export function measurePassage(path: readonly Point[], center: Point, radius: number): Passage {
  let nearest = path.length === 1 ? Math.hypot(path[0].x - center.x, path[0].y - center.y) : Infinity
  for (let i = 1; i < path.length; i++) nearest = Math.min(nearest, distanceToSegment(center, path[i - 1], path[i]))
  return { isOver: nearest < radius, room: Number.isFinite(nearest) ? Math.max(0, (nearest - radius) / (radius * 2)) : 0 }
}

/**
 * Lays a path on a common ground: from -1 (start) to 1 (finish), always leaning to the same side.
 * Distances across use the same unit, so that shapes are kept.
 */
export function straighten(path: readonly Point[], start: Point, finish: Point): Point[] {
  const middle = { x: (start.x + finish.x) / 2, y: (start.y + finish.y) / 2 }
  const half = Math.hypot(finish.x - start.x, finish.y - start.y) / 2
  const [ux, uy] = [(finish.x - start.x) / 2 / half, (finish.y - start.y) / 2 / half]
  const laid = path.map(({ x, y }) => ({ x: ((x - middle.x) * ux + (y - middle.y) * uy) / half, y: ((x - middle.x) * -uy + (y - middle.y) * ux) / half }))
  // The side is the one of the passage itself, near the middle, not of the hesitations around it.
  const near = laid.filter(({ x }) => Math.abs(x) < 0.3)
  const lean = near.reduce((sum, { y }) => sum + y, 0)
  return lean < 0 ? laid.map(({ x, y }) => ({ x, y: -y })) : laid
}
