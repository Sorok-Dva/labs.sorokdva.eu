import { createHash } from "node:crypto"
import type { DatabaseSync } from "node:sqlite"
import { aliasOf } from "../src/shared/alias.ts"
import type { Place } from "../src/shared/census.ts"
import { DETAIL_DAYS, MEMORY_MONTHS } from "../src/shared/consent.ts"
import type { Moment } from "../src/shared/moments.ts"
import { isExperience, stageCount } from "../src/shared/stages.ts"
import { inOneGo } from "./archive.ts"
import { STAY } from "./presence.ts"
import type { Thread, Who } from "./thread.ts"

export const HOUR = 3_600_000
const DAY = 24 * HOUR
/** After a pause this long, it is another visit. */
export const NEW_VISIT = 30 * 60_000
/** A page that hides often comes back: until then, nobody has left. */
export const GONE = 60_000
/** A page hidden for this long is over, and joins the totals. */
export const OVER = 10 * 60_000
const FLUSH = 10_000

/** Limits between lengths of stay, in seconds. Precise enough for a median, and says nothing about anybody. */
export const SPANS = [5, 10, 20, 30, 45, 60, 90, 120, 180, 300, 480, 720, 1200, 1800, 3600, 7200]

/** The worst visitor will try to fill the disk. Beyond these, people are still counted, but nobody is recognised. */
export interface Ceilings {
  pages: number
  visitors: number
  visitorsPerDay: number
  stays: number
  staysPerDay: number
}
const CEILINGS: Ceilings = { pages: 5000, visitors: 100_000, visitorsPerDay: 3000, stays: 400_000, staysPerDay: 20_000 }

/** What is known about somebody, as told to themselves and to the panel. */
export interface Acquaintance {
  first: number
  last: number
  visits: number
  seconds: number
  /** Tells apart two visitors whose numbers give the same name. */
  rank: number
}

interface Follower extends Omit<Acquaintance, "rank"> {
  who: Who
  /** Of this visit only. */
  recent: number
}

interface Page {
  /** Tells pages apart in the panel. The number of the page itself never leaves this file. */
  key: number
  place: Place
  stage: number
  since: number
  seconds: number
  /** Time already spent here when the visitor agreed to be recognised. It is not theirs. */
  before: number
  /** Last sign of life, for a visible page. */
  awake: number | null
  asleepSince: number
  isGone: boolean
  follower: Follower | null
  stay: number | null
  finds: Set<Moment>
}

export interface Here {
  key: string
  who: Who | null
  place: Place
  stage: number
  since: number
  /** Time spent on this page, on the site during this visit, and over all visits. */
  seconds: number
  recent: number
  total: number
  visits: number
}

function printOf(number: string): Buffer {
  return createHash("sha256").update(`visitor:${number}`).digest().subarray(0, 16)
}

function monthsBefore(now: number, months: number): number {
  const date = new Date(now)
  date.setUTCMonth(date.getUTCMonth() - months)
  return date.getTime()
}

/**
 * Who is where, how far, and for how long. Pages live in memory. The file only gets totals by the hour,
 * and the visits of those who agreed to be recognised. No address and nothing about the machine ever gets here.
 */
export class Visits {
  private readonly database: DatabaseSync
  private readonly thread: Thread
  private readonly ceilings: Ceilings
  private readonly pages = new Map<string, Page>()
  private readonly followers = new Map<number, Follower>()
  private readonly hours = new Map<string, { place: Place; hour: number; entries: number; seconds: number }>()
  private readonly endings = new Map<string, { place: Place; hour: number; span: number; stage: number; count: number }>()
  private readonly changed = new Set<Page>()
  private nextKey = 1
  private today = { day: 0, visitors: 0, stays: 0 }
  private visitorCount: number
  private stayCount: number
  onChange: () => void = () => {}

  constructor(database: DatabaseSync, thread: Thread, ceilings: Partial<Ceilings> = {}) {
    this.database = database
    this.thread = thread
    this.ceilings = { ...CEILINGS, ...ceilings }
    this.visitorCount = Number(database.prepare("SELECT COUNT(*) AS count FROM visitor").get()!.count)
    this.stayCount = Number(database.prepare("SELECT COUNT(*) AS count FROM stay").get()!.count)
  }

  /** A page says where it is and how far. With the number of its visitor, if they agreed to it. */
  enter(name: string, place: Place, stage: number, number: string | null, now = Date.now()): void {
    this.sweep(now)
    this.count(now)
    let page = this.pages.get(name)
    if (page && page.place !== place) {
      this.end(name, page, now)
      page = undefined
    }
    if (!page && this.pages.size >= this.ceilings.pages) return
    const follower = number === null ? null : this.recognise(number, now)
    const reached = Math.min(Math.max(0, stage), stageCount(place))
    if (!page) {
      page = { key: this.nextKey++, place, stage: reached, since: now, seconds: 0, before: 0, awake: now, asleepSince: 0, isGone: false, follower, stay: null, finds: new Set() }
      this.announce(page, now)
      this.pages.set(name, page)
      this.hourOf(place, now).entries++
      if (follower) this.openStay(page, now)
    } else {
      const wasGone = page.isGone
      this.tick(page, now)
      Object.assign(page, { awake: now, isGone: false })
      if (follower !== page.follower) {
        // They have just agreed, or changed their mind: what came before is not part of it.
        page.follower = follower
        page.stay = null
        if (follower) {
          page.before = page.seconds
          this.openStay(page, now)
          this.thread.tell({ kind: "enter", who: follower.who, place, visits: follower.visits, isBack: false }, now)
        }
      } else if (wasGone) this.thread.tell({ kind: "enter", who: follower?.who ?? null, place, visits: follower?.visits ?? 0, isBack: true }, now)
      if (reached > page.stage) {
        page.stage = reached
        this.changed.add(page)
        this.thread.tell({ kind: "stage", who: follower?.who ?? null, place, stage: reached }, now)
      }
    }
    this.onChange()
  }

  /** The page is hidden or closed. It may still come back. */
  leave(name: string, now = Date.now()): void {
    const page = this.pages.get(name)
    if (!page || page.awake === null) return
    this.tick(page, now)
    page.awake = null
    page.asleepSince = now
    this.onChange()
  }

  found(name: string, moment: Moment, now = Date.now()): void {
    const page = this.pages.get(name)
    if (!page || page.finds.has(moment)) return
    page.finds.add(moment)
    this.changed.add(page)
    this.thread.tell({ kind: "find", who: page.follower?.who ?? null, place: page.place, moment }, now)
  }

  /** Erases a visitor: the number, the visits, and the name on what they thought of the experiences. */
  forget(number: string): number | null {
    this.flush()
    const row = this.database.prepare("SELECT id FROM visitor WHERE print = ?").get(printOf(number))
    if (!row) return null
    const id = Number(row.id)
    for (const page of this.pages.values()) if (page.follower?.who.id === id) Object.assign(page, { follower: null, stay: null })
    this.followers.delete(id)
    this.erase([id])
    this.thread.drop(({ who }) => who?.id === id)
    this.onChange()
    return id
  }

  /** What the file knows about a number, for the browser that holds it. */
  acquaintance(number: string): Acquaintance | null {
    this.flush()
    const row = this.database.prepare("SELECT first, last, visits, seconds, rank FROM visitor WHERE print = ?").get(printOf(number))
    return row ? { first: Number(row.first), last: Number(row.last), visits: Number(row.visits), seconds: Number(row.seconds), rank: Number(row.rank) } : null
  }

  /** The line of a visitor who is known already. An opinion alone never makes one. */
  idOf(number: string): Who | null {
    const row = this.database.prepare("SELECT id, star, color, rank FROM visitor WHERE print = ?").get(printOf(number))
    return row ? { id: Number(row.id), star: Number(row.star), color: Number(row.color), rank: Number(row.rank) } : null
  }

  /** Everybody whose page is visible, once each: the last page opened by somebody is where they are. */
  here(now = Date.now()): Here[] {
    this.sweep(now)
    const people = new Map<string, Here>()
    for (const page of this.pages.values()) {
      if (page.awake === null) continue
      const { follower } = page
      const running = Math.min(now - page.awake, STAY) / 1000
      const key = follower ? `v${follower.who.id}` : `p${page.key}`
      const known = people.get(key)
      if (known && known.since > page.since) continue
      const seconds = page.seconds + running
      people.set(key, {
        key,
        who: follower?.who ?? null,
        place: page.place,
        stage: page.stage,
        since: page.since,
        seconds,
        recent: follower ? follower.recent + running : seconds,
        total: follower ? follower.seconds + running : seconds,
        visits: follower?.visits ?? 0,
      })
    }
    return [...people.values()].sort((one, other) => one.since - other.since)
  }

  /** Notices the pages that stopped calling, and closes those that will not come back. */
  sweep(now = Date.now()): void {
    let hasChanged = false
    for (const [name, page] of this.pages) {
      if (page.awake !== null && now - page.awake > STAY) {
        // It went quiet without a word: it was last seen when it last called.
        page.asleepSince = page.awake
        page.awake = null
        hasChanged = true
      }
      if (page.awake !== null) continue
      const quiet = now - page.asleepSince
      if (quiet > GONE && !page.isGone) {
        page.isGone = true
        const { follower, place, stage } = page
        const isElsewhere = follower !== null && [...this.pages.values()].some((other) => other !== page && other.follower === follower && !other.isGone)
        if (!isElsewhere && (follower || isExperience(place))) {
          this.thread.tell({ kind: "leave", who: follower?.who ?? null, place, seconds: follower ? follower.recent : page.seconds, stage }, page.asleepSince)
        }
      }
      if (quiet > OVER) this.end(name, page, now)
    }
    if (hasChanged) this.onChange()
  }

  /** Writes down what has changed. */
  flush(): void {
    if (!this.hours.size && !this.endings.size && !this.changed.size) return
    const addHour = this.database.prepare("INSERT INTO hourly VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET entries = entries + excluded.entries, seconds = seconds + excluded.seconds")
    const addEnding = this.database.prepare("INSERT INTO ending VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET count = count + excluded.count")
    const setStay = this.database.prepare("UPDATE stay SET seconds = ?, stage = ?, finds = ? WHERE id = ?")
    const setVisitor = this.database.prepare("UPDATE visitor SET last = ?, visits = ?, seconds = ? WHERE id = ?")
    const seen = new Set<Follower>()
    inOneGo(this.database, () => {
      for (const { place, hour, entries, seconds } of this.hours.values()) addHour.run(place, hour, entries, seconds)
      for (const { place, hour, span, stage, count } of this.endings.values()) addEnding.run(place, hour, span, stage, count)
      for (const { stay, seconds, before, stage, finds, follower } of this.changed) {
        if (stay !== null) setStay.run(seconds - before, stage, [...finds].join(" "), stay)
        if (follower) seen.add(follower)
      }
      for (const { who, last, visits, seconds } of seen) setVisitor.run(last, visits, seconds, who.id)
    })
    this.hours.clear()
    this.endings.clear()
    this.changed.clear()
  }

  /** What is too old goes: the details of the visits first, then the numbers. Totals stay. */
  tidy(now = Date.now()): void {
    this.flush()
    this.stayCount -= Number(this.database.prepare("DELETE FROM stay WHERE started < ?").run(now - DETAIL_DAYS * DAY).changes)
    const old = this.database.prepare("SELECT id FROM visitor WHERE last < ?").all(monthsBefore(now, MEMORY_MONTHS))
    if (old.length) this.erase(old.map(({ id }) => Number(id)))
  }

  /** Runs everything that happens by itself. Returns how to stop. */
  start(): () => void {
    this.tidy()
    const timers = [setInterval(() => this.sweep(), 2000), setInterval(() => this.flush(), FLUSH), setInterval(() => this.tidy(), 6 * HOUR)]
    for (const timer of timers) timer.unref()
    return () => timers.forEach(clearInterval)
  }

  /** Every open page is over. */
  close(now = Date.now()): void {
    for (const [name, page] of this.pages) this.end(name, page, now)
    this.flush()
  }

  private announce(page: Page, now: number): void {
    const { follower, place } = page
    const visits = follower?.visits ?? 0
    let from: Page | null = null
    if (follower) for (const other of this.pages.values()) if (other.follower === follower && !other.isGone && (!from || other.key > from.key)) from = other
    if (follower && from) {
      // They went there from another page: nobody has left.
      if (from.awake === null) from.isGone = true
      if (from.place !== place) this.thread.tell({ kind: "move", who: follower.who, place, from: from.place, seconds: from.seconds }, now)
    } else this.thread.tell({ kind: "enter", who: follower?.who ?? null, place, visits, isBack: false }, now)
  }

  private recognise(number: string, now: number): Follower | null {
    const print = printOf(number)
    const row = this.database.prepare("SELECT * FROM visitor WHERE print = ?").get(print)
    if (row) {
      const id = Number(row.id)
      let follower = this.followers.get(id)
      if (!follower) {
        follower = { who: { id, star: Number(row.star), color: Number(row.color), rank: Number(row.rank) }, first: Number(row.first), last: Number(row.last), visits: Number(row.visits), seconds: Number(row.seconds), recent: 0 }
        this.followers.set(id, follower)
      }
      if (now - follower.last > NEW_VISIT) {
        follower.visits++
        follower.recent = 0
      }
      follower.last = Math.max(follower.last, now)
      return follower
    }
    if (this.visitorCount >= this.ceilings.visitors || this.today.visitors >= this.ceilings.visitorsPerDay) return null
    const { star, color } = aliasOf(number)
    const rank = Number(this.database.prepare("SELECT COALESCE(MAX(rank), 0) AS rank FROM visitor WHERE star = ? AND color = ?").get(star, color)!.rank) + 1
    const { lastInsertRowid } = this.database.prepare("INSERT INTO visitor (print, star, color, rank, first, last, visits, seconds) VALUES (?, ?, ?, ?, ?, ?, 1, 0)").run(print, star, color, rank, now, now)
    this.visitorCount++
    this.today.visitors++
    const follower: Follower = { who: { id: Number(lastInsertRowid), star, color, rank }, first: now, last: now, visits: 1, seconds: 0, recent: 0 }
    this.followers.set(follower.who.id, follower)
    return follower
  }

  private openStay(page: Page, now: number): void {
    this.changed.add(page)
    if (this.stayCount >= this.ceilings.stays || this.today.stays >= this.ceilings.staysPerDay) return
    const { lastInsertRowid } = this.database.prepare("INSERT INTO stay (visitor, place, started, seconds, stage, finds) VALUES (?, ?, ?, 0, ?, '')").run(page.follower!.who.id, page.place, now, page.stage)
    page.stay = Number(lastInsertRowid)
    this.stayCount++
    this.today.stays++
  }

  /** Adds the time since the last sign of life. A silence longer than usual does not count. */
  private tick(page: Page, now: number): void {
    if (page.awake === null) return
    const seconds = Math.min(Math.max(0, now - page.awake), STAY) / 1000
    if (!seconds) return
    page.seconds += seconds
    if (page.follower) {
      page.follower.seconds += seconds
      page.follower.recent += seconds
      page.follower.last = Math.max(page.follower.last, now)
    }
    this.hourOf(page.place, now).seconds += seconds
    this.changed.add(page)
  }

  private end(name: string, page: Page, now: number): void {
    if (page.awake !== null) this.tick(page, now)
    const span = SPANS.findIndex((limit) => page.seconds < limit)
    const hour = Math.floor(page.since / HOUR)
    const ending = { place: page.place, hour, span: span < 0 ? SPANS.length : span, stage: page.stage, count: 1 }
    const key = `${ending.place} ${hour} ${ending.span} ${ending.stage}`
    const known = this.endings.get(key)
    if (known) known.count++
    else this.endings.set(key, ending)
    this.changed.add(page)
    this.pages.delete(name)
    const { follower } = page
    if (follower && ![...this.pages.values()].some((other) => other.follower === follower)) {
      this.flush()
      this.followers.delete(follower.who.id)
    }
  }

  private hourOf(place: Place, now: number): { entries: number; seconds: number } {
    const hour = Math.floor(now / HOUR)
    const key = `${place} ${hour}`
    let total = this.hours.get(key)
    if (!total) this.hours.set(key, (total = { place, hour, entries: 0, seconds: 0 }))
    return total
  }

  /** The limits of the day start again at midnight. */
  private count(now: number): void {
    const day = Math.floor(now / DAY)
    if (day !== this.today.day) this.today = { day, visitors: 0, stays: 0 }
  }

  private erase(ids: number[]): void {
    const steps = ["DELETE FROM stay WHERE visitor = ?", "UPDATE opinion SET visitor = NULL WHERE visitor = ?", "DELETE FROM visitor WHERE id = ?"].map((sql) => this.database.prepare(sql))
    inOneGo(this.database, () => {
      for (const id of ids) steps.forEach((step, i) => {
        const { changes } = step.run(id)
        if (i === 0) this.stayCount -= Number(changes)
        if (i === 2) this.visitorCount -= Number(changes)
      })
    })
    // The journal still holds the old pages: it goes as well.
    this.database.exec("PRAGMA wal_checkpoint(TRUNCATE)")
  }
}
