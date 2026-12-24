import assert from "node:assert/strict"
import { test } from "node:test"
import { backwards, type Facts, facts, ledgerOf, SHADES } from "../src/experiences/retournez-vous/facts.ts"
import { CLOSED, Head, MARGIN, turnBetween, Workshop } from "../src/experiences/retournez-vous/gaze.ts"
import { ledgesOf, snowOn } from "../src/experiences/retournez-vous/snow.ts"
import { draw, indexOf, noteOf, PLACES, SQUARE, thingAt } from "../src/experiences/retournez-vous/square.ts"

const DT = 1 / 60
const HALF = 36
const bakery = indexOf("bakery")

function settle(shop: Workshop, others: Parameters<Workshop["update"]>[3] = []): void {
  for (let i = 0; i < 3600 && (i < 2 || !shop.isDone); i++) shop.update(DT, 0, HALF, others)
}

test("whoever looks somewhere else makes the world draw a second time", () => {
  const shop = new Workshop(PLACES, draw)
  settle(shop)
  const alone = shop.strokes
  assert.equal(shop.works[bakery].drawing, null)
  settle(shop, [{ heading: 180, half: 34, margin: 6 }])
  assert.equal(shop.works[bakery].progress, 1)
  assert.ok(shop.strokes > alone * 1.6)
  // What is behind the visitor is counted apart from what is in front.
  assert.ok(shop.strokesIn(180, 34) > 300)
  settle(shop)
  assert.equal(shop.works[bakery].drawing, null)
})

test("a mirror only has drawn what fits inside", () => {
  const shop = new Workshop(PLACES, draw)
  settle(shop, [{ heading: 180, half: 15, margin: 5 }])
  for (const [i, { at, spread }] of PLACES.entries()) {
    const [front, back] = [0, 180].map((heading) => Math.abs(turnBetween(heading, at)) - spread)
    if (front > HALF + MARGIN && back > 20) assert.equal(shop.works[i].drawing, null, `place ${i}`)
    if (back < 15 && !PLACES[i].isAway?.()) assert.equal(shop.works[i].progress, 1, `place ${i}`)
  }
})

test("nothing is left of the square once the eyes are closed", () => {
  const shop = new Workshop(PLACES, draw)
  settle(shop)
  shop.update(DT, 0, CLOSED)
  assert.equal(shop.strokes, 0)
  assert.ok(shop.works.every(({ drawing }) => drawing === null))
})

test("a door has the colour somebody said, on the drawing and in the words", () => {
  const before = JSON.stringify(draw(bakery))
  for (const shade of SHADES) {
    facts.door = shade
    assert.ok(draw(bakery).washes.some(({ color }) => color === shade.tint))
    assert.match(noteOf(SQUARE[bakery])![0], new RegExp(shade.name[0]))
    assert.match(noteOf(SQUARE[bakery])![1], new RegExp(shade.name[1]))
  }
  facts.door = null
  assert.equal(JSON.stringify(draw(bakery)), before)
})

test("whoever goes by can only be seen while they are there", () => {
  const index = indexOf("passer")
  assert.equal(thingAt(index)?.id, "passer")
  assert.equal(SQUARE[index], undefined, "nobody counts them among the things")
  const shop = new Workshop(PLACES, draw)
  settle(shop)
  assert.equal(shop.works[index].drawing, null)
  facts.hasPasser = true
  settle(shop)
  assert.equal(shop.works[index].progress, 1)
  facts.hasPasser = false
  shop.update(DT, 0, HALF)
  assert.equal(shop.works[index].drawing, null)
})

test("snow settles on what is flat or sloping, never on a wall", () => {
  const house: [number, number][] = [[0, 0], [4, 0], [4, 3], [2, 5], [0, 3]]
  for (const outline of [house, [...house].reverse()]) {
    const ledges = ledgesOf(outline)
    assert.equal(ledges.length, 1)
    assert.deepEqual(ledges[0], [[0, 3], [2, 5], [4, 3]])
  }
  const bare = draw(indexOf("bakery"))
  const snowy = snowOn(bare, 5, 0.018)
  assert.ok(snowy.strokes.length > bare.strokes.length)
  const top = (strokes: typeof bare.strokes): number => Math.max(...strokes.flatMap(({ points }) => points.map(([, y]) => y)))
  assert.ok(top(snowy.strokes) < top(bare.strokes) + 0.6, "a few centimetres, not a mountain")
  for (const { from, to, points, widths } of snowy.strokes) {
    assert.ok(from <= to && to <= 1 && points.length === widths.length)
    assert.ok(widths.every((width) => width >= 0) && points.flat().every(Number.isFinite))
  }
})

test("every drawing survives a night of snow", () => {
  facts.hasSnow = true
  for (let index = 0; index < PLACES.length; index++) {
    const { strokes } = draw(index)
    assert.ok(strokes.length > 0)
    for (const { points, widths } of strokes) assert.ok(points.length === widths.length && points.flat().every(Number.isFinite))
  }
  facts.hasSnow = false
})

test("the ledger only holds what has really been asked for", () => {
  const nothing: Facts = { door: null, hasPasser: false, hasSnow: false, reflected: null }
  assert.equal(ledgerOf(nothing).length, 0)
  const all = ledgerOf({ ...nothing, door: SHADES[1], hasSnow: true, reflected: ["cinéma", "cinema"] })
  assert.equal(all.length, 8)
  assert.ok(all.some(([line]) => line.includes("bleue")))
  assert.ok(all.every((line) => line.every((text) => text.length > 0 && text.length < 46)))
})

test("a mirror turns words round, accents included", () => {
  assert.equal(backwards("cinéma"), "aménic")
  assert.equal(backwards("cine\u0301ma"), "aménic")
})

test("a head turns towards something by the shortest way", () => {
  const head = new Head()
  head.heading = 350
  head.turnTo(10, 1)
  for (let i = 0; i < 120; i++) head.update(DT, false)
  assert.ok(Math.abs(head.heading - 370) < 0.05, `${head.heading}`)
  assert.equal(head.isOwn, false)
  head.turnTo(0, 0)
  assert.ok(Math.abs(turnBetween(head.heading, 0)) < 1e-9)
})
