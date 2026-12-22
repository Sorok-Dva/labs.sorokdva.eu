import { clamp, lerp, TAU } from "../../shared/math.ts"
import { createRandom, gaussian, type Random } from "../../shared/random.ts"

export const BEAST_CANVAS = { width: 512, height: 512 }

interface Antler {
  x1: number
  y1: number
  x2: number
  y2: number
  width: number
  bloom: boolean
}

/** A quadruped invented from a seed. Its antlers follow the same rule as the trees. */
export class Beast {
  readonly canvas = document.createElement("canvas")
  private readonly context: CanvasRenderingContext2D
  private readonly body: number
  private readonly legs: number
  private readonly girth: number
  private readonly neck: number
  private readonly neckAngle: number
  private readonly tail: number
  private readonly antlers: Antler[] = []
  private readonly hue: string
  private step = 0
  private alert = 0

  constructor(seed: number, hue: string) {
    const random = createRandom(seed)
    this.canvas.width = BEAST_CANVAS.width
    this.canvas.height = BEAST_CANVAS.height
    this.context = this.canvas.getContext("2d")!
    this.hue = hue
    this.body = 105 + random() * 55
    this.legs = 95 + random() * 70
    this.girth = 25 + random() * 14
    this.neck = 50 + random() * 45
    this.neckAngle = -1.05 - random() * 0.3
    this.tail = 14 + random() * 60
    this.growAntlers(random)
  }

  private growAntlers(random: Random): void {
    const grow = (x: number, y: number, angle: number, length: number, width: number, depth: number) => {
      const x2 = x + Math.cos(angle) * length
      const y2 = y + Math.sin(angle) * length
      this.antlers.push({ x1: x, y1: y, x2, y2, width, bloom: depth > 2 && random() < 0.5 })
      if (depth === 5) return
      const count = random() < 0.25 ? 1 : 2
      for (let i = 0; i < count; i++) grow(x2, y2, angle + (i ? 1 : -1) * (0.28 + random() * 0.35) + gaussian(random) * 0.1, length * (0.68 + random() * 0.16), width * 0.7, depth + 1)
    }
    const size = 24 + random() * 16
    grow(-2, -8, -1.95, size, 5.5, 0)
    grow(5, -8, -1.25, size * 0.95, 5, 0)
  }

  private leg(hipX: number, hipY: number, phase: number, moving: number, front: boolean, shade: string): void {
    const { context } = this
    const swing = Math.sin(phase)
    const footX = hipX + swing * 27 * moving
    const footY = hipY + this.legs - Math.max(0, Math.cos(phase)) * 17 * moving
    const upper = this.legs * 0.54
    const lower = this.legs * 0.5
    const distance = clamp(Math.hypot(footX - hipX, footY - hipY), 1, upper + lower - 0.5)
    const base = Math.atan2(footY - hipY, footX - hipX)
    const bend = Math.acos(clamp((upper * upper + distance * distance - lower * lower) / (2 * upper * distance), -1, 1))
    const knee = base + bend * (front ? -1 : 1)
    const kneeX = hipX + Math.cos(knee) * upper
    const kneeY = hipY + Math.sin(knee) * upper
    context.strokeStyle = shade
    context.lineCap = "round"
    context.lineJoin = "round"
    context.lineWidth = 13
    context.beginPath()
    context.moveTo(hipX, hipY)
    context.lineTo(kneeX, kneeY)
    context.stroke()
    context.lineWidth = 6.5
    context.beginPath()
    context.moveTo(kneeX, kneeY)
    context.lineTo(footX, footY)
    context.lineTo(footX + 7, footY + 2)
    context.stroke()
  }

  /** `moving` goes from 0 (standing) to 1 (walking); `startled` raises the head. */
  draw(dt: number, moving: number, startled: boolean, ink: string, time: number): void {
    const { context, body, girth } = this
    this.step += dt * 5.2 * moving
    this.alert = lerp(this.alert, startled ? 1 : 0, clamp(dt * 9, 0, 1))
    context.clearRect(0, 0, BEAST_CANVAS.width, BEAST_CANVAS.height)
    const ground = BEAST_CANVAS.height - 12
    const bob = Math.abs(Math.sin(this.step)) * 4 * moving
    const backY = ground - this.legs - girth * 0.5 - bob
    const rearX = 160
    const frontX = rearX + body
    this.leg(rearX + 7, backY + 4, this.step + 2.2, moving, false, ink)
    this.leg(frontX - 5, backY + 4, this.step + 3.9, moving, true, ink)

    context.fillStyle = ink
    context.beginPath()
    context.moveTo(rearX - 22, backY - girth * 0.3)
    context.bezierCurveTo(rearX, backY - girth * 1.35, frontX - body * 0.4, backY - girth * 0.62, frontX + 8, backY - girth * 1.05)
    context.bezierCurveTo(frontX + 34, backY - girth * 0.6, frontX + 26, backY + girth * 0.9, frontX - 6, backY + girth * 0.85)
    context.bezierCurveTo(frontX - body * 0.4, backY + girth * 0.95, rearX + 20, backY + girth * 0.55, rearX - 4, backY + girth * 0.75)
    context.bezierCurveTo(rearX - 26, backY + girth * 0.6, rearX - 32, backY, rearX - 22, backY - girth * 0.3)
    context.fill()

    context.strokeStyle = ink
    context.lineWidth = 6
    context.beginPath()
    context.moveTo(rearX - 18, backY - girth * 0.3)
    context.quadraticCurveTo(rearX - 34, backY, rearX - 30 + Math.sin(time * 1.6) * 7, backY + this.tail * 0.6)
    context.stroke()

    // Grazing nod while calm, head high when alarmed.
    const nod = Math.sin(time * 0.45) * 0.16 * (1 - moving)
    const angle = this.neckAngle + nod * (1 - this.alert) - this.alert * 0.24
    const shoulderX = frontX + 8
    const shoulderY = backY - girth * 0.4
    const headX = shoulderX + Math.cos(angle) * this.neck
    const headY = shoulderY + Math.sin(angle) * this.neck
    context.beginPath()
    context.moveTo(shoulderX - 18, shoulderY - 6)
    context.quadraticCurveTo(lerp(shoulderX, headX, 0.5) - 13, lerp(shoulderY, headY, 0.5), headX - 9, headY - 3)
    context.lineTo(headX + 9, headY + 9)
    context.quadraticCurveTo(lerp(shoulderX, headX, 0.45) + 15, lerp(shoulderY, headY, 0.45) + 8, shoulderX + 18, shoulderY + 22)
    context.closePath()
    context.fill()
    const tilt = 0.32 - this.alert * 0.3 + nod * 0.6
    context.save()
    context.translate(headX, headY)
    context.rotate(tilt)
    context.beginPath()
    context.moveTo(-12, -9)
    context.quadraticCurveTo(12, -15, 41, 2)
    context.quadraticCurveTo(43, 10, 32, 10)
    context.quadraticCurveTo(8, 14, -8, 10)
    context.closePath()
    context.fill()
    context.beginPath()
    context.ellipse(-13, -11, 12, 4.4, -2.5, 0, TAU)
    context.fill()
    for (const antler of this.antlers) {
      context.lineWidth = antler.width
      context.strokeStyle = ink
      context.beginPath()
      context.moveTo(antler.x1, antler.y1)
      context.lineTo(antler.x2, antler.y2)
      context.stroke()
    }
    context.fillStyle = this.hue
    for (const antler of this.antlers) {
      if (!antler.bloom) continue
      context.beginPath()
      context.arc(antler.x2, antler.y2, 2.8 + Math.sin(time * 2 + antler.x2) * 0.8, 0, TAU)
      context.fill()
    }
    if (Math.sin(time * 0.9) > -0.985) {
      context.shadowColor = this.hue
      context.shadowBlur = 12
      context.beginPath()
      context.arc(9, -4, 3.1, 0, TAU)
      context.fill()
      context.shadowBlur = 0
    }
    context.restore()
    this.leg(rearX - 3, backY + 2, this.step, moving, false, ink)
    this.leg(frontX + 5, backY + 2, this.step + 1.7, moving, true, ink)
  }
}
