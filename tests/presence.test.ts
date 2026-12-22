import assert from "node:assert/strict"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { test } from "node:test"
import { createCensusApi, parsePresence } from "../server/api.ts"
import { Presence, STAY } from "../server/presence.ts"
import { CensusStore } from "../server/store.ts"
import { describeCompany, describeCrowd, describeTotal } from "../src/shared/attendance.ts"
import { type Attendance, PLACES } from "../src/shared/census.ts"

const mine = "a1".repeat(16)
const theirs = "b2".repeat(16)

test("counts each open page once, where it is now", () => {
  const presence = new Presence()
  presence.enter(mine, "cabinet", 0)
  presence.enter(mine, "cabinet", 10)
  presence.enter(theirs, "microcosm", 20)
  assert.deepEqual(presence.count(30), { cabinet: 1, microcosm: 1 })
  presence.enter(mine, "microcosm", 40)
  assert.deepEqual(presence.count(50), { microcosm: 2 })
  presence.leave(mine)
  presence.leave(mine)
  assert.deepEqual(presence.count(60), { microcosm: 1 })
})

test("forgets the pages that stopped calling, and only them", () => {
  const presence = new Presence()
  presence.enter(mine, "cabinet", 0)
  presence.enter(theirs, "cabinet", 1000)
  presence.enter(mine, "cabinet", STAY - 1)
  assert.deepEqual(presence.count(STAY + 1000), { cabinet: 1 })
  assert.deepEqual(presence.count(2 * STAY), {})
})

test("a flood of pages does not fill the memory", () => {
  const presence = new Presence()
  for (let i = 0; i < 6000; i++) presence.enter(i.toString(16).padStart(32, "0"), "cabinet", 0)
  assert.equal(presence.count(1).cabinet, 5000)
  assert.deepEqual(presence.count(STAY), {})
})

test("refuses anything that is not a page in a known place", () => {
  assert.deepEqual(parsePresence(JSON.stringify({ page: mine, place: "cabinet" })), { page: mine, place: "cabinet" })
  assert.deepEqual(parsePresence(JSON.stringify({ page: mine, place: null })), { page: mine, place: null })
  for (const body of ["{", "null", "[]", "3", JSON.stringify({ page: "short", place: "cabinet" }), JSON.stringify({ page: mine, place: "kitchen" }), JSON.stringify({ page: mine, place: ["cabinet"] })]) {
    assert.equal(parsePresence(body), null, body)
  }
})

test("tells who is there and how many came since the opening", async () => {
  const store = new CensusStore(":memory:")
  const answer = createCensusApi(store)
  const server = createServer((request, response) => void answer(request, response).then((isHandled) => isHandled || response.writeHead(404).end()))
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const call = (body?: unknown, network = "203.0.113.1", headers = {}) =>
    fetch(`${address}/api/presence`, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json", "x-real-ip": network, ...headers }, body: JSON.stringify(body) })
  const read = async (response: Response) => (await response.json()) as Attendance
  try {
    store.apply([{ question: "visit", to: 0, ticket: mine }, { question: "visit", to: 0, ticket: theirs }])
    const first = await read(await call({ page: mine, place: "cabinet" }))
    assert.deepEqual([first.here, first.visitors, first.since], [{ cabinet: 1 }, 2, store.since])
    assert.deepEqual((await read(await call({ page: theirs, place: "drone-swarm" }))).here, { cabinet: 1, "drone-swarm": 1 })
    assert.deepEqual((await read(await call())).here, { cabinet: 1, "drone-swarm": 1 }, "looking does not count")
    assert.deepEqual((await read(await call({ page: mine, place: null }))).here, { "drone-swarm": 1 })
    assert.equal((await call({ page: mine, place: "kitchen" })).status, 400)
    assert.equal((await call({ page: mine, place: "cabinet" }, undefined, { "sec-fetch-site": "cross-site" })).status, 403)
    assert.equal((await fetch(`${address}/api/presence`, { method: "DELETE" })).status, 405)

    // Neither the calls of a busy network nor its limit touch the register or the neighbours.
    const statuses: number[] = []
    for (let i = 0; i < 13; i++) statuses.push(...(await Promise.all(Array.from({ length: 10 }, async () => (await call({ page: mine, place: "cabinet" }, "198.51.100.7")).status))))
    assert.equal(statuses.filter((status) => status === 200).length, 120)
    assert.equal(statuses.filter((status) => status === 429).length, 10)
    assert.equal((await call({ page: theirs, place: "cabinet" }, "198.51.100.8")).status, 200)
    const vote = { moves: [{ question: "visit", to: 0, ticket: "c3".repeat(16) }] }
    const register = await fetch(`${address}/api/census`, { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "198.51.100.7" }, body: JSON.stringify(vote) })
    assert.equal(register.status, 200)
    assert.equal((await read(await call())).visitors, 3)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    store.close()
  }
})

test("finds words for every crowd", () => {
  const crowd = (here: Attendance["here"], visitors = 3): Attendance => ({ here, visitors, since: "2026-12-22" })
  const sentences = [
    describeCrowd(crowd({ cabinet: 1 }), true),
    describeCrowd(crowd({ cabinet: 1 }), false),
    describeCrowd(crowd({ microcosm: 1 }), false),
    describeCrowd(crowd({ cabinet: 2 }), true),
    describeCrowd(crowd({ microcosm: 2 }), false),
    describeCrowd(crowd({ cabinet: 2, microcosm: 1, "drone-swarm": 2 }), true),
  ]
  assert.equal(new Set(sentences).size, sentences.length)
  assert.match(sentences.at(-1)!, /5.*2.*3/)
  assert.equal(describeCrowd(crowd({}), false), "")
  assert.match(describeTotal(crowd({}, 1)), /^1 visit(or|eur) .*2026/)
  assert.equal(describeTotal(crowd({}, 0)), "")
  assert.equal(describeCompany(crowd({ microcosm: 1 }), "microcosm", true), "")
  assert.match(describeCompany(crowd({ microcosm: 3 }), "microcosm", true), /^2/)
  for (const place of PLACES) assert.equal(describeCompany(crowd({}), place, false), "")
})
