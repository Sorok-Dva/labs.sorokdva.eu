import assert from "node:assert/strict"
import { test } from "node:test"
import { openArchive } from "../server/archive.ts"
import { csvCell, Reports } from "../server/reports.ts"
import { isBaited, parseLetter, parseOpinion, PEN_WARMS_UP, Writings } from "../server/writings.ts"
import { hasLink, LONGEST, tidy } from "../src/shared/writing.ts"

const NOON = Date.parse("2026-03-10T12:00:00Z")
const ticket = (n: number) => n.toString(16).padStart(32, "0")

function setUp(ceilings = {}) {
  const database = openArchive(":memory:")
  return { database, writings: new Writings(database, ceilings), reports: new Reports(database) }
}

const opinion = (n: number, extra = {}) => ({ place: "microcosm" as const, ticket: ticket(n), liked: false, mark: null, comment: "", number: null, ...extra })
const letterOf = (writings: Writings, n: number, text = "Merci pour la goutte.", at = NOON) => ({ text, signature: "", ticket: ticket(n), pen: writings.createPen(at - PEN_WARMS_UP) })

test("one opinion per browser and per experience, that can change and be taken back", () => {
  const { writings, reports } = setUp()
  writings.give(opinion(1, { mark: 4 }), null, NOON)
  writings.give(opinion(1, { mark: 9, liked: true }), null, NOON)
  writings.give(opinion(2, { mark: 0 }), null, NOON)
  const read = () => reports.read("today", "UTC", NOON).places.find(({ place }) => place === "microcosm")!
  assert.equal(read().likes, 1)
  assert.equal(read().average, 4.5)
  assert.deepEqual(read().marks, [1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0])
  const outcome = writings.give(opinion(1), null, NOON)
  assert.ok(typeof outcome === "object" && !outcome.isKept)
  assert.equal(read().likes, 0)
  assert.equal(read().average, 0)
})

test("a like, a mark and a few words do not need each other", () => {
  assert.deepEqual(parseOpinion(JSON.stringify({ place: "microcosm", ticket: ticket(1), liked: true })), opinion(1, { liked: true }))
  assert.deepEqual(parseOpinion(JSON.stringify({ place: "microcosm", ticket: ticket(1), mark: 0 })), opinion(1, { mark: 0 }))
  assert.deepEqual(parseOpinion(JSON.stringify({ place: "microcosm", ticket: ticket(1), comment: " oui " })), opinion(1, { comment: "oui" }))
  for (const wrong of [{ mark: 11 }, { mark: 5.5 }, { mark: "9" }, { liked: 1 }, { place: "cabinet" }, { ticket: "x" }, { visitor: "x" }, { comment: 3 }]) {
    assert.deepEqual(parseOpinion(JSON.stringify({ place: "microcosm", ticket: ticket(1), ...wrong })), { refusal: "unreadable" }, JSON.stringify(wrong))
  }
  assert.deepEqual(parseOpinion(JSON.stringify({ place: "microcosm", ticket: ticket(1), comment: "a".repeat(LONGEST.comment + 1) })), { refusal: "long" })
})

test("a comment waits to be read, and what the author decided holds until it changes", () => {
  const { writings, reports } = setUp()
  writings.give(opinion(1, { comment: "Trop long." }), null, NOON)
  assert.deepEqual(writings.waiting(), { comments: 1, messages: 0 })
  const [{ id }] = reports.writings("comment", "waiting").writings
  assert.ok(writings.judge("comment", id, "hidden"))
  writings.give(opinion(1, { comment: "Trop long.", mark: 3 }), null, NOON)
  assert.equal(reports.writings("comment", null).writings[0].state, "hidden")
  writings.give(opinion(1, { comment: "Bien en fait.", mark: 8 }), null, NOON)
  assert.equal(reports.writings("comment", null).writings[0].state, "waiting")
  assert.ok(writings.judge("comment", id, "deleted"))
  assert.equal(reports.writings("comment", null).writings.length, 0)
  assert.equal(reports.read("today", "UTC", NOON).totals.opinions, 1, "the mark stays")
})

test("nobody reads a message before the author does", () => {
  const { writings, reports } = setUp()
  const outcome = writings.write(letterOf(writings, 1), NOON)
  assert.ok(typeof outcome === "object")
  assert.equal(outcome.day, "2026-03-10")
  assert.deepEqual(writings.read().messages, [])
  assert.equal(writings.waiting().messages, 1)
  writings.judge("message", outcome.id, "approved")
  assert.equal(writings.answer(outcome.id, "Merci à vous."), "kept")
  assert.deepEqual(writings.read().messages, [{ id: outcome.id, text: "Merci pour la goutte.", signature: "", answer: "Merci à vous.", day: "2026-03-10" }])
  writings.judge("message", outcome.id, "hidden")
  assert.deepEqual(writings.read(), { messages: [], total: 0, hasMore: false })
  assert.equal(reports.writings("message", "hidden").writings.length, 1)
  assert.equal(writings.takeBack(ticket(2)), null, "only with the right receipt")
  assert.equal(writings.takeBack(ticket(1)), outcome.id)
  assert.equal(reports.writings("message", null).writings.length, 0)
})

test("a pen has to be held for a while, works once, and cannot be made at home", () => {
  const { writings } = setUp()
  const pen = writings.createPen(NOON)
  const letter = { text: "Bonjour", signature: "", ticket: ticket(1), pen }
  assert.equal(writings.write(letter, NOON + PEN_WARMS_UP - 1), "early")
  assert.ok(typeof writings.write(letter, NOON + PEN_WARMS_UP) === "object")
  assert.equal(writings.write({ ...letter, ticket: ticket(2) }, NOON + PEN_WARMS_UP), "stale")
  const [start, nonce, signature] = writings.createPen(NOON).split(".")
  const older = (Number.parseInt(start, 36) - 60_000).toString(36)
  assert.equal(writings.write({ ...letter, pen: `${older}.${nonce}.${signature}` }, NOON), "stale")
  for (const wrong of ["", ".", "a.b.c", "é.é"]) assert.equal(writings.write({ ...letter, pen: wrong }, NOON), "stale")
  assert.equal(setUp().writings.write({ ...letter, pen: writings.createPen(NOON - PEN_WARMS_UP) }, NOON), "stale")
  assert.equal(writings.write({ ...letter, ticket: ticket(3), pen: writings.createPen(NOON - 7 * 3_600_000) }, NOON), "stale")
})

test("neither the disk nor the evening of the author can be filled", () => {
  const { writings } = setUp({ messagesPerDay: 3, waiting: 2, opinionsPerDay: 2 })
  assert.ok(typeof writings.write(letterOf(writings, 1), NOON) === "object")
  assert.ok(typeof writings.write(letterOf(writings, 2), NOON) === "object")
  assert.equal(writings.write(letterOf(writings, 3), NOON), "full")
  writings.judge("message", 1, "approved")
  assert.ok(typeof writings.write(letterOf(writings, 3), NOON) === "object")
  writings.judge("message", 2, "approved")
  assert.equal(writings.write(letterOf(writings, 4), NOON), "full")
  assert.ok(typeof writings.write(letterOf(writings, 4, "Demain", NOON + 86_400_000), NOON + 86_400_000) === "object")
  for (const n of [1, 2]) assert.ok(typeof writings.give(opinion(n, { mark: 5 }), null, NOON) === "object")
  assert.equal(writings.give(opinion(3, { mark: 5 }), null, NOON), "full")
  assert.ok(typeof writings.give(opinion(1, { mark: 6 }), null, NOON) === "object", "changing one's mind is always possible")
})

test("addresses and machines stay out of the guestbook, sentences do not", () => {
  const read = (text: string, extra = {}) => parseLetter(JSON.stringify({ text, ticket: ticket(1), pen: "a.b.c", ...extra }))
  for (const link of ["https://a.b", "voir www.a.b", "discord.gg/abc", "moi@la.fr", "[url=x]", "<a href>", "cheap.shop", "EXEMPLE.COM"]) assert.deepEqual(read(link), { refusal: "links" }, link)
  assert.deepEqual(read("Bonjour", { signature: "site.com" }), { refusal: "links" })
  for (const sentence of ["J’ai aimé.Beaucoup", "Note : 9.5/10…", "fin.Me voilà", "C.V. d’un détour"]) assert.ok("text" in read(sentence), sentence)
  assert.deepEqual(read(" \u200b\n "), { refusal: "empty" })
  assert.deepEqual(read("a".repeat(LONGEST.message + 1)), { refusal: "long" })
  assert.deepEqual(read("Bonjour", { signature: "a".repeat(LONGEST.signature + 1) }), { refusal: "long" })
  assert.deepEqual(parseLetter("[]"), { refusal: "unreadable" })
  assert.ok(isBaited(JSON.stringify({ website: "http://a.b" })))
  assert.ok(!isBaited(JSON.stringify({ website: "" })))
  assert.ok(!hasLink("3.14"))
})

test("only words are kept, whatever is sent", () => {
  assert.equal(tidy("a\u202eb\u0000c\ud800\u200b"), "abc")
  assert.equal(tidy("un\r\ndeux\n\n\n\ntrois"), "un\ndeux\n\ntrois")
  assert.equal(tidy("un\ndeux", true), "un deux")
  assert.equal(tidy(`e${"\u0301".repeat(50)}`).normalize("NFD").length <= 6, true)
  assert.equal(tidy(Array(100).fill("a").join("\n")).split("\n").length, 14)
  assert.equal(tidy("👩‍🚀 جميل"), "👩‍🚀 جميل")
  // Nothing is escaped here: what is written comes out as it is, and pages show it as text.
  assert.equal(tidy("<b>gras</b> & co"), "<b>gras</b> & co")
})

test("a spreadsheet never runs what somebody wrote", () => {
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)")
  assert.equal(csvCell(" @cmd"), "' @cmd")
  assert.equal(csvCell('dit "oui";\nou non'), '"dit ""oui"";\nou non"')
  assert.equal(csvCell(-3), "-3")
  assert.equal(csvCell(null), "")
})
