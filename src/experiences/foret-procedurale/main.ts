import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import * as THREE from "three"
import { reach } from "../../shared/follow.ts"
import { formatDuration, t } from "../../shared/i18n.ts"
import { createInvitation } from "../../shared/invitation.ts"
import { type CanvasSize, fitCanvas, startLoop } from "../../shared/loop.ts"
import { clamp, damping, lerp } from "../../shared/math.ts"
import { type Occasion, occasionOn } from "../../shared/occasions.ts"
import { byId, Narrator, setAwayTitle } from "../../shared/page.ts"
import { drawCover, type Format } from "../../shared/postcard.ts"
import { createRandom, pick, randomSeed } from "../../shared/random.ts"
import { offerShare } from "../../shared/share.ts"
import { playNoise, playTone } from "../../shared/sound.ts"
import { tell } from "../../shared/standings.ts"
import { findShard, recordTrait, trail } from "../../shared/trail.ts"
import { Ambience } from "./ambience.ts"
import { Doorstep } from "./doorstep.ts"
import { Forest, type ForestState, LAYER_COUNT, type PlantedTree } from "./forest.ts"
import { Overgrowth } from "./overgrowth.ts"
import { isLongAbsence, Patience, type Rendezvous } from "./patience.ts"
import { Wonders } from "./wonders.ts"

mountChrome({
  slug: "foret-procedurale",
  title: t("Forêt procédurale", "Procedural forest"),
  hasSound: true,
  notice: [
    t(
      "Cette forêt est timide. Chaque arbre, chaque herbe et chaque bête est calculé à partir d’un nombre, mais rien ne pousse tant que vous gesticulez.",
      "This forest is shy. Every tree, blade of grass and beast is computed from a single number, but nothing grows while you fidget.",
    ),
    t(
      "Ne bougez plus et laissez-la vous oublier. Un geste lent n’est qu’une brise ; un geste brusque fait fuir tout le monde.",
      "Stop moving and let it forget you. A slow gesture is only a breeze; a sudden one scares everybody away.",
    ),
    t(
      "Elle compte le temps depuis votre dernier geste, même quand vous êtes ailleurs. On dit qu’il se passe quelque chose à 42 secondes, à 42 minutes, à 42 heures et à 42 ans.",
      "It counts the time since your last gesture, even while you are away. They say something happens after 42 seconds, 42 minutes, 42 hours and 42 years.",
    ),
    t("Cliquez sur le sol pour y planter un arbre. L’adresse de la page contient votre forêt : qui la reçoit verra la même.", "Click on the ground to plant a tree. The address of the page holds your forest: whoever receives it will see the same one."),
  ],
})
setAwayTitle("Les arbres en profitent", "The trees are making the most of it")

const PLACES = ["Bois", "Forêt", "Taillis", "Futaie", "Lisière", "Clairière"]
const PLACES_EN = ["Wood", "Forest", "Thicket", "Grove", "Edge", "Clearing"]
const OWNERS = ["des Absents", "du Guet", "aux Mille Yeux", "du Pas Perdu", "de la Mue", "des Souches", "du Contretemps", "aux Lanternes", "du Sommeil", "de l’Affût", "des Ombres Lentes", "du Dernier Geste"]
const OWNERS_EN = ["of the Absent", "of the Watch", "of a Thousand Eyes", "of the Lost Step", "of the Moult", "of the Stumps", "of Bad Timing", "of Lanterns", "of Sleep", "of the Ambush", "of Slow Shadows", "of the Last Gesture"]

/** What the browser remembers of the last forest, so that it can go on waiting between two visits. */
interface Memory {
  seed: number
  last: number
  planted: PlantedTree[]
}
const MEMORY_KEY = "labs:forest"
const MAX_PLANTED = 80

function recall(): Memory | null {
  try {
    const stored = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? "null") as Partial<Memory> | null
    if (!stored || !Number.isInteger(stored.seed) || !Number.isFinite(stored.last)) return null
    const planted = Array.isArray(stored.planted) ? stored.planted : []
    return {
      seed: stored.seed!,
      last: stored.last!,
      planted: planted.filter((tree) => Array.isArray(tree) && Number.isInteger(tree[0]) && tree[0] >= 0 && tree[0] < LAYER_COUNT && Math.abs(tree[1]) <= 2).slice(-MAX_PLANTED),
    }
  } catch {
    return null
  }
}

const memory = recall()
const requestedSeed = Number(new URLSearchParams(location.search).get("graine"))
const hasRequest = Number.isInteger(requestedSeed) && requestedSeed > 0
// Whoever comes back after long enough finds the forest they left, not another one.
const isAwaited = memory !== null && isLongAbsence(Date.now(), memory.last)
const seed = hasRequest ? requestedSeed : isAwaited ? memory.seed : (randomSeed() % 9_999_999) + 1
const isSameForest = memory?.seed === seed
const planted: PlantedTree[] = isSameForest ? memory.planted : []
const patience = new Patience(Date.now(), isSameForest ? memory.last : undefined)

function remember(): void {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify({ seed, last: patience.since, planted } satisfies Memory))
  } catch {
    // Without storage the forest forgets everything between two visits.
  }
}

const naming = createRandom(seed)
const placeIndex = Math.floor(naming() * PLACES.length)
const ownerIndex = Math.floor(naming() * OWNERS.length)
const is2042 = new Date().getFullYear() === 2042
const forestName = is2042 ? t(`${PLACES[placeIndex]} du Quarante-Deux`, `${PLACES_EN[placeIndex]} of Forty-Two`) : t(`${PLACES[placeIndex]} ${OWNERS[ownerIndex]}`, `${PLACES_EN[placeIndex]} ${OWNERS_EN[ownerIndex]}`)
history.replaceState(null, "", `?graine=${seed}`)

const canvas = byId<HTMLCanvasElement>("stage")
const status = byId("status")
const narrator = new Narrator(byId("narration"))
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
const forest = new Forest(seed)
const ambience = new Ambience()
const state: ForestState = { calm: 0, stillness: 0, wind: 0, push: 0, pointerX: 9, pointerY: 9, gather: 0, night: 0, age: 0 }
const wonders = new Wonders(forest)
const overgrowth = new Overgrowth()
/** Seconds during which nothing the visitor does can break the spell: coming back always starts with a gesture. */
const SPELL: Record<Rendezvous, number> = { seconds: 0, minutes: 16, hours: 14, years: 26 }
const lantern = new Doorstep(t("Une fenêtre est restée allumée", "One window is still lit"), t("Toc toc. On vous ouvre sur Discord.", "Knock knock. Somebody opens, on Discord."))
const candle = new Doorstep(t("Une bougie s’est rallumée", "One candle has come back"), t("Celle-ci se rallume toujours. La fête continue sur Discord.", "This one always comes back. The party goes on, on Discord."))
let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let event: { id: Rendezvous; age: number } | null = null
let occasion: Occasion | null = null
let occasionTimer = 0
let gatherUntil = 0
let isAged = false
let lastFrameAt = Date.now()
let clock = 0
let agitation = 0
let hasBeenCalm = false
let walkedBefore = 0
let bestStillness = 0
let lastX: number | null = null
let lastY = 0
let statusTimer = 0

function toScene(x: number, y: number): [number, number] {
  return [((x / innerWidth) * 2 - 1) * forest.aspect, 1 - (y / innerHeight) * 2]
}

/** From the scene to the window. */
function toPage(spot: { x: number; y: number } | null): { x: number; y: number } | null {
  return spot && { x: ((spot.x / forest.aspect + 1) / 2) * innerWidth, y: ((1 - spot.y) / 2) * innerHeight }
}

function isSpellbound(): boolean {
  return event !== null && event.age < SPELL[event.id]
}

/** Looks at the visitor's clock, and at nothing else. */
function attend(now: number): void {
  const reached = patience.check(now)
  if (!reached) return
  if (reached === "paradox") {
    event = null
    isAged = false
    wonders.showRuin(false)
    overgrowth.clear()
    remember()
    narrator.interrupt(t("Vous êtes revenu avant d’être parti. La forêt préfère ne pas poser de questions.", "You came back before you left. The forest would rather not ask."), 8)
    return
  }
  recordTrait("stillness", Math.round(patience.waited(now)), "highest")
  // A feast lasts one day: vines would only hide it.
  const feast = occasionOn(new Date(now))
  if (reached === "hours" && feast !== null && feast !== "year-forty-two") return
  event = { id: reached, age: 0 }
  reach(reached === "seconds" ? "still-42" : reached)
  if (reached !== "seconds") {
    state.calm = 1
    agitation = 0
    forest.skip(600, state)
  }
  walkedBefore = forest.walked
  if (reached === "seconds") {
    gatherUntil = clock + 13
    narrator.interrupt(t("Quarante-deux secondes.", "Forty-two seconds."), 4)
    narrator.say(t("Les lucioles savent compter. La suite dans quarante-deux minutes.", "Fireflies can count. The rest comes in forty-two minutes."), 7)
    chime([784, 988, 1175, 1568])
  } else if (reached === "minutes") {
    narrator.interrupt(t("Quarante-deux minutes. Ils vous croient parti.", "Forty-two minutes. They think you have left."), 6)
    narrator.say(t("Tout le monde a rallumé. La suite dans quarante-deux heures, si vous revenez.", "Everybody turned the lights back on. The rest comes in forty-two hours, if you come back."), 8)
    chime([392, 494, 587])
  } else if (reached === "hours") {
    overgrowth.start(1, document.querySelectorAll(".bar > *, .ledger p, .ledger button"))
    narrator.interrupt(t(`${formatDuration(patience.waited(now))} sans vous. La forêt a commencé à manger le site.`, `${formatDuration(patience.waited(now))} without you. The forest has started to eat the website.`), 7)
    if (planted.length) narrator.say(t(planted.length > 1 ? "Vos arbres ont poussé quand même." : "Votre arbre a poussé quand même.", planted.length > 1 ? "Your trees grew anyway." : "Your tree grew anyway."), 5)
    narrator.say(t("Passez la main pour désherber. La suite dans quarante-deux ans.", "Sweep your hand across to clear it. The rest comes in forty-two years."), 8)
    chime([262, 330, 392])
  } else {
    isAged = true
    gatherUntil = clock + 20
    overgrowth.start(innerWidth < 640 ? 2 : 3, document.querySelectorAll(".bar > *, .ledger p, .ledger button"))
    wonders.showRuin(true)
    narrator.interrupt(t("Quarante-deux ans.", "Forty-two years."), 6)
    narrator.say(t("Soit vous êtes la personne la plus patiente du monde, soit votre montre ment.", "Either you are the most patient person in the world, or your watch is lying."), 7)
    narrator.say(t("La forêt ne vérifie pas. Elle vous a gardé quelque chose, touchez-le.", "The forest does not check. It kept something for you: touch it."), 9)
    chime([196, 294, 392, 587, 784, 1175])
  }
}

function chime(frequencies: number[]): void {
  frequencies.forEach((frequency, i) => setTimeout(() => playTone({ frequency, duration: 2, gain: 0.06, type: "triangle" }), i * 210))
}

/** Some days are worth more than waiting. The clock can also change while the page is open. */
function celebrate(next: Occasion | null): void {
  if (next === occasion) return
  occasion = next
  wonders.setOccasion(next)
  if (next === "birthday") {
    // For one day, nothing scares the forest.
    state.calm = 1
    forest.skip(30, state)
    narrator.interrupt(t("10 juillet 2040. Sorok-Dva a quarante-deux ans, et son nom est enfin exact.", "10 July 2040. Sorok-Dva is forty-two, and the name is finally accurate."), 8)
    narrator.say(t("Quarante-deux bougies, c’est beaucoup pour une seule personne. Soufflez, d’un geste vif.", "Forty-two candles are a lot for one person. Blow them out, with a quick gesture."), 9)
  } else if (next === "four-two-forty-two") {
    narrator.interrupt(t("Le 4/2/42. Quarante-deux étoiles filantes, puis une toutes les 4,2 secondes.", "4/2/42. Forty-two shooting stars, then one every 4.2 seconds."), 9)
  } else if (next === "year-forty-two") {
    // The year lasts long enough to let the forest finish its sentence.
    if (!isSpellbound()) narrator.silence()
    narrator.say(t("2042. L’année porte enfin le bon numéro. Regardez en haut.", "2042. The year finally has the right number. Look up."), 9)
  }
}

/** The last page of the notebook, for those who waited or who know how to change a clock. */
function openLastPage(): void {
  if (document.querySelector("dialog[open]")) return
  const dialog = document.createElement("dialog")
  dialog.className = "shard-note"
  const add = (tag: "h2" | "p" | "blockquote", ...content: (string | Node)[]) => {
    const element = document.createElement(tag)
    element.append(...content)
    dialog.append(element)
  }
  const door = t("une porte ouverte", "a door open")
  const ajar = createInvitation("ajar", door)
  ajar.textContent = door
  add("h2", t("La dernière page", "The last page"))
  add("blockquote", t(
    "Si vous lisez ceci, quarante-deux ans ont passé, ou bien vous avez triché. Dans les deux cas, c’est ce que j’aurais fait.",
    "If you are reading this, forty-two years have gone by, or else you cheated. Either way, it is what I would have done.",
  ))
  add(
    "blockquote",
    t("Tout le monde cherche la question dont la réponse est 42. Je la connais : combien de temps faut-il laisser ", "Everybody is looking for the question whose answer is 42. I know it: how long do you have to leave "),
    ajar,
    t(" pour être sûr que quelqu’un revienne ?", " to be sure that someone will come back?"),
  )
  add("p", t("Dans le tiroir « Chut », deux yeux clignent encore. Ils viennent de vous compter.", "In the drawer marked “Shh”, two eyes are still blinking. They have just counted you."))
  const close = document.createElement("button")
  close.type = "button"
  close.className = "button"
  close.autofocus = true
  close.textContent = t("Laisser la porte ouverte", "Leave the door open")
  close.addEventListener("click", () => dialog.close())
  dialog.addEventListener("close", () => dialog.remove())
  dialog.append(close)
  document.body.append(dialog)
  dialog.showModal()
}

const PHOTO_SIZES: Record<Format, [number, number]> = { post: [1080, 1350], story: [1080, 1920], link: [1200, 630] }
type Photo = Record<Exclude<Format, "link">, HTMLCanvasElement>
/** The forest as it stood when the visitor last kept still the longest: reaching for a button is enough to scare it. */
let photo: Photo | null = null

function develop(format: Format): HTMLCanvasElement {
  const [width, height] = PHOTO_SIZES[format]
  const time = clock
  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  forest.resize(width / height, 2)
  forest.update(0, time, { ...state, gather: 0 }, true)
  renderer.render(forest.scene, forest.camera)
  const copy = document.createElement("canvas")
  copy.width = width
  copy.height = height
  copy.getContext("2d")!.drawImage(canvas, 0, 0)
  return copy
}

function photograph(): Photo {
  const taken = { post: develop("post"), story: develop("story") }
  renderer.setPixelRatio(size.ratio)
  renderer.setSize(size.width, size.height, false)
  forest.resize(size.width / size.height, size.ratio)
  forest.update(0, clock, state, true)
  renderer.render(forest.scene, forest.camera)
  return taken
}

function disturb(amount: number): void {
  const now = Date.now()
  // The gesture that brings the visitor back must not erase the wait before it has been counted.
  attend(now)
  const waited = patience.waited(now)
  patience.gesture(now)
  state.stillness = 0
  if (waited > 8 && waited > bestStillness) {
    bestStillness = waited
    photo = photograph()
  }
  if (!isSpellbound() && occasion !== "birthday") agitation = Math.min(1.6, agitation + amount)
  if (waited > 5) {
    const held = Math.round(waited)
    const isRecord = held > (trail.traits.stillness ?? 0)
    recordTrait("stillness", held, "highest")
    // A comparison interrupts the forest, so it has to be earned.
    if (isRecord && held >= 15) void tell("stillness", held).then((sentence) => sentence && narrator.say(sentence, 5))
    remember()
  }
  if (!isSpellbound() && forest.walked - walkedBefore > 1.5) {
    narrator.interrupt(t("Ils n’étaient pas là tout à l’heure.", "They were not standing there a moment ago."), 5)
    walkedBefore = forest.walked
  }
}

addEventListener("pointermove", (event) => {
  const [x, y] = toScene(event.clientX, event.clientY)
  if (lastX !== null) {
    const travel = Math.hypot(event.clientX - lastX, event.clientY - lastY)
    if (travel > 0) {
      disturb(Math.max(0, travel - 2) * 0.0022)
      state.wind = clamp(state.wind + (event.clientX - lastX) * 0.0016, -1, 1)
      state.push = Math.min(1, state.push + travel * 0.012)
      overgrowth.prune(event.clientX, event.clientY)
      if (wonders.blow(x, y, travel)) {
        gatherUntil = clock + 15
        narrator.interrupt(t("Vœu enregistré. La forêt n’en parlera à personne.", "Wish recorded. The forest will not tell anyone."), 7)
        chime([523, 659, 784, 1047, 1319])
      }
    }
  }
  lastX = event.clientX
  lastY = event.clientY
  state.pointerX = x
  state.pointerY = y
})
canvas.addEventListener("pointerdown", (event) => {
  const [x, y] = toScene(event.clientX, event.clientY)
  if (forest.isOnWindow(x, y) && !trail.found.includes("foret-procedurale")) {
    playNoise({ frequency: 420, duration: 0.12, gain: 0.8 })
    findShard("foret-procedurale")
    return
  }
  if (wonders.isOnRuin(x, y)) {
    playNoise({ frequency: 300, duration: 0.6, gain: 0.5, q: 0.7 })
    openLastPage()
    return
  }
  disturb(0.12)
  const spot = forest.spotAt(x, y)
  if (spot) {
    forest.plant(spot)
    planted.push(spot)
    if (planted.length > MAX_PLANTED) planted.shift()
    remember()
    playNoise({ frequency: 180, duration: 0.2, gain: 0.5 })
    playTone({ frequency: pick(Math.random, [262, 294, 330, 392]), duration: 0.8, gain: 0.05 })
  }
})
addEventListener("keydown", () => disturb(0.15))
byId("another").addEventListener("click", () => {
  patience.gesture(Date.now())
  remember()
  location.href = location.pathname
})
addEventListener("pagehide", remember)
offerShare(byId("share"), ({ compare }) => {
  const shown = photo ?? photograph()
  const duration = formatDuration(bestStillness)
  return {
    file: "foret-procedurale",
    text: t(`${forestName}. Ne bougez plus.`, `${forestName}. Do not move.`),
    path: `${location.pathname}?graine=${seed}`,
    card: {
      title: t("Forêt procédurale", "Procedural forest"),
      headline: photo ? t(`Je n’ai pas bougé pendant ${duration}.`, `I did not move for ${duration}.`) : t("J’ai trouvé une forêt qui attend que je parte.", "I found a forest that is waiting for me to leave."),
      facts: [{ value: forestName, label: photo ? t("Voilà ce qui a poussé pendant ce temps-là.", "This is what grew in the meantime.") : t("Elle ne pousse que si personne ne bouge.", "It only grows while nobody moves.") }],
      crowd: compare("stillness"),
      colors: { ground: "#0b0d16", ink: "#f3f1e9", soft: "#cfc7bf", accent: "#ffc978" },
      veil: 0.94,
      paint: (surface, { format, width, height }) => drawCover(surface, format === "link" ? develop("link") : shown[format], { x: 0, y: 0, width, height }),
    },
  }
})

fitCanvas(canvas, (next) => {
  size = next
  const { width, height, ratio } = next
  renderer.setPixelRatio(ratio)
  renderer.setSize(width, height, false)
  forest.resize(width / height, ratio)
})

narrator.say(t(`${forestName}.`, `${forestName}.`), 3)
narrator.say(t("Elle attend que vous partiez. Ne bougez plus.", "It is waiting for you to leave. Stop moving."), 6)
for (const tree of planted) forest.plant(tree)
console.log(
  `%c${t("La forêt lit l’heure sur votre montre, même pendant que la page est ouverte. Elle n’a aucun moyen de vérifier.", "The forest reads the time on your watch, even while the page is open. It has no way to check.")}`,
  "font: 14px sans-serif; color: #e8973c",
)

if (import.meta.env.DEV) Object.assign(window, { lab: { state, forest, patience, wonders, overgrowth } })

startLoop((dt, time) => {
  clock = time
  const now = Date.now()
  // The loop stops in a hidden tab or a sleeping computer: what was missed is made up for here.
  const elapsed = Math.max(0, (now - lastFrameAt) / 1000)
  const passed = elapsed > 1 ? elapsed : dt
  lastFrameAt = now
  attend(now)
  if (event) event.age += dt
  state.stillness = patience.waited(now)
  if (state.stillness >= 10) reach("still-10")
  agitation *= 1 - damping(1.4, dt)
  state.wind *= 1 - damping(1.1, dt)
  state.push *= 1 - damping(1.8, dt)
  const isSettled = state.stillness > 0.6
  state.calm = clamp(state.calm + (isSettled ? passed / 21 : 0) - Math.max(0, agitation - 0.1) * dt * 0.9, 0, 1)

  if (state.calm > 0.3 && !hasBeenCalm) hasBeenCalm = true
  if (hasBeenCalm && agitation > 0.7 && state.calm < 0.25) {
    hasBeenCalm = false
    narrator.interrupt(t("Vous leur avez fait peur.", "You scared them away."), 4)
  }
  if (elapsed > 1) forest.skip(Math.min(elapsed, 600), state)
  document.body.classList.toggle("is-forgotten", state.stillness > 14 && !overgrowth.isActive)

  occasionTimer -= dt
  if (occasionTimer <= 0) {
    occasionTimer = 1
    celebrate(occasionOn(new Date(now)))
  }
  // The village believes it is alone until something moves again.
  const isVillage = event?.id === "minutes" && (isSpellbound() || state.stillness > 3)
  if (event?.id === "minutes" && !isVillage && wonders.village) {
    wonders.keepOne()
    narrator.interrupt(wonders.hasSleepless ? t("Chut. Presque tout le monde a éteint.", "Shh. Almost everybody turned the lights off.") : t("Chut. Tout le monde a éteint.", "Shh. Everybody turned the lights off."), 5)
  }
  wonders.village = isVillage ? Math.min(1, wonders.village + dt / 7) : 0
  if (event?.id === "minutes" && !isVillage) event = null
  if (event?.id === "seconds" && agitation > 0.8) gatherUntil = 0
  state.gather = lerp(state.gather, clock < gatherUntil ? 1 : 0, damping(clock < gatherUntil ? 0.9 : 2, dt))
  state.night = lerp(state.night, isVillage || occasion === "birthday" ? 1 : 0, damping(0.8, dt))
  state.age = lerp(state.age, isAged ? 1 : 0, damping(0.5, dt))

  forest.update(dt, time, state, isAged || trail.found.includes("foret-procedurale"))
  wonders.update(dt, time, forest.warmth, size.ratio)
  lantern.follow(toPage(wonders.lantern))
  candle.follow(toPage(wonders.flame))
  overgrowth.update(dt)
  ambience.update(dt, state.calm, agitation, state.stillness > 33)
  narrator.update(dt)
  renderer.render(forest.scene, forest.camera)

  statusTimer -= dt
  if (statusTimer <= 0) {
    statusTimer = 0.25
    const best = bestStillness > 8 ? t(` Votre record : ${formatDuration(bestStillness)}.`, ` Your record: ${formatDuration(bestStillness)}.`) : ""
    status.textContent = state.stillness < 1 ? t(`Vous bougez.${best}`, `You are moving.${best}`) : t(`Immobile depuis ${formatDuration(state.stillness)}.${best}`, `Still for ${formatDuration(state.stillness)}.${best}`)
  }
})
