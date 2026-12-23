import type { DatabaseSync, SQLInputValue } from "node:sqlite"
import { type Place, PLACES } from "../src/shared/census.ts"
import { type Experience, isExperience, stageCount } from "../src/shared/stages.ts"
import type { Who } from "./thread.ts"
import { HOUR, SPANS } from "./visits.ts"
import { STATES, type State } from "./writings.ts"

/** What the panel reads in the file. Nothing here ever writes. */
export const PERIODS = ["today", "week", "month", "all"] as const
export type Period = (typeof PERIODS)[number]

export interface Grid {
  entries: number[]
  seconds: number[]
}

export interface PlaceReport {
  place: Place
  /** Pages opened by everybody, followed or not. */
  entries: number
  seconds: number
  /** Visitors who agreed to be recognised. The others cannot be told apart. */
  known: number
  /** Half of the finished visits lasted longer. Null without any. */
  median: number | null
  /** Finished visits by the furthest step reached: the first number counts those who reached none. */
  stops: number[]
  likes: number
  marks: number[]
  average: number | null
  comments: number
}

export interface Report {
  period: Period
  since: number | null
  unit: "hour" | "day" | "week" | "month"
  /** First day of each column. */
  columns: string[]
  places: PlaceReport[]
  byHour: Partial<Record<Place, Grid>>
  byDay: Partial<Record<Place, Grid>>
  totals: { entries: number; seconds: number; known: number; newcomers: number; opinions: number; messages: number }
}

export interface Favorite {
  place: Experience
  /** What makes it a favourite: a mark, a like, or only the time spent there. */
  because: "mark" | "like" | "time"
  mark: number | null
  seconds: number
}

export interface KnownVisitor extends Who {
  first: number
  last: number
  visits: number
  seconds: number
  favorites: Favorite[]
}

export interface Stay {
  place: Place
  started: number
  seconds: number
  stage: number
  finds: string[]
}

export interface Writing {
  kind: "comment" | "message"
  id: number
  text: string
  state: State
  at: number
  signature: string
  answer: string
  place: Experience | null
  liked: boolean
  mark: number | null
  who: Who | null
}

const MOST_DAYS = 62
const MOST_WEEKS = 60
const MOST_VISITORS = 200
export const WRITINGS_PAGE = 40

/** Turns hours since 1970 into the days and hours of a clock on the wall, wherever the panel is read. */
function wallClock(zone: string): (hour: number) => { day: string; hour: number } {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
  const known = new Map<number, { day: string; hour: number }>()
  return (hour) => {
    let moment = known.get(hour)
    if (!moment) {
      const parts = Object.fromEntries(format.formatToParts(hour * HOUR).map(({ type, value }) => [type, value]))
      known.set(hour, (moment = { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) }))
    }
    return moment
  }
}

/** A time zone that this server knows, or the one of the author. */
export function zoneOf(name: string | null): string {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: name ?? "" }).resolvedOptions().timeZone
  } catch {
    return "Europe/Paris"
  }
}

function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

const monday = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
const firstOfMonth = (day: string) => `${day.slice(0, 7)}-01`
const asIs = (day: string) => day
const COLUMN_OF = { hour: asIs, day: asIs, week: monday, month: firstOfMonth }

/** Length that splits finished visits in two halves, supposing they are spread evenly between two limits. */
export function medianOf(counts: number[]): number | null {
  const half = counts.reduce((sum, count) => sum + count, 0) / 2
  let below = 0
  for (const [span, count] of counts.entries()) {
    if (count && below + count >= half) {
      const from = span ? SPANS[span - 1] : 0
      const to = SPANS[span] ?? from * 1.5
      return from + ((to - from) * (half - below)) / count
    }
    below += count
  }
  return null
}

function whoOf({ visitor, star, color, rank }: Record<string, unknown>): Who | null {
  return star === null || star === undefined ? null : { id: Number(visitor), star: Number(star), color: Number(color), rank: Number(rank) }
}

export class Reports {
  private readonly database: DatabaseSync

  constructor(database: DatabaseSync) {
    this.database = database
  }

  private all(sql: string, ...values: SQLInputValue[]): Record<string, unknown>[] {
    return this.database.prepare(sql).all(...values)
  }

  read(period: Period, zone: string, now = Date.now()): Report {
    const clock = wallClock(zone)
    const current = Math.floor(now / HOUR)
    const today = clock(current).day
    const days = { today: 1, week: 7, month: 30, all: 0 }[period]
    let start = 0
    if (days) {
      // The first hour of the first day, looked for around where it should be: some days have 23 or 25 hours.
      start = current - days * 24 - 3
      while (clock(start).day < addDays(today, 1 - days)) start++
    }
    const since = days ? start * HOUR : null

    const reports = new Map<unknown, PlaceReport>()
    for (const place of PLACES) {
      reports.set(place, { place, entries: 0, seconds: 0, known: 0, median: null, stops: Array(stageCount(place) + 1).fill(0), likes: 0, marks: Array(11).fill(0), average: null, comments: 0 })
    }

    const rows = this.all("SELECT place, hour, entries, seconds FROM hourly WHERE hour >= ? ORDER BY hour", start)
    const firstDay = days ? addDays(today, 1 - days) : rows.length ? clock(Number(rows[0].hour)).day : today
    const span = Math.round((Date.parse(today) - Date.parse(firstDay)) / 86_400_000) + 1
    const unit = period === "today" ? "hour" : span <= MOST_DAYS ? "day" : span <= MOST_WEEKS * 7 ? "week" : "month"
    const columnOf = COLUMN_OF[unit]
    const columns: string[] = []
    for (let day = firstDay; day <= today; day = addDays(day, 1)) if (columns.at(-1) !== columnOf(day)) columns.push(columnOf(day))
    const rank = new Map(columns.map((column, i) => [column, i]))

    const byHour: Report["byHour"] = {}
    const byDay: Report["byDay"] = {}
    const empty = (size: number): Grid => ({ entries: Array(size).fill(0), seconds: Array(size).fill(0) })
    const add = (grid: Grid, i: number, entries: number, seconds: number) => {
      grid.entries[i] += entries
      grid.seconds[i] += seconds
    }
    for (const row of rows) {
      const report = reports.get(row.place)
      if (!report) continue
      const [entries, seconds] = [Number(row.entries), Number(row.seconds)]
      report.entries += entries
      report.seconds += seconds
      const { day, hour } = clock(Number(row.hour))
      add((byHour[report.place] ??= empty(24)), hour, entries, seconds)
      const column = rank.get(columnOf(day))
      if (column !== undefined) add((byDay[report.place] ??= empty(columns.length)), column, entries, seconds)
    }

    const spans = new Map<PlaceReport, number[]>()
    for (const row of this.all("SELECT place, span, stage, SUM(count) AS count FROM ending WHERE hour >= ? GROUP BY place, span, stage", start)) {
      const report = reports.get(row.place)
      if (!report) continue
      report.stops[Math.min(Number(row.stage), report.stops.length - 1)] += Number(row.count)
      if (!spans.has(report)) spans.set(report, Array(SPANS.length + 1).fill(0))
      spans.get(report)![Math.min(Number(row.span), SPANS.length)] += Number(row.count)
    }
    for (const [report, counts] of spans) report.median = medianOf(counts)

    const from = since ?? 0
    for (const { place, known } of this.all("SELECT place, COUNT(DISTINCT visitor) AS known FROM stay WHERE started >= ? GROUP BY place", from)) {
      const report = reports.get(place)
      if (report) report.known = Number(known)
    }
    for (const { place, liked, mark, commented } of this.all("SELECT place, liked, mark, comment <> '' AS commented FROM opinion WHERE at >= ?", from)) {
      const report = reports.get(place)
      if (!report) continue
      report.likes += Number(liked)
      report.comments += Number(commented)
      if (mark !== null) report.marks[Number(mark)]++
    }
    for (const report of reports.values()) {
      const given = report.marks.reduce((sum, count) => sum + count, 0)
      if (given) report.average = report.marks.reduce((sum, count, mark) => sum + count * mark, 0) / given
    }

    const count = (sql: string) => Number(this.database.prepare(sql).get(from)!.count)
    const places = [...reports.values()]
    const totals = {
      entries: places.reduce((sum, { entries }) => sum + entries, 0),
      seconds: places.reduce((sum, { seconds }) => sum + seconds, 0),
      known: count("SELECT COUNT(*) AS count FROM visitor WHERE last >= ?"),
      newcomers: count("SELECT COUNT(*) AS count FROM visitor WHERE first >= ?"),
      opinions: count("SELECT COUNT(*) AS count FROM opinion WHERE at >= ?"),
      messages: count("SELECT COUNT(*) AS count FROM message WHERE at >= ?"),
    }
    return { period, since, unit, columns, places, byHour, byDay, totals }
  }

  /** What each visitor seems to like most: what they said, then where they stayed. */
  favorites(ids: number[]): Map<number, Favorite[]> {
    const found = new Map<number, Map<Experience, Favorite & { liked: boolean }>>()
    if (!ids.length) return new Map()
    const list = ids.map(Number).join(",")
    const lineOf = (visitor: unknown, place: unknown) => {
      if (!isExperience(place)) return null
      const lines = found.get(Number(visitor)) ?? new Map<Experience, Favorite & { liked: boolean }>()
      found.set(Number(visitor), lines)
      const line = lines.get(place) ?? { place, because: "time", mark: null, seconds: 0, liked: false }
      lines.set(place, line)
      return line
    }
    for (const { visitor, place, seconds } of this.all(`SELECT visitor, place, SUM(seconds) AS seconds FROM stay WHERE visitor IN (${list}) GROUP BY visitor, place`)) {
      const line = lineOf(visitor, place)
      if (line) line.seconds = Number(seconds)
    }
    for (const { visitor, place, liked, mark } of this.all(`SELECT visitor, place, liked, mark FROM opinion WHERE visitor IN (${list})`)) {
      const line = lineOf(visitor, place)
      if (!line) continue
      line.mark = mark === null ? null : Number(mark)
      line.liked = Boolean(liked)
      line.because = line.mark !== null && (line.mark >= 5 || !line.liked) ? "mark" : line.liked ? "like" : "time"
    }
    // A like is worth a good mark. A bad mark says that it is not a favourite, however long they stayed.
    const worth = ({ mark, liked }: { mark: number | null; liked: boolean }) => (mark === null ? (liked ? 8.5 : 0) : mark < 5 && !liked ? -1 : mark + (liked ? 0.5 : 0))
    const best = (lines: Map<Experience, Favorite & { liked: boolean }>): Favorite[] =>
      [...lines.values()]
        .filter((line) => worth(line) > 0 || (worth(line) === 0 && line.seconds >= 20))
        .sort((one, other) => worth(other) - worth(one) || other.seconds - one.seconds)
        .slice(0, 3)
        .map(({ place, because, mark, seconds }) => ({ place, because, mark, seconds }))
    return new Map([...found].map(([id, lines]) => [id, best(lines)]))
  }

  /** Visitors who agreed to be recognised, the most recent ones first unless told otherwise. */
  visitors(order: "last" | "seconds" | "visits" = "last"): { visitors: KnownVisitor[]; total: number } {
    const column = { last: "last", seconds: "seconds", visits: "visits" }[order]
    const rows = this.all(`SELECT id, star, color, rank, first, last, visits, seconds FROM visitor ORDER BY ${column} DESC, id DESC LIMIT ${MOST_VISITORS}`) as unknown as Omit<KnownVisitor, "favorites">[]
    const favorites = this.favorites(rows.map(({ id }) => id))
    return { visitors: rows.map((row) => ({ ...row, favorites: favorites.get(row.id) ?? [] })), total: Number(this.database.prepare("SELECT COUNT(*) AS count FROM visitor").get()!.count) }
  }

  /** One visitor: where they went during the last weeks, and what they liked. */
  visitor(id: number): (KnownVisitor & { stays: Stay[] }) | null {
    const row = this.database.prepare("SELECT id, star, color, rank, first, last, visits, seconds FROM visitor WHERE id = ?").get(id) as unknown as Omit<KnownVisitor, "favorites"> | undefined
    if (!row) return null
    const stays = this.all("SELECT place, started, seconds, stage, finds FROM stay WHERE visitor = ? ORDER BY started DESC LIMIT 200", id)
    return {
      ...row,
      favorites: this.favorites([id]).get(id) ?? [],
      stays: stays.map(({ place, started, seconds, stage, finds }) => ({ place: place as Place, started: Number(started), seconds: Number(seconds), stage: Number(stage), finds: String(finds).split(" ").filter(Boolean) })),
    }
  }

  /** What visitors wrote, the most recent first. */
  writings(kind: "comment" | "message", state: State | null, before = Number.MAX_SAFE_INTEGER): { writings: Writing[]; hasMore: boolean } {
    const states = state ? [state] : [...STATES]
    const holes = states.map(() => "?").join(",")
    const sql =
      kind === "message"
        ? `SELECT id, text, signature, answer, state, at FROM message WHERE state IN (${holes}) AND id < ? ORDER BY id DESC LIMIT ?`
        : `SELECT opinion.id, comment AS text, state, at, place, liked, mark, visitor, star, color, rank FROM opinion LEFT JOIN visitor ON visitor.id = opinion.visitor
           WHERE comment <> '' AND state IN (${holes}) AND opinion.id < ? ORDER BY opinion.id DESC LIMIT ?`
    const rows = this.all(sql, ...states, before, WRITINGS_PAGE + 1)
    const writings = rows.slice(0, WRITINGS_PAGE).map((row): Writing => ({
      kind,
      id: Number(row.id),
      text: String(row.text),
      state: row.state as State,
      at: Number(row.at),
      signature: String(row.signature ?? ""),
      answer: String(row.answer ?? ""),
      place: isExperience(row.place) ? row.place : null,
      liked: Boolean(row.liked),
      mark: row.mark === null || row.mark === undefined ? null : Number(row.mark),
      who: whoOf(row),
    }))
    return { writings, hasMore: rows.length > WRITINGS_PAGE }
  }

  /** Lines of one table, except for the prints and receipts: those are for the machine. */
  *lines(table: ExportTable): Generator<Record<string, unknown>> {
    for (const row of this.database.prepare(EXPORTS[table]).iterate()) yield row as Record<string, unknown>
  }
}

const moment = (column: string) => `strftime('%Y-%m-%dT%H:%M:%SZ', ${column} / 1000, 'unixepoch') AS ${column}`
const hour = "strftime('%Y-%m-%dT%H:00:00Z', hour * 3600, 'unixepoch') AS starts"
const EXPORTS = {
  hours: `SELECT place, ${hour}, entries, round(seconds) AS seconds FROM hourly ORDER BY hour, place`,
  endings: `SELECT place, ${hour}, span, stage, count FROM ending ORDER BY hour, place, span, stage`,
  visitors: `SELECT id, star, color, rank, ${moment("first")}, ${moment("last")}, visits, round(seconds) AS seconds FROM visitor ORDER BY id`,
  stays: `SELECT visitor, place, ${moment("started")}, round(seconds) AS seconds, stage, finds FROM stay ORDER BY id`,
  opinions: `SELECT id, place, liked, mark, comment, state, visitor, ${moment("at")} FROM opinion ORDER BY id`,
  messages: `SELECT id, text, signature, answer, state, ${moment("at")} FROM message ORDER BY id`,
} as const
export type ExportTable = keyof typeof EXPORTS
export const EXPORT_TABLES = Object.keys(EXPORTS) as ExportTable[]

/** One cell of a spreadsheet. A text that starts like a formula would be run by the software that opens it. */
export function csvCell(value: unknown): string {
  if (typeof value !== "string") return value === null || value === undefined ? "" : String(value)
  const safe = /^\s*[=+\-@]/.test(value) ? `'${value}` : value
  return /[",;\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}
