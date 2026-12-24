import assert from "node:assert/strict"
import { test } from "node:test"
import { facing, Head, MARGIN, turnBetween, Workshop, zealAfter } from "../src/experiences/retournez-vous/gaze.ts"
import { draw, PLACES, SQUARE } from "../src/experiences/retournez-vous/square.ts"

const DT = 1 / 60
const HALF = 36
const near = (actual: number, expected: number, within: number): void => assert.ok(Math.abs(actual - expected) <= within, `${actual} instead of ${expected}`)

/** Leaves time to draw everything around a direction. */
function settle(shop: Workshop, heading: number): number {
  let seconds = 0
  do {
    shop.update(DT, heading, HALF)
    seconds += DT
  } while (!shop.isDone && seconds < 60)
  return seconds
}

test("forty-two things around a stool, and none of them alone in its direction", () => {
  assert.equal(SQUARE.length, 42)
  assert.equal(new Set(SQUARE.map(({ id }) => id)).size, 42)
  for (let heading = 0; heading < 360; heading += 5) {
    const seen = SQUARE.filter(({ at }) => Math.abs(turnBetween(heading, at)) < 20)
    assert.ok(seen.length >= 2, `${seen.length} thing towards ${heading}`)
  }
})

test("the same hand draws the same thing twice", () => {
  for (const index of [0, 6, 25, SQUARE.length + 3]) assert.deepEqual(draw(index), draw(index))
})

test("every stroke has its moment, and they follow each other", () => {
  for (let index = 0; index < PLACES.length; index++) {
    const { strokes, washes } = draw(index)
    assert.ok(strokes.length > 3, `${strokes.length} strokes for ${index}`)
    for (const { from, to, points, widths } of strokes) {
      assert.ok(from >= 0 && to <= 1 && from <= to)
      assert.equal(points.length, widths.length)
      assert.ok(points.flat().every(Number.isFinite) && widths.every((width) => width > 0))
    }
    for (const { from } of washes) assert.ok(from <= 0.8 + 1e-9, "every colour has time to dry")
  }
})

test("what is behind has no drawing at all", () => {
  const shop = new Workshop(PLACES, draw)
  settle(shop, 0)
  for (const [i, { at, spread, isAway }] of PLACES.entries()) {
    if (isAway?.()) continue
    const away = Math.abs(turnBetween(0, at)) - spread
    const { drawing, progress } = shop.works[i]
    if (away < HALF) assert.equal(progress, 1)
    if (away > HALF + MARGIN) assert.equal(drawing, null)
  }
  const dropped: number[] = []
  shop.onDrop = (index) => dropped.push(index)
  const { strokes } = shop
  assert.ok(strokes > 500)
  shop.update(DT, 180, HALF)
  assert.ok(dropped.length > 5)
  assert.ok(shop.strokes < strokes / 2)
})

test("whoever turns slowly never sees anything missing, whoever turns fast reads", () => {
  const seenAt = (speed: number, attempts: number): { worst: number; words: number } => {
    const shop = new Workshop(PLACES, draw)
    shop.zeal = zealAfter(attempts)
    settle(shop, 0)
    let worst = 1
    for (let heading = 0; heading < 184; heading += speed * DT) {
      shop.update(DT, heading, HALF)
      worst = Math.min(worst, shop.worst(heading, HALF * 0.8, SQUARE.length))
    }
    const words = SQUARE.filter(({ at }, i) => Math.abs(turnBetween(184, at)) < HALF && shop.works[i].progress < 0.1).length
    return { worst, words }
  }
  assert.ok(seenAt(80, 0).worst > 0.95, `${seenAt(80, 0).worst}`)
  assert.equal(seenAt(120, 0).words, 0)
  assert.ok(seenAt(700, 1).words >= 4)
  // Hands get tired: in the end, a very ordinary turn is enough.
  assert.ok(seenAt(200, 5).words >= 4)
})

test("strokes are counted as they are made", () => {
  const shop = new Workshop(PLACES, draw)
  let made = 0
  while (!shop.isDone || !made) {
    made += shop.update(DT, 90, HALF)
    assert.equal(shop.strokes, made)
  }
})

test("a half-turn is timed between two images, and the quickest one counts", () => {
  const head = new Head()
  // 600 degrees per second, by hand: 300 ms for half a turn.
  for (let i = 0; i < 40; i++) {
    head.drag(10, 0)
    head.update(DT, true)
  }
  near(head.halfTurn, 300, 0.5)
  head.forget()
  assert.equal(head.halfTurn, Infinity)
  for (let i = 0; i < 17; i++) {
    head.drag(10, 0)
    head.update(DT, true)
  }
  assert.equal(head.halfTurn, Infinity, "170 degrees are not half a turn")
})

test("a head goes on turning by itself, then stops", () => {
  const head = new Head()
  for (let i = 0; i < 8; i++) {
    head.drag(12, 0)
    head.update(DT, true)
  }
  const { heading, speed } = head
  assert.ok(speed > 500)
  for (let i = 0; i < 300; i++) head.update(DT, false)
  assert.ok(head.heading > heading + 100)
  assert.equal(head.speed, 0)
  assert.ok(head.isResting)
})

test("the about-turn button turns by exactly 180 degrees, and is not a record", () => {
  for (const seconds of [0.26, 0]) {
    const head = new Head()
    head.spin(seconds)
    assert.equal(head.isOwn, false)
    for (let i = 0; i < 60; i++) head.update(DT, false)
    near(head.heading, 180, 0.02)
    assert.ok(head.isResting)
  }
})

test("a phone held up points where its back points", () => {
  near(facing(0, 90, 0).heading, 0, 1e-6)
  near(facing(0, 90, 0).pitch, 0, 1e-6)
  // The sensors count the other way round.
  near(turnBetween(facing(270, 90, 0).heading, 90), 0, 1e-6)
  assert.ok(facing(0, 70, 0).pitch < -19, "leaning back, it looks at the ground")
  near(turnBetween(facing(0, 90, 0).heading, facing(0, 90, 25).heading), -25, 1e-6)
})
