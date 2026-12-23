import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { MOMENTS } from "../src/shared/moments.ts"
import { createRandom } from "../src/shared/random.ts"

const memory = new Map<string, string>()
let isBlocked = false
const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, value })
define("localStorage", {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem(key: string, value: string) {
    if (isBlocked) throw new Error("full")
    memory.set(key, value)
  },
  removeItem: (key: string) => void memory.delete(key),
})
define("addEventListener", () => {})
const { keeper, STOPS } = await import("../src/shared/keeper.ts")
const { trail } = await import("../src/shared/trail.ts")
const { DRAWERS } = await import("../src/hub/catalog.ts")
const { keyOf } = await import("../src/hub/board.ts")
const { NOTES, pitchOf } = await import("../src/keeper/notes.ts")
const { Dust } = await import("../src/keeper/figures.ts")
const { belongingOf, BOLTS, opensBolts, readLastPage } = await import("../src/keeper/pages.ts")
const { drawPlate, dustOn, GRID, readPlate, writePlate } = await import("../src/keeper/glass.ts")
const { outsideAt, weatherOf } = await import("../src/keeper/outside.ts")
const { seal, unseal } = await import("../src/keeper/seal.ts")

const KEYS = DRAWERS.map(keyOf)
beforeEach(() => memory.clear())

test("every drawer sounds, and none like another", () => {
  assert.deepEqual(Object.keys(NOTES).sort(), [...KEYS].sort())
  assert.equal(new Set(KEYS.map((key) => pitchOf(NOTES[key].step))).size, KEYS.length)
  assert.equal(new Set(KEYS.map((key) => NOTES[key].shape)).size, KEYS.length)
})

test("no figure can be taken for one that matters", () => {
  const side = 24
  const drawings = KEYS.map((key) => {
    const dust = new Dust(3000, createRandom(5))
    for (let i = 0; i < 200; i++) dust.settle(NOTES[key].figure, 1 / 60)
    const cells = new Uint16Array(side * side)
    for (let i = 0; i < dust.grains.length; i += 2) cells[Math.min(side - 1, Math.floor(dust.grains[i] * side)) + side * Math.min(side - 1, Math.floor(dust.grains[i + 1] * side))]++
    return Array.from(cells, (count) => count > 3)
  })
  const matters = new Set(STOPS.map((stop) => belongingOf(stop).drawer))
  drawings.forEach((a, i) => drawings.slice(i + 1).forEach((b, j) => {
    const likeness = a.filter((is, k) => is && b[k]).length / a.filter((is, k) => is || b[k]).length
    const pair = [KEYS[i], KEYS[i + 1 + j]]
    assert.ok(likeness < (pair.some((key) => matters.has(key)) ? 0.55 : 0.75), `${pair}: ${likeness.toFixed(2)}`)
  }))
})

test("each thing sounds like a drawer of its own, and has a page", () => {
  const things = STOPS.map(belongingOf)
  assert.equal(new Set(things.map(({ thing }) => thing)).size, STOPS.length)
  assert.equal(new Set(things.map(({ drawer }) => drawer)).size, STOPS.length)
  for (const { drawer, name, page } of things) {
    assert.ok(KEYS.includes(drawer))
    assert.match(name, /^\p{L}[\p{L} ’]+$/u)
    assert.match(page, /\.$/)
  }
})

/** Every way to put things in a row. */
function* ordersOf<T>(items: readonly T[]): Generator<T[]> {
  if (!items.length) yield []
  for (const [i, item] of items.entries()) for (const rest of ordersOf(items.filter((_, j) => j !== i))) yield [item, ...rest]
}

test("the bolts open to one order out of all, and so does the last page", () => {
  const right = [...ordersOf(STOPS.map((stop) => belongingOf(stop).drawer))].filter(opensBolts)
  assert.equal(right.length, 1)
  assert.ok(!opensBolts(right[0].slice(1)))
  const { page, taken } = readLastPage(right[0])
  for (const line of [...page, taken]) assert.match(line, /^\p{Lu}[\p{L}\p{P}\p{Zs}]+\.$/u)
  assert.throws(() => readLastPage([...right[0]].reverse()))
})

test("five drawers pulled at random do not open anything", () => {
  const random = createRandom(42)
  const things = new Set(STOPS.map((stop) => belongingOf(stop).drawer))
  for (let i = 0; i < 200_000; i++) {
    const pulled = Array.from({ length: BOLTS }, () => KEYS[Math.floor(random() * KEYS.length)])
    if (opensBolts(pulled)) assert.ok(pulled.every((key) => things.has(key)))
  }
})

test("a sealed text only comes back with its key", () => {
  const text = "Où est passé le chat ?"
  assert.equal(unseal(seal(text, "a"), "a"), text)
  assert.notEqual(unseal(seal(text, "a"), "b"), text)
})

/** Share of the glass on which two plates differ, inside a window. */
function difference(a: string, b: string, [left, top, right, bottom] = [0, 0, GRID, GRID]): number {
  const [first, second] = [dustOn(a), dustOn(b)]
  let count = 0
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) count += Number(first[y * GRID + x] !== second[y * GRID + x])
  return count / ((right - left) * (bottom - top))
}

test("any two plates go together, and one alone says nothing", () => {
  const plates = Array.from({ length: 12 }, drawPlate)
  assert.equal(new Set(plates).size, plates.length)
  plates.forEach((plate, i) => {
    const other = plates[(i + 1) % plates.length]
    assert.equal(difference(plate, plate), 0)
    const share = difference(plate, other)
    assert.ok(share > 0.03 && share < 0.08, `${share}`)
    assert.equal(difference(plate, other, [0, 0, 12, GRID]), 0, "nothing on the sides")
  })
  // Where they are not all the same, there is as much dust on each of them as anywhere else.
  const dust = plates.map(dustOn)
  const density = (cells: Uint8Array, isPrivate: boolean) => {
    const chosen = [...cells].filter((_, i) => dust.some((other) => other[i] !== dust[0][i]) === isPrivate)
    return chosen.reduce((sum, cell) => sum + cell, 0) / chosen.length
  }
  for (const cells of dust) assert.ok(Math.abs(density(cells, true) - density(cells, false)) < 0.09)
})

test("the number of a plate survives a telephone call, not a mistake", () => {
  for (let i = 0; i < 200; i++) {
    const plate = drawPlate()
    assert.equal(readPlate(writePlate(plate)), plate)
    assert.equal(readPlate(` ${plate.toLowerCase().replaceAll("0", "o").replaceAll("1", "l")} `), plate)
  }
  const plate = drawPlate()
  const slips = Array.from({ length: 8 }, (_, i) => plate.slice(0, i) + (plate[i] === "7" ? "3" : "7") + plate.slice(i + 1))
  assert.ok(slips.filter((slip) => readPlate(slip)).length <= 2)
  for (const wrong of ["", "abc", "ILOU ILOU", "0".repeat(400), "%%%%%%%%", "é".repeat(8)]) assert.equal(readPlate(wrong), null)
})

test("the moon behind the door is the one of the day", () => {
  const phases: [date: string, phase: number][] = [["2000-01-06T18:14Z", 0], ["2026-08-12T17:37Z", 0], ["2026-12-24T01:28Z", 0.5], ["2027-01-07T20:24Z", 0], ["2027-01-22T12:17Z", 0.5], ["2026-06-21T21:55Z", 0.25]]
  for (const [date, phase] of phases) {
    const off = Math.abs(outsideAt(new Date(date)).phase - phase)
    assert.ok(Math.min(off, 1 - off) < 0.012, `${date}: ${off}`)
  }
})

test("it is dark at midnight, light at noon, and it only snows in winter", () => {
  for (const month of [0, 3, 6, 9]) {
    const at = (hour: number) => weatherOf(outsideAt(new Date(2027, month, 15, hour, 30)))
    assert.ok(at(0).night > 0.9, `midnight of month ${month}`)
    assert.equal(at(12).night, 0, `noon of month ${month}`)
    assert.equal(at(12).snow > 0.5, month === 0)
    for (const { high, low, ground, light } of [at(0), at(7), at(12), at(20)]) for (const value of [high, low, ground, light].flat()) assert.ok(value >= 0 && value <= 1)
  }
})

test("a memory that was damaged is cleaned, and one that is missing is empty", () => {
  const nothing = { found: [], tune: [], plate: null, lentAt: 0, other: null, isBehindKnown: false, since: null }
  assert.deepEqual(keeper.read(), nothing)
  for (const broken of ["{", "null", "[]", "42", JSON.stringify({ found: "all", tune: 3, plate: "<b>", other: 5, since: "yesterday", lentAt: "x", isBehindKnown: 1 })]) {
    memory.set("labs:keeper", broken)
    assert.deepEqual(keeper.read(), nothing, broken)
  }
  memory.set("labs:keeper", JSON.stringify({ found: [STOPS[2], "elsewhere", STOPS[2]], since: "2027-01-02" }))
  assert.deepEqual(keeper.read(), { ...nothing, found: [STOPS[2]], since: "2027-01-02" })
})

test("a thing is only picked up once", () => {
  assert.ok(keeper.find(STOPS[1]))
  assert.ok(!keeper.find(STOPS[1]))
  assert.deepEqual(keeper.read().found, [STOPS[1]])
})

test("without storage, the memory lasts as long as the page", () => {
  isBlocked = true
  assert.ok(keeper.find(STOPS[3]))
  assert.deepEqual(keeper.read().found, [STOPS[3]])
  keeper.forget()
  isBlocked = false
  assert.deepEqual(keeper.read().found, [])
})

test("starting over erases both halves of the hunt", () => {
  keeper.find(STOPS[0])
  keeper.write({ since: "2027-01-02", plate: drawPlate() })
  trail.reset()
  assert.ok(!memory.has("labs:keeper"))
  assert.equal(keeper.read().since, null)
  assert.ok(!trail.finished)
})

test("the feed and the panel know the new moments", async () => {
  const { readFileSync } = await import("node:fs")
  for (const file of ["../server/feed.ts", "../src/regie/names.ts"]) {
    const text = readFileSync(new URL(file, import.meta.url), "utf8")
    for (const moment of MOMENTS.slice(-3)) assert.ok(text.includes(`"${moment}"`), `${moment} in ${file}`)
  }
})
