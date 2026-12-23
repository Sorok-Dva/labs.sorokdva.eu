import { clamp } from "../../shared/math.ts"

/** The visitor's hand, whatever it is made of: a mouse, a finger, or a few keys. Positions are in CSS pixels. */
export class Hand {
  x = innerWidth / 2
  y = innerHeight * 0.62
  /** Pixels per second, smoothed. */
  speed = 0
  /** Something is being held down. */
  isDown = false
  isTouch = false
  isKeyboard = false
  /** Seconds since anything moved or was pressed. */
  idle = 0
  /** Distance covered since the last look, in pixels. */
  moved = 0
  movedX = 0
  private pokes = 0
  private lastX = this.x
  private lastY = this.y
  private downAt = 0
  private readonly keys = new Set<string>()
  private readonly field: HTMLElement
  onPress: () => void = () => {}

  constructor(field: HTMLElement) {
    this.field = field
    addEventListener("pointermove", (event) => this.moveTo(event))
    addEventListener("pointerdown", (event) => {
      this.moveTo(event)
      // A finger arrives from nowhere: it has not crossed the picture.
      if (this.isTouch) [this.lastX, this.lastY] = [this.x, this.y]
      this.idle = 0
      if (event.target !== field) return
      this.press()
    })
    for (const type of ["pointerup", "pointercancel"] as const) addEventListener(type, () => (this.isDown = false))
    field.addEventListener("contextmenu", (event) => event.preventDefault())
    addEventListener("keydown", (event) => {
      this.isKeyboard = true
      this.idle = 0
      if (document.activeElement !== field || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault()
        if (!event.repeat) this.press()
      } else if (event.key.startsWith("Arrow")) {
        event.preventDefault()
        this.keys.add(event.key)
      }
    })
    addEventListener("keyup", (event) => {
      if (event.key === " " || event.key === "Enter") this.isDown = false
      this.keys.delete(event.key)
    })
    addEventListener("blur", () => {
      this.isDown = false
      this.keys.clear()
    })
  }

  private press(): void {
    this.isDown = true
    this.downAt = performance.now()
    this.pokes++
    this.onPress()
  }

  private moveTo(event: PointerEvent): void {
    this.isKeyboard = false
    this.isTouch = event.pointerType === "touch"
    this.x = event.clientX
    this.y = event.clientY
  }

  /** A mouse is always out. A finger or a key is only out while it is held. */
  get isOut(): boolean {
    return this.isTouch || this.isKeyboard ? this.isDown : true
  }

  /** Seconds this press has lasted. */
  get held(): number {
    return this.isDown ? (performance.now() - this.downAt) / 1000 : 0
  }

  /** Presses since the last look. */
  takePokes(): number {
    const { pokes } = this
    this.pokes = 0
    return pokes
  }

  listen(isListening: boolean, label = ""): void {
    this.field.hidden = !isListening
    this.pokes = 0
    if (!isListening) {
      this.isDown = false
      return
    }
    this.field.setAttribute("aria-label", label)
    this.field.focus({ preventScroll: true })
  }

  update(dt: number): void {
    if (this.keys.size) {
      const reach = Math.max(180, innerWidth * 0.3) * dt
      this.x = clamp(this.x + (Number(this.keys.has("ArrowRight")) - Number(this.keys.has("ArrowLeft"))) * reach, 0, innerWidth)
      this.y = clamp(this.y + (Number(this.keys.has("ArrowDown")) - Number(this.keys.has("ArrowUp"))) * reach, 0, innerHeight)
    }
    this.movedX = this.x - this.lastX
    this.moved = Math.hypot(this.movedX, this.y - this.lastY)
    if (dt > 0) this.speed += (this.moved / dt - this.speed) * Math.min(1, dt * 14)
    this.idle = this.moved > 0.5 || this.isDown ? 0 : this.idle + dt
    ;[this.lastX, this.lastY] = [this.x, this.y]
  }
}
