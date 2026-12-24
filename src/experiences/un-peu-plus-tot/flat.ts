import { clamp, TAU } from "../../shared/math.ts"
import type { Box } from "../../shared/postcard.ts"
import { COLORS, PAGE } from "./colors.ts"
import { EVERYBODY, type Life, ringsAt, SECONDS } from "./life.ts"

/** The page as it was at one second, inside a box. */
export function paintPage(context: CanvasRenderingContext2D, box: Box, life: Life, second: number): void {
  const { width, height } = life.page
  const scale = Math.min(box.width / (width * 2), box.height / (height * 2))
  context.save()
  context.translate(box.x + box.width / 2, box.y + box.height / 2)
  context.beginPath()
  context.rect(-width * scale, -height * scale, width * scale * 2, height * scale * 2)
  context.fillStyle = PAGE
  context.fill()
  context.clip()
  for (const { x, y, r, alpha, by } of ringsAt(life.rings, second)) {
    context.strokeStyle = COLORS[by]
    context.globalAlpha = alpha
    context.lineWidth = Math.max(1, scale * 0.009)
    context.beginPath()
    context.arc(x * scale, -y * scale, r * scale, 0, TAU)
    context.stroke()
  }
  context.globalAlpha = 1
  for (const who of EVERYBODY) {
    const { x, y, r } = life.at(who, second)
    if (r <= 0) continue
    context.fillStyle = COLORS[who]
    context.beginPath()
    context.arc(x * scale, -y * scale, r * scale, 0, TAU)
    context.fill()
  }
  context.restore()
}

/** Slices drawn for each second when there is no 3D: enough to read a shape. */
const DENSITY = 9

/** Without WebGL: the same slices, laid one behind the other by hand. `opened` spreads them. */
export function paintPile(context: CanvasRenderingContext2D, box: Box, life: Life, second: number, opened: number): void {
  const { width, height } = life.page
  const isWide = width >= height
  // A page seen from the side gets thinner in the direction of time.
  const thin = 1 - 0.72 * opened
  const across = isWide ? { x: thin, y: 1 } : { x: 1, y: thin }
  const lean = 0.16 * opened
  const long = (isWide ? box.width : box.height) * 0.72 * opened
  const scale = isWide ? Math.min((box.width - long) / (width * 2 * thin), box.height / (height * 2 + width * 2 * lean)) : Math.min(box.width / (width * 2 + height * 2 * lean), (box.height - long) / (height * 2 * thin))
  const place = (x: number, y: number, at: number): [number, number] => {
    const along = (at / SECONDS - 0.5) * long
    const left = box.x + box.width / 2 + (isWide ? along + x * across.x * scale : (x + y * lean) * scale)
    const top = box.y + box.height / 2 - (isWide ? (y + x * lean) * scale : along + y * across.y * scale)
    return [left, top]
  }
  const frame = (at: number, fill: string, line: string): void => {
    context.beginPath()
    for (const [x, y] of [[-width, -height], [width, -height], [width, height], [-width, height]]) context.lineTo(...place(x, y, at))
    context.closePath()
    context.fillStyle = fill
    context.fill()
    context.strokeStyle = line
    context.stroke()
  }
  context.save()
  context.lineWidth = 1
  const slices = opened > 0 ? SECONDS * DENSITY : 0
  frame(0, "rgba(255,255,255,0.35)", "rgba(255,255,255,0.8)")
  for (let i = 0; i <= slices; i++) {
    const at = opened > 0 ? (i / slices) * SECONDS : second
    for (const who of EVERYBODY) {
      const { x, y, r } = life.at(who, at)
      if (r <= 0) continue
      const [left, top] = place(x, y, at)
      const before = life.at(who, Math.max(0, at - SECONDS / slices))
      if (i && before.r > 0) {
        // Whoever went fast left a trace between two slices.
        context.strokeStyle = COLORS[who]
        context.lineWidth = Math.min(before.r, r) * 2 * thin * scale
        context.lineCap = "round"
        context.beginPath()
        context.moveTo(...place(before.x, before.y, at - SECONDS / slices))
        context.lineTo(left, top)
        context.stroke()
        context.lineWidth = 1
      }
      context.beginPath()
      context.ellipse(left, top, r * across.x * scale, r * across.y * scale, 0, 0, TAU)
      context.fillStyle = COLORS[who]
      context.fill()
      if (i % DENSITY === 0) {
        context.strokeStyle = "rgba(51,25,31,0.18)"
        context.stroke()
      }
    }
  }
  frame(clamp(second, 0, SECONDS), "rgba(255,255,255,0.3)", "#ffffff")
  context.restore()
}
