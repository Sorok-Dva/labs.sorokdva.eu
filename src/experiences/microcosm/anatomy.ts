import { clamp, lerp, TAU } from "../../shared/math.ts"
import type { Genome } from "./genome.ts"

const PALETTE = [
  [255, 92, 78],
  [255, 170, 84],
  [246, 226, 170],
  [124, 196, 255],
  [122, 132, 255],
]

export function bodyColor(hue: number, alpha = 1, lighten = 0): string {
  const position = clamp(hue, 0, 1) * (PALETTE.length - 1)
  const index = Math.min(PALETTE.length - 2, Math.floor(position))
  const amount = position - index
  const [r, g, b] = [0, 1, 2].map((channel) => Math.round(lerp(lerp(PALETTE[index][channel], PALETTE[index + 1][channel], amount), 255, lighten)))
  return `rgba(${r},${g},${b},${alpha})`
}

export interface Body {
  genome: Genome
  radius: number
  segments: number
  spine: Float32Array
  phase: number
  bite: number
}

function profile(position: number): number {
  return position < 0.25 ? 0.82 + position * 0.72 : 1 - (position - 0.25) ** 1.4 * 0.98
}

/** What is left of a creature nobody has met: a shadow, and eyes in the dark. */
export interface Disguise {
  body: string
  eyes: string
}

/** Draws a creature from its genes. `detail` drops the fine parts when it is only a few pixels wide. */
export function drawBody(context: CanvasRenderingContext2D, body: Body, detail: number, disguise?: Disguise): void {
  const { genome, radius, segments, spine, phase } = body
  const tint = (alpha: number, lighten = 0) => disguise?.body ?? bodyColor(genome.hue, alpha, lighten)
  const last = segments - 1
  const sway = radius * (0.1 + genome.speed * 0.2)
  const xs: number[] = []
  const ys: number[] = []
  const nx: number[] = []
  const ny: number[] = []
  const rs: number[] = []
  for (let i = 0; i < segments; i++) {
    const a = Math.max(0, i - 1)
    const b = Math.min(last, i + 1)
    const dx = spine[a * 2] - spine[b * 2]
    const dy = spine[a * 2 + 1] - spine[b * 2 + 1]
    const length = Math.hypot(dx, dy) || 1
    const px = -dy / length
    const py = dx / length
    const wave = Math.sin(phase - i * 0.95) * sway * (i / last)
    xs.push(spine[i * 2] + px * wave)
    ys.push(spine[i * 2 + 1] + py * wave)
    nx.push(px)
    ny.push(py)
    rs.push(radius * profile(i / last))
  }
  const headX = ny[0]
  const headY = -nx[0]

  if (detail > 0) {
    // Flagella for the fast ones, spines for the armoured ones.
    context.strokeStyle = tint(0.6, 0.25)
    context.lineCap = "round"
    const lashes = genome.speed > 0.55 ? 3 : 1
    context.lineWidth = Math.max(0.6, radius * 0.09)
    context.beginPath()
    for (let lash = 0; lash < lashes; lash++) {
      const angle = Math.atan2(ys[last] - ys[last - 1], xs[last] - xs[last - 1]) + (lash - (lashes - 1) / 2) * 0.42
      const reach = radius * (0.9 + genome.speed * 2.6)
      context.moveTo(xs[last], ys[last])
      for (let step = 1; step <= 5; step++) {
        const along = (step / 5) * reach
        const whip = Math.sin(phase * 1.3 - step * 1.1 + lash) * radius * 0.28 * (step / 5)
        context.lineTo(xs[last] + Math.cos(angle) * along - Math.sin(angle) * whip, ys[last] + Math.sin(angle) * along + Math.cos(angle) * whip)
      }
    }
    context.stroke()
    if (genome.armor > 0.1) {
      context.lineWidth = Math.max(0.7, radius * (0.05 + genome.armor * 0.08))
      context.strokeStyle = tint(0.9, 0.55)
      context.beginPath()
      const spike = radius * (0.25 + genome.armor * 0.95)
      for (let i = 0; i < segments; i++) {
        for (const side of [-1, 1]) {
          const bx = xs[i] + nx[i] * rs[i] * side * 0.9
          const by = ys[i] + ny[i] * rs[i] * side * 0.9
          context.moveTo(bx, by)
          context.lineTo(bx + nx[i] * side * spike - headX * spike * 0.45, by + ny[i] * side * spike - headY * spike * 0.45)
        }
      }
      context.stroke()
    }
  }

  context.beginPath()
  const tipX = xs[0] + headX * rs[0] * 1.1
  const tipY = ys[0] + headY * rs[0] * 1.1
  context.moveTo(tipX, tipY)
  let px = xs[0] + nx[0] * rs[0]
  let py = ys[0] + ny[0] * rs[0]
  context.quadraticCurveTo(px + headX * rs[0] * 0.8, py + headY * rs[0] * 0.8, px, py)
  for (let i = 1; i < segments; i++) {
    const qx = xs[i] + nx[i] * rs[i]
    const qy = ys[i] + ny[i] * rs[i]
    context.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2)
    px = qx
    py = qy
  }
  context.quadraticCurveTo(px, py, xs[last] - (xs[last - 1] - xs[last]) * 0.5, ys[last] - (ys[last - 1] - ys[last]) * 0.5)
  px = xs[last] - nx[last] * rs[last]
  py = ys[last] - ny[last] * rs[last]
  for (let i = last - 1; i >= 0; i--) {
    const qx = xs[i] - nx[i] * rs[i]
    const qy = ys[i] - ny[i] * rs[i]
    context.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2)
    px = qx
    py = qy
  }
  context.quadraticCurveTo(px + headX * rs[0] * 0.8, py + headY * rs[0] * 0.8, tipX, tipY)
  context.closePath()
  context.fillStyle = tint(0.5)
  context.fill()
  context.strokeStyle = tint(0.95, 0.3)
  context.lineWidth = Math.max(0.6, radius * 0.09)
  context.stroke()
  if (detail === 0) return

  if (!disguise) {
    const middle = Math.min(last, 1)
    context.fillStyle = tint(0.85, 0.12)
    context.beginPath()
    context.arc(xs[middle], ys[middle], radius * 0.36, 0, TAU)
    context.fill()
    context.fillStyle = "rgba(4,6,13,0.45)"
    context.beginPath()
    context.arc(xs[middle] + radius * 0.06, ys[middle], radius * 0.15, 0, TAU)
    context.fill()
  }

  if (genome.diet > 0.26) {
    const gape = 0.35 + body.bite * 0.7
    const size = rs[0] * (0.55 + genome.diet * 0.95)
    context.strokeStyle = tint(1, 0.65)
    context.lineWidth = Math.max(0.8, radius * 0.13)
    context.beginPath()
    for (const side of [-1, 1]) {
      const bx = tipX + nx[0] * side * rs[0] * 0.45 - headX * rs[0] * 0.25
      const by = tipY + ny[0] * side * rs[0] * 0.45 - headY * rs[0] * 0.25
      context.moveTo(bx, by)
      context.quadraticCurveTo(
        bx + headX * size * 0.6 + nx[0] * side * size * gape,
        by + headY * size * 0.6 + ny[0] * side * size * gape,
        bx + headX * size - nx[0] * side * size * 0.12 * (1 - body.bite),
        by + headY * size - ny[0] * side * size * 0.12 * (1 - body.bite),
      )
    }
    context.stroke()
  }

  const eye = radius * (0.09 + genome.sense * 0.2)
  const pairs = genome.sense > 0.6 ? 2 : 1
  for (let pair = 0; pair < pairs; pair++) {
    for (const side of [-1, 1]) {
      const ex = xs[0] + headX * rs[0] * (0.35 - pair * 0.6) + nx[0] * side * rs[0] * 0.55
      const ey = ys[0] + headY * rs[0] * (0.35 - pair * 0.6) + ny[0] * side * rs[0] * 0.55
      context.fillStyle = disguise?.eyes ?? "#f3f1e9"
      context.beginPath()
      context.arc(ex, ey, eye * (pair ? 0.7 : 1), 0, TAU)
      context.fill()
      context.fillStyle = "#04060d"
      context.beginPath()
      context.arc(ex + headX * eye * 0.3, ey + headY * eye * 0.3, eye * (pair ? 0.38 : 0.55), 0, TAU)
      context.fill()
    }
  }
}

function measureBody(genome: Genome, size: number): { segments: number; radius: number; span: number } {
  const segments = 3 + Math.round(genome.tail * 6)
  const radius = (size * 0.42 * (0.55 + genome.size * 0.75)) / (1 + segments * 0.24)
  return { segments, radius, span: (segments - 1) * radius * 0.62 }
}

/** Draws a genome as a still specimen, centred and scaled to a box. */
export function drawPortrait(context: CanvasRenderingContext2D, genome: Genome, x: number, y: number, size: number, phase: number, disguise?: Disguise): void {
  const { segments, radius, span } = measureBody(genome, size)
  const spine = new Float32Array(segments * 2)
  for (let i = 0; i < segments; i++) {
    spine[i * 2] = x + span / 2 - i * radius * 0.62
    spine[i * 2 + 1] = y
  }
  drawBody(context, { genome, radius, segments, spine, phase, bite: 0 }, 2, disguise)
}

/** Same portrait, kept inside its frame from the flagella to the jaws. */
export function drawFramedPortrait(context: CanvasRenderingContext2D, genome: Genome, frame: { x: number; y: number; width: number; height: number }, phase: number, disguise?: Disguise): void {
  const size = Math.min(frame.width * 0.86, frame.height * 1.5)
  const { radius, span } = measureBody(genome, size)
  const behind = span / 2 + radius * (0.9 + genome.speed * 2.6)
  const ahead = span / 2 + radius * (genome.diet > 0.26 ? 1.5 + genome.diet * 0.8 : 1.1)
  const scale = Math.min(1, (frame.width * 0.92) / (behind + ahead))
  const x = frame.x + frame.width / 2 + ((behind - ahead) / 2) * scale
  drawPortrait(context, genome, x, frame.y + frame.height / 2, size * scale, phase, disguise)
}
