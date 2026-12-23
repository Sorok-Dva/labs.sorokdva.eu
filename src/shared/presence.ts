import type { Attendance, Place } from "./census.ts"
import { createTicket, isCounted, isRobot } from "./community.ts"
import { MAX_AGO } from "./gathering.ts"

/**
 * Tells the cabinet that this page is open, and learns how many others are.
 * The number is drawn again for every page and never stored: it only avoids counting the same page twice.
 */
const ENDPOINT = "/api/presence"
const BEAT = 20_000
const page = createTicket()

let place: Place | null = null
let listen: (attendance: Attendance, isPresent: boolean) => void = () => {}
/** Whether the server counts this page. */
let isPresent = false
let calls = 0
let timer = 0
/** When the visitor last touched the page, until it has been told. */
let touchedAt: number | null = null

async function call(to?: Place | null): Promise<Attendance | null> {
  const ago = touchedAt === null ? undefined : Math.round(performance.now() - touchedAt)
  touchedAt = null
  // Nothing about where, or with what: a gesture is only an age.
  const touched = to && ago !== undefined && ago <= MAX_AGO ? ago : undefined
  try {
    const options = to === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ page, place: to, touched }), keepalive: true }
    const response = await fetch(ENDPOINT, options)
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null
    return (await response.json()) as Attendance
  } catch {
    return null
  }
}

function plan(delay: number): void {
  clearTimeout(timer)
  timer = window.setTimeout(() => void refreshAttendance(), delay)
}

function leave(): void {
  if (!isPresent) return
  isPresent = false
  calls++
  void call(null)
}

/** Some days there are many people. What happens then is only downloaded on those days. */
async function join({ gathering }: Attendance, askedAt: number): Promise<void> {
  if (!gathering) return
  const answeredAt = performance.now()
  try {
    const { follow } = await import("../gathering/main.ts")
    if (follow(gathering, (askedAt + answeredAt) / 2)) plan(Math.max(500, gathering.pace * (0.9 + Math.random() * 0.2) - (performance.now() - answeredAt)))
  } catch {
    // The page is older than the site, or the network is gone: it is an ordinary day here.
  }
}

/** Calls again right away, for instance when the visitor has just left the register. */
export async function refreshAttendance(): Promise<void> {
  if (!place || document.hidden) return
  plan(BEAT)
  const current = ++calls
  // Whoever left the register can look at the others without being counted.
  const joins = isCounted() && !isRobot
  const wasPresent = isPresent
  isPresent = joins
  const askedAt = performance.now()
  const attendance = await call(joins ? place : wasPresent ? null : undefined)
  // The page was hidden or called again in the meantime: this answer is out of date.
  if (!attendance || current !== calls) return
  listen(attendance, joins)
  void join(attendance, askedAt)
}

/** Remembers a gesture until the next call. Only the last one counts. */
export function touch(): void {
  touchedAt = performance.now()
}

/** Counts this page while it is visible, and passes on every new count. */
export function attend(where: Place, onChange: typeof listen): void {
  place = where
  listen = onChange
  document.addEventListener("visibilitychange", () => (document.hidden ? leave() : void refreshAttendance()))
  addEventListener("pagehide", leave)
  addEventListener("pageshow", (event) => event.persisted && void refreshAttendance())
  void refreshAttendance()
}
