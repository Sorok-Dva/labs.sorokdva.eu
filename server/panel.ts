import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import type { IncomingMessage, ServerResponse } from "node:http"
import { Readable } from "node:stream"
import { nameOf } from "../src/shared/alias.ts"
import { isExperience, STAGES } from "../src/shared/stages.ts"
import { addressOf, networkOf, readBody } from "./api.ts"
import { type Lock, opens } from "./passphrase.ts"
import { csvCell, EXPORT_TABLES, type ExportTable, type Favorite, type Period, PERIODS, type Reports, zoneOf } from "./reports.ts"
import type { Thread } from "./thread.ts"
import { type Here, SPANS, type Visits } from "./visits.ts"
import { type State, STATES, type Writings } from "./writings.ts"

export const PANEL_PATH = "/api/admin"
/** The only site allowed to write here, together with this very computer during development. */
const HOME = "https://labs.sorokdva.eu"
const COOKIE = "__Secure-labs-panel"
export const SESSION_LASTS = 24 * 3_600_000
const MOST_SESSIONS = 8
const TRIES_LAST = 15 * 60_000
export const MOST_TRIES = 5
/** Whoever tries from many networks at once meets this one. */
const MOST_TRIES_EVER = 120
const LONGEST_PASSPHRASE = 200
const MOST_LISTENERS = 8
const BREATH = 1000
/** Proxies cut a line that stays silent for a minute. */
const HEARTBEAT = 15_000
const MOST_SHOWN = 400
const FAVORITES_LAST = 20_000

/** Counts the tries at the door. In memory, by network, and only for a quarter of an hour. */
class Tries {
  private counts = new Map<string, number>()
  private total = 0
  private start = 0

  isAllowed(network: string, now = Date.now()): boolean {
    if (now - this.start > TRIES_LAST) {
      this.counts.clear()
      Object.assign(this, { total: 0, start: now })
    }
    const count = (this.counts.get(network) ?? 0) + 1
    if (count > MOST_TRIES || this.total >= MOST_TRIES_EVER) return false
    this.counts.set(network, count)
    this.total++
    return true
  }

  forgive(network: string): void {
    this.counts.delete(network)
  }
}

const printOf = (token: string) => createHash("sha256").update(token).digest()

/** Open doors, in memory: restarting the server closes them all. */
class Sessions {
  private open: { print: Buffer; until: number }[] = []

  create(now = Date.now()): string {
    const token = randomBytes(32).toString("base64url")
    this.open = [...this.open.filter(({ until }) => until > now), { print: printOf(token), until: now + SESSION_LASTS }].slice(-MOST_SESSIONS)
    return token
  }

  /** When the door closes again, or null if this is not a key. */
  find(token: string | null, now = Date.now()): number | null {
    if (!token) return null
    const print = printOf(token)
    let end: number | null = null
    for (const session of this.open) if (timingSafeEqual(session.print, print) && session.until > now) end = session.until
    return end
  }

  close(token: string | null): void {
    if (!token) return
    const print = printOf(token)
    this.open = this.open.filter((session) => !timingSafeEqual(session.print, print))
  }
}

function tokenOf(request: IncomingMessage): string | null {
  for (const part of (request.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=")
    if (name === COOKIE && value && value.length < 100) return value
  }
  return null
}

/** Whether a request that changes something was sent by the panel itself. */
export function isFromHome({ headers }: Pick<IncomingMessage, "headers">): boolean {
  const { origin } = headers
  const site = headers["sec-fetch-site"]
  if (!origin || (site && site !== "same-origin")) return false
  if (origin === HOME) return true
  return /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(origin) && origin === `http://${headers.host}`
}

export interface PanelParts {
  lock: Lock
  visits: Visits
  thread: Thread
  writings: Writings
  reports: Reports
}

/** What the panel shows of the people present, with what they like most when they agreed to be recognised. */
export type PersonHere = Here & { favorites: Favorite[] }

/** The room behind the furniture, for the author only. */
export class Panel {
  private readonly parts: PanelParts
  private readonly tries = new Tries()
  private readonly sessions = new Sessions()
  private readonly lines = new Set<{ response: ServerResponse; until: number }>()
  private readonly heartbeat: NodeJS.Timeout
  /** One passphrase is checked at a time, however many are tried. */
  private checking: Promise<unknown> = Promise.resolve()
  private soon: NodeJS.Timeout | null = null
  private lastSent = 0
  private readonly favorites = new Map<number, { list: Favorite[]; until: number }>()

  constructor(parts: PanelParts) {
    this.parts = parts
    parts.visits.onChange = () => this.stir()
    parts.thread.listen((happening) => {
      if (happening) this.say("news", happening)
      else this.say("thread", parts.thread.recent())
      if (happening?.kind === "opinion" && happening.who) this.favorites.delete(happening.who.id)
      this.stir()
    })
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT)
    this.heartbeat.unref()
  }

  close(): void {
    clearInterval(this.heartbeat)
    if (this.soon) clearTimeout(this.soon)
    for (const { response } of this.lines) response.end()
    this.lines.clear()
  }

  async answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "", "http://panel")
    const path = url.pathname.slice(PANEL_PATH.length + 1)
    const method = request.method ?? "GET"
    const send = (status: number, body: unknown = {}) => {
      response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" })
      response.end(JSON.stringify(body))
    }
    let body: Record<string, unknown> = {}
    if (method !== "GET") {
      if (!isFromHome(request)) return send(403, { error: "Refusé." })
      if (method !== "DELETE") {
        if (!request.headers["content-type"]?.startsWith("application/json")) return send(415, { error: "Refusé." })
        const text = await readBody(request)
        if (text === null) {
          response.setHeader("connection", "close")
          return send(413, { error: "Trop long." })
        }
        try {
          body = Object(JSON.parse(text)) as Record<string, unknown>
        } catch {
          return send(400, { error: "Illisible." })
        }
      }
    }
    const token = tokenOf(request)
    const until = this.sessions.find(token)

    if (path === "session") {
      if (method === "GET") return until ? send(200, { until }) : send(401)
      if (method === "POST") return this.enter(request, response, body.passphrase, send)
      if (method === "DELETE") {
        this.sessions.close(token)
        for (const line of this.lines) if (line.until === until) line.response.end()
        response.setHeader("set-cookie", this.cookie("", 0))
        return send(200)
      }
      return send(405, { error: "Refusé." })
    }
    if (!until) return send(401, { error: "Refusé." })

    const { reports, writings, thread } = this.parts
    if (path === "writings" && method === "POST") return this.judge(body, send)
    if (method !== "GET") return send(405, { error: "Refusé." })
    // Everything read here is up to date with what is still in memory.
    this.parts.visits.flush()
    const chosen = <T extends string>(name: string, among: readonly T[], otherwise: T): T => {
      const value = url.searchParams.get(name) as T
      return among.includes(value) ? value : otherwise
    }
    if (path === "live") return this.connect(request, response, until, send)
    if (path === "report") return send(200, reports.read(chosen<Period>("period", PERIODS, "today"), zoneOf(url.searchParams.get("zone"))))
    if (path === "visitors") return send(200, reports.visitors(chosen("order", ["last", "seconds", "visits"], "last")))
    if (path === "visitor") {
      const visitor = reports.visitor(Number(url.searchParams.get("id")) || 0)
      return visitor ? send(200, visitor) : send(404, { error: "Inconnu." })
    }
    if (path === "writings") {
      const state = chosen<State | "every">("state", [...STATES, "every"], "waiting")
      const before = Number(url.searchParams.get("before")) || undefined
      return send(200, { ...reports.writings(chosen("kind", ["comment", "message"], "comment"), state === "every" ? null : state, before), waiting: writings.waiting() })
    }
    if (path === "thread") return send(200, thread.recent())
    if (path === "export") return this.export(url, response)
    return send(404, { error: "Rien ici." })
  }

  private cookie(token: string, seconds: number): string {
    return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=${PANEL_PATH}; Max-Age=${seconds}`
  }

  private async enter(request: IncomingMessage, response: ServerResponse, passphrase: unknown, send: (status: number, body?: unknown) => void): Promise<void> {
    const network = networkOf(addressOf(request))
    if (!this.tries.isAllowed(network)) return send(429, { error: "Réessayez plus tard." })
    const isReadable = typeof passphrase === "string" && passphrase.length > 0 && passphrase.length <= LONGEST_PASSPHRASE
    const check = this.checking.then(() => opens(this.parts.lock, isReadable ? passphrase : ""))
    this.checking = check.catch(() => {})
    if (!(await check) || !isReadable) return send(401, { error: "Refusé." })
    this.tries.forgive(network)
    const token = this.sessions.create()
    response.setHeader("set-cookie", this.cookie(token, SESSION_LASTS / 1000))
    send(200, { until: this.sessions.find(token) })
  }

  private judge({ kind, id, action, text }: Record<string, unknown>, send: (status: number, body?: unknown) => void): void {
    const { writings, thread } = this.parts
    if ((kind !== "comment" && kind !== "message") || !Number.isSafeInteger(id)) return send(400, { error: "Illisible." })
    if (action === "answer") {
      const outcome = kind === "message" && typeof text === "string" ? writings.answer(id as number, text) : "unreadable"
      return outcome === "kept" ? send(200, { waiting: writings.waiting() }) : send(400, { error: outcome === "long" ? "Trop long." : "Illisible." })
    }
    const state = ({ approve: "approved", hide: "hidden", wait: "waiting", delete: "deleted" } as const)[action as string]
    if (!state) return send(400, { error: "Illisible." })
    if (!writings.judge(kind, id as number, state)) return send(404, { error: "Inconnu." })
    if (state === "deleted") thread.drop((happening) => (kind === "message" ? happening.kind === "message" && happening.message === id : happening.kind === "opinion" && happening.opinion === id))
    this.stir()
    send(200, { waiting: writings.waiting() })
  }

  // The live line

  private connect(request: IncomingMessage, response: ServerResponse, until: number, send: (status: number, body?: unknown) => void): void {
    if (this.lines.size >= MOST_LISTENERS) return send(503, { error: "Trop de fenêtres ouvertes." })
    response.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no", "x-content-type-options": "nosniff" })
    const line = { response, until }
    this.lines.add(line)
    request.on("close", () => this.lines.delete(line))
    response.on("close", () => this.lines.delete(line))
    this.write(response, "thread", this.parts.thread.recent())
    this.write(response, "here", this.picture())
  }

  private write(response: ServerResponse, event: string, data: unknown): void {
    // A page that does not read any more must not fill the memory.
    if (response.writableLength > 4 * 1024 * 1024) response.destroy()
    else response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  }

  private say(event: string, data: unknown): void {
    for (const { response } of this.lines) this.write(response, event, data)
  }

  private beat(now = Date.now()): void {
    for (const { response, until } of this.lines) {
      if (until <= now) response.end()
      else response.write(": still here\n\n")
    }
  }

  /** Something moved: the panel hears about it right away, but not more than once a second. */
  private stir(): void {
    if (this.soon || !this.lines.size) return
    this.soon = setTimeout(() => {
      this.soon = null
      this.lastSent = Date.now()
      this.say("here", this.picture())
    }, Math.max(0, this.lastSent + BREATH - Date.now()))
    this.soon.unref()
  }

  private picture() {
    const now = Date.now()
    const all = this.parts.visits.here(now)
    const people = all.slice(-MOST_SHOWN)
    const missing = people.flatMap(({ who }) => (who && !((this.favorites.get(who.id)?.until ?? 0) > now) ? [who.id] : []))
    if (missing.length) {
      if (this.favorites.size > 2000) this.favorites.clear()
      const lists = this.parts.reports.favorites(missing)
      for (const id of missing) this.favorites.set(id, { list: lists.get(id) ?? [], until: now + FAVORITES_LAST })
    }
    const here: PersonHere[] = people.map((person) => ({ ...person, favorites: person.who ? (this.favorites.get(person.who.id)?.list ?? []) : [] }))
    return { at: now, count: all.length, followed: all.filter(({ who }) => who).length, here, waiting: this.parts.writings.waiting() }
  }

  // The files to take away

  private export(url: URL, response: ServerResponse): void {
    const { reports } = this.parts
    const isCsv = url.searchParams.get("format") === "csv"
    const wanted = url.searchParams.get("table") as ExportTable
    const day = new Date().toISOString().slice(0, 10)
    const chunks: string[] = []
    if (isCsv) {
      const table = EXPORT_TABLES.includes(wanted) ? wanted : "hours"
      let hasHead = false
      // French spreadsheets expect semicolons, and the mark at the start to read accents.
      chunks.push("\ufeff")
      for (const row of reports.lines(table)) {
        const line = readable(row)
        if (!hasHead) chunks.push(`${Object.keys(line).join(";")}\r\n`)
        hasHead = true
        chunks.push(`${Object.values(line).map(csvCell).join(";")}\r\n`)
      }
      response.writeHead(200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="labs-${table}-${day}.csv"`, "cache-control": "no-store", "x-content-type-options": "nosniff" })
    } else {
      for (const [i, table] of EXPORT_TABLES.entries()) {
        chunks.push(`${i ? ",\n" : "{\n"}${JSON.stringify(table)}: [`)
        let isFirst = true
        for (const row of reports.lines(table)) {
          chunks.push(`${isFirst ? "\n" : ",\n"}${JSON.stringify(readable(row))}`)
          isFirst = false
        }
        chunks.push("]")
      }
      chunks.push("\n}\n")
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="labs-${day}.json"`, "cache-control": "no-store", "x-content-type-options": "nosniff" })
    }
    Readable.from(chunks).pipe(response)
  }
}

/** Ranks and numbers turned into words. */
function readable({ star, color, rank, stage, span, ...row }: Record<string, unknown>): Record<string, unknown> {
  const line: Record<string, unknown> = star === undefined ? {} : { name: nameOf({ star: Number(star), color: Number(color) }, "fr", Number(rank)) }
  Object.assign(line, row)
  if (span !== undefined) Object.assign(line, { from_seconds: Number(span) ? SPANS[Number(span) - 1] : 0, to_seconds: SPANS[Number(span)] ?? null })
  if (stage !== undefined) line.stage = isExperience(row.place) && Number(stage) ? (STAGES[row.place][Number(stage) - 1] ?? "") : ""
  return line
}
