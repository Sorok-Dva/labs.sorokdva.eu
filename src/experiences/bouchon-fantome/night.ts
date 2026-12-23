import { clamp, smoothstep, TAU } from "../../shared/math.ts"

export interface Taillights {
  /** Metres in front of the driver's eyes. */
  distance: number
  isBraking: boolean
  /** Driven by the machine: white lights on the roof, so that it is never mistaken for somebody. */
  isMachine: boolean
}

const EYE = 1.35
const LANE = 3.6
const FAR = 520

/** The road winds and rolls gently, always the same way, so that the line of cars ahead can be seen. */
const bend = (s: number): number => 26 * Math.sin(s / 128) + 11 * Math.sin(s / 61 + 1.3)
const rise = (s: number): number => 3.4 * Math.sin(s / 97 + 0.6) + 1.3 * Math.sin(s / 41)
const slope = (f: (s: number) => number, s: number): number => (f(s + 0.5) - f(s - 0.5)) / 1

interface Projection {
  x: number
  y: number
  /** Pixels per metre at that distance. */
  scale: number
}

/** Paints what a driver sees at `position` metres along the road. */
export function paintNight(context: CanvasRenderingContext2D, width: number, height: number, position: number, cars: readonly Taillights[], time: number): void {
  const horizon = height * 0.46
  const focal = Math.max(width * 0.62, height * 0.75)
  const [heading, pitch] = [slope(bend, position), slope(rise, position)]
  const project = (distance: number, side: number, up = 0): Projection => {
    const scale = focal / distance
    const x = bend(position + distance) - bend(position) - heading * distance + side
    const y = EYE - up - (rise(position + distance) - rise(position) - pitch * distance)
    return { x: width / 2 + x * scale, y: horizon + y * scale, scale }
  }

  const sky = context.createLinearGradient(0, 0, 0, horizon * 1.15)
  sky.addColorStop(0, "#1d1440")
  sky.addColorStop(0.55, "#4a2a68")
  sky.addColorStop(0.85, "#a04a72")
  sky.addColorStop(1, "#e08268")
  context.fillStyle = sky
  context.fillRect(0, 0, width, height)

  // Hills turn with the road: far away, only the heading counts.
  const turn = heading * focal
  for (const [base, amplitude, color, speed] of [[0.012, 0.05, "#5b2f62", 0.5], [-0.004, 0.032, "#38204f", 0.8]] as const) {
    context.fillStyle = color
    context.beginPath()
    context.moveTo(0, height)
    for (let x = 0; x <= width + 12; x += 12) {
      const u = (x + turn * speed) / width
      const crest = Math.sin(u * 5.1 + speed * 9) * 0.5 + Math.sin(u * 12.7 + speed * 4) * 0.3 + Math.sin(u * 27 + speed) * 0.1
      context.lineTo(x, horizon - (base + amplitude * (0.6 + crest * 0.6)) * height)
    }
    context.lineTo(width, height)
    context.fill()
  }
  context.fillStyle = "#1a1132"
  context.fillRect(0, horizon + height * 0.004, width, height)

  // The road, from far to near, each strip hiding what is behind it.
  const steps: number[] = []
  // It starts below the edge of the screen, also on a tall one.
  const nearest = Math.min(2.1, ((EYE * focal) / (height - horizon)) * 0.88)
  for (let distance = nearest; distance < FAR; distance *= 1.045) steps.push(distance)
  const strip = (from: number, to: number, left: number, right: number, color: string) => {
    const [a, b, c, d] = [project(from, left), project(from, right), project(to, right), project(to, left)]
    context.fillStyle = color
    context.beginPath()
    context.moveTo(a.x, a.y)
    context.lineTo(b.x, b.y)
    context.lineTo(c.x, c.y)
    context.lineTo(d.x, d.y)
    context.fill()
  }
  const sorted = [...cars].filter(({ distance }) => distance > 1 && distance < FAR).sort((a, b) => b.distance - a.distance)
  let next = 0
  for (let i = steps.length - 2; i >= 0; i--) {
    const [near, far] = [steps[i], steps[i + 1]]
    strip(near, far, -60, 60, i % 2 ? "#1c1337" : "#1b1235")
    strip(near, far, -LANE * 0.62 - 0.4, LANE * 1.72, "#2c2147")
    strip(near, far, -LANE * 0.62, -LANE * 0.62 + 0.14, "#cbb9e6")
    strip(near, far, LANE * 1.62, LANE * 1.62 + 0.14, "#cbb9e6")
    // Dashes are painted on the ground: 3 metres long, every 10 metres.
    for (let dash = Math.ceil((position + near - 3) / 10) * 10; dash < position + far; dash += 10) {
      const [from, to] = [Math.max(near, dash - position), Math.min(far, dash + 3 - position)]
      if (to > from) strip(from, to, LANE * 0.5, LANE * 0.5 + 0.13, "#cbb9e6")
    }
    for (let post = Math.ceil((position + near) / 25) * 25; post < position + far; post += 25) {
      for (const side of [-LANE * 0.62 - 1.1, LANE * 1.72 + 0.8]) {
        const foot = project(post - position, side)
        const top = project(post - position, side, 0.85)
        context.strokeStyle = "#7d6a9e"
        context.lineWidth = Math.max(0.8, foot.scale * 0.09)
        context.beginPath()
        context.moveTo(foot.x, foot.y)
        context.lineTo(top.x, top.y)
        context.stroke()
        context.fillStyle = side < 0 ? "#ffd9a0" : "#ffffff"
        context.fillRect(top.x - top.scale * 0.05, top.y, Math.max(1.2, top.scale * 0.1), Math.max(1.4, top.scale * 0.2))
      }
    }
    for (; next < sorted.length && sorted[next].distance >= near; next++) paintCar(context, project(sorted[next].distance, 0), sorted[next], time)
  }
  for (; next < sorted.length; next++) paintCar(context, project(Math.max(1.6, sorted[next].distance), 0), sorted[next], time)

  // Our own headlights on the road.
  context.save()
  context.translate(width / 2, height * 0.99)
  context.scale(Math.max(width * 0.42, height * 0.36), height * 0.42)
  const beam = context.createRadialGradient(0, 0, 0, 0, 0, 1)
  beam.addColorStop(0, "rgba(255,236,200,0.2)")
  beam.addColorStop(0.7, "rgba(255,236,200,0.09)")
  beam.addColorStop(1, "rgba(255,236,200,0)")
  context.fillStyle = beam
  context.fillRect(-1, -1, 2, 2)
  context.restore()
}

function paintCar(context: CanvasRenderingContext2D, { x, y, scale }: Projection, { distance, isBraking, isMachine }: Taillights, time: number): void {
  const [w, h] = [1.78 * scale, 1.42 * scale]
  const ink = clamp(1.25 - distance / 420, 0.35, 1)
  if (scale > 5) {
    context.fillStyle = "rgba(10,5,24,0.55)"
    context.beginPath()
    context.ellipse(x, y, w * 0.6, h * 0.1, 0, 0, TAU)
    context.fill()
    context.fillStyle = "#0e0820"
    for (const side of [-1, 1]) context.fillRect(x + side * w * 0.36 - w * 0.08, y - h * 0.2, w * 0.16, h * 0.2)
    context.fillStyle = isMachine ? "#5d5876" : "#2a1b4c"
    context.beginPath()
    context.roundRect(x - w / 2, y - h * 0.66, w, h * 0.54, w * 0.07)
    context.fill()
    context.beginPath()
    context.moveTo(x - w * 0.42, y - h * 0.62)
    context.lineTo(x - w * 0.31, y - h * 0.97)
    context.quadraticCurveTo(x, y - h * 1.03, x + w * 0.31, y - h * 0.97)
    context.lineTo(x + w * 0.42, y - h * 0.62)
    context.fill()
    context.fillStyle = "#c06a7a"
    context.beginPath()
    context.moveTo(x - w * 0.35, y - h * 0.65)
    context.lineTo(x - w * 0.265, y - h * 0.91)
    context.quadraticCurveTo(x, y - h * 0.95, x + w * 0.265, y - h * 0.91)
    context.lineTo(x + w * 0.35, y - h * 0.65)
    context.fill()
    context.fillStyle = "#1a1032"
    context.fillRect(x - w * 0.36, y - h * 0.27, w * 0.72, h * 0.05)
    context.fillStyle = "#e9e0f7"
    context.fillRect(x - w * 0.14, y - h * 0.43, w * 0.28, h * 0.1)
  }
  const lights = [-1, 1].map((side) => [x + side * w * 0.39, y - h * 0.5] as const)
  if (isBraking) lights.push([x, y - h * 0.93])
  const size = Math.max(1.3, w * 0.075)
  for (const [lx, ly] of lights) {
    const radius = size * (isBraking ? 7.5 : 3.4)
    const glow = context.createRadialGradient(lx, ly, 0, lx, ly, radius)
    glow.addColorStop(0, `rgba(255,70,60,${(isBraking ? 0.85 : 0.45) * ink})`)
    glow.addColorStop(1, "rgba(255,50,60,0)")
    context.fillStyle = glow
    context.fillRect(lx - radius, ly - radius, radius * 2, radius * 2)
    context.fillStyle = isBraking ? "#ffe3dc" : "#ff5148"
    context.globalAlpha = ink
    context.beginPath()
    context.roundRect(lx - size, ly - size * 0.6, size * 2, size * 1.2, size * 0.4)
    context.fill()
    context.globalAlpha = 1
  }
  if (isMachine) {
    // Nobody inside: a light goes around on its roof.
    const blink = 0.55 + 0.45 * smoothstep(-0.2, 0.6, Math.sin(time * 5))
    const radius = Math.max(4, w * 0.4)
    const glow = context.createRadialGradient(x, y - h * 1.08, 0, x, y - h * 1.08, radius)
    glow.addColorStop(0, `rgba(150,225,255,${0.9 * blink})`)
    glow.addColorStop(1, "rgba(150,225,255,0)")
    context.fillStyle = glow
    context.fillRect(x - radius, y - h * 1.08 - radius, radius * 2, radius * 2)
  }
}
