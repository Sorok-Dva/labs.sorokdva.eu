import assert from "node:assert/strict"
import { test } from "node:test"
import { LAST, Life, SECONDS, SLICES } from "../src/experiences/un-peu-plus-tot/life.ts"
import { NUMBERS, Thread } from "../src/experiences/un-peu-plus-tot/thread.ts"

/** Depth of one second in the block. */
const THICKNESS = 0.15

function lead(path: (second: number) => { x: number; y: number }): Life {
  const life = new Life(3, { width: 1.6, height: 1 })
  while (!life.isOver) life.live(path(life.second))
  return life
}
/** Somebody who shakes the pointer from one side to the other. */
const shake = (second: number): { x: number; y: number } => ({ x: Math.floor(second * 4) % 2 ? 1.2 : -1.2, y: Math.floor(second * 3) % 2 ? 0.6 : -0.6 })
const wander = (second: number): { x: number; y: number } => ({ x: Math.sin(second * 0.9) * 0.9, y: Math.sin(second * 1.3) * 0.6 })

type Way = [number, number, number]
const angle = (a: Way, b: Way): number => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI

/** From each circle to the next one: how much the thread bends, and how far it leans from the line between both. */
function follow(circles: Float32Array): { bend: number; lean: number }[] {
  return Array.from({ length: circles.length / NUMBERS - 1 }, (_, i) => {
    const [a, b] = [circles.subarray(i * NUMBERS, (i + 1) * NUMBERS), circles.subarray((i + 1) * NUMBERS, (i + 2) * NUMBERS)]
    const [here, there] = [[...a.subarray(4)] as Way, [...b.subarray(4)] as Way]
    const step = [b[0] - a[0], b[1] - a[1], (b[2] - a[2]) * THICKNESS]
    const length = Math.hypot(...step)
    return { bend: angle(here, there), lean: length < 1e-3 ? 0 : angle(here, step.map((value) => value / length) as Way) }
  })
}

test("a thread never breaks, even when it is shaken", () => {
  const life = lead(shake)
  for (const who of ["you", "blue"] as const) {
    const circles = new Thread(life.tracks[who]).circles(LAST + 1, THICKNESS)
    assert.ok(circles.every(Number.isFinite))
    for (const { bend, lean } of follow(circles)) {
      assert.ok(bend < 40, `${who} bends by ${bend.toFixed(0)} degrees at once`)
      // Circles that slide sideways instead of following each other: that is how the pile came apart.
      assert.ok(lean < 40, `${who} leans by ${lean.toFixed(0)} degrees`)
    }
    for (let i = 6; i < circles.length; i += NUMBERS) assert.ok(circles[i] > 0, "time only goes one way")
  }
})

test("a calm gesture stays where it was, and so do the first moment and the last one", () => {
  const life = lead(wander)
  const { you } = life.tracks
  const thread = new Thread(you)
  for (let slice = 0; slice <= LAST; slice++) {
    const [there, here] = [you.at(slice / SLICES), thread.at(slice / SLICES)]
    assert.ok(Math.hypot(there.x - here.x, there.y - here.y) < 0.02, `moved at ${(slice / SLICES).toFixed(1)}`)
  }
  for (const second of [0, SECONDS]) {
    const [there, here] = [you.at(second), thread.at(second)]
    assert.ok(Math.hypot(there.x - here.x, there.y - here.y, there.r - here.r) < 1e-5)
  }
})

test("the little blue one starts and stops with its thread", () => {
  const { tracks, end } = lead(wander)
  const circles = new Thread(tracks.blue).circles(LAST + 1, THICKNESS)
  const last = circles.at(-5)!
  assert.ok(circles[2] > 0.5 && Math.abs(last - end) < 0.1, `from ${circles[2]} to ${last}, instead of ${end}`)
})
