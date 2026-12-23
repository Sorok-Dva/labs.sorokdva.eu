import { clamp, smoothstep } from "../../shared/math.ts"
import { BODY, type Box } from "../../shared/postcard.ts"
import { createRandom } from "../../shared/random.ts"
import { FLIGHT, paintDevice } from "./device.ts"
import { PAINTERS } from "./landmarks.ts"
import { type DeviceId, type Landmark, LANDMARKS, type LandmarkId } from "./thrust.ts"

export interface View {
  device: DeviceId
  /** Metres covered since the device was let go. */
  distance: number
  /** What is being crossed. */
  goal: Landmark
  /** Pixels for a metre. */
  scale: number
  /** Light given by the screen, from 0 to 1. */
  light: number
  isDark: boolean
  time: number
  /** 0 while the device has not been let go, 1 once it is on its way. */
  launch: number
  /** How far back the eye has gone, in moments of the past. Zero until the screen can go no further. */
  rewind?: number
  ink: string
  ground: string
}

/** What is written next to the finish line: a name, then a size. */
export type Captions = { start: string } & Record<LandmarkId, [name: string, size: string]>

const START = 0.13

/** Height of the things that are not about as high as they are long. */
const HEIGHTS: Partial<Record<LandmarkId, number>> = { dna: 0.7, bacterium: 0.45, hair: 0.7, ant: 0.45, guitar: 0.4, bus: 0.35, tower: 0.42, paris: 0.8, moon: 0.4, sun: 0.3, galaxy: 0.5, group: 0.6, laniakea: 0.7, web: 0.8 }

/** Pixels for a metre when the whole of a thing has to be seen. */
export function scaleFor({ id, size }: Landmark, box: Box): number {
  return Math.min(box.width * 0.72, (box.height * 0.84) / (HEIGHTS[id] ?? 1)) / size
}

interface Star {
  x: number
  y: number
  size: number
  depth: number
}
const random = createRandom(42)
const STARS: Star[] = Array.from({ length: 168 }, () => ({ x: random(), y: random(), size: 0.5 + random() ** 3 * 1.1, depth: 0.25 + random() * 0.75 }))

/** `drift` is how far the sky has gone by, in widths. `haste` stretches the stars, from 0 to 1. None of them goes over the `quiet` parts. */
export function paintSky(context: CanvasRenderingContext2D, width: number, height: number, ink: string, drift: number, haste: number, quiet: readonly Box[] = []): void {
  context.save()
  context.strokeStyle = ink
  context.lineCap = "round"
  for (const { x, y, size, depth } of STARS) {
    const at = ((((x - drift * depth) % 1) + 1) % 1) * (width + 80) - 40
    if (quiet.some((part) => y * height > part.y - 6 && y * height < part.y + part.height + 6 && at > part.x - 40 && at < part.x + part.width)) continue
    context.globalAlpha = 0.2 + depth * 0.4
    context.lineWidth = size * 1.7
    context.beginPath()
    context.moveTo(at, y * height)
    context.lineTo(at + 0.01 + haste * depth * 34, y * height)
    context.stroke()
  }
  context.restore()
}

function write(context: CanvasRenderingContext2D, text: string, x: number, y: number, ground: string): void {
  context.save()
  context.strokeStyle = ground
  context.lineWidth = 6
  context.globalAlpha = 1
  context.strokeText(text, x, y)
  context.restore()
  context.fillText(text, x, y)
}

/** Galaxies going back to where they come from, all of them at once, until there is a single point left. */
function paintRewind(context: CanvasRenderingContext2D, box: Box, position: number, line: number): void {
  const [x, y] = [box.x + box.width * 0.4, box.y + box.height * 0.3]
  const spread = Math.max(0, 1 - position / 9) ** 1.6 * Math.hypot(box.width, box.height) * 0.62
  for (const star of STARS) {
    const [dx, dy] = [star.x - 0.5, star.y - 0.5]
    context.globalAlpha = 0.25 + star.depth * 0.6
    context.beginPath()
    context.arc(x + dx * 2 * spread, y + dy * 2 * spread, star.size * line * 0.8, 0, Math.PI * 2)
    context.fill()
  }
  context.globalAlpha = smoothstep(7.5, 9, position)
  context.beginPath()
  context.arc(x, y, line * 3, 0, Math.PI * 2)
  context.fill()
}

/**
 * The start on the left, the device on its way, and in front of it the end of the thing it is crossing.
 * Everything is to scale but the device itself.
 */
export function paintVoyage(context: CanvasRenderingContext2D, box: Box, view: View, captions: Captions, fontSize: number): void {
  const { distance, goal, scale, launch, ink, ground } = view
  const start = box.x + box.width * START
  const way = box.y + box.height * 0.48
  const line = Math.max(1.2, Math.min(box.width, box.height) * 0.0028)
  const presence = smoothstep(0.55, 1, launch)
  const position = start + distance * scale
  context.save()
  context.strokeStyle = context.fillStyle = ink
  context.lineJoin = context.lineCap = "round"
  context.font = `500 ${fontSize}px ${BODY}`
  context.textBaseline = "alphabetic"
  if (view.rewind) {
    paintRewind(context, box, view.rewind, line)
    context.globalAlpha = 1
  } else if (presence > 0) {
    context.save()
    context.beginPath()
    context.rect(box.x, box.y, box.width, box.height)
    context.clip()
    for (const { id, size } of LANDMARKS) {
      const pixels = size * scale
      const isGoal = id === goal.id
      // What comes after the goal only shows once it is its turn.
      if (size > goal.size) break
      const alpha = smoothstep(8, 24, pixels) * (isGoal ? 1 - smoothstep(box.width * 1.5, box.width * 4, pixels) : 0.75) * presence * 0.72
      if (alpha <= 0) continue
      context.save()
      context.globalAlpha = alpha
      context.translate(start, way)
      context.scale(pixels, pixels)
      context.lineWidth = line / pixels
      PAINTERS[id](context, line / pixels, box.height / pixels)
      context.restore()
    }
    const finish = start + goal.size * scale
    context.lineWidth = line
    for (const [x, reach] of [[start, 0.2], [finish, 0.4]]) {
      context.globalAlpha = 0.85 * presence
      context.setLineDash([line * 3, line * 4])
      context.beginPath()
      context.moveTo(x, way - box.height * reach)
      context.lineTo(x, box.y + box.height - (x === start ? fontSize * 3.1 : 0))
      context.stroke()
    }
    context.setLineDash([])
    context.globalAlpha = presence
    context.lineWidth = line * 3.2
    context.beginPath()
    context.moveTo(start, way)
    context.lineTo(Math.max(start, position), way)
    context.stroke()
    // Names under the lines: the end first, the start only if there is room left for it.
    const [name, size] = captions[goal.id]
    const widest = Math.max(context.measureText(name).width, context.measureText(size).width)
    const floor = box.y + box.height - fontSize * 1.6
    const labelX = Math.max(box.x + 4, finish - widest - fontSize * 0.6)
    if (labelX < box.x + box.width) {
      write(context, name, labelX, floor, ground)
      write(context, size, labelX, floor + fontSize * 1.3, ground)
    }
    const startWidth = context.measureText(captions.start).width
    const startX = Math.max(box.x + 4, start - startWidth / 2)
    if (startX + startWidth + fontSize < labelX) write(context, captions.start, startX, floor, ground)
    context.restore()
  }
  // Large and still before it is let go, then small enough to leave room for the way.
  const big = Math.min(box.height * 0.62, box.width * (view.device === "phone" ? 0.72 : 0.5))
  const small = clamp(box.height * 0.2, 58, 128)
  const eased = smoothstep(0, 1, launch)
  const height = big * (small / big) ** eased
  const x = box.x + box.width * 0.6 + (position - box.x - box.width * 0.6) * eased
  const y = box.y + box.height * 0.5 + (way - box.y - box.height * 0.5) * eased + Math.sin(view.time * 0.7) * height * 0.03
  context.translate(x, y)
  context.scale(height, height)
  const sway = 1 - eased * 0.7
  paintDevice(
    context,
    view.device,
    { turn: FLIGHT.turn + Math.sin(view.time * 0.43) * 0.09 * sway, roll: FLIGHT.roll + Math.sin(view.time * 0.31) * 0.07 * sway },
    { light: view.light, isDark: view.isDark, time: view.time, reach: 1.15 },
    Math.max(1.1, line * 0.9) / height,
  )
  context.restore()
}
