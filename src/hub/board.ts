import { t } from "../shared/i18n.ts"
import { trail } from "../shared/trail.ts"
import { DRAWERS, type DrawerSpec, GRID } from "./catalog.ts"

export const keyOf = (spec: DrawerSpec): string => spec.experience?.id ?? spec.kind

interface Place {
  left: number
  top: number
  width: number
  height: number
}

/**
 * The nineteen drawers as buttons, for whoever has no mouse, no eyes or no 3D.
 * With the furniture behind them they are not seen, only the outline of the one that has the focus is.
 */
export class Board {
  readonly element = document.createElement("div")
  /** The drawer the keyboard is on. */
  focused: string | null = null
  private readonly buttons = new Map<string, HTMLButtonElement>()
  private readonly outline = document.createElement("div")
  private readonly voice = document.createElement("p")

  constructor(onPull: (key: string) => void) {
    this.element.className = "board visually-hidden"
    this.element.role = "group"
    this.element.ariaLabel = t("Les tiroirs du meuble", "The drawers of the furniture")
    this.outline.className = "board-outline"
    this.outline.hidden = true
    this.voice.className = "visually-hidden"
    this.voice.role = "status"
    DRAWERS.forEach((spec, i) => {
      const button = document.createElement("button")
      button.type = "button"
      button.textContent = spec.label
      button.tabIndex = i ? -1 : 0
      button.style.gridArea = `${spec.y + 1} / ${spec.x + 1} / span ${spec.h} / span ${spec.w}`
      const key = keyOf(spec)
      button.addEventListener("click", () => onPull(key))
      button.addEventListener("focus", () => {
        this.focused = button.matches(":focus-visible") ? key : null
        for (const other of this.buttons.values()) other.tabIndex = other === button ? 0 : -1
      })
      button.addEventListener("blur", () => {
        this.focused = null
        this.outline.hidden = true
      })
      button.addEventListener("keydown", (event) => {
        const next = this.neighbour(spec, event.key)
        if (!next) return
        event.preventDefault()
        this.buttons.get(keyOf(next))!.focus()
      })
      this.buttons.set(key, button)
      this.element.append(button)
    })
    document.body.append(this.outline, this.voice)
    this.element.addEventListener("focusin", () => this.refresh())
    this.refresh()
  }

  /** Two drawers change their mind about their name. */
  refresh(): void {
    if (trail.finished) this.button("fake").textContent = t("Vous", "You")
    if (trail.noConvinced) this.button("slam").textContent = t("Bon", "Fine")
  }

  /** The closest drawer on that side. */
  private neighbour(from: DrawerSpec, key: string): DrawerSpec | null {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key]
    if (!way) return null
    const middle = (spec: DrawerSpec): [number, number] => [spec.x + spec.w / 2, spec.y + spec.h / 2]
    const [x, y] = middle(from)
    let best: DrawerSpec | null = null
    let shortest = GRID.columns + GRID.rows
    for (const spec of DRAWERS) {
      // Only what starts after this one ends, on that side.
      const isAhead = way[0] ? (way[0] > 0 ? spec.x >= from.x + from.w : spec.x + spec.w <= from.x) : way[1] > 0 ? spec.y >= from.y + from.h : spec.y + spec.h <= from.y
      if (!isAhead) continue
      const [sx, sy] = middle(spec)
      const [along, across] = way[0] ? [Math.abs(sx - x), Math.abs(sy - y)] : [Math.abs(sy - y), Math.abs(sx - x)]
      const distance = along + across * 1.6
      if (distance < shortest) [best, shortest] = [spec, distance]
    }
    return best
  }

  button(key: string): HTMLButtonElement {
    return this.buttons.get(key)!
  }

  /** Says something only those who listen to the page need. */
  announce(text: string): void {
    this.voice.textContent = text
  }

  /** Shows where the focus is on a drawing of the furniture. */
  frame(place: Place): void {
    this.outline.hidden = false
    this.outline.style.cssText = `left:${place.left}px;top:${place.top}px;width:${place.width}px;height:${place.height}px`
  }
}
