import type { IncomingMessage, ServerResponse } from "node:http"
import { dirname, join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { type Place, PLACES, TICKET } from "../src/shared/census.ts"
import { isMoment, type Moment } from "../src/shared/moments.ts"
import { addressOf, readBody, Throttle } from "./api.ts"
import { openArchive } from "./archive.ts"
import { Panel, PANEL_PATH } from "./panel.ts"
import { readLock } from "./passphrase.ts"
import { Reports } from "./reports.ts"
import { type Happening, type News, Thread } from "./thread.ts"
import { Visits } from "./visits.ts"
import { isBaited, parseLetter, parseOpinion, Writings } from "./writings.ts"

export const VISIT_PATH = "/api/visit"
export const OPINION_PATH = "/api/opinion"
export const GUESTBOOK_PATH = "/api/guestbook"
/** An open page calls three times a minute, and once more for each step. A whole school can share one address. */
const MAX_VISITS_PER_MINUTE = 240
const MAX_OPINIONS_PER_MINUTE = 12
/** The book is read more than it is written in. */
const MAX_LETTERS_PER_MINUTE = 4
const MAX_READS_PER_MINUTE = 60

export type VisitCall =
  | { kind: "beat"; page: string; place: Place; stage: number; visitor: string | null }
  | { kind: "leave"; page: string }
  | { kind: "find"; page: string; moment: Moment }
  | { kind: "about" | "forget"; visitor: string }

const isNumber = (value: unknown): value is string => typeof value === "string" && TICKET.test(value)

/** Reads what a page says about itself. Null when it makes no sense. */
export function parseVisit(text: string): VisitCall | null {
  let body: Record<string, unknown>
  try {
    body = Object(JSON.parse(text)) as Record<string, unknown>
  } catch {
    return null
  }
  const { page, place = null, stage = 0, visitor = null, found, about, forget } = body
  if (isNumber(forget)) return { kind: "forget", visitor: forget }
  if (isNumber(about)) return { kind: "about", visitor: about }
  if (!isNumber(page)) return null
  if (found !== undefined) return isMoment(found) ? { kind: "find", page, moment: found } : null
  if (place === null) return { kind: "leave", page }
  if (!PLACES.includes(place as Place) || !Number.isSafeInteger(stage) || (visitor !== null && !isNumber(visitor))) return null
  return { kind: "beat", page, place: place as Place, stage: stage as number, visitor }
}

export interface Desk {
  /** Returns false for the requests that are not for the desk. */
  answer: (request: IncomingMessage, response: ServerResponse) => Promise<boolean>
  close: () => void
}

/** The visits live next to the register, and never in it. */
export function visitsFileFor(census: string): string {
  return process.env.LABS_VISITS ?? (census === ":memory:" ? census : join(dirname(census), "visits.sqlite"))
}

/** Tells again what happened lately, after a restart. */
function remember(database: DatabaseSync, thread: Thread, since: number): void {
  const news: { at: number; news: News }[] = []
  const add = (sql: string, tell: (row: Record<string, unknown>) => News) => {
    for (const row of database.prepare(sql).all(since)) news.push({ at: Number(row.at), news: tell(row) })
  }
  const whoOf = (row: Record<string, unknown>) => (row.star === null ? null : { id: Number(row.visitor), star: Number(row.star), color: Number(row.color), rank: Number(row.rank) })
  add("SELECT visitor, place, started AS at, visits, star, color, rank FROM stay JOIN visitor ON visitor.id = stay.visitor WHERE started >= ? ORDER BY started DESC LIMIT 100", (row) => ({ kind: "enter", who: whoOf(row), place: row.place as Place, visits: Number(row.visits), isBack: false }))
  add("SELECT opinion.id, place, liked, mark, comment, visitor, at, star, color, rank FROM opinion LEFT JOIN visitor ON visitor.id = opinion.visitor WHERE at >= ? ORDER BY at DESC LIMIT 100", (row) => ({
    kind: "opinion",
    who: whoOf(row),
    place: row.place as Place,
    opinion: Number(row.id),
    liked: Boolean(row.liked),
    mark: row.mark === null ? null : Number(row.mark),
    comment: String(row.comment),
  }))
  add("SELECT id, text, signature, at FROM message WHERE at >= ? ORDER BY at DESC LIMIT 50", (row) => ({ kind: "message", who: null, message: Number(row.id), text: String(row.text), signature: String(row.signature) }))
  for (const { at, news: item } of news.sort((one, other) => one.at - other.at)) thread.tell(item, at)
}

/**
 * Where the visits, the opinions and the guestbook arrive, and where the panel of the author reads them.
 * Without a key there is no panel, and nothing says that there could be one.
 */
export function createDesk({ file, key }: { file: string; key?: string }): Desk {
  const database = openArchive(file)
  const thread = new Thread()
  const visits = new Visits(database, thread)
  const stop = visits.start()
  const writings = new Writings(database)
  const lock = readLock(key)
  if (key && !lock) console.error("LABS_PANEL illisible : la régie reste fermée.")
  remember(database, thread, Date.now() - 2 * 86_400_000)
  const panel = lock && new Panel({ lock, visits, thread, writings, reports: new Reports(database) })
  const throttles = { [VISIT_PATH]: new Throttle(MAX_VISITS_PER_MINUTE), [OPINION_PATH]: new Throttle(MAX_OPINIONS_PER_MINUTE), [GUESTBOOK_PATH]: new Throttle(MAX_LETTERS_PER_MINUTE) }
  const reads = new Throttle(MAX_READS_PER_MINUTE)

  const receive = {
    [VISIT_PATH]: (text: string): [number, unknown] => {
      const call = parseVisit(text)
      if (!call) return [400, { error: "Visite illisible." }]
      if (call.kind === "beat") visits.enter(call.page, call.place, call.stage, call.visitor)
      if (call.kind === "leave") visits.leave(call.page)
      if (call.kind === "find") visits.found(call.page, call.moment)
      if (call.kind === "forget") visits.forget(call.visitor)
      return [200, call.kind === "about" ? { known: visits.acquaintance(call.visitor) } : {}]
    },
    [OPINION_PATH]: (text: string): [number, unknown] => {
      const opinion = parseOpinion(text)
      if ("refusal" in opinion) return [400, opinion]
      const who = opinion.number === null ? null : visits.idOf(opinion.number)
      const outcome = writings.give(opinion, who?.id ?? null)
      if (typeof outcome === "string") return [503, { refusal: outcome }]
      const { id, isKept } = outcome
      const isAbout = (happening: Happening) => happening.kind === "opinion" && happening.opinion === id
      thread.drop(isAbout)
      if (isKept) thread.tell({ kind: "opinion", who, place: opinion.place, opinion: id, liked: opinion.liked, mark: opinion.mark, comment: opinion.comment })
      return [200, { isKept }]
    },
    [GUESTBOOK_PATH]: (text: string): [number, unknown] => {
      const { takeBack } = Object(tryParse(text)) as { takeBack?: unknown }
      if (isNumber(takeBack)) {
        const id = writings.takeBack(takeBack)
        if (id !== null) thread.drop((happening) => happening.kind === "message" && happening.message === id)
        return [200, {}]
      }
      if (isBaited(text)) return [200, { id: 0, day: new Date().toISOString().slice(0, 10) }]
      const letter = parseLetter(text)
      if ("refusal" in letter) return [400, letter]
      const outcome = writings.write(letter)
      if (typeof outcome === "string") return [outcome === "full" ? 503 : 400, { refusal: outcome }]
      thread.tell({ kind: "message", who: null, message: outcome.id, text: letter.text, signature: letter.signature })
      return [200, outcome]
    },
  }

  const answer: Desk["answer"] = async (request, response) => {
    const [path, query = ""] = (request.url ?? "").split("?")
    if (panel && path.startsWith(`${PANEL_PATH}/`)) {
      await panel.answer(request, response)
      return true
    }
    if (path !== VISIT_PATH && path !== OPINION_PATH && path !== GUESTBOOK_PATH) return false
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" })
      response.end(JSON.stringify(body))
      return true
    }
    if (request.method === "GET" && path === GUESTBOOK_PATH) {
      if (!reads.allows(addressOf(request))) return send(429, { refusal: "often" })
      return send(200, { ...writings.read(Number(new URLSearchParams(query).get("before")) || undefined), pen: writings.createPen() })
    }
    if (request.method !== "POST") {
      response.setHeader("allow", path === GUESTBOOK_PATH ? "GET, POST" : "POST")
      return send(405, { error: "Méthode refusée." })
    }
    const site = request.headers["sec-fetch-site"]
    if (site && site !== "same-origin") return send(403, { error: "Origine refusée." })
    if (!request.headers["content-type"]?.startsWith("application/json")) return send(415, { error: "Du JSON est attendu." })
    if (!throttles[path].allows(addressOf(request))) return send(429, { refusal: "often" })
    const text = await readBody(request)
    if (text === null) {
      response.setHeader("connection", "close")
      return send(413, { refusal: "long" })
    }
    return send(...receive[path](text))
  }

  return {
    answer,
    close: () => {
      stop()
      panel?.close()
      visits.close()
      database.close()
    },
  }
}

/** Same thing for the server: if the file cannot be opened, the register and the experiences go on without the desk. */
export function openDesk(parts: { file: string; key?: string }): Desk {
  try {
    return createDesk(parts)
  } catch (error) {
    console.error(error)
    return { answer: async () => false, close: () => {} }
  }
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
