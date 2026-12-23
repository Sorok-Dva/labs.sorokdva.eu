import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { reach } from "../../shared/follow.ts"
import { formatNumber, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, reducedMotion, startLoop } from "../../shared/loop.ts"
import { clamp, damping, lerp, TAU } from "../../shared/math.ts"
import { byId, Narrator, setAwayTitle } from "../../shared/page.ts"
import type { Box, Fact, View } from "../../shared/postcard.ts"
import { offerShare } from "../../shared/share.ts"
import { playTone } from "../../shared/sound.ts"
import { record } from "../../shared/community.ts"
import { tell } from "../../shared/standings.ts"
import { drawShard, findShard, recordTrait, trail } from "../../shared/trail.ts"
import { Descent } from "./descent.ts"
import { childCount, childFrame, childScale, createFlower, type Flower } from "./flower.ts"
import { FlowerRenderer } from "./renderer.ts"
import { describeSize, UNIVERSE } from "./scales.ts"
import { apply } from "./similarity.ts"
import { decodeStroke, encodeStroke, normalize, type Point, resample, strokeLength } from "./stroke.ts"

mountChrome({
  slug: "fractales-vivantes",
  title: t("Fractales vivantes", "Living fractals"),
  hasSound: true,
  notice: [
    t(
      "Votre trait et son reflet font un pétale, les pétales font une fleur. Chaque fleur en porte d’autres, au bout de ses pétales et jusque dans son cœur, et il n’y a pas de dernier étage.",
      "Your line and its reflection make a petal, petals make a flower. Every flower carries others, at the tips of its petals and even in its heart, and there is no last floor.",
    ),
    t(
      "Molette ou deux doigts pour descendre et remonter : vous tombez dans la fleur que vous pointez. Cliquez sur une petite fleur pour y aller, faites glisser pour tourner.",
      "Scroll or pinch to go down and up: you fall into the flower you point at. Click a small flower to visit it, drag to turn.",
    ),
    t(
      "La dimension affichée est la dimension de similarité de toutes ces fleurs emboîtées. Un trait vaut 1, une surface vaut 2 ; votre dessin est entre les deux.",
      "The dimension shown is the similarity dimension of all these nested flowers. A line is 1, a surface is 2; your drawing sits in between.",
    ),
  ],
})
setAwayTitle("Ça pousse encore", "Still growing")

const SHARD_FLOOR = 42
/** A flower that fills the screen is taken to be ten centimetres wide. */
const SCREEN_METRES = 0.1
const DIVE_SPEED = 0.75
const FULLY_GROWN = 1e6
/** Floors where the visitor learns how many others stopped before. */
const MILESTONES = [5, 10, 20, 43]

const canvas = byId<HTMLCanvasElement>("stage")
const overlay = byId<HTMLCanvasElement>("overlay")
const context = overlay.getContext("2d")!
const measure = byId("measure")
const narrator = new Narrator(byId("narration"))
const diveButton = byId<HTMLButtonElement>("dive")

let renderer: FlowerRenderer
let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let sketch: Point[] = []
let normalized: Point[] = []
let flower: Flower | null = null
let descent: Descent | null = null
let grown = 0
let arrival = { x: 0, y: 0, zoom: 1 }
/** Floors still to travel, positive on the way down. */
let pending = 0
let idle = 0
let turning = 0
let isDiving = false
let deepest = 0
let hasPassedUniverse = false
let measureTimer = 0
let pointerAt: Point | null = null
let ringAlpha = 0
const pointers = new Map<number, Point>()
let dragDistance = 0

function unit(): number {
  return Math.min(size.width, size.height)
}

function fromCentre(point: Point): Point {
  return { x: point.x - size.width / 2, y: point.y - size.height / 2 }
}

function setDiving(value: boolean): void {
  isDiving = value
  diveButton.textContent = value ? t("S’arrêter", "Stop") : t("Plonger", "Dive")
}

function showControls(): void {
  const has = flower !== null
  document.body.classList.toggle("has-flower", has)
  byId("random").hidden = has
  for (const id of ["dive", "redraw", "share"]) byId(id).hidden = !has
  if (!has) measure.textContent = ""
}

function reset(): void {
  flower = null
  descent = null
  sketch = []
  pending = 0
  setDiving(false)
  history.replaceState(null, "", location.pathname)
  showControls()
  narrator.interrupt(t("Tirez un trait. N’importe lequel.", "Draw a line. Any line."), 9999)
}

/** Turns a normalized stroke into a flower. `drawn` tells where the hand left it on the screen. */
function bloom(points: Point[], drawn?: { x: number; y: number; angle: number; reach: number }): void {
  normalized = points
  flower = createFlower(points)
  reach("flower")
  descent = new Descent(flower)
  renderer.setFlower(flower)
  descent.spin = drawn?.angle ?? -TAU / 4
  arrival = drawn ? { x: drawn.x, y: drawn.y, zoom: drawn.reach / descent.scale(unit()) } : { x: 0, y: 0, zoom: 1 }
  grown = reducedMotion ? FULLY_GROWN : 0
  pending = 0
  turning = 0
  deepest = 0
  hasPassedUniverse = false
  setDiving(false)
  history.replaceState(null, "", `#${encodeStroke(points)}`)
  showControls()
  const { dimension, shape, petals } = flower
  const value = formatNumber(dimension, 2)
  const opening = {
    line: t(`Une ligne droite. Quelle prudence. ${petals} pétales quand même.`, `A straight line. How careful. ${petals} petals anyway.`),
    loop: t(`Vous êtes de retour au point de départ. Lui a fait ${petals} pétales.`, `You are back where you started. It grew ${petals} petals.`),
    curve: t(`Votre trait a fait ${petals} pétales.`, `Your line grew ${petals} petals.`),
  }[shape]
  narrator.interrupt(opening, 3.6)
  narrator.say(t(`Et ${value} dimension${dimension >= 2 ? "s" : ""}.`, `And ${value} dimensions.`), 3)
  const invite = () => narrator.say(t("Chaque petite fleur contient la grande. Entrez dans l’une d’elles.", "Every small flower contains the big one. Enter one of them."), 5)
  // Only lines drawn by a hand say something about people.
  if (drawn) {
    record("fractal-shape", shape)
    const current = flower
    void tell("fractal-petals", petals).then((sentence) => {
      if (flower !== current) return
      if (sentence && descent?.path.length === 0) narrator.say(sentence, 4)
      invite()
    })
  } else invite()
  ;[196, 247, 294, 392, 494].forEach((frequency, i) => setTimeout(() => playTone({ frequency, duration: 0.7, gain: 0.07, type: "triangle" }), i * 190))
}

function finishSketch(): void {
  if (sketch.length < 3 || strokeLength(sketch) < 60) {
    sketch = []
    narrator.interrupt(t("Un point n’a pas de descendance. Tirez un vrai trait.", "A dot has no offspring. Draw a real line."), 9999)
    return
  }
  const even = resample(sketch)
  const { angle, reach } = poseOf(even)
  const start = fromCentre(even[0])
  sketch = []
  bloom(normalize(even), { x: start.x, y: start.y, angle, reach })
}

function poseOf(points: Point[]): { angle: number; reach: number } {
  let reach = 0
  let angle = 0
  for (const point of points) {
    const distance = Math.hypot(point.x - points[0].x, point.y - points[0].y)
    if (distance > reach) {
      reach = distance
      angle = Math.atan2(point.y - points[0].y, point.x - points[0].x)
    }
  }
  return { angle, reach }
}

function randomStroke(): Point[] {
  const points: Point[] = []
  const phase = Math.random() * TAU
  const waves = 0.5 + Math.random() * 1.7
  const height = 0.12 + Math.random() * 0.3
  const hook = (Math.random() - 0.5) * 2.6
  let x = 0
  let y = 0
  for (let i = 0; i < 60; i++) {
    const amount = i / 59
    const heading = Math.sin(amount * TAU * waves + phase) * height * 5 + hook * amount * amount
    x += Math.cos(heading)
    y += Math.sin(heading)
    points.push({ x, y })
  }
  return normalize(resample(points))
}

/** The next flower to enter: the one under the pointer, or any of them during a dive. */
function chooseNext(): number {
  if (!descent || !flower) return 0
  if (isDiving) return Math.random() < 0.16 ? 0 : 1 + Math.floor(Math.random() * flower.petals)
  const at = pointerAt ? fromCentre(pointerAt) : { x: 0, y: 0 }
  return descent.nearest(at.x, at.y, unit())
}

function travel(floors: number): void {
  if (!descent) return
  if (floors > 0 && descent.progress === 0 && pending <= 0) descent.target = chooseNext()
  // A change of mind is obeyed at once instead of being averaged with the previous gesture.
  if (Math.sign(floors) !== Math.sign(pending)) pending = 0
  pending = clamp(pending + floors, -1.6, 1.6)
  idle = 0
}

function move(dt: number): void {
  if (!descent) return
  const before = descent.path.length
  idle += dt
  if (isDiving) {
    const mustWait = descent.path.length === SHARD_FLOOR && !trail.found.includes("fractales-vivantes")
    if (mustWait) setDiving(false)
    else descent.advance(DIVE_SPEED * dt, chooseNext)
  } else if (pending !== 0) {
    // Slows down on arrival, without dragging the last few pixels forever.
    const step = Math.sign(pending) * Math.min(Math.abs(pending), Math.max(Math.abs(pending) * damping(5, dt), 0.14 * dt))
    pending -= step
    descent.advance(step, chooseNext)
  } else if (idle > 0.3 && descent.progress > 0) {
    // At rest the visitor always faces a whole flower, never the gap between two.
    pending = descent.progress > 0.5 ? 1 - descent.progress + 1e-9 : -descent.progress
  }
  if (descent.progress < 1e-6) descent.progress = 0
  if (descent.progress === 0 && pending === 0 && !isDiving && pointers.size === 0 && pointerAt) descent.target = chooseNext()
  if (descent.path.length !== before) arrive(descent.path.length > before)
}

function arrive(isDeeper: boolean): void {
  if (!descent) return
  const floor = descent.path.length
  playTone({ frequency: 110 * 2 ** (((floor * 7) % 24) / 12), duration: isDeeper ? 1.2 : 0.5, gain: 0.05 })
  if (floor > deepest) {
    deepest = floor
    recordTrait("fractalDepth", deepest, "highest")
    for (const step of [1, 5, 10, 20, 42, 43] as const) if (floor === step) reach(`floor-${step}`)
    if (MILESTONES.includes(floor) && trail.traits.fractalDepth === floor) void tell("fractal-depth", floor).then((sentence) => sentence && narrator.say(sentence, 5))
  }
  if (floor === SHARD_FLOOR && !trail.found.includes("fractales-vivantes")) narrator.interrupt(t("Étage 42. Quelqu’un est déjà passé par ici.", "Floor 42. Someone has already been here."), 7)
}

/** The shard lies in the heart of the flower of the forty-second floor. */
function shardPosition(): { x: number; y: number; radius: number } | null {
  if (!descent || trail.found.includes("fractales-vivantes")) return null
  const levels = descent.path.length - SHARD_FLOOR
  if (levels !== 0 && levels !== -1) return null
  const view = descent.view(unit())
  let [x, y] = [view.tx, view.ty]
  let scale = descent.scale(unit())
  if (levels === -1) {
    if (descent.progress < 0.35) return null
    const frame = childFrame(flower!, descent.target)
    ;[x, y] = apply(view, frame.tx, frame.ty)
    scale *= childScale(flower!, descent.target)
  }
  return { x: x + size.width / 2, y: y + size.height / 2, radius: clamp(scale * 0.09, 3, 46) }
}

function drawOverlay(dt: number, time: number): void {
  context.setTransform(size.ratio, 0, 0, size.ratio, 0, 0)
  context.clearRect(0, 0, size.width, size.height)
  context.lineCap = context.lineJoin = "round"
  if (sketch.length > 1) drawSketch()
  if (descent && flower) {
    const isChoosing = descent.progress < 0.2 && grown > 3 && pointerAt !== null && !isDiving
    ringAlpha = lerp(ringAlpha, isChoosing ? 1 : 0, damping(8, dt))
    if (ringAlpha > 0.02) {
      const view = descent.view(unit())
      const frame = childFrame(flower, descent.target)
      const [x, y] = apply(view, frame.tx, frame.ty)
      const radius = descent.scale(unit()) * childScale(flower, descent.target) * flower.radius
      context.strokeStyle = `rgba(255,248,232,${0.9 * ringAlpha})`
      context.lineWidth = 2
      context.setLineDash([3, 9])
      context.beginPath()
      context.arc(x + size.width / 2, y + size.height / 2, radius * (1.02 + 0.02 * Math.sin(time * 3)), 0, TAU)
      context.stroke()
      context.setLineDash([])
    }
  }
  const shard = shardPosition()
  if (shard) drawShard(context, shard.x, shard.y, shard.radius, time)
}

/** While the hand draws, the other petals already copy it around the starting point. */
function drawSketch(): void {
  const [start] = sketch
  const preview = strokeLength(sketch) > 60 ? createFlower(normalize(resample(sketch))) : null
  const petals = preview?.petals ?? 6
  const { angle } = poseOf(sketch)
  for (let i = petals * 2 - 1; i >= 0; i--) {
    const isMirrored = i % 2 === 1
    const turn = (Math.floor(i / 2) * TAU) / petals
    context.save()
    context.translate(start.x, start.y)
    context.rotate(turn + angle)
    if (isMirrored) context.scale(1, -1)
    context.rotate(-angle)
    context.translate(-start.x, -start.y)
    context.strokeStyle = i === 0 ? "#fff3dc" : "rgba(255,120,96,0.55)"
    context.lineWidth = i === 0 ? 6 : 3
    context.beginPath()
    context.moveTo(start.x, start.y)
    for (const point of sketch) context.lineTo(point.x, point.y)
    context.stroke()
    context.restore()
  }
}

function render(time: number): void {
  renderer.draw(descent, size.width, size.height, size.ratio, reducedMotion ? 0 : time, grown, arrival)
}

function updateMeasure(): void {
  if (!descent || !flower) return
  const metres = SCREEN_METRES * descent.magnification
  if (descent.floor === 0) {
    const value = formatNumber(flower.dimension, 2)
    measure.textContent = t(`${flower.petals} pétales, dimension ${value}.`, `${flower.petals} petals, dimension ${value}.`)
    return
  }
  measure.textContent = t(
    `Étage ${descent.floor}. À cette échelle, votre fleur de départ mesure ${describeSize(metres)}.`,
    `Floor ${descent.floor}. At this scale, your first flower measures ${describeSize(metres)}.`,
  )
  if (metres > UNIVERSE && !hasPassedUniverse) {
    hasPassedUniverse = true
    narrator.interrupt(t("Votre trait est plus grand que l’univers observable. Et il n’a pas changé.", "Your line is larger than the observable universe. And it has not changed."), 8)
  }
}

function frame(dt: number, time: number): void {
  if (flower && grown < FULLY_GROWN) {
    grown += dt * 1.5
    if (grown > 9) grown = FULLY_GROWN
  }
  if (grown > 0.7) {
    const amount = damping(2.6, dt)
    arrival.x -= arrival.x * amount
    arrival.y -= arrival.y * amount
    arrival.zoom = arrival.zoom ** (1 - amount)
  }
  if (descent && pointers.size === 0 && turning !== 0) {
    descent.spin += turning * dt
    turning *= 1 - damping(2.2, dt)
    if (Math.abs(turning) < 0.002) turning = 0
  }
  move(dt)
  narrator.update(dt)
  render(time)
  drawOverlay(dt, time)
  measureTimer -= dt
  if (measureTimer <= 0) {
    measureTimer = 0.12
    updateMeasure()
  }
}

canvas.addEventListener("pointerdown", (event) => {
  const point = { x: event.clientX, y: event.clientY }
  canvas.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, point)
  dragDistance = pointers.size > 1 ? Infinity : 0
  turning = 0
  if (!flower) {
    sketch = [point]
    narrator.silence()
  }
})
canvas.addEventListener("pointermove", (event) => {
  const point = { x: event.clientX, y: event.clientY }
  const previous = pointers.get(event.pointerId)
  if (event.pointerType === "mouse") pointerAt = point
  if (!flower || !descent) {
    if (previous && sketch.length) {
      const last = sketch[sketch.length - 1]
      if (Math.hypot(point.x - last.x, point.y - last.y) > 4) sketch.push(point)
    }
    return
  }
  if (!previous) return
  if (pointers.size === 2) {
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)![1]
    const before = Math.hypot(other.x - previous.x, other.y - previous.y)
    const after = Math.hypot(other.x - point.x, other.y - point.y)
    pointerAt = { x: (other.x + point.x) / 2, y: (other.y + point.y) / 2 }
    if (before > 10) travel((Math.log(after / before) / -Math.log(childScale(flower, descent.target))) * 1.1)
  } else {
    // Turning follows the hand around the centre, like a dial.
    const from = fromCentre(previous)
    const to = fromCentre(point)
    const swing = Math.atan2(from.x * to.y - from.y * to.x, from.x * to.x + from.y * to.y)
    dragDistance += Math.hypot(point.x - previous.x, point.y - previous.y)
    if (dragDistance > 8) {
      descent.spin += swing
      turning = lerp(turning, clamp(swing * 60, -4, 4), 0.35)
    }
  }
  pointers.set(event.pointerId, point)
})
canvas.addEventListener("pointerup", (event) => {
  pointers.delete(event.pointerId)
  const point = { x: event.clientX, y: event.clientY }
  if (!flower || !descent) {
    if (sketch.length) finishSketch()
    return
  }
  if (event.pointerType !== "mouse" && pointers.size === 0) pointerAt = null
  if (dragDistance > 8) return
  const shard = shardPosition()
  if (shard && Math.hypot(shard.x - point.x, shard.y - point.y) < shard.radius + 18) {
    findShard("fractales-vivantes")
    return
  }
  if (descent.progress > 0.02 || isDiving) return
  const at = fromCentre(point)
  descent.target = descent.nearest(at.x, at.y, unit())
  pending = 1 + 1e-9
  idle = 0
})
canvas.addEventListener("pointercancel", (event) => {
  pointers.delete(event.pointerId)
  sketch = []
})
canvas.addEventListener("pointerleave", () => pointers.size === 0 && (pointerAt = null))
canvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault()
    if (!flower) return
    if (isDiving) setDiving(false)
    pointerAt = { x: event.clientX, y: event.clientY }
    const pixels = event.deltaMode === 1 ? event.deltaY * 34 : event.deltaY
    // A pinch on a trackpad arrives as tiny wheel steps with the control key held.
    travel(-clamp(event.ctrlKey ? pixels * 7 : pixels, -120, 120) * 0.0026)
  },
  { passive: false },
)
byId("random").addEventListener("click", () => bloom(randomStroke()))
byId("redraw").addEventListener("click", reset)
diveButton.addEventListener("click", () => {
  if (!descent) return
  if (!isDiving && descent.progress === 0) {
    setDiving(true)
    descent.target = chooseNext()
  } else setDiving(!isDiving)
  pending = 0
  if (isDiving) narrator.silence()
})
/** The flower as it stands on the screen, drawn again at the size of the card. */
function photograph({ width, height, stage }: View): HTMLCanvasElement {
  const { width: usualWidth, height: usualHeight } = canvas
  canvas.width = width
  canvas.height = height
  const unit = Math.min(width, height)
  const zoom = (Math.min(stage.width, stage.height) / unit) * 1.16
  const middle = { x: stage.x + stage.width / 2 - width / 2, y: stage.y + stage.height / 2 - height / 2, zoom }
  renderer.draw(descent, width, height, 1, performance.now() / 1000, FULLY_GROWN, middle)
  // The drawing only lasts until the browser takes over, so it is copied at once.
  const copy = document.createElement("canvas")
  copy.width = width
  copy.height = height
  copy.getContext("2d")!.drawImage(canvas, 0, 0)
  canvas.width = usualWidth
  canvas.height = usualHeight
  render(performance.now() / 1000)
  return copy
}

function traceStroke(surface: CanvasRenderingContext2D, box: Box, points: Point[]): void {
  const left = Math.min(...points.map(({ x }) => x))
  const right = Math.max(...points.map(({ x }) => x))
  const top = Math.min(...points.map(({ y }) => y))
  const bottom = Math.max(...points.map(({ y }) => y))
  const scale = Math.min((box.width - 8) / (right - left || 1), (box.height - 8) / (bottom - top || 1))
  const y = box.y + (box.height - (bottom - top) * scale) / 2
  surface.strokeStyle = "#ffc978"
  surface.lineWidth = 6
  surface.lineCap = surface.lineJoin = "round"
  surface.beginPath()
  for (const point of points) surface.lineTo(box.x + 4 + (point.x - left) * scale, y + (point.y - top) * scale)
  surface.stroke()
}

offerShare(byId("share"), ({ compare }) => {
  if (!flower || !descent) return null
  setDiving(false)
  const { floor, magnification } = descent
  const { petals, dimension } = flower
  const points = normalized
  const facts: Fact[] = [{ value: (surface, box) => traceStroke(surface, box, points), label: t("Mon trait de départ", "The line I drew") }]
  if (floor) facts.push({ value: formatNumber(petals), label: t("pétales à chaque étage", "petals on every floor") })
  facts.push({ value: formatNumber(dimension, 2), label: t("Sa dimension, entre la ligne et la surface", "Its dimension, between a line and a surface") })
  const size = describeSize(SCREEN_METRES * magnification)
  const crowd = floor
    ? [t(`À cette échelle, ma fleur de départ mesure ${size}.`, `At this scale, my first flower measures ${size}.`), compare("fractal-depth")].filter(Boolean).join(" ")
    : compare("fractal-petals")
  return {
    file: "fractale-vivante",
    text: t(`J’ai tiré un trait. Il a fait ${petals} pétales, sans fin.`, `I drew a line. It grew ${petals} petals, without end.`),
    path: `${location.pathname}#${encodeStroke(normalized)}`,
    card: {
      title: t("Fractales vivantes", "Living fractals"),
      headline: floor
        ? t(`J’ai tiré un trait. Je suis à l’étage ${formatNumber(floor)} et il n’a pas de fond.`, `I drew a line. I am ${formatNumber(floor)} floor${floor > 1 ? "s" : ""} down and it has no bottom.`)
        : t(`J’ai tiré un trait. Il a fait ${petals} pétales.`, `I drew a line. It grew ${petals} petals.`),
      facts,
      crowd,
      colors: { ground: "#1b0614", ink: "#fff3e4", soft: "#e2c3bd", accent: "#ffc978" },
      veil: 0.9,
      paint: (surface, view) => surface.drawImage(photograph(view), 0, 0),
    },
  }
})
addEventListener("keydown", (event) => {
  if (!flower || event.target instanceof HTMLButtonElement || document.querySelector("dialog[open]")) return
  if (["+", "=", "ArrowDown"].includes(event.key)) travel(1)
  if (["-", "ArrowUp"].includes(event.key)) travel(-1)
})

function begin(): void {
  let isReady = false
  fitCanvas(overlay, () => {}, 1.5)
  fitCanvas(
    canvas,
    (next) => {
      size = next
      if (isReady) return
      isReady = true
      const received = decodeStroke(location.hash.slice(1))
      if (received) bloom(received)
      else reset()
    },
    1.5,
  )
  startLoop(frame)
}

try {
  renderer = new FlowerRenderer(canvas)
  begin()
} catch (error) {
  console.warn(error)
  byId("narration").classList.add("is-visible")
  byId("narration").textContent = t("Ces fleurs ont besoin de WebGL 2, que ce navigateur ne propose pas.", "These flowers need WebGL 2, which this browser does not offer.")
}
if (import.meta.env.DEV) {
  Object.assign(window, {
    lab: {
      get descent() { return descent },
      get flower() { return flower },
      setDiving,
      travel,
      descend(floors: number) { for (let i = 0; i < floors; i++) descent?.advance(1, () => 1 + Math.floor(Math.random() * flower!.petals)) },
      childCount: () => (flower ? childCount(flower) : 0),
    },
  })
}
