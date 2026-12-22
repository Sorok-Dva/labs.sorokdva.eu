import assert from "node:assert/strict"
import { test } from "node:test"
import { Loyalty, School, STEP } from "../src/experiences/drone-swarm/school.ts"

const averageBelief = (informed: number, seed: number) => {
  const school = new School(700, 1100, 720, seed)
  for (let k = 0; k < informed; k++) school.loyalty[(k * 97 + 13) % 699] = Loyalty.Visitor
  school.target.x = 900
  school.target.y = 500
  for (let i = 0; i < 14 / STEP; i++) school.step()
  return school.belief.reduce((sum, belief) => sum + belief, 0) / school.count
}

test("one fish convinces nobody, a small group convinces the school", () => {
  const seeds = [1, 2, 3]
  const alone = seeds.reduce((sum, seed) => sum + averageBelief(1, seed), 0) / seeds.length
  const together = seeds.reduce((sum, seed) => sum + averageBelief(25, seed), 0) / seeds.length
  assert.ok(alone < 0.3, `alone: ${alone}`)
  assert.ok(together > 0.6, `together: ${together}`)
})

test("fish stay in the water", () => {
  const school = new School(300, 900, 600, 5)
  for (let i = 0; i < 20 / STEP; i++) school.step()
  for (let i = 0; i < school.count; i++) {
    assert.ok(Number.isFinite(school.x[i]) && school.x[i] > -60 && school.x[i] < 960)
    assert.ok(Number.isFinite(school.y[i]) && school.y[i] > -60 && school.y[i] < 660)
  }
})
