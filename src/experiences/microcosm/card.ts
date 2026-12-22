import { t } from "../../shared/i18n.ts"
import { BODY, type View } from "../../shared/postcard.ts"
import { bodyColor, type Disguise, drawFramedPortrait, drawPortrait } from "./anatomy.ts"
import type { Genome } from "./genome.ts"

export interface Specimen {
  name: string
  genome: Genome
  population: number
}

function paintSun(context: CanvasRenderingContext2D, { width, height }: View): void {
  const halo = context.createRadialGradient(width * 0.82, 0, 0, width * 0.82, 0, Math.max(width, height))
  halo.addColorStop(0, "rgba(255,176,84,0.5)")
  halo.addColorStop(0.35, "rgba(224,120,52,0.17)")
  halo.addColorStop(1, "rgba(224,120,52,0)")
  context.fillStyle = halo
  context.fillRect(0, 0, width, height)
}

/** The whole table of the bestiary, with shadows in the places still empty. */
export function paintBestiary(context: CanvasRenderingContext2D, view: View, entries: { genome: Genome; disguise?: Disguise }[], columns: number): void {
  const { stage } = view
  paintSun(context, view)
  const rows = Math.ceil(entries.length / columns)
  const cellWidth = stage.width / columns
  const cellHeight = Math.min(stage.height / rows, cellWidth * 1.15)
  const top = stage.y + (stage.height - rows * cellHeight) / 2
  entries.forEach(({ genome, disguise }, i) => {
    const frame = { x: stage.x + cellWidth * (i % columns), y: top + cellHeight * Math.floor(i / columns), width: cellWidth, height: cellHeight }
    drawFramedPortrait(context, genome, frame, i * 1.7, disguise)
  })
}

/** The species still alive, as plates in a naturalist's book lit by the visitor's sun. */
export function paintSpecimens(context: CanvasRenderingContext2D, view: View, specimens: Specimen[]): void {
  const { stage, format } = view
  paintSun(context, view)

  const shown = specimens.slice(0, { post: 6, story: 6, link: 4 }[format])
  const text = format === "link" ? 24 : 30
  const sizeIn = (columns: number) => Math.min((stage.width / columns) * 0.82, (stage.height / Math.ceil(shown.length / columns) - text * 2.7) * 1.9)
  // As many columns as it takes for the creatures to be drawn as large as possible.
  const columns = [1, 2, 3].reduce((best, count) => (sizeIn(count) > sizeIn(best) + 1 ? count : best))
  const rows = Math.ceil(shown.length / columns)
  const cellWidth = stage.width / columns
  const cellHeight = Math.min(stage.height / rows, 400)
  const top = stage.y + (stage.height - rows * cellHeight) / 2
  const size = Math.min(sizeIn(columns), 480)
  context.textAlign = "center"
  shown.forEach((specimen, i) => {
    const row = Math.floor(i / columns)
    // An incomplete last row stays in the middle.
    const inRow = Math.min(columns, shown.length - row * columns)
    const x = stage.x + stage.width / 2 + cellWidth * ((i % columns) - (inRow - 1) / 2)
    const y = top + row * cellHeight
    drawPortrait(context, specimen.genome, x, y + (cellHeight - text * 2.4) / 2, size, i * 1.7)
    context.fillStyle = bodyColor(specimen.genome.hue, 1, 0.3)
    context.font = `italic 400 ${text}px ${BODY}`
    context.fillText(specimen.name, x, y + cellHeight - text * 1.6, cellWidth - 16)
    context.fillStyle = "#a9b2c4"
    context.font = `400 ${text * 0.82}px ${BODY}`
    context.fillText(t(`${specimen.population} en vie`, `${specimen.population} alive`), x, y + cellHeight - text * 0.45)
  })
  context.textAlign = "left"
}
