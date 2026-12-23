import "./keeper.css"
import { shareText } from "../shared/chrome.ts"
import { t } from "../shared/i18n.ts"
import { keeper } from "../shared/keeper.ts"
import { reducedMotion } from "../shared/loop.ts"
import { clamp, damping } from "../shared/math.ts"
import { createRandom } from "../shared/random.ts"
import { signal } from "../shared/signal.ts"
import { playNoise, playTone } from "../shared/sound.ts"
import { trail } from "../shared/trail.ts"
import { animate, createButton, createSurface, element, openDialog } from "./dom.ts"
import { drawPlate, dustOn, GRID, readPlate, writePlate } from "./glass.ts"

const HASH = /^#plate=(.+)$/
/** An answer faster than this has not travelled far. */
const QUICK = 3 * 60_000
const CELL = 3.6
const SIDE = GRID * CELL
const MARGIN = 16
const PANE = SIDE + MARGIN * 2
/** Room to put the second plate next to the first one. */
const [WIDTH, HEIGHT] = [460, 440]
const REACH = 9

/** The plate of this browser. It is only drawn when somebody looks at it. */
function ownPlate(): string {
  const { plate } = keeper.read()
  if (plate) return plate
  const drawn = drawPlate()
  keeper.write({ plate: drawn })
  return drawn
}

/** Grains have the same shape on every plate: laid on each other, equal ones are one. */
function sprinkle(context: CanvasRenderingContext2D, cells: Uint8Array): void {
  const shape = createRandom(7)
  context.fillStyle = "#ffcf85"
  cells.forEach((isDusty, i) => {
    const [dx, dy, size] = [shape(), shape(), shape()]
    if (!isDusty) return
    context.beginPath()
    context.arc(MARGIN + ((i % GRID) + 0.38 + dx * 0.24) * CELL, MARGIN + (Math.floor(i / GRID) + 0.38 + dy * 0.24) * CELL, CELL * (0.42 + size * 0.16), 0, 7)
    context.fill()
  })
}

/** What two plates do not have in common. It is a picture only if neither of them was one. */
function paintDifference(a: string, b: string): HTMLCanvasElement {
  const { canvas, context } = createSurface(PANE, PANE)
  const [first, second] = [dustOn(a), dustOn(b)]
  context.shadowColor = "#ffae4d"
  context.shadowBlur = 7
  sprinkle(context, first.map((cell, i) => Number(cell !== second[i])))
  return canvas
}

/** A pane as it is: glass, and grains where its number says. Nothing else is ever drawn on it. */
function paintPane(plate: string): HTMLCanvasElement {
  const { canvas, context } = createSurface(PANE, PANE)
  context.fillStyle = "rgba(160, 200, 255, 0.075)"
  context.strokeStyle = "rgba(210, 228, 255, 0.55)"
  context.lineWidth = 1.2
  context.beginPath()
  context.roundRect(1, 1, PANE - 2, PANE - 2, 7)
  context.fill()
  context.stroke()
  const sheen = context.createLinearGradient(0, 0, PANE, PANE)
  sheen.addColorStop(0.1, "rgba(255,255,255,0)")
  sheen.addColorStop(0.22, "rgba(255,255,255,0.09)")
  sheen.addColorStop(0.3, "rgba(255,255,255,0)")
  context.fillStyle = sheen
  context.fill()
  sprinkle(context, dustOn(plate))
  return canvas
}

export interface PlateOptions {
  /** Called once two plates have shown what they had to show. */
  onKey?: () => void
}

/** Opens the plate that came with the address, if there is one. */
export function plateInAddress(): string | null {
  const text = HASH.exec(location.hash)?.[1]
  if (!text) return null
  // Neither a reload nor a copied address should bring it back.
  history.replaceState(history.state, "", location.pathname + location.search)
  return readPlate(decodeURIComponent(text)) ?? ""
}

export function openPlates(received: string | null, { onKey }: PlateOptions = {}): void {
  const open = document.querySelector<HTMLDialogElement>("dialog[open]")
  // What somebody sent goes first: it is only read once from the address.
  if (open && received === null) return
  open?.close()
  const own = ownPlate()
  let other: string | null = null
  let pane: HTMLCanvasElement | null = null
  let difference: HTMLCanvasElement | null = null
  let isJoined = false
  /** Where the second plate is, away from the first one. */
  const away = { x: 0, y: 0 }
  let glow = 0

  const base = paintPane(own)
  const { canvas, context } = createSurface(WIDTH, HEIGHT, "plates")
  const title = element("h2", "", t("Une plaque de verre", "A plate of glass"))
  const text = element("p")
  text.setAttribute("role", "status")
  const number = element("p", "plate-number", t(`N° ${writePlate(own)}`, `No. ${writePlate(own)}`))
  const join = createButton(t("Poser l’une sur l’autre", "Lay one on the other"))
  const lend = createButton(t("Prêter la vôtre", "Lend yours"), "button")
  const close = createButton(t("Refermer", "Close"), "button is-quiet")
  const actions = element("div", "keeper-actions")
  actions.append(join, lend, close)

  const form = element("form", "plate-form")
  const label = element("label", "", t("Le numéro d’une autre plaque", "The number of another plate"))
  const field = element("input")
  field.name = "plate"
  field.autocomplete = "off"
  field.spellcheck = false
  field.maxLength = 12
  field.autocapitalize = "characters"
  const lay = createButton(t("La poser à côté", "Put it next to yours"), "button is-quiet")
  lay.type = "submit"
  label.append(field)
  form.append(label, lay)

  const place = (): { x: number; y: number } => ({ x: (WIDTH - PANE) / 2, y: (HEIGHT - PANE) / 2 })
  const describePicture = (): void => {
    canvas.setAttribute("aria-label", isJoined && other !== own
      ? t("Deux plaques l’une sur l’autre. La poussière dessine une clé.", "Two plates, one on the other. The dust draws a key.")
      : other
        ? t("Deux plaques de verre couvertes de poussière.", "Two plates of glass covered in dust.")
        : t("Une plaque de verre couverte de poussière.", "A plate of glass covered in dust."))
  }

  const show = (plate: string): void => {
    if (plate === own) {
      text.textContent = t("C’est la vôtre. Sur elle-même, elle ne donne rien de plus.", "That one is yours. On itself, it shows nothing more.")
      return
    }
    other = plate
    pane = paintPane(plate)
    difference = paintDifference(own, plate)
    lend.classList.add("is-quiet")
    isJoined = false
    glow = 0
    away.x = 58
    away.y = 34
    title.textContent = t("Deux plaques de verre", "Two plates of glass")
    text.textContent = t("Celle-ci vient de quelqu’un d’autre.", "This one comes from somebody else.")
    join.hidden = false
    form.hidden = true
    canvas.tabIndex = 0
    describePicture()
  }

  const settle = (): void => {
    if (isJoined || !other) return
    isJoined = true
    away.x = away.y = 0
    join.hidden = true
    const { lentAt, other: before } = keeper.read()
    const isQuick = Date.now() - lentAt < QUICK
    keeper.write({ other })
    playNoise({ frequency: 2600, duration: 0.12, gain: 0.5, q: 3 })
    ;[880, 1319, 1760].forEach((frequency, i) => playTone({ frequency, duration: 1.8, gain: 0.06, delay: 0.25 + i * 0.12 }))
    title.textContent = t("Une clé", "A key")
    const lines = [t("Elle n’était ni sur l’une, ni sur l’autre.", "It was on neither of them.")]
    if (isQuick) lines.push(t("La réponse a été rapide. Le cabinet ne demande pas qui tenait l’autre plaque.", "That was a quick answer. The cabinet is not asking who was holding the other plate."))
    lines.push(trail.finished ? t("Quelque chose a tourné, derrière le meuble.", "Something has turned, behind the furniture.") : t("Gardez-la. Vous ne savez pas encore ce qu’elle ouvre.", "Keep it. You do not know yet what it opens."))
    text.textContent = lines.join(" ")
    lend.textContent = t("Prêter la vôtre en retour", "Lend yours in return")
    lend.classList.remove("is-quiet")
    describePicture()
    if (!before) signal("two-plates")
    onKey?.()
  }

  lend.addEventListener("click", async () => {
    const name = lend.textContent
    const answer = await shareText(t("Une plaque de verre du cabinet. Seule, elle ne montre rien.", "A plate of glass from the cabinet. On its own, it shows nothing."), `/#plate=${own}`)
    keeper.write({ lentAt: Date.now() })
    if (!answer) return
    lend.textContent = answer
    setTimeout(() => (lend.textContent = name), 2600)
  })
  join.addEventListener("click", () => {
    settle()
    lend.focus()
  })
  form.addEventListener("submit", (event) => {
    event.preventDefault()
    const plate = readPlate(field.value)
    if (!plate) {
      text.textContent = t("Aucune plaque ne porte ce numéro. Relisez-le.", "No plate carries this number. Read it again.")
      field.select()
      return
    }
    show(plate)
    if (other) canvas.focus()
  })

  let held: { x: number; y: number } | null = null
  const move = (dx: number, dy: number): void => {
    away.x = clamp(away.x + dx, -110, 110)
    away.y = clamp(away.y + dy, -110, 110)
    if (Math.hypot(away.x, away.y) < REACH) settle()
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (!other || isJoined) return
    held = { x: event.clientX, y: event.clientY }
    canvas.setPointerCapture(event.pointerId)
  })
  canvas.addEventListener("pointermove", (event) => {
    if (!held || isJoined) return
    const scale = WIDTH / canvas.clientWidth
    move((event.clientX - held.x) * scale, (event.clientY - held.y) * scale)
    held = { x: event.clientX, y: event.clientY }
  })
  for (const kind of ["pointerup", "pointercancel"] as const) canvas.addEventListener(kind, () => (held = null))
  canvas.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[event.key]
    if (!step || !other || isJoined) return
    event.preventDefault()
    move(step[0], step[1])
  })

  canvas.setAttribute("role", "img")
  join.hidden = true
  text.textContent = received === ""
    ? t("La plaque que l’on vous a prêtée s’est cassée en chemin. Voici la vôtre.", "The plate you were lent broke on the way. Here is yours.")
    : t("De la poussière, et c’est tout.", "Dust, and that is all.")
  describePicture()
  if (received) show(received)
  const known = keeper.read().other
  if (received === null && known) {
    // Already solved: it is only looked at again.
    show(known)
    isJoined = true
    away.x = away.y = 0
    glow = 1
    join.hidden = true
    title.textContent = t("Une clé", "A key")
    text.textContent = t("Elle n’était ni sur l’une, ni sur l’autre.", "It was on neither of them.")
    describePicture()
  }

  const dialog = openDialog("shard-note plate-note", [canvas, number, title, text, actions, form])
  close.addEventListener("click", () => dialog.close())
  ;(received && other ? join : close).focus()
  const drawn = { x: away.x, y: away.y }
  animate(canvas, (dt, time) => {
    const rate = reducedMotion ? 1 : damping(held ? 40 : 14, dt)
    drawn.x += (away.x - drawn.x) * rate
    drawn.y += (away.y - drawn.y) * rate
    glow += ((isJoined ? 1 : 0) - glow) * (reducedMotion ? 1 : damping(1.6, dt))
    context.clearRect(0, 0, WIDTH, HEIGHT)
    const { x, y } = place()
    // A light under the glass, brighter once there is something to see.
    const light = context.createRadialGradient(WIDTH / 2, HEIGHT / 2, 10, WIDTH / 2, HEIGHT / 2, 240)
    light.addColorStop(0, `rgba(255, 176, 90, ${0.1 + glow * 0.16})`)
    light.addColorStop(1, "rgba(255, 176, 90, 0)")
    context.fillStyle = light
    context.fillRect(0, 0, WIDTH, HEIGHT)
    // The dust they share settles down, and only the rest still shines.
    context.globalAlpha = 1 - glow * 0.72
    context.drawImage(base, x, y, PANE, PANE)
    const sway = reducedMotion || held || isJoined ? 0 : 1
    if (pane) context.drawImage(pane, x + drawn.x + Math.sin(time * 0.9) * 2.5 * sway, y + drawn.y + Math.cos(time * 0.7) * 2.5 * sway, PANE, PANE)
    context.globalAlpha = glow
    if (difference && glow > 0.01) context.drawImage(difference, x, y, PANE, PANE)
    context.globalAlpha = 1
  })
}
