import "./keeper.css"
import { t } from "../shared/i18n.ts"
import { keeper, type Stop } from "../shared/keeper.ts"
import { reducedMotion } from "../shared/loop.ts"
import { damping, smoothstep } from "../shared/math.ts"
import { animate, createButton, createSurface, element, openDialog } from "./dom.ts"
import { Dust, paintDust } from "./figures.ts"
import { NOTES, strike } from "./notes.ts"
import { type Belonging, belongingOf } from "./pages.ts"
import { paintThing } from "./things.ts"

const OVERLAY = 160
const seen = new Map<Stop, Belonging>()
const belonging = (stop: Stop): Belonging => seen.get(stop) ?? seen.set(stop, belongingOf(stop)).get(stop)!

/** The thing, where it was left, clearer and clearer for whoever stays. */
export function paintLeft(overlay: HTMLCanvasElement, stop: Stop, presence: number, x: number, y: number): void {
  const ratio = Math.min(2, devicePixelRatio || 1)
  if (overlay.width !== OVERLAY * ratio) overlay.width = overlay.height = OVERLAY * ratio
  overlay.style.transform = `translate(${Math.round(x - OVERLAY / 2)}px, ${Math.round(y - OVERLAY / 2)}px)`
  const context = overlay.getContext("2d")!
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, OVERLAY, OVERLAY)
  const alpha = smoothstep(0.02, 0.6, presence)
  if (!alpha) return
  const glow = context.createRadialGradient(OVERLAY / 2, OVERLAY / 2, 4, OVERLAY / 2, OVERLAY / 2, OVERLAY / 2)
  glow.addColorStop(0, `rgba(255, 201, 120, ${0.5 * alpha})`)
  glow.addColorStop(1, "rgba(255, 201, 120, 0)")
  context.fillStyle = glow
  context.fillRect(0, 0, OVERLAY, OVERLAY)
  paintThing(context, belonging(stop).thing, OVERLAY / 2, OVERLAY / 2, 24, reducedMotion ? 0 : performance.now() / 1000, alpha)
}

/** A thing, its page, and what its note does to the dust under it. */
export function showBelonging(stop: Stop, isNew: boolean): void {
  if (document.querySelector("dialog[open]")) return
  const { thing, drawer, name, page } = belonging(stop)
  const { step, figure, shape } = NOTES[drawer]
  const side = 190
  const { canvas, context } = createSurface(side, side + 86, "belonging")
  canvas.setAttribute("role", "img")
  canvas.setAttribute("aria-label", t(`La poussière dessine ${shape}.`, `The dust draws ${shape}.`))
  const dust = new Dust(900)
  let shaking = 0
  let isRinging = false
  const ring = (): void => {
    strike(step)
    shaking = 1
    dust.scatter()
    isRinging = true
    if (reducedMotion) for (let i = 0; i < 90; i++) dust.settle(figure, 1 / 60)
  }
  const again = createButton(t("Faire sonner", "Ring again"), "button is-quiet")
  again.addEventListener("click", ring)
  const close = createButton(isNew ? t("Garder", "Keep") : t("Reposer", "Put back"))
  const actions = element("div", "keeper-actions")
  actions.append(close, again)
  const dialog = openDialog("shard-note belonging-note", [canvas, element("h2", "", name), element("blockquote", "", page), actions])
  close.addEventListener("click", () => dialog.close())
  close.focus()
  setTimeout(ring, isNew ? 500 : 200)
  animate(canvas, (dt, time) => {
    context.clearRect(0, 0, side, side + 86)
    if (isRinging && !reducedMotion) dust.settle(figure, dt, 6)
    shaking *= 1 - damping(2.4, dt)
    context.fillStyle = "rgba(255, 207, 133, 0.86)"
    paintDust(context, dust, 8, 80, side - 16, 1.5)
    paintThing(context, thing, side / 2 + (reducedMotion ? 0 : Math.sin(time * 70) * shaking * 2.4), 38, 30, reducedMotion ? 0 : time)
  })
}

export function pickUp(stop: Stop): void {
  if (!keeper.find(stop)) return
  showBelonging(stop, true)
}
