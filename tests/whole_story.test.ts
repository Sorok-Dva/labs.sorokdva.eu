import assert from "node:assert/strict"
import { test } from "node:test"
import { Autopilot, PATIENCE, readingTime, Stillness } from "../src/experiences/ecran-moteur/autopilot.ts"
import { AGE } from "../src/experiences/ecran-moteur/expansion.ts"
import { homecoming } from "../src/experiences/ecran-moteur/film/homeward.ts"
import { captionOf, LAST_WORDS, LINES, writeStamp } from "../src/experiences/ecran-moteur/film/lines.ts"
import { CHAPTERS, type Chapter, Reel, RUNNING_TIME, startOf } from "../src/experiences/ecran-moteur/film/reel.ts"
import { YEAR } from "../src/experiences/ecran-moteur/voyage.ts"

const TODAY = AGE / YEAR
const reelAt = (at: number): Reel => Object.assign(new Reel(), { at })
/** Every tenth of a second of the film. */
const moments = Array.from({ length: Math.floor(RUNNING_TIME * 10) }, (_, i) => i / 10)
const countWords = (text: string): number => text.split(/\s+/).filter((word) => /\p{L}|\p{N}/u.test(word)).length

test("the film lasts between 75 and 110 seconds, and its chapters follow one another", () => {
  assert.ok(RUNNING_TIME >= 75 && RUNNING_TIME <= 110, `${RUNNING_TIME} s`)
  const seen: Chapter[] = []
  const reel = new Reel()
  while (!reel.isOver) {
    const begun = reel.advance(1 / 60)
    if (begun) seen.push(begun)
  }
  assert.deepEqual(seen, CHAPTERS.slice(1).map(({ id }) => id))
  assert.equal(reel.at, RUNNING_TIME)
  assert.equal(reel.advance(1), null)
  assert.equal(reel.chapter, "home")
})

test("time only ever runs forwards, from the first instant to now", () => {
  let last = 0
  for (const at of moments.filter((at) => at > startOf("birth"))) {
    const { years, isAgo } = reelAt(at).stamp
    const age = isAgo ? TODAY - years : years
    assert.ok(age >= last * (1 - 1e-9), `${at} s: ${age} after ${last}`)
    last = age
  }
  assert.ok(Math.abs(last / TODAY - 1) < 1e-6)
})

test("the clock leaps, then holds", () => {
  // The leap to the birth of the Sun takes about a second, and crosses billions of years.
  const start = startOf("sun")
  const [before, after] = [reelAt(start + 0.05).stamp, reelAt(start + 1.3).stamp]
  assert.equal(before.isAgo, false)
  assert.equal(after.isAgo, true)
  assert.ok(TODAY - after.years - before.years > 5e9)
  const held = reelAt(start + 4).stamp
  assert.ok(Math.abs(held.years / after.years - 1) < 0.02)
})

test("each moment is given the date that is known for it", () => {
  const middle = (id: Chapter): number => reelAt(startOf(id) + CHAPTERS.find((chapter) => chapter.id === id)!.seconds * 0.6).stamp.years
  const expected: Partial<Record<Chapter, [number, number]>> = {
    glow: [3.7e5, 3.9e5], stars: [1e8, 4e8], galaxies: [5e8, 3.5e9], sun: [4.55e9, 4.61e9], moon: [4.4e9, 4.52e9], sea: [4.3e9, 4.45e9], cells: [3.4e9, 3.6e9],
    oxygen: [2.3e9, 2.5e9], ice: [6.3e8, 7.2e8], cambrian: [5.1e8, 5.39e8], land: [3.6e8, 3.9e8], dinosaurs: [6.6e7, 6.62e7], mammals: [6.5e7, 6.6e7], hands: [3.6e4, 6.8e4],
  }
  for (const [id, [from, to]] of Object.entries(expected) as [Chapter, [number, number]][]) assert.ok(middle(id) >= from && middle(id) <= to, `${id}: ${middle(id)}`)
})

test("the clock is written in words that can be read", () => {
  assert.deepEqual(writeStamp(reelAt(1)), { clock: "", since: "" })
  assert.match(writeStamp(reelAt(startOf("nuclei") + 3.9)).clock, /minutes/)
  assert.equal(writeStamp(reelAt(startOf("glow") + 3)).clock.replace(/\s/g, " "), "380 000 ans")
  assert.equal(writeStamp(reelAt(startOf("dinosaurs") + 5)).clock.replace(/\s/g, " "), "Il y a 66 millions d’années")
  assert.equal(writeStamp(reelAt(startOf("home") + 2)).clock, "Maintenant")
  for (const at of moments) assert.doesNotMatch(writeStamp(reelAt(at)).clock, /NaN|Infinity|undefined|-/)
})

test("every sentence stays long enough to be read", () => {
  for (const { id, seconds } of CHAPTERS) LINES[id].forEach(([from, text], i) => {
    const until = LINES[id][i + 1]?.[0] ?? seconds
    const needed = 0.5 + countWords(text) / 3.8
    assert.ok(until - from >= needed, `${id}: ${(until - from).toFixed(1)} s for « ${text} », ${needed.toFixed(1)} needed`)
  })
  // Something is said in each chapter.
  for (const { id } of CHAPTERS.slice(1)) assert.ok(moments.some((at) => reelAt(at).chapter === id && captionOf(reelAt(at)).presence === 1), id)
  assert.ok(LAST_WORDS.headline.endsWith("."))
})

test("sentences come and go without a jump", () => {
  let last = captionOf(reelAt(0))
  for (let at = 0; at < RUNNING_TIME - 0.02; at += 1 / 60) {
    const next = captionOf(reelAt(at))
    if (next.text === last.text) assert.ok(Math.abs(next.presence - last.presence) < 0.06, `${at}`)
    else assert.ok(last.presence < 0.06 && next.presence < 0.06, `${at}: ${last.text} → ${next.text}`)
    last = next
  }
})

test("the way home goes from the whole Earth to the street, then the screen lights up", () => {
  const first = homecoming(reelAt(startOf("cities")), false)
  assert.ok(first.distance > 1e7 && first.lit === 0 && first.light === 0)
  let last = Infinity
  for (const at of moments.filter((at) => at >= startOf("cities"))) {
    const { distance, light } = homecoming(reelAt(at), false)
    assert.ok(distance <= last)
    if (light > 0) assert.ok(distance < 0.2, "the screen is seen from near when it lights up")
    last = distance
  }
  const { distance, lit, light } = homecoming(reelAt(RUNNING_TIME), false)
  assert.ok(distance < 0.03 && lit === 1 && light === 1)
})

test("with less motion, the way home is made of still pictures, and it is dark when they change", () => {
  let last = homecoming(reelAt(startOf("cities")), true)
  const seen = new Set([last.distance])
  for (let at = startOf("cities"); at < RUNNING_TIME; at += 1 / 60) {
    const next = homecoming(reelAt(at), true)
    if (next.distance !== last.distance) assert.ok(next.sight < 0.02, `${at}: ${next.sight}`)
    seen.add(next.distance)
    last = next
  }
  assert.equal(seen.size, 3)
  assert.equal(homecoming(reelAt(RUNNING_TIME), true).distance, last.distance)
  assert.equal(last.sight, 1)
})

test("a longer text is held for longer, within reason", () => {
  assert.equal(readingTime("Le commencement."), 5)
  assert.ok(readingTime("mot ".repeat(24)) > readingTime("mot ".repeat(14)))
  assert.equal(readingTime("mot ".repeat(400)), 14)
})

test("the autopilot goes on by itself, and only when it is on", () => {
  const autopilot = new Autopilot()
  autopilot.rest(1)
  assert.equal(autopilot.wait(2), false)
  autopilot.isOn = true
  autopilot.rest(1)
  assert.equal(autopilot.wait(0.6), false)
  assert.equal(autopilot.wait(0.6), true)
})

test("buttons go after a while without a gesture, never while they are needed", () => {
  const stillness = new Stillness()
  stillness.stir(10)
  assert.equal(stillness.isStill(10 + PATIENCE - 0.1, false), false)
  assert.equal(stillness.isStill(10 + PATIENCE + 0.1, false), true)
  assert.equal(stillness.isStill(20, true), false)
  assert.equal(stillness.isStill(21, false), false)
  stillness.stir(30)
  assert.equal(stillness.isStill(31, false), false)
})
