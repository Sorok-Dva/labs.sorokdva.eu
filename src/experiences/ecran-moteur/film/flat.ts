import { DRAWERS, EXPERIENCES, GRID } from "../../../hub/catalog.ts"
import { formatNumber, t } from "../../../shared/i18n.ts"
import { smoothstep } from "../../../shared/math.ts"
import type { DeviceId } from "../thrust.ts"
import type { Film } from "./film.ts"
import { homecoming } from "./homeward.ts"
import type { Chapter } from "./reel.ts"

interface Sheet {
  /** Colours from the top to the bottom. */
  sky: readonly string[]
  /** Something round: where, how large, and its colour. In shares of the picture. */
  orb?: readonly [x: number, y: number, size: number, color: string]
  /** Where the ground begins, and its colour. */
  ground?: readonly [y: number, color: string]
  stars?: true
}

const NIGHT = ["#000000", "#020309"]
/** One colour, one light: what is left of each picture when there is no depth. */
const SHEETS: Record<Chapter, Sheet> = {
  hush: { sky: ["#000000", "#000000"] },
  birth: { sky: ["#5a4690", "#a48fd6", "#5a4690"] },
  nuclei: { sky: ["#0d1c46", "#33589c", "#0d1c46"] },
  glow: { sky: ["#3a1604", "#c4843a", "#3a1604"] },
  stars: { sky: NIGHT, stars: true, orb: [0.68, 0.4, 0.018, "#cfe0ff"] },
  galaxies: { sky: NIGHT, stars: true, orb: [0.62, 0.42, 0.09, "#ffe3b4"] },
  sun: { sky: ["#0a0504", "#2a120a", "#0a0504"], stars: true, orb: [0.62, 0.42, 0.06, "#ffe9c2"] },
  moon: { sky: NIGHT, stars: true, orb: [0.62, 0.45, 0.24, "#d8551c"] },
  sea: { sky: ["#10141f", "#4a5268"], ground: [0.6, "#141a26"], orb: [0.7, 0.26, 0.055, "#f4ecdf"] },
  cells: { sky: ["#0a4a4a", "#02181c"], orb: [0.62, 0.45, 0.15, "#4fb7a0"] },
  oxygen: { sky: ["#3d6cc0", "#cfe0ea"], ground: [0.6, "#1c4a66"], orb: [0.7, 0.26, 0.03, "#fff6e0"] },
  ice: { sky: NIGHT, stars: true, orb: [0.62, 0.45, 0.24, "#dcebf6"] },
  cambrian: { sky: ["#6fc0b8", "#0c4a5c", "#052630"], ground: [0.84, "#1d4a48"] },
  land: { sky: ["#1f3a3a", "#a99a6a"], ground: [0.66, "#1c1d12"], orb: [0.36, 0.52, 0.035, "#ffe9b8"] },
  dinosaurs: { sky: ["#1c1233", "#7a3148", "#e08a3c"], ground: [0.68, "#1a0c08"], orb: [0.62, 0.62, 0.09, "#ffdf9a"] },
  flash: { sky: ["#c9ccd2", "#ffffff"], ground: [0.68, "#0a0807"], orb: [0.42, 0.68, 0.14, "#fff4dc"] },
  blast: { sky: ["#241210", "#5a2c1a"], ground: [0.74, "#120907"] },
  fire: { sky: ["#2a120a", "#b4511a", "#ffb04a"], ground: [0.84, "#160a06"] },
  shroud: { sky: NIGHT, stars: true, orb: [0.62, 0.45, 0.24, "#4a2c1e"] },
  crater: { sky: ["#1c100c", "#3a2218"], orb: [0.62, 0.5, 0.2, "#8a5a3c"] },
  scar: { sky: ["#0c2f55", "#0c2f55"], ground: [0.52, "#24401c"], orb: [0.62, 0.52, 0.16, "#3c6a52"] },
  mammals: { sky: ["#1d222b", "#565c66"], ground: [0.8, "#0c0b0a"], orb: [0.64, 0.4, 0.13, "#dcd4c6"] },
  hands: { sky: ["#170a04", "#6b3413", "#2a1206"], orb: [0.32, 0.86, 0.10, "#ff9a3c"] },
  cities: { sky: NIGHT, stars: true, orb: [0.62, 0.45, 0.24, "#0c1a33"] },
  home: { sky: ["#070a18", "#181c30"], ground: [0.66, "#1b1c24"] },
}

function paintSheet(context: CanvasRenderingContext2D, width: number, height: number, { sky, orb, ground, stars }: Sheet): void {
  const air = context.createLinearGradient(0, 0, 0, height * (ground?.[0] ?? 1))
  sky.forEach((color, i) => air.addColorStop(i / (sky.length - 1), color))
  context.fillStyle = air
  context.fillRect(0, 0, width, height)
  if (stars) {
    context.fillStyle = "#c9d4ea"
    for (let i = 1; i < 90; i++) context.fillRect((i * 0.618034 * width) % width, (i * 0.7548777 * height) % height, 1 + (i % 3) * 0.4, 1 + (i % 3) * 0.4)
  }
  if (orb) {
    const [x, y, share, color] = orb
    const [middle, level, size] = [x * width, y * height, share * Math.min(width, height)]
    const glow = context.createRadialGradient(middle, level, size * 0.8, middle, level, size * 2.4)
    glow.addColorStop(0, `${color}66`)
    glow.addColorStop(1, `${color}00`)
    for (const [fill, wide] of [[glow, 2.4], [color, 1]] as const) {
      context.fillStyle = fill
      context.beginPath()
      context.arc(middle, level, size * wide, 0, Math.PI * 2)
      context.fill()
    }
  }
  if (ground) {
    context.fillStyle = ground[1]
    context.fillRect(0, ground[0] * height, width, height)
  }
}

type Frame = readonly [x: number, y: number, wide: number, high: number]

/** The furniture seen from the front, in a frame of its own shape or not: it stands in the middle. */
function paintCabinet(context: CanvasRenderingContext2D, [x, y, wide, high]: Frame): void {
  const cell = Math.min(wide / (GRID.columns + 0.9), high / (GRID.rows + 1.5))
  const [left, top] = [x + (wide - GRID.columns * cell) / 2, y + (high - (GRID.rows + 0.3) * cell) / 2]
  const box = (color: string, column: number, row: number, w: number, h: number) => {
    context.fillStyle = color
    context.fillRect(left + column * cell, top + row * cell, w * cell, h * cell)
  }
  box("#2c130b", 0.1, GRID.rows + 0.2, 0.3, 0.6)
  box("#2c130b", GRID.columns - 0.4, GRID.rows + 0.2, 0.3, 0.6)
  box("#43200f", -0.2, -0.2, GRID.columns + 0.4, GRID.rows + 0.45)
  box("#5c2f18", -0.42, -0.42, GRID.columns + 0.84, 0.26)
  context.textAlign = "center"
  context.textBaseline = "middle"
  for (const { x: column, y: row, w, h, label, experience } of DRAWERS) {
    const isOpen = experience?.id === "ecran-moteur"
    box(isOpen ? "#12090a" : "#6f3c20", column + 0.03, row + 0.03, w - 0.06, h - 0.06)
    if (isOpen) {
      const [middle, level] = [left + (column + w / 2) * cell, top + (row + h / 2) * cell]
      const light = context.createRadialGradient(middle, level, 0, middle, level, cell * 1.1)
      light.addColorStop(0, "#ffffff")
      light.addColorStop(0.25, `${experience!.color}cc`)
      light.addColorStop(1, `${experience!.color}00`)
      context.fillStyle = light
      context.fillRect(left + (column + 0.03) * cell, top + (row + 0.03) * cell, (w - 0.06) * cell, (h - 0.06) * cell)
      continue
    }
    box("#80492a", column + 0.1, row + 0.1, w - 0.2, h - 0.2)
    const paper = Math.min(w - 0.34, 1.35)
    box("#efe4cb", column + (w - paper) / 2, row + h / 2 - 0.2, paper, 0.26)
    context.fillStyle = "#4a3524"
    context.font = `400 ${cell * 0.135}px 'Space Grotesk Variable', sans-serif`
    context.fillText(label, left + (column + w / 2) * cell, top + (row + h / 2 - 0.065) * cell, (paper - 0.08) * cell)
    context.fillStyle = "#e0ac52"
    context.beginPath()
    context.arc(left + (column + w / 2) * cell, top + (row + h / 2 + 0.23) * cell, cell * 0.065, 0, Math.PI * 2)
    context.fill()
  }
}

/** A drawing of the front page of the Labs, with as many people in the drawer as there are. */
function paintLab(context: CanvasRenderingContext2D, [x, y, wide, high]: Frame, inside: number, spoken: number): void {
  const before = context.globalAlpha
  const isBeside = wide > high
  const unit = isBeside ? Math.min(wide / 1440, high / 860) : wide / 390
  context.save()
  context.beginPath()
  context.rect(x, y, wide, high)
  context.clip()
  context.fillStyle = "#04060d"
  context.fillRect(x, y, wide, high)
  // On a phone it goes down once the words are gone: others take their place, above.
  const lower = isBeside ? 0 : (1 - spoken) * high * 0.17
  const [sun, level] = isBeside ? [x + wide * 0.95, y + high * 0.3] : [x + wide * 0.82, y + high * 0.16 + lower]
  const glow = context.createRadialGradient(sun, level, 0, sun, level, high * 0.45)
  glow.addColorStop(0, "#ffb765")
  glow.addColorStop(0.32, "#ef8a45")
  glow.addColorStop(0.36, "#5a2c1266")
  glow.addColorStop(1, "#04060d00")
  context.fillStyle = glow
  context.fillRect(x, y, wide, high)
  paintCabinet(context, isBeside ? [x + wide * 0.47, y + high * 0.08, wide * 0.5, high * 0.86] : [x + wide * 0.06, y + high * 0.08 + lower, wide * 0.88, high * 0.5])

  context.globalAlpha = before * spoken
  context.textAlign = "left"
  const left = x + (isBeside ? 72 : 20) * unit
  const put = (text: string, size: number, color: string, at: number, line: number, weight = 300) => {
    context.font = `${weight} ${size * unit}px 'Space Grotesk Variable', sans-serif`
    context.fillStyle = color
    context.fillText(text, at, line)
    return context.measureText(text).width
  }
  put("[42]", 13, "#ffc978", left, y + 30 * unit, 700)
  let line = isBeside ? y + high * 0.2 : y + high * 0.62
  for (const part of isBeside ? t("Cabinet de|curiosités|numériques", "Cabinet of|digital|curiosities").split("|") : t("Cabinet de curiosités|numériques", "Cabinet of digital|curiosities").split("|")) put(part, isBeside ? 56 : 32, "#f3f1e9", left, (line += (isBeside ? 57 : 34) * unit) - 28 * unit)
  line += 34 * unit
  // On a phone there is only room for a few, and one of them is this one.
  const own = EXPERIENCES.findIndex(({ id }) => id === "ecran-moteur")
  const shown = isBeside ? EXPERIENCES : EXPERIENCES.slice(Math.max(0, own - 2), own + 1)
  for (const { id, title, color } of shown) {
    context.fillStyle = color
    context.beginPath()
    context.arc(left + 4 * unit, line, (id === "ecran-moteur" ? 6 : 3) * unit, 0, Math.PI * 2)
    context.fill()
    const long = put(title, 20, id === "ecran-moteur" ? color : "#f3f1e9", left + 30 * unit, line)
    if (id === "ecran-moteur") put(t(`${formatNumber(inside)} à l’intérieur`, `${formatNumber(inside)} inside`), 14, color, left + (isBeside ? 42 * unit + long : 30 * unit), isBeside ? line + unit : (line += 22 * unit), 400)
    line += 35 * unit
  }
  context.restore()
}

/** The film for browsers without 3D: its colours, its light, and all of its words. `inside` is how many are in the drawer of this page. */
export function paintFlat(context: CanvasRenderingContext2D, { reel, rested }: Film, width: number, height: number, device: DeviceId, inside: number): void {
  const { chapter, melting } = reel
  context.setTransform(1, 0, 0, 1, 0, 0)
  if (melting) paintSheet(context, width, height, SHEETS[melting.from])
  context.globalAlpha = melting?.share ?? 1
  paintSheet(context, width, height, SHEETS[chapter])
  if (chapter === "home") {
    const { light, dive } = homecoming(reel, true)
    const spoken = 1 - smoothstep(0, 0.9, rested)
    const shape = device === "phone" ? 0.48 : device === "tablet" ? 0.75 : 1.6
    const wide = Math.min(height * 0.24 * shape, width * 0.58)
    const high = wide / shape
    const [x, y] = [width * 0.66 - wide / 2, height * 0.7 - high]
    context.fillStyle = "#08090c"
    context.fillRect(x - 5, y - 5, wide + 10, high + 10)
    context.globalAlpha = light
    // From the device to the whole of the screen, in the dark between two pictures.
    paintLab(context, dive < 1 ? [x, y, wide, high] : [0, 0, width, height], inside, spoken)
  }
  context.globalAlpha = 1
}
