import { type Census, QUESTIONS, type QuestionId } from "./census.ts"
import { answerTo, standing } from "./community.ts"
import { formatDuration, formatNumber, t } from "./i18n.ts"
import { TAU } from "./math.ts"
import { BODY, type View } from "./postcard.ts"
import { createRandom } from "./random.ts"
import { columnLabels, DRAWER_NAMES, percent } from "./standings.ts"
import { trail } from "./trail.ts"

/** One thing the visitor did, and how many others did the same. */
export interface Star {
  label: string
  note: string
  /** Where the answer stands between the lowest and the highest one, from 0 to 1. */
  place: number
}

/** Everything the cabinet remembers of this visitor, in the order of a visit. */
export function gatherStars(census: Census | null): Star[] {
  const { extinctSpecies, fishConvinced, stillness, eyeError, fractalDepth, silentLetters } = trail.traits
  const stars: Star[] = []
  const add = (question: QuestionId, label: string) => {
    const column = answerTo(question)
    const { options, edges }: { options?: readonly string[]; edges?: readonly number[] } = QUESTIONS[question]
    const last = options ? options.length - 1 : edges!.length
    const found = standing(question, census)
    const note = !found ? "" : found.same ? t(`comme ${percent(found.same)} des visiteurs`, `like ${percent(found.same)} of visitors`) : t("comme personne d’autre", "like nobody else")
    stars.push({ label, note, place: (column ?? last / 2) / last })
  }
  const drawer = answerTo("first-drawer")
  if (drawer !== undefined) {
    const name = DRAWER_NAMES[QUESTIONS["first-drawer"].options![drawer]]
    add("first-drawer", t(`Premier tiroir : ${name}`, `First drawer: ${name}`))
  }
  if (extinctSpecies) add("extinct-species", t(`${formatNumber(extinctSpecies)} espèce${extinctSpecies > 1 ? "s" : ""} éteinte${extinctSpecies > 1 ? "s" : ""}`, `${formatNumber(extinctSpecies)} species gone`))
  if (fishConvinced) add("fish-convinced", t(`${formatNumber(fishConvinced)} poissons complices`, `${formatNumber(fishConvinced)} fish on my side`))
  if (stillness) add("stillness", t(`${formatDuration(stillness)} sans bouger`, `${formatDuration(stillness)} without moving`))
  if (eyeError) add("eye-error", t(`${formatNumber(eyeError, 1)} % d’erreur à l’œil`, `${formatNumber(eyeError, 1)}% off by eye`))
  const petals = answerTo("fractal-petals")
  if (petals !== undefined) add("fractal-petals", t(`Une fleur à ${columnLabels("fractal-petals")[petals]}`, `A flower with ${columnLabels("fractal-petals")[petals]}`))
  if (fractalDepth) add("fractal-depth", t(`Étage ${formatNumber(fractalDepth)} d’un simple trait`, `Floor ${formatNumber(fractalDepth)} of a single line`))
  if (silentLetters) add("silent-letters", t(`${formatNumber(silentLetters)} lettre${silentLetters > 1 ? "s" : ""} par terre`, `${formatNumber(silentLetters)} letter${silentLetters === 1 ? "" : "s"} on the floor`))
  return stars
}

function drawStar(context: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  const glow = context.createRadialGradient(x, y, 0, x, y, radius * 6)
  glow.addColorStop(0, "rgba(255,201,120,0.55)")
  glow.addColorStop(0.3, "rgba(255,201,120,0.16)")
  glow.addColorStop(1, "rgba(255,201,120,0)")
  context.fillStyle = glow
  context.fillRect(x - radius * 6, y - radius * 6, radius * 12, radius * 12)
  context.fillStyle = "#fff0d2"
  context.beginPath()
  context.arc(x, y, radius, 0, TAU)
  context.fill()
}

/** Each answer is a star, further right the further it goes: no two visitors get the same drawing. */
export function paintConstellation(context: CanvasRenderingContext2D, view: View, stars: Star[]): void {
  const { width, height, stage, format } = view
  const random = createRandom(stars.reduce((sum, star) => Math.imul(sum, 31) + Math.round(star.place * 1000) + star.label.length, 42))
  for (let i = 0; i < 420; i++) {
    context.fillStyle = `rgba(214,224,245,${0.08 + random() ** 4 * 0.6})`
    const size = 0.7 + random() ** 3 * 2.1
    context.beginPath()
    context.arc(random() * width, random() * height, size, 0, TAU)
    context.fill()
  }
  const isWide = format === "link"
  const text = isWide ? 25 : 37
  const step = Math.min(stage.height / stars.length, isWide ? 90 : 170)
  const top = stage.y + (stage.height - step * stars.length) / 2
  const points = stars.map((star, i) => ({
    x: stage.x + 24 + (0.04 + 0.88 * (star.place * 0.75 + random() * 0.25)) * (stage.width - 48),
    y: top + step * (i + 0.5) + (random() - 0.5) * step * 0.16,
  }))
  context.strokeStyle = "rgba(255,201,120,0.38)"
  context.lineWidth = isWide ? 1.5 : 2
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [points[i - 1], points[i]]
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const gap = Math.min(24, length / 3) / length
    context.beginPath()
    context.moveTo(from.x + (to.x - from.x) * gap, from.y + (to.y - from.y) * gap)
    context.lineTo(to.x - (to.x - from.x) * gap, to.y - (to.y - from.y) * gap)
    context.stroke()
  }
  stars.forEach((star, i) => {
    const { x, y } = points[i]
    drawStar(context, x, y, isWide ? 5 : 8)
    const isLeft = x > stage.x + stage.width / 2
    const at = x + (isLeft ? -1 : 1) * (isWide ? 22 : 32)
    context.textAlign = isLeft ? "right" : "left"
    // A dark edge keeps the words readable where a line of the constellation passes behind them.
    context.strokeStyle = "#04060d"
    context.lineJoin = "round"
    context.lineWidth = 12
    const write = (words: string, font: string, color: string, baseline: number) => {
      context.font = font
      context.strokeText(words, at, baseline)
      context.fillStyle = color
      context.fillText(words, at, baseline)
    }
    write(star.label, `500 ${text}px ${BODY}`, "#f3f1e9", star.note ? y - 2 : y + text * 0.34)
    if (star.note) write(star.note, `400 ${text * 0.8}px ${BODY}`, "#a9b2c4", y + text * 0.92)
  })
  context.textAlign = "left"
}
