import assert from "node:assert/strict"
import { test } from "node:test"
import { BODIES, sightSpeed, TRUE_SCALE } from "../src/experiences/ecran-moteur/atlas.ts"
import { AGE, courseTo, drift, growthAt, LIGHT_YEAR, limitOf, sizeAt, timeToReach } from "../src/experiences/ecran-moteur/expansion.ts"
import { MOMENTS, type MomentId, type Pause, Rewind } from "../src/experiences/ecran-moteur/rewind.ts"
import { type DeviceId, DEVICES, fullAcceleration, LANDMARKS, LIGHT_SPEED, sizeOf, timeToCover } from "../src/experiences/ecran-moteur/thrust.ts"
import { type Stop, Voyage, YEAR } from "../src/experiences/ecran-moteur/voyage.ts"
import { formatAge, formatDistance, formatSpan } from "../src/experiences/ecran-moteur/words.ts"
import { Track } from "../src/experiences/ecran-moteur/world/track.ts"

const DEVICE_IDS = Object.keys(DEVICES) as DeviceId[]

test("knows the age of the universe, and how much it has grown", () => {
  assert.ok(Math.abs(AGE / YEAR / 1e9 - 13.8) < 0.05, `${AGE / YEAR / 1e9} billion years`)
  assert.ok(Math.abs(sizeAt(AGE) - 1) < 1e-9)
  // The furthest galaxy seen, at a redshift of 14.44, is from 280 million years after the beginning.
  assert.ok(Math.abs(1 / sizeAt(2.8e8 * YEAR) - 15.44) < 0.6, `${1 / sizeAt(2.8e8 * YEAR)}`)
  assert.ok(growthAt(AGE / 2) > growthAt(AGE))
})

test("a push never goes faster than light, and starts like in the school books", () => {
  const acceleration = fullAcceleration("laptop")
  const early = drift({ distance: 0, speed: 0, elapsed: 0 }, acceleration, 1000 * YEAR)
  assert.ok(Math.abs(early.distance / ((acceleration * (1000 * YEAR) ** 2) / 2) - 1) < 1e-3)
  let course = early
  for (let i = 0; i < 200; i++) course = drift(course, acceleration, 1e9 * YEAR)
  assert.ok(course.speed > 0 && course.speed < LIGHT_SPEED)
})

test("every device ends up reaching the cosmic web, but none goes to the end of what can be seen", () => {
  for (const id of DEVICE_IDS) {
    const acceleration = fullAcceleration(id)
    const limit = limitOf(acceleration)
    assert.ok(limit > sizeOf("web") * 1.5 && limit < 16e9 * LIGHT_YEAR, `${id}: ${limit / LIGHT_YEAR} light-years`)
    assert.equal(timeToReach(limit * 1.1, { distance: 0, speed: 0, elapsed: 0 }, acceleration), Infinity)
    const { distance, elapsed } = courseTo(sizeOf("web"), acceleration)
    assert.equal(distance, sizeOf("web"))
    assert.ok(Math.abs(timeToReach(sizeOf("web"), { distance: 0, speed: 0, elapsed: 0 }, acceleration) / elapsed - 1) < 0.02)
  }
})

test("everything met outside is in the order of the way, and passed at a safe distance", () => {
  LANDMARKS.slice(1).forEach(({ id, size }, i) => assert.ok(size > LANDMARKS[i].size, id))
  assert.ok(sizeOf("ant") > TRUE_SCALE && sizeOf("sand") < TRUE_SCALE, "true sizes start with the ant")
  for (const { id, at, radius, aside } of BODIES) {
    assert.ok(aside > radius * 1.5, id)
    assert.equal(at, sizeOf(id))
    assert.ok(sightSpeed(at) < aside, `${id} is passed slowly enough to be seen`)
    assert.ok(sightSpeed(at / 2) > sightSpeed(at), `${id} is approached quickly`)
  }
})

test("holding the button goes all the way to the web, every device, without skipping anything", () => {
  for (const id of DEVICE_IDS) {
    const voyage = new Voyage()
    const stops: Stop[] = []
    const crossed: string[] = []
    let frames = 0
    let distance = 0
    while (!stops.includes("web") && frames < 60 * 420) {
      const step = voyage.advance(1 / 60, fullAcceleration(id), true)
      if (step.crossed) crossed.push(step.crossed.id)
      if (step.stop) stops.push(step.stop)
      assert.ok(voyage.distance >= distance && voyage.speed < LIGHT_SPEED && Number.isFinite(voyage.elapsed))
      distance = voyage.distance
      frames++
    }
    assert.deepEqual(stops, ["year", "moon", "sun", "star", "galaxy", "web"], id)
    assert.deepEqual(crossed, LANDMARKS.map((landmark) => landmark.id), id)
    assert.ok(frames > 60 * 100 && frames < 60 * 300, `${id}: ${frames / 60} seconds`)
  }
})

test("time goes by in slow motion next to something small, and in real time once the button is up", () => {
  const voyage = new Voyage()
  const acceleration = fullAcceleration("laptop")
  Object.assign(voyage, courseTo(sizeOf("voyager") * 0.9, acceleration))
  while (voyage.distance < sizeOf("voyager")) voyage.advance(1 / 60, acceleration, true)
  assert.ok(voyage.rate > 0 && voyage.rate < 0.7, `${voyage.rate}`)
  for (let i = 0; i < 180; i++) voyage.advance(1 / 60, acceleration, false)
  assert.equal(voyage.rate, 1)
})

test("millions of years or not, the same time is told before a place and spent on the way to it", () => {
  const voyage = new Voyage()
  const acceleration = fullAcceleration("laptop")
  Object.assign(voyage, courseTo(sizeOf("andromeda"), acceleration))
  const told = voyage.elapsed + voyage.timeTo(sizeOf("web"), acceleration)
  assert.ok(Math.abs(told / courseTo(sizeOf("web"), acceleration).elapsed - 1) < 0.02)
  Object.assign(voyage, courseTo(sizeOf("moon") / 2, acceleration))
  assert.ok(Math.abs((voyage.elapsed + voyage.timeTo(sizeOf("moon"), acceleration)) / timeToCover(sizeOf("moon"), acceleration) - 1) < 1e-9)
})

test("looking further and further goes back to the beginning, with two pauses", () => {
  const rewind = new Rewind()
  assert.ok(Math.abs(rewind.age / AGE - 1) < 1e-9)
  const [reached, pauses]: [MomentId[], Pause[]] = [[], []]
  let age = rewind.age
  let frames = 0
  while (rewind.next && frames < 60 * 120) {
    const step = rewind.advance(1 / 60, true)
    if (step.reached) reached.push(step.reached)
    if (step.pause) pauses.push(step.pause)
    assert.ok(rewind.age <= age * (1 + 1e-9))
    age = rewind.age
    frames++
  }
  assert.deepEqual(reached, MOMENTS.map(({ id }) => id))
  assert.deepEqual(pauses, ["glow", "beginning"])
  assert.equal(rewind.age, 0)
  assert.ok(frames > 60 * 30 && frames < 60 * 75, `${frames / 60} seconds`)
  assert.deepEqual(rewind.advance(1, true), { reached: null, pause: null }, "there is nothing before")
  const still = new Rewind()
  still.advance(1 / 60, false)
  assert.equal(still.position, 0, "the eye stays where it is without the button")
})

test("a track goes through its values without going past them", () => {
  const track = new Track(["height"], [[0, 1], [1, 3], [2, 3], [3, 0]])
  for (const [at, height] of [[-1, 1], [0, 1], [1, 3], [2, 3], [3, 0], [9, 0]]) assert.ok(Math.abs(track.read(at).height - height) < 1e-9, `${at}`)
  for (let at = 0; at <= 3; at += 0.01) {
    const { height } = track.read(at)
    assert.ok(height > -1e-9 && height < 3 + 1e-9, `${at}: ${height}`)
    assert.ok(Math.abs(track.read(at + 0.01).height - height) < 0.08, "no jolt")
  }
  const wide = new Track(["far"], [[0, 1], [1, 1e6]], 1)
  assert.ok(Math.abs(wide.read(1).far / 1e6 - 1) < 1e-9)
  assert.ok(wide.read(0.5).far < 5e3, "halfway in orders of magnitude")
})

test("says every length, span and age with a unit made for it", () => {
  for (const { id, size } of LANDMARKS) assert.doesNotMatch(formatDistance(size), /e\+|NaN|undefined|Infinity/, id)
  for (let exponent = 0; exponent < 18; exponent++) assert.doesNotMatch(formatSpan(10 ** exponent), /e\+|NaN|undefined/)
  for (const { id, age } of MOMENTS) assert.doesNotMatch(formatAge(Math.max(1e-43, age)), /e-|NaN|undefined/, id)
  assert.match(formatAge(1e-43), /10⁻⁴³/)
  assert.equal(formatDistance(1.996e-3), "2,00\u00a0millimètres", "the word goes with the figure that is read")
})
