import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { createCensusApi, parseDrive } from "../server/api.ts"
import { Presence } from "../server/presence.ts"
import { RoadStore } from "../server/road.ts"
import { CensusStore } from "../server/store.ts"
import { type Drive, leadDrive, type Line, LINE_LENGTH, SPACING } from "../src/shared/road.ts"

/** Somebody who keeps exactly the same distance all along. */
const steady = (place: number): Drive => leadDrive().map((position) => position - (place + 1) * SPACING * 10)

test("each drive goes behind the previous one, and nowhere else", () => {
  const road = new RoadStore(":memory:")
  assert.deepEqual(road.read(), { line: 1, drives: [] })
  assert.ok(!road.add(1, 1, steady(1)), "nobody in front yet")
  assert.ok(!road.add(2, 0, steady(0)), "another line")
  assert.ok(!road.add(1, 0, steady(0).slice(1)))
  assert.ok(road.add(1, 0, steady(0)))
  assert.ok(!road.add(1, 0, steady(0)), "the place is taken")
  assert.ok(road.add(1, 1, steady(1)))
  assert.equal(road.read().drives.length, 2)
  road.close()
})

test("a full line gives way to a new one, and survives a restart", () => {
  const directory = mkdtempSync(join(tmpdir(), "labs-"))
  const file = join(directory, "road.sqlite")
  try {
    const road = new RoadStore(file)
    for (let place = 0; place < LINE_LENGTH; place++) assert.ok(road.add(1, place, steady(place)))
    assert.deepEqual(road.read(), { line: 2, drives: [] })
    road.close()
    const full = new RoadStore(file)
    assert.deepEqual(full.read(), { line: 2, drives: [] }, "restarted right after the last drive")
    assert.ok(full.add(2, 0, steady(0)))
    full.close()
    const again = new RoadStore(file)
    assert.deepEqual(again.read(), { line: 2, drives: [steady(0)] })
    again.close()
  } finally {
    rmSync(directory, { recursive: true })
  }
})

test("reads a drive only when it looks like one", () => {
  assert.ok(parseDrive(JSON.stringify({ line: 1, place: 0, drive: [1] })))
  for (const body of ["{", "null", "3", JSON.stringify({ line: "1", place: 0, drive: [] }), JSON.stringify({ line: 1, place: 0.5, drive: [] }), JSON.stringify({ line: 1, place: 0, drive: "x" })]) assert.equal(parseDrive(body), null, body)
})

test("the server hands the line over, takes a drive, and shares its file with the census", async () => {
  const directory = mkdtempSync(join(tmpdir(), "labs-"))
  const file = join(directory, "census.sqlite")
  const store = new CensusStore(file)
  const road = new RoadStore(file)
  const answer = createCensusApi(store, new Presence(), road)
  const server = createServer((request, response) => void answer(request, response).then((isHandled) => isHandled || response.writeHead(404).end()))
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/road`
  const send = (body: unknown, headers = {}) => fetch(address, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) })
  try {
    assert.deepEqual(await (await fetch(address)).json(), { line: 1, drives: [] })
    assert.deepEqual(await (await send({ line: 1, place: 0, drive: steady(0) })).json(), { isKept: true })
    assert.deepEqual(await (await send({ line: 1, place: 0, drive: steady(0) })).json(), { isKept: false })
    assert.equal((await send({ line: 1 })).status, 400)
    assert.equal((await send({ line: 1, place: 1, drive: steady(1) }, { "sec-fetch-site": "cross-site" })).status, 403)
    assert.equal(((await (await fetch(address)).json()) as Line).drives.length, 1)
    assert.ok(!store.isFull)
  } finally {
    server.close()
    server.closeAllConnections()
    road.close()
    store.close()
    rmSync(directory, { recursive: true })
  }
})
