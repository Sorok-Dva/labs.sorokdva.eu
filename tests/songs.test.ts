import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { test } from "node:test"
import { endOf, type Line, lineAt, progressOf, startOf } from "../src/experiences/personne-1-resultat/karaoke.ts"
import { createScore, keyOf } from "../src/experiences/personne-1-resultat/places/gnossienne.ts"
import { COUNT_IN, createSolo, ENOUGH, Streak } from "../src/experiences/personne-1-resultat/places/solo.ts"
import { FLAMES, follow, ROUND, UNISON } from "../src/experiences/personne-1-resultat/places/songs.ts"
import { LENGTH, momentAt } from "../src/experiences/personne-1-resultat/places/unison.ts"

const line = (...words: Line["words"]): Line => ({ words, en: "one two", fr: "un deux" })

test("shows a line a little before it is sung, and lets it stay a little after", () => {
  const lines = [line(["а", 10, 10.5], ["бб", 11, 12]), line(["в", 20, 21])]
  assert.equal(lineAt([], 5), -1)
  assert.equal(lineAt(lines, 9), -1)
  assert.equal(lineAt(lines, 9.8), 0)
  assert.equal(lineAt(lines, 13), 0)
  assert.equal(lineAt(lines, 15), -1)
  assert.equal(lineAt(lines, 20.5), 1)
})

test("lights the translation at the pace of the voice", () => {
  const sung = line(["а", 10, 11], ["ббб", 15, 16])
  assert.equal(progressOf(sung, 9), 0)
  assert.equal(progressOf(sung, 13), 0.25)
  assert.equal(progressOf(sung, 20), 1)
})

test("keeps the words of the songs in order, in the three languages", (context) => {
  for (const song of [UNISON, ROUND]) {
    const file = `public${song.words}`
    // The recordings and their words belong to others: a copy of this project can come without them.
    if (!existsSync(file)) return context.skip(`${file} is not here`)
    const lines: Line[] = JSON.parse(readFileSync(file, "utf8"))
    assert.ok(lines.length > 50)
    for (const [i, { words, en, fr }] of lines.entries()) {
      assert.ok(words.length && en && fr)
      assert.ok(words.every(([word, from, to]) => word.trim() && to > from), words[0][0])
      if (i) assert.ok(startOf(lines[i]) >= endOf(lines[i - 1]) - 0.3, `${i}`)
    }
  }
})

test("only leaves to YouTube the song that has no file", () => {
  assert.ok(UNISON.file && ROUND.file && UNISON.note?.includes("3114"))
  assert.equal(FLAMES.file, undefined)
})

test("goes smoothly from one value to the next", () => {
  const steps = [[1, 0], [3, 10]] as const
  assert.deepEqual([0, 1, 2, 3, 9].map((time) => follow(time, steps)), [0, 0, 5, 10, 10])
})

test("breathes once per line of the chorus, and ends in the dark", () => {
  assert.ok(Math.abs(momentAt(59.1).breath - momentAt(59.1 + (60 / 130) * 8).breath) < 1e-9)
  const [start, end] = [momentAt(0), momentAt(LENGTH)]
  for (const moment of [start, end]) assert.ok(moment.open === 0 && moment.windows === 0 && moment.boombox === 0)
  assert.equal(end.chute, 1)
})

test("has the whole first Gnossienne", () => {
  const { notes, length } = createScore()
  assert.equal(notes.length, 832)
  assert.ok(notes.every(({ key, at, length, force }) => key >= 0 && key < 88 && at >= 0 && length > 0 && force > 0 && force <= 1))
  assert.ok(notes.every(({ at }, i) => !i || at >= notes[i - 1].at))
  assert.ok(length > 200 && length < 215)
  assert.equal(keyOf("A4"), 48)
})

test("answers with a solo after enough hits in a row", () => {
  const streak = new Streak()
  for (let i = 0; i < ENOUGH; i++) streak.hit(i * 0.5)
  assert.equal(streak.count, ENOUGH)
  assert.equal(streak.at(100), 0)
  assert.equal(streak.hit(100), 1)
  const { hits, length } = createSolo()
  assert.ok(hits.length > 100 && length > COUNT_IN)
  assert.ok(hits.every(({ at, force }) => at >= 0 && at <= length && force > 0 && force <= 1))
})
