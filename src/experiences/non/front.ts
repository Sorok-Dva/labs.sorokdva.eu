import { fitCanvas } from "../../shared/loop.ts"

export interface Sheet {
  context: CanvasRenderingContext2D
  width: number
  height: number
}

/** Draws one thing. Answers false when there is nothing left to draw. */
type Painter = (sheet: Sheet, dt: number) => boolean | void

/** The pane of glass between the scene and the visitor: ink, water, strings, eyelids. */
export class Front {
  private readonly sheet: Sheet
  private readonly painters = new Set<Painter>()
  private isBlank = true

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d")!
    this.sheet = { context, width: innerWidth, height: innerHeight }
    fitCanvas(canvas, ({ width, height, ratio }) => {
      Object.assign(this.sheet, { width, height })
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    })
  }

  get width(): number {
    return this.sheet.width
  }

  get height(): number {
    return this.sheet.height
  }

  add(painter: Painter): () => void {
    this.painters.add(painter)
    return () => this.painters.delete(painter)
  }

  clear(): void {
    this.painters.clear()
  }

  update(dt: number): void {
    if (!this.painters.size && this.isBlank) return
    const { context, width, height } = this.sheet
    context.clearRect(0, 0, width, height)
    this.isBlank = !this.painters.size
    for (const painter of this.painters) {
      context.save()
      if (painter(this.sheet, dt) === false) this.painters.delete(painter)
      context.restore()
    }
  }
}

/** "NO", printed by hand with too much ink. Drawn once, then only copied. */
export function cutMark(text: string, color: string): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width: 520, height: 300 })
  const context = canvas.getContext("2d")!
  context.fillStyle = context.strokeStyle = color
  context.lineWidth = 20
  context.beginPath()
  context.roundRect(26, 40, 468, 220, 26)
  context.stroke()
  context.lineWidth = 5
  context.beginPath()
  context.roundRect(48, 62, 424, 176, 12)
  context.stroke()
  context.font = "900 168px Anybody, sans-serif"
  context.textAlign = "center"
  context.textBaseline = "alphabetic"
  const { width } = context.measureText(text)
  context.translate(260, 212)
  context.scale(Math.min(1.7, 380 / width), 1)
  context.fillText(text, 0, 0)
  context.setTransform(1, 0, 0, 1, 0, 0)
  // Rubber never touches paper everywhere.
  context.globalCompositeOperation = "destination-out"
  for (let i = 0; i < 1500; i++) {
    const [x, y] = [Math.random() * 520, Math.random() * 300]
    context.globalAlpha = Math.random() * (0.35 + 0.5 * Math.max(0, Math.sin(x * 0.011 + 1) * Math.sin(y * 0.017)))
    context.beginPath()
    context.arc(x, y, Math.random() * 3.4, 0, 7)
    context.fill()
  }
  return canvas
}
