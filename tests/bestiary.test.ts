import assert from "node:assert/strict"
import { test } from "node:test"
import { Collection } from "../src/experiences/microcosm/collection.ts"
import { ancestorGenome, GENES, type Genome } from "../src/experiences/microcosm/genome.ts"
import { describeRarity, KINDS, kindOf, SHAPES, typicalGenome, WAYS } from "../src/experiences/microcosm/kinds.ts"
import { STEP, World } from "../src/experiences/microcosm/world.ts"

function memory(content: string | null = null) {
  return {
    content,
    getItem() {
      return this.content
    },
    setItem(_key: string, value: string) {
      this.content = value
    },
  }
}

const byId = (id: string) => KINDS.find((kind) => kind.id === id)!

test("the table has 42 places, each with its own name", () => {
  assert.equal(WAYS.length * SHAPES.length, 42)
  assert.equal(KINDS.length, 42)
  assert.equal(new Set(KINDS.map((kind) => kind.id)).size, 42)
  assert.equal(new Set(KINDS.map((kind) => kind.name)).size, 42)
})

test("every shadow stands in the place it belongs to", () => {
  for (const kind of KINDS) assert.equal(kindOf(typicalGenome(kind)).id, kind.id)
})

test("every genome has a place, even at the limits", () => {
  for (let i = 0; i < 2 ** GENES.length; i++) {
    const genome = Object.fromEntries(GENES.map((gene, bit) => [gene, (i >> bit) & 1])) as unknown as Genome
    assert.ok(KINDS.includes(kindOf(genome)))
  }
})

test("every kind can be met, and says how rare it is", () => {
  for (const kind of KINDS) {
    assert.ok(kind.frequency > 0 && kind.frequency <= 1, kind.id)
    assert.ok(!/NaN|undefined|Infinity/.test(describeRarity(kind)))
  }
})

test("the ancestor opens the bestiary, and settles like any other species", () => {
  const world = new World(1600, 1000, 1)
  assert.equal(kindOf(ancestorGenome()).id, "light/plain")
  for (let i = 0; i < 60 / STEP; i++) world.step()
  const [first] = world.events.filter((event) => event.kind === "species")
  assert.equal(first.species.parent, null)
})

test("a page is written once and survives the visit", () => {
  const storage = memory()
  const collection = new Collection(storage)
  const kind = byId("shade/tiny")
  assert.equal(collection.meet(kind, typicalGenome(kind), "Volella minima", 1000), true)
  assert.equal(collection.meet(kind, ancestorGenome(), "Volella nana", 2000), false)
  collection.settle(kind)
  collection.count([[kind, 219], [kind, 12], [byId("light/giant"), 40]])
  const reopened = new Collection(storage)
  assert.equal(reopened.size, 1)
  assert.deepEqual(reopened.page(kind), { genome: typicalGenome(kind), species: "Volella minima", metAt: 1000, settled: 1, peak: 219 })
  assert.equal(reopened.page(byId("light/giant")), undefined)
})

test("a damaged bestiary keeps its readable pages", () => {
  const page = { genome: ancestorGenome(), species: "Lumella nova", metAt: 1, settled: 2, peak: 3 }
  const stored = { "light/plain": page, "light/tiny": { ...page, genome: { size: "big" } }, "light/fast": null, "somewhere/else": page }
  assert.equal(new Collection(memory(JSON.stringify(stored))).size, 1)
  assert.equal(new Collection(memory("{not json")).size, 0)
  assert.equal(new Collection(memory("[1, 2]")).size, 0)
  assert.equal(new Collection(null).size, 0)
})

test("a full storage does not stop the hunt", () => {
  const collection = new Collection({
    getItem: () => null,
    setItem: () => {
      throw new Error("Stockage plein.")
    },
  })
  assert.equal(collection.meet(KINDS[0], ancestorGenome(), "Lumella nova", 1), true)
  assert.equal(collection.size, 1)
})
