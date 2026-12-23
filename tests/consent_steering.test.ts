import assert from "node:assert/strict"
import { test } from "node:test"
import { type Answer, Compass, meansYes, openGate } from "../src/experiences/non/compass.ts"
import { growTree } from "../src/experiences/non/hill.ts"
import * as words from "../src/experiences/non/words.ts"

const IDS = ["ask", "light", "colour", "sound", "movement", "closeness", "closer", "you", "stay"]

/** Answers every question of the first part, each after the same number of seconds. */
function visit(answers: Answer[], after: number, more?: (compass: Compass) => void): Compass {
  const compass = new Compass()
  IDS.forEach((id, i) => compass.answer(id, answers[i % answers.length], after))
  more?.(compass)
  return compass
}

test("the way depends on how people answer, more than on what they answer", () => {
  assert.equal(visit(["yes"], 0.8).way, "absurd", "quickly")
  assert.equal(visit(["yes"], 5).way, "dark", "slowly, always willing")
  assert.equal(visit(["no"], 0.8).way, "absurd")
  assert.equal(visit(["yes", "no"], 0.8).way, "absurd")
  assert.equal(visit(["yes", "no"], 6).way, "dark")
  assert.equal(visit(["silence"], 17).way, "dark", "nothing but silence")
})

test("silence weighs more than haste", () => {
  assert.equal(visit(["yes", "silence", "silence"], 1).way, "dark")
  assert.ok(visit(["yes", "yes", "silence"], 1).score < visit(["yes"], 1).score)
})

test("changing one's mind and contradicting oneself bend the way, within reason", () => {
  const plain = visit(["yes", "no"], 2.9)
  assert.equal(plain.score < visit(["yes", "no"], 2.9, (compass) => compass.changeMind()).score, true)
  assert.equal(plain.score < visit(["yes", "no"], 2.9, (compass) => compass.contradict()).score, true)
  const twice = visit(["yes"], 5, (compass) => [1, 2].forEach(() => compass.changeMind()))
  const often = visit(["yes"], 5, (compass) => Array.from({ length: 40 }, () => compass.changeMind()))
  assert.equal(often.score, twice.score, "playing with a switch does not decide for the rest")
})

test("nothing leans before a few answers", () => {
  const compass = new Compass()
  for (const id of IDS.slice(0, 2)) {
    compass.answer(id, "yes", 0.2)
    assert.equal(compass.lean, 0)
  }
  for (const id of IDS.slice(2)) compass.answer(id, "yes", 0.2)
  assert.ok(compass.lean > 0.5 && compass.lean <= 1)
  assert.ok(visit(["silence"], 17).lean >= -1)
})

test("every possible visit leads somewhere, and the pace stays bearable", () => {
  const kinds: Answer[] = ["yes", "no", "silence"]
  const seen = new Set<string>()
  for (let code = 0; code < 3 ** IDS.length; code++) {
    const compass = new Compass()
    IDS.forEach((id, i) => compass.answer(id, kinds[Math.floor(code / 3 ** i) % 3], (code + i) % 7))
    seen.add(compass.way)
    assert.ok(Number.isFinite(compass.score))
    assert.ok(compass.tempo >= 0.7 && compass.tempo <= 1.15)
  }
  assert.deepEqual([...seen].sort(), ["absurd", "dark"])
})

test("only a yes opens the dark way", () => {
  assert.equal(openGate("dark", "yes"), "dark")
  for (const answer of ["no", "silence", null] as const) assert.equal(openGate("dark", answer), "absurd")
  assert.equal(openGate("absurd", "yes"), "absurd")
})

test("the piled up negatives are honest: the grammar gives the right answer", () => {
  const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0
  // Saying yes to the sentence agrees with it; each denial turns it over.
  const french = (text: string) => count(text, /refus(?:ez|er)/gi) + count(text, /\bne pas\b/g)
  const english = (text: string) => count(text, /\brefuse\b/gi) + count(text, /\bnot\b/g)
  for (const [line, denials] of [[words.ABSURD.double, 2], [words.ABSURD.quadruple, 5]] as const) {
    for (const version of [line, line.apart!]) {
      assert.equal(french(version.fr), denials, version.fr)
      assert.equal(english(version.en), denials, version.en)
    }
  }
  assert.equal(meansYes(2), true, "refusing not to accept is accepting: the answer is no")
  assert.equal(meansYes(5), false, "and one denial more turns it around: the answer is yes")
})

test("the tree remembers the real answers, and lets the others grow", () => {
  const answers = IDS.map((id, i) => ({ id, isYes: i % 3 > 0 }))
  const twigs = growTree(answers)
  const taken = twigs.filter(({ isTaken }) => isTaken)
  assert.deepEqual(taken.map(({ id }) => id), IDS)
  taken.forEach(({ from, to }, i) => {
    assert.equal(to[0] < from[0], answers[i].isYes, "a yes goes left")
    if (i) assert.deepEqual(from, taken[i - 1].to, "in one line")
  })
  assert.ok(twigs.length > taken.length * 2)
  assert.deepEqual(growTree([]), [])
})

function* linesIn(value: unknown, path = ""): Generator<[string, words.Line]> {
  if (!value || typeof value !== "object") return
  if ("fr" in value && typeof value.fr === "string") yield [path, value as words.Line]
  else for (const [key, inner] of Object.entries(value)) yield* linesIn(inner, `${path}.${key}`)
}

test("whoever refuses to be called « vous » never is again", () => {
  // The word itself has to be named to be refused, and forms may speak about it between quotation marks.
  const french = /\b(vous|votre|vos|vôtres?)\b|\b\w{2,}ez\b/i
  const english = /\b(you|your|yours|yourself)\b/i
  const bare = (text: string) => text.replace(/« vous »|“you”|rendez…/g, "")
  let count = 0
  for (const [path, { fr, en, apart }] of linesIn(words)) {
    if (path.startsWith(".QUESTIONS.ask")) continue
    // The question about the word is asked before the answer, and its yes is only said after a yes.
    if (path === ".QUESTIONS.you.ask" || path === ".QUESTIONS.you.yes") continue
    count++
    const said = apart ?? { fr, en }
    assert.doesNotMatch(bare(said.fr).replace(/\b(chez|assez|nez)\b/gi, ""), french, path)
    assert.doesNotMatch(bare(said.en), english, path)
  }
  assert.ok(count > 100)
})

test("every sentence exists in both languages", () => {
  for (const [path, { fr, en, apart }] of linesIn(words)) {
    if (path === ".QUESTIONS.ask.state") continue
    for (const text of [fr, en, apart?.fr ?? "-", apart?.en ?? "-"]) assert.ok(text.trim(), path)
    assert.doesNotMatch(fr + en, /'/, `${path}: typographic apostrophes`)
  }
  assert.equal(words.TIRED_YES.fr.length, words.TIRED_YES.en.length)
})
