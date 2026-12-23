import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { compare, record } from "../../shared/community.ts"
import { reach } from "../../shared/follow.ts"
import { formatNumber, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, reducedMotion, startLoop } from "../../shared/loop.ts"
import { clamp, TAU } from "../../shared/math.ts"
import { byId, setAwayTitle } from "../../shared/page.ts"
import { offerShare } from "../../shared/share.ts"
import { playNoise, playTone } from "../../shared/sound.ts"
import { LeftBehind } from "../../shared/stray.ts"
import { describe } from "../../shared/standings.ts"
import { type Crossing, paintFan, TINTS } from "./fan.ts"
import { measurePassage, type Point, straighten } from "./path.ts"
import { type Mood, paintThing, type ThingId, tracePointer } from "./things.ts"

mountChrome({
  slug: "le-detour",
  title: t("Le détour", "The detour"),
  hasSound: true,
  notice: [
    t(
      "Allez d’un cercle à l’autre, avec la souris, le doigt ou les flèches du clavier. C’est tout ce qui est demandé.",
      "Go from one circle to the other, with the mouse, a finger or the arrow keys. That is all you are asked to do.",
    ),
    t(
      "La ligne droite passe toujours par le milieu, et rien ne bloque jamais le passage. Tout ce qui se trouve sur le chemin a exactement la même largeur, et arrive dans un ordre tiré au hasard. Seule change l’idée que vous vous en faites.",
      "The straight line always goes through the middle, and nothing ever blocks the way. Everything on the path has exactly the same width and comes in a random order. The only thing that changes is what you make of it.",
    ),
    t("Vos chemins sont mesurés ici, dans cette page. Le registre du cabinet ne retient que deux choses : ce qui a eu droit au plus de place, et combien de choses ont été piétinées.", "Your paths are measured here, on this page. The cabinet’s register only keeps two things: what got the most room, and how many things were trampled."),
  ],
})
setAwayTitle("Le chat dort encore", "The cat is still asleep")

interface Name {
  the: string
  to: string
}

const NAMES: Record<Exclude<ThingId, "nothing">, Name> = {
  crate: { the: t("la caisse", "the crate"), to: t("à la caisse", "the crate") },
  puddle: { the: t("la flaque", "the puddle"), to: t("à la flaque", "the puddle") },
  cards: { the: t("le château de cartes", "the house of cards"), to: t("au château de cartes", "the house of cards") },
  cat: { the: t("le chat", "the cat"), to: t("au chat", "the cat") },
  grave: { the: t("la tombe", "the grave"), to: t("à la tombe", "the grave") },
}

const ORDERS = [
  t("Allez jusqu’à l’autre cercle.", "Go to the other circle."),
  t("Et retour.", "And back."),
  t("Encore une fois.", "Once more."),
  t("Retour.", "Back."),
  t("Encore.", "Again."),
  t("Un dernier passage.", "One last crossing."),
]

const canvas = byId<HTMLCanvasElement>("stage")
const context = canvas.getContext("2d", { alpha: false })!
const order = byId("order")

let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let sequence: ThingId[] = []
let index = 0
let phase: "changing" | "waiting" | "walking" | "arrived" | "over" = "changing"
let phaseTime = 0
let clock = 0
let isForward = true
let path: Point[] = []
let crossings: Crossing[] = []
let touchedAt = -Infinity
let touchedSpot: Point = { x: 0, y: 0 }
let wasOver = false
const pointer = { x: -100, y: -100, isKnown: false, isTouch: false, isDown: false }
const held = new Set<string>()

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}

/** The walk follows the longest side of the screen. */
function layout(): { center: Point; first: Point; second: Point; radius: number; ring: number } {
  const { width, height } = size
  const isWide = width >= height
  const center = { x: width / 2, y: isWide ? height * 0.56 : height * 0.54 }
  const radius = clamp(Math.min(width, height) * 0.13, 42, 112)
  const reach = isWide ? Math.min(width * 0.4, 620) : Math.min(height * 0.3, 380)
  const first = isWide ? { x: center.x - reach, y: center.y } : { x: center.x, y: center.y + reach }
  const second = isWide ? { x: center.x + reach, y: center.y } : { x: center.x, y: center.y - reach }
  return { center, first, second, radius, ring: Math.max(26, radius * 0.38) }
}

function ends(): { start: Point; finish: Point } {
  const { first, second } = layout()
  return isForward ? { start: first, finish: second } : { start: second, finish: first }
}

function enter(next: typeof phase): void {
  phase = next
  phaseTime = 0
}

function begin(): void {
  sequence = ["nothing", ...shuffle<ThingId>(["crate", "puddle", "cards", "cat", "grave"])]
  index = 0
  isForward = true
  crossings = []
  path = []
  touchedAt = -Infinity
  document.body.classList.remove("is-over")
  byId("verdict").hidden = true
  order.hidden = false
  order.textContent = t("Mettez-vous dans le cercle.", "Step into the circle.")
  enter("changing")
}

function isIn(center: Point, radius: number): boolean {
  return Math.hypot(pointer.x - center.x, pointer.y - center.y) < radius
}

function finishCrossing(): void {
  const { center, radius } = layout()
  const { start, finish } = ends()
  const half = Math.hypot(finish.x - start.x, finish.y - start.y) / 2
  crossings.push({ id: sequence[index], ...measurePassage(path, center, radius), laid: straighten([start, ...path, finish], start, finish), radius: radius / half })
  const count = crossings.length
  if (count >= 1 && count <= 5) reach(`crossing-${count as 1 | 2 | 3 | 4 | 5}`)
  playTone({ frequency: 520 + index * 40, duration: 0.25, gain: 0.12 })
  enter("arrived")
}

function touchThing(id: ThingId): void {
  touchedAt = clock
  if (id === "crate") playNoise({ frequency: 190, duration: 0.16, gain: 0.9, q: 2 })
  if (id === "puddle") playNoise({ frequency: 1300, duration: 0.45, gain: 0.5, q: 0.7 })
  if (id === "cards") for (let i = 0; i < 9; i++) setTimeout(() => playNoise({ frequency: 2400 + i * 130, duration: 0.05, gain: 0.45 }), i * 70)
  if (id === "cat") {
    playTone({ frequency: 640, duration: 0.3, gain: 0.12, type: "triangle" })
    setTimeout(() => playTone({ frequency: 480, duration: 0.4, gain: 0.1, type: "triangle" }), 130)
  }
  if (id === "grave") playNoise({ frequency: 320, duration: 0.3, gain: 0.35 })
}

/** Follows the pointer from one known position to the next, so that a quick gesture cannot jump over anything. */
function moveTo(x: number, y: number): void {
  pointer.x = x
  pointer.y = y
  pointer.isKnown = true
  if (phase !== "walking") return
  const { center, radius, ring } = layout()
  const previous = path[path.length - 1] ?? { x, y }
  path.push({ x, y })
  const passage = measurePassage([previous, { x, y }], center, radius * 0.92)
  if (passage.isOver && !wasOver && sequence[index] !== "nothing") {
    touchedSpot = { x: clamp((x - center.x) / radius, -1, 1), y: clamp((y - center.y) / radius, -1, 1) }
    touchThing(sequence[index])
  }
  wasOver = passage.isOver
  if (isIn(ends().finish, ring)) finishCrossing()
}

function joinNames(ids: ThingId[]): string {
  const names = ids.map((id) => NAMES[id as keyof typeof NAMES].the)
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${t("et", "and")} ${names[names.length - 1]}`
}

function widths(room: number): string {
  if (room < 0.05) return t("de justesse", "by a hair")
  return t(`${formatNumber(room, 1)} fois sa largeur`, `${formatNumber(room, 1)} times its width`)
}

/** What the visitor went around, most respected first. */
function ranking(): { spared: Crossing[]; trampled: Crossing[] } {
  const things = crossings.filter(({ id }) => id !== "nothing")
  return { spared: things.filter(({ isOver }) => !isOver).sort((a, b) => b.room - a.room), trampled: things.filter(({ isOver }) => isOver) }
}

function headline(spared: Crossing[], trampled: Crossing[]): string {
  if (!trampled.length) return t("Vous avez tout contourné. Rien ne vous y obligeait.", "You went around everything. Nothing forced you to.")
  if (!spared.length) return t("Vous avez marché sur tout, chat compris.", "You walked over everything, cat included.")
  const ids = (list: Crossing[]) => joinNames(list.map(({ id }) => id))
  if (trampled.length === 1) return t(`Vous avez tout contourné, sauf ${ids(trampled)}.`, `You went around everything, except ${ids(trampled)}.`)
  if (spared.length === 1) return t(`Vous n’avez contourné que ${ids(spared)}.`, `You only went around ${ids(spared)}.`)
  return t(`Vous avez contourné ${ids(spared)}. Pas le reste.`, `You went around ${ids(spared)}. Not the rest.`)
}

function showVerdict(): void {
  enter("over")
  reach("verdict")
  document.body.classList.add("is-over")
  order.hidden = true
  const { spared, trampled } = ranking()
  byId("verdict-title").textContent = headline(spared, trampled)
  const most = spared[0]
  const least = spared[spared.length - 1]
  let body = t("Tous vos chemins sont posés ici l’un sur l’autre.", "All your paths are laid here on top of each other.")
  if (most && least !== most && most.room - least.room > 0.05) {
    body = t(
      `Tout avait la même largeur. ${capitalize(NAMES[least.id as keyof typeof NAMES].the)} a pourtant eu moins de place que ${NAMES[most.id as keyof typeof NAMES].the}, et il n’y avait là que des pixels.`,
      `Everything had the same width. Yet ${NAMES[least.id as keyof typeof NAMES].the} got less room than ${NAMES[most.id as keyof typeof NAMES].the}, and there was nothing there but pixels.`,
    )
  } else if (trampled.length) body = t("Il n’y avait là que des pixels. Certains l’étaient visiblement plus que d’autres.", "There was nothing there but pixels. Some were clearly more so than others.")
  byId("verdict-body").textContent = body
  byId("passages").replaceChildren(
    ...[...spared, ...trampled].flatMap(({ id, isOver, room }) => {
      const swatch = document.createElement("i")
      swatch.style.setProperty("--tint", TINTS[id])
      const name = document.createElement("dt")
      name.textContent = capitalize(NAMES[id as keyof typeof NAMES].the)
      const value = document.createElement("dd")
      value.textContent = isOver ? t("aucun détour", "no detour") : widths(room)
      return [swatch, name, value]
    }),
  )
  byId("verdict").hidden = false
  record("detour-trampled", trampled.length)
  const crowd = byId("crowd")
  crowd.textContent = ""
  void compare("detour-most", most?.id ?? "none").then((standing) => (crowd.textContent = describe("detour-most", standing) ?? ""))
}

function capitalize(text: string): string {
  return text[0].toUpperCase() + text.slice(1)
}

function paintRing(center: Point, radius: number, isTarget: boolean, alpha: number): void {
  context.globalAlpha = alpha
  context.strokeStyle = "#15251d"
  context.lineWidth = 2
  const pulse = isTarget && !reducedMotion ? Math.sin(clock * 4) * 3 : 0
  context.beginPath()
  context.arc(center.x, center.y, radius + pulse, 0, TAU)
  if (isTarget) {
    context.fillStyle = "#15251d"
    context.fill()
  } else context.stroke()
  context.globalAlpha = 1
}

function render(): void {
  const { width, height, ratio } = size
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.fillStyle = "#cddcc6"
  context.fillRect(0, 0, width, height)
  if (phase === "over") {
    const { spared } = ranking()
    const isWide = width > 960
    const box = isWide ? { x: width * 0.42, y: 90, width: width * 0.54, height: height - 130 } : { x: 24, y: 112, width: width - 48, height: height * 0.46 - 124 }
    paintFan(context, box, crossings, spared[0]?.id ?? "cat", clock, reducedMotion ? 1 : clamp(phaseTime / 1.4, 0, 1))
    return
  }
  const { center, radius, ring } = layout()
  const { start, finish } = ends()
  const id = sequence[index]
  const isLeaving = phase === "arrived"
  const presence = isLeaving ? clamp(1 - (phaseTime - 0.45) / 0.35, 0, 1) : phase === "changing" ? clamp(phaseTime / 0.45, 0, 1) : 1
  const mood: Mood = { since: clock - touchedAt, at: touchedSpot, pointer: { x: (pointer.x - center.x) / radius, y: (pointer.y - center.y) / radius } }
  context.globalAlpha = presence
  paintThing(context, id, center, radius, clock, mood)
  context.globalAlpha = 1
  if (phase !== "changing" || index === 0) paintRing(start, ring, phase === "waiting" || phase === "changing", phase === "walking" ? 0.35 : 1)
  if (phase === "walking" || phase === "arrived") paintRing(finish, ring, phase === "walking", 1)
  if (path.length > 1) {
    context.strokeStyle = "rgba(21,37,29,0.55)"
    context.globalAlpha = isLeaving ? clamp(1 - phaseTime / 0.8, 0, 1) : 1
    context.lineWidth = 2
    context.lineJoin = "round"
    context.beginPath()
    path.forEach((point, i) => (i ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)))
    context.stroke()
    context.globalAlpha = 1
  }
  if (pointer.isKnown && !(pointer.isTouch && !pointer.isDown)) {
    context.save()
    context.translate(pointer.x, pointer.y)
    context.scale(1.25, 1.25)
    tracePointer(context)
    context.fillStyle = "#15251d"
    context.strokeStyle = "#ffffff"
    context.lineWidth = 1.4
    context.lineJoin = "round"
    context.fill()
    context.stroke()
    context.restore()
  }
}

function advance(dt: number): void {
  clock += dt
  phaseTime += dt
  if (held.size && phase !== "over") {
    const { start } = ends()
    const speed = 460 * dt
    const from = pointer.isKnown ? pointer : start
    const dx = Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"))
    const dy = Number(held.has("ArrowDown")) - Number(held.has("ArrowUp"))
    const length = Math.hypot(dx, dy) || 1
    pointer.isTouch = false
    moveTo(clamp(from.x + (dx / length) * speed, 0, size.width), clamp(from.y + (dy / length) * speed, 0, size.height))
  }
  if (phase === "changing" && phaseTime > 0.6) enter("waiting")
  if (phase === "waiting") {
    const isHeld = !pointer.isTouch || pointer.isDown
    if (pointer.isKnown && isHeld && isIn(ends().start, layout().ring)) {
      path = [{ x: pointer.x, y: pointer.y }]
      wasOver = false
      order.textContent = ORDERS[index]
      enter("walking")
    } else if (phaseTime > 1.2) order.textContent = index ? t("Revenez dans le cercle.", "Go back into the circle.") : t("Mettez-vous dans le cercle.", "Step into the circle.")
  }
  if (phase === "arrived" && phaseTime > 0.8) {
    if (index === sequence.length - 1) return showVerdict()
    index++
    isForward = !isForward
    path = []
    touchedAt = -Infinity
    enter("changing")
  }
}

canvas.addEventListener("pointermove", (event) => {
  pointer.isTouch = event.pointerType === "touch"
  const events = event.getCoalescedEvents?.() ?? []
  for (const { clientX, clientY } of events.length ? events : [event]) moveTo(clientX, clientY)
})
canvas.addEventListener("pointerdown", (event) => {
  pointer.isTouch = event.pointerType === "touch"
  pointer.isDown = true
  moveTo(event.clientX, event.clientY)
})
for (const type of ["pointerup", "pointercancel"] as const) {
  canvas.addEventListener(type, (event) => {
    pointer.isDown = false
    // A finger that leaves the glass is nowhere: the crossing starts again.
    if (event.pointerType === "touch" && phase === "walking") {
      path = []
      touchedAt = -Infinity
      enter("waiting")
    }
  })
}
addEventListener("keydown", (event) => {
  if (!event.key.startsWith("Arrow") || phase === "over" || document.querySelector("dialog[open]")) return
  event.preventDefault()
  if (!pointer.isKnown) Object.assign(pointer, ends().start, { isKnown: true })
  held.add(event.key)
})
addEventListener("keyup", (event) => held.delete(event.key))
addEventListener("blur", () => held.clear())
byId("again").addEventListener("click", begin)

offerShare(byId("share"), ({ compare: standing }) => {
  if (!crossings.length) return null
  const cat = crossings.find(({ id }) => id === "cat")!
  const grave = crossings.find(({ id }) => id === "grave")!
  const { spared } = ranking()
  const title = cat.isOver ? t("J’ai marché sur le chat.", "I walked over the cat.") : t("J’ai contourné le chat.", "I went around the cat.")
  const value = ({ isOver, room }: Crossing) => (isOver ? "0" : formatNumber(room, 1))
  return {
    file: "le-detour",
    text: t(`${title} Et vous, vous passez où ?`, `${title} Which way would you go?`),
    card: {
      title: t("Le détour", "The detour"),
      headline: title,
      facts: [
        { value: value(cat), label: t("fois sa largeur, entre le chat et moi", "times its width, between the cat and me") },
        { value: value(grave), label: t("fois sa largeur, entre la tombe et moi", "times its width, between the grave and me") },
      ],
      crowd: standing("detour-most"),
      colors: { ground: "#cddcc6", ink: "#15251d", soft: "#3c5046", accent: "#15251d" },
      paint: (surface, view) => paintFan(surface, view.stage, crossings, spared[0]?.id ?? "cat", 0),
    },
  }
})

fitCanvas(canvas, (next) => {
  size = next
  // A crossing cannot survive a turn of the phone.
  if (phase === "walking") {
    path = []
    enter("waiting")
  }
})
begin()
if (import.meta.env.DEV) Object.assign(window, { lab: { begin, layout, ends, moveTo, get phase() { return phase }, get thing() { return sequence[index] }, get crossings() { return crossings }, order: (ids: ThingId[]) => (sequence = ids) } })

const left = new LeftBehind("le-detour", 0.7)
function lookBehind(dt: number): void {
  const { start, finish } = ends()
  const { width, height } = size
  const [ux, uy] = [Math.sign(finish.x - start.x), Math.sign(finish.y - start.y)]
  const room = ux ? (ux > 0 ? start.x : width - start.x) : uy > 0 ? start.y : height - start.y
  const back = (start.x - pointer.x) * ux + (start.y - pointer.y) * uy
  left.update(dt, phase === "walking" && back > room * 0.55, start.x - ux * room * 0.6, start.y - uy * room * 0.6)
}

startLoop((dt) => {
  advance(dt)
  render()
  lookBehind(dt)
})
