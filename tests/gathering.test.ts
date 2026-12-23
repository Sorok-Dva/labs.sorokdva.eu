import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { test } from "node:test"
import { createCensusApi, parsePresence } from "../server/api.ts"
import { Feed } from "../server/feed.ts"
import { Gatherings, LEAD, TOGETHER, weigh } from "../server/gathering.ts"
import { Presence } from "../server/presence.ts"
import { CensusStore } from "../server/store.ts"
import { BONDS, FIGURE, placeLight, secondOf } from "../src/gathering/dance.ts"
import { MELODY, noteOf } from "../src/gathering/melody.ts"
import { describeKeepsake } from "../src/shared/attendance.ts"
import type { Attendance } from "../src/shared/census.ts"
import { ACTS, END, LIGHTS, MAX_AGO } from "../src/shared/gathering.ts"

const MINUTE = 60_000
const BEAT = 20_000
const idOf = (i: number) => i.toString(16).padStart(32, "0")

/** A cabinet with its own clock, and as many visitors as needed. */
function open({ rest, settle, store = new CensusStore(":memory:") }: { rest?: number; settle?: number; store?: CensusStore } = {}) {
  const presence = new Presence()
  const said: string[] = []
  const witness = { gathered: (times: number) => void said.push(`gathered ${times}`), parted: (hands: number, touches: number, hasChorus: boolean) => void said.push(`parted ${hands} ${touches} ${hasChorus}`) }
  const gatherings = new Gatherings(presence, store, witness, { rest, settle, now: 0 })
  const cabinet = {
    store,
    presence,
    gatherings,
    said,
    now: 0,
    /** One call from a page, that made a gesture `ago` milliseconds earlier. */
    call(i: number, { network = `n${i}`, ago }: { network?: string; ago?: number } = {}) {
      presence.enter(idOf(i), "cabinet", cabinet.now)
      gatherings.enter(idOf(i), network, ago, cabinet.now)
      return gatherings.read(idOf(i), cabinet.now)
    },
    /** Everybody calls, as pages do. */
    round(pages: number, network?: (i: number) => string) {
      for (let i = 0; i < pages; i++) cabinet.call(i, { network: network?.(i) })
    },
    /** The same people stay for a while. */
    stay(pages: number, duration: number, network?: (i: number) => string) {
      for (const end = cabinet.now + duration; cabinet.now < end; cabinet.now += BEAT) cabinet.round(pages, network)
    },
    /** A crowd comes in, and the lights are there. */
    begin(pages = LIGHTS) {
      cabinet.round(pages)
      cabinet.round(pages)
      assert.ok(gatherings.isOn)
      cabinet.now += LEAD
    },
  }
  return cabinet
}

test("starts with enough people, not with one less, and leaves everybody the time to get ready", () => {
  const cabinet = open()
  cabinet.stay(LIGHTS - 1, 5 * MINUTE)
  assert.equal(cabinet.gatherings.isOn, false)
  assert.equal(cabinet.gatherings.read(idOf(0), cabinet.now), undefined)
  cabinet.call(LIGHTS - 1)
  const state = cabinet.gatherings.read(idOf(0), cabinet.now)!
  assert.deepEqual([state.at, state.pace, state.times], [-LEAD, LEAD, 1])
  assert.ok(LEAD > BEAT, "a page that has just called hears about it before the start")
  assert.deepEqual(cabinet.said, ["gathered 1"])
})

test("happens without anybody to tell it to", () => {
  const presence = new Presence()
  const store = new CensusStore(":memory:")
  const gatherings = new Gatherings(presence, store, null, { now: 0 })
  for (let round = 0; round < 2; round++)
    for (let i = 0; i < LIGHTS; i++) {
      presence.enter(idOf(i), "cabinet", 0)
      gatherings.enter(idOf(i), `n${i}`, undefined, 0)
    }
  assert.equal(gatherings.read(null, 0)?.times, 1)
  assert.equal(store.gathered?.times, 1)
})

test("a crowd that comes and goes around the number does not start it twice", () => {
  const cabinet = open()
  cabinet.begin()
  for (let minute = 0; minute < 180; minute++) {
    cabinet.presence.leave(idOf(LIGHTS - 1))
    cabinet.stay(LIGHTS - 1, BEAT)
    cabinet.stay(LIGHTS + 1, 2 * BEAT)
  }
  assert.deepEqual(cabinet.said, ["gathered 1", "parted 0 0 false"])
})

test("comes back another time, once people have gone home and some time has passed", () => {
  const cabinet = open()
  cabinet.begin()
  cabinet.now += END
  // They leave at once, and come back too early.
  cabinet.stay(12, 5 * MINUTE)
  cabinet.stay(LIGHTS, 5 * MINUTE)
  assert.equal(cabinet.gatherings.isOn, false)
  cabinet.stay(12, 42 * MINUTE)
  cabinet.stay(LIGHTS, MINUTE)
  assert.equal(cabinet.gatherings.isOn, true)
  assert.deepEqual(cabinet.said, ["gathered 1", "parted 0 0 false", "gathered 2"])
})

test("a restart of the server is not a new crowd", () => {
  const store = new CensusStore(":memory:")
  store.gather("2027-01-03")
  const cabinet = open({ store })
  // Pages come back one after the other: for a moment, there are few of them.
  for (let i = 0; i < 60; i++) {
    cabinet.now += 300
    cabinet.call(i)
  }
  cabinet.stay(60, 10 * MINUTE)
  assert.equal(cabinet.gatherings.isOn, false)
  cabinet.now += MINUTE
  cabinet.stay(5, MINUTE)
  cabinet.stay(60, MINUTE)
  assert.equal(cabinet.gatherings.isOn, true)
  assert.deepEqual(store.gathered, { first: "2027-01-03", times: 2 })
})

test("somebody alone cannot make a crowd", () => {
  const cabinet = open()
  cabinet.stay(1000, 5 * MINUTE, () => "home")
  assert.equal(cabinet.gatherings.isOn, false, "a thousand tabs")
  cabinet.stay(1000, 5 * MINUTE, (i) => ["home", "phone", "work"][i % 3])
  assert.equal(cabinet.gatherings.isOn, false, "three connections")
  assert.equal(weigh([]), 0)
  assert.equal(weigh(["home"]), 0)
})

test("a school and a few homes are a crowd", () => {
  const cabinet = open()
  cabinet.stay(LIGHTS, MINUTE, (i) => (i < 30 ? "school" : `n${i}`))
  assert.equal(cabinet.gatherings.isOn, true)
})

test("networks are only looked at when many people are there, and forgotten at the start", () => {
  const cabinet = open()
  const networks = () => (cabinet.gatherings as unknown as { networks: Map<string, string> }).networks.size
  cabinet.stay(29, MINUTE)
  assert.equal(networks(), 0)
  cabinet.stay(35, MINUTE)
  assert.equal(networks(), 35)
  // The others come and go, the crowd stays the same.
  for (let i = 100; i < 200; i++) {
    cabinet.presence.leave(idOf(i - 1))
    cabinet.call(i)
  }
  assert.equal(networks(), 36)
  cabinet.presence.leave(idOf(199))
  cabinet.now += 2 * MINUTE
  cabinet.round(10)
  assert.equal(networks(), 0, "they have gone")
  cabinet.begin()
  assert.equal(networks(), 0)
  cabinet.stay(LIGHTS, 10 * MINUTE)
  assert.equal(networks(), 0)
})

test("everybody gets a light, and nobody is alone in the dark", () => {
  const cabinet = open()
  cabinet.begin()
  const lights = Array.from({ length: LIGHTS }, (_, i) => cabinet.call(i)!.light!)
  assert.equal(new Set(lights).size, LIGHTS, "one each")

  // Latecomers share, evenly.
  for (let i = LIGHTS; i < 200; i++) cabinet.call(i)
  const { lights: shared, people } = cabinet.gatherings.read(null, cabinet.now)!
  assert.deepEqual([shared.reduce((a, b) => a + b), people], [200, 200])
  assert.ok(Math.max(...shared) - Math.min(...shared) <= 1)
  assert.equal(cabinet.call(3)!.light, lights[3], "nobody loses theirs")
  assert.equal(cabinet.gatherings.read(null, cabinet.now)!.light, undefined, "whoever only looks has none")
})

test("a light left alone is taken over by the next one to arrive, and found again by whoever comes back", () => {
  const cabinet = open()
  cabinet.begin()
  cabinet.round(LIGHTS)
  const { light } = cabinet.call(7)!
  cabinet.presence.leave(idOf(7))
  assert.equal(cabinet.gatherings.read(null, cabinet.now)!.lights[light!], 0)
  assert.equal(cabinet.call(500)!.light, light)
  assert.equal(cabinet.call(7)!.light, light)
  assert.equal(cabinet.gatherings.read(null, cabinet.now)!.lights[light!], 2)
})

test("a gesture is seen by the others, at the moment it was made", () => {
  const cabinet = open()
  cabinet.begin()
  cabinet.now += 20_000
  const { light } = cabinet.call(1, { ago: 700 })!
  assert.deepEqual(cabinet.call(2)!.rings, [[light, 19_300]])
  assert.equal(cabinet.call(2)!.touches, 1)
  cabinet.now += 15_000
  assert.deepEqual(cabinet.call(2)!.rings, [], "old gestures are not told again")
})

test("frantic pages do not count for more than quick hands", () => {
  const cabinet = open()
  cabinet.begin()
  cabinet.now += 20_000
  for (let i = 0; i < 1000; i++) {
    cabinet.now += 10
    cabinet.call(1, { ago: 0 })
  }
  assert.ok(cabinet.gatherings.read(null, cabinet.now)!.touches <= 15)
  assert.equal(cabinet.gatherings.read(null, cabinet.now)!.chorus, null)
  // Nor do those who claim to have done it before the start, or much later.
  const before = cabinet.gatherings.read(null, cabinet.now)!.touches
  cabinet.call(2, { ago: MAX_AGO * 9 })
  assert.equal(cabinet.gatherings.read(null, cabinet.now)!.touches, before)
})

test("something more happens when most of them do it together, and only then", () => {
  const cabinet = open()
  cabinet.begin()
  cabinet.stay(LIGHTS, 2 * BEAT)
  cabinet.now += 13_000
  for (let i = 0; i < LIGHTS / 2 - 1; i++) cabinet.call(i, { ago: i * 100 })
  assert.equal(cabinet.gatherings.read(null, cabinet.now)!.chorus, null)
  cabinet.now += TOGETHER + 3000
  for (let i = 0; i < LIGHTS / 2 - 1; i++) cabinet.call(i, { ago: 0 })
  assert.equal(cabinet.gatherings.read(null, cabinet.now)!.chorus, null)
  cabinet.call(LIGHTS - 1, { ago: 0 })
  assert.equal(cabinet.gatherings.read(null, cabinet.now)!.chorus, 53_000 + TOGETHER + 3000)
  cabinet.now += END
  cabinet.call(0)
  assert.equal(cabinet.said.at(-1), `parted ${LIGHTS / 2} ${LIGHTS - 1} true`)
})

test("forgets everything afterwards, except the day and the number of times", () => {
  const cabinet = open()
  cabinet.begin()
  cabinet.now += 30_000
  cabinet.call(1, { ago: 0 })
  cabinet.now += END
  assert.equal(cabinet.gatherings.read(idOf(1), cabinet.now), undefined)
  const inside = cabinet.gatherings as unknown as Record<string, { size?: number; length?: number }>
  for (const key of ["networks", "seats", "touched"]) assert.equal(inside[key].size, 0, key)
  for (const key of ["rings", "lastRing"]) assert.equal(inside[key].length, 0, key)
})

test("the register remembers over the years, in the file it already has", () => {
  const file = join(tmpdir(), `labs-gathering-${process.pid}.sqlite`)
  const clean = () => ["", "-wal", "-shm"].forEach((end) => rmSync(file + end, { force: true }))
  clean()
  try {
    const before = new CensusStore(file)
    assert.equal(before.gathered, null)
    before.apply([{ question: "visit", to: 0, ticket: "a1".repeat(16) }])
    before.gather("2027-01-03")
    before.gather("2028-05-06")
    before.close()
    const after = new CensusStore(file)
    assert.deepEqual(after.gathered, { first: "2027-01-03", times: 2 })
    assert.equal(after.read().tallies.visit?.[0], 1)
    after.close()
    const database = new DatabaseSync(file)
    assert.deepEqual(database.prepare("SELECT key FROM meta ORDER BY key").all().map(({ key }) => key), ["gathered-first", "gathered-times", "since"], "nothing else is written")
    database.close()
  } finally {
    clean()
  }
})

test("the feed tells it in two lines, even in the middle of a flood", async () => {
  const messages: string[] = []
  const feed = new Feed("https://example.test/secret", async (_, body) => {
    messages.push(JSON.parse(body).embeds[0].description)
    return { status: 204, retryAfter: 0 }
  })
  for (let i = 0; i < 500; i++) feed.drove()
  feed.gathered(1)
  feed.parted(23, 1234, true)
  feed.gathered(3)
  feed.parted(1, 1, false)
  feed.parted(0, 0, false)
  for (let i = 0; i < 40 && !messages.some((message) => message.includes("osé")); i++) await feed.flush()
  const text = messages.join("\n")
  assert.match(text, /en même temps\.\*\* Les étoiles se rallument, pour la première fois\./)
  assert.match(text, /23 personnes ont fait briller la leur, 1.234 fois en tout\. \*\*Elles ont même brillé toutes ensemble/)
  assert.match(text, /pour la 3e fois/)
  assert.match(text, /Une seule personne/)
  assert.match(text, /Personne n’a osé/)
  assert.doesNotMatch(text, /undefined|NaN|null/)
})

test("a gesture is only an age", () => {
  const read = (touched: unknown) => parsePresence(JSON.stringify({ page: idOf(1), place: "cabinet", touched }))
  assert.equal(read(0)?.touched, 0)
  assert.equal(read(MAX_AGO)?.touched, MAX_AGO)
  for (const touched of [-1, 0.5, MAX_AGO + 1, "12", null, [3], { x: 1 }, true]) assert.equal(read(touched), null, JSON.stringify(touched))
})

test("the server tells pages of any age what they need, and nothing about the others", async () => {
  const store = new CensusStore(":memory:")
  const answer = createCensusApi(store)
  const server = createServer((request, response) => void answer(request, response).then((isHandled) => isHandled || response.writeHead(404).end()))
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/presence`
  const call = async (i: number, body: object = {}, network = `198.51.100.${i}`) => {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-real-ip": network }, body: JSON.stringify({ page: idOf(i), place: "cabinet", ...body }) })
    return { status: response.status, attendance: (await response.json()) as Attendance }
  }
  try {
    const quiet = await call(1)
    assert.deepEqual(Object.keys(quiet.attendance).sort(), ["here", "since", "visitors"], "an ordinary day is the same as before")
    for (let round = 0; round < 2; round++) for (let i = 1; i <= LIGHTS; i++) await call(i)
    const { attendance } = await call(1)
    assert.deepEqual(attendance.here, { cabinet: LIGHTS })
    assert.equal(attendance.gathering?.times, 1)
    assert.equal(attendance.gathered, undefined, "it is not a memory yet")
    const text = JSON.stringify(attendance)
    assert.ok(!text.includes("198.51"))
    for (let i = 1; i <= LIGHTS; i++) assert.ok(!text.includes(idOf(i)))
    // Whoever is not counted sees it, without a light.
    const looking = (await (await fetch(url)).json()) as Attendance
    assert.ok(looking.gathering && looking.gathering.light === undefined)
    // An office behind one address can follow at the pace it is asked to.
    const statuses: number[] = []
    for (let i = 0; i < 30; i++) statuses.push(...(await Promise.all(Array.from({ length: 10 }, async () => (await call(1, { touched: 0 }, "203.0.113.9")).status))))
    assert.ok(statuses.every((status) => status === 200))
  } finally {
    await new Promise((resolve) => server.close(resolve))
    store.close()
  }
})

test("the answer stays small with two hundred people", () => {
  const cabinet = open()
  cabinet.begin(200)
  cabinet.now += 20_000
  for (let step = 0; step < 6; step++) {
    cabinet.now += 1000
    for (let i = 0; i < 200; i++) cabinet.call(i, { ago: Math.floor((i / 200) * 1000) })
  }
  assert.ok(JSON.stringify(cabinet.gatherings.read(idOf(1), cabinet.now)).length < 2600)
})

test("the lights stay on the page, on any screen, and end up in their figure", () => {
  assert.deepEqual([FIGURE.length, new Set(FIGURE.map(String)).size], [LIGHTS, LIGHTS])
  assert.ok(BONDS.length >= LIGHTS - 6 && BONDS.every(([from, to]) => from >= 0 && to >= 0 && from !== to))
  for (const [width, height] of [[1440, 900], [390, 844], [844, 390], [320, 568], [2560, 1080]])
    for (const isStill of [false, true]) {
      const stage = { width, height, top: 60, isStill }
      for (let at = ACTS.yours; at < ACTS.farewell; at += 500)
        for (let light = 0; light < LIGHTS; light++) {
          const { x, y, presence } = placeLight(stage, light, at)
          assert.ok(x > 0 && x < width && y > 30 && y < height && presence >= 0 && presence <= 1, `${width}×${height}, ${light} at ${at}: ${x}, ${y}`)
        }
      const places = Array.from({ length: LIGHTS }, (_, light) => placeLight(stage, light, ACTS.question))
      assert.equal(new Set(places.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`)).size, LIGHTS)
      assert.ok(Array.from({ length: LIGHTS }, (_, light) => placeLight(stage, light, END)).every(({ presence }) => presence === 0))
    }
})

test("each light has its note and its second", () => {
  assert.equal(MELODY.length, LIGHTS)
  assert.deepEqual([secondOf(0), secondOf(LIGHTS)], [ACTS.round, ACTS.together])
  for (let light = 0; light < LIGHTS; light++) for (let at = 0; at < END; at += 1000) assert.ok(noteOf(light, at) >= 60 && noteOf(light, at) <= 96)
})

test("what is left of it is told in one line, and only if it ever happened", () => {
  const attendance: Attendance = { here: {}, visitors: 3, since: "2026-12-22" }
  assert.equal(describeKeepsake(attendance, true), "")
  const once = describeKeepsake({ ...attendance, gathered: { first: "2027-01-03", times: 1 } }, false)
  assert.match(once, /42.*2027/)
  assert.ok(describeKeepsake({ ...attendance, gathered: { first: "2027-01-03", times: 3 } }, true).length > once.length)
})
