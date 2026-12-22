import assert from "node:assert/strict"
import { test } from "node:test"
import { figure42 } from "../src/experiences/foret-procedurale/figure.ts"
import { APPOINTMENTS, Patience } from "../src/experiences/foret-procedurale/patience.ts"
import { occasionOn } from "../src/shared/occasions.ts"

const start = Date.UTC(2026, 11, 22, 12)
const at = (seconds: number) => start + seconds * 1000

test("keeps each appointment once, in order", () => {
  const patience = new Patience(start)
  const reached: string[] = []
  for (let second = 0; second <= 42 * 60 + 5; second++) {
    const event = patience.check(at(second))
    if (event) reached.push(`${event}@${second}`)
  }
  assert.deepEqual(reached, ["seconds@42", "minutes@2520"])
})

test("a gesture starts the wait again", () => {
  const patience = new Patience(start)
  patience.gesture(at(41))
  assert.equal(patience.check(at(42)), null)
  assert.equal(patience.check(at(83)), "seconds")
})

test("a clock set forty-two years ahead is believed at once, whatever the leap years", () => {
  for (let year = 2026; year < 2034; year++) {
    for (const month of [0, 2, 11]) {
      const now = new Date(year, month, 15, 12).getTime()
      const patience = new Patience(now)
      assert.equal(patience.check(new Date(year + 42, month, 15, 12).getTime()), "years")
      assert.equal(new Patience(now).check(new Date(year + 41, month, 15, 12).getTime()), "hours")
    }
  }
})

test("coming back before having left is a paradox, a clock correction is not", () => {
  const patience = new Patience(start)
  assert.equal(patience.check(at(-20)), null)
  assert.equal(patience.check(at(-86400)), "paradox")
  assert.equal(patience.check(at(-86400)), null)
})

test("only long absences are remembered from one visit to the next", () => {
  assert.equal(new Patience(at(3600), start).check(at(3600)), null)
  assert.equal(new Patience(at(APPOINTMENTS[2].after), start).check(at(APPOINTMENTS[2].after)), "hours")
  assert.equal(new Patience(start, at(86400)).check(start), "paradox")
})

test("knows the days that matter", () => {
  assert.equal(occasionOn(new Date(2040, 6, 10, 0, 1)), "birthday")
  assert.equal(occasionOn(new Date(2040, 6, 11)), null)
  assert.equal(occasionOn(new Date(2041, 6, 10)), null)
  assert.equal(occasionOn(new Date(2042, 1, 4)), "four-two-forty-two")
  assert.equal(occasionOn(new Date(2042, 11, 31, 23, 59)), "year-forty-two")
  assert.equal(occasionOn(new Date(2043, 0, 1)), null)
})

test("the figure uses every point and stays in its box", () => {
  for (const count of [42, 90]) {
    const points = figure42(count)
    assert.equal(points.length, count)
    for (const [x, y] of points) assert.ok(Math.abs(x) <= 1 && Math.abs(y) <= 0.51)
  }
})
