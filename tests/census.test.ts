import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { createCensusApi, MAX_BODY, networkOf, parseMoves } from "../server/api.ts"
import { CensusStore } from "../server/store.ts"
import { type Census, columnOf, QUESTIONS, standingOf } from "../src/shared/census.ts"

const mine = "a1".repeat(16)
const theirs = "b2".repeat(16)

test("puts every answer in the right column", () => {
  assert.equal(columnOf("fractal-petals", 5), 0)
  assert.equal(columnOf("fractal-petals", 12), -1)
  assert.equal(columnOf("stillness", 9.9), 0)
  assert.equal(columnOf("stillness", 10), 1)
  assert.equal(columnOf("stillness", 2e9), QUESTIONS.stillness.size - 1)
  assert.equal(columnOf("fractal-depth", 42), 5)
  assert.equal(columnOf("fractal-depth", 43), 6)
  for (const value of [-1, NaN, Infinity]) assert.equal(columnOf("stillness", value), -1)
})

test("compares a visitor with the others, never with themselves", () => {
  assert.deepEqual(standingOf([10, 21, 10], 1, true), { same: 0.5, below: 0.25, above: 0.25, others: 40 })
  assert.equal(standingOf([20, 0], 0, true), null, "19 others are not a crowd")
  assert.equal(standingOf([20, 0], 0, false)?.same, 1)
  assert.equal(standingOf(undefined, 0, false), null)
})

test("refuses anything that is not a proper move", () => {
  const refuse = (body: unknown) => assert.equal(parseMoves(typeof body === "string" ? body : JSON.stringify(body)), null)
  refuse("{")
  refuse("null")
  refuse({ moves: [] })
  refuse({ moves: [{ question: "__proto__", to: 0, ticket: mine }] })
  refuse({ moves: [{ question: "constructor", to: 0, ticket: mine }] })
  refuse({ moves: [{ question: "stillness", to: 99, ticket: mine }] })
  refuse({ moves: [{ question: "stillness", to: 1.5, ticket: mine }] })
  refuse({ moves: [{ question: "visit", to: 0, ticket: mine }, { question: "visit", to: 0, ticket: mine }] })
  for (const ticket of [undefined, null, 7, "", mine.toUpperCase(), `${mine}0`]) refuse({ moves: [{ question: "stillness", from: 0, to: null, ticket }] })
  assert.deepEqual(parseMoves(JSON.stringify({ moves: [{ question: "stillness", to: 2, ticket: mine }] })), [{ question: "stillness", to: 2, ticket: mine }])
})

test("counts, moves and forgets over HTTP, and survives a restart", async () => {
  const folder = mkdtempSync(join(tmpdir(), "labs-census-"))
  const path = join(folder, "census.sqlite")
  let store = new CensusStore(path)
  const answer = createCensusApi(store)
  const server = createServer((request, response) => void answer(request, response).then((isHandled) => !isHandled && response.writeHead(404).end()))
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const post = (body: string, headers: Record<string, string> = {}) => fetch(`${base}/api/census`, { method: "POST", body, headers: { "content-type": "application/json", ...headers } })
  const move = (ticket: string, to: number | null) => post(JSON.stringify({ moves: [{ question: "stillness", to, ticket }] }))
  try {
    await move(theirs, 0)
    await move(mine, 0)
    await move(mine, 3)
    await move(mine, 3)
    let census = (await (await fetch(`${base}/api/census`)).json()) as Census
    assert.deepEqual(census.tallies.stillness, [1, 0, 0, 1, 0, 0, 0, 0, 0, 0], "sending twice counts once")
    await move(mine, null)
    await move(mine, null)
    await move("c3".repeat(16), null)
    census = (await (await fetch(`${base}/api/census`)).json()) as Census
    assert.deepEqual(census.tallies.stillness, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], "nobody can withdraw somebody else")

    assert.equal((await fetch(`${base}/elsewhere`)).status, 404)
    assert.equal((await fetch(`${base}/api/census`, { method: "DELETE" })).status, 405)
    assert.equal((await post("{}", { "content-type": "text/plain" })).status, 415)
    assert.equal((await post("{}", { "sec-fetch-site": "cross-site" })).status, 403)
    assert.equal((await post("{}")).status, 400)
    assert.equal((await post(JSON.stringify({ moves: "x".repeat(5000) }))).status, 413)
    const statuses = await Promise.all(Array.from({ length: 60 }, () => post("{}").then((response) => response.status)))
    assert.ok(statuses.includes(429))
    assert.equal((await post("{}", { "x-real-ip": "203.0.113.9" })).status, 400, "another visitor is not throttled")

    store.close()
    store = new CensusStore(path)
    assert.deepEqual(store.read().tallies.stillness, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    assert.equal(store.read().since, census.since)
  } finally {
    server.closeAllConnections()
    server.close()
    store.close()
    rmSync(folder, { recursive: true })
  }
})

test("a receipt only works for the question it was given for", () => {
  const store = new CensusStore(":memory:")
  store.apply([{ question: "visit", to: 0, ticket: mine }, { question: "stillness", to: 2, ticket: mine }])
  store.apply([{ question: "visit", to: null, ticket: mine }])
  assert.deepEqual(store.read().tallies, { visit: [0], stillness: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0] })
  store.close()
})

test("a full register still lets people leave", () => {
  const store = new CensusStore(":memory:", 1)
  store.apply([{ question: "visit", to: 0, ticket: mine }])
  assert.equal(store.isFull, true)
  store.apply([{ question: "visit", to: null, ticket: mine }])
  assert.equal(store.isFull, false)
  store.close()
})

test("throttles networks, not addresses", () => {
  assert.equal(networkOf("::ffff:203.0.113.9"), "203.0.113.9")
  assert.equal(networkOf("203.0.113.9"), "203.0.113.9")
  assert.equal(networkOf("2001:db8:1:2::1"), networkOf("2001:db8:1:2:aaaa:bbbb:cccc:dddd"))
  assert.equal(networkOf("2001:db8::1"), "2001:db8:0:0")
  assert.notEqual(networkOf("2001:db8:1:2::1"), networkOf("2001:db8:1:3::1"))
  assert.equal(networkOf("::1"), "0:0:0:0")
})

test("answers to every question fit in one request", () => {
  const moves = Object.entries(QUESTIONS).map(([question, { size }]) => ({ question, to: size - 1, ticket: mine }))
  assert.ok(JSON.stringify({ moves }).length < MAX_BODY)
})
