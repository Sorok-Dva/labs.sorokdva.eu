import { createHash } from "node:crypto"
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { DatabaseSync, type StatementSync } from "node:sqlite"
import { type Census, isQuestion, type Move, type QuestionId, QUESTIONS } from "../src/shared/census.ts"
import type { Gathered } from "../src/shared/gathering.ts"

/** Far more than the lab will ever see, and still a small file. */
const MAX_ANSWERS = 2_000_000

/** The receipt itself is never stored, and the same receipt gives unrelated keys for two questions. */
function keyOf({ question, ticket }: Move): Buffer {
  return createHash("sha256").update(`${question}:${ticket}`).digest().subarray(0, 16)
}

/**
 * Keeps one line per answer: the print of its random receipt and its column. No visitor, no address, no date,
 * and nothing that tells which answers came from the same browser.
 */
export class CensusStore {
  private readonly database: DatabaseSync
  private readonly find: StatementSync
  private readonly put: StatementSync
  private readonly remove: StatementSync
  private readonly tallies = new Map<QuestionId, number[]>()
  private readonly limit: number
  private size = 0
  readonly since: string
  private lastGathered: Gathered | null = null

  constructor(path: string, limit = MAX_ANSWERS) {
    this.limit = limit
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
    this.database = new DatabaseSync(path)
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS answer (receipt BLOB PRIMARY KEY, question TEXT NOT NULL, place INTEGER NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
    `)
    this.database.prepare("INSERT OR IGNORE INTO meta VALUES ('since', ?)").run(new Date().toISOString().slice(0, 10))
    this.since = String(this.database.prepare("SELECT value FROM meta WHERE key = 'since'").get()!.value)
    this.lastGathered = this.readGathered()
    this.find = this.database.prepare("SELECT place FROM answer WHERE receipt = ?")
    this.put = this.database.prepare("INSERT INTO answer VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET place = excluded.place")
    this.remove = this.database.prepare("DELETE FROM answer WHERE receipt = ?")
    for (const { question, place, count } of this.database.prepare("SELECT question, place, COUNT(*) AS count FROM answer GROUP BY question, place").all()) {
      this.size += Number(count)
      // Questions that no longer exist stay in the file but are not served.
      if (isQuestion(question) && Number(place) < QUESTIONS[question].size) this.column(question)[Number(place)] = Number(count)
    }
  }

  private readGathered(): Gathered | null {
    const rows = this.database.prepare("SELECT key, value FROM meta WHERE key IN ('gathered-first', 'gathered-times')").all()
    const { "gathered-first": first, "gathered-times": times } = Object.fromEntries(rows.map(({ key, value }) => [String(key), String(value)]))
    return first && Number(times) > 0 ? { first, times: Number(times) } : null
  }

  get gathered(): Gathered | null {
    return this.lastGathered
  }

  /** One more time. Only the day of the first one is kept. */
  gather(day = new Date().toISOString().slice(0, 10)): Gathered {
    const { first, times } = this.lastGathered ?? { first: day, times: 0 }
    const next = { first, times: times + 1 }
    this.lastGathered = next
    this.database
      .prepare("INSERT INTO meta VALUES ('gathered-first', ?), ('gathered-times', ?) ON CONFLICT DO UPDATE SET value = excluded.value")
      .run(next.first, String(next.times))
    return next
  }

  private column(question: QuestionId): number[] {
    let tally = this.tallies.get(question)
    if (!tally) {
      tally = Array.from({ length: QUESTIONS[question].size }, () => 0)
      this.tallies.set(question, tally)
    }
    return tally
  }

  get isFull(): boolean {
    return this.size >= this.limit
  }

  read(): Census {
    return { since: this.since, tallies: Object.fromEntries(this.tallies) }
  }

  /** Sending the same moves again changes nothing. Returns the answers given for the first time. */
  apply(moves: readonly Move[]): { question: QuestionId; to: number }[] {
    const steps: { question: QuestionId; from: number | null; to: number | null }[] = []
    this.database.exec("BEGIN")
    try {
      for (const move of moves) {
        const key = keyOf(move)
        const found = this.find.get(key)
        const from = found ? Number(found.place) : null
        if (from === move.to) continue
        if (move.to === null) this.remove.run(key)
        else this.put.run(key, move.question, move.to)
        steps.push({ question: move.question, from, to: move.to })
      }
      this.database.exec("COMMIT")
    } catch (error) {
      this.database.exec("ROLLBACK")
      throw error
    }
    for (const { question, from, to } of steps) {
      const tally = this.column(question)
      if (from !== null) tally[from]--
      if (to !== null) tally[to]++
      this.size += Number(to !== null) - Number(from !== null)
    }
    return steps.flatMap(({ question, from, to }) => (from === null && to !== null ? [{ question, to }] : []))
  }

  close(): void {
    this.database.close()
  }
}
