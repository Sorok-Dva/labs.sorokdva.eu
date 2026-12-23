import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { reach } from "../../shared/follow.ts"
import { formatNumber, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, startLoop } from "../../shared/loop.ts"
import { clamp, damping, lerp, TAU } from "../../shared/math.ts"
import { byId, Narrator, setAwayTitle } from "../../shared/page.ts"
import { randomSeed } from "../../shared/random.ts"
import { offerShare } from "../../shared/share.ts"
import { playNoise, playTone } from "../../shared/sound.ts"
import { tell } from "../../shared/standings.ts"
import { drawShard, findShard, recordTrait, trail } from "../../shared/trail.ts"
import { paintSchool } from "./card.ts"
import { Loyalty, School, STEP } from "./school.ts"

mountChrome({
  slug: "drone-swarm",
  title: "Swarm Intel",
  hasSound: true,
  notice: [
    t(
      "Aucun poisson ne dirige. Chacun évite ses voisins, s’aligne sur eux et reste près d’eux. Les vôtres connaissent en plus une destination : votre curseur.",
      "No fish is in charge. Each one avoids its neighbours, aligns with them and stays close. Yours also know a destination: your cursor.",
    ),
    t(
      "Un poisson isolé est ignoré. Il en faut assez au même endroit pour que leurs voisins les croient, puis les voisins de leurs voisins. Les biologistes appellent ça une réponse au quorum, et l’observent chez de vrais poissons.",
      "A lone fish is ignored. It takes enough of them in the same place for their neighbours to believe them, then their neighbours’ neighbours. Biologists call it a quorum response, and see it in real fish.",
    ),
    t("Touchez un poisson pour le convaincre, ou gardez appuyé pour en convaincre plusieurs.", "Touch a fish to convince it, or keep pressing to convince several."),
  ],
})
setAwayTitle("Les poissons vous cherchent", "The fish are looking for you")

const RING_RADIUS = 175
const canvas = byId<HTMLCanvasElement>("stage")
const context = canvas.getContext("2d", { alpha: false })!
const tally = byId("tally")
const verdict = byId("verdict")
const narrator = new Narrator(byId("narration"))

type Phase = "alone" | "convincing" | "tipped" | "rings" | "rival" | "free"

let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let school: School
let phase: Phase = "alone"
let phaseTime = 0
let convinced = 1
let following = 0
let followingRival = 0
let steadyTime = 0
let backlog = 0
let ringsPassed = 0
let ring: { x: number; y: number; share: number; age: number } | null = null
let pressing = false
let pressCooldown = 0
let tallyTimer = 0
const pointer = { x: 0, y: 0, touched: false }
const ripples: { x: number; y: number; age: number; color: string }[] = []

function begin(): void {
  const aspect = clamp(size.width / size.height, 0.45, 2.4)
  const small = size.width < 640
  const height = Math.sqrt((small ? 1_250_000 : 1_600_000) / aspect)
  school = new School(1500, height * aspect, height, randomSeed())
  const first = school.nearest(school.center.x, school.center.y, Infinity, (i) => i !== school.strayIndex)
  school.loyalty[first] = Loyalty.Visitor
  convinced = 1
  ringsPassed = 0
  ring = null
  verdict.hidden = true
  enter("alone")
  const count = formatNumber(school.count)
  narrator.interrupt(t(`${count} poissons. Un seul vous écoute : le doré.`, `${count} fish. Only one listens to you: the golden one.`), 4.5)
  narrator.say(t("Les autres ne savent pas que vous existez. Touchez‑en pour les convaincre.", "The others do not know you exist. Touch some to convince them."), 6)
}

function enter(next: Phase): void {
  phase = next
  phaseTime = 0
  steadyTime = 0
}

function scale(): number {
  return Math.max(size.width / school.width, size.height / school.height)
}

function toWorld(x: number, y: number): { x: number; y: number } {
  const k = scale()
  return { x: school.width / 2 + (x - size.width / 2) / k, y: school.height / 2 + (y - size.height / 2) / k }
}

function convince(): void {
  const point = toWorld(pointer.x, pointer.y)
  const { strayIndex } = school
  if (!trail.found.includes("drone-swarm") && Math.hypot(school.x[strayIndex] - point.x, school.y[strayIndex] - point.y) < 28) {
    pressing = false
    findShard("drone-swarm")
    return
  }
  const index = school.nearest(point.x, point.y, 70, (i) => i !== strayIndex && school.loyalty[i] !== Loyalty.Visitor)
  if (index < 0) return
  school.loyalty[index] = Loyalty.Visitor
  convinced = school.countLoyal(Loyalty.Visitor)
  if (convinced > 1) reach("first-fish")
  ripples.push({ x: school.x[index], y: school.y[index], age: 0, color: "255,201,120" })
  playTone({ frequency: 330 * 2 ** ((convinced % 12) / 12), duration: 0.35, gain: 0.08, type: "triangle" })
  if (phase === "alone") enter("convincing")
}

function placeRing(): void {
  const margin = RING_RADIUS + 60
  let best = { x: school.width / 2, y: school.height / 2 }
  let farthest = 0
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = { x: margin + Math.random() * (school.width - margin * 2), y: margin + Math.random() * (school.height - margin * 2) }
    const distance = Math.hypot(candidate.x - school.center.x, candidate.y - school.center.y)
    if (distance > farthest) {
      farthest = distance
      best = candidate
    }
  }
  ring = { ...best, share: 0, age: 0 }
}

/** The rival does not start from nothing: it walks away with nearly half of the school. */
function summonRival(): void {
  const recruits = Math.max(8, Math.round(convinced * 1.1))
  const side = Math.random() * TAU
  const x = school.center.x + Math.cos(side) * school.spread
  const y = school.center.y + Math.sin(side) * school.spread
  const byDistance = Array.from({ length: school.count }, (_, i) => i)
    .filter((i) => i !== school.strayIndex && school.loyalty[i] === Loyalty.None)
    .sort((a, b) => Math.hypot(school.x[a] - x, school.y[a] - y) - Math.hypot(school.x[b] - x, school.y[b] - y))
  byDistance.slice(0, Math.round(school.count * 0.46)).forEach((index, rank) => {
    school.belief[index] = 0
    school.rivalBelief[index] = 1
    if (rank % 9 || rank / 9 >= recruits) return
    school.loyalty[index] = Loyalty.Rival
    ripples.push({ x: school.x[index], y: school.y[index], age: 0, color: "255,107,91" })
  })
  school.rivalTarget.x = school.width - school.target.x
  school.rivalTarget.y = school.height - school.target.y
  playNoise({ frequency: 240, duration: 0.8, gain: 0.5 })
}

function measure(): void {
  let yours = 0
  let theirs = 0
  for (let i = 0; i < school.count; i++) {
    if (school.belief[i] > 0.5) yours++
    else if (school.rivalBelief[i] > 0.5) theirs++
  }
  following = yours / school.count
  followingRival = theirs / school.count
}

function direct(dt: number): void {
  phaseTime += dt
  measure()
  if (phase === "convincing" || phase === "alone") {
    steadyTime = following > 0.75 ? steadyTime + dt : 0
    if (steadyTime > 0.6) {
      enter("tipped")
      reach("tipped")
      recordTrait("fishConvinced", convinced, "lowest")
      const share = formatNumber((convinced / school.count) * 100, 1)
      narrator.interrupt(t(`Tout le banc vient de basculer. ${convinced} poissons ont suffi, soit ${share} %.`, `The whole school just turned. ${convinced} fish were enough: ${share}%.`), 6)
      const accomplices = convinced
      if (trail.traits.fishConvinced === accomplices) void tell("fish-convinced", accomplices).then((sentence) => sentence && phase === "tipped" && narrator.say(sentence, 4.5))
      ;[262, 330, 392, 523].forEach((frequency, i) => setTimeout(() => playTone({ frequency, duration: 1.8, gain: 0.07 }), i * 90))
    } else if (phase === "convincing" && phaseTime > 22 && convinced > 3) {
      phaseTime = 0
      narrator.interrupt(t("Regroupez-les : dispersés, personne ne les remarque.", "Bring them together: scattered, nobody notices them."), 5)
    }
  } else if (phase === "tipped" && phaseTime > 5.5) {
    enter("rings")
    placeRing()
    narrator.say(t("Ils ne savent toujours pas qui décide. Emmenez-les dans le cercle.", "They still do not know who decides. Take them into the circle."), 5)
  } else if (phase === "rings" && ring) {
    ring.age += dt
    ring.share = lerp(ring.share, clamp(school.shareWithin(ring, RING_RADIUS) / 0.55, 0, 1), damping(4, dt))
    if (ring.share > 0.97) {
      ringsPassed++
      reach("first-ring")
      ripples.push({ x: ring.x, y: ring.y, age: 0, color: "243,241,233" })
      playTone({ frequency: 392 * 1.25 ** ringsPassed, duration: 1.2, gain: 0.1, type: "triangle" })
      if (ringsPassed < 3) placeRing()
      else {
        ring = null
        enter("rival")
        reach("rival")
        summonRival()
        narrator.interrupt(t("Quelqu’un d’autre leur parle, et la moitié l’écoute. Reprenez-les.", "Someone else is talking to them, and half are listening. Win them back."), 6)
      }
    }
  } else if (phase === "rival") {
    // The rival always wants to be where the visitor is not.
    const amount = damping(0.7, dt)
    school.rivalTarget.x = lerp(school.rivalTarget.x, school.width - school.target.x, amount)
    school.rivalTarget.y = lerp(school.rivalTarget.y, school.height - school.target.y, amount)
    steadyTime = following > 0.72 && phaseTime > 9 ? steadyTime + dt : 0
    if (followingRival > 0.6 && phaseTime > 12) {
      phaseTime = 9
      narrator.interrupt(t("Ils l’écoutent, lui. Il vous en faut davantage, touchez aussi les siens.", "They are listening to the other one. You need more: touch its fish too."), 5)
    }
    if (steadyTime > 2.5) finish()
  }
}

function finish(): void {
  enter("free")
  reach("won")
  for (let i = 0; i < school.count; i++) if (school.loyalty[i] === Loyalty.Rival) school.loyalty[i] = Loyalty.None
  narrator.silence()
  const share = formatNumber((convinced / school.count) * 100, 1)
  byId("verdict-title").textContent = t(`${convinced} complices pour ${formatNumber(school.count)} poissons`, `${convinced} accomplices for ${formatNumber(school.count)} fish`)
  byId("verdict-text").textContent = t(
    `${share} % du banc a décidé pour les autres, et aucun des autres ne le sait. Avec moins, ce serait encore possible ?`,
    `${share}% of the school decided for all the others, and none of the others know. Could you do it with fewer?`,
  )
  verdict.hidden = false
  const crowd = byId("verdict-crowd")
  crowd.textContent = ""
  void tell("fish-convinced", trail.traits.fishConvinced ?? convinced).then((sentence) => (crowd.textContent = sentence ?? ""))
}

const BELIEF_STEPS = 6
const buckets: number[][] = Array.from({ length: BELIEF_STEPS * 4 }, () => [])

function mix(from: number[], to: number[], amount: number): number[] {
  return from.map((channel, i) => lerp(channel, to[i], amount))
}

/** Colour of a group of fish: who they believe, and how sharply they are turning. */
const COLORS = buckets.map((_, index) => {
  const flash = Math.floor(index / (BELIEF_STEPS * 2)) === 1
  const rival = Math.floor(index / BELIEF_STEPS) % 2 === 1
  const belief = (index % BELIEF_STEPS) / (BELIEF_STEPS - 1)
  const base = flash ? [235, 247, 255] : [112, 176, 226]
  const [r, g, b] = mix(base, rival ? [255, 107, 91] : [255, 201, 120], belief)
  return `rgb(${r | 0},${g | 0},${b | 0})`
})

function traceFish(surface: CanvasRenderingContext2D, i: number, ahead: number, length: number): void {
  const cos = Math.cos(school.heading[i])
  const sin = Math.sin(school.heading[i])
  const x = school.x[i] + cos * ahead
  const y = school.y[i] + sin * ahead
  const girth = length * 0.27
  surface.moveTo(x + cos * length, y + sin * length)
  surface.lineTo(x - sin * girth, y + cos * girth)
  surface.lineTo(x - cos * length * 1.15, y - sin * length * 1.15)
  surface.lineTo(x + sin * girth, y - cos * girth)
  surface.closePath()
}

/** The whole school, with those who know where they are going on top of the others. */
function drawFish(surface: CanvasRenderingContext2D, glow: number): void {
  for (const bucket of buckets) bucket.length = 0
  const leaders: number[] = []
  for (let i = 0; i < school.count; i++) {
    if (i === school.strayIndex) continue
    if (school.loyalty[i] !== Loyalty.None) {
      leaders.push(i)
      continue
    }
    const isRival = school.rivalBelief[i] > school.belief[i]
    const belief = isRival ? school.rivalBelief[i] : school.belief[i]
    buckets[(school.turning[i] > 0.86 ? BELIEF_STEPS * 2 : 0) + (isRival ? BELIEF_STEPS : 0) + Math.round(belief * (BELIEF_STEPS - 1))].push(i)
  }
  const ahead = backlog * 105
  buckets.forEach((bucket, index) => {
    if (!bucket.length) return
    surface.fillStyle = COLORS[index]
    surface.beginPath()
    for (const i of bucket) traceFish(surface, i, ahead, 7)
    surface.fill()
  })
  for (const loyalty of [Loyalty.Visitor, Loyalty.Rival]) {
    surface.fillStyle = loyalty === Loyalty.Visitor ? "#ffd694" : "#ff7f70"
    surface.shadowColor = loyalty === Loyalty.Visitor ? "#ffc978" : "#ff6b5b"
    surface.shadowBlur = glow
    surface.beginPath()
    for (const i of leaders) if (school.loyalty[i] === loyalty) traceFish(surface, i, ahead, 11)
    surface.fill()
  }
  surface.shadowBlur = 0
}

function render(dt: number, time: number): void {
  const k = scale() * size.ratio
  context.setTransform(1, 0, 0, 1, 0, 0)
  const depth = context.createRadialGradient(canvas.width * 0.5, -canvas.height * 0.2, 0, canvas.width * 0.5, 0, canvas.height * 1.35)
  depth.addColorStop(0, "#2a6da6")
  depth.addColorStop(0.4, "#123f6c")
  depth.addColorStop(1, "#061326")
  // Painting the water slightly transparent leaves a short wake behind every fish.
  context.globalAlpha = 0.42
  context.fillStyle = depth
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.globalAlpha = 1
  context.setTransform(k, 0, 0, k, canvas.width / 2 - (school.width / 2) * k, canvas.height / 2 - (school.height / 2) * k)

  if (ring) {
    const appear = clamp(ring.age * 1.5, 0, 1)
    context.lineWidth = 2
    context.strokeStyle = `rgba(243,241,233,${0.35 * appear})`
    context.beginPath()
    context.arc(ring.x, ring.y, RING_RADIUS * (1.25 - 0.25 * appear), 0, TAU)
    context.stroke()
    context.lineWidth = 6
    context.strokeStyle = "rgba(255,201,120,0.95)"
    context.beginPath()
    context.arc(ring.x, ring.y, RING_RADIUS, -TAU / 4, -TAU / 4 + TAU * ring.share)
    context.stroke()
  }

  drawFish(context, 14 * size.ratio)

  const { strayIndex } = school
  if (trail.found.includes("drone-swarm")) {
    context.fillStyle = "#d59a48"
    context.beginPath()
    traceFish(context, strayIndex, backlog * 105, 9)
    context.fill()
  } else drawShard(context, school.x[strayIndex], school.y[strayIndex], 8, time, 0.95)

  for (let i = ripples.length - 1; i >= 0; i--) {
    const ripple = ripples[i]
    ripple.age += dt
    if (ripple.age > 1) {
      ripples.splice(i, 1)
      continue
    }
    context.strokeStyle = `rgba(${ripple.color},${1 - ripple.age})`
    context.lineWidth = 2
    context.beginPath()
    context.arc(ripple.x, ripple.y, 10 + ripple.age * 75, 0, TAU)
    context.stroke()
  }

  context.strokeStyle = pressing ? "rgba(255,201,120,1)" : "rgba(255,201,120,0.75)"
  context.lineWidth = 1.6
  context.beginPath()
  context.arc(school.target.x, school.target.y, pressing ? 13 : 17 + Math.sin(time * 3) * 2, 0, TAU)
  context.stroke()
  if (phase === "rival") {
    context.strokeStyle = "rgba(255,107,91,0.85)"
    context.beginPath()
    context.arc(school.rivalTarget.x, school.rivalTarget.y, 17 + Math.sin(time * 3 + 2) * 2, 0, TAU)
    context.stroke()
  }
}

function strong(text: string, className: string): HTMLElement {
  const element = document.createElement("b")
  element.className = className
  element.textContent = text
  return element
}

function updateTally(): void {
  const percent = (share: number) => t(`${formatNumber(share * 100)} %`, `${formatNumber(share * 100)}%`)
  tally.replaceChildren(
    strong(String(convinced), "is-yours"),
    t(convinced > 1 ? " convaincus par vous, " : " qui vous écoute, ", convinced > 1 ? " convinced by you, " : " listening to you, "),
    strong(percent(following), "is-yours"),
    t(" du banc vous suit", " of the school follows you"),
  )
  if (phase === "rival") tally.append(t(", ", ", "), strong(percent(followingRival), "is-rival"), t(" suit l’autre", " follows the other one"))
  tally.append(".")
}

function frame(dt: number, time: number): void {
  if (!pointer.touched) {
    school.target.x = school.width * (0.5 + 0.28 * Math.cos(time * 0.6))
    school.target.y = school.height * (0.5 + 0.22 * Math.sin(time * 0.9))
  } else {
    const point = toWorld(pointer.x, pointer.y)
    school.target.x = clamp(point.x, 20, school.width - 20)
    school.target.y = clamp(point.y, 20, school.height - 20)
  }
  if (pressing) {
    pressCooldown -= dt
    if (pressCooldown <= 0) {
      convince()
      pressCooldown = 0.16
    }
  }
  backlog = Math.min(backlog + dt, STEP * 3)
  while (backlog >= STEP) {
    school.step()
    backlog -= STEP
  }
  direct(dt)
  narrator.update(dt)
  render(dt, time)
  tallyTimer -= dt
  if (tallyTimer <= 0) {
    tallyTimer = 0.2
    updateTally()
  }
}

canvas.addEventListener("pointermove", (event) => {
  Object.assign(pointer, { x: event.clientX, y: event.clientY, touched: true })
})
canvas.addEventListener("pointerdown", (event) => {
  Object.assign(pointer, { x: event.clientX, y: event.clientY, touched: true })
  pressing = true
  pressCooldown = 0
})
for (const type of ["pointerup", "pointercancel", "blur"]) addEventListener(type, () => (pressing = false))
byId("again").addEventListener("click", begin)
offerShare(byId("share"), ({ compare }) => {
  const count = formatNumber(school.count)
  const headline = t(`J’ai retourné ${count} poissons avec ${convinced} complices.`, `I turned ${count} fish with ${convinced} accomplices.`)
  const share = formatNumber((convinced / school.count) * 100, 1)
  const facts = [{ value: t(`${share} %`, `${share}%`), label: t("du banc a décidé pour tous les autres", "of the school decided for all the others") }]
  const best = trail.traits.fishConvinced
  if (best && best < convinced) facts.push({ value: formatNumber(best), label: t("complices, mon record", "accomplices, my best so far") })
  return {
    file: "swarm-intel",
    text: headline,
    card: {
      title: "Swarm Intel",
      headline,
      facts,
      crowd: compare("fish-convinced"),
      colors: { ground: "#061326", ink: "#f3f1e9", soft: "#a3bbd6", accent: "#ffc978" },
      veil: 0.85,
      paint: (surface, view) => paintSchool(surface, view, school, drawFish),
    },
  }
})
fitCanvas(canvas, (next) => {
  const rotated = school && Math.abs(next.width / next.height - size.width / size.height) > 0.6
  size = next
  if (!school || rotated) begin()
})
if (import.meta.env.DEV) Object.assign(window, { lab: { get school() { return school }, get phase() { return phase }, get ring() { return ring }, get tally() { return [convinced, following, followingRival] }, finish, summonRival } })
startLoop(frame)
