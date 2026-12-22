import { reducedMotion } from "../../shared/loop.ts"
import { clamp, TAU } from "../../shared/math.ts"

const STEMS = ["#2b2613", "#3a3418", "#4b3a1c", "#33361a"]
const LEAVES = ["#5d6a2c", "#7a7a34", "#48552a", "#96662c", "#b0552f"]
const STEP = 8
const PRUNING_RADIUS = 44

interface Vine {
  x: number
  y: number
  heading: number
  curl: number
  width: number
  /** Steps still to grow. */
  left: number
  total: number
  delay: number
  stem: string
}

/** What the forest does to a web page nobody has touched for a long time. */
export class Overgrowth {
  private readonly canvas = document.createElement("canvas")
  private readonly context: CanvasRenderingContext2D
  private vines: Vine[] = []
  private pending = 0
  private pruned: { x: number; y: number } | null = null
  isActive = false

  constructor() {
    this.canvas.className = "overgrowth"
    this.canvas.ariaHidden = "true"
    this.context = this.canvas.getContext("2d")!
  }

  /** Grows from the edges of the window and from every element the page is made of. `density` 1 is 42 hours, 3 is 42 years. */
  start(density: number, elements: Iterable<Element>): void {
    const ratio = Math.min(2, devicePixelRatio || 1)
    this.canvas.width = Math.round(innerWidth * ratio)
    this.canvas.height = Math.round(innerHeight * ratio)
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.context.lineCap = "round"
    if (!this.canvas.isConnected) document.body.append(this.canvas)
    this.isActive = true
    this.vines = []
    const reach = clamp(innerWidth / 1200, 0.45, 1.2) * (0.7 + density * 0.3)
    for (let i = 0; i < 26 * density; i++) {
      const isTop = Math.random() < 0.45
      const isSide = Math.random() < 0.45
      const side = Math.random() < 0.5 ? 0 : 1
      if (isSide) this.sprout(side * innerWidth, Math.random() * innerHeight, side ? Math.PI : 0, 38 * reach)
      else this.sprout(Math.random() * innerWidth, isTop ? 0 : innerHeight, isTop ? TAU / 4 : -TAU / 4, 26 * reach)
    }
    for (const element of elements) {
      const box = element.getBoundingClientRect()
      if (!box.width) continue
      for (let i = 0; i < 2 + density * 2; i++) this.sprout(box.left + Math.random() * box.width, box.bottom - Math.random() * box.height * 0.5, Math.random() < 0.5 ? 0.2 : Math.PI - 0.2, 14 * reach)
    }
    if (reducedMotion) while (this.vines.length) this.grow()
  }

  private sprout(x: number, y: number, heading: number, length: number): void {
    const total = Math.round(length * (0.5 + Math.random()))
    this.vines.push({
      x,
      y,
      heading: heading + (Math.random() - 0.5) * 1.1,
      curl: (Math.random() - 0.5) * 0.16,
      width: 2 + Math.random() * 4,
      left: total,
      total,
      delay: Math.random() * 60,
      stem: STEMS[Math.floor(Math.random() * STEMS.length)],
    })
  }

  update(dt: number): void {
    if (!this.vines.length) return
    this.pending += dt * 26
    while (this.pending >= 1 && this.vines.length) {
      this.pending--
      this.grow()
    }
  }

  private grow(): void {
    for (const vine of this.vines) this.extend(vine)
    this.vines = this.vines.filter((vine) => vine.left > 0)
  }

  private extend(vine: Vine): void {
    if (vine.delay-- > 0) return
    const { context } = this
    const age = 1 - vine.left / vine.total
    vine.curl = clamp(vine.curl + (Math.random() - 0.5) * 0.12, -0.34, 0.34)
    vine.heading += vine.curl
    const x = vine.x + Math.cos(vine.heading) * STEP
    const y = vine.y + Math.sin(vine.heading) * STEP
    context.strokeStyle = vine.stem
    context.lineWidth = Math.max(0.8, vine.width * (1 - age * 0.8))
    context.beginPath()
    context.moveTo(vine.x, vine.y)
    context.lineTo(x, y)
    context.stroke()
    if (Math.random() < 0.62) this.leaf(x, y, vine.heading + (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6), (7 + Math.random() * 11) * (1.1 - age * 0.6))
    vine.x = x
    vine.y = y
    vine.left--
  }

  private leaf(x: number, y: number, angle: number, length: number): void {
    const { context } = this
    context.save()
    context.translate(x, y)
    context.rotate(angle)
    context.fillStyle = LEAVES[Math.floor(Math.random() ** 1.6 * LEAVES.length)]
    context.beginPath()
    context.moveTo(0, 0)
    context.quadraticCurveTo(length * 0.45, -length * 0.42, length, 0)
    context.quadraticCurveTo(length * 0.45, length * 0.42, 0, 0)
    context.fill()
    context.strokeStyle = "rgba(10,12,6,0.45)"
    context.lineWidth = 0.8
    context.beginPath()
    context.moveTo(0, 0)
    context.lineTo(length * 0.85, 0)
    context.stroke()
    context.restore()
  }

  /** The visitor's hand clears whatever it passes over. */
  prune(x: number, y: number): void {
    if (!this.isActive) return
    const { context } = this
    const from = this.pruned ?? { x, y }
    context.save()
    context.globalCompositeOperation = "destination-out"
    context.lineWidth = PRUNING_RADIUS * 2
    context.beginPath()
    context.moveTo(from.x, from.y)
    context.lineTo(x + 0.01, y)
    context.stroke()
    context.restore()
    this.pruned = { x, y }
  }

  release(): void {
    this.pruned = null
  }

  clear(): void {
    this.isActive = false
    this.vines = []
    this.canvas.remove()
  }
}
