import assert from "node:assert/strict"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { test } from "node:test"
import { createCensusApi, MOMENT_PATH, parseMoment } from "../server/api.ts"
import { describeAnswer, Feed, rangeOf } from "../server/feed.ts"
import { Presence } from "../server/presence.ts"
import { RoadStore } from "../server/road.ts"
import { CensusStore } from "../server/store.ts"
import { type Question, type QuestionId, QUESTIONS } from "../src/shared/census.ts"
import { MOMENTS } from "../src/shared/moments.ts"

const page = "a1".repeat(16)

function createFeed(answers: { status: number; retryAfter: number }[] = []): { feed: Feed; messages: string[] } {
  const messages: string[] = []
  const feed = new Feed("https://example.test/secret", async (_, body) => {
    messages.push(JSON.parse(body).embeds[0].description)
    return answers.shift() ?? { status: 204, retryAfter: 0 }
  })
  return { feed, messages }
}

test("has something to say about every answer, without a hole in the sentence", () => {
  for (const id of Object.keys(QUESTIONS) as QuestionId[])
    for (let column = 0; column < (QUESTIONS[id] as Question).size; column++) assert.doesNotMatch(describeAnswer(id, column), /undefined|NaN|\bnull\b/, `${id} ${column}`)
})

test("writes the limits of a column in words", () => {
  assert.equal(rangeOf("extinct-species", 0), "moins de 2")
  assert.equal(rangeOf("extinct-species", 1), "2 à 4")
  assert.equal(rangeOf("dark-depth", 1), "2")
  assert.equal(rangeOf("trial-zollner", 1), "entre 0,3 et 1")
  assert.equal(rangeOf("jam-slowest", 6, " km/h"), "au moins 47 km/h")
})

test("tells an arrival once, however many times the page calls", async () => {
  const { feed, messages } = createFeed()
  feed.entered(page, "cabinet", 1)
  feed.entered(page, "cabinet", 1)
  feed.entered(page, "microcosm", 2)
  await feed.flush()
  assert.equal(messages.length, 1)
  assert.equal(messages[0].split("\n").length, 2)
  assert.doesNotMatch(messages[0], /a1a1/)
})

test("groups what happens at once, and only counts a flood", async () => {
  const { feed, messages } = createFeed()
  for (let i = 0; i < 100; i++) feed.happened("ehdia")
  for (let i = 0; i < 9; i++) await feed.flush()
  assert.equal(messages.length, 5)
  assert.match(messages[4], /et 40 autres/)
})

test("says it again when Discord was busy, and survives when it is gone", async () => {
  const { feed, messages } = createFeed([{ status: 429, retryAfter: 1 }])
  feed.happened("somebody")
  await feed.flush()
  await feed.flush()
  await feed.flush()
  assert.equal(messages.length, 2)
  assert.equal(messages[0], messages[1])
  const broken = new Feed("https://example.test/secret", () => Promise.reject(new Error("offline")))
  broken.happened("somebody")
  await broken.flush()
})

test("only passes on the moments it knows", async () => {
  assert.equal(parseMoment('{"moment":"ehdia"}'), "ehdia")
  for (const text of ['{"moment":"@everyone"}', '{"moment":1}', "null", "[]", "no"]) assert.equal(parseMoment(text), null)
  const { feed, messages } = createFeed()
  const answer = createCensusApi(new CensusStore(":memory:"), new Presence(), new RoadStore(":memory:"), feed)
  const server = createServer((request, response) => void answer(request, response))
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const send = (path: string, body: unknown) => fetch(address + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  assert.equal((await send(MOMENT_PATH, { moment: MOMENTS[0] })).status, 200)
  assert.equal((await send(MOMENT_PATH, { moment: "hello" })).status, 400)
  const move = { question: "visit", to: 0, ticket: "c3".repeat(16) }
  await send("/api/census", { moves: [move] })
  await send("/api/census", { moves: [move] })
  await send("/api/presence", { page, place: "registre" })
  await feed.flush()
  assert.equal(messages[0].split("\n").length, 3)
  server.close()
  server.closeAllConnections()
})
