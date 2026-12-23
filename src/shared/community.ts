import { type Census, columnOf, type Move, type QuestionId, QUESTIONS, type Standing, standingOf, TICKET } from "./census.ts"

/**
 * The visitor's side of the census. This browser remembers which column it stands in,
 * so that the server never needs to recognise anybody.
 */
const STORAGE_KEY = "labs:census"
const ENDPOINT = "/api/census"
const FRESH_FOR = 60_000

type Columns = Partial<Record<QuestionId, number>>
type Tickets = Partial<Record<QuestionId, string>>

interface Ledger {
  isOff: boolean
  /** Column of each answer, whether or not it could be sent. */
  answers: Columns
  /** Column in which the server has counted this browser. */
  counted: Columns
  /** Receipts of the answers sent. Nobody else can move or withdraw them. */
  tickets: Tickets
}

// Automated browsers are not visitors.
export const isRobot = navigator.webdriver === true

function cleanColumns(columns: unknown): Columns {
  const clean: Columns = {}
  if (typeof columns !== "object" || !columns) return clean
  for (const [id, column] of Object.entries(columns)) {
    if (Object.hasOwn(QUESTIONS, id) && Number.isInteger(column) && column >= 0 && column < QUESTIONS[id as QuestionId].size) clean[id as QuestionId] = column
  }
  return clean
}

function cleanTickets(tickets: unknown): Tickets {
  if (typeof tickets !== "object" || !tickets) return {}
  return Object.fromEntries(Object.entries(tickets).filter(([id, ticket]) => Object.hasOwn(QUESTIONS, id) && typeof ticket === "string" && TICKET.test(ticket)))
}

export function createTicket(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

let fallback: Ledger = { isOff: false, answers: {}, counted: {}, tickets: {} }

/** Always read again: another tab may have answered in the meantime. */
function readLedger(): Ledger {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Ledger> | null
    if (stored) {
      const tickets = cleanTickets(stored.tickets)
      const counted = cleanColumns(stored.counted)
      // The first hours of the register had no receipts: those answers are simply sent again.
      for (const id of Object.keys(counted) as QuestionId[]) if (!tickets[id]) delete counted[id]
      return { isOff: stored.isOff === true, answers: cleanColumns(stored.answers), counted, tickets }
    }
  } catch {
    // Storage can be blocked: the ledger then lasts as long as the page.
  }
  return fallback
}

function writeLedger(ledger: Ledger): void {
  fallback = ledger
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger))
  } catch {
    // Same as above.
  }
}

let census: Census | null = null
let censusAt = -Infinity
let flushTimer = 0
let sending: Promise<void> = Promise.resolve()

async function request(moves?: Move[]): Promise<boolean> {
  try {
    const response = await fetch(ENDPOINT, moves ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ moves }), keepalive: true } : {})
    // A static host without the census answers with a page: the cabinet then keeps its opinions to itself.
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return false
    census = (await response.json()) as Census
    censusAt = performance.now()
    return true
  } catch {
    return false
  }
}

async function send(): Promise<void> {
  if (isRobot) return
  const ledger = readLedger()
  const goal = ledger.isOff ? {} : ledger.answers
  const tickets: Tickets = { ...ledger.tickets }
  const moves: Move[] = []
  for (const question of Object.keys(QUESTIONS) as QuestionId[]) {
    const to = goal[question] ?? null
    const ticket = tickets[question]
    // A receipt without a count is an answer whose confirmation never came back.
    if (to === null ? !ticket : ledger.counted[question] === to) continue
    moves.push({ question, to, ticket: (tickets[question] ??= createTicket()) })
  }
  if (!moves.length) return
  // Receipts are written first: if the page closes halfway, sending the same ones again counts nothing twice.
  writeLedger({ ...ledger, tickets })
  if (!(await request(moves))) return
  const kept = Object.fromEntries(Object.entries(tickets).filter(([id]) => goal[id as QuestionId] !== undefined))
  writeLedger({ ...readLedger(), counted: { ...goal }, tickets: kept })
}

function flush(): Promise<void> {
  clearTimeout(flushTimer)
  flushTimer = 0
  sending = sending.then(send)
  return sending
}

/** Remembers an answer and sends it a little later, together with the next ones. */
export function record(question: QuestionId, value: number | string = "yes"): void {
  const column = columnOf(question, value)
  const ledger = readLedger()
  if (column < 0 || ledger.answers[question] === column) return
  writeLedger({ ...ledger, answers: { ...ledger.answers, [question]: column } })
  clearTimeout(flushTimer)
  flushTimer = window.setTimeout(() => void flush(), 1200)
}

/** Same as `record`, but only the first answer ever given counts. */
export function recordOnce(question: QuestionId, value: number | string = "yes"): void {
  if (readLedger().answers[question] === undefined) record(question, value)
}

/** The whole census, or null when it cannot be reached. */
export async function readCensus(): Promise<Census | null> {
  await flush()
  if (!census || performance.now() - censusAt > FRESH_FOR) await request()
  return census
}

/** Column in which the visitor stands, if this question was ever answered. */
export function answerTo(question: QuestionId): number | undefined {
  return readLedger().answers[question]
}

/** Where the visitor stands among the others. Null as long as there are too few of them to say anything. */
export function standing(question: QuestionId, from: Census | null): Standing | null {
  const { answers, counted } = readLedger()
  const column = answers[question]
  if (!from || column === undefined) return null
  return standingOf(from.tallies[question], column, counted[question] === column)
}

export async function compare(question: QuestionId, value: number | string): Promise<Standing | null> {
  record(question, value)
  return standing(question, await readCensus())
}

export function isCounted(): boolean {
  return !readLedger().isOff
}

const countedListeners = new Set<(isIn: boolean) => void>()

/** Called when the visitor leaves the register or comes back, for everything else that has to follow. */
export function onCountedChange(listener: (isIn: boolean) => void): void {
  countedListeners.add(listener)
}

/** Leaving the census also takes back everything that was counted. */
export function setCounted(value: boolean): Promise<void> {
  writeLedger({ ...readLedger(), isOff: !value })
  for (const listener of countedListeners) listener(value)
  return flush()
}

/** A visitor is somebody who touched something: pages opened by robots do not count. */
export function countVisitor(): void {
  const count = (event: Event) => {
    if (!event.isTrusted) return
    for (const type of ["pointerdown", "keydown"]) removeEventListener(type, count, true)
    record("visit")
  }
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, count, true)
}

addEventListener("pagehide", () => {
  if (flushTimer) void flush()
})
