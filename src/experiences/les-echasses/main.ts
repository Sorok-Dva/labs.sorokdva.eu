import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { reach } from "../../shared/follow.ts"
import { formatNumber, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, reducedMotion, startLoop } from "../../shared/loop.ts"
import { clamp, damping, lerp, TAU } from "../../shared/math.ts"
import { byId, setAwayTitle } from "../../shared/page.ts"
import { BODY } from "../../shared/postcard.ts"
import { offerShare } from "../../shared/share.ts"
import { playNoise, playTone } from "../../shared/sound.ts"
import { LeftBehind } from "../../shared/stray.ts"
import { tell } from "../../shared/standings.ts"
import { paintAnt, paintCrumb } from "./ant.ts"
import { paintNest, paintSand } from "./desert.ts"
import { comeHome, hasCounted, type Homecoming, type Legs, STRIDE } from "./walk.ts"

mountChrome({
  slug: "les-echasses",
  title: t("Les échasses", "The stilts"),
  hasSound: true,
  notice: [
    t(
      "Appuyez n’importe où, ou sur la barre d’espace : un appui, un pas. En gardant appuyé, vous marchez. À l’aller vous voyez tout, au retour plus rien. Quand vous pensez être au nid, dites-le.",
      "Press anywhere, or the space bar: one press, one step. Hold to keep walking. On the way out you see everything, on the way back nothing. When you think you have reached the nest, say so.",
    ),
    t(
      "La fourmi du désert Cataglyphis retrouve son nid en additionnant ses directions, qu’elle lit dans le ciel, et ses distances. En 2006, Matthias Wittlinger, Rüdiger Wehner et Harald Wolf ont voulu savoir comment elle mesure ces distances, et ont changé la longueur de ses pattes en cours de route (« The Ant Odometer: Stepping on Stilts and Stumps », Science).",
      "The desert ant Cataglyphis finds its nest by adding up its directions, which it reads in the sky, and its distances. In 2006, Matthias Wittlinger, Rüdiger Wehner and Harald Wolf wanted to know how it measures those distances, and changed the length of its legs along the way (“The Ant Odometer: Stepping on Stilts and Stumps”, Science).",
    ),
    t("Les longueurs de pas de cette page sont les nôtres, pas celles de l’étude. Aucune fourmi n’a été rallongée ici.", "The step lengths on this page are ours, not those of the study. No ant was lengthened here."),
  ],
})
setAwayTitle("Le nid est par là", "The nest is this way")

const ROUNDS: { legs: Legs; shortest: number }[] = [
  { legs: "normal", shortest: 13 },
  { legs: "stilts", shortest: 17 },
  { legs: "stumps", shortest: 15 },
]

type Phase = "nest" | "out" | "grab" | "glare" | "back" | "verdict" | "legs" | "end"

const canvas = byId<HTMLCanvasElement>("stage")
const context = canvas.getContext("2d", { alpha: false })!
const line = byId("line")
const detail = byId("detail")
const crowd = byId("crowd")
const action = byId<HTMLButtonElement>("main")
const share = byId<HTMLButtonElement>("share")

let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let phase: Phase = "nest"
let phaseTime = 0
let round = 0
let out = 15
/** Steps asked for since the last turn, and how far the ant has got with them. */
let steps = 0
let walked = 0
let homecomings: Homecoming[] = []
let blindness = 0
let isPressed = false
let heldFor = 0
let sinceStep = 0
let puffs: { age: number; side: number; drift: number }[] = []
const camera = { x: 0, scale: 40 }

const countSteps = (count: number): string => {
  const value = formatNumber(count, Number.isInteger(count) ? 0 : 1)
  return t(`${value} pas`, `${value} step${count === 1 ? "" : "s"}`)
}

/** "d’un pas", "de 7,6 pas". */
const ofSteps = (count: number): string => t(count === 1 ? "d’un pas" : `de ${countSteps(count)}`, countSteps(count))

function tellLine(title: string, text = ""): void {
  line.textContent = title
  detail.textContent = text
}

function showAction(label: string | null): void {
  action.hidden = label === null
  if (label !== null) action.textContent = label
}

function enter(next: Phase): void {
  phase = next
  phaseTime = 0
}

function legsNow(): Legs {
  return phase === "nest" || phase === "out" || phase === "grab" ? "normal" : ROUNDS[round].legs
}

/** Position of the ant, in ordinary steps from the nest. */
function antX(): number {
  if (phase === "nest") return 0
  if (phase === "out") return walked
  if (phase === "grab" || phase === "glare") return out
  return out - walked * STRIDE[ROUNDS[round].legs]
}

function openRound(index: number): void {
  round = index
  out = ROUNDS[index].shortest + Math.floor(Math.random() * 6)
  steps = walked = 0
  crowd.textContent = ""
  share.hidden = true
  showAction(null)
  camera.x = 0
  camera.scale = walkingScale()
  enter("nest")
  if (index === 0) tellLine(t("Vous êtes une fourmi du désert.", "You are a desert ant."), t("Un appui, un pas. Allez chercher la miette.", "One press, one step. Go and fetch the crumb."))
  else tellLine(index === 1 ? t("Une autre miette.", "Another crumb.") : t("Une dernière miette.", "One last crumb."), t("Même chose : allez la chercher, puis rentrez.", "Same thing: go and fetch it, then come home."))
}

function walkingScale(): number {
  return clamp(Math.min(size.width * 0.05, size.height * 0.06), 30, 58)
}

function takeStep(): void {
  if (phase === "nest") {
    enter("out")
    tellLine("")
  }
  if (phase !== "out" && phase !== "back") return
  if (phase === "out" && steps >= out) return
  steps++
  sinceStep = 0
  playNoise({ frequency: steps % 2 ? 1500 : 1900, duration: 0.05, gain: 0.5, q: 2 })
  if (phase === "back") {
    puffs.push({ age: 0, side: steps % 2 ? 1 : -1, drift: Math.random() - 0.5 })
    if (action.hidden) showAction(t("Le nid est ici", "The nest is here"))
  }
}

function stopHere(): void {
  walked = steps
  const homecoming = comeHome(out, steps, ROUNDS[round].legs)
  homecomings[round] = homecoming
  reach((["home-1", "home-2", "home-3"] as const)[round])
  enter("verdict")
  playTone({ frequency: 330, duration: 0.5, gain: 0.14, type: "triangle" })
  const { gap, back } = homecoming
  const distance = Math.abs(gap)
  const counts = t(`${out} pas à l’aller, ${back} au retour`, `${out} steps out, ${back} steps back`)
  let title = t("Pile sur le nid.", "Right on the nest.")
  if (gap >= 0.5) title = t(`Vous avez dépassé le nid ${ofSteps(distance)}.`, `You went ${ofSteps(distance)} past the nest.`)
  else if (gap <= -0.5) title = t(`Il restait ${countSteps(distance)} jusqu’au nid.`, `The nest was still ${countSteps(distance)} away.`)
  if (round === 0) {
    tellLine(title, Math.abs(gap) < 2.5 ? t(`${counts}. Sans rien voir, c’est du bon travail.`, `${counts}. Good work, seeing nothing.`) : t(`${counts}. On ne voyait rien, c’est vrai.`, `${counts}. True, there was nothing to see.`))
    void tell("ant-home", Math.abs(gap)).then((sentence) => phase === "verdict" && round === 0 && (crowd.textContent = sentence ?? ""))
    showAction(t("Repartir", "Set off again"))
  } else {
    tellLine(title, hasCounted(homecoming) ? t(`Vous aviez pourtant fait le bon compte : ${counts}.`, `Yet you had the count right: ${counts}.`) : `${counts}.`)
    if (round === 1) {
      void tell("ant-overshoot", Math.max(0, gap)).then((sentence) => phase === "verdict" && round === 1 && (crowd.textContent = sentence ?? ""))
    }
    showAction(t("Regarder mes pattes", "Look at my legs"))
  }
}

function showLegs(): void {
  enter("legs")
  crowd.textContent = ""
  if (round === 1) {
    tellLine(
      t("On vous a mis des échasses.", "You were put on stilts."),
      t("Pendant que le soleil vous éblouissait. Chaque pas vous emmenait presque une fois et demie plus loin, et vous comptiez comme avant.", "While the sun was blinding you. Each step took you almost one and a half times further, and you counted as before."),
    )
    showAction(t("Repartir quand même", "Set off anyway"))
  } else {
    tellLine(
      t("Cette fois, on vous les a raccourcies.", "This time, they were cut short."),
      t("Vous vous attendiez peut-être à d’autres échasses. Vos pas ne valaient plus que six dixièmes d’un pas ordinaire.", "Maybe you were expecting stilts again. Your steps were only worth six tenths of an ordinary one."),
    )
    showAction(t("Et les vraies fourmis ?", "What about real ants?"))
  }
}

function showEnd(): void {
  enter("end")
  reach("end")
  tellLine(
    t("Les vraies fourmis se trompent pareil.", "Real ants get it wrong the same way."),
    t(
      "En 2006, des chercheurs ont mis des échasses à des fourmis du désert qui rentraient au nid : elles l’ont dépassé. À d’autres, ils ont raccourci les pattes : elles se sont arrêtées avant. Une fourmi mesure donc le désert avec ses pas.",
      "In 2006, researchers put stilts on desert ants on their way home: they walked past the nest. Others had their legs shortened: they stopped before it. So an ant measures the desert with its steps.",
    ),
  )
  showAction(t("Recommencer", "Start over"))
  share.hidden = false
}

action.addEventListener("click", () => {
  if (phase === "back") stopHere()
  else if (phase === "verdict") round === 0 ? openRound(1) : showLegs()
  else if (phase === "legs") round === 1 ? openRound(2) : showEnd()
  else if (phase === "end") {
    homecomings = []
    openRound(0)
  }
})

function press(): void {
  isPressed = true
  heldFor = 0
  takeStep()
}
canvas.addEventListener("pointerdown", (event) => {
  canvas.setPointerCapture(event.pointerId)
  press()
})
for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => (isPressed = false))
addEventListener("blur", () => (isPressed = false))
addEventListener("keydown", (event) => {
  // Buttons keep the space bar for themselves while they have the focus, except in the middle of a walk.
  const isWalking = phase === "nest" || phase === "out" || phase === "back"
  if (event.key !== " " || !isWalking || document.querySelector("dialog[open]") || (event.target instanceof HTMLButtonElement && event.target !== action)) return
  event.preventDefault()
  if (!event.repeat) press()
})
addEventListener("keyup", (event) => {
  if (event.key !== " ") return
  isPressed = false
  if (event.target === action && phase === "back") event.preventDefault()
})

/** Shows the two ways one above the other: the same steps, not always the same length. */
function paintWays(target: CanvasRenderingContext2D, toX: (x: number) => number, y: number, spread: number, dot: number, { out, back, legs }: Homecoming, progress: number, font: string): void {
  target.font = font
  target.textBaseline = "middle"
  target.textAlign = "left"
  const row = (color: string, offset: number, count: number, at: (i: number) => number, label: string) => {
    target.fillStyle = color
    for (let i = 1; i <= count * progress; i++) {
      target.beginPath()
      target.arc(toX(at(i)), y + offset + (i % 2 ? dot : -dot) * 0.7, dot, 0, TAU)
      target.fill()
    }
    target.globalAlpha = progress
    target.fillText(label, toX(0) + spread * 0.9, y + offset + Math.sign(offset) * dot * 7)
    target.globalAlpha = 1
  }
  row("#2a1306", -spread, out, (i) => i, t(`Aller : ${out} pas`, `Out: ${out} steps`))
  row("#a3341c", spread, back, (i) => out - i * STRIDE[legs], t(`Retour : ${back} pas`, `Back: ${back} steps`))
}

function render(): void {
  const { width, height, ratio } = size
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  const wayY = height * 0.6
  const x = antX()
  const toX = (position: number) => (position - camera.x) * camera.scale + width / 2
  const isLooking = phase === "verdict" || phase === "legs" || phase === "end"
  if (blindness < 1) {
    paintSand(context, width, height, camera.x, camera.scale, wayY)
    paintNest(context, toX(0), wayY, Math.max(10, camera.scale * 0.55))
    if (phase === "nest" || phase === "out") paintCrumb(context, toX(out), wayY, Math.max(6, camera.scale * 0.3))
    if (isLooking && phase !== "legs") paintWays(context, toX, wayY, Math.max(30, camera.scale * 1.6), clamp(camera.scale * 0.09, 2, 4.5), homecomings[round], clamp((phaseTime - 0.5) / 0.9, 0, 1), `500 ${clamp(camera.scale * 0.42, 13, 17)}px ${BODY}`)
    const antScale = isLooking ? Math.max(camera.scale / 40, 0.42) : camera.scale / 40
    const isBack = phase !== "nest" && phase !== "out"
    context.save()
    context.translate(toX(x), wayY)
    context.scale(isBack ? -antScale : antScale, antScale)
    paintAnt(context, walked, 42 * STRIDE[legsNow()], legsNow(), { crumb: isBack, isMirrored: isBack })
    context.restore()
  }
  if (blindness > 0) {
    context.globalAlpha = blindness
    context.fillStyle = "#fff7e4"
    context.fillRect(0, 0, width, height)
    context.globalAlpha = 1
    // The only sign that a press was a step.
    for (const { age, side, drift } of puffs) {
      context.globalAlpha = blindness * 0.5 * (1 - age / 0.7)
      context.fillStyle = "#e9c896"
      context.beginPath()
      context.ellipse(width / 2 + drift * 26, wayY + side * 26, 9 + age * 46, 6 + age * 26, 0, 0, TAU)
      context.fill()
    }
    context.globalAlpha = 1
  }
}

function advance(dt: number): void {
  phaseTime += dt
  sinceStep += dt
  for (const puff of puffs) puff.age += dt
  puffs = puffs.filter(({ age }) => age < 0.7)
  if (isPressed) {
    heldFor += dt
    if (heldFor > 0.38 && sinceStep > 0.25) takeStep()
  }
  // Three legs at a time: a step has to be finished before the next one shows.
  walked += clamp(steps - walked, 0, Math.max(dt / 0.2, (steps - walked) * damping(9, dt)))
  if (phase === "out" && walked >= out) {
    enter("grab")
    reach("crumb")
    playTone({ frequency: 660, duration: 0.25, gain: 0.12 })
    tellLine(t("Vous avez la miette.", "You have the crumb."))
  }
  if (phase === "grab" && phaseTime > 1.1) {
    enter("glare")
    tellLine(t("Le soleil efface tout.", "The sun erases everything."))
  }
  if (phase === "glare" && phaseTime > 1.7) {
    steps = walked = 0
    enter("back")
    tellLine(t("Rentrez au nid.", "Go back to the nest."), t("Un appui, un pas. Arrêtez-vous quand vous pensez y être.", "One press, one step. Stop when you think you are there."))
  }
  const isBlind = phase === "glare" || phase === "back"
  blindness = clamp(blindness + (isBlind ? dt / (reducedMotion ? 0.3 : 1.1) : -dt / 0.7), 0, 1)
  document.body.classList.toggle("is-blind", isBlind)

  // The camera walks with the ant, then steps back to show the whole way, then bends down to its legs.
  let goalX = antX()
  let goalScale = walkingScale()
  if (phase === "verdict" || phase === "end") {
    const { gap } = homecomings[round]
    const left = Math.min(0, -gap) - 3
    const right = out + 2.5
    goalX = (left + right) / 2
    goalScale = Math.min(size.width / (right - left), 70)
  } else if (phase === "legs") goalScale = clamp(Math.min(size.width / 5.4, size.height / 6.6), 70, 150)
  const ease = reducedMotion ? 1 : damping(phase === "verdict" || phase === "legs" || phase === "end" ? 2.6 : 9, dt)
  if (phase === "back" || phase === "glare") {
    camera.x = goalX
    camera.scale = goalScale
  } else {
    camera.x = lerp(camera.x, goalX, ease)
    camera.scale = lerp(camera.scale, goalScale, ease)
  }
}

offerShare(share, ({ compare }) => {
  const homecoming = homecomings[1]
  if (!homecoming) return null
  const { gap, back } = homecoming
  const headline =
    gap >= 0.5 ? t(`J’ai dépassé mon nid ${ofSteps(gap)}.`, `I went ${countSteps(gap)} past my nest.`) : gap <= -0.5 ? t(`Il me restait ${countSteps(-gap)} jusqu’au nid.`, `I was still ${countSteps(-gap)} away from my nest.`) : t("J’ai retrouvé mon nid sur des échasses.", "I found my nest on stilts.")
  return {
    file: "les-echasses",
    text: t(`${headline} On m’avait mis des échasses. Et vous, vous rentrez comment ?`, `${headline} Somebody had put me on stilts. How do you get home?`),
    card: {
      title: t("Les échasses", "The stilts"),
      headline,
      facts: [
        { value: formatNumber(homecoming.out), label: t("pas à l’aller, sur mes pattes", "steps out, on my own legs") },
        { value: formatNumber(back), label: t("au retour, sur des échasses", "steps back, on stilts") },
      ],
      crowd: compare("ant-overshoot"),
      colors: { ground: "#e2b67b", ink: "#2a1306", soft: "#5b3716", accent: "#2a1306" },
      paint(surface, { width, height, stage }) {
        const scale = Math.min(stage.width / 6, stage.height / 5.2, 170)
        const y = stage.y + stage.height * 0.52
        paintSand(surface, width, height, 4, scale, y)
        surface.save()
        surface.translate(stage.x + stage.width / 2, y)
        surface.scale(scale / 40, scale / 40)
        paintAnt(surface, 3.4, 42 * STRIDE.stilts, "stilts", { crumb: true })
        surface.restore()
      },
    },
  }
})

fitCanvas(canvas, (next) => (size = next))
openRound(0)
if (import.meta.env.DEV) Object.assign(window, { lab: { takeStep, stopHere, openRound, get phase() { return phase }, get out() { return out }, get steps() { return steps }, get homecomings() { return homecomings } } })

const left = new LeftBehind("les-echasses", 1.6)
const TOO_FAR = 12

startLoop((dt) => {
  advance(dt)
  render()
  left.update(dt, phase === "back" && antX() < -TOO_FAR, size.width / 2, size.height * 0.6 - 84)
})
