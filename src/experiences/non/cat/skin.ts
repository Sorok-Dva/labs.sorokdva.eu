import { BufferAttribute, BufferGeometry, Vector3 } from "three"
import { type Bone, distanceToBone, distanceToCat } from "./anatomy.ts"

/** Bones each point of the skin holds on to. */
const HOLDS = 4

/** Lets the page breathe while something long is being made. */
export type Breathe = () => Promise<void>

/**
 * Wraps the bones in a skin (surface nets): one point in every cell crossed by the surface, joined to its neighbours.
 * Each point then remembers which bones carry it.
 */
export async function growSkin(bones: readonly Bone[], cell: number, breathe: Breathe): Promise<BufferGeometry> {
  const [low, high] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)]
  for (const { a, b, ra, rb } of bones) {
    const radius = Math.max(ra, rb) + cell * 3
    for (const end of [a, b]) {
      low.min(end.clone().subScalar(radius))
      high.max(end.clone().addScalar(radius))
    }
  }
  const counts = high.clone().sub(low).divideScalar(cell).ceil()
  const [nx, ny, nz] = [counts.x + 1, counts.y + 1, counts.z + 1]
  const field = new Float32Array(nx * ny * nz)
  const point = new Vector3()
  const at = (x: number, y: number, z: number): number => x + nx * (y + ny * z)
  for (let z = 0; z < nz; z++) {
    // Only the bones that come near this slice can touch it.
    const depth = low.z + z * cell
    const close = bones.filter(({ a, b, ra, rb }) => {
      const radius = Math.max(ra, rb) + 0.4
      return depth > Math.min(a.z, b.z) - radius && depth < Math.max(a.z, b.z) + radius
    })
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) field[at(x, y, z)] = close.length ? distanceToCat(close, point.set(low.x + x * cell, low.y + y * cell, depth)) : 1
    if (z % 6 === 5) await breathe()
  }
  const positions: number[] = []
  const owner = new Int32Array(nx * ny * nz).fill(-1)
  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        let [sx, sy, sz, crossings] = [0, 0, 0, 0]
        for (let edge = 0; edge < 12; edge++) {
          const direction = edge >> 2
          const [u, v] = [edge & 1, (edge >> 1) & 1]
          const start = direction === 0 ? [0, u, v] : direction === 1 ? [u, 0, v] : [u, v, 0]
          const end = [...start]
          end[direction] = 1
          const from = field[at(x + start[0], y + start[1], z + start[2])]
          const to = field[at(x + end[0], y + end[1], z + end[2])]
          if (from < 0 === to < 0) continue
          const share = from / (from - to)
          sx += start[0] + (end[0] - start[0]) * share
          sy += start[1] + (end[1] - start[1]) * share
          sz += start[2] + (end[2] - start[2]) * share
          crossings++
        }
        if (!crossings) continue
        owner[at(x, y, z)] = positions.length / 3
        positions.push(low.x + (x + sx / crossings) * cell, low.y + (y + sy / crossings) * cell, low.z + (z + sz / crossings) * cell)
      }
    }
  }
  await breathe()
  const index: number[] = []
  const quad = (a: number, b: number, c: number, d: number, isFlipped: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (isFlipped) index.push(a, c, b, b, c, d)
    else index.push(a, b, c, b, d, c)
  }
  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const isIn = field[at(x, y, z)] < 0
        if (isIn !== field[at(x + 1, y, z)] < 0) quad(owner[at(x, y - 1, z - 1)], owner[at(x, y, z - 1)], owner[at(x, y - 1, z)], owner[at(x, y, z)], !isIn)
        if (isIn !== field[at(x, y + 1, z)] < 0) quad(owner[at(x - 1, y, z - 1)], owner[at(x - 1, y, z)], owner[at(x, y, z - 1)], owner[at(x, y, z)], !isIn)
        if (isIn !== field[at(x, y, z + 1)] < 0) quad(owner[at(x - 1, y - 1, z)], owner[at(x, y - 1, z)], owner[at(x - 1, y, z)], owner[at(x, y, z)], !isIn)
      }
    }
  }
  await breathe()
  const count = positions.length / 3
  const holds = new Float32Array(count * HOLDS)
  const grips = new Float32Array(count * HOLDS)
  for (let i = 0; i < count; i++) {
    point.fromArray(positions, i * 3)
    const near = bones.map((bone, id) => ({ id, grip: Math.exp(-distanceToBone(bone, point) / 0.09) })).sort((a, b) => b.grip - a.grip).slice(0, HOLDS)
    const total = near.reduce((sum, { grip }) => sum + grip, 0)
    near.forEach(({ id, grip }, h) => {
      holds[i * HOLDS + h] = id
      grips[i * HOLDS + h] = grip / total
    })
    if (i % 1500 === 1499) await breathe()
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute("holds", new BufferAttribute(holds, HOLDS))
  geometry.setAttribute("grips", new BufferAttribute(grips, HOLDS))
  geometry.setIndex(index)
  return geometry
}
