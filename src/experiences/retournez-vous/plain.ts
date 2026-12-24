import { lang } from "../../shared/i18n.ts"
import { clamp, lerp, smoothstep } from "../../shared/math.ts"
import { PAPER, TYPED, YOU } from "./colors.ts"
import { MARGIN, turnBetween, type Work, type Workshop } from "./gaze.ts"
import { INK, type Point, TIMES } from "./pen.ts"
import { PLACES, SQUARE } from "./square.ts"
import { leaveOut, type Margins, spread } from "./layout.ts"
import { type Beam, type Box, EYES, isClear, Legible, type Mirror, openingOf, RADIANS, type View } from "./view.ts"

function outline(context: CanvasRenderingContext2D, points: readonly Point[]): void {
  context.beginPath()
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)))
  context.closePath()
}

/** One drawing, in its own metres, as far as the hand has got. */
function paintWork(context: CanvasRenderingContext2D, { drawing, progress }: Work, thick: number): void {
  if (!drawing) return
  if (progress > TIMES.back[0]) {
    context.fillStyle = PAPER
    for (const back of drawing.backs) {
      outline(context, back)
      context.fill()
    }
  }
  context.globalCompositeOperation = "multiply"
  for (const { points, color, from } of drawing.washes) {
    if (from >= progress) continue
    context.globalAlpha = clamp((progress - from) / 0.2, 0, 1) * 0.75
    context.fillStyle = color
    outline(context, points)
    context.fill()
  }
  context.globalCompositeOperation = "source-over"
  context.globalAlpha = 1
  context.lineCap = context.lineJoin = "round"
  for (const { points, widths, color, from, to } of drawing.strokes) {
    if (from >= progress) continue
    const last = Math.ceil(clamp((progress - from) / (to - from || 1), 0, 1) * (points.length - 1))
    context.strokeStyle = color
    context.lineWidth = widths[points.length >> 1] * 2 * thick
    context.beginPath()
    context.moveTo(...points[0])
    for (let i = 1; i <= last; i++) context.lineTo(...points[i])
    context.stroke()
  }
}

/** Where the stool is on the plan, from top to bottom: the church needs room above it. */
const STOOL = 0.6

/** The same square without any depth: a long strip of paper seen from the stool, a plan seen from above. */
export class Plain implements View {
  readonly hasDepth = false
  mirror: Mirror | null = null
  beam: Beam | null = null
  night = 0
  isAsleep = false
  lift = 0
  azimuth = 0
  margins: Margins = { top: 0.1, bottom: 0.2, left: 0.02, right: 0.02 }
  taken: Box | null = null
  readonly legible = new Legible()
  private readonly context: CanvasRenderingContext2D
  private readonly size = { width: 1, height: 1, ratio: 1 }

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Aucun dessin possible dans ce navigateur.")
    this.context = context
  }

  resize(width: number, height: number, ratio: number): void {
    Object.assign(this.size, { width, height, ratio })
  }

  /** Pixels per radian. */
  private get focal(): number {
    const { width, height } = this.size
    return height / 2 / Math.tan((openingOf(width / height) / 2) * RADIANS)
  }

  get half(): number {
    return this.size.width / 2 / this.focal / RADIANS
  }

  drop(): void {}

  retype(): void {}

  render(shop: Workshop, heading: number, pitch: number): void {
    const { width, height, ratio } = this.size
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.context.fillStyle = PAPER
    this.context.fillRect(0, 0, width, height)
    this.legible.begin()
    if (this.lift < 0.5) this.paintStrip(shop, heading, pitch)
    else this.paintPlan(this.context, this.free, shop, heading)
  }

  private get free(): Box {
    const { width, height } = this.size
    const { top, bottom, left, right } = this.margins
    return { x: width * left, y: height * top, width: width * (1 - left - right), height: height * (1 - top - bottom) }
  }

  private paintStrip(shop: Workshop, heading: number, pitch: number): void {
    const { context, focal } = this
    const { width, height } = this.size
    const horizon = height / 2 + Math.tan(pitch * RADIANS) * focal
    const order = SQUARE.map((_, i) => i).sort((a, b) => SQUARE[b].far - SQUARE[a].far)
    const across = (at: number): number => width / 2 + turnBetween(heading, at) * RADIANS * focal
    for (const i of order) {
      const { at, far, up = 0 } = SQUARE[i]
      if (!shop.works[i].drawing || Math.abs(turnBetween(heading, at)) > this.half + PLACES[i].spread + 4) continue
      const scale = focal / far
      context.save()
      context.translate(across(at), horizon + (EYES - up) * scale)
      context.scale(scale, -scale)
      paintWork(context, shop.works[i], 1)
      context.restore()
    }
    context.textAlign = "center"
    context.fillStyle = TYPED
    SQUARE.forEach(({ at, rise, word, note }, i) => {
      const opacity = 1 - smoothstep(0.02, 0.13, shop.works[i].progress)
      if (opacity < 0.01) return
      const y = horizon - Math.tan(rise * RADIANS) * focal
      const size = clamp(focal * 0.038, 20, 44)
      const half = Math.max(word[lang === "en" ? 1 : 0].length * size, (note?.[lang === "en" ? 1 : 0].length ?? 0) * size * 0.47) * 0.3
      const shown = this.legible.of(i, isClear(this.taken, across(at) - half, y - size, across(at) + half, y + size * (note ? 1.05 : 0.25)))
      context.globalAlpha = opacity * shown
      context.font = `700 ${size}px "Space Mono", monospace`
      context.fillText(word[lang === "en" ? 1 : 0], across(at), y)
      if (note) {
        context.font = `400 ${size * 0.47}px "Space Mono", monospace`
        context.fillText(note[lang === "en" ? 1 : 0], across(at), y + size * 0.85)
      }
      context.globalAlpha = 1
    })
  }

  private paintPlan(context: CanvasRenderingContext2D, box: Box, shop: Workshop, heading: number): void {
    const [middle, centre] = [box.x + box.width / 2, box.y + box.height * STOOL]
    const metre = Math.min(box.width / 58, box.height / 58)
    const turn = (heading - this.azimuth - 90) * RADIANS
    const half = (this.half + MARGIN * 0.5) * RADIANS
    context.fillStyle = "rgb(246 217 119 / 0.32)"
    context.beginPath()
    context.moveTo(middle, centre)
    context.arc(middle, centre, metre * 25, turn - half, turn + half)
    context.fill()
    const lettersOf = (far: number): number => Math.max(8.5, lerp(0.75, 1.1, clamp((far - 4) / 14, 0, 1)) * metre)
    const labels = SQUARE.map(({ at, far, word }) => {
      const angle = (at - this.azimuth) * RADIANS
      const letters = lettersOf(far)
      return { x: Math.sin(angle) * Math.min(far, 25) * metre, y: Math.cos(angle) * Math.min(far, 25) * metre * 0.82, halfWidth: word[lang === "en" ? 1 : 0].length * letters * 0.3 + 3, halfHeight: letters * 0.6 }
    })
    const somebody = { x: 0, y: 0, halfWidth: metre * 1.4, halfHeight: metre * 1.4 }
    const room = { bottom: centre - box.y - box.height, top: centre - box.y, scale: () => 1, left: () => box.x - middle, right: () => box.x + box.width - middle }
    const words = spread(labels, [somebody], room).map((spot, i) => ({ ...labels[i], ...spot }))
    const out = leaveOut(words)
    const spots = SQUARE.map(({ at, far }, i) => {
      const angle = (at - this.azimuth) * RADIANS
      const reach = Math.min(far, 25) * metre
      return { i, x: middle + Math.sin(angle) * reach, y: centre - Math.cos(angle) * reach * 0.82 }
    }).sort((a, b) => a.y - b.y)
    context.textAlign = "center"
    for (const { i, x, y } of spots) {
      if (shop.works[i].progress < 0.1) {
        if (out.has(i)) continue
        context.fillStyle = TYPED
        const letters = lettersOf(SQUARE[i].far)
        context.font = `700 ${letters}px "Space Mono", monospace`
        context.fillText(SQUARE[i].word[lang === "en" ? 1 : 0], middle + words[i].x, centre - words[i].y + letters * 0.35)
        continue
      }
      context.save()
      context.translate(x, y)
      context.scale(metre * 0.75, -metre * 0.75)
      paintWork(context, shop.works[i], 1.6)
      context.restore()
    }
    context.fillStyle = YOU
    context.strokeStyle = INK
    context.lineWidth = Math.max(1, metre * 0.12)
    context.beginPath()
    context.arc(middle, centre, metre * 0.7, 0, 7)
    context.fill()
    context.stroke()
    context.beginPath()
    context.moveTo(middle, centre)
    context.lineTo(middle + Math.cos(turn) * metre * 1.3, centre + Math.sin(turn) * metre * 1.3)
    context.stroke()
  }

  pointedAt(x: number, y: number): number {
    const { free } = this
    return this.azimuth + Math.atan2(x - free.x - free.width / 2, (free.y + free.height * STOOL - y) / 0.82) / RADIANS
  }

  photograph(target: CanvasRenderingContext2D, { x, y, width, height }: Box, { top, bottom, left, right }: Margins, shop: Workshop, heading: number): void {
    const { azimuth } = this
    this.azimuth = heading
    target.save()
    this.paintPlan(target, { x: x + width * left, y: y + height * top, width: width * (1 - left - right), height: height * (1 - top - bottom) }, shop, heading)
    target.restore()
    this.azimuth = azimuth
  }
}
