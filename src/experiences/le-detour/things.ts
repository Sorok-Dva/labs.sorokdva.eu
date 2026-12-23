import { clamp, lerp, smoothstep, TAU } from "../../shared/math.ts"
import { createRandom } from "../../shared/random.ts"
import type { Point } from "./path.ts"

export type ThingId = "nothing" | "crate" | "puddle" | "cards" | "cat" | "grave"

/** What happens to a thing when somebody walks over it. */
export interface Mood {
  /** Seconds since the pointer last touched it. Infinity when it never did. */
  since: number
  /** Where it was touched, in radii from its centre. */
  at: Point
  /** Where the pointer is now, in radii from its centre. */
  pointer: Point
}

export const CALM: Mood = { since: Infinity, at: { x: 0, y: 0 }, pointer: { x: 9, y: 9 } }

type Painter = (context: CanvasRenderingContext2D, time: number, mood: Mood) => void

function shade(context: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  context.fillStyle = "rgba(21,37,29,0.2)"
  context.beginPath()
  context.ellipse(x, y, rx, ry, 0, 0, TAU)
  context.fill()
}

/** Everything is drawn in a circle of radius 1. */
const paintCrate: Painter = (context, _, { since }) => {
  const shake = since < 0.5 ? Math.sin(since * 60) * 0.05 * (1 - since * 2) : 0
  context.translate(shake, 0)
  shade(context, 0.16, 0.72, 0.95, 0.24)
  const top = 0.34
  context.fillStyle = "#a9743d"
  context.beginPath()
  context.moveTo(-0.72, -0.72 + top)
  context.lineTo(-0.52, -0.92)
  context.lineTo(0.92, -0.92)
  context.lineTo(0.76, -0.72 + top)
  context.fill()
  context.fillStyle = "#6f4722"
  context.beginPath()
  context.moveTo(0.76, -0.72 + top)
  context.lineTo(0.92, -0.92)
  context.lineTo(0.92, 0.52)
  context.lineTo(0.76, 0.8)
  context.fill()
  context.fillStyle = "#c08a4c"
  context.fillRect(-0.72, -0.38, 1.48, 1.18)
  context.strokeStyle = "#8a5a2b"
  context.lineWidth = 0.035
  for (const y of [-0.09, 0.21, 0.51]) {
    context.beginPath()
    context.moveTo(-0.72, y)
    context.lineTo(0.76, y)
    context.stroke()
  }
  context.fillStyle = "#a9743d"
  for (const x of [-0.72, 0.58]) context.fillRect(x, -0.38, 0.18, 1.18)
  context.save()
  context.beginPath()
  context.rect(-0.54, -0.38, 1.12, 1.18)
  context.clip()
  context.strokeStyle = "#a9743d"
  context.lineWidth = 0.17
  context.beginPath()
  context.moveTo(-0.6, 0.86)
  context.lineTo(0.64, -0.44)
  context.stroke()
  context.restore()
  context.fillStyle = "#4d2f14"
  for (const x of [-0.63, 0.67]) {
    for (const y of [-0.27, 0.69]) {
      context.beginPath()
      context.arc(x, y, 0.025, 0, TAU)
      context.fill()
    }
  }
}

const SHORE = Array.from({ length: 11 }, (_, i) => {
  const random = createRandom(31 + i)
  return 0.84 + random() * 0.2
})

function traceShore(context: CanvasRenderingContext2D, scale: number): void {
  const point = (i: number) => {
    const angle = (i / SHORE.length) * TAU
    const radius = SHORE[(i + SHORE.length) % SHORE.length] * scale
    return [Math.cos(angle) * radius, Math.sin(angle) * radius * 0.86] as const
  }
  context.beginPath()
  for (let i = 0; i < SHORE.length; i++) {
    const [ax, ay] = point(i)
    const [bx, by] = point(i + 1)
    if (!i) context.moveTo((ax + point(-1)[0]) / 2, (ay + point(-1)[1]) / 2)
    context.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2)
  }
  context.closePath()
}

const paintPuddle: Painter = (context, time, { since, at }) => {
  context.fillStyle = "rgba(21,37,29,0.16)"
  traceShore(context, 1.05)
  context.fill()
  context.save()
  traceShore(context, 0.98)
  context.clip()
  const water = context.createLinearGradient(0, -0.9, 0, 0.9)
  water.addColorStop(0, "#5fa3cf")
  water.addColorStop(1, "#b9dcec")
  context.fillStyle = water
  context.fillRect(-1.2, -1.2, 2.4, 2.4)
  // The sky goes by in the water.
  context.fillStyle = "rgba(255,255,255,0.75)"
  const drift = ((time * 0.05) % 3) - 1.5
  for (const [x, y, r] of [[0, 0, 0.2], [0.24, 0.05, 0.15], [-0.22, 0.05, 0.14]]) {
    context.beginPath()
    context.ellipse(drift + x, -0.12 + y, r * 1.3, r * 0.62, 0, 0, TAU)
    context.fill()
  }
  if (since < 2.4) {
    context.strokeStyle = "#ffffff"
    for (let ring = 0; ring < 3; ring++) {
      const age = since - ring * 0.22
      if (age <= 0) continue
      context.globalAlpha = Math.max(0, 0.9 - age * 0.5)
      context.lineWidth = 0.035
      context.beginPath()
      context.ellipse(at.x, at.y, age * 0.75, age * 0.6, 0, 0, TAU)
      context.stroke()
    }
  }
  context.restore()
  context.globalAlpha = 1
}

interface Card {
  x: number
  y: number
  angle: number
  isRed: boolean
}

const CARDS: Card[] = []
for (let storey = 0; storey < 3; storey++) {
  const base = 0.82 - storey * 0.56
  const tents = 3 - storey
  for (let i = 0; i < tents; i++) {
    const x = (i - (tents - 1) / 2) * 0.52
    CARDS.push({ x: x - 0.125, y: base - 0.27, angle: 0.42, isRed: (i + storey) % 2 === 0 }, { x: x + 0.125, y: base - 0.27, angle: -0.42, isRed: (i + storey) % 2 === 1 })
    if (i) CARDS.push({ x: x - 0.26, y: base - 0.55, angle: Math.PI / 2, isRed: false })
  }
}

const paintCards: Painter = (context, time, { since, at }) => {
  const fall = since === Infinity ? 0 : clamp(since / 0.9, 0, 1)
  shade(context, 0.1, 0.86, lerp(0.85, 1.05, fall), 0.17)
  const random = createRandom(8)
  for (const card of CARDS) {
    const side = Math.sign(card.x - at.x) || 1
    const [spread, turn, depth] = [random(), random(), random()]
    const ground = 0.62 + depth * 0.3
    const drop = fall * fall
    context.save()
    context.translate(card.x + side * spread * 0.75 * fall, lerp(card.y, ground, drop))
    context.rotate(lerp(card.angle + Math.sin(time * 1.4) * 0.006, side * (Math.PI / 2) + (turn - 0.5) * 0.9, fall))
    // Once on the ground, cards lie flat and show their face.
    const thickness = lerp(0.05, 0.2, smoothstep(0.6, 1, fall))
    context.fillStyle = card.isRed ? "#c22548" : "#fbfaf5"
    context.strokeStyle = card.isRed ? "#7f1330" : "#7a8580"
    context.lineWidth = 0.018
    context.beginPath()
    context.roundRect(-thickness / 2, -0.29, thickness, 0.58, 0.02)
    context.fill()
    context.stroke()
    context.restore()
  }
}

const paintCat: Painter = (context, time, { since, pointer }) => {
  const isAwake = since < 3.2
  const alert = isAwake ? smoothstep(0, 0.12, since) * (1 - smoothstep(2.6, 3.2, since)) : 0
  const breath = 1 + Math.sin(time * 1.7) * 0.014 * (1 - alert)
  shade(context, 0.1, 0.2, 1.02, 0.86)
  const fur = "#e08a3c"
  const dark = "#b5621f"
  context.save()
  context.scale(breath, breath)
  context.fillStyle = fur
  context.beginPath()
  context.ellipse(0, 0, 0.92, 0.8, 0.12, 0, TAU)
  context.fill()
  context.save()
  context.clip()
  context.strokeStyle = dark
  context.lineWidth = 0.085
  context.lineCap = "round"
  for (let i = 0; i < 7; i++) {
    const angle = -2.75 + i * 0.44
    context.beginPath()
    context.moveTo(Math.cos(angle) * 0.98, Math.sin(angle) * 0.86)
    context.quadraticCurveTo(Math.cos(angle + 0.12) * 0.76, Math.sin(angle + 0.12) * 0.66, Math.cos(angle + 0.05) * 0.56, Math.sin(angle + 0.05) * 0.46)
    context.stroke()
  }
  context.strokeStyle = "rgba(120,58,14,0.35)"
  context.lineWidth = 0.05
  context.beginPath()
  context.arc(0.1, 0.12, 0.5, -2.6, 0.2)
  context.stroke()
  context.restore()
  // The tail goes around everything and ends under the chin.
  const flick = Math.sin(time * (1 + alert * 9)) * (0.03 + alert * 0.09)
  const tail = (width: number, color: string, from: number) => {
    context.strokeStyle = color
    context.lineWidth = width
    context.lineCap = "round"
    context.beginPath()
    context.arc(-0.02, 0.03, 0.79, from, Math.PI + 0.25 + flick)
    context.stroke()
  }
  tail(0.27, dark, 0.95)
  tail(0.21, fur, 0.95)
  context.fillStyle = "#fbf1e2"
  context.beginPath()
  context.arc(-0.02 + Math.cos(Math.PI + 0.25 + flick) * 0.79, 0.03 + Math.sin(Math.PI + 0.25 + flick) * 0.79, 0.105, 0, TAU)
  context.fill()
  context.restore()

  context.save()
  context.translate(0.36, 0.34 - alert * 0.07)
  context.rotate(lerp(0.42, 0.05, alert))
  const [hx, hy] = [0, 0]
  for (const side of [-1, 1]) {
    context.fillStyle = dark
    context.beginPath()
    context.moveTo(side * 0.36, -0.12)
    context.lineTo(side * (0.33 + alert * 0.02), -0.5 - alert * 0.06)
    context.lineTo(side * 0.06, -0.31)
    context.fill()
    context.fillStyle = "#f0b3a0"
    context.beginPath()
    context.moveTo(side * 0.3, -0.2)
    context.lineTo(side * 0.29, -0.41)
    context.lineTo(side * 0.14, -0.3)
    context.fill()
  }
  context.fillStyle = "#e99848"
  context.beginPath()
  context.ellipse(hx, hy, 0.41, 0.35, 0, 0, TAU)
  context.fill()
  context.strokeStyle = dark
  context.lineWidth = 0.05
  for (const x of [-0.1, 0, 0.1]) {
    context.beginPath()
    context.moveTo(x, -0.31)
    context.lineTo(x * 0.8, -0.19)
    context.stroke()
  }
  context.fillStyle = "#fbf1e2"
  context.beginPath()
  context.ellipse(-0.08, 0.14, 0.12, 0.095, 0, 0, TAU)
  context.ellipse(0.08, 0.14, 0.12, 0.095, 0, 0, TAU)
  context.fill()
  context.fillStyle = "#8c3f3a"
  context.beginPath()
  context.moveTo(-0.045, 0.05)
  context.lineTo(0.045, 0.05)
  context.lineTo(0, 0.1)
  context.fill()
  for (const side of [-1, 1]) {
    if (alert > 0.3) {
      context.fillStyle = "#d9e86a"
      context.beginPath()
      context.ellipse(side * 0.17, -0.04, 0.095, 0.085 * alert, 0, 0, TAU)
      context.fill()
      const look = Math.atan2(pointer.y - 0.3, pointer.x - 0.36 - side * 0.17)
      context.fillStyle = "#15251d"
      context.beginPath()
      context.ellipse(side * 0.17 + Math.cos(look) * 0.035, -0.04 + Math.sin(look) * 0.025, 0.028, 0.068 * alert, 0, 0, TAU)
      context.fill()
    } else {
      context.strokeStyle = "#5e2f0d"
      context.lineWidth = 0.032
      context.beginPath()
      context.arc(side * 0.17, -0.06, 0.085, 0.25, Math.PI - 0.25)
      context.stroke()
    }
  }
  context.restore()
}

const paintGrave: Painter = (context, _, { since }) => {
  const bend = since === Infinity ? 0 : smoothstep(0, 0.25, since)
  shade(context, 0.18, 0.62, 0.98, 0.3)
  context.fillStyle = "#8d7a5c"
  context.beginPath()
  context.ellipse(0, 0.62, 0.9, 0.3, 0, 0, TAU)
  context.fill()
  context.fillStyle = "#7f8b91"
  context.beginPath()
  context.moveTo(-0.44, 0.58)
  context.lineTo(-0.44, -0.42)
  context.arc(0.06, -0.42, 0.5, Math.PI, 0)
  context.lineTo(0.56, 0.58)
  context.fill()
  context.fillStyle = "#a9b4b8"
  context.beginPath()
  context.moveTo(-0.54, 0.6)
  context.lineTo(-0.54, -0.42)
  context.arc(-0.04, -0.42, 0.5, Math.PI, 0)
  context.lineTo(0.46, 0.6)
  context.fill()
  // Here lies a pointer.
  context.fillStyle = "#6d797f"
  context.save()
  context.translate(-0.15, -0.5)
  context.scale(0.029, 0.029)
  tracePointer(context)
  context.fill()
  context.restore()
  context.strokeStyle = "#8b979c"
  context.lineWidth = 0.035
  for (const [y, half] of [[0.16, 0.24], [0.29, 0.16]]) {
    context.beginPath()
    context.moveTo(-0.04 - half, y)
    context.lineTo(-0.04 + half, y)
    context.stroke()
  }
  const flowers: [number, number, string, number][] = [
    [-0.34, 0.42, "#e8e0f0", -0.3],
    [-0.12, 0.34, "#d85a7a", 0.05],
    [0.12, 0.4, "#f5d36b", 0.35],
  ]
  for (const [x, height, color, lean] of flowers) {
    const angle = lerp(lean * 0.6, lean < 0 ? -1.5 : 1.5, bend)
    const [tx, ty] = [x + Math.sin(angle) * height, 0.8 - Math.cos(angle) * height * 0.95]
    context.strokeStyle = "#3f6b45"
    context.lineWidth = 0.035
    context.beginPath()
    context.moveTo(x, 0.8)
    context.quadraticCurveTo(x, 0.8 - height * 0.5, tx, ty)
    context.stroke()
    context.fillStyle = color
    for (let petal = 0; petal < 6; petal++) {
      const turn = (petal / 6) * TAU
      context.beginPath()
      context.arc(tx + Math.cos(turn) * 0.06, ty + Math.sin(turn) * 0.06, 0.05, 0, TAU)
      context.fill()
    }
    context.fillStyle = "#7a4a12"
    context.beginPath()
    context.arc(tx, ty, 0.036, 0, TAU)
    context.fill()
  }
}

/** The arrow everybody knows, about 12 units wide and 19 high, its tip in the corner. */
export function tracePointer(context: CanvasRenderingContext2D): void {
  context.beginPath()
  context.moveTo(0, 0)
  context.lineTo(0, 16.6)
  context.lineTo(3.8, 13)
  context.lineTo(6.6, 19.2)
  context.lineTo(9.4, 18)
  context.lineTo(6.7, 12)
  context.lineTo(12, 11.8)
  context.closePath()
}

const PAINTERS: Record<ThingId, Painter> = { nothing: () => {}, crate: paintCrate, puddle: paintPuddle, cards: paintCards, cat: paintCat, grave: paintGrave }

export function paintThing(context: CanvasRenderingContext2D, id: ThingId, center: Point, radius: number, time: number, mood: Mood = CALM): void {
  context.save()
  context.translate(center.x, center.y)
  context.scale(radius, radius)
  context.lineJoin = "round"
  PAINTERS[id](context, time, mood)
  context.restore()
}
