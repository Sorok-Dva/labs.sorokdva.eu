import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import type { DatabaseSync } from "node:sqlite"
import { TICKET } from "../src/shared/census.ts"
import { type Experience, isExperience } from "../src/shared/stages.ts"
import { hasLink, LONGEST, tidy } from "../src/shared/writing.ts"

/** Waiting to be read, accepted by the author, or put aside. */
export const STATES = ["waiting", "approved", "hidden"] as const
export type State = (typeof STATES)[number]

export interface Opinion {
  place: Experience
  ticket: string
  liked: boolean
  mark: number | null
  comment: string
  /** Number of the visitor, when they agreed to be recognised. */
  number: string | null
}

export interface Letter {
  text: string
  signature: string
  ticket: string
  pen: string
}

/** Why something written is refused. The page has the words for it. */
export type Refusal = "unreadable" | "empty" | "long" | "links" | "early" | "stale" | "full"

/** The worst visitor will try to fill the disk, or the evening of whoever reads all this. */
export interface WritingCeilings {
  opinions: number
  opinionsPerDay: number
  messages: number
  messagesPerDay: number
  waiting: number
}
const CEILINGS: WritingCeilings = { opinions: 100_000, opinionsPerDay: 3000, messages: 20_000, messagesPerDay: 200, waiting: 500 }

const DAY = 86_400_000
/** Nobody writes a message faster than this, except machines. */
export const PEN_WARMS_UP = 4000
const PEN_DRIES = 6 * 3_600_000
/** Messages sent to a page at once. */
export const PAGEFUL = 60

function printOf(kind: "opinion" | "message", ticket: string, place = ""): Buffer {
  return createHash("sha256").update(`${kind}:${place}:${ticket}`).digest().subarray(0, 16)
}

function parse(text: string): Record<string, unknown> | null {
  try {
    const body: unknown = JSON.parse(text)
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Reads what somebody thinks of an experience. Null when it makes no sense. */
export function parseOpinion(text: string): Opinion | { refusal: Refusal } {
  const body = parse(text)
  if (!body) return { refusal: "unreadable" }
  const { place, ticket, liked = false, mark = null, comment = "", visitor = null } = body
  if (!isExperience(place) || typeof ticket !== "string" || !TICKET.test(ticket) || typeof liked !== "boolean" || typeof comment !== "string") return { refusal: "unreadable" }
  if (mark !== null && !(Number.isInteger(mark) && (mark as number) >= 0 && (mark as number) <= 10)) return { refusal: "unreadable" }
  if (visitor !== null && (typeof visitor !== "string" || !TICKET.test(visitor))) return { refusal: "unreadable" }
  const words = tidy(comment)
  if (words.length > LONGEST.comment) return { refusal: "long" }
  return { place, ticket, liked, mark: mark as number | null, comment: words, number: visitor as string | null }
}

/** Reads a message for the guestbook. */
export function parseLetter(text: string): Letter | { refusal: Refusal } {
  const body = parse(text)
  const { text: message, signature = "", ticket, pen } = body ?? {}
  if (typeof message !== "string" || typeof signature !== "string" || typeof ticket !== "string" || !TICKET.test(ticket) || typeof pen !== "string" || pen.length > 100) return { refusal: "unreadable" }
  const [words, name] = [tidy(message), tidy(signature, true)]
  if (!/[\p{L}\p{N}\p{S}\p{P}]/u.test(words)) return { refusal: "empty" }
  if (words.length > LONGEST.message || name.length > LONGEST.signature) return { refusal: "long" }
  if (hasLink(words) || hasLink(name)) return { refusal: "links" }
  return { text: words, signature: name, ticket, pen }
}

/** A field no human can see. Whoever fills it in is a machine, and is thanked all the same. */
export function isBaited(text: string): boolean {
  return Boolean(parse(text)?.website)
}

/** What visitors write: their opinion of an experience, for the author only, and the guestbook. Always plain text. */
export class Writings {
  private readonly database: DatabaseSync
  private readonly ceilings: WritingCeilings
  /** Drawn again each time the server starts. */
  private readonly ink = randomBytes(32)
  private readonly usedPens = new Map<string, number>()
  private today = { day: 0, opinions: 0, messages: 0 }

  constructor(database: DatabaseSync, ceilings: Partial<WritingCeilings> = {}) {
    this.database = database
    this.ceilings = { ...CEILINGS, ...ceilings }
  }

  /** One answer per receipt and per experience. Sending another one replaces it, and sending nothing at all takes it back. */
  give({ place, ticket, liked, mark, comment }: Opinion, visitor: number | null, now = Date.now()): Refusal | { id: number; isKept: boolean } {
    const receipt = printOf("opinion", ticket, place)
    const known = this.database.prepare("SELECT id, comment, state FROM opinion WHERE receipt = ?").get(receipt)
    if (!liked && mark === null && !comment) {
      this.database.prepare("DELETE FROM opinion WHERE receipt = ?").run(receipt)
      return { id: Number(known?.id ?? 0), isKept: false }
    }
    this.countDay(now)
    if (!known) {
      if (this.today.opinions >= this.ceilings.opinionsPerDay || this.sizeOf("opinion") >= this.ceilings.opinions) return "full"
      this.today.opinions++
    }
    if (comment && comment !== known?.comment && this.waiting().comments >= this.ceilings.waiting) return "full"
    const state = !comment || comment === known?.comment ? (known?.state ?? "approved") : "waiting"
    const { id } = this.database
      .prepare(
        `INSERT INTO opinion (receipt, place, liked, mark, comment, state, visitor, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (receipt) DO UPDATE SET liked = excluded.liked, mark = excluded.mark, comment = excluded.comment, state = excluded.state, visitor = excluded.visitor, at = excluded.at
         RETURNING id`,
      )
      .get(receipt, place, Number(liked), mark, comment, comment ? String(state) : "approved", visitor, now)!
    return { id: Number(id), isKept: true }
  }

  /** Something to write with. It has to be held for a few seconds, and works once. */
  createPen(now = Date.now()): string {
    const start = `${now.toString(36)}.${randomBytes(6).toString("base64url")}`
    return `${start}.${this.sign(start)}`
  }

  private sign(start: string): string {
    return createHmac("sha256", this.ink).update(start).digest("base64url").slice(0, 22)
  }

  private usePen(pen: string, now: number): Refusal | null {
    const end = pen.lastIndexOf(".")
    const [start, signature] = [pen.slice(0, Math.max(0, end)), Buffer.from(pen.slice(end + 1))]
    const expected = Buffer.from(this.sign(start))
    if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return "stale"
    const age = now - Number.parseInt(start, 36)
    if (age < PEN_WARMS_UP) return "early"
    for (const [used, until] of this.usedPens) if (until < now) this.usedPens.delete(used)
    if (age > PEN_DRIES || this.usedPens.has(pen)) return "stale"
    this.usedPens.set(pen, now + PEN_DRIES)
    return null
  }

  /** Adds a message at the end of the book, where only the author can see it for now. */
  write({ text, signature, ticket, pen }: Letter, now = Date.now()): Refusal | { id: number; day: string } {
    this.countDay(now)
    if (this.today.messages >= this.ceilings.messagesPerDay || this.sizeOf("message") >= this.ceilings.messages || this.waiting().messages >= this.ceilings.waiting) return "full"
    const refusal = this.usePen(pen, now)
    if (refusal) return refusal
    const { lastInsertRowid, changes } = this.database.prepare("INSERT INTO message (receipt, text, signature, answer, state, at) VALUES (?, ?, ?, '', 'waiting', ?) ON CONFLICT DO NOTHING").run(printOf("message", ticket), text, signature, now)
    if (!changes) return "stale"
    this.today.messages++
    return { id: Number(lastInsertRowid), day: dayOf(now) }
  }

  /** Whoever wrote a message can take it back, whether it was published or not. */
  takeBack(ticket: string): number | null {
    const row = this.database.prepare("DELETE FROM message WHERE receipt = ? RETURNING id").get(printOf("message", ticket))
    return row ? Number(row.id) : null
  }

  /** The book as everybody reads it: accepted messages, oldest first. */
  read(before = Number.MAX_SAFE_INTEGER): { messages: PublicMessage[]; total: number; hasMore: boolean } {
    const rows = this.database.prepare("SELECT id, text, signature, answer, at FROM message WHERE state = 'approved' AND id < ? ORDER BY id DESC LIMIT ?").all(before, PAGEFUL + 1)
    const messages = rows.slice(0, PAGEFUL).map(({ id, text, signature, answer, at }) => ({ id: Number(id), text: String(text), signature: String(signature), answer: String(answer), day: dayOf(Number(at)) }))
    return { messages: messages.reverse(), total: Number(this.database.prepare("SELECT COUNT(*) AS count FROM message WHERE state = 'approved'").get()!.count), hasMore: rows.length > PAGEFUL }
  }

  /** What the author has not read yet. */
  waiting(): { comments: number; messages: number } {
    const count = (table: "opinion" | "message") => Number(this.database.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE state = 'waiting'`).get()!.count)
    return { comments: count("opinion"), messages: count("message") }
  }

  judge(kind: "comment" | "message", id: number, state: State | "deleted"): boolean {
    if (state === "deleted") {
      // Without its comment, an opinion still has a mark to count.
      const sql = kind === "message" ? "DELETE FROM message WHERE id = ?" : "UPDATE opinion SET comment = '', state = 'approved' WHERE id = ?"
      return Number(this.database.prepare(sql).run(id).changes) > 0
    }
    return Number(this.database.prepare(`UPDATE ${kind === "message" ? "message" : "opinion"} SET state = ? WHERE id = ?`).run(state, id).changes) > 0
  }

  /** The words of the author, in the margin. */
  answer(id: number, text: string): Refusal | "kept" {
    const words = tidy(text)
    if (words.length > LONGEST.answer) return "long"
    return Number(this.database.prepare("UPDATE message SET answer = ? WHERE id = ?").run(words, id).changes) > 0 ? "kept" : "stale"
  }

  private sizeOf(table: "opinion" | "message"): number {
    return Number(this.database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()!.count)
  }

  private countDay(now: number): void {
    const day = Math.floor(now / DAY)
    if (day !== this.today.day) this.today = { day, opinions: 0, messages: 0 }
  }
}

export interface PublicMessage {
  id: number
  text: string
  signature: string
  answer: string
  day: string
}

function dayOf(at: number): string {
  return new Date(at).toISOString().slice(0, 10)
}
