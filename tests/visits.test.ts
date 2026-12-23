import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { test } from "node:test"
import { openArchive } from "../server/archive.ts"
import { parseVisit } from "../server/desk.ts"
import { medianOf, Reports } from "../server/reports.ts"
import { CensusStore } from "../server/store.ts"
import { Thread } from "../server/thread.ts"
import { GONE, HOUR, NEW_VISIT, OVER, SPANS, Visits } from "../server/visits.ts"
import { aliasOf, COLORS, nameOf, STARS } from "../src/shared/alias.ts"
import { DETAIL_DAYS } from "../src/shared/consent.ts"

const DAY = 24 * HOUR
const NOON = Date.parse("2026-03-10T12:00:00Z")
const number = (n: number) => n.toString(16).padStart(32, "0")
const seconds = (n: number) => n * 1000

function setUp(ceilings = {}) {
  const database = openArchive(":memory:")
  const thread = new Thread()
  const visits = new Visits(database, thread, ceilings)
  const count = (table: string) => Number(database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()!.count)
  return { database, thread, visits, reports: new Reports(database), count, kinds: () => thread.recent().map(({ kind }) => kind) }
}

/** Keeps a page open for a while, calling as pages do. */
function stay(visits: Visits, page: string, place: Parameters<Visits["enter"]>[1], visitor: string | null, start: number, length: number, stage = 0): number {
  for (let at = 0; at < length; at += 20) visits.enter(page, place, at ? stage : 0, visitor, start + seconds(at))
  visits.leave(page, start + seconds(length))
  return start + seconds(length)
}

test("somebody who said nothing is seen live and counted, and leaves no trace of themselves", () => {
  const { visits, reports, count, database } = setUp()
  visits.enter(number(1), "microcosm", 0, null, NOON)
  visits.enter(number(1), "microcosm", 3, null, NOON + seconds(20))
  const [light] = visits.here(NOON + seconds(30))
  assert.equal(light.who, null)
  assert.equal(light.place, "microcosm")
  assert.equal(light.stage, 3)
  assert.equal(Math.round(light.seconds), 30)
  visits.leave(number(1), NOON + seconds(40))
  visits.close(NOON + seconds(40))
  assert.equal(count("visitor"), 0)
  assert.equal(count("stay"), 0)
  const report = reports.read("today", "UTC", NOON + HOUR)
  const drop = report.places.find(({ place }) => place === "microcosm")!
  assert.equal(drop.entries, 1)
  assert.equal(drop.seconds, 40)
  assert.deepEqual(drop.stops, [0, 0, 0, 1, 0, 0, 0])
  assert.ok(drop.median! > 30 && drop.median! < 45)
  assert.equal(report.byHour.microcosm!.seconds[12], 40)
  const everything = ["visitor", "stay", "hourly", "ending", "opinion", "message"].map((table) => JSON.stringify(database.prepare(`SELECT * FROM ${table}`).all())).join()
  assert.ok(!everything.includes(number(1)), "the number of a page is never written down")
})

test("two anonymous pages are never tied together", () => {
  const { visits, thread } = setUp()
  visits.enter(number(1), "microcosm", 0, null, NOON)
  visits.leave(number(1), NOON + seconds(5))
  visits.enter(number(2), "le-detour", 0, null, NOON + seconds(5))
  assert.ok(thread.recent().every(({ who }) => who === null))
  assert.ok(thread.recent().every(({ kind }) => kind !== "move"))
})

test("somebody who agreed keeps their time and their visits from one page to the next", () => {
  const { visits, thread, database } = setUp()
  const me = number(0xabcdef)
  let now = stay(visits, number(1), "cabinet", me, NOON, 60)
  now = stay(visits, number(2), "le-detour", me, now + seconds(1), 100, 2)
  const known = visits.acquaintance(me)!
  assert.equal(known.visits, 1)
  assert.equal(Math.round(known.seconds), 160)
  assert.equal(thread.recent().filter(({ kind }) => kind === "enter").length, 1, "one arrival")
  assert.equal(thread.recent().filter(({ kind }) => kind === "move").length, 1, "and one move")
  stay(visits, number(3), "les-echasses", me, now + NEW_VISIT + seconds(1), 40)
  assert.equal(visits.acquaintance(me)!.visits, 2)
  const rows = database.prepare("SELECT place, stage FROM stay ORDER BY id").all()
  assert.deepEqual(rows.map((row) => ({ ...row })), [{ place: "cabinet", stage: 0 }, { place: "le-detour", stage: 2 }, { place: "les-echasses", stage: 0 }])
})

test("the file keeps a print of the number, never the number", () => {
  const folder = mkdtempSync(join(tmpdir(), "labs-"))
  try {
    const database = openArchive(join(folder, "visits.sqlite"))
    const visits = new Visits(database, new Thread())
    const me = "c0ffee00c0ffee00c0ffee00c0ffee42"
    stay(visits, number(7), "microcosm", me, NOON, 60)
    visits.close(NOON + seconds(60))
    database.close()
    const bytes = readFileSync(join(folder, "visits.sqlite"))
    assert.ok(!bytes.includes(me) && !bytes.includes(Buffer.from(me, "hex")) && !bytes.includes(number(7)))
  } finally {
    rmSync(folder, { recursive: true })
  }
})

test("a page that vanishes only counts until its last sign of life, more or less", () => {
  const { visits, reports, kinds } = setUp()
  visits.enter(number(1), "microcosm", 0, null, NOON)
  visits.sweep(NOON + seconds(300))
  assert.equal(visits.here(NOON + seconds(300)).length, 0)
  visits.sweep(NOON + seconds(300) + OVER)
  visits.flush()
  assert.equal(reports.read("today", "UTC", NOON + HOUR).places.find(({ place }) => place === "microcosm")!.seconds, 0)
  assert.deepEqual(kinds(), ["enter", "leave"])
})

test("hiding a page for a moment is not leaving", () => {
  const { visits, kinds } = setUp()
  const me = number(5)
  visits.enter(number(1), "microcosm", 0, me, NOON)
  visits.leave(number(1), NOON + seconds(10))
  visits.sweep(NOON + seconds(10) + GONE / 2)
  visits.enter(number(1), "microcosm", 0, me, NOON + seconds(15) + GONE / 2)
  assert.deepEqual(kinds(), ["enter"])
  visits.leave(number(1), NOON + seconds(60))
  visits.sweep(NOON + seconds(61) + GONE)
  assert.deepEqual(kinds(), ["enter", "leave"])
  visits.enter(number(1), "microcosm", 0, me, NOON + seconds(90) + GONE)
  assert.deepEqual(kinds(), ["enter", "leave", "enter"])
})

test("saying yes in the middle of a page only counts from there, and saying no erases all of it", () => {
  const { visits, thread, count, reports, database } = setUp()
  const me = number(9)
  visits.enter(number(1), "microcosm", 1, null, NOON)
  visits.enter(number(1), "microcosm", 1, me, NOON + seconds(20))
  visits.enter(number(1), "microcosm", 2, me, NOON + seconds(40))
  visits.flush()
  assert.equal(database.prepare("SELECT seconds FROM stay").get()!.seconds, 20)
  database.prepare("INSERT INTO opinion (receipt, place, liked, mark, comment, state, visitor, at) VALUES (x'00', 'microcosm', 1, 9, '', 'approved', ?, ?)").run(visits.idOf(me)!.id, NOON)
  assert.ok(visits.forget(me))
  assert.equal(count("visitor"), 0)
  assert.equal(count("stay"), 0)
  assert.equal(count("opinion"), 1)
  assert.equal(database.prepare("SELECT visitor FROM opinion").get()!.visitor, null)
  assert.ok(thread.recent().every(({ who }) => who === null), "the thread forgets as well")
  assert.equal(visits.acquaintance(me), null)
  // The page is still open: it is now somebody among others, and still counts as a whole.
  visits.enter(number(1), "microcosm", 2, null, NOON + seconds(60))
  assert.equal(visits.here(NOON + seconds(60))[0].who, null)
  visits.close(NOON + seconds(60))
  const drop = reports.read("today", "UTC", NOON + HOUR).places.find(({ place }) => place === "microcosm")!
  assert.equal(drop.entries, 1)
  assert.equal(drop.seconds, 60)
  assert.equal(visits.forget(me), null, "nothing left to forget")
})

test("details go after 90 days, numbers after 13 months, and totals stay", () => {
  const { visits, count, reports } = setUp()
  const [early, faithful] = [number(1), number(2)]
  stay(visits, number(11), "microcosm", early, NOON, 60)
  stay(visits, number(12), "microcosm", faithful, NOON, 60)
  visits.close(NOON + seconds(60))
  stay(visits, number(13), "le-detour", faithful, NOON + 80 * DAY, 60)
  visits.close(NOON + 80 * DAY + seconds(60))
  visits.tidy(NOON + DETAIL_DAYS * DAY - HOUR)
  assert.equal(count("stay"), 3)
  visits.tidy(NOON + DETAIL_DAYS * DAY + HOUR)
  assert.equal(count("stay"), 1)
  assert.equal(count("visitor"), 2)
  visits.tidy(Date.parse("2027-04-10T11:00:00Z"))
  assert.equal(count("visitor"), 2)
  visits.tidy(Date.parse("2027-04-10T13:00:00Z"))
  assert.equal(visits.acquaintance(early), null)
  assert.ok(visits.acquaintance(faithful))
  const all = reports.read("all", "UTC", Date.parse("2027-04-10T13:00:00Z"))
  assert.equal(all.totals.entries, 3)
  assert.equal(all.unit, "week")
})

test("a crowd cannot fill the disk, and is still counted", () => {
  const { visits, count, reports } = setUp({ visitors: 5, stays: 8, pages: 40 })
  for (let i = 0; i < 60; i++) visits.enter(number(100 + i), "microcosm", 0, number(1000 + i), NOON)
  assert.equal(count("visitor"), 5)
  assert.equal(visits.here(NOON).length, 40)
  visits.close(NOON + seconds(10))
  assert.equal(reports.read("today", "UTC", NOON + HOUR).totals.entries, 40)
})

test("steps only go forward, and never past the end", () => {
  const { visits } = setUp()
  visits.enter(number(1), "bouchon-fantome", 2, null, NOON)
  visits.enter(number(1), "bouchon-fantome", 1, null, NOON + 1)
  assert.equal(visits.here(NOON + 1)[0].stage, 2)
  visits.enter(number(1), "bouchon-fantome", 99, null, NOON + 2)
  assert.equal(visits.here(NOON + 2)[0].stage, 3)
  visits.enter(number(2), "registre", 4, null, NOON)
  assert.equal(visits.here(NOON + 2).find(({ place }) => place === "registre")!.stage, 0)
})

test("hours and days follow the clock of the author, on both sides of midnight", () => {
  const { visits, reports } = setUp()
  // Half past midnight in Paris is still the day before in Greenwich.
  const late = Date.parse("2026-03-10T23:30:00Z")
  stay(visits, number(1), "microcosm", null, late, 40)
  visits.close(late + seconds(40))
  const paris = reports.read("week", "Europe/Paris", late + HOUR)
  assert.equal(paris.columns.length, 7)
  assert.equal(paris.columns.at(-1), "2026-03-11")
  assert.equal(paris.byDay.microcosm!.entries.at(-1), 1)
  assert.equal(paris.byHour.microcosm!.entries[0], 1)
  assert.equal(reports.read("week", "UTC", late + HOUR).byHour.microcosm!.entries[23], 1)
  assert.equal(reports.read("today", "Europe/Paris", late + HOUR).totals.entries, 1)
  assert.equal(reports.read("today", "Europe/Paris", late + DAY).totals.entries, 0)
})

test("the median falls inside the right length of stay", () => {
  assert.equal(medianOf([0, 0]), null)
  const counts = Array(SPANS.length + 1).fill(0)
  counts[7] = 10
  assert.ok(medianOf(counts)! > 90 && medianOf(counts)! <= 120)
})

test("names are stable, neutral, and told apart when two visitors get the same one", () => {
  const me = "00000000000000000000000000000001"
  assert.deepEqual(aliasOf(me), aliasOf(me))
  assert.equal(nameOf({ star: 0, color: 0 }, "fr"), "Véga ambre")
  assert.equal(nameOf({ star: 0, color: 0 }, "en", 2), "Amber Vega II")
  assert.equal(new Set(STARS.map(([fr]) => fr)).size, STARS.length)
  assert.equal(new Set(COLORS.map(({ hex }) => hex)).size, COLORS.length)
  const { visits } = setUp()
  visits.enter(number(1), "cabinet", 0, `${"0".repeat(12)}${"1".repeat(20)}`, NOON)
  visits.enter(number(2), "cabinet", 0, `${"0".repeat(12)}${"2".repeat(20)}`, NOON)
  assert.deepEqual(visits.here(NOON).map(({ who }) => who!.rank).sort(), [1, 2])
})

test("calls that make no sense are refused", () => {
  assert.equal(parseVisit("nothing"), null)
  assert.equal(parseVisit("null"), null)
  assert.equal(parseVisit(JSON.stringify({ page: number(1), place: "elsewhere" })), null)
  assert.equal(parseVisit(JSON.stringify({ page: number(1), place: "cabinet", visitor: "me" })), null)
  assert.equal(parseVisit(JSON.stringify({ page: number(1), place: "cabinet", stage: 0.5 })), null)
  assert.equal(parseVisit(JSON.stringify({ page: number(1), found: "treasure" })), null)
  assert.deepEqual(parseVisit(JSON.stringify({ page: number(1), place: "cabinet" })), { kind: "beat", page: number(1), place: "cabinet", stage: 0, visitor: null })
  assert.deepEqual(parseVisit(JSON.stringify({ page: number(1) })), { kind: "leave", page: number(1) })
})

test("the register of before opens as it was, next to a file of its own", () => {
  const folder = mkdtempSync(join(tmpdir(), "labs-"))
  const file = join(folder, "census.sqlite")
  try {
    // Written exactly as the first version of the register did.
    const old = new DatabaseSync(file)
    old.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE answer (receipt BLOB PRIMARY KEY, question TEXT NOT NULL, place INTEGER NOT NULL) WITHOUT ROWID;
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
      INSERT INTO meta VALUES ('since', '2025-12-22');
      INSERT INTO answer VALUES (x'0102', 'visit', 0);`)
    old.close()
    const before = new CensusStore(file)
    before.apply([{ question: "visit", to: 0, ticket: number(1) }])
    const tallies = before.read()
    assert.equal(tallies.since, "2025-12-22")
    assert.equal(tallies.tallies.visit![0], 2)
    before.close()
    const database = openArchive(join(folder, "visits.sqlite"))
    stay(new Visits(database, new Thread()), number(1), "microcosm", number(2), NOON, 60)
    database.close()
    const after = new CensusStore(file)
    assert.deepEqual(after.read(), tallies)
    after.close()
    // Opening again brings nothing back to zero, and a file from the future is left alone.
    const again = openArchive(join(folder, "visits.sqlite"))
    assert.equal(again.prepare("SELECT COUNT(*) AS count FROM visitor").get()!.count, 1)
    again.exec("PRAGMA user_version = 99")
    again.close()
    assert.throws(() => openArchive(join(folder, "visits.sqlite")), /trop récent/)
  } finally {
    rmSync(folder, { recursive: true })
  }
})
