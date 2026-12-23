import { lerp, TAU } from "../../shared/math.ts"
import type { DeviceId } from "./thrust.ts"

type Point = [x: number, y: number, z: number]
type Flat = [x: number, y: number]

export interface Pose {
  /** Turn around the vertical axis: at 0 the screen faces us, further on it faces the left. */
  turn: number
  roll: number
}

export const FLIGHT: Pose = { turn: 1.02, roll: 0 }

/** Width, height and thickness of the slab that holds the screen. The tallest side is about one unit. */
const SLABS: Record<DeviceId, { width: number; height: number; depth: number; rim: number; corner: number }> = {
  phone: { width: 0.48, height: 1, depth: 0.055, rim: 0.022, corner: 0.075 },
  tablet: { width: 0.75, height: 1, depth: 0.045, rim: 0.045, corner: 0.06 },
  laptop: { width: 1.18, height: 0.76, depth: 0.03, rim: 0.035, corner: 0.035 },
  monitor: { width: 1.5, height: 0.86, depth: 0.05, rim: 0.03, corner: 0.02 },
}

/** Seen slightly from above. */
const PITCH = 0.2
const EYE = 4.2

function project([x, y, z]: Point, { turn, roll }: Pose): Flat {
  const [rx, ry] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)]
  const sx = rx * Math.cos(turn) - z * Math.sin(turn)
  const depth = rx * Math.sin(turn) + z * Math.cos(turn)
  const sy = ry * Math.cos(PITCH) - depth * Math.sin(PITCH)
  const near = ry * Math.sin(PITCH) + depth * Math.cos(PITCH)
  const scale = EYE / (EYE - near)
  return [sx * scale, -sy * scale]
}

function roundedOutline(width: number, height: number, corner: number, z: number): Point[] {
  const points: Point[] = []
  for (let i = 0; i < 4; i++) {
    const [sx, sy] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i]
    for (let k = 0; k <= 5; k++) {
      const angle = (i + k / 5) * (TAU / 4)
      points.push([sx * (width / 2 - corner) + Math.cos(angle) * corner, sy * (height / 2 - corner) + Math.sin(angle) * corner, z])
    }
  }
  return points
}

/** Outline of a solid without hollows, from all its corners. */
function hull(points: Flat[]): Flat[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: Flat[]) => {
    const kept: Flat[] = []
    for (const point of list) {
      while (kept.length > 1) {
        const [a, b] = kept.slice(-2)
        if ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]) > 0) break
        kept.pop()
      }
      kept.push(point)
    }
    return kept.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

function tracePolygon(context: CanvasRenderingContext2D, points: Flat[]): void {
  context.beginPath()
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)))
  context.closePath()
}

export interface Shine {
  /** Light given by the screen, from 0 to 1. */
  light: number
  /** Whether the space around is dark. */
  isDark: boolean
  time: number
  /** How far the light can be followed, in heights of the device. */
  reach: number
}

/** Draws a device around the origin, one unit high, its light leaving by the front. `line` is in the same unit. */
export function paintDevice(context: CanvasRenderingContext2D, id: DeviceId, pose: Pose, { light, isDark, time, reach }: Shine, line: number): void {
  const { width, height, depth, rim, corner } = SLABS[id]
  const flat = (point: Point) => project(point, pose)
  const ink = isDark ? "#ffffff" : "#000000"
  const solid = (points: Point[]) => {
    tracePolygon(context, hull(points.map(flat)))
    context.fillStyle = "#161616"
    context.fill()
    context.stroke()
  }
  context.save()
  context.lineJoin = context.lineCap = "round"
  context.lineWidth = line
  context.strokeStyle = isDark ? "#8c8c8c" : "#000000"
  if (id === "monitor") {
    solid([[-0.07, -0.2, -depth], [0.07, -0.2, -depth], [-0.07, -0.72, -depth - 0.04], [0.07, -0.72, -depth - 0.04], [0.07, -0.72, -depth - 0.08]])
    solid(roundedOutline(0.6, 0.36, 0.05, 0).map(([x, y]) => [x, -0.72, y - 0.1]))
  }
  solid([...roundedOutline(width, height, corner, 0), ...roundedOutline(width, height, corner, -depth)])
  const glass = roundedOutline(width - rim * 2, height - rim * 2, Math.max(0.008, corner - rim), 0.002).map(flat)
  tracePolygon(context, glass)
  const level = Math.round(lerp(38, 255, light))
  context.fillStyle = `rgb(${level},${level},${level})`
  context.fill()
  if (id === "laptop") {
    const base = (y: number) => roundedOutline(width, 0.8, corner, 0).map(([x, z]): Point => [x, y, z + 0.4])
    solid([...base(-height / 2), ...base(-height / 2 - 0.035)])
    context.save()
    context.strokeStyle = "#8c8c8c"
    for (let row = 0; row < 4; row++) {
      const [from, to] = [flat([-width * 0.42, -height / 2, 0.14 + row * 0.09]), flat([width * 0.42, -height / 2, 0.14 + row * 0.09])]
      context.beginPath()
      context.moveTo(...from)
      context.lineTo(...to)
      context.stroke()
    }
    context.restore()
  }
  if (light > 0.004) {
    if (isDark) paintGlow(context, glass, light, reach)
    paintLight(context, flat, width - rim * 2, height - rim * 2, ink, light, time, reach, line)
  }
  context.restore()
}

/** In the dark, the space in front of the screen is a little brighter. */
function paintGlow(context: CanvasRenderingContext2D, glass: Flat[], light: number, reach: number): void {
  const [left, right] = [Math.min(...glass.map(([x]) => x)), Math.max(...glass.map(([x]) => x))]
  const [top, bottom] = [Math.min(...glass.map(([, y]) => y)), Math.max(...glass.map(([, y]) => y))]
  const far = left - reach
  const gradient = context.createLinearGradient(right, 0, far, 0)
  gradient.addColorStop(0, `rgba(255,255,255,${0.34 * light})`)
  gradient.addColorStop(0.45, `rgba(255,255,255,${0.09 * light})`)
  gradient.addColorStop(1, "rgba(255,255,255,0)")
  const highest = glass.findIndex(([, y]) => y === top)
  const lowest = glass.findIndex(([, y]) => y === bottom)
  tracePolygon(context, [glass[highest], glass[lowest], [far, bottom + reach * 0.5], [far, top - reach * 0.5]])
  context.fillStyle = gradient
  context.fill()
}

/** Grains of light, leaving in every direction in front of the screen, the straight ones carrying the most. */
function paintLight(context: CanvasRenderingContext2D, flat: (point: Point) => Flat, width: number, height: number, ink: string, light: number, time: number, reach: number, line: number): void {
  context.strokeStyle = ink
  const count = 64
  for (let i = 0; i < count; i++) {
    const [u, v, w] = [i * 0.754877, i * 0.569841, i * 0.380277].map((value) => (value % 1) - 0.5)
    const [side, rise] = [u * 1.5, w * 1.5]
    const travel = (time * 0.42 + i * 0.618034) % 1
    const at = (length: number): Point => [u * width * 0.92 + side * length * 0.6, v * height * 0.92 + rise * length * 0.6, 0.02 + length]
    const near = travel * reach
    context.globalAlpha = light * Math.sin(Math.min(1, travel * 6) * (Math.PI / 2)) * (1 - travel) * (1 - Math.hypot(side, rise) * 0.55) * 0.95
    context.lineWidth = line * 1.15
    context.beginPath()
    context.moveTo(...flat(at(near)))
    context.lineTo(...flat(at(near + 0.075)))
    context.stroke()
  }
  context.globalAlpha = 1
}
