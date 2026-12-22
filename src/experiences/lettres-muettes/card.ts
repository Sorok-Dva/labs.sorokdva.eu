import { DISPLAY, type View, wrap } from "../../shared/postcard.ts"
import { Pile } from "./pile.ts"

export interface Letter {
  char: string
  isSilent: boolean
  isLinked: boolean
}

const font = (size: number) => `400 ${size}px ${DISPLAY}`

/** The sentence with its holes, and under it everything that could not be heard. */
export function paintSentence(context: CanvasRenderingContext2D, view: View, letters: Letter[], ties: { from: number; to: number }[]): void {
  const { width, height, stage } = view
  const text = letters.map((letter) => letter.char).join("").replace(/\n/g, " ")
  const floor = stage.y + stage.height - 24
  const glow = context.createRadialGradient(stage.x + stage.width / 2, floor + 40, 0, stage.x + stage.width / 2, floor + 40, stage.width * 0.8)
  glow.addColorStop(0, "rgba(255,201,120,0.22)")
  glow.addColorStop(1, "rgba(255,201,120,0)")
  context.fillStyle = glow
  context.fillRect(0, 0, width, height)

  let size = 118
  let lines: string[] = []
  const available = stage.height * 0.66
  for (; size > 26; size *= 0.94) {
    context.font = font(size)
    lines = wrap(context, text, stage.width)
    if (lines.length * size * 1.24 <= available && lines.every((line) => context.measureText(line).width <= stage.width)) break
  }
  const leading = size * 1.24
  const top = stage.y + 10 + size * 0.62
  const spots: { x: number; y: number }[] = []
  let index = 0
  for (const [row, line] of lines.entries()) {
    const left = stage.x + (stage.width - context.measureText(line).width) / 2
    for (let i = 0; i < line.length; i++) {
      const before = context.measureText(line.slice(0, i)).width
      const after = context.measureText(line.slice(0, i + 1)).width
      spots[index++] = { x: left + (before + after) / 2, y: top + row * leading }
    }
    // The space swallowed by the line break.
    index++
  }

  const pile = new Pile()
  pile.width = stage.width
  pile.floor = floor - stage.y
  context.textAlign = "center"
  context.textBaseline = "middle"
  letters.forEach((letter, i) => {
    const spot = spots[i]
    if (!spot || !letter.char.trim()) return
    if (letter.isSilent && !letter.isLinked) {
      pile.add({ char: letter.char, x: spot.x - stage.x, y: spot.y - stage.y, fontSize: size })
      context.fillStyle = "rgba(243,241,233,0.1)"
    } else context.fillStyle = letter.isLinked ? "#ffc978" : "#f3f1e9"
    context.fillText(letter.char, spot.x, spot.y)
  })
  context.strokeStyle = "#ffc978"
  context.lineWidth = Math.max(3, size * 0.04)
  context.lineCap = "round"
  for (const { from, to } of ties) {
    const [start, end] = [spots[from], spots[to]]
    if (!start || !end || start.y !== end.y) continue
    const y = start.y + size * 0.52
    context.beginPath()
    context.moveTo(start.x, y)
    context.quadraticCurveTo((start.x + end.x) / 2, y + size * 0.28, end.x, y)
    context.stroke()
  }
  for (let i = 0; i < 60 * 5; i++) pile.step(1 / 60)
  context.fillStyle = "#8f9ab0"
  for (const body of pile.bodies) {
    context.save()
    context.translate(stage.x + body.x, stage.y + body.y)
    context.rotate(body.angle)
    context.font = font(size)
    context.fillText(body.char, 0, 0)
    context.restore()
  }
}
