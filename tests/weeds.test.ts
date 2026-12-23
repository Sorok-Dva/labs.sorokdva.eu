import assert from "node:assert/strict"
import { test } from "node:test"
import { answerTo, type Refusal, refuses, turn } from "../src/shared/weeds.ts"

const expect = (theme: Refusal | null, texts: string[]): void => {
  for (const text of texts) assert.equal(refuses(text), theme, text)
}

test("a hateful name is refused, however it is dressed up", () => {
  expect("tyrant", ["hitler", "Hitler", "HITLER !", "h i t l e r", "h.i.t.l.e.r", "h1tl3r", "hiiiitler", "hitlers", "Гитлер", "Staline"])
  expect("hatred", ["adolfhitler", "1488", "fachisme", "fascisme", "facho", "homophobie", "racisme", "antisémite", "mort aux juifs", "la haine"])
})

test("each dark theme has its own answer", () => {
  expect("memory", ["shoah", "la Shoah", "génocide", "esclavage"])
  expect("people", ["juif", "Juive", "juifs", "musulman", "gay", "les noirs", "réfugiés"])
  expect("slur", ["pd", "PD", "p.d", "sale juif", "connard"])
  expect("power", ["macron", "trump", "Donald Trump", "kim jun un", "Kim Jong-un", "putin", "Poutine", "Путин", "mélenchon", "le pen"])
  expect("swear", ["putain", "putaiiiin", "puta1n", "merde", "fuck"])
  expect("silly", ["pipi", "caca", "c a c a", "caaaaca", "prout"])
  expect("war", ["guerre", "les guerres", "terroriste"])
  expect("planet", ["la pollution", "fin du monde"])
  expect("death", ["mort"])
  expect("sorrow", ["tristesse", "dépression"])
})

test("the hidden lists can be turned back", () => {
  assert.equal(turn(turn("abc xyz где")), "abc xyz где")
  assert.notEqual(turn("abc"), "abc")
  expect("slur", ["snttbg", "pbaneq"].map(turn))
  expect("blush", ["cbeab"].map(turn))
  expect("harm", ["vaprfgr"].map(turn))
})

test("harmless words that look like others still grow", () => {
  expect(null, ["plume", "univers", "dromadaire", "llune", "violon", "violette", "Niger", "Nigeria", "Nazim", "Isis", "pédaler", "retard", "raton laveur", "Pakistan", "spicy", "cocon", "content", "concombre", "putois", "député"])
  expect(null, ["42", "3114", "envie de vivre", "rap", "тоска", "Оксимирон", "trou noir", "yeux noirs", "Star Wars", "conte", "culture", "en culotte", "facile", "tortue", "couleur", "voleur", "chaîne", "laine", "verre", "trompette", "lumière", "amour", "nuit", "solitude", "silence", "suprême", "hair", "pique-nique", "hâte", "râpe", "pédale", "feuilles mortes", "non-violence", "anti-raciste", "franco-russe", "ciel dégagé"])
})

test("distress gets an answer, and somebody to call", () => {
  expect("distress", ["suicide", "je veux mourir", "J’ai envie de mourir", "envie de me tuer", "I want to die", "me foutre en l'air"])
  assert.match(answerTo("distress").text, /3114/)
  assert.ok(answerTo("harm").link)
})

test("the answers of a theme take turns", () => {
  const [first, second] = [answerTo("hatred").text, answerTo("hatred").text]
  assert.notEqual(first, second)
})
