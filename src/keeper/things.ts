import { TAU } from "../shared/math.ts"

/** What somebody puts down one after the other on their way out. */
export type Thing = "glasses" | "whistle" | "bell" | "watch" | "lamp"

type Paint = (context: CanvasRenderingContext2D, time: number) => void

const INK = "#3b2208"

/** Each one is drawn in a square that goes from -1 to 1. */
const PAINTS: Record<Thing, Paint> = {
  glasses(context) {
    context.lineWidth = 0.1
    context.lineCap = "round"
    for (const side of [-1, 1]) {
      context.beginPath()
      context.ellipse(side * 0.47, 0.08, 0.36, 0.33, 0, 0, TAU)
      context.globalAlpha *= 0.2
      context.fillStyle = "#fff4d6"
      context.fill()
      context.globalAlpha /= 0.2
      context.stroke()
      // The arms, folded behind.
      context.beginPath()
      context.moveTo(side * 0.82, -0.04)
      context.quadraticCurveTo(side * 0.8, -0.36, side * -0.3, -0.38 - (side > 0 ? 0.09 : 0))
      context.save()
      context.lineWidth = 0.06
      context.stroke()
      context.restore()
    }
    context.beginPath()
    context.arc(0, 0.12, 0.15, Math.PI * 1.12, Math.PI * 1.88)
    context.stroke()
    context.strokeStyle = "rgba(255,255,255,0.75)"
    context.lineWidth = 0.045
    for (const x of [-0.47, 0.47]) {
      context.beginPath()
      context.arc(x, 0.08, 0.24, Math.PI * 1.1, Math.PI * 1.42)
      context.stroke()
    }
  },
  whistle(context) {
    context.beginPath()
    context.arc(-0.28, 0.16, 0.48, 0, TAU)
    context.fill()
    context.beginPath()
    context.moveTo(-0.3, -0.32)
    context.lineTo(0.86, -0.3)
    context.lineTo(0.86, 0.02)
    context.lineTo(0.12, 0.1)
    context.lineTo(-0.1, 0.3)
    context.closePath()
    context.fill()
    context.fillStyle = INK
    context.beginPath()
    context.moveTo(-0.02, -0.34)
    context.lineTo(0.22, -0.34)
    context.lineTo(0.1, -0.1)
    context.closePath()
    context.fill()
    context.beginPath()
    context.arc(-0.28, 0.16, 0.2, 0, TAU)
    context.globalAlpha *= 0.35
    context.fill()
    context.globalAlpha /= 0.35
    context.lineWidth = 0.07
    context.beginPath()
    context.arc(-0.72, -0.34, 0.16, 0, TAU)
    context.stroke()
  },
  bell(context, time) {
    context.save()
    context.rotate(Math.sin(time * 1.8) * 0.07)
    context.beginPath()
    context.roundRect(-0.09, -0.95, 0.18, 0.5, 0.08)
    context.fill()
    context.beginPath()
    context.moveTo(-0.13, -0.5)
    context.bezierCurveTo(-0.5, -0.42, -0.42, 0.18, -0.72, 0.48)
    context.lineTo(0.72, 0.48)
    context.bezierCurveTo(0.42, 0.18, 0.5, -0.42, 0.13, -0.5)
    context.closePath()
    context.fill()
    context.beginPath()
    context.ellipse(0, 0.48, 0.72, 0.13, 0, 0, TAU)
    context.fill()
    context.fillStyle = INK
    context.beginPath()
    context.ellipse(0, 0.5, 0.6, 0.085, 0, 0, TAU)
    context.fill()
    context.restore()
    context.beginPath()
    context.arc(Math.sin(time * 1.8) * 0.12, 0.62, 0.12, 0, TAU)
    context.fill()
  },
  watch(context, time) {
    context.lineWidth = 0.08
    context.beginPath()
    context.arc(0, -0.78, 0.15, 0, TAU)
    context.stroke()
    context.beginPath()
    context.roundRect(-0.09, -0.66, 0.18, 0.2, 0.03)
    context.fill()
    context.beginPath()
    context.arc(0, 0.16, 0.66, 0, TAU)
    context.fill()
    context.beginPath()
    context.arc(0, 0.16, 0.53, 0, TAU)
    context.fillStyle = "#f7efdc"
    context.fill()
    context.strokeStyle = INK
    context.lineCap = "round"
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * TAU
      const from = i % 3 ? 0.44 : 0.38
      context.lineWidth = i % 3 ? 0.025 : 0.05
      context.beginPath()
      context.moveTo(Math.cos(angle) * from, 0.16 + Math.sin(angle) * from)
      context.lineTo(Math.cos(angle) * 0.47, 0.16 + Math.sin(angle) * 0.47)
      context.stroke()
    }
    // It has stopped, except for the hand of the seconds, that keeps trying.
    for (const [angle, reach, width] of [[-2.2, 0.24, 0.06], [-0.6, 0.36, 0.045], [2.1 + (Math.floor(time) % 2) * 0.1, 0.38, 0.018]]) {
      context.lineWidth = width
      context.beginPath()
      context.moveTo(0, 0.16)
      context.lineTo(Math.cos(angle) * reach, 0.16 + Math.sin(angle) * reach)
      context.stroke()
    }
  },
  lamp(context) {
    context.lineWidth = 0.055
    context.beginPath()
    context.arc(0, -0.5, 0.42, Math.PI * 1.02, Math.PI * 1.98)
    context.stroke()
    context.beginPath()
    context.moveTo(-0.16, -0.72)
    context.lineTo(0.16, -0.72)
    context.lineTo(0.42, -0.42)
    context.lineTo(-0.42, -0.42)
    context.closePath()
    context.fill()
    context.beginPath()
    context.roundRect(-0.46, 0.62, 0.92, 0.2, 0.05)
    context.fill()
    context.save()
    context.globalAlpha *= 0.22
    context.fillStyle = "#fff4d6"
    context.fillRect(-0.33, -0.42, 0.66, 1.04)
    context.restore()
    for (const x of [-0.36, 0.36]) {
      context.beginPath()
      context.roundRect(x - 0.045, -0.44, 0.09, 1.08, 0.02)
      context.fill()
    }
    // Put out: only the wick is left.
    context.strokeStyle = INK
    context.lineWidth = 0.05
    context.beginPath()
    context.moveTo(0, 0.62)
    context.lineTo(0, 0.3)
    context.stroke()
    context.beginPath()
    context.roundRect(-0.12, 0.44, 0.24, 0.18, 0.03)
    context.fill()
  },
}

/** Brass, like everything that belongs to the furniture: the same light goes over it. */
export function paintThing(context: CanvasRenderingContext2D, thing: Thing, x: number, y: number, radius: number, time: number, alpha = 1): void {
  const glint = 0.5 + 0.5 * Math.sin(time * 2.1)
  context.save()
  context.globalAlpha *= alpha
  context.translate(x, y)
  context.scale(radius, radius)
  const brass = context.createLinearGradient(-0.8, -1, 0.9, 1)
  brass.addColorStop(0, "#8a5516")
  brass.addColorStop(0.3, "#e0ab5c")
  brass.addColorStop(0.42 + glint * 0.16, "#fff4d6")
  brass.addColorStop(0.75, "#cf9340")
  brass.addColorStop(1, "#6d4212")
  context.fillStyle = context.strokeStyle = brass
  PAINTS[thing](context, time)
  context.restore()
}
