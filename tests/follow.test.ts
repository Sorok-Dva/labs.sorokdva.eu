import assert from "node:assert/strict"
import test from "node:test"

/** A browser reduced to what the module needs: a memory, a page that is visible, and a server that answers. */
const memory = new Map<string, string>()
const calls: Record<string, unknown>[] = []
let isServerUp = true
const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
define("localStorage", { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => void memory.set(key, value), removeItem: (key: string) => void memory.delete(key) })
define("navigator", { webdriver: false, language: "fr" })
define("document", { hidden: false, addEventListener: () => {}, querySelector: () => null })
define("addEventListener", () => {})
// The page calls again every twenty seconds: here, nobody waits for that.
define("setInterval", () => 0)
define("fetch", async (address: string, { body }: { body: string }) => {
  if (!isServerUp) throw new TypeError("offline")
  if (address === "/api/visit") calls.push(JSON.parse(body) as Record<string, unknown>)
  return new Response("{}", { headers: { "content-type": "application/json" } })
})

const { setCounted } = await import("../src/shared/community.ts")
const { answerFollowing, canAsk, isFollowed, knownNumber, markAsked, reach, visit } = await import("../src/shared/follow.ts")
const { isVisitCounted, keepChoice, readChoice } = await import("../src/experiences/non/choice.ts")
const settle = () => new Promise((resolve) => setTimeout(resolve, 10))
const stored = () => JSON.parse(memory.get("labs:follow") ?? "{}") as { number: string | null; toErase: string[] }

test("whoever has not answered yet has no number, and is still counted", async (t) => {
  t.after(() => (calls.length = 0))
  visit("microcosm")
  await settle()
  assert.ok(canAsk())
  assert.ok(!isFollowed())
  assert.equal(knownNumber(), null)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].place, "microcosm")
  assert.equal(calls[0].visitor, null)
  reach("light")
  await settle()
  assert.equal(calls[1].stage, 1)
  assert.equal(calls[1].visitor, null)
})

test("a yes draws a number at once, and a no erases it everywhere", async (t) => {
  t.after(() => (calls.length = 0))
  await answerFollowing("yes")
  const number = knownNumber()
  assert.match(number!, /^[0-9a-f]{32}$/)
  assert.equal(calls.at(-1)!.visitor, number)
  assert.ok(!canAsk())
  await answerFollowing("no")
  assert.equal(knownNumber(), null)
  assert.deepEqual(calls.at(-1), { forget: number })
  assert.equal(calls.at(-2)!.visitor, null, "the page is still counted, without anybody in it")
  assert.ok(!memory.get("labs:follow")!.includes(number!))
  assert.ok(!canAsk(), "a no is not asked again")
})

test("without the server, the number waits to be erased, and is never used again", async (t) => {
  t.after(() => (calls.length = 0))
  await answerFollowing("yes")
  const number = knownNumber()!
  isServerUp = false
  await answerFollowing("no")
  assert.equal(stored().number, null)
  assert.deepEqual(stored().toErase, [number])
  isServerUp = true
  await answerFollowing("no")
  assert.deepEqual(stored().toErase, [])
  assert.ok(calls.some(({ forget }) => forget === number))
})

test("leaving the register is a no to everything, and coming back only brings the counting back", async () => {
  await answerFollowing("yes")
  const number = knownNumber()
  calls.length = 0
  await setCounted(false)
  await settle()
  assert.ok(!isFollowed())
  assert.ok(calls.some(({ forget }) => forget === number))
  assert.ok(!calls.some(({ place }) => place), "nothing is told any more")
  await setCounted(true)
  await settle()
  assert.ok(!isFollowed())
  assert.ok(!canAsk())
  assert.equal(calls.at(-1)!.visitor, null)
})

test("a question that was seen is never asked again", () => {
  memory.set("labs:follow", "{}")
  assert.ok(canAsk())
  markAsked()
  assert.ok(!canAsk())
  assert.ok(!isFollowed(), "keeping quiet is not agreeing")
})

test("the question asked behind the door is the one of the cabinet, and changes the same answer", async (t) => {
  t.after(() => (calls.length = 0))
  await setCounted(true)
  await answerFollowing("no")
  assert.equal(readChoice(), "no")
  await keepChoice("yes")
  assert.ok(isFollowed())
  assert.equal(readChoice(), "yes")
  const number = knownNumber()
  await keepChoice("no")
  assert.ok(!isFollowed())
  assert.deepEqual(calls.at(-1), { forget: number })
})

test("whoever left the register stays out with a no, and only comes back with a yes", async (t) => {
  t.after(() => (calls.length = 0))
  await setCounted(false)
  assert.equal(readChoice(), "no")
  await keepChoice("no")
  assert.ok(!isVisitCounted())
  await keepChoice("yes")
  assert.ok(isVisitCounted() && isFollowed())
})
