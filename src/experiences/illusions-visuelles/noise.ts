import { TAU } from "../../shared/math.ts"
import { createRandom } from "../../shared/random.ts"

/**
 * A shape that exists only while it moves. Shape and background carry the same random dots,
 * so any still image of it, a screenshot included, is plain noise.
 */
export class HiddenShape {
  x = 0
  y = 0
  readonly radius: number
  private readonly columns: number
  private readonly rows: number
  private readonly ground: Uint8Array
  private readonly figure: Uint8Array
  private readonly canvas = document.createElement("canvas")
  private readonly context: CanvasRenderingContext2D
  private readonly image: ImageData

  constructor(columns: number, rows: number) {
    this.columns = columns
    this.rows = rows
    this.radius = Math.round(Math.min(columns, rows) * 0.42)
    const random = createRandom(4242)
    const fill = () => Uint8Array.from({ length: columns * rows }, () => (random() < 0.5 ? 1 : 0))
    this.ground = fill()
    this.figure = fill()
    this.canvas.width = columns
    this.canvas.height = rows
    this.context = this.canvas.getContext("2d")!
    this.image = this.context.createImageData(columns, rows)
  }

  contains(column: number, row: number): boolean {
    const dx = column - this.x
    const dy = row - this.y
    const angle = Math.atan2(dx, -dy)
    return Math.hypot(dx, dy) < this.radius && Math.abs(angle) < TAU / 12
  }

  /** Moves for a while, then stops, and vanishes in front of the visitor. */
  update(time: number): boolean {
    const cycle = 5.2
    const beat = time % cycle
    const isMoving = beat < 3.6
    const travelled = Math.floor(time / cycle) * 3.6 + Math.min(beat, 3.6)
    this.x = Math.round(this.columns / 2 + Math.sin(travelled * 0.9) * this.columns * 0.27)
    this.y = Math.round(this.rows * 0.7 + Math.sin(travelled * 1.35) * this.rows * 0.13)
    return isMoving
  }

  draw(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
    const { columns, rows, image, ground, figure } = this
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const inside = this.contains(column, row)
        const source = inside ? figure[((row - this.y + rows * 2) % rows) * columns + ((column - this.x + columns * 2) % columns)] : ground[row * columns + column]
        const at = (row * columns + column) * 4
        image.data[at] = source ? 13 : 243
        image.data[at + 1] = source ? 18 : 241
        image.data[at + 2] = source ? 32 : 233
        image.data[at + 3] = 255
      }
    }
    this.context.putImageData(image, 0, 0)
    context.imageSmoothingEnabled = false
    context.drawImage(this.canvas, x, y, width, height)
  }
}
