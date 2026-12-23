import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { reach } from "../../shared/follow.ts"
import { formatNumber, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, startLoop } from "../../shared/loop.ts"
import { clamp, damping, lerp, TAU } from "../../shared/math.ts"
import { NIGHT } from "../../shared/postcard.ts"
import { randomSeed } from "../../shared/random.ts"
import { type Crowd, offerShare, type Shareable } from "../../shared/share.ts"
import { playNoise, playTone } from "../../shared/sound.ts"
import { tell } from "../../shared/standings.ts"
import { drawShard, findShard, recordTrait, trail } from "../../shared/trail.ts"
import { drawBody, drawPortrait } from "./anatomy.ts"
import { openBestiary } from "./bestiary.ts"
import { paintSpecimens } from "./card.ts"
import { openCollection } from "./collection.ts"
import type { Genome } from "./genome.ts"
import { type Kind, kindOf, KINDS } from "./kinds.ts"
import { LineageStream } from "./lineage.ts"
import { type Creature, ESTABLISHED, HUNTER_DIET, type Species, STEP, World } from "./world.ts"

mountChrome({
  slug: "microcosm",
  title: "Microcosm",
  hasSound: true,
  notice: [
    t(
      "Tout descend d’un seul ancêtre. À chaque division, l’enfant hérite des gènes de son parent, avec quelques erreurs. Rien d’autre n’est décidé d’avance.",
      "Everything descends from a single ancestor. At each division the child inherits its parent’s genes, with a few mistakes. Nothing else is planned.",
    ),
    t(
      "Votre lumière fait pousser des algues dorées. L’ombre nourrit un plancton bleu. La couleur d’une créature dit laquelle des deux elle digère : en déplaçant la lumière, vous choisissez qui survit.",
      "Your light grows golden algae. The shade feeds a blue plankton. A creature’s colour tells which of the two it digests: by moving the light, you choose who survives.",
    ),
    t(
      "Les piquants protègent mais ralentissent. Les yeux voient loin mais coûtent cher. Des mandibules signalent un chasseur. Touchez une créature pour la suivre, ou une bande du bas pour repérer son espèce.",
      "Spikes protect but slow down. Eyes see far but are expensive. Mandibles mean a hunter. Touch a creature to follow it, or a band at the bottom to spot its species.",
    ),
  ],
})

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

const canvas = byId<HTMLCanvasElement>("stage")
const context = canvas.getContext("2d")!
const streamCanvas = byId<HTMLCanvasElement>("stream")
const message = byId("message")
const census = byId("census")
const card = byId("card")
const bestiaryButton = byId<HTMLButtonElement>("bestiary")
const portrait = byId<HTMLCanvasElement>("portrait")

let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let world: World
let stream = new LineageStream(streamCanvas)
let speed = 1
let backlog = 0
let touched = false
let selected: Creature | null = null
let highlighted: Species | null = null
let zoom = 1
let targetZoom = 1
let streamedSamples = 0
const collection = openCollection()
/** Kinds met since the bestiary was last opened. */
const fresh = new Set<string>()
let latest: Kind | null = null
let isReading = false
const camera = { x: 0, y: 0 }
const pointer = { x: 0, y: 0 }

/** The one thing in the drop that descends from nobody. It keeps away from the light. */
const orphan = { x: 0, y: 0 }
const ORPHAN_ARRIVAL = 50

const water = document.createElement("canvas")
const waterContext = water.getContext("2d")!
let waterPixels: ImageData

function createWorld(): void {
  const aspect = clamp(size.width / size.height, 0.42, 2.6)
  const area = size.width < 640 ? 950_000 : 1_600_000
  const height = Math.sqrt(area / aspect)
  world = new World(height * aspect, height, randomSeed())
  camera.x = world.width / 2
  camera.y = world.height / 2
  water.width = world.columns
  water.height = world.rows
  waterPixels = waterContext.createImageData(world.columns, world.rows)
  orphan.x = world.width * 0.06
  orphan.y = world.height * 0.2
  selected = null
  highlighted = null
  streamedSamples = 0
  zoom = targetZoom = 1
  meet(world.species[0].founder, world.species[0])
  renderCard()
}

function baseScale(): number {
  return Math.max(size.width / world.width, size.height / world.height)
}

function toWorld(clientX: number, clientY: number): { x: number; y: number } {
  const scale = baseScale() * zoom
  return { x: camera.x + (clientX - size.width / 2) / scale, y: camera.y + (clientY - size.height / 2) / scale }
}

// Messages are queued: the visitor reads one line at a time.
const queue: { html: string; seconds: number }[] = []
let messageTimer = 0
function announce(text: string, name = "", seconds = 4): void {
  if (queue.length > 2) queue.shift()
  const line = document.createElement("span")
  line.append(text)
  if (name) {
    const emphasis = document.createElement("em")
    emphasis.textContent = name
    line.append(" ", emphasis)
  }
  queue.push({ html: line.innerHTML, seconds })
}

function updateMessages(dt: number): void {
  messageTimer -= dt
  if (messageTimer > 0) return
  if (message.classList.contains("is-visible")) {
    message.classList.remove("is-visible")
    messageTimer = 0.8
    return
  }
  const next = queue.shift()
  if (!next) return
  message.innerHTML = next.html
  message.classList.add("is-visible")
  messageTimer = next.seconds
}

function fullName(species: Species): string {
  return `${species.genus} ${species.epithet}`
}

/** Adds a creature to the bestiary. Tells its kind when nobody had seen it before. */
function meet(genome: Genome, species: Species): Kind | null {
  const kind = kindOf(genome)
  const isNew = collection.meet(kind, genome, fullName(species), Date.now())
  if (isNew) {
    for (const step of [2, 5, 10, 21, 42] as const) if (collection.size >= step) reach(`kinds-${step}`)
    fresh.add(kind.id)
    latest = kind
  }
  renderBestiaryButton()
  return isNew ? kind : null
}

function renderBestiaryButton(): void {
  bestiaryButton.textContent = t(`Bestiaire, ${collection.size} sur ${KINDS.length}`, `Bestiary, ${collection.size} of ${KINDS.length}`)
  bestiaryButton.classList.toggle("is-fresh", fresh.size > 0)
}

function readBestiary(): void {
  const alive = new Map<Kind, Creature[]>()
  for (const creature of world.creatures) {
    const kind = kindOf(creature.genome)
    const others = alive.get(kind)
    if (others) others.push(creature)
    else alive.set(kind, [creature])
  }
  noteCrowds()
  isReading = true
  openBestiary({
    collection,
    fresh: new Set(fresh),
    first: (selected && kindOf(selected.genome)) ?? latest ?? KINDS[0],
    drop: {
      countAlive: (kind) => alive.get(kind)?.length ?? 0,
      // The one with the longest life ahead: nobody wants to follow a creature for two seconds.
      follow: (kind) => select((alive.get(kind) ?? []).reduce<Creature | null>((best, one) => (best && best.lifespan - best.age > one.lifespan - one.age ? best : one), null)),
    },
    onClose: () => (isReading = false),
  })
  fresh.clear()
  renderBestiaryButton()
}

/** The bestiary keeps the largest crowd ever seen for each kind. */
function noteCrowds(): void {
  collection.count(world.species.filter((species) => species.peak >= ESTABLISHED).map((species) => [kindOf(species.founder), species.peak]))
}

function describe(genome: Genome): string {
  const traits: string[] = []
  if (genome.diet > 0.6) traits.push(t("vit de la chasse", "lives by hunting"))
  else if (genome.diet > HUNTER_DIET) traits.push(t("chasse à l’occasion", "hunts now and then"))
  if (genome.hue < 0.35) traits.push(t("se nourrit de lumière", "feeds on the light"))
  else if (genome.hue > 0.6) traits.push(t("se nourrit dans l’ombre", "feeds in the shade"))
  else traits.push(t("mange un peu de tout", "eats a bit of everything"))
  if (genome.armor > 0.4) traits.push(t("couverte de piquants", "covered in spikes"))
  if (genome.speed > 0.6) traits.push(t("très rapide", "very fast"))
  else if (genome.speed < 0.18) traits.push(t("presque immobile", "hardly moves"))
  if (genome.sense > 0.6) traits.push(t("voit loin", "sees far"))
  else if (genome.sense < 0.12) traits.push(t("presque aveugle", "nearly blind"))
  const sentence = traits.slice(0, 3).join(", ")
  return `${sentence[0].toUpperCase()}${sentence.slice(1)}.`
}

function renderCard(): void {
  card.hidden = !selected
  if (!selected) return
  const { species, generation, children, prey, genome, dead } = selected
  byId("card-name").textContent = fullName(species)
  byId("card-kind").textContent = kindOf(genome).name
  byId("card-traits").textContent = describe(genome)
  const facts = [t(`Génération ${generation}`, `Generation ${generation}`), t(`${children} ${children > 1 ? "enfants" : "enfant"}`, `${children} ${children === 1 ? "child" : "children"}`)]
  if (prey) facts.push(t(`${prey} ${prey > 1 ? "proies" : "proie"}`, `${prey} prey`))
  byId("card-facts").textContent = `${facts.join(", ")}.${dead ? t(" Morte.", " Dead.") : ""}`
}

function drawCardPortrait(time: number): void {
  if (!selected) return
  const ratio = size.ratio
  const width = Math.round(portrait.clientWidth * ratio)
  const height = Math.round(portrait.clientHeight * ratio)
  if (portrait.width !== width || portrait.height !== height) {
    portrait.width = width
    portrait.height = height
  }
  const surface = portrait.getContext("2d")!
  surface.clearRect(0, 0, width, height)
  surface.globalAlpha = selected.dead ? 0.35 : 1
  drawPortrait(surface, selected.genome, width / 2, height / 2, Math.min(width * 0.75, height * 1.5), selected.dead ? 0 : time * 4)
  surface.globalAlpha = 1
}

function select(creature: Creature | null): void {
  selected = creature
  highlighted = null
  if (creature) {
    const kind = meet(creature.genome, creature.species)
    if (kind) announce(t("Nouvelle au bestiaire :", "New in the bestiary:"), kind.name)
  }
  targetZoom = creature ? Math.max(targetZoom, 2.4) : 1
  renderCard()
}

/** Reached again and again, these totals are worth a comparison. */
const EXTINCTION_MILESTONES = [2, 10, 20, 50, 100]

function tellExtinctions(): void {
  const total = trail.traits.extinctSpecies ?? 0
  if (!EXTINCTION_MILESTONES.includes(total)) return
  void tell("extinct-species", total).then((sentence) => {
    if (sentence) announce(t(`${total} espèces éteintes. ${sentence}`, `${total} species gone. ${sentence}`), "", 6)
  })
}

function handleEvents(): void {
  for (const event of world.events) {
    if (event.kind === "species") {
      const kind = meet(event.species.founder, event.species)
      collection.settle(kindOf(event.species.founder))
      // The first ancestor needs no introduction.
      if (!event.species.parent) continue
      if (kind) announce(t("Nouvelle au bestiaire :", "New in the bestiary:"), kind.name)
      else announce(t("Nouvelle espèce :", "New species:"), fullName(event.species))
      playTone({ frequency: 320 + event.species.founder.hue * 500, duration: 0.7, gain: 0.07, type: "triangle" })
    } else if (event.kind === "extinction") {
      announce(t("Éteinte :", "Extinct:"), fullName(event.species), 3)
      recordTrait("extinctSpecies", 1, "sum")
      tellExtinctions()
      playTone({ frequency: 130, duration: 0.9, gain: 0.06 })
    } else {
      announce(t("Quelqu’un vient d’en manger un autre. C’est", "Someone just ate someone else. It was"), `${fullName(event.species)}.`, 5)
      playNoise({ frequency: 700, duration: 0.2, gain: 0.3 })
    }
  }
  world.events = []
}

function updateCensus(): void {
  const alive = world.species.filter((species) => species.population >= 3).length
  const lost = world.species.filter((species) => species.extinctAt !== null && species.peak >= 3).length
  const minutes = Math.floor(world.time / 60)
  const seconds = Math.floor(world.time % 60)
  const clock = minutes ? `${minutes} min ${String(seconds).padStart(2, "0")} s` : `${seconds} s`
  const count = formatNumber(world.creatures.length)
  census.textContent =
    alive <= 1 && !lost
      ? world.creatures.length <= 1
        ? t(`${clock}. Un seul être vivant.`, `${clock}. A single living thing.`)
        : t(`${clock}. ${count} créatures, une seule espèce.`, `${clock}. ${count} creatures, a single species.`)
      : t(
          `${clock}. ${count} créatures, ${alive} espèces vivantes, ${lost} ${lost > 1 ? "éteintes" : "éteinte"}.`,
          `${clock}. ${count} creatures, ${alive} living species, ${lost} extinct.`,
        )
}

function paintWater(): void {
  const { algae, plankton } = world
  const { data } = waterPixels
  for (let i = 0; i < algae.length; i++) {
    const golden = algae[i]
    const blue = plankton[i]
    data[i * 4] = 4 + golden * 176 + blue * 14
    data[i * 4 + 1] = 6 + golden * 112 + blue * 62
    data[i * 4 + 2] = 13 + golden * 34 + blue * 140
    data[i * 4 + 3] = 255
  }
  waterContext.putImageData(waterPixels, 0, 0)
}

function render(dt: number): void {
  if (selected) {
    camera.x = lerp(camera.x, selected.x, damping(3, dt))
    camera.y = lerp(camera.y, selected.y, damping(3, dt))
  }
  zoom = lerp(zoom, targetZoom, damping(5, dt))
  const scale = baseScale() * zoom
  const halfWidth = size.width / 2 / scale
  const halfHeight = size.height / 2 / scale
  camera.x = clamp(camera.x, halfWidth, world.width - halfWidth)
  camera.y = clamp(camera.y, halfHeight, world.height - halfHeight)
  if (halfWidth * 2 >= world.width) camera.x = world.width / 2
  if (halfHeight * 2 >= world.height) camera.y = world.height / 2

  paintWater()
  const k = scale * size.ratio
  context.setTransform(k, 0, 0, k, (size.width / 2 - camera.x * scale) * size.ratio, (size.height / 2 - camera.y * scale) * size.ratio)
  context.globalCompositeOperation = "source-over"
  context.imageSmoothingQuality = "high"
  context.drawImage(water, 0, 0, world.width, world.height)

  const { lamp } = world
  const glow = context.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, 520)
  glow.addColorStop(0, "rgba(255,214,150,0.5)")
  glow.addColorStop(0.18, "rgba(255,190,110,0.24)")
  glow.addColorStop(0.55, "rgba(232,151,60,0.07)")
  glow.addColorStop(1, "rgba(232,151,60,0)")
  context.globalCompositeOperation = "lighter"
  context.fillStyle = glow
  context.fillRect(0, 0, world.width, world.height)
  context.globalCompositeOperation = "source-over"

  const left = camera.x - halfWidth - 60
  const right = camera.x + halfWidth + 60
  const top = camera.y - halfHeight - 60
  const bottom = camera.y + halfHeight + 60
  for (const creature of world.creatures) {
    if (creature.x < left || creature.x > right || creature.y < top || creature.y > bottom) continue
    const birth = clamp(creature.age * 2.5, 0.3, 1)
    const shade = 0.55 + 0.45 * world.lightAt(creature.x, creature.y)
    context.globalAlpha = shade * (highlighted && creature.species !== highlighted ? 0.14 : 1)
    drawBody(context, birth === 1 ? creature : { ...creature, radius: creature.radius * birth }, creature.radius * scale > 3.2 ? 1 : 0)
  }
  context.globalAlpha = 1

  if (selected && !selected.dead) {
    context.strokeStyle = "rgba(243,241,233,0.8)"
    context.lineWidth = 1.2 / scale
    context.beginPath()
    context.arc(selected.x, selected.y, selected.radius * 2.6, 0, TAU)
    context.stroke()
  }
  context.fillStyle = "rgba(255,240,210,0.95)"
  context.beginPath()
  context.arc(lamp.x, lamp.y, 4 / scale, 0, TAU)
  context.fill()
}

function isOrphanHere(): boolean {
  return world.time > ORPHAN_ARRIVAL && !trail.found.includes("microcosm")
}

function drawOrphan(dt: number, time: number): void {
  if (!isOrphanHere()) return
  const { lamp } = world
  const goalX = lamp.x > world.width / 2 ? world.width * 0.07 : world.width * 0.93
  const goalY = lamp.y > world.height / 2 ? world.height * 0.16 : world.height * 0.7
  const amount = damping(0.35, dt)
  orphan.x = lerp(orphan.x, goalX + Math.sin(time * 0.7) * 30, amount)
  orphan.y = lerp(orphan.y, goalY + Math.cos(time * 0.9) * 26, amount)
  const visibility = 0.75 * (1 - world.lightAt(orphan.x, orphan.y)) * clamp((world.time - ORPHAN_ARRIVAL) / 6, 0, 1)
  drawShard(context, orphan.x, orphan.y, 9, time, visibility)
}

function frame(dt: number, time: number): void {
  // The drop waits while the visitor reads.
  if (isReading) return
  // Until the visitor takes the light, it drifts on its own.
  if (!touched) {
    world.lamp.x = world.width / 2 + Math.cos(time * 0.13) * world.width * 0.12
    world.lamp.y = world.height * 0.45 + Math.sin(time * 0.21) * world.height * 0.1
  } else {
    const target = toWorld(pointer.x, pointer.y)
    const amount = damping(9, dt)
    world.lamp.x = clamp(lerp(world.lamp.x, target.x, amount), 0, world.width)
    world.lamp.y = clamp(lerp(world.lamp.y, target.y, amount), 0, world.height)
  }

  backlog = Math.min(backlog + dt * speed, STEP * 14)
  const deadline = performance.now() + 11
  while (backlog >= STEP && performance.now() < deadline) {
    world.step()
    backlog -= STEP
  }
  handleEvents()
  if (!world.creatures.length) {
    announce(t("La goutte est vide. Voici un nouvel ancêtre.", "The drop is empty. Here is a new ancestor."))
    world.seedAncestor()
  }
  render(dt)
  drawOrphan(dt, time)
  updateMessages(dt)
  if (world.history.length !== streamedSamples) {
    streamedSamples = world.history.length
    stream.draw(world, highlighted)
    updateCensus()
    renderCard()
  }
  drawCardPortrait(time)
}

/** Species that lasted long enough to be told apart, born and gone. */
function countSpecies(): { born: number; lost: number; alive: number } {
  const established = world.species.filter((species) => species.peak >= 3)
  const lost = established.filter((species) => species.extinctAt !== null).length
  return { born: Math.max(1, established.length), lost, alive: Math.max(1, established.length) - lost }
}

function describePlate({ compare }: Crowd): Shareable {
  const { born, lost, alive } = countSpecies()
  const headline = t("J’ai été le soleil d’une goutte d’eau.", "I was the sun of a drop of water.")
  const specimens = world.species
    .filter((species) => species.population > 0 && (species.peak >= 3 || !species.parent))
    .sort((one, other) => other.population - one.population)
    .map((species) => ({ name: fullName(species), genome: species.founder, population: species.population }))
  return {
    file: "microcosm",
    text: headline,
    card: {
      title: "Microcosm",
      headline,
      facts: [
        { value: formatNumber(born), label: t(born > 1 ? "espèces apparues" : "espèce apparue", "species appeared") },
        { value: formatNumber(lost), label: t(lost > 1 ? "éteintes" : "éteinte", "died out") },
        { value: formatNumber(alive), label: t("encore en vie", "still alive") },
      ],
      crowd: compare("extinct-species"),
      colors: NIGHT,
      paint: (surface, view) => paintSpecimens(surface, view, specimens),
    },
  }
}

function bindControls(): void {
  const pinch = new Map<number, { x: number; y: number }>()
  let pinchDistance = 0
  let press = { x: 0, y: 0 }
  canvas.addEventListener("pointermove", (event) => {
    if (pinch.has(event.pointerId)) pinch.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinch.size === 2) {
      const [a, b] = [...pinch.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinchDistance) targetZoom = clamp((targetZoom * distance) / pinchDistance, 1, 7)
      pinchDistance = distance
      return
    }
    pointer.x = event.clientX
    pointer.y = event.clientY
    touched = true
    reach("light")
  })
  canvas.addEventListener("pointerdown", (event) => {
    pinch.set(event.pointerId, { x: event.clientX, y: event.clientY })
    press = { x: event.clientX, y: event.clientY }
    pointer.x = event.clientX
    pointer.y = event.clientY
    touched = true
    reach("light")
  })
  for (const type of ["pointerup", "pointercancel", "pointerleave"] as const) {
    canvas.addEventListener(type, (event) => {
      pinch.delete(event.pointerId)
      pinchDistance = 0
    })
  }
  canvas.addEventListener("click", (event) => {
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) return
    const point = toWorld(event.clientX, event.clientY)
    if (isOrphanHere() && Math.hypot(orphan.x - point.x, orphan.y - point.y) < 30) {
      findShard("microcosm")
      return
    }
    let nearest: Creature | null = null
    let best = 26 / (baseScale() * zoom)
    for (const creature of world.creatures) {
      const distance = Math.hypot(creature.x - point.x, creature.y - point.y) - creature.radius
      if (distance < best) {
        best = distance
        nearest = creature
      }
    }
    select(nearest)
  })
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault()
      const before = toWorld(event.clientX, event.clientY)
      targetZoom = clamp(targetZoom * Math.exp(-event.deltaY * 0.0022), 1, 7)
      if (!selected) {
        const scale = baseScale() * targetZoom
        camera.x = lerp(camera.x, before.x - (event.clientX - size.width / 2) / scale, 0.5)
        camera.y = lerp(camera.y, before.y - (event.clientY - size.height / 2) / scale, 0.5)
      }
    },
    { passive: false },
  )
  streamCanvas.addEventListener("click", (event) => {
    const box = streamCanvas.getBoundingClientRect()
    const species = stream.speciesAt((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
    selected = null
    targetZoom = 1
    renderCard()
    highlighted = species === highlighted ? null : species
    stream.draw(world, highlighted)
    if (highlighted) {
      queue.length = 0
      const fate = highlighted.extinctAt === null ? t(`${highlighted.population} en vie :`, `${highlighted.population} alive:`) : t("Éteinte :", "Extinct:")
      announce(fate, fullName(highlighted), 3)
    }
  })
  for (const input of document.querySelectorAll<HTMLInputElement>('input[name="speed"]')) {
    input.addEventListener("change", () => (speed = Number(input.value)))
  }
  bestiaryButton.addEventListener("click", readBestiary)
  addEventListener("pagehide", noteCrowds)
  byId("restart").addEventListener("click", () => {
    noteCrowds()
    createWorld()
    announce(t("Un nouvel ancêtre, les mêmes règles. Rien ne se passera pareil.", "A new ancestor, the same rules. Nothing will turn out the same."))
  })
  offerShare(byId("share"), describePlate)
  byId("release").addEventListener("click", () => select(null))
  addEventListener("keydown", (event) => event.key === "Escape" && select(null))
}

fitCanvas(canvas, (next) => {
  const rotated = world && Math.abs(next.width / next.height - size.width / size.height) > 0.6
  size = next
  if (!world || rotated) createWorld()
})
fitCanvas(streamCanvas, () => world && stream.draw(world, highlighted))
bindControls()
announce(t("Voici le premier. Vous êtes son soleil : déplacez la lumière.", "Here is the first one. You are its sun: move the light."), "", 6)
if (import.meta.env.DEV) Object.assign(window, { lab: { collection, get world() { return world }, run: (seconds: number) => { for (let i = 0; i < seconds / STEP; i++) world.step() }, select } })
startLoop(frame)
