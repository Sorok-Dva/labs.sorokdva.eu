import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { reach } from "../../shared/follow.ts"
import { formatNumber, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, reducedMotion, startLoop } from "../../shared/loop.ts"
import { clamp, damping, lerp } from "../../shared/math.ts"
import { byId, setAwayTitle } from "../../shared/page.ts"
import type { QuestionId } from "../../shared/census.ts"
import { offerShare } from "../../shared/share.ts"
import { tell } from "../../shared/standings.ts"
import { findShard, recordTrait, trail } from "../../shared/trail.ts"
import { paintVerdict } from "./card.ts"
import { HiddenShape } from "./noise.ts"
import { LENGTH_TRIALS, TRIALS } from "./trials.ts"

mountChrome({
  slug: "illusions-visuelles",
  title: t("Illusions visuelles", "Visual illusions"),
  notice: [
    t(
      "Glissez sur l’image, sur le curseur, ou utilisez les flèches du clavier. Prenez votre temps, puis validez : la machine enlève le décor et mesure.",
      "Drag on the picture, on the slider, or use the arrow keys. Take your time, then confirm: the machine removes the scenery and measures.",
    ),
    t(
      "Ces figures portent les noms de celles et ceux qui les ont étudiées au XIXe siècle : Müller-Lyer, Ebbinghaus, Poggendorff, Zöllner. Se tromper est normal, c’est même le but.",
      "Most of these figures are named after the people who studied them in the 19th century: Müller-Lyer, Ebbinghaus, Poggendorff, Zöllner. Getting it wrong is normal, and rather the point.",
    ),
    t("Ce n’est pas un test de la vue. Le registre du cabinet compte les erreurs de tout le monde, sans savoir de qui elles viennent.", "This is not an eye test. The cabinet’s register counts everybody’s mistakes, without knowing who made them."),
  ],
})
setAwayTitle("Ne la quittez pas des yeux", "Keep your eyes on it")

/** The page slides from the first colour to the second while the visitor looks at the figures. */
const GROUND_BEFORE = [243, 241, 233]
const GROUND_AFTER = [176, 205, 238]
const canvas = byId<HTMLCanvasElement>("stage")
const context = canvas.getContext("2d", { alpha: false })!
const question = byId("question")
const slider = byId<HTMLInputElement>("slider")
const confirm = byId<HTMLButtonElement>("confirm")
const trials = TRIALS.filter((trial) => !(reducedMotion && trial.id === "flash-lag"))
const answers = new Map<string, number>()
const crowd = byId("crowd")

let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let index = 0
let origin = 0
let isRevealed = false
let reveal = 0
let drift = 0
let stage: "exam" | "scores" | "colour" | "noise" = "exam"
let shape: HiddenShape | null = null
let noiseBox = { x: 0, y: 0, width: 1, height: 1 }

function value(): number {
  return origin + (Number(slider.value) / 1000) * trials[index].span
}

function openTrial(next: number): void {
  index = next
  isRevealed = false
  reveal = 0
  crowd.textContent = ""
  const trial = trials[index]
  // Neither the starting point nor the position of the right answer on the slider gives anything away.
  const place = 0.3 + Math.random() * 0.4
  origin = trial.truth - place * trial.span
  slider.value = String(Math.round((place > 0.5 ? Math.random() * 0.2 : 0.8 + Math.random() * 0.2) * 1000))
  slider.disabled = false
  question.textContent = t(...trial.question)
  question.classList.toggle("is-long", trial.question[0].length > 60)
  confirm.textContent = t("C’est bon", "That’s it")
}

function answer(): void {
  if (!isRevealed) {
    isRevealed = true
    slider.disabled = true
    const error = trials[index].error(value())
    answers.set(trials[index].id, error)
    reach(`figure-${(index + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`)
    const answered = index
    void tell(`trial-${trials[index].id}` as QuestionId, Math.abs(error)).then((sentence) => {
      if (sentence && isRevealed && index === answered) crowd.textContent = sentence
    })
    question.textContent = trials[index].verdict(error)
    question.classList.add("is-long")
    confirm.textContent = index === trials.length - 1 ? t("Voir le bilan", "See the results") : t("Suivant", "Next")
  } else if (index < trials.length - 1) openTrial(index + 1)
  else showScores()
}

function meanLengthError(): number {
  const errors = LENGTH_TRIALS.map((id) => Math.abs(answers.get(id) ?? 0))
  return errors.reduce((sum, error) => sum + error, 0) / errors.length
}

function showScores(): void {
  stage = "scores"
  reach("scores")
  document.body.classList.add("is-final")
  byId("exam").hidden = true
  byId("exam").style.display = "none"
  byId("result").hidden = false
  const bare = Math.abs(answers.get("control") ?? 0)
  const dressed = meanLengthError()
  recordTrait("eyeError", Math.round(dressed * 10) / 10, "latest")
  void tell("eye-error", Math.round(dressed * 10) / 10).then((sentence) => (byId("result-crowd").textContent = sentence ?? ""))
  const wasFooled = dressed > bare + 0.5
  byId("result-title").textContent = wasFooled
    ? t("Votre œil est juste. C’est le décor qui ment.", "Your eye is right. The scenery is lying.")
    : t("Le décor n’a pas réussi à vous avoir.", "The scenery failed to get you.")
  byId("result-text").textContent = t(
    `Sans décor, vous vous trompez de ${formatNumber(bare, 1)} % sur une longueur. Avec des plumes, des ronds et un sol, de ${formatNumber(dressed, 1)} % en moyenne.`,
    `Without scenery, you are ${formatNumber(bare, 1)}% off on a length. With feathers, discs and a ground, ${formatNumber(dressed, 1)}% on average.`,
  )
  byId("scores").replaceChildren(
    ...trials.flatMap((trial) => {
      const name = document.createElement("dt")
      name.textContent = t(...trial.name)
      const verdict = document.createElement("dd")
      verdict.textContent = trial.verdict(answers.get(trial.id) ?? 0).split(/(?<=[.])\s/)[0]
      return [name, verdict]
    }),
  )
  byId("continue").textContent = t("Encore une chose", "One more thing")
}

function showColour(): void {
  stage = "colour"
  reach("colour")
  byId("scores").hidden = true
  byId("result-crowd").hidden = true
  byId("result-text").textContent = ""
  byId("result-title").textContent = t("Cette page a changé de couleur pendant que vous la regardiez.", "This page changed colour while you were looking at it.")
  const page = byId("result-page")
  page.hidden = false
  page.textContent = t(
    "À gauche, la couleur qu’elle avait à votre arrivée. Elle a glissé tout doucement, figure après figure, et vous aviez autre chose à regarder.",
    "On the left, the colour it had when you arrived. It slid very slowly, figure after figure, and you had something else to look at.",
  )
  byId("before").classList.add("is-shown")
  byId("continue").textContent = t("Il reste une image", "There is one picture left")
}

function showNoise(): void {
  stage = "noise"
  reach("picture")
  byId("result").hidden = true
  byId("before").classList.remove("is-shown")
  byId("exam").hidden = false
  byId("exam").style.display = ""
  byId("exam").querySelector<HTMLElement>(".answer")!.style.display = "none"
  document.body.classList.remove("is-final")
  canvas.style.cursor = "crosshair"
  question.classList.add("is-long")
  question.textContent = t(
    "Il y a quelque chose là-dedans, mais seulement quand ça bouge. Essayez de le prendre en photo.",
    "There is something in there, but only while it moves. Try taking a picture of it.",
  )
  layoutNoise()
}

function layoutNoise(): void {
  const cell = size.width < 640 ? 2.5 : 4
  const width = Math.min(size.width - 32, 960)
  const top = question.getBoundingClientRect().bottom + 24
  const height = Math.min(size.height - top - 28, 620)
  const columns = Math.floor(width / cell)
  const rows = Math.floor(height / cell)
  shape = new HiddenShape(columns, rows)
  noiseBox = { x: (size.width - columns * cell) / 2, y: top, width: columns * cell, height: rows * cell }
}

function render(time: number): void {
  const [r, g, b] = GROUND_BEFORE.map((channel, i) => Math.round(lerp(channel, GROUND_AFTER[i], drift)))
  const ground = `rgb(${r},${g},${b})`
  document.documentElement.style.setProperty("--ground", ground)
  context.setTransform(size.ratio, 0, 0, size.ratio, 0, 0)
  context.fillStyle = ground
  context.fillRect(0, 0, size.width, size.height)
  if (stage === "exam") {
    const scale = Math.min((size.width - 24) / 780, (size.height - 330) / 470, 1.25)
    context.translate(size.width / 2, size.height * 0.5 + 6)
    context.scale(scale, scale)
    trials[index].draw(context, value(), reveal, time)
  } else if (stage === "noise" && shape) {
    shape.update(time)
    shape.draw(context, noiseBox.x, noiseBox.y, noiseBox.width, noiseBox.height)
  }
}

let dragFrom: { x: number; value: number } | null = null
canvas.addEventListener("pointerdown", (event) => {
  if (stage === "noise" && shape) {
    const column = ((event.clientX - noiseBox.x) / noiseBox.width) * canvasColumns()
    const row = ((event.clientY - noiseBox.y) / noiseBox.height) * canvasRows()
    const isNear = Math.hypot(column - shape.x, row - (shape.y - shape.radius * 0.55)) < shape.radius * 0.75
    if (!isNear) return
    if (!trail.found.includes("illusions-visuelles")) findShard("illusions-visuelles")
    question.textContent = t("Vous l’avez touché. Il n’est pourtant sur aucune photo.", "You touched it. Yet it is in no picture.")
    return
  }
  if (stage !== "exam" || isRevealed) return
  canvas.setPointerCapture(event.pointerId)
  dragFrom = { x: event.clientX, value: Number(slider.value) }
})
canvas.addEventListener("pointermove", (event) => {
  if (!dragFrom || isRevealed) return
  slider.value = String(clamp(dragFrom.value + ((event.clientX - dragFrom.x) / Math.min(size.width, 900)) * 1000, 0, 1000))
})
for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => (dragFrom = null))

function canvasColumns(): number {
  return Math.round(noiseBox.width / (size.width < 640 ? 2.5 : 4))
}

function canvasRows(): number {
  return Math.round(noiseBox.height / (size.width < 640 ? 2.5 : 4))
}

confirm.addEventListener("click", answer)
byId("continue").addEventListener("click", () => (stage === "scores" ? showColour() : showNoise()))
offerShare(byId("share"), ({ compare }) => {
  const trial = TRIALS.find(({ id }) => id === "muller-lyer")!
  const error = answers.get(trial.id) ?? 0
  const amount = (value: number) => t(`${formatNumber(value, 1)} %`, `${formatNumber(value, 1)}%`)
  const mean = amount(meanLengthError())
  return {
    file: "illusions-visuelles",
    text: t(`Un décor de quelques traits me fait mentir de ${mean}. Et vous ?`, `A few lines of scenery make me ${mean} wrong. What about you?`),
    card: {
      title: t("Illusions visuelles", "Visual illusions"),
      headline: t("Pour moi, ces deux traits ont la même longueur.", "To me, these two lines are the same length."),
      facts: [
        { value: amount(Math.abs(error)), label: t("d’écart entre les deux, en vrai", "is the real gap between them") },
        { value: amount(Math.abs(answers.get("control") ?? 0)), label: t("quand on enlève les plumes", "once the feathers are gone") },
      ],
      crowd: compare("trial-muller-lyer"),
      colors: { ground: "#f3f1e9", ink: "#0d1220", soft: "#3b4356", accent: "#0d1220" },
      paint: (surface, view) => paintVerdict(surface, view, trial, trial.truth * (1 + error / 100)),
    },
  }
})
fitCanvas(canvas, (next) => {
  size = next
  if (stage === "noise") layoutNoise()
})
openTrial(0)
if (import.meta.env.DEV) Object.assign(window, { lab: { answer, openTrial, setValue: (target: number) => (slider.value = String(((target - origin) / trials[index].span) * 1000)), get trial() { return trials[index] }, get shape() { return shape }, get noiseBox() { return noiseBox } } })

startLoop((dt, time) => {
  if (isRevealed) reveal = reducedMotion ? 1 : clamp(reveal + dt / 0.9, 0, 1)
  // Slow enough to go unnoticed: the target only moves on from one figure to the next.
  const goal = stage === "exam" ? index / (trials.length - 1) : 1
  drift = stage === "exam" ? drift + clamp(goal - drift, 0, dt * 0.012) : lerp(drift, 1, damping(0.5, dt))
  render(time)
})
