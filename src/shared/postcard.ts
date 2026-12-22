/** Pictures made to leave the cabinet: a scene, one sentence, a few figures and the address. */

export type Format = "post" | "story" | "link"

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface View {
  format: Format
  width: number
  height: number
  /** Part of the picture without any text. */
  stage: Box
}

export interface Fact {
  /** A figure, or a small drawing in its place. */
  value: string | ((context: CanvasRenderingContext2D, box: Box) => void)
  label: string
}

export interface Colors {
  ground: string
  ink: string
  soft: string
  accent: string
}

export interface Postcard {
  /** Name of the experience, printed next to the address. */
  title: string
  headline: string
  facts: Fact[]
  /** Where the visitor stands among the others, when it is known. */
  crowd?: string | null
  colors: Colors
  /** How much the scene fades behind the text, from 0 to 1, when it covers the whole picture. */
  veil?: number
  paint(context: CanvasRenderingContext2D, view: View): void
}

interface Layout {
  width: number
  height: number
  side: number
  /** Social networks cover the top and the bottom of a story with their own buttons. */
  top: number
  bottom: number
  headline: number
  maxLines: number
}

const LAYOUTS: Record<Format, Layout> = {
  post: { width: 1080, height: 1350, side: 80, top: 84, bottom: 84, headline: 98, maxLines: 4 },
  story: { width: 1080, height: 1920, side: 80, top: 270, bottom: 340, headline: 108, maxLines: 5 },
  link: { width: 1200, height: 630, side: 64, top: 64, bottom: 60, headline: 84, maxLines: 3 },
}

export const NIGHT: Colors = { ground: "#04060d", ink: "#f3f1e9", soft: "#a9b2c4", accent: "#ffc978" }

export const DISPLAY = '"Space Grotesk Variable", "Space Grotesk", sans-serif'
export const BODY = '"Inter Tight Variable", "Inter Tight", sans-serif'
const MONO = '"Space Mono", monospace'

/** A canvas does not wait for typefaces: they have to be there before the first line is drawn. */
export async function loadTypefaces(): Promise<void> {
  const fonts = [`300 90px ${DISPLAY}`, `400 90px ${DISPLAY}`, `400 32px ${BODY}`, `500 32px ${BODY}`, `italic 400 32px ${BODY}`, `700 32px ${MONO}`]
  await Promise.allSettled(fonts.map((font) => document.fonts.load(font)))
}

function measureLines(context: CanvasRenderingContext2D, words: string[], width: number): number {
  let lines = 1
  let line = ""
  for (const word of words) {
    const longer = line ? `${line} ${word}` : word
    if (line && context.measureText(longer).width > width) {
      lines++
      line = word
    } else line = longer
  }
  return lines
}

/** As few lines as possible, and among them the cut that leaves the least uneven ones. */
export function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  // Only ordinary spaces: the others are there to keep a figure and its unit together.
  const words = text.split(" ")
  const count = measureLines(context, words, width)
  // costs[n][end]: unevenness of the best way to write the first `end` words on n lines.
  const costs = Array.from({ length: count + 1 }, () => new Array<number>(words.length + 1).fill(Infinity))
  const starts = costs.map((row) => row.map(() => 0))
  costs[0][0] = 0
  for (let n = 1; n <= count; n++) {
    for (let end = n; end <= words.length; end++) {
      for (let start = end - 1; start >= n - 1; start--) {
        const room = width - context.measureText(words.slice(start, end).join(" ")).width
        if (room < 0 && end - start > 1) break
        const cost = costs[n - 1][start] + room ** 2
        if (cost < costs[n][end]) {
          costs[n][end] = cost
          starts[n][end] = start
        }
      }
    }
  }
  const lines: string[] = []
  for (let n = count, end = words.length; n > 0; n--) {
    const start = starts[n][end]
    lines.unshift(words.slice(start, end).join(" "))
    end = start
  }
  return lines
}

/** Largest size, from `size` down, at which a text holds in a width and a number of lines. */
function fitText(context: CanvasRenderingContext2D, text: string, font: (size: number) => string, size: number, width: number, maxLines: number): { size: number; lines: string[] } {
  for (let current = size; ; current *= 0.94) {
    context.font = font(current)
    const lines = wrap(context, text, width)
    const fits = lines.length <= maxLines && lines.every((line) => context.measureText(line).width <= width)
    if (fits || current < size * 0.4) return { size: current, lines }
  }
}

function drawLines(context: CanvasRenderingContext2D, lines: string[], x: number, y: number, leading: number): void {
  lines.forEach((line, i) => context.fillText(line, x, y + i * leading))
}

function withAlpha(color: string, alpha: number): string {
  const value = Number.parseInt(color.slice(1), 16)
  return `rgba(${value >> 16},${(value >> 8) & 255},${value & 255},${alpha})`
}

/** Fades to a colour between two points, without a visible edge. */
function veil(context: CanvasRenderingContext2D, width: number, height: number, from: [number, number], to: [number, number], color: string, strength: number): void {
  const gradient = context.createLinearGradient(...from, ...to)
  for (let i = 0; i <= 8; i++) {
    const share = i / 8
    gradient.addColorStop(share, withAlpha(color, strength * (1 - share * share * (3 - 2 * share))))
  }
  context.fillStyle = gradient
  context.fillRect(0, 0, width, height)
}

function drawSignature(context: CanvasRenderingContext2D, layout: Layout, y: number, colors: Colors, title: string): void {
  const size = layout.width > layout.height ? 28 : 34
  context.font = `700 ${size}px ${MONO}`
  context.fillStyle = colors.accent
  context.fillText("[42]", layout.side, y)
  const mark = context.measureText("[42]").width
  context.font = `500 ${size}px ${BODY}`
  context.fillStyle = colors.ink
  context.fillText("labs.sorokdva.eu", layout.side + mark + size * 0.5, y)
  if (!title) return
  context.font = `400 ${size}px ${BODY}`
  context.fillStyle = colors.soft
  context.textAlign = "right"
  context.fillText(title, layout.width - layout.side, y)
  context.textAlign = "left"
}

function drawFacts(context: CanvasRenderingContext2D, facts: Fact[], colors: Colors, side: number, width: number, bottom: number): number {
  const gap = 44
  const column = (width - gap * (facts.length - 1)) / facts.length
  const labelFont = `400 32px ${BODY}`
  context.font = labelFont
  const labels = facts.map((fact) => wrap(context, fact.label, column))
  const labelHeight = Math.max(...labels.map((lines) => lines.length)) * 39
  const baseline = bottom - labelHeight - 14
  facts.forEach((fact, i) => {
    const x = side + i * (column + gap)
    context.fillStyle = colors.accent
    if (typeof fact.value === "string") {
      const { size, lines } = fitText(context, fact.value, (pixels) => `300 ${pixels}px ${DISPLAY}`, 84, column, 1)
      context.font = `300 ${size}px ${DISPLAY}`
      context.fillText(lines[0], x, baseline)
    } else {
      context.save()
      fact.value(context, { x, y: baseline - 74, width: Math.min(column, 200), height: 80 })
      context.restore()
    }
    context.font = labelFont
    context.fillStyle = colors.soft
    drawLines(context, labels[i], x, baseline + 48, 39)
  })
  return baseline - 84
}

/** Draws a card at the size of the network it is meant for. Typefaces must be loaded. */
export function drawPostcard(card: Postcard, format: Format): HTMLCanvasElement {
  const layout = LAYOUTS[format]
  const { width, height, side, top } = layout
  const { colors } = card
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")!
  const isWide = format === "link"
  const textWidth = isWide ? 470 : width - side * 2
  // A figure stays with what it counts.
  const headline = fitText(context, card.headline.replace(/(\d) (?=\p{L})/gu, "$1\u00a0"), (size) => `300 ${size}px ${DISPLAY}`, layout.headline, textWidth, layout.maxLines)
  const leading = headline.size * 1.06
  const headlineBottom = top + headline.lines.length * leading
  const signature = height - layout.bottom

  // Texts are laid out from the bottom up, but drawn after the scene that has to leave them room.
  const draft = document.createElement("canvas").getContext("2d")!
  draft.font = `400 34px ${BODY}`
  const crowd = card.crowd ? wrap(draft, card.crowd, textWidth) : []
  let floor = signature - 34 - (isWide ? 0 : 44)
  const crowdTop = floor - crowd.length * 43
  if (crowd.length && !isWide) floor = crowdTop - 40
  const factsTop = card.facts.length && !isWide ? drawFacts(draft, card.facts, colors, side, textWidth, floor) : floor
  const stage: Box = isWide ? { x: 600, y: 36, width: width - 648, height: height - 72 } : { x: side, y: headlineBottom + 30, width: textWidth, height: factsTop - headlineBottom - 60 }

  context.fillStyle = colors.ground
  context.fillRect(0, 0, width, height)
  context.save()
  card.paint(context, { format, width, height, stage })
  context.restore()
  if (card.veil) {
    if (isWide) veil(context, width, height, [0, 0], [width * 0.72, 0], colors.ground, card.veil)
    else {
      veil(context, width, height, [0, headlineBottom - 40], [0, headlineBottom + 260], colors.ground, card.veil * 0.85)
      veil(context, width, height, [0, factsTop + 60], [0, factsTop - 260], colors.ground, card.veil * 0.95)
    }
  }

  context.textBaseline = "alphabetic"
  context.textAlign = "left"
  context.font = `300 ${headline.size}px ${DISPLAY}`
  context.fillStyle = colors.ink
  drawLines(context, headline.lines, side, top + headline.size * 0.8, leading)
  if (card.facts.length && !isWide) drawFacts(context, card.facts, colors, side, textWidth, floor)
  context.font = `400 34px ${BODY}`
  context.fillStyle = isWide ? colors.soft : colors.ink
  drawLines(context, crowd, side, isWide ? headlineBottom + 40 : crowdTop + 32, 43)
  drawSignature(context, layout, signature, colors, isWide ? "" : card.title)
  return canvas
}

/** Draws an image so that it covers a box without being stretched. */
export function drawCover(context: CanvasRenderingContext2D, image: CanvasImageSource & { width: number; height: number }, box: Box): void {
  const scale = Math.max(box.width / image.width, box.height / image.height)
  const width = image.width * scale
  const height = image.height * scale
  context.drawImage(image, box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height)
}
