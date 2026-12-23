import type { DeviceId } from "../thrust.ts"
import type { Chapter, Reel } from "./reel.ts"
import { homecoming } from "./homeward.ts"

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

/** The film for browsers without 3D: its colours, its light, and all of its words. */
export function paintFlat(context: CanvasRenderingContext2D, reel: Reel, width: number, height: number, device: DeviceId): void {
  const { chapter, melting } = reel
  if (melting) paintSheet(context, width, height, SHEETS[melting.from])
  context.globalAlpha = melting?.share ?? 1
  paintSheet(context, width, height, SHEETS[chapter])
  if (chapter === "home") {
    const { light } = homecoming(reel, true)
    const high = height * 0.24
    const wide = high * (device === "phone" ? 0.48 : device === "tablet" ? 0.75 : 1.6)
    const [x, y] = [width * 0.66 - wide / 2, height * 0.7 - high]
    context.fillStyle = "#08090c"
    context.fillRect(x - 5, y - 5, wide + 10, high + 10)
    context.globalAlpha = light
    context.shadowColor = "#ffffff"
    context.shadowBlur = 60
    context.fillStyle = "#ffffff"
    context.fillRect(x, y, wide, high)
    context.shadowBlur = 0
  }
  context.globalAlpha = 1
}
