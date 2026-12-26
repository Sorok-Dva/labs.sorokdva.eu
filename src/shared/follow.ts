import type { Place } from "./census.ts"
import { createTicket, isCounted, isRobot, onCountedChange } from "./community.ts"
import { FOLLOWING, MEMORY_MONTHS } from "./consent.ts"
import type { Moment } from "./moments.ts"
import { isExperience, STAGES } from "./stages.ts"

/**
 * Tells the author's panel that this page is open, and how far its visitor went.
 * A recognised browser sends the number it drew at random. For the others,
 * there is only the number of the page, drawn again every time and never written down.
 */
const STORAGE_KEY = "labs:follow"
const ENDPOINT = "/api/visit"
const BEAT = 20_000
const NUMBER = /^[0-9a-f]{32}$/

export type Answer = "yes" | "no"

interface Memory {
  answer: Answer | null
  /** The question has been seen, answered or not: it is never asked twice. */
  isAsked: boolean
  /** Seeing the former opt-in question does not mean the new notice has been seen. */
  isInformed: boolean
  number: string | null
  /** Last visit, in milliseconds. */
  lastAt: number
  /** Numbers the server has not confirmed erasing yet. */
  toErase: string[]
}

/** What the server knows about this browser. */
export interface Acquaintance {
  first: number
  last: number
  visits: number
  seconds: number
  rank: number
}

let fallback: Memory = { answer: null, isAsked: false, isInformed: false, number: null, lastAt: 0, toErase: [] }

/** Always read again: another tab may have answered in the meantime. */
function read(previous?: string | null): Memory {
  try {
    const raw = previous === undefined ? localStorage.getItem(STORAGE_KEY) : previous
    const stored = JSON.parse(raw ?? "null") as Partial<Memory> | null
    if (stored) {
      const isNumber = (value: unknown): value is string => typeof value === "string" && NUMBER.test(value)
      return {
        answer: stored.answer === "yes" || stored.answer === "no" ? stored.answer : null,
        isAsked: stored.isAsked === true,
        isInformed: stored.isInformed === true,
        number: isNumber(stored.number) ? stored.number : null,
        lastAt: Number(stored.lastAt) || 0,
        toErase: Array.isArray(stored.toErase) ? stored.toErase.filter(isNumber).slice(0, 5) : [],
      }
    }
  } catch {
    // Storage can be blocked: the memory then lasts as long as the page.
  }
  return fallback
}

function write(changes: Partial<Memory>): void {
  fallback = { ...read(), ...changes }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
  } catch {
    // Same as above.
  }
}

/** Whether this visitor is recognised from one visit to the next. Whoever left the register never is. */
export function isFollowed(): boolean {
  if (isRobot || !isCounted()) return false
  const { answer } = read()
  return FOLLOWING === "ask" ? answer === "yes" : answer !== "no"
}

/** What was answered, if anything was. Whoever left the register said no to everything. */
export function savedAnswer(): Answer | null {
  return isCounted() ? read().answer : "no"
}

/** Whether the question can still be asked. */
export function canAsk(): boolean {
  const { answer, isAsked } = read()
  return FOLLOWING === "ask" && !isRobot && isCounted() && answer === null && !isAsked
}

export function markAsked(): void {
  write({ isAsked: true })
}

/** Dismissing an information banner is never an explicit yes. */
export function needsNotice(): boolean {
  const { answer, isInformed } = read()
  return FOLLOWING === "unless-refused" && !isRobot && isCounted() && answer === null && !isInformed
}

export function markInformed(): void {
  write({ isInformed: true })
}

/** The number of this visitor, drawn the first time it is needed. Null for whoever is not followed. */
export function visitorNumber(): string | null {
  if (!isFollowed()) return null
  const { number, lastAt } = read()
  const limit = new Date()
  limit.setMonth(limit.getMonth() - MEMORY_MONTHS)
  if (number && lastAt > limit.getTime()) return number
  // After so long, nobody remembers anybody. The server has forgotten as well.
  const drawn = createTicket()
  write({ number: drawn, lastAt: Date.now() })
  return drawn
}

/** The number, without drawing one. Its name is taken from it. */
export function knownNumber(): string | null {
  return isFollowed() ? read().number : null
}

const changeListeners = new Set<() => void>()

/** Called whenever the visitor changes their mind. */
export function onFollowChange(listener: () => void): void {
  changeListeners.add(listener)
}

function refreshChoice(): void {
  for (const listener of changeListeners) listener()
}

// Keep notes up to date if the final question was answered in another tab or just before going back.
addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY) return
  const previous = read(event.oldValue)
  const current = read()
  if (previous.number !== current.number || previous.answer !== current.answer || previous.isInformed !== current.isInformed) refreshChoice()
})

/** A yes and a no weigh the same, and hold from the moment they are said. */
export async function answerFollowing(answer: Answer): Promise<void> {
  const { number, toErase } = read()
  if (answer === "yes") write({ answer, isAsked: true })
  else write({ answer, isAsked: true, number: null, lastAt: 0, toErase: number ? [...toErase, number] : toErase })
  await settle()
}

async function settle(): Promise<void> {
  // Drawn at once, so that whoever says yes learns their name straight away.
  visitorNumber()
  refreshChoice()
  await beat()
  await erase()
}

/** Asks the server to erase what it knows, until it says that it did. */
async function erase(): Promise<void> {
  for (const number of read().toErase) {
    if (await tell({ forget: number })) write({ toErase: read().toErase.filter((other) => other !== number) })
  }
}

// Leaving the register is a no to everything. Coming back only brings the counting back.
onCountedChange((isIn) => {
  const { number, toErase } = read()
  if (!isIn) write({ answer: "no", isAsked: true, number: null, lastAt: 0, toErase: number ? [...toErase, number] : toErase })
  void settle()
})

const page = createTicket()
let place: Place | null = null
let stage = 0
let isPresent = false
/** False as long as nobody answered: the site may be served without the desk. */
let isDeskOpen = false
let isDeskMissing = false

async function tell(body: unknown): Promise<Record<string, unknown> | null> {
  if (isRobot || isDeskMissing) return null
  try {
    const response = await fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true })
    // An older server does not know this address: no need to insist.
    if (response.status === 404 || response.status === 405) isDeskMissing = true
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null
    isDeskOpen = true
    return (await response.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

async function beat(): Promise<void> {
  if (!place || document.hidden) return
  if (!isCounted()) return leave()
  isPresent = true
  const visitor = visitorNumber()
  if (visitor) write({ lastAt: Date.now() })
  await tell({ page, place, stage, visitor })
}

function leave(): void {
  if (!isPresent) return
  isPresent = false
  void tell({ page })
}

/** Starts telling where this page is, while it is visible. */
export function visit(where: Place): void {
  if (place) return
  place = where
  document.addEventListener("visibilitychange", () => (document.hidden ? leave() : void beat()))
  addEventListener("pagehide", leave)
  addEventListener("pageshow", (event) => {
    if (!event.persisted) return
    void beat()
    refreshChoice()
  })
  setInterval(() => void beat(), BEAT)
  void beat().then(erase)
}

const stageListeners = new Set<(stage: string) => void>()

/** Called for each step reached for the first time in this page. */
export function onStage(listener: (stage: string) => void): void {
  stageListeners.add(listener)
}

/** The visitor has just reached a step of the experience. Going back to an earlier one changes nothing. */
export function reach(name: (typeof STAGES)[keyof typeof STAGES][number]): void {
  if (!place || !isExperience(place)) return
  const rank = (STAGES[place] as readonly string[]).indexOf(name) + 1
  if (rank <= stage) return
  stage = rank
  void beat()
  for (const listener of stageListeners) listener(name)
}

/** Something rare has just happened in this page. */
export function find(moment: Moment): void {
  if (place && isCounted()) void beat().then(() => tell({ page, found: moment }))
}

export function isDeskAnswering(): boolean {
  return isDeskOpen
}

/** What the cabinet knows about this browser, asked to the server itself. */
export async function askAboutMe(): Promise<Acquaintance | null> {
  const number = knownNumber()
  return number ? (((await tell({ about: number }))?.known as Acquaintance | null) ?? null) : null
}
