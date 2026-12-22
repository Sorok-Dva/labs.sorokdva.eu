import { TAU } from "../../shared/math.ts"

type Point = [number, number]

/** The strokes of "42", in a box of height 1 centred on the origin. */
function strokes(): Point[][] {
  const two: Point[] = []
  for (let i = 0; i <= 16; i++) {
    const angle = TAU * (0.46 - (i / 16) * 0.56)
    two.push([0.62 + Math.cos(angle) * 0.34, 0.19 + Math.sin(angle) * 0.31])
  }
  two.push([0.26, -0.5], [0.99, -0.5])
  return [
    [[-0.42, 0.5], [-0.98, -0.2], [-0.12, -0.2]],
    [[-0.34, 0.16], [-0.34, -0.5]],
    two,
  ]
}

/** `count` points spread evenly along the strokes of the only number that matters here. */
export function figure42(count: number): Point[] {
  const paths = strokes().map((points) => {
    const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]))
    return { points, lengths, total: lengths.reduce((sum, length) => sum + length, 0) }
  })
  const total = paths.reduce((sum, path) => sum + path.total, 0)
  const result: Point[] = []
  paths.forEach(({ points, lengths, total: length }, index) => {
    const share = index === paths.length - 1 ? count - result.length : Math.round((length / total) * count)
    for (let i = 0; i < share; i++) {
      let left = (i / Math.max(1, share - 1)) * length
      let segment = 0
      while (segment < lengths.length - 1 && left > lengths[segment]) left -= lengths[segment++]
      const amount = Math.min(1, left / lengths[segment])
      const [ax, ay] = points[segment]
      const [bx, by] = points[segment + 1]
      result.push([ax + (bx - ax) * amount, ay + (by - ay) * amount])
    }
  })
  return result
}
