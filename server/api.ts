import type { IncomingMessage, ServerResponse } from "node:http"
import { isIPv6 } from "node:net"
import { type Attendance, isQuestion, type Move, type Place, PLACES, QUESTIONS, TICKET } from "../src/shared/census.ts"
import { MAX_AGO } from "../src/shared/gathering.ts"
import { isMoment, type Moment } from "../src/shared/moments.ts"
import type { Feed } from "./feed.ts"
import { Gatherings } from "./gathering.ts"
import { Presence } from "./presence.ts"
import { RoadStore } from "./road.ts"
import type { CensusStore } from "./store.ts"

export const CENSUS_PATH = "/api/census"
export const PRESENCE_PATH = "/api/presence"
export const ROAD_PATH = "/api/road"
export const MOMENT_PATH = "/api/moment"
export const MAX_BODY = 4096
const MAX_ANSWERS_PER_MINUTE = 40
/** An open page calls three times a minute, and a school or a phone company can share one address. */
const MAX_CALLS_PER_MINUTE = 120
/** Now and then pages call more often, and an office still shares one address. */
const MAX_BUSY_CALLS_PER_MINUTE = 2400
/** A drive lasts most of a minute. */
const MAX_DRIVES_PER_MINUTE = 20
const MAX_MOMENTS_PER_MINUTE = 20
/** Networks allowed to write during the same minute. Bounds the memory and the load, whatever the number of addresses. */
const MAX_NETWORKS = 2000

function isColumn(value: unknown, size: number): value is number | null {
  return value === null || (Number.isInteger(value) && (value as number) >= 0 && (value as number) < size)
}

/** Returns the moves described by a request body, or null when any of them makes no sense. */
export function parseMoves(text: string): Move[] | null {
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return null
  }
  const moves = (body as { moves?: unknown } | null)?.moves
  if (!Array.isArray(moves) || !moves.length || moves.length > Object.keys(QUESTIONS).length) return null
  const seen = new Set<string>()
  const valid: Move[] = []
  for (const move of moves) {
    const { question, to = null, ticket } = (move ?? {}) as Record<string, unknown>
    if (!isQuestion(question) || seen.has(question)) return null
    if (!isColumn(to, QUESTIONS[question].size) || typeof ticket !== "string" || !TICKET.test(ticket)) return null
    seen.add(question)
    valid.push({ question, to, ticket })
  }
  return valid
}

/** Reads which page is where, and how long ago it was touched. A page without a place is leaving. Null when it makes no sense. */
export function parsePresence(text: string): { page: string; place: Place | null; touched?: number } | null {
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return null
  }
  const { page, place = null, touched } = (body ?? {}) as Record<string, unknown>
  if (typeof page !== "string" || !TICKET.test(page)) return null
  if (place !== null && !PLACES.includes(place as Place)) return null
  if (touched === undefined) return { page, place: place as Place | null }
  if (!Number.isInteger(touched) || (touched as number) < 0 || (touched as number) > MAX_AGO) return null
  return { page, place: place as Place | null, touched: touched as number }
}

/** Reads a drive and its place in the line. The road itself decides whether it is a possible one. Null when it makes no sense. */
export function parseDrive(text: string): { line: number; place: number; drive: unknown } | null {
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return null
  }
  const { line, place, drive } = (body ?? {}) as Record<string, unknown>
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(place) || !Array.isArray(drive)) return null
  return { line: line as number, place: place as number, drive }
}

/** Reads what has just happened. Null when it is none of the things that can happen. */
export function parseMoment(text: string): Moment | null {
  try {
    const { moment } = (JSON.parse(text) ?? {}) as Record<string, unknown>
    return isMoment(moment) ? moment : null
  } catch {
    return null
  }
}

/** One IPv6 subscriber owns a whole /64, so only the network counts. */
export function networkOf(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)
  if (mapped) return mapped[1]
  if (!isIPv6(address)) return address
  const [head, tail] = address.split("%")[0].split("::")
  const start = head ? head.split(":") : []
  const end = tail ? tail.split(":") : []
  const groups = tail === undefined ? start : [...start, ...Array.from({ length: Math.max(0, 8 - start.length - end.length) }, () => "0"), ...end]
  return groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(":")
}

/** Networks are only used here, in memory, and forgotten every minute. */
export class Throttle {
  private readonly counts = new Map<string, number>()
  private windowStart = 0
  private readonly limit: number

  constructor(limit: number) {
    this.limit = limit
  }

  allows(address: string, limit = this.limit): boolean {
    const now = Date.now()
    if (now - this.windowStart > 60_000) {
      this.counts.clear()
      this.windowStart = now
    }
    const network = networkOf(address)
    const count = (this.counts.get(network) ?? 0) + 1
    if (count === 1 && this.counts.size >= MAX_NETWORKS) return false
    this.counts.set(network, count)
    return count <= limit
  }
}

/** The proxy in front of the server is the only one allowed to say who is calling. */
export function addressOf(request: IncomingMessage): string {
  const direct = request.socket.remoteAddress ?? ""
  const isProxy = /^(::1$|(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/.test(direct)
  const forwarded = request.headers["x-real-ip"]
  return isProxy && typeof forwarded === "string" ? forwarded : direct
}

export async function readBody(request: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of request) {
    length += chunk.length
    if (length > MAX_BODY) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString("utf8")
}

export type CensusApi = (request: IncomingMessage, response: ServerResponse) => Promise<boolean>

/** Answers the requests made to the census, about the people present or about the road, and returns false for all the others. */
export function createCensusApi(store: CensusStore, presence = new Presence(), road = new RoadStore(":memory:"), feed: Feed | null = null, gatherings = new Gatherings(presence, store, feed)): CensusApi {
  const throttles = {
    [CENSUS_PATH]: new Throttle(MAX_ANSWERS_PER_MINUTE),
    [PRESENCE_PATH]: new Throttle(MAX_CALLS_PER_MINUTE),
    [ROAD_PATH]: new Throttle(MAX_DRIVES_PER_MINUTE),
    [MOMENT_PATH]: new Throttle(MAX_MOMENTS_PER_MINUTE),
  }
  const readers = { [CENSUS_PATH]: () => store.read(), [PRESENCE_PATH]: () => readAttendance(), [ROAD_PATH]: () => road.read(), [MOMENT_PATH]: () => ({}) }
  const readAttendance = (page: string | null = null): Attendance => {
    const { since, tallies } = store.read()
    const attendance: Attendance = { here: presence.count(), visitors: tallies.visit?.[0] ?? 0, since }
    const gathering = gatherings.read(page)
    if (gathering) attendance.gathering = gathering
    // As long as it lasts, it is not a memory yet.
    else if (store.gathered) attendance.gathered = store.gathered
    return attendance
  }
  return async (request, response) => {
    const path = (request.url ?? "").split("?")[0]
    if (path !== CENSUS_PATH && path !== PRESENCE_PATH && path !== ROAD_PATH && path !== MOMENT_PATH) return false
    const send = (status: number, body?: unknown) => {
      response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" })
      response.end(body === undefined ? undefined : JSON.stringify(body))
      return true
    }
    if (request.method === "GET") return send(200, readers[path]())
    if (request.method !== "POST") {
      response.setHeader("allow", "GET, POST")
      return send(405, { error: "Méthode refusée." })
    }
    const site = request.headers["sec-fetch-site"]
    if (site && site !== "same-origin") return send(403, { error: "Origine refusée." })
    if (!request.headers["content-type"]?.startsWith("application/json")) return send(415, { error: "Du JSON est attendu." })
    const address = addressOf(request)
    const limit = path === PRESENCE_PATH && gatherings.isOn ? MAX_BUSY_CALLS_PER_MINUTE : undefined
    if (!throttles[path].allows(address, limit)) return send(429, { error: "Trop de réponses à la fois." })
    const text = await readBody(request)
    if (text === null) {
      response.setHeader("connection", "close")
      return send(413, { error: "Réponse trop longue." })
    }
    if (path === PRESENCE_PATH) {
      const call = parsePresence(text)
      if (!call) return send(400, { error: "Présence illisible." })
      if (call.place) {
        presence.enter(call.page, call.place)
        gatherings.enter(call.page, networkOf(address), call.touched)
      } else presence.leave(call.page)
      const attendance = readAttendance(call.place && call.page)
      if (call.place) feed?.entered(call.page, call.place, Object.values(attendance.here).reduce((sum, count) => sum + count, 0))
      return send(200, attendance)
    }
    if (path === MOMENT_PATH) {
      const moment = parseMoment(text)
      if (!moment) return send(400, { error: "Moment inconnu." })
      feed?.happened(moment)
      return send(200, {})
    }
    if (path === ROAD_PATH) {
      const drive = parseDrive(text)
      if (!drive) return send(400, { error: "Trajet illisible." })
      const isKept = road.add(drive.line, drive.place, drive.drive)
      if (isKept) feed?.drove()
      return send(200, { isKept })
    }
    const moves = parseMoves(text)
    if (!moves) return send(400, { error: "Réponse illisible." })
    if (store.isFull && moves.some(({ to }) => to !== null)) return send(503, { error: "Le registre est plein." })
    for (const { question, to } of store.apply(moves)) feed?.answered(question, to)
    return send(200, store.read())
  }
}
