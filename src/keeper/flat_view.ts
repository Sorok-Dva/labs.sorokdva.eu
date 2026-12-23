import type { FlatFurniture } from "../hub/flat.ts"
import { keeper } from "../shared/keeper.ts"
import { t } from "../shared/i18n.ts"
import { createInvitation } from "../shared/invitation.ts"
import { reducedMotion } from "../shared/loop.ts"
import { TAU } from "../shared/math.ts"
import { signal } from "../shared/signal.ts"
import { playNoise } from "../shared/sound.ts"
import type { View } from "./act.ts"
import { animate, createButton, createSurface, element, openDialog } from "./dom.ts"
import { Dust, paintDust } from "./figures.ts"
import { NOTES } from "./notes.ts"
import { outsideAt, weatherOf } from "./outside.ts"
import { readLastPage } from "./pages.ts"

const FIGURE = 120
const SECONDS = 5

/** What is behind the door, without 3D: the same hour, the same moon. */
function paintOutside(context: CanvasRenderingContext2D, width: number, height: number): void {
  const outside = outsideAt(new Date())
  const { high, low, ground, night } = weatherOf(outside)
  const css = (color: readonly number[], factor = 1): string => `rgb(${color.map((value) => Math.round(255 * Math.min(1, value * factor) ** (1 / 2.2))).join(" ")})`
  const horizon = height * 0.62
  const sky = context.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, css(high))
  sky.addColorStop(1, css(low))
  context.fillStyle = sky
  context.fillRect(0, 0, width, height)
  if (outside.moon > 0) {
    const [x, y, r] = [width * 0.42, height * 0.2, width * 0.09]
    context.fillStyle = `rgba(255, 248, 226, ${0.4 + night * 0.6})`
    const isGrowing = outside.phase < 0.5
    const edge = Math.cos(outside.phase * TAU)
    context.beginPath()
    context.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !isGrowing)
    // Its edge is half an ellipse, that goes from one side to the other in a fortnight.
    context.ellipse(x, y, Math.abs(edge) * r, r, 0, Math.PI / 2, -Math.PI / 2, isGrowing === edge > 0)
    context.fill()
  }
  context.fillStyle = css(ground, 0.9)
  context.fillRect(0, horizon, width, height - horizon)
  context.fillStyle = css(ground, 0.55)
  context.beginPath()
  context.moveTo(width * 0.3, height)
  context.quadraticCurveTo(width * 0.42, height * 0.76, width * 0.62, horizon + 4)
  context.lineTo(width * 0.66, horizon + 4)
  context.quadraticCurveTo(width * 0.6, height * 0.78, width * 0.72, height)
  context.fill()
  context.strokeStyle = "#0b0a10"
  context.lineCap = "round"
  const branch = (x: number, y: number, angle: number, length: number, thickness: number): void => {
    const [tx, ty] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length]
    context.lineWidth = thickness
    context.beginPath()
    context.moveTo(x, y)
    context.lineTo(tx, ty)
    context.stroke()
    if (thickness < 0.8) return
    branch(tx, ty, angle - 0.5, length * 0.7, thickness * 0.6)
    branch(tx, ty, angle + 0.42, length * 0.74, thickness * 0.6)
  }
  for (const x of [0.1, 0.24, 0.9]) branch(width * x, horizon + 3, -Math.PI / 2, height * 0.12, 3)
  branch(width * 0.76, horizon + 6, -Math.PI / 2, height * 0.17, 13)
  context.fillStyle = "#ffb14a"
  context.shadowColor = "#ffb14a"
  context.shadowBlur = 12
  context.fillRect(width * 0.76 - 3.5, horizon - height * 0.08, 7, 10)
  context.shadowBlur = 0
}

/** The second half of the hunt, on a furniture that is only drawn. */
export class FlatView implements View {
  private readonly furniture: FlatFurniture
  private readonly onChange: () => void

  constructor(furniture: FlatFurniture, onChange: () => void) {
    this.furniture = furniture
    this.onChange = onChange
  }

  sound(key: string): void {
    const button = this.furniture.board.button(key)
    button.querySelector("canvas")?.remove()
    const { canvas, context } = createSurface(FIGURE, FIGURE)
    button.append(canvas)
    const dust = new Dust(700)
    const { figure } = NOTES[key]
    if (reducedMotion) for (let i = 0; i < 90; i++) dust.settle(figure, 1 / 60)
    context.fillStyle = "#ffcf85"
    animate(canvas, (dt) => {
      if (!reducedMotion) dust.settle(figure, dt, 6)
      context.clearRect(0, 0, FIGURE, FIGURE)
      paintDust(context, dust, 8, 8, FIGURE - 16)
    })
    setTimeout(() => canvas.remove(), SECONDS * 1000)
  }

  knock(key: string): void {
    this.sound(key)
  }

  turn(): void {
    // The words of the slider say what is seen.
  }

  refresh(): void {
    // Nothing is drawn of the back before the door opens.
  }

  goBehind(): void {
    const { tune, since } = keeper.read()
    const { page, taken } = readLastPage(tune)
    const { canvas, context } = createSurface(208, 300)
    paintOutside(context, 208, 300)
    canvas.role = "img"
    canvas.ariaLabel = t("Une porte ouverte sur dehors. Un chemin, des arbres, une fenêtre allumée.", "A door open on the outside. A path, trees, one lit window.")
    playNoise({ frequency: 520, duration: 4, gain: 0.22, q: 0.5 })
    const text = element("blockquote")
    text.append(...page.map((line) => element("p", "", line)))
    const wayOut = t("Dehors, il y a du monde", "There are people outside")
    const link = createInvitation("text-button", wayOut)
    link.textContent = wayOut
    const take = createButton(since ? t("Revenir devant", "Go back to the front") : t("Prendre la lampe", "Take the lamp"))
    const actions = element("div", "keeper-actions")
    actions.append(take)
    if (since) actions.append(link)
    const title = element("h2", "", t("Derrière le meuble", "Behind the furniture"))
    const dialog = openDialog("shard-note outside-note", [canvas, title, text, actions])
    take.addEventListener("click", () => {
      if (keeper.read().since) return dialog.close()
      const now = new Date()
      keeper.write({ since: [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-") })
      signal("new-keeper")
      title.textContent = taken
      text.remove()
      take.textContent = t("Revenir devant", "Go back to the front")
      actions.append(link)
      this.onChange()
    })
  }
}
