import { clamp } from "../../shared/math.ts"
import { bodyColor } from "./anatomy.ts"
import type { Species, World } from "./world.ts"

const MAX_COLUMNS = 260

/** Depth-first order, so that a daughter species always lies against its mother in the stream. */
function orderByDescent(species: Species[]): Species[] {
  const children = new Map<Species | null, Species[]>()
  for (const entry of species) {
    const siblings = children.get(entry.parent)
    if (siblings) siblings.push(entry)
    else children.set(entry.parent, [entry])
  }
  const ordered: Species[] = []
  const visit = (parent: Species | null) => {
    const list = children.get(parent) ?? []
    list.forEach((entry, index) => {
      if (index % 2) ordered.push(entry)
      visit(entry)
      if (!(index % 2)) ordered.push(entry)
    })
  }
  visit(null)
  return ordered
}

/** The whole history of the drop: one band per species, as thick as its population. */
export class LineageStream {
  private readonly canvas: HTMLCanvasElement
  private columns: { x: number; bands: { species: Species; top: number; bottom: number }[] }[] = []

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
  }

  draw(world: World, highlighted: Species | null): void {
    const { canvas } = this
    const context = canvas.getContext("2d")!
    const { width, height } = canvas
    context.clearRect(0, 0, width, height)
    const { history } = world
    if (history.length < 2) return
    const stride = Math.max(1, Math.ceil(history.length / MAX_COLUMNS))
    const samples = history.filter((_, index) => index % stride === 0 || index === history.length - 1)
    const visible = orderByDescent(world.species.filter((species) => species.peak >= 3))
    let tallest = 1
    const totals = samples.map((sample) => {
      let total = 0
      for (const count of sample.counts.values()) total += count
      tallest = Math.max(tallest, total)
      return total
    })
    this.columns = samples.map((sample, index) => {
      const scale = (height * 0.96) / tallest
      let y = height / 2 - (totals[index] * scale) / 2
      const bands = visible.map((species) => {
        const top = y
        y += (sample.counts.get(species.id) ?? 0) * scale
        return { species, top, bottom: y }
      })
      return { x: (index / (samples.length - 1)) * width, bands }
    })
    visible.forEach((species, band) => {
      const first = this.columns.findIndex((column) => column.bands[band].bottom > column.bands[band].top)
      if (first < 0) return
      const from = Math.max(0, first - 1)
      context.beginPath()
      for (let i = from; i < this.columns.length; i++) context.lineTo(this.columns[i].x, this.columns[i].bands[band].top)
      for (let i = this.columns.length - 1; i >= from; i--) context.lineTo(this.columns[i].x, this.columns[i].bands[band].bottom)
      context.closePath()
      const dimmed = highlighted && highlighted !== species
      context.fillStyle = bodyColor(species.founder.hue, dimmed ? 0.22 : 0.95, ((species.id * 7) % 5) * 0.075)
      context.fill()
      context.strokeStyle = "rgba(4,6,13,0.55)"
      context.lineWidth = 1
      context.stroke()
    })
  }

  /** Species under a point given in fractions of the canvas. */
  speciesAt(fractionX: number, fractionY: number): Species | null {
    if (!this.columns.length) return null
    const column = this.columns[clamp(Math.round(fractionX * (this.columns.length - 1)), 0, this.columns.length - 1)]
    const y = fractionY * this.canvas.height
    return column.bands.find((band) => y >= band.top && y < band.bottom)?.species ?? null
  }
}
