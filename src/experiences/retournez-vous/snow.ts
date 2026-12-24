import { createRandom } from "../../shared/random.ts"
import type { Drawing, Point, Stroke } from "./pen.ts"

const WHITE = "#ffffff"
const SHADE = "#8b96b2"

/** The parts of an outline on which something can settle, from left to right. */
export function ledgesOf(outline: readonly Point[]): Point[][] {
  const points = outline.filter(([x, y], i) => !i || Math.hypot(x - outline[i - 1][0], y - outline[i - 1][1]) > 1e-9)
  const area = points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]
    return sum + x * ny - nx * y
  }, 0)
  // Always the same way round: along the top, from right to left.
  const ring = area < 0 ? [...points].reverse() : points
  const isLedge = ring.map(([x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length]
    const length = Math.hypot(nx - x, ny - y)
    return length > 0 && (x - nx) / length > 0.42
  })
  const start = isLedge.indexOf(false)
  if (start < 0) return []
  const ledges: Point[][] = []
  let ledge: Point[] = []
  for (let k = 1; k <= ring.length; k++) {
    const i = (start + k) % ring.length
    if (isLedge[i]) {
      if (!ledge.length) ledge.push(ring[i])
      ledge.push(ring[(i + 1) % ring.length])
    } else if (ledge.length) {
      ledges.push(ledge.reverse())
      ledge = []
    }
  }
  return ledges
}

/** What fell during the night, on top of a drawing that knows nothing about it. */
export function snowOn(drawing: Drawing, seed: number, unit: number): Drawing {
  const random = createRandom(seed)
  const strokes: Stroke[] = []
  for (const back of drawing.backs) {
    const height = Math.max(...back.map(([, y]) => y)) - Math.min(...back.map(([, y]) => y))
    const deep = Math.min(13 * unit, height * 0.17)
    for (const ledge of ledgesOf(back)) {
      const length = ledge.reduce((sum, [x, y], i) => (i ? sum + Math.hypot(x - ledge[i - 1][0], y - ledge[i - 1][1]) : 0), 0)
      if (length < 12 * unit) continue
      // Cut into small steps, so that it can be thinner here and there.
      const line: Point[] = []
      ledge.forEach(([x, y], i) => {
        if (!i) return void line.push([x, y])
        const [px, py] = ledge[i - 1]
        const steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / (14 * unit)))
        for (let k = 1; k <= steps; k++) line.push([px + ((x - px) * k) / steps, py + ((y - py) * k) / steps])
      })
      const end = line.length - 1
      const [phase, begins] = [random() * 7, 0.7 + random() * 0.12]
      const depths = line.map((_, i) => deep * (0.72 + 0.28 * Math.sin(i * 0.9 + phase)) * Math.min(1, 0.35 + Math.min(i, end - i) * 0.4))
      const raised = (share: number): Point[] => line.map(([x, y], i) => [x, y + depths[i] * share])
      strokes.push({ points: raised(0.55), widths: depths.map((depth) => depth * 0.95), color: WHITE, isPencil: false, from: begins, to: begins + 0.12 })
      strokes.push({ points: raised(1.45), widths: line.map(() => unit * 0.8), color: SHADE, isPencil: false, from: begins + 0.04, to: begins + 0.16 })
    }
  }
  return { ...drawing, strokes: [...drawing.strokes, ...strokes] }
}
