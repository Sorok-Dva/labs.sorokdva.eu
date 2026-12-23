import { lerp, TAU } from "../../shared/math.ts"
import type { Legs } from "./walk.ts"

interface Leg {
  /** Where it leaves the body, and where its foot rests, for ordinary legs. */
  hip: [number, number]
  foot: [number, number]
  /** Legs move three by three: 0 or 1. */
  group: number
}

const LEGS: Leg[] = [-1, 1].flatMap((side, i) => [
  { hip: [13, side * 5], foot: [40, side * 32], group: i },
  { hip: [4, side * 6], foot: [2, side * 47], group: 1 - i },
  { hip: [-6, side * 5], foot: [-42, side * 40], group: i },
])

/** How far from the body the feet reach. */
const REACH: Record<Legs, number> = { normal: 1, stilts: 1.5, stumps: 0.62 }

/**
 * An ant seen from above, facing right, about 100 units long without its legs.
 * `walk` counts steps: at each one, three legs swing while the three others push.
 */
export function paintAnt(context: CanvasRenderingContext2D, walk: number, stride: number, legs: Legs, options: { crumb?: boolean; isMirrored?: boolean } = {}): void {
  const ink = "#2a1306"
  const reach = REACH[legs]
  const step = Math.floor(walk)
  const u = walk - step
  context.save()
  context.lineCap = context.lineJoin = "round"
  const feet = LEGS.map((leg) => {
    const isSwinging = (step + leg.group) % 2 === 0
    const swing = u * u * (3 - 2 * u)
    // A pushing foot stays on the sand while the body moves on.
    const along = isSwinging ? lerp(-stride / 2, stride / 2, swing) : lerp(stride / 2, -stride / 2, u)
    const lift = isSwinging ? Math.sin(u * Math.PI) : 0
    return { leg, lift, x: leg.foot[0] * lerp(1, reach, 0.7) + along * 0.5, y: leg.foot[1] * reach }
  })
  // Shadows first: the longer the legs, the higher the body.
  const height = 7 * reach
  // The light does not turn around with the ant.
  const aside = options.isMirrored ? -height : height
  context.strokeStyle = context.fillStyle = "rgba(94,46,10,0.28)"
  context.lineWidth = 3
  for (const { leg, x, y, lift } of feet) {
    context.beginPath()
    context.moveTo(leg.hip[0] + aside, leg.hip[1] + height)
    context.lineTo(x + lift * Math.sign(aside) * 5, y + lift * 5)
    context.stroke()
  }
  for (const [x, rx, ry] of [[-37, 21, 15], [2, 16, 7.5], [32, 12.5, 11]]) {
    context.beginPath()
    context.ellipse(x + aside, height, rx, ry, 0, 0, TAU)
    context.fill()
  }
  for (const { leg, x, y, lift } of feet) {
    const [hx, hy] = leg.hip
    const side = Math.sign(hy)
    // The knee is above the body: from here it only looks pushed outwards.
    const kx = lerp(hx, x, 0.42) + (x - hx) * 0.06
    const ky = lerp(hy, y, 0.5) + side * (7 + lift * 4)
    context.strokeStyle = ink
    context.lineWidth = 4.2
    context.beginPath()
    context.moveTo(hx, hy)
    context.lineTo(kx, ky)
    context.stroke()
    const cut = legs === "stilts" ? 0.46 : 1
    const [tx, ty] = [lerp(kx, x, cut), lerp(ky, y, cut)]
    context.lineWidth = 2.8
    context.beginPath()
    context.moveTo(kx, ky)
    context.lineTo(tx, ty)
    context.stroke()
    if (legs === "stilts") {
      // A bristle, and a drop of glue where it holds.
      context.strokeStyle = "#fff3d0"
      context.lineWidth = 3
      context.beginPath()
      context.moveTo(lerp(kx, x, 0.24), lerp(ky, y, 0.24))
      context.lineTo(x, y)
      context.stroke()
      context.fillStyle = "#b8442a"
      context.beginPath()
      context.arc(tx, ty, 3.4, 0, TAU)
      context.fill()
    } else if (legs === "stumps") {
      context.fillStyle = "#b8442a"
      context.beginPath()
      context.arc(x, y, 3.2, 0, TAU)
      context.fill()
    }
  }
  const sway = Math.sin(walk * Math.PI) * 0.05
  context.fillStyle = ink
  context.save()
  context.rotate(sway)
  context.beginPath()
  context.ellipse(-37, 0, 21, 14.5, 0, 0, TAU)
  context.fill()
  context.beginPath()
  context.ellipse(-13, 0, 4.5, 4, 0, 0, TAU)
  context.fill()
  context.fillStyle = "#7a2d10"
  context.beginPath()
  context.ellipse(4, 0, 15.5, 7, 0, 0, TAU)
  context.fill()
  context.fillStyle = ink
  context.beginPath()
  context.ellipse(31, 0, 12.5, 11, 0, 0, TAU)
  context.fill()
  context.fillStyle = "rgba(255,240,214,0.5)"
  context.beginPath()
  context.ellipse(-42, -6, 9, 3, 0.15, 0, TAU)
  context.ellipse(28, -5, 4, 1.8, 0.2, 0, TAU)
  context.fill()
  context.strokeStyle = ink
  context.lineWidth = 2.4
  for (const side of [-1, 1]) {
    const beat = Math.sin(walk * Math.PI * 1.3 + side) * 4
    context.beginPath()
    context.moveTo(39, side * 5)
    context.lineTo(50, side * 15 + beat * 0.4)
    context.lineTo(67, side * 13 + beat)
    context.stroke()
  }
  context.restore()
  if (options.crumb) paintCrumb(context, 49, 0, 9)
  context.restore()
}

export function paintCrumb(context: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  context.save()
  context.translate(x, y)
  context.fillStyle = "rgba(94,46,10,0.28)"
  context.beginPath()
  context.ellipse(radius * 0.35, radius * 0.45, radius, radius * 0.9, 0, 0, TAU)
  context.fill()
  context.fillStyle = "#fff1cf"
  context.strokeStyle = "#c98d45"
  context.lineWidth = radius * 0.16
  context.beginPath()
  for (let i = 0; i <= 9; i++) {
    const angle = (i / 9) * TAU
    const r = radius * (0.84 + ((i * 7) % 5) * 0.06)
    if (i) context.lineTo(Math.cos(angle) * r, Math.sin(angle) * r)
    else context.moveTo(r, 0)
  }
  context.fill()
  context.stroke()
  context.restore()
}
