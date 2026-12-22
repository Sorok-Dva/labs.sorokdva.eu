import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { DatabaseSync, type StatementSync } from "node:sqlite"
import { type Census, isQuestion, type Move, QUESTIONS } from "../src/shared/census.ts"

/** Keeps the histograms, and nothing else: no visitor, no address, no date per answer. */
export class CensusStore {
  private readonly database: DatabaseSync
  private readonly upsert: StatementSync
  private readonly tallies = new Map<string, number[]>()
  readonly since: string

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
    this.database = new DatabaseSync(path)
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS tally (question TEXT NOT NULL, answer INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (question, answer)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
    `)
    this.database.prepare("INSERT OR IGNORE INTO meta VALUES ('since', ?)").run(new Date().toISOString().slice(0, 10))
    this.since = String(this.database.prepare("SELECT value FROM meta WHERE key = 'since'").get()!.value)
    this.upsert = this.database.prepare("INSERT INTO tally VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET count = excluded.count")
    for (const { question, answer, count } of this.database.prepare("SELECT question, answer, count FROM tally").all()) {
      // Questions that no longer exist stay in the file but are not served.
      if (isQuestion(question) && Number(answer) < QUESTIONS[question].size) this.column(question)[Number(answer)] = Number(count)
    }
  }

  private column(question: keyof typeof QUESTIONS): number[] {
    let tally = this.tallies.get(question)
    if (!tally) {
      tally = Array.from({ length: QUESTIONS[question].size }, () => 0)
      this.tallies.set(question, tally)
    }
    return tally
  }

  read(): Census {
    return { since: this.since, tallies: Object.fromEntries(this.tallies) }
  }

  apply(moves: readonly Move[]): void {
    this.database.exec("BEGIN")
    try {
      for (const { question, from, to } of moves) {
        const tally = this.column(question)
        if (from !== null && tally[from] > 0) this.upsert.run(question, from, --tally[from])
        if (to !== null) this.upsert.run(question, to, ++tally[to])
      }
      this.database.exec("COMMIT")
    } catch (error) {
      this.database.exec("ROLLBACK")
      throw error
    }
  }

  close(): void {
    this.database.close()
  }
}
