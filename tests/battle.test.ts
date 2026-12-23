import assert from "node:assert/strict"
import { test } from "node:test"
import { breathAt, glanceAt, RAISES, reactionOf, swingAt } from "../src/experiences/personne-1-resultat/places/battle-acting.ts"
import { beatAt, flashAt, gather, GUESTS, moodAt } from "../src/experiences/personne-1-resultat/places/battle-crowd.ts"
import { Hall, visualAt } from "../src/experiences/personne-1-resultat/places/battle-hall.ts"
import { FRAMES, KEYS, Tape, unroll } from "../src/experiences/personne-1-resultat/places/battle-tape.ts"

const STEP = FRAMES / KEYS

/** A tape of a few keys, where nothing moves but the hips, that go one unit further at each key. */
function createTape(keys: number, shots: [number, string][]): Tape {
  const parts: ArrayBufferView[] = []
  let size = 0
  const put = (part: Int16Array | Uint8Array): [number, number] => {
    const range: [number, number] = [size, part.length]
    parts.push(part)
    size += part.byteLength + (part.byteLength % 2)
    return range
  }
  const header = {
    keys, mouths: keys * STEP, bones: ["hips"], shots,
    turns: put(new Int16Array(keys * 3)),
    root: put(Int16Array.from({ length: keys * 3 }, (_, i) => (i < keys && i > 0 ? 4000 : 0))),
    feet: put(new Int16Array(keys * 8)),
    eye: put(new Int16Array(keys * 6)),
    hand: put(new Uint8Array(keys * 2)),
    mouth: put(new Uint8Array(keys * STEP * 4)),
  }
  const text = new TextEncoder().encode(JSON.stringify(header))
  const length = Math.ceil(text.length / 4) * 4
  const bytes = new Uint8Array(4 + length + size).fill(32, 4, 4 + length)
  new DataView(bytes.buffer).setUint32(0, length, true)
  bytes.set(text, 4)
  let at = 4 + length
  for (const part of parts) {
    bytes.set(new Uint8Array(part.buffer, part.byteOffset, part.byteLength), at)
    at += part.byteLength + (part.byteLength % 2)
  }
  return new Tape(bytes.buffer)
}

test("reads back what was written as differences, one column after the other", () => {
  assert.deepEqual([...unroll(Int16Array.from([5, 1, 1, -3, 0, 2]), 3)], [5, 6, 7, -3, -3, -1])
})

test("never mixes the poses of two shots", () => {
  const cut = 10
  const tape = createTape(12, [[0, "F"], [cut, "P"]])
  for (let frame = 0; frame < 24; frame += 0.25) {
    const { shot, before, after } = tape.locate(frame / FRAMES)
    assert.equal(shot, frame < cut ? 0 : 1)
    for (const key of [before, after]) assert.ok(shot ? key * STEP >= cut : key * STEP < cut, `image ${frame}, clé ${key}`)
  }
})

test("stays on the tape before the beginning and after the end", () => {
  const tape = createTape(6, [[0, "F"]])
  assert.equal(tape.locate(-3).before, 0)
  assert.equal(tape.locate(1000).after, 5)
})

test("follows the beat of the round", () => {
  const minute = beatAt(61) - beatAt(1)
  assert.ok(Math.abs(minute - 146) < 0.5, `${minute} temps`)
})

test("changes the picture of the screen at the same moments as the video", () => {
  assert.deepEqual([0, 12, 30, 65, 75, 90].map(visualAt), [0, 1, 2, 0, 1, 2])
})

test("goes dark once everything has been said", () => {
  assert.equal(Hall.presence(200), 1)
  assert.equal(Hall.presence(213), 0)
})

test("keeps the moods and the flashes within bounds", () => {
  for (let time = 0; time < 214; time += 0.5) {
    for (const [name, value] of Object.entries(moodAt(time))) assert.ok(value >= 0 && value <= 1, `${name} à ${time} s`)
    assert.ok(flashAt(time) >= 0 && flashAt(time) <= 1)
  }
})

test("makes him look at everybody, one jump at a time", () => {
  for (const isClose of [false, true]) {
    const seen = new Set<string>()
    let last = glanceAt(0, isClose)
    for (let time = 0; time < 214; time += 1 / 30) {
      const glance = glanceAt(time, isClose)
      seen.add(glance.to)
      assert.ok(glance.amount >= 0 && glance.amount <= 1)
      assert.ok(glance.index === last.index || (glance.index === last.index + 1 && glance.from === last.to), `${time} s`)
      last = glance
    }
    assert.deepEqual([...seen].sort(), ["crowd", "iren", "lens"])
  }
})

test("keeps his breath and the faces of the first rows within bounds", () => {
  for (let time = 0; time < 214; time += 0.25) {
    assert.ok(breathAt(time) >= 0 && breathAt(time) <= 1)
    for (const seed of [0.03, 0.31, 0.62, 0.97]) {
      for (const isStill of [false, true]) {
        for (const [name, value] of Object.entries(reactionOf(seed, time, 1, isStill))) assert.ok(Math.abs(value) <= 2, `${name} vaut ${value} à ${time} s`)
      }
    }
  }
})

test("never makes the first rows react as one", () => {
  const faces = Array.from({ length: 12 }, (_, i) => JSON.stringify(reactionOf(i / 12 + 0.04, 60, 0.6, false)))
  assert.equal(new Set(faces).size, faces.length)
})

test("raises arms in ways that all differ, and that come back where they started", () => {
  assert.equal(new Set(RAISES.map(({ goal }) => goal.join())).size, RAISES.length)
  for (const raise of RAISES) {
    for (let beat = 0; beat < 8; beat += 0.1) {
      const at = swingAt(raise, beat, 0.3)
      assert.ok(at >= -1 && at <= 1)
      assert.ok(Math.abs(at - swingAt(raise, beat + raise.beats, 0.3)) < 1e-6)
    }
  }
})

test("gathers a crowd where nobody stands in somebody else, nor in front of a camera", () => {
  const eyes: [number, number][] = [[-1.9, -0.6], [0, 1]]
  const people = gather(300, eyes)
  assert.equal(people.length, 300)
  assert.deepEqual(gather(300, eyes), people)
  const places = [...GUESTS.map(({ at }) => at), ...people.map(({ at }) => at)]
  for (const { at: [x, z] } of people) {
    for (const [a, b] of eyes) assert.ok(Math.hypot(a - x, b - z) >= 0.85)
    assert.equal(places.filter(([a, b]) => Math.hypot(a - x, b - z) < 0.36).length, 1)
  }
})
