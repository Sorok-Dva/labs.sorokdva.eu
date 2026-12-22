import { clamp, lerp, TAU } from "../../shared/math.ts"
import { createRandom, gaussian, type Random } from "../../shared/random.ts"

/**
 * Trees are painted once into data textures, then grown by the shader:
 *   red   = how much light the bark or the leaf catches
 *   green = when this pixel appears, from 0 (seed) to 1 (full grown)
 *   blue  = 0 for wood, 1 for foliage
 */
export const TREE_TEXTURE = { width: 640, height: 896 }

interface Species {
  trunk: number
  thickness: number
  spread: number
  shrink: number
  branches: [number, number]
  droop: number
  twist: number
  depth: number
  leafSize: number
  leafDensity: number
  bare: number
}

function randomSpecies(random: Random): Species {
  const kind = random()
  const base: Species = {
    trunk: 150 + random() * 70,
    thickness: 26 + random() * 16,
    spread: 0.42 + random() * 0.3,
    shrink: 0.74 + random() * 0.07,
    branches: [2, 3],
    droop: (random() - 0.35) * 0.1,
    twist: 0.1 + random() * 0.16,
    depth: 9,
    leafSize: 5 + random() * 5,
    leafDensity: 0.65 + random() * 0.35,
    bare: 0,
  }
  if (kind < 0.25) return { ...base, trunk: 250 + random() * 50, thickness: 17 + random() * 6, spread: 0.3, shrink: 0.7, droop: 0.12, leafSize: 4 + random() * 2 }
  if (kind < 0.42) return { ...base, trunk: 290, spread: 0.85, shrink: 0.68, droop: -0.03, depth: 8, leafSize: 7 }
  if (kind < 0.55) return { ...base, twist: 0.42, leafDensity: 0.12, bare: 1, thickness: 34 }
  return base
}

function paint(light: number, birth: number, foliage: number): string {
  return `rgb(${Math.round(clamp(light, 0, 1) * 255)},${Math.round(clamp(birth, 0.004, 1) * 255)},${foliage * 255})`
}

interface Segment {
  x1: number
  y1: number
  x2: number
  y2: number
  width: number
  birth: number
}

function growBroadleaf(context: CanvasRenderingContext2D, random: Random): void {
  const species = randomSpecies(random)
  const segments: Segment[] = []
  const leaves: { x: number; y: number; birth: number }[] = []
  const branch = (x: number, y: number, angle: number, length: number, width: number, depth: number, birth: number) => {
    const steps = depth < 3 ? 7 : 3
    let heading = angle
    let px = x
    let py = y
    const life = 0.09 * (depth === 0 ? 1.7 : 1)
    for (let step = 1; step <= steps; step++) {
      heading += (gaussian(random) * species.twist) / Math.sqrt(steps) + species.droop * Math.sign(Math.cos(heading)) * (depth / steps) * 0.5
      const nx = px + Math.cos(heading) * (length / steps)
      const ny = py + Math.sin(heading) * (length / steps)
      segments.push({ x1: px, y1: py, x2: nx, y2: ny, width: lerp(width, width * 0.72, step / steps), birth: birth + (life * step) / steps })
      px = nx
      py = ny
    }
    const born = birth + life
    if (depth > 4 && random() < species.leafDensity) {
      for (let i = 0; i < 4; i++) leaves.push({ x: px + gaussian(random) * 13, y: py + gaussian(random) * 13, birth: 0.6 + random() * 0.38 })
    }
    if (depth >= species.depth || width < 0.7) return
    const count = species.branches[0] + (random() < 0.42 ? species.branches[1] - species.branches[0] : 0)
    for (let i = 0; i < count; i++) {
      const side = count === 1 ? 0 : i / (count - 1) - 0.5
      const turn = side * 2 * species.spread + gaussian(random) * 0.13
      branch(px, py, heading + turn, length * species.shrink * (0.82 + random() * 0.32), width * (0.62 + random() * 0.12), depth + 1, born)
    }
  }
  // The tree grows from the origin, then is scaled to fit its texture whatever its shape.
  branch(0, 0, -TAU / 4 + gaussian(random) * 0.05, species.trunk, species.thickness, 0, 0.01)
  const { width, height } = TREE_TEXTURE
  let reach = 1
  let top = 1
  for (const point of [...leaves, ...segments.map((segment) => ({ x: segment.x2, y: segment.y2 }))]) {
    reach = Math.max(reach, Math.abs(point.x) + 14)
    top = Math.max(top, 14 - point.y)
  }
  const fit = Math.min(1.25, (width / 2 - 4) / reach, (height - 36) / top)
  context.save()
  context.translate(width / 2, height - 30)
  context.scale(fit, fit)
  context.lineCap = "round"
  const base = species.thickness
  // Roots, so that the tree has something to walk on.
  for (const side of [-1, -0.45, 0.5, 1]) {
    context.strokeStyle = paint(0.05, 0.01, 0)
    context.lineWidth = base * 0.42
    context.beginPath()
    context.moveTo(side * base * 0.2, -16)
    context.quadraticCurveTo(side * base * 0.8, 6, side * base * 1.6, 22)
    context.stroke()
  }
  for (const isRim of [false, true]) {
    for (const segment of segments) {
      if (isRim && segment.width < 2) continue
      const offset = isRim ? segment.width * 0.36 : 0
      context.lineWidth = isRim ? segment.width * 0.2 : segment.width
      context.strokeStyle = paint(isRim ? 0.9 : 0.08, segment.birth, 0)
      context.beginPath()
      context.moveTo(segment.x1 + offset, segment.y1)
      context.lineTo(segment.x2 + offset, segment.y2)
      context.stroke()
    }
  }
  for (const leaf of leaves) {
    const light = clamp(0.35 + (leaf.x / reach) * 0.35 - (leaf.y / top + 0.6) * 0.4 + gaussian(random) * 0.17, 0.05, 1)
    context.fillStyle = paint(light, leaf.birth, 1)
    context.beginPath()
    context.ellipse(leaf.x, leaf.y, species.leafSize * (0.5 + random() * 0.7), species.leafSize * 0.45, random() * TAU, 0, TAU)
    context.fill()
  }
  context.restore()
}

function growConifer(context: CanvasRenderingContext2D, random: Random): void {
  const { width, height } = TREE_TEXTURE
  const top = 60 + random() * 90
  const reach = 100 + random() * 60
  const tiers = 26
  context.lineCap = "round"
  for (let i = 0; i < 14; i++) {
    const from = lerp(height - 10, top, i / 14)
    const to = lerp(height - 10, top, (i + 1) / 14)
    context.strokeStyle = paint(0.2, 0.01 + i * 0.03, 0)
    context.lineWidth = lerp(20, 2, i / 14)
    context.beginPath()
    context.moveTo(width / 2, from)
    context.lineTo(width / 2, to)
    context.stroke()
  }
  for (let tier = 0; tier < tiers; tier++) {
    const amount = tier / (tiers - 1)
    const y = lerp(height * 0.83, top, amount)
    const length = reach * (1 - amount) ** 0.85 + 7
    for (const side of [-1, 1]) {
      const droop = 0.24 + random() * 0.2
      const span = length * (0.75 + random() * 0.4)
      const needles = Math.round(8 + span / 5)
      for (let n = 0; n < needles; n++) {
        const along = n / needles
        const x = width / 2 + side * span * along
        const ny = y + span * along * droop + gaussian(random) * 2
        const light = clamp(0.3 + side * 0.22 + along * 0.3 + gaussian(random) * 0.12, 0, 1)
        context.strokeStyle = paint(light, 0.3 + amount * 0.35 + along * 0.33, 1)
        context.lineWidth = 2.6
        context.beginPath()
        context.moveTo(x, ny)
        context.lineTo(x + side * (5 + random() * 6), ny + 9 + random() * 12)
        context.stroke()
      }
    }
  }
}

export function paintTree(seed: number): HTMLCanvasElement {
  const random = createRandom(seed)
  const canvas = document.createElement("canvas")
  canvas.width = TREE_TEXTURE.width
  canvas.height = TREE_TEXTURE.height
  const context = canvas.getContext("2d")!
  if (random() < 0.24) growConifer(context, random)
  else growBroadleaf(context, random)
  return canvas
}

/** One strip of undergrowth: a wavy bank covered with grass and ferns. */
export function paintGround(seed: number, density: number): HTMLCanvasElement {
  const random = createRandom(seed)
  const canvas = document.createElement("canvas")
  canvas.width = 2048
  canvas.height = 256
  const context = canvas.getContext("2d")!
  const phases = [random() * TAU, random() * TAU, random() * TAU]
  // Whole numbers of waves, so that both ends of the strip meet.
  const bank = (x: number) => {
    const u = (x / canvas.width) * TAU
    return 118 + Math.sin(u * 2 + phases[0]) * 20 + Math.sin(u * 5 + phases[1]) * 9 + Math.sin(u * 11 + phases[2]) * 4
  }
  context.fillStyle = paint(0.05, 0.004, 0)
  context.beginPath()
  context.moveTo(0, canvas.height)
  for (let x = 0; x <= canvas.width; x += 8) context.lineTo(x, bank(x))
  context.lineTo(canvas.width, canvas.height)
  context.fill()
  context.lineCap = "round"
  for (let i = 0; i < 2600 * density; i++) {
    const x = random() * canvas.width
    const y = bank(x) + random() * 34
    const length = 9 + random() ** 3 * 62
    const lean = gaussian(random) * 0.3
    context.strokeStyle = paint(0.12 + random() * 0.6, 0.05 + random() * 0.8, random() < 0.5 ? 1 : 0)
    context.lineWidth = 1 + random() * 1.8
    context.beginPath()
    context.moveTo(x, y)
    context.quadraticCurveTo(x + lean * length * 0.3, y - length * 0.6, x + lean * length, y - length)
    context.stroke()
  }
  return canvas
}
