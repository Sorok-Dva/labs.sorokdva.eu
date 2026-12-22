import type { IncomingMessage, ServerResponse } from "node:http"
import { isIPv6 } from "node:net"
import { isQuestion, type Move, QUESTIONS, TICKET } from "../src/shared/census.ts"
import type { CensusStore } from "./store.ts"

export const CENSUS_PATH = "/api/census"
export const MAX_BODY = 4096
const MAX_POSTS_PER_MINUTE = 40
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
class Throttle {
  private readonly counts = new Map<string, number>()
  private windowStart = 0

  allows(address: string): boolean {
    const now = Date.now()
    if (now - this.windowStart > 60_000) {
      this.counts.clear()
      this.windowStart = now
    }
    const network = networkOf(address)
    const count = (this.counts.get(network) ?? 0) + 1
    if (count === 1 && this.counts.size >= MAX_NETWORKS) return false
    this.counts.set(network, count)
    return count <= MAX_POSTS_PER_MINUTE
  }
}

/** The proxy in front of the server is the only one allowed to say who is calling. */
function addressOf(request: IncomingMessage): string {
  const direct = request.socket.remoteAddress ?? ""
  const isProxy = /^(::1$|(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/.test(direct)
  const forwarded = request.headers["x-real-ip"]
  return isProxy && typeof forwarded === "string" ? forwarded : direct
}

async function readBody(request: IncomingMessage): Promise<string | null> {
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

/** Answers the requests made to the census and returns false for all the others. */
export function createCensusApi(store: CensusStore): CensusApi {
  const throttle = new Throttle()
  return async (request, response) => {
    if ((request.url ?? "").split("?")[0] !== CENSUS_PATH) return false
    const send = (status: number, body?: unknown) => {
      response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" })
      response.end(body === undefined ? undefined : JSON.stringify(body))
      return true
    }
    if (request.method === "GET") return send(200, store.read())
    if (request.method !== "POST") {
      response.setHeader("allow", "GET, POST")
      return send(405, { error: "Méthode refusée." })
    }
    const site = request.headers["sec-fetch-site"]
    if (site && site !== "same-origin") return send(403, { error: "Origine refusée." })
    if (!request.headers["content-type"]?.startsWith("application/json")) return send(415, { error: "Du JSON est attendu." })
    if (!throttle.allows(addressOf(request))) return send(429, { error: "Trop de réponses à la fois." })
    const text = await readBody(request)
    if (text === null) {
      response.setHeader("connection", "close")
      return send(413, { error: "Réponse trop longue." })
    }
    const moves = parseMoves(text)
    if (!moves) return send(400, { error: "Réponse illisible." })
    if (store.isFull && moves.some(({ to }) => to !== null)) return send(503, { error: "Le registre est plein." })
    store.apply(moves)
    return send(200, store.read())
  }
}
