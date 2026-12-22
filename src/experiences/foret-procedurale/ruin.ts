import { DRAWERS, GRID } from "../../hub/catalog.ts"
import { clamp, TAU } from "../../shared/math.ts"
import { createRandom, gaussian } from "../../shared/random.ts"

export const RUIN_CANVAS = { width: 900, height: 1100 }
const BODY = { left: 170, top: 390, width: 560, height: 610 }

/** The cabinet of the home page as the forest will have it in forty-two years. The drawers are where they always were. */
export function paintRuin(): HTMLCanvasElement {
  const random = createRandom(42)
  const canvas = document.createElement("canvas")
  canvas.width = RUIN_CANVAS.width
  canvas.height = RUIN_CANVAS.height
  const context = canvas.getContext("2d")!
  context.lineCap = "round"

  const branch = (x: number, y: number, angle: number, length: number, width: number, depth: number) => {
    let heading = angle
    let px = x
    let py = y
    for (let step = 0; step < 5; step++) {
      heading += gaussian(random) * 0.13
      const nx = px + Math.cos(heading) * (length / 5)
      const ny = py + Math.sin(heading) * (length / 5)
      for (const [color, shift, scale] of [["#0c0a10", 0, 1], ["#8a4f28", width * 0.3, 0.22]] as const) {
        context.strokeStyle = color
        context.lineWidth = width * (1 - step * 0.05) * scale
        context.beginPath()
        context.moveTo(px + shift, py)
        context.lineTo(nx + shift, ny)
        context.stroke()
      }
      px = nx
      py = ny
    }
    if (depth > 3) {
      for (let i = 0; i < 7; i++) {
        context.fillStyle = ["#c9772f", "#e8973c", "#8f5426", "#d8593f"][Math.floor(random() * 4)]
        context.beginPath()
        context.ellipse(px + gaussian(random) * 17, py + gaussian(random) * 15, 8, 4, random() * TAU, 0, TAU)
        context.fill()
      }
    }
    if (depth === 6) return
    for (const side of [-1, 1]) branch(px, py, heading + side * (0.3 + random() * 0.32), length * (0.66 + random() * 0.14), width * 0.66, depth + 1)
  }
  // A tree chose this very spot to grow.
  branch(BODY.left + BODY.width * 0.38, BODY.top + 20, -TAU / 4 - 0.06, 130, 44, 0)

  context.save()
  // The ground gave way on one side.
  context.translate(BODY.left + BODY.width / 2, BODY.top + BODY.height)
  context.rotate(0.055)
  context.translate(-BODY.left - BODY.width / 2, -BODY.top - BODY.height)
  const wood = context.createLinearGradient(BODY.left, 0, BODY.left + BODY.width, 0)
  wood.addColorStop(0, "#120d12")
  wood.addColorStop(0.7, "#2a1a17")
  wood.addColorStop(1, "#8a4f2a")
  context.fillStyle = wood
  context.fillRect(BODY.left, BODY.top, BODY.width, BODY.height)
  context.fillRect(BODY.left - 26, BODY.top - 26, BODY.width + 52, 32)
  for (const x of [BODY.left + 12, BODY.left + BODY.width - 40]) context.fillRect(x, BODY.top + BODY.height, 28, 56)

  const cellWidth = (BODY.width - 28) / GRID.columns
  const cellHeight = (BODY.height - 28) / GRID.rows
  for (const drawer of DRAWERS) {
    const x = BODY.left + 14 + drawer.x * cellWidth + 4
    const y = BODY.top + 14 + drawer.y * cellHeight + 4
    const width = drawer.w * cellWidth - 8
    const height = drawer.h * cellHeight - 8
    const isAnswer = drawer.kind === "about"
    const isWatching = drawer.kind === "eyes"
    const isGone = isWatching || random() < 0.22
    context.fillStyle = isGone ? "#050409" : "#1d1417"
    if (isAnswer) {
      context.shadowColor = "#ffb14a"
      context.shadowBlur = 60
      context.fillStyle = "#ffcf7d"
    }
    context.fillRect(x, y, width, height)
    context.shadowBlur = 0
    if (isAnswer) {
      context.fillStyle = "#4a2408"
      context.font = '500 46px "Space Grotesk Variable", sans-serif'
      context.textAlign = "center"
      context.textBaseline = "middle"
      context.fillText("42", x + width / 2, y + height / 2 + 3)
    } else if (isWatching) {
      // It never stopped counting.
      context.fillStyle = "#ffe6b0"
      for (const side of [-1, 1]) {
        context.beginPath()
        context.arc(x + width / 2 + side * 13, y + height / 2, 6, 0, TAU)
        context.fill()
      }
    } else if (!isGone) {
      context.strokeStyle = "#6b3e22"
      context.lineWidth = 2
      context.strokeRect(x + 4, y + 4, width - 8, height - 8)
      context.fillStyle = "#b98a4a"
      context.beginPath()
      context.arc(x + width / 2, y + height * 0.66, 5, 0, TAU)
      context.fill()
      context.fillStyle = "#8d8468"
      context.fillRect(x + width / 2 - 22, y + height * 0.28, 44, 13)
    }
  }
  // Moss lies on whatever is flat, and hangs from it.
  for (let i = 0; i < 260; i++) {
    const x = BODY.left - 28 + random() * (BODY.width + 56)
    const y = BODY.top - 30 + random() * 12
    context.fillStyle = ["#4b5324", "#66672c", "#39421f"][i % 3]
    context.beginPath()
    context.ellipse(x, y, 7 + random() * 10, 5 + random() * 5, 0, 0, TAU)
    context.fill()
    context.strokeStyle = context.fillStyle
    context.lineWidth = 1.6
    context.beginPath()
    context.moveTo(x, y)
    context.quadraticCurveTo(x + gaussian(random) * 6, y + 20, x + gaussian(random) * 8, y + random() ** 2 * 130)
    context.stroke()
  }
  context.restore()

  // Roots come down the front and hold the furniture together.
  for (const [start, lean] of [[0.3, -0.1], [0.38, 0.05], [0.47, 0.16]] as const) {
    let x = BODY.left + BODY.width * start
    let y = BODY.top - 20
    let width = 24
    while (y < BODY.top + BODY.height + 70 && width > 2) {
      const nx = x + lean * 34 + gaussian(random) * 13
      const ny = y + 28
      for (const [color, shift, scale] of [["#0c0a10", 0, 1], ["#7a4726", width * 0.28, 0.2]] as const) {
        context.strokeStyle = color
        context.lineWidth = width * scale
        context.beginPath()
        context.moveTo(x + shift, y)
        context.lineTo(nx + shift, ny)
        context.stroke()
      }
      x = clamp(nx, BODY.left, BODY.left + BODY.width)
      y = ny
      width *= 0.95
    }
  }
  return canvas
}
