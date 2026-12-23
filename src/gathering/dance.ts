import { figure42 } from "../shared/figure.ts"
import { ACTS, END, LIGHTS } from "../shared/gathering.ts"
import { clamp, lerp, smoothstep, TAU } from "../shared/math.ts"
import { createRandom } from "../shared/random.ts"

/** Where the lights are, at any moment. Nothing is remembered: whoever arrives late sees the same thing as the others. */
export interface Stage {
  width: number
  height: number
  /** Height taken by the bar of the page. */
  top: number
  isStill: boolean
}

export interface Light {
  x: number
  y: number
  /** From invisible to fully there. */
  presence: number
}

/** Part of the ring that goes by in a millisecond. */
const TURN = 0.0000021
const FLIGHT = 2600
const GATHERING_TIME = 3000

const random = createRandom(42)
const DANCERS = Array.from({ length: LIGHTS }, (_, i) => ({
  from: random() * TAU,
  // They do not come in one after the other around the ring, but from everywhere.
  arrival: ACTS.arrival + ((i * 17) % LIGHTS) * 90 + random() * 60,
  sway: random() * TAU,
  pace: 0.7 + random() * 0.6,
  leaving: random(),
}))

/** One point for each light, one unit high, with the top first as on a screen. */
export const FIGURE = figure42(LIGHTS).map(([x, y]) => [x, -y] as const)

/** Each light goes to the point of the figure that faces its place in the ring, so that few of them cross. */
const SEATING = FIGURE.map(([x, y], point) => ({ point, turn: (Math.atan2(x, -y) + TAU) % TAU })).sort((a, b) => a.turn - b.turn).map(({ point }) => point)

/** Lights that end up next to each other on the same stroke. */
export const BONDS: readonly (readonly [from: number, to: number])[] = FIGURE.slice(1).flatMap(([x, y], i) =>
  Math.hypot(x - FIGURE[i][0], y - FIGURE[i][1]) < 0.3 ? [[SEATING.indexOf(i), SEATING.indexOf(i + 1)] as const] : [],
)

/** A point of the ring, a rectangle with round corners that leaves the middle of the page free. Clockwise from the top. */
export function ringAt({ width, height, top }: Stage, turn: number): { x: number; y: number } {
  const inset = clamp(Math.min(width, height) * 0.05, 20, 46)
  const [left, right, up, down] = [inset, width - inset, top + inset * 0.7, height - inset]
  const [w, h] = [right - left, down - up]
  const radius = Math.min(w, h) * 0.3
  const corner = (radius * TAU) / 4
  const [across, along] = [w - 2 * radius, h - 2 * radius]
  let rest = (((turn % 1) + 1) % 1) * (2 * (across + along) + 4 * corner)
  const round = (x: number, y: number, from: number) => {
    const angle = from + rest / radius
    return { x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) }
  }
  if (rest < across / 2) return { x: width / 2 + rest, y: up }
  rest -= across / 2
  if (rest < corner) return round(right - radius, up + radius, -TAU / 4)
  rest -= corner
  if (rest < along) return { x: right, y: up + radius + rest }
  rest -= along
  if (rest < corner) return round(right - radius, down - radius, 0)
  rest -= corner
  if (rest < across) return { x: right - radius - rest, y: down }
  rest -= across
  if (rest < corner) return round(left + radius, down - radius, TAU / 4)
  rest -= corner
  if (rest < along) return { x: left, y: down - radius - rest }
  rest -= along
  if (rest < corner) return round(left + radius, up + radius, TAU / 2)
  return { x: left + radius + rest - corner, y: up }
}

/** Height of the figure and its middle, in pixels. */
export function figureOf({ width, height, top }: Stage): { size: number; x: number; y: number } {
  const size = Math.min((height - top) * 0.36, width * 0.4)
  return { size, x: width / 2, y: top + (height - top) * 0.4 }
}

function ease(part: number): number {
  const x = clamp(part, 0, 1)
  return x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2
}

export function placeLight(stage: Stage, light: number, at: number): Light {
  const dancer = DANCERS[light]
  const reach = Math.hypot(stage.width, stage.height) / 2
  const turn = stage.isStill ? 0 : at * TURN
  const ring = ringAt(stage, (light + 0.5) / LIGHTS + turn)
  if (!stage.isStill) {
    ring.x += Math.sin((at / 1000) * dancer.pace + dancer.sway) * 5
    ring.y += Math.cos((at / 1000) * dancer.pace * 0.8 + dancer.sway * 2) * 5
  }
  const arriving = (at - dancer.arrival) / (stage.isStill ? 900 : FLIGHT)
  if (arriving < 1) {
    if (arriving <= 0) return { ...ring, presence: 0 }
    if (stage.isStill) return { ...ring, presence: smoothstep(0, 1, arriving) }
    // From far outside, turning a little on the way in.
    const left = (1 - arriving) ** 3
    const angle = dancer.from + left * 0.9
    return { x: ring.x + Math.cos(angle) * reach * 1.5 * left, y: ring.y + Math.sin(angle) * reach * 1.5 * left, presence: smoothstep(0, 0.35, arriving) }
  }
  if (at < ACTS.answer) return { ...ring, presence: 1 }

  const figure = figureOf(stage)
  const [x, y] = FIGURE[SEATING[light]]
  const goal = { x: figure.x + x * figure.size, y: figure.y + y * figure.size }
  const since = at - ACTS.answer - light * 22
  if (at < ACTS.farewell) {
    if (stage.isStill) {
      const part = since / GATHERING_TIME
      return part < 0.5 ? { ...ring, presence: 1 - smoothstep(0.05, 0.45, part) } : { ...goal, presence: smoothstep(0.55, 0.95, part) }
    }
    const part = ease(since / GATHERING_TIME)
    const bend = Math.sin(part * Math.PI) * 0.16 * clamp(stage.width / 1000, 0.3, 1)
    return { x: lerp(ring.x, goal.x, part) - (goal.y - ring.y) * bend, y: lerp(ring.y, goal.y, part) + (goal.x - ring.x) * bend, presence: 1 }
  }

  const gone = clamp((at - ACTS.farewell - dancer.leaving * 1800) / (END - ACTS.farewell - 1800), 0, 1)
  const presence = 1 - smoothstep(0.45, 1, gone)
  if (stage.isStill) return { ...goal, presence }
  const away = gone ** 2
  return {
    x: goal.x + (x * 0.9 + Math.cos(dancer.from) * 0.35) * reach * away,
    y: goal.y - (0.55 + dancer.leaving * 0.5) * reach * away + y * reach * 0.4 * away,
    presence,
  }
}

/** The moment when a light has its second. */
export function secondOf(light: number): number {
  return ACTS.round + light * 1000
}
