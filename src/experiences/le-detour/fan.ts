import { TAU } from "../../shared/math.ts"
import type { Box } from "../../shared/postcard.ts"
import type { Passage, Point } from "./path.ts"
import { paintThing, type ThingId } from "./things.ts"

export interface Crossing extends Passage {
  id: ThingId
  /** The path, laid from -1 to 1. */
  laid: Point[]
  /** Radius of the thing in the same unit. */
  radius: number
}

export const TINTS: Record<ThingId, string> = { nothing: "#15251d", crate: "#8a5a2b", puddle: "#2b74b3", cards: "#c22548", cat: "#d2691a", grave: "#5a686f" }

/** Every crossing laid on the same ground, around the thing that got the most room. */
export function paintFan(context: CanvasRenderingContext2D, box: Box, crossings: readonly Crossing[], center: ThingId, time: number, progress = 1): void {
  if (!crossings.length) return
  const highest = Math.max(...crossings.flatMap(({ laid }) => laid.map(({ y }) => y)), 0.35)
  const lowest = Math.min(...crossings.flatMap(({ laid }) => laid.map(({ y }) => y)), -0.32)
  const scale = Math.min(box.width / 2.12, box.height / (highest - lowest + 0.16))
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2 + ((highest + lowest) / 2) * scale
  const width = Math.max(2.5, scale * 0.011)
  const radius = crossings[0].radius * scale
  context.save()
  context.lineJoin = context.lineCap = "round"
  context.strokeStyle = "rgba(21,37,29,0.35)"
  context.lineWidth = width * 0.5
  context.setLineDash([width * 2, width * 2.4])
  context.beginPath()
  context.moveTo(x - scale, y)
  context.lineTo(x + scale, y)
  context.stroke()
  context.setLineDash([])
  paintThing(context, center, { x, y }, radius, time)
  for (const { id, laid } of crossings) {
    const visible = Math.ceil(laid.length * progress)
    if (visible < 2) continue
    context.strokeStyle = TINTS[id]
    context.lineWidth = width
    context.beginPath()
    laid.slice(0, visible).forEach((point, i) => {
      if (i) context.lineTo(x + point.x * scale, y - point.y * scale)
      else context.moveTo(x + point.x * scale, y - point.y * scale)
    })
    context.stroke()
  }
  context.fillStyle = "#15251d"
  for (const side of [-1, 1]) {
    context.beginPath()
    context.arc(x + side * scale, y, width * 2.2, 0, TAU)
    context.fill()
  }
  context.restore()
}
