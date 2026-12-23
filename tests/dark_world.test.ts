import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"
import { Chase, HIDEOUTS } from "../src/experiences/personne-1-resultat/chase.ts"
import { PLACES, type PlaceId, type PlaceModule, TITLES } from "../src/experiences/personne-1-resultat/places.ts"
import { isAlmost, normalize, readText } from "../src/experiences/personne-1-resultat/words.ts"
import { refuses } from "../src/shared/weeds.ts"

// Places import pictures, whose address is all that matters here.
registerHooks({
  load: (url, context, next) => (/\.(webp|jpg|png)$/.test(url) ? { format: "module", source: `export default ${JSON.stringify(url)}`, shortCircuit: true } : next(url, context)),
})

const IDS = Object.keys(PLACES) as PlaceId[]
const modules = new Map<PlaceId, PlaceModule>()
for (const id of IDS) modules.set(id, (await PLACES[id]()).place)
const namesOf = (id: PlaceId) => modules.get(id)!.names

test("finds a thing by its name, however it is written", () => {
  const things = [{ words: ["fenêtre", "vitre"] }, { words: ["porte"] }]
  const find = (text: string) => readText(text, things).map(({ word }) => word)
  assert.equal(normalize(" Fenêtre "), "fenetre")
  assert.deepEqual(find("FENETRE"), ["fenêtre"])
  assert.deepEqual(find("la porte"), ["porte"])
  assert.deepEqual(find("portes"), ["porte"])
  assert.deepEqual(find("por"), [])
  assert.deepEqual(find("  "), [])
})

test("reads everything a sentence names, the longest names first", () => {
  const things = [{ words: ["feu"] }, { words: ["feu rouge"] }, { words: ["bateau"] }, { words: ["toi"] }]
  const find = (text: string) => readText(text, things).map(({ word }) => word)
  assert.deepEqual(find("Un bateau arrêté à un feu rouge, devant toi"), ["bateau", "feu rouge"])
  assert.deepEqual(find("toi"), ["toi"])
})

test("in each place, a word names one thing only", () => {
  for (const id of IDS) {
    const seen = new Map<string, string>()
    for (const { key, words } of namesOf(id)) {
      for (const word of words.map(normalize)) {
        assert.ok(word, `${id}/${key} has an empty name`)
        assert.equal(seen.get(word) ?? key, key, `in ${id}, "${word}" is both ${seen.get(word)} and ${key}`)
        seen.set(word, key)
      }
    }
  }
})

test("the word to guess finds the thing it names, and has something to tell", () => {
  for (const id of IDS) {
    for (const { key, guess, words, tell } of namesOf(id)) {
      assert.equal(readText(guess, namesOf(id))[0]?.thing.key, key, `${id}/${key}`)
      for (const word of words) assert.ok(tell(word).length > 5, `${id}/${key} says nothing about "${word}"`)
    }
  }
})

test("every place can be reached from the room, and has a title and a first line", () => {
  const reached = new Set<PlaceId>(["room"])
  for (const id of reached) for (const { door } of namesOf(id)) if (door) reached.add(door.to)
  assert.deepEqual([...reached].sort(), [...IDS].sort())
  for (const id of IDS) assert.ok(TITLES[id] && (id === "room" || modules.get(id)!.line), id)
})

test("what opens a door is in the same place, on this side of it, and can be felt", () => {
  const locked = IDS.flatMap((id) => namesOf(id).filter(({ door }) => door?.needs).map((name) => ({ id, ...name })))
  assert.ok(locked.some(({ id, key }) => id === "room" && key === "door"))
  for (const { id, key, door } of locked) {
    const opener = namesOf(id).find((name) => name.key === door!.needs)
    assert.ok(opener && opener.key !== key && !opener.isVague && !opener.isSecret, `${id}/${key}`)
  }
})

test("the dots can hide in enough places, and never behind a secret", () => {
  const chase = new Chase()
  chase.start()
  const hideouts = IDS.map((id) => [id, chase.hideoutIn(id, modules.get(id)!, new Set())] as const).filter(([, key]) => key)
  assert.ok(hideouts.length >= HIDEOUTS)
  for (const [id, key] of hideouts) {
    const hidden = namesOf(id).find((name) => name.key === key)!
    assert.ok(!hidden.isSecret && !hidden.isVague, `${id}/${key}`)
  }
  for (const [id, key] of hideouts.slice(0, HIDEOUTS)) assert.ok(chase.flush(id, key!, "x"))
  assert.ok(chase.isOver)
})

test("a way out to another site is always safe and always a secret", () => {
  for (const id of IDS) for (const { link, isSecret, key } of namesOf(id)) if (link) assert.ok(isSecret && link.href.startsWith("https://") && link.label, `${id}/${key}`)
})

test("forgives one slip of the finger, not two", () => {
  assert.ok(isAlmost("elephent", "elephant"))
  assert.ok(isAlmost("chaisse", "chaise"))
  assert.ok(isAlmost("bataeu", "bateau"))
  assert.ok(!isAlmost("lune", "lame"))
  assert.ok(!isAlmost("chat", "chats"), "short words are too close to each other")
  assert.ok(!isAlmost("bateau", "gateaux"))
})

test("no word of the game is refused by the filter", () => {
  for (const id of IDS) for (const { words } of namesOf(id)) for (const word of words) assert.equal(refuses(normalize(word)), null, `${id}: ${word}`)
})
