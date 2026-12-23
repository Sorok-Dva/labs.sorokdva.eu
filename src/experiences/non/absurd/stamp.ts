import { clamp, damping, lerp } from "../../../shared/math.ts"
import type { Front } from "../front.ts"
import type { Hand } from "../hand.ts"
import { play } from "../sound.ts"

interface Mark {
  x: number
  y: number
  angle: number
  size: number
}

const MOST_MARKS = 60

/** The tool of the counter, carried by the visitor. It can only say one thing. */
export class StampTool {
  readonly mark: HTMLCanvasElement
  private readonly picture: HTMLCanvasElement
  private readonly marks: Mark[] = []
  private readonly hand: Hand
  private x = innerWidth / 2
  private y = innerHeight + 200
  /** 0 in the air, 1 on the paper. */
  private drop = 0
  private isDropping = false
  private lean = 0
  private readonly leave: () => void
  isOut = true
  isStill = false

  constructor(front: Front, hand: Hand, picture: HTMLCanvasElement, mark: HTMLCanvasElement) {
    this.hand = hand
    this.picture = picture
    this.mark = mark
    this.leave = front.add(({ context }, dt) => this.paint(context, dt))
    document.body.classList.add("is-handling")
  }

  /** Comes down at a point of the page. */
  hit(x: number, y: number): number {
    ;[this.x, this.y] = [x, y]
    this.drop = 1
    this.isDropping = true
    play.stamp()
    return (Math.random() - 0.5) * 0.7
  }

  /** On the glass, when there was no paper there. It stays, as ink does. */
  spoil(x: number, y: number): void {
    const angle = this.hit(x, y)
    this.marks.push({ x: x / innerWidth, y: y / innerHeight, angle, size: 0.85 + Math.random() * 0.3 })
    if (this.marks.length > MOST_MARKS) this.marks.shift()
  }

  get spoiled(): number {
    return this.marks.length
  }

  wipe(): void {
    this.marks.length = 0
  }

  put(): void {
    this.leave()
    document.body.classList.remove("is-handling")
  }

  private paint(context: CanvasRenderingContext2D, dt: number): void {
    for (const { x, y, angle, size } of this.marks) {
      context.save()
      context.translate(x * innerWidth, y * innerHeight)
      context.rotate(angle)
      const width = 150 * size
      context.globalAlpha = 0.9
      context.drawImage(this.mark, -width / 2, -width * 0.29, width, width * 0.577)
      context.restore()
    }
    const { hand } = this
    if (this.isDropping) {
      this.drop -= dt * (this.isStill ? 2.4 : 4.2)
      if (this.drop <= 0) [this.drop, this.isDropping] = [0, false]
    } else {
      // On a phone, it waits at the edge of the counter between two papers.
      const isWaiting = (hand.isTouch && !hand.isDown) || hand.isKeyboard || !this.isOut
      const [x, y] = isWaiting ? [innerWidth - Math.min(120, innerWidth * 0.16), this.isOut ? innerHeight - 74 : innerHeight + 240] : [hand.x, hand.y]
      const pull = this.isStill ? 1 : damping(isWaiting ? 7 : 30, dt)
      this.lean = lerp(this.lean, clamp((x - this.x) * 0.012, -0.5, 0.5), damping(10, dt))
      this.x += (x - this.x) * pull
      this.y += (y - this.y) * pull
    }
    const size = clamp(innerWidth * 0.13, 118, 190)
    const lift = (1 - Math.min(1, this.drop * 1.6)) * size * 0.3
    context.translate(this.x, this.y - lift)
    context.rotate(this.lean * (1 - this.drop))
    context.drawImage(this.picture, -size / 2, -size * 0.8, size, size)
  }
}
