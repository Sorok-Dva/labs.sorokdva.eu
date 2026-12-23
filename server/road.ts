import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { DatabaseSync, type StatementSync } from "node:sqlite"
import { type Drive, isPlausible, leadDrive, type Line, LINE_LENGTH } from "../src/shared/road.ts"

/** Finished lines are only kept for a while: nobody drives behind them any more. */
const LINES_KEPT = 3

/**
 * The line of cars of the phantom jam: each drive follows the previous one. Only positions are kept, in order.
 * No visitor, no address, no date.
 */
export class RoadStore {
  private readonly database: DatabaseSync
  private readonly put: StatementSync
  private readonly forget: StatementSync
  private line = 1
  private drives: Drive[] = []

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
    this.database = new DatabaseSync(path)
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS drive (line INTEGER NOT NULL, place INTEGER NOT NULL, positions TEXT NOT NULL, PRIMARY KEY (line, place)) WITHOUT ROWID;
    `)
    this.put = this.database.prepare("INSERT INTO drive VALUES (?, ?, ?)")
    this.forget = this.database.prepare("DELETE FROM drive WHERE line <= ?")
    const last = this.database.prepare("SELECT MAX(line) AS line FROM drive").get()?.line
    if (last) {
      this.line = Number(last)
      this.drives = this.database
        .prepare("SELECT positions FROM drive WHERE line = ? ORDER BY place")
        .all(this.line)
        .map(({ positions }) => JSON.parse(String(positions)) as Drive)
    }
    this.startLine()
  }

  private startLine(): void {
    if (this.drives.length < LINE_LENGTH) return
    this.line++
    this.drives = []
    this.forget.run(this.line - LINES_KEPT)
  }

  read(): Line {
    return { line: this.line, drives: this.drives }
  }

  /** Two visitors can drive behind the same car: the first one to arrive takes the place, and the other one leaves no trace. */
  add(line: number, place: number, drive: unknown): boolean {
    if (line !== this.line || place !== this.drives.length) return false
    if (!isPlausible(drive, place, this.drives[place - 1] ?? leadDrive())) return false
    this.put.run(line, place, JSON.stringify(drive))
    this.drives = [...this.drives, drive]
    this.startLine()
    return true
  }

  close(): void {
    this.database.close()
  }
}
