import { TAU } from "../../shared/math.ts"
import { createRandom } from "../../shared/random.ts"

/** Paints the sand seen from above, for a camera at `cameraX` steps showing `scale` pixels per step. The way of the ant is at `wayY`. */
export function paintSand(context: CanvasRenderingContext2D, width: number, height: number, cameraX: number, scale: number, wayY = height / 2): void {
  context.fillStyle = "#e2b67b"
  context.fillRect(0, 0, width, height)
  const left = cameraX - width / 2 / scale
  const right = cameraX + width / 2 / scale
  // Ripples left by the wind: a dark side and a lit one. Each has its own shape, always the same.
  const gap = 0.82
  context.lineCap = "round"
  const rows = 14
  for (let n = Math.floor(left / gap) - 3; n <= right / gap + 3; n++) {
    const random = createRandom(n * 7919 + 13)
    const x = (n * gap - cameraX) * scale + width / 2
    const [phase, wave, from, length] = [random() * TAU, (0.16 + random() * 0.2) * scale, random() * 0.5 - 0.15, 0.45 + random() * 0.6]
    const thickness = (0.05 + random() * 0.07) * scale
    // Neighbours follow the same bends, as real ripples do.
    const bend = (v: number) => Math.sin(v * 7 + n * 0.21) * 0.55 * scale + Math.sin(v * 17 + phase) * wave
    for (const [color, shift] of [["rgba(170,106,44,0.2)", 0], ["rgba(255,230,180,0.42)", thickness * 0.9]] as const) {
      context.strokeStyle = color
      context.lineWidth = Math.max(1, thickness)
      context.beginPath()
      for (let row = 0; row <= rows; row++) {
        const v = from + (row / rows) * length
        const next = from + ((row + 1) / rows) * length
        const point = [x + shift + bend(v), v * height] as const
        if (!row) context.moveTo(...point)
        else if (row < rows) context.quadraticCurveTo(...point, x + shift + (bend(v) + bend(next)) / 2, ((v + next) / 2) * height)
      }
      context.stroke()
    }
  }
  for (let n = Math.floor(left) - 1; n <= right + 1; n++) {
    const random = createRandom(n * 104729 + 7)
    const pebbles = Math.floor(random() * 3)
    for (let i = 0; i < pebbles; i++) {
      const x = (n + random() - cameraX) * scale + width / 2
      const y = random() * height
      const radius = (0.03 + random() ** 3 * 0.16) * scale
      // Nothing lies on the way itself: the visitor should not find a landmark.
      if (Math.abs(y - wayY) < scale * 1.5) continue
      context.fillStyle = "rgba(94,46,10,0.26)"
      context.beginPath()
      context.ellipse(x + radius * 0.6, y + radius * 0.6, radius, radius * 0.8, 0, 0, TAU)
      context.fill()
      context.fillStyle = random() < 0.5 ? "#a96f38" : "#f1d3a0"
      context.beginPath()
      context.ellipse(x, y, radius, radius * 0.8, random() * 3, 0, TAU)
      context.fill()
    }
  }
}

/** The way in: a dark hole in a ring of carried grains. */
export function paintNest(context: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  const random = createRandom(77)
  for (let i = 0; i < 90; i++) {
    const angle = random() * TAU
    const distance = radius * (1.02 + random() ** 1.6 * 0.95)
    context.fillStyle = random() < 0.5 ? "#b97f42" : "#f3d7a6"
    context.beginPath()
    context.arc(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, radius * (0.05 + random() * 0.08), 0, TAU)
    context.fill()
  }
  const hole = context.createRadialGradient(x, y, 0, x, y, radius)
  hole.addColorStop(0, "#1a0a02")
  hole.addColorStop(0.72, "#2a1306")
  hole.addColorStop(1, "#8a5522")
  context.fillStyle = hole
  context.beginPath()
  context.arc(x, y, radius, 0, TAU)
  context.fill()
}
