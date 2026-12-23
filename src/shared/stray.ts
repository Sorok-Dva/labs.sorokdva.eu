import { keeper, type Stop } from "./keeper.ts"
import { damping } from "./math.ts"
import { fingerprint } from "../keeper/seal.ts"
import { trail } from "./trail.ts"

const ANSWERS = [535972289, 1136495715, 1866006247, 1253403969, 2557897394]

/**
 * Something of the keeper's, in one of the five newest places. Each of them decides when it can be seen.
 * Nothing exists here, and nothing is downloaded, before the position of keeper is open.
 */
export class LeftBehind {
  private readonly stop: Stop
  /** In seconds. */
  private readonly patience: number
  private isWaiting: boolean
  private presence = 0
  private overlay: HTMLCanvasElement | null = null
  private paint: typeof import("../keeper/found.ts").paintLeft | null = null

  constructor(stop: Stop, patience: number) {
    this.stop = stop
    this.patience = patience
    this.isWaiting = trail.finished && !keeper.read().found.includes(stop)
  }

  /** Called on every frame, with the point of the window where it would be. */
  update(dt: number, isAstray: boolean, x = innerWidth * (innerWidth > 760 ? 0.66 : 0.5), y = innerHeight * 0.5): void {
    if (!this.isWaiting) return
    if (isAstray) this.presence += dt / this.patience
    else this.presence -= this.presence * damping(3, dt)
    if (this.presence > 0.02 && !this.overlay) this.prepare()
    this.paint?.(this.overlay!, this.stop, Math.min(1, this.presence), x, y)
    if (this.presence >= 1) this.pickUp()
  }

  pickUp(): void {
    if (!this.isWaiting) return
    this.isWaiting = false
    void import("../keeper/found.ts").then(({ pickUp }) => {
      pickUp(this.stop)
      this.overlay?.remove()
    }).catch(() => (this.isWaiting = true))
  }

  /** For the place where everything goes through a field. Answers before it does. */
  listen(form: HTMLElement, field: HTMLInputElement, answer: () => void): void {
    form.addEventListener("submit", (event) => {
      const asked = field.value.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim()
      if (!this.isWaiting || !ANSWERS.includes(fingerprint(asked))) return
      event.preventDefault()
      event.stopImmediatePropagation()
      answer()
      this.pickUp()
    })
  }

  private prepare(): void {
    this.overlay = document.createElement("canvas")
    this.overlay.ariaHidden = "true"
    this.overlay.style.cssText = "position:fixed;left:0;top:0;width:160px;height:160px;pointer-events:none;z-index:4"
    document.body.append(this.overlay)
    void import("../keeper/found.ts").then(({ paintLeft }) => (this.paint = paintLeft)).catch(() => {})
  }
}
