import assert from "node:assert/strict"
import { test } from "node:test"
import { findLiaison, silentLetters } from "../src/experiences/lettres-muettes/silence.ts"

const show = (word: string, previous = "") => silentLetters(word, previous).map((silent, i) => (silent ? word[i].toUpperCase() : word[i])).join("")

test("marks the silent letters of common and tricky words", () => {
  const expected = { longtemps: "lonGtemPS", petit: "petiT", doigt: "doiGT", femme: "femmE", monsieur: "moNsieuR", automne: "autoMnE", avez: "aveZ", hiver: "Hiver", oiseau: "oiseau", œufs: "œuFS" }
  for (const [word, result] of Object.entries(expected)) assert.equal(show(word), result)
})

test("uses the previous word to settle homographs", () => {
  assert.equal(show("couvent", "du"), "couvenT")
  assert.equal(show("couvent", "couvent"), "couvENT")
  assert.equal(show("content", "ils"), "contENT")
})

test("wakes the last letter up before a vowel, and only then", () => {
  assert.deepEqual(findLiaison("les", "amis"), { index: 2, sound: "z" })
  assert.deepEqual(findLiaison("grand", "arbre"), { index: 4, sound: "t" })
  assert.deepEqual(findLiaison("prend", "il", true), { index: 4, sound: "t" })
  assert.equal(findLiaison("les", "héros"), null)
  assert.equal(findLiaison("les", "chats"), null)
  assert.equal(findLiaison("et", "alors"), null)
  assert.ok(findLiaison("les", "hommes"))
  assert.ok(findLiaison("les", "yeux"))
})

test("returns one flag per letter, whatever is typed", () => {
  for (const word of ["a", "é", "œ", "sœurs", "xyz", "hhh", "eee", "Straße", "LES"]) assert.equal(silentLetters(word).length, word.length)
})
