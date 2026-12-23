import assert from "node:assert/strict"
import { test } from "node:test"
import { strikeAt } from "../src/experiences/personne-1-resultat/places/battle-storm.ts"
import { ROUND_LENGTH, stormAt } from "../src/experiences/personne-1-resultat/places/round.ts"

const STEP = 1 / 60
const moments = Array.from({ length: ROUND_LENGTH / STEP }, (_, i) => i * STEP)

test("lightning falls when thunder is named", () => {
  for (const word of [17.16, 20.41, 165.12]) assert.ok(strikeAt(word + 0.06).light > 0.6, `nothing at ${word}`)
})

test("lightning only falls while it storms", () => {
  for (const time of moments) if (strikeAt(time).light > 0.05) assert.ok(stormAt(time) > 0.5, `a strike under a clear sky at ${time.toFixed(2)}`)
})

test("it never flashes more than twice in any second", () => {
  const rises: number[] = []
  let [low, isUp] = [0, false]
  for (const time of moments) {
    const { light } = strikeAt(time)
    if (!isUp && light > low + 0.1) (isUp = true), rises.push(time)
    else if (isUp && light < strikeAt(time - STEP).light) (isUp = false), (low = light)
    if (!isUp) low = Math.min(low, light)
  }
  assert.ok(rises.length > 10)
  for (const from of rises) assert.ok(rises.filter((time) => time >= from && time < from + 1).length <= 2, `too many flashes after ${from.toFixed(2)}`)
})
