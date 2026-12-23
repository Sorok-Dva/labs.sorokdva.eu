import { TAU } from "../../shared/math.ts"
import { createRandom } from "../../shared/random.ts"
import type { LandmarkId } from "./thrust.ts"

/**
 * Each painter draws a thing that is crossed from x = 0 to x = 1, along y = 0.
 * The line width is given in the same unit, and so is `reach`, how far the picture goes above and below.
 */
type Painter = (context: CanvasRenderingContext2D, line: number, reach: number) => void

function trace(context: CanvasRenderingContext2D, count: number, at: (i: number) => [number, number], isClosed = true): void {
  context.beginPath()
  for (let i = 0; i <= count; i++) {
    const [x, y] = at(i)
    if (i) context.lineTo(x, y)
    else context.moveTo(x, y)
  }
  if (isClosed) context.closePath()
}

const paintAtom: Painter = (context, line) => {
  context.beginPath()
  context.arc(0, -0.5, 0.48, 0, TAU)
  context.setLineDash([line * 2.5, line * 3])
  context.stroke()
  context.setLineDash([])
  context.beginPath()
  context.arc(0, -0.5, 0.05, 0, TAU)
  context.fill()
}

/** One turn of the helix is 1.7 times as long as the strand is wide. */
const paintDna: Painter = (context, _line, reach) => {
  const half = Math.min(reach, 2.6)
  const strand = (y: number, shift: number) => 0.5 + Math.sin((y / 1.7) * TAU + shift) * 0.5
  const shifts = [Math.PI * 0.1, Math.PI * 0.9]
  const rungs = Math.round(half * 12)
  for (let i = 0; i < rungs; i++) {
    const y = ((i + 0.5) / rungs) * 2 * half - half
    context.beginPath()
    context.moveTo(strand(y, shifts[0]), y)
    context.lineTo(strand(y, shifts[1]), y)
    context.stroke()
  }
  context.save()
  context.lineWidth *= 3
  for (const shift of shifts) {
    trace(context, 90, (i) => [strand((i / 45 - 1) * half, shift), (i / 45 - 1) * half], false)
    context.stroke()
  }
  context.restore()
}

const paintVirus: Painter = (context) => {
  context.beginPath()
  context.arc(0, -0.5, 0.34, 0, TAU)
  context.stroke()
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * TAU
    context.beginPath()
    context.moveTo(Math.cos(angle) * 0.34, -0.5 + Math.sin(angle) * 0.34)
    context.lineTo(Math.cos(angle) * 0.44, -0.5 + Math.sin(angle) * 0.44)
    context.stroke()
    context.beginPath()
    context.arc(Math.cos(angle) * 0.465, -0.5 + Math.sin(angle) * 0.465, 0.034, 0, TAU)
    context.fill()
  }
}

const paintBacterium: Painter = (context) => {
  context.beginPath()
  context.roundRect(-0.5, -0.42, 1, 0.38, 0.19)
  context.stroke()
  for (const [y, reach] of [[-0.3, 0.5], [-0.22, 0.62], [-0.14, 0.46]]) {
    trace(context, 24, (i) => [0.5 + (i / 24) * reach, y + Math.sin((i / 24) * TAU * 1.6) * 0.035], false)
    context.stroke()
  }
}

const paintHair: Painter = (context, _line, reach) => {
  const half = Math.min(reach, 2.6)
  for (const x of [0, 1]) {
    context.beginPath()
    context.moveTo(x, -half)
    context.lineTo(x, half)
    context.stroke()
  }
  // Scales, like tiles on a roof.
  for (let i = Math.floor(-half / 0.42); i * 0.42 < half; i++) {
    const y = i * 0.42
    context.beginPath()
    context.moveTo(0, y)
    context.quadraticCurveTo(0.5, y - 0.26 - (Math.abs(i) % 3) * 0.07, 1, y + 0.05)
    context.stroke()
  }
}

const paintSandGrain: Painter = (context) => {
  const random = createRandom(4)
  const radii = Array.from({ length: 9 }, () => 0.4 + random() * 0.1)
  const at = (i: number): [number, number] => [Math.cos((i / 9) * TAU) * radii[i % 9], -0.42 + Math.sin((i / 9) * TAU) * radii[i % 9] * 0.9]
  trace(context, 9, at)
  context.stroke()
  context.beginPath()
  context.moveTo(...at(7))
  context.lineTo(0.05, -0.5)
  context.lineTo(...at(4))
  context.moveTo(0.05, -0.5)
  context.lineTo(...at(1))
  context.stroke()
}

const paintAnt: Painter = (context) => {
  for (const [x, y, rx, ry] of [[-0.29, -0.2, 0.2, 0.12], [0.03, -0.19, 0.12, 0.06], [0.26, -0.22, 0.1, 0.085]]) {
    context.beginPath()
    context.ellipse(x, y, rx, ry, 0, 0, TAU)
    context.stroke()
  }
  for (const [hip, knee, foot] of [[-0.04, -0.2, -0.27], [0.03, 0.02, 0], [0.09, 0.2, 0.27]]) {
    context.beginPath()
    context.moveTo(hip, -0.17)
    context.lineTo(knee, -0.32)
    context.lineTo(foot, 0)
    context.stroke()
  }
  context.beginPath()
  context.moveTo(0.33, -0.27)
  context.lineTo(0.41, -0.37)
  context.lineTo(0.5, -0.3)
  context.stroke()
}

/** A guitar is close to a metre long. */
const paintGuitar: Painter = (context) => {
  trace(context, 60, (i) => {
    const u = i / 60
    const angle = u * TAU
    const x = Math.cos(angle)
    const waist = 0.19 - 0.05 * Math.exp(-((x - 0.15) ** 2) / 0.05) - 0.035 * Math.max(0, x)
    return [-0.25 + x * 0.25, -0.2 + Math.sin(angle) * waist]
  })
  context.stroke()
  context.beginPath()
  context.arc(-0.17, -0.2, 0.05, 0, TAU)
  context.stroke()
  context.strokeRect(-0.02, -0.222, 0.4, 0.044)
  context.beginPath()
  context.moveTo(0.38, -0.23)
  context.lineTo(0.5, -0.245)
  context.lineTo(0.5, -0.155)
  context.lineTo(0.38, -0.17)
  context.stroke()
}

/** Moves a drawing made around x = 0, whose middle is at this height, onto the way. */
const standing = (painter: Painter, middle: number): Painter => (context, line, reach) => {
  context.save()
  context.translate(0.5, -middle)
  painter(context, line, reach)
  context.restore()
}

/** One euro: the ring, the disc and its figure. */
const paintCoin: Painter = (context) => {
  for (const radius of [0.5, 0.36]) {
    context.beginPath()
    context.arc(0.5, 0, radius, 0, TAU)
    context.stroke()
  }
  trace(context, 4, (i) => ([[0.4, -0.1], [0.5, -0.2], [0.5, 0.2], [0.42, 0.2], [0.58, 0.2]] as [number, number][])[i], false)
  context.stroke()
}

/** Twelve metres long and three metres high. */
const paintBus: Painter = (context) => {
  context.beginPath()
  context.roundRect(0, -0.135, 1, 0.235, 0.03)
  context.stroke()
  for (let i = 0; i < 6; i++) context.strokeRect(0.035 + i * 0.135, -0.105, 0.115, 0.09)
  context.strokeRect(0.86, -0.105, 0.09, 0.2)
  for (const x of [0.2, 0.74]) {
    context.beginPath()
    context.arc(x, 0.1, 0.04, 0, TAU)
    context.save()
    context.fillStyle = context.strokeStyle
    context.fill()
    context.restore()
  }
}

/** Lying on the way, feet first. Half its width at each height, from the ground to the top. */
const TOWER: [number, number][] = [[0, 0.19], [0.06, 0.155], [0.17, 0.107], [0.25, 0.077], [0.35, 0.056], [0.5, 0.034], [0.68, 0.021], [0.84, 0.014], [0.9, 0.012], [0.92, 0.004], [1, 0.002]]
const paintTower: Painter = (context) => {
  const half = (x: number) => {
    const i = Math.max(1, TOWER.findIndex(([at]) => at >= x))
    const [[x0, y0], [x1, y1]] = [TOWER[i - 1], TOWER[i]]
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
  }
  for (const side of [-1, 1]) {
    trace(context, TOWER.length - 1, (i) => [TOWER[i][0], TOWER[i][1] * side], false)
    context.stroke()
    // The inside of the feet, up to the second floor.
    trace(context, 8, (i) => [(i / 8) * 0.35, side * half((i / 8) * 0.35) * (0.62 - (i / 8) * 0.5)], false)
    context.stroke()
  }
  // The arch between the feet, then the three floors.
  context.beginPath()
  context.ellipse(0, 0, 0.12, 0.115, 0, -Math.PI / 2, Math.PI / 2)
  context.stroke()
  for (const x of [0.17, 0.35, 0.84]) context.strokeRect(x - 0.008, -half(x) * 1.18, 0.016, half(x) * 2.36)
  for (let i = 0; i < 26; i++) {
    const [from, to] = [0.36 + i * 0.018, 0.36 + (i + 1) * 0.018]
    const side = i % 2 ? 1 : -1
    context.beginPath()
    context.moveTo(from, half(from) * side)
    context.lineTo(to, -half(to) * side)
    context.stroke()
  }
}

/** Same as `trace`, for coasts and rivers: goes past the points without corners. */
function traceSmooth(context: CanvasRenderingContext2D, points: [number, number][], isClosed: boolean): void {
  const middle = (i: number): [number, number] => {
    const [a, b] = [points[i % points.length], points[(i + 1) % points.length]]
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  }
  context.beginPath()
  context.moveTo(...(isClosed ? middle(points.length - 1) : points[0]))
  for (let i = 0; i < points.length - Number(!isClosed); i++) context.quadraticCurveTo(...points[i], ...middle(i))
  if (!isClosed) context.lineTo(...points[points.length - 1])
  context.stroke()
}

/** Draws places from their longitudes and latitudes, the first one being crossed from west to east. */
function traceMap(context: CanvasRenderingContext2D, points: readonly [number, number][], [west, east]: [number, number], middle: number, isClosed = true): void {
  const scale = 1 / (east - west)
  const squeeze = Math.cos((middle * Math.PI) / 180)
  traceSmooth(context, points.map(([x, y]) => [(x - west) * scale, ((middle - y) * scale) / squeeze]), isClosed)
}

const PARIS: [number, number][] = [[2.253, 48.846], [2.252, 48.855], [2.27, 48.866], [2.279, 48.878], [2.294, 48.89], [2.32, 48.901], [2.355, 48.902], [2.385, 48.902], [2.398, 48.889], [2.402, 48.879], [2.411, 48.876], [2.415, 48.855], [2.416, 48.834], [2.4, 48.83], [2.389, 48.825], [2.364, 48.816], [2.344, 48.816], [2.332, 48.818], [2.3, 48.825], [2.278, 48.832], [2.267, 48.835]]
const SEINE: [number, number][] = [[2.394, 48.826], [2.375, 48.838], [2.361, 48.849], [2.348, 48.856], [2.33, 48.86], [2.313, 48.864], [2.299, 48.864], [2.289, 48.858], [2.279, 48.849], [2.266, 48.838]]
const paintParis: Painter = (context) => {
  traceMap(context, PARIS, [2.252, 2.416], 48.859)
  context.save()
  context.lineWidth *= 2.4
  traceMap(context, SEINE, [2.252, 2.416], 48.859, false)
  context.restore()
}

const FRANCE: [number, number][] = [[2.5, 51.05], [1.85, 50.95], [1.6, 50.7], [1.55, 50.2], [1.1, 49.93], [0.1, 49.5], [-0.25, 49.3], [-1.1, 49.35], [-1.27, 49.69], [-1.94, 49.72], [-1.6, 49.2], [-1.5, 48.64], [-2, 48.65], [-3.1, 48.87], [-4, 48.72], [-4.77, 48.4], [-4.3, 48.3], [-4.72, 48.04], [-4.35, 47.8], [-3.4, 47.7], [-2.75, 47.5], [-2.2, 47.25], [-2, 46.9], [-1.6, 46.4], [-1.15, 46.15], [-1.1, 45.6], [-1.25, 44.7], [-1.5, 43.6], [-1.78, 43.37], [-0.7, 42.9], [0.7, 42.7], [1.7, 42.5], [3.15, 42.43], [3.05, 43], [3.9, 43.5], [4.8, 43.35], [5.35, 43.25], [6.1, 43.05], [6.7, 43.25], [7.5, 43.78], [7, 44.25], [6.9, 45.1], [7.05, 45.9], [6.8, 46.4], [6.1, 46.2], [6.1, 46.6], [7, 47.45], [7.6, 47.6], [7.55, 48.1], [8.2, 48.97], [6.7, 49.17], [5.8, 49.55], [4.85, 50.1], [4.1, 50.3], [3.1, 50.78]]
const CORSICA: [number, number][] = [[9.4, 43], [9.55, 42.1], [9.2, 41.4], [8.6, 41.9], [8.6, 42.4], [9.3, 42.7]]
const paintFrance: Painter = (context) => {
  traceMap(context, FRANCE, [-4.77, 8.2], 46.7)
  traceMap(context, CORSICA, [-4.77, 8.2], 46.7)
}

const AFRICA: [number, number][] = [[-6, 35.8], [3, 36.9], [10, 37], [11, 33.5], [20, 31], [25, 31.7], [32, 31], [34, 27.5], [37, 21], [43, 12], [51, 11.8], [46, 3], [40, -4], [40, -15], [35, -20], [32.5, -28], [26, -34], [18.5, -34.2], [12, -17], [13.5, -9], [9, -1], [9.5, 4], [4, 6.3], [-8, 4.5], [-13, 9], [-17.5, 14.7], [-16.5, 21], [-10, 29.5]]
const EURASIA: [number, number][] = [[-9, 37], [-9, 43], [-1.5, 43.5], [-4.7, 48.4], [3, 51], [8, 54], [10.5, 57.5], [11, 55], [20, 54.5], [24, 59], [30, 60], [22, 61], [24, 65.5], [18, 62], [16, 56.5], [11, 59], [6, 58], [5.5, 62], [14, 67.5], [25, 71], [40, 67], [60, 69], [78, 72], [82, 60], [84, 45], [84, 28], [80, 15], [77, 8], [72, 20], [62, 25], [56, 26.5], [59, 22], [52, 16], [43.5, 12.7], [38.5, 21], [35, 28], [34.5, 31.5], [36, 36.5], [28, 36.5], [26, 40], [23, 37.5], [19.5, 41], [13, 45.5], [18.5, 40], [16, 38.5], [10, 44], [3, 42.5], [0, 38.7], [-5.5, 36]]
const MADAGASCAR: [number, number][] = [[49, -12.5], [50, -16], [47, -25], [43.5, -22], [44.5, -16]]
const RADIANS = Math.PI / 180

/** Seen from above the Sahara. */
const paintEarth: Painter = (context) => {
  context.beginPath()
  context.arc(0.5, 0, 0.5, 0, TAU)
  context.stroke()
  const [longitude, latitude] = [18 * RADIANS, 14 * RADIANS]
  for (const coast of [AFRICA, EURASIA, MADAGASCAR]) {
    const points = coast.map(([lon, lat]): [number, number] => {
      const [east, north] = [lon * RADIANS - longitude, lat * RADIANS]
      const y = Math.cos(latitude) * Math.sin(north) - Math.sin(latitude) * Math.cos(north) * Math.cos(east)
      return [0.5 + 0.5 * Math.cos(north) * Math.sin(east), -0.5 * y]
    })
    traceSmooth(context, points, true)
  }
}

function paintBall(context: CanvasRenderingContext2D, x: number, radius: number, y = 0): void {
  context.beginPath()
  context.arc(x, y, radius, 0, TAU)
  context.save()
  context.fillStyle = context.strokeStyle
  context.fill()
  context.restore()
}

/** The Earth, the Moon and the way between them, all at the same scale. */
const paintMoon: Painter = (context, _line, reach) => {
  const arc = Math.min(0.9, reach * 0.8)
  paintBall(context, 0, 0.0331 / 2)
  paintBall(context, 1, 0.00904 / 2)
  context.setLineDash([0.004, 0.012])
  trace(context, 60, (i) => [Math.cos((i / 60 - 0.5) * arc), Math.sin((i / 60 - 0.5) * arc)], false)
  context.stroke()
  context.setLineDash([])
}

/** The Sun at its size. At this scale the Earth would not be seen: only the orbit of the Moon is. */
const paintSun: Painter = (context, line) => {
  paintBall(context, 1, Math.max(0.0093 / 2, line))
  context.beginPath()
  context.arc(0, 0, 0.00257, 0, TAU)
  context.stroke()
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * TAU
    context.beginPath()
    context.moveTo(1 + Math.cos(angle) * 0.018, Math.sin(angle) * 0.018)
    context.lineTo(1 + Math.cos(angle) * 0.03, Math.sin(angle) * 0.03)
    context.stroke()
  }
}

/** Something at the end of a long way: `radius` is a share of the way, never too small to be seen. */
const paintWorld = (radius: number, rings = 0): Painter => (context, line) => {
  const wide = Math.max(radius, line * 7)
  context.save()
  context.setLineDash([line * 2, line * 5])
  trace(context, 1, (i) => [i, 0], false)
  context.stroke()
  context.restore()
  paintBall(context, 1, wide)
  if (!rings) return
  context.beginPath()
  context.ellipse(1, 0, wide * rings, wide * rings * 0.3, -0.35, 0, TAU)
  context.stroke()
}

/** A crowd of dots around the end of the way. */
const paintSwarm = (seed: number, count: number, wide: number, high: number): Painter => (context, line) => {
  const random = createRandom(seed)
  for (let i = 0; i < count; i++) {
    const [angle, far] = [random() * TAU, Math.sqrt(random())]
    paintBall(context, 1 + Math.cos(angle) * far * wide, line * (0.8 + random() * 2.2), Math.sin(angle) * far * high)
  }
}

const paintSpiral = (x: number, radius: number): Painter => (context) => {
  for (const turn of [0, Math.PI]) {
    trace(context, 70, (i) => {
      const [far, angle] = [(i / 70) * radius, Math.log(i / 70 + 0.05) * 3 + turn]
      return [x + Math.cos(angle) * far, Math.sin(angle) * far * 0.42]
    }, false)
    context.stroke()
  }
  paintBall(context, x, radius * 0.07)
}

/** Threads that meet in knots, as galaxies do. */
const paintWeb: Painter = (context, line, reach) => {
  const random = createRandom(7)
  const knots = Array.from({ length: 46 }, (): [number, number] => [random() * 1.4 - 0.2, (random() - 0.5) * 2 * Math.min(reach, 0.5)])
  knots.forEach(([x, y], i) => {
    paintBall(context, x, line * 2, y)
    const near = knots.slice(i + 1).sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y)).slice(0, 2)
    for (const [toX, toY] of near) {
      trace(context, 1, (step) => (step ? [toX, toY] : [x, y]), false)
      context.stroke()
    }
  })
}

export const PAINTERS: Record<LandmarkId, Painter> = {
  atom: standing(paintAtom, -0.5),
  dna: paintDna,
  virus: standing(paintVirus, -0.5),
  bacterium: standing(paintBacterium, -0.23),
  hair: paintHair,
  sand: standing(paintSandGrain, -0.42),
  ant: standing(paintAnt, -0.18),
  coin: paintCoin,
  guitar: standing(paintGuitar, -0.2),
  bus: paintBus,
  tower: paintTower,
  paris: paintParis,
  france: paintFrance,
  earth: paintEarth,
  moon: paintMoon,
  sun: paintSun,
  venus: paintWorld(0.00015),
  mercury: paintWorld(0.00003),
  mars: paintWorld(0.00001),
  asteroids: paintSwarm(27, 60, 0.12, 0.34),
  jupiter: paintWorld(0.02),
  saturn: paintWorld(0.016, 2.2),
  uranus: paintWorld(0.011),
  neptune: paintWorld(0.011),
  kuiper: paintSwarm(44, 90, 0.16, 0.38),
  voyager: paintWorld(0.000001),
  star: paintWorld(0.008),
  nebula: paintSwarm(16, 130, 0.09, 0.09),
  galaxy: paintSpiral(0.5, 0.5),
  andromeda: paintSpiral(1, 0.044),
  group: paintSwarm(54, 40, 0.5, 0.3),
  virgo: paintSwarm(87, 120, 0.13, 0.13),
  laniakea: paintWeb,
  web: paintWeb,
}
