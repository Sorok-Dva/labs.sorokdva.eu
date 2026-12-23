import assert from "node:assert/strict"
import { test } from "node:test"
import { Car, lowestSpeed, readDrive, simulateFollowers, wouldPress } from "../src/experiences/bouchon-fantome/follow.ts"
import { type DeviceId, DEVICES, fullAcceleration, lastCrossed, lightPower, luminance, nextToCross, screenArea, sizeOf, thrustOf, timeToCover } from "../src/experiences/ecran-moteur/thrust.ts"
import { type Stop, Voyage, YEAR } from "../src/experiences/ecran-moteur/voyage.ts"
import { measurePassage, straighten } from "../src/experiences/le-detour/path.ts"
import { comeHome, hasCounted } from "../src/experiences/les-echasses/walk.ts"
import { CRUISE, type Drive, isPlausible, leadDrive, LINE_LENGTH, SAMPLES, SPACING } from "../src/shared/road.ts"

test("tells a path that goes over a thing from one that goes around it", () => {
  const center = { x: 0, y: 0 }
  assert.deepEqual(measurePassage([{ x: -100, y: 0 }, { x: 100, y: 0 }], center, 10), { isOver: true, room: 0 })
  const around = measurePassage([{ x: -100, y: 0 }, { x: -30, y: 30 }, { x: 30, y: 30 }, { x: 100, y: 0 }], center, 10)
  assert.equal(around.isOver, false)
  assert.equal(around.room, 1, "one width of the thing between its edge and the path")
  assert.equal(measurePassage([], center, 10).room, 0)
})

test("lays every path the same way round", () => {
  const start = { x: 300, y: 50 }
  const finish = { x: 100, y: 50 }
  for (const side of [-1, 1]) {
    const laid = straighten([start, { x: 200, y: 50 + side * 40 }, finish], start, finish)
    assert.deepEqual(laid.map(({ x, y }) => [Math.round(x * 10) / 10 + 0, Math.round(y * 10) / 10 + 0]), [[-1, 0], [0, 0.4], [1, 0]])
  }
})

test("the same number of steps misses the nest once the legs have changed", () => {
  assert.equal(comeHome(20, 20, "normal").gap, 0)
  assert.equal(comeHome(20, 20, "stilts").gap, 9)
  assert.equal(comeHome(20, 20, "stumps").gap, -8)
  assert.ok(hasCounted(comeHome(20, 21, "stilts")))
  assert.ok(!hasCounted(comeHome(20, 13, "stilts")))
})

test("a phone pushed by its own light needs hours for one metre", () => {
  const { diagonal, ratio, nits } = DEVICES.phone
  const area = screenArea(diagonal, ratio)
  assert.ok(area > 0.0085 && area < 0.0105, `${area} square metres`)
  const force = thrustOf(lightPower(nits, area))
  assert.ok(force > 5e-11 && force < 5e-10, `${force} newtons`)
  const hours = timeToCover(1, fullAcceleration("phone")) / 3600
  assert.ok(hours > 5 && hours < 30, `${hours} hours`)
  assert.equal(timeToCover(1, 0), Infinity)
  assert.equal(timeToCover(10, 0, 2), 5)
  assert.equal(luminance(0), 0)
  assert.equal(luminance(1), 1)
  assert.ok(Math.abs(luminance(0.5) - 0.214) < 0.001)
  assert.equal(lastCrossed(0), null)
  assert.equal(lastCrossed(1e-7)?.id, "virus")
  assert.equal(nextToCross(1e-7)?.id, "bacterium")
  assert.equal(nextToCross(sizeOf("sun"))?.id, "mars", "the way goes on after the Sun")
  assert.equal(nextToCross(sizeOf("web")), null)
})

test("whatever the device, a year of light goes from one town to another, and the Moon is a lifetime away", () => {
  for (const id of Object.keys(DEVICES) as DeviceId[]) {
    const kilometres = (fullAcceleration(id) * YEAR ** 2) / 2 / 1000
    assert.ok(kilometres > 100 && kilometres < 500, `${id}: ${kilometres} km`)
    const years = timeToCover(sizeOf("moon"), fullAcceleration(id)) / YEAR
    assert.ok(years > 25 && years < 60, `${id}: ${years} years`)
  }
})

test("holding the button leads to the Moon in about a minute, and stays exact on the way", () => {
  const voyage = new Voyage()
  const acceleration = fullAcceleration("phone")
  const stops: Stop[] = []
  const crossed: string[] = []
  let frames = 0
  while (!stops.includes("moon") && frames < 60 * 120) {
    const step = voyage.advance(1 / 60, acceleration, true)
    if (step.crossed) crossed.push(step.crossed.id)
    if (step.stop) stops.push(step.stop)
    // Same place as if the whole way had been computed at once.
    if (step.stop === "year") {
      assert.equal(voyage.elapsed, YEAR)
      assert.ok(Math.abs(voyage.distance / ((acceleration * YEAR ** 2) / 2) - 1) < 1e-9)
    }
    frames++
  }
  assert.deepEqual(stops, ["year", "moon"])
  assert.equal(new Set(crossed).size, crossed.length)
  assert.equal(crossed.at(-1), "moon")
  assert.ok(frames > 40 * 60 && frames < 80 * 60, `${frames / 60} seconds`)
  assert.ok(Math.abs(voyage.elapsed / timeToCover(sizeOf("moon"), acceleration) - 1) < 1e-9)
})

test("once the light is off, nothing pushes and nothing brakes", () => {
  const voyage = new Voyage()
  for (let i = 0; i < 600; i++) voyage.advance(1 / 60, fullAcceleration("phone"), false)
  const { speed, distance } = voyage
  for (let i = 0; i < 600; i++) voyage.advance(1 / 60, 0, false)
  assert.equal(voyage.speed, speed)
  assert.ok(Math.abs(voyage.distance - distance - speed * 10) < speed * 1e-6)
})

test("reads a recorded drive without jolts", () => {
  const lead = leadDrive()
  assert.equal(lead.length, SAMPLES)
  for (const time of [0, 0.3, 11.1, 45]) {
    const { position, speed } = readDrive(lead, time)
    assert.ok(Math.abs(position - CRUISE * time) < 0.1)
    assert.ok(Math.abs(speed - CRUISE) < 0.25)
  }
})

/** Drives like a visitor would, a little late on everything. */
function drive(place: number, ahead: Drive, wanted: number): Drive {
  const car = new Car(-(place + 1) * SPACING)
  const samples = [Math.round(car.position * 10)]
  const intents: boolean[] = []
  for (let step = 1; step <= (SAMPLES - 1) * 30; step++) {
    const front = readDrive(ahead, step / 60)
    intents.push(wouldPress(car, front, wanted))
    car.update(1 / 60, intents[Math.max(0, step - 22)], front)
    if (step % 30 === 0) samples.push(Math.round(car.position * 10))
  }
  return samples
}

test("the drive of a visitor is accepted, an impossible one is not", () => {
  const lead = leadDrive()
  const samples = drive(0, lead, 14)
  const accepts = (candidate: unknown, place = 0): boolean => isPlausible(candidate, place, lead)
  assert.ok(accepts(samples))
  assert.ok(!accepts(samples, 1), "wrong place in the line")
  assert.ok(!accepts(samples.slice(1)))
  assert.ok(!accepts(samples.with(10, samples[10] + 200)), "a jump")
  assert.ok(!accepts(samples.with(10, samples[9] - 1)), "driving backwards")
  assert.ok(!accepts(samples.map((position, i) => position + i * 3)), "through the car in front")
  assert.ok(!accepts(samples.map(() => samples[0])), "never left")
  assert.ok(!accepts(samples.with(3, 1.5)))
  assert.ok(!accepts("no"))
})

test("a small slowdown grows from car to car, and a steady car makes no jam", () => {
  const calm = simulateFollowers(leadDrive(), 12)
  assert.ok(lowestSpeed(calm[11]) > 47, `${lowestSpeed(calm[11])} km/h behind a steady car`)
  const visitor = drive(0, leadDrive(), 14)
  const behind = simulateFollowers(visitor, 14)
  const slowest = [visitor, ...behind].map((samples) => Math.round(lowestSpeed(samples)))
  assert.ok(slowest[14] < Math.max(...slowest.slice(1)) - 5, slowest.join(" "))
})

test("nobody loses the car in front, and the jam takes a few drivers to appear", () => {
  const line: Drive[] = []
  for (let place = 0; place < LINE_LENGTH; place++) {
    const ahead = line[place - 1] ?? leadDrive()
    const samples = drive(place, ahead, 12 + ((place * 5) % 8))
    assert.ok(isPlausible(samples, place, ahead), `driver ${place + 1}`)
    line.push(samples)
  }
  const slowest = line.map((samples) => Math.round(lowestSpeed(samples)))
  assert.ok(slowest[0] > 25, slowest.join(" "))
  assert.ok(Math.min(...slowest) < 3, slowest.join(" "))
})
