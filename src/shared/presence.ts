import type { Attendance, Place } from "./census.ts"
import { createTicket, isCounted, isRobot } from "./community.ts"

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

async function call(to?: Place | null): Promise<Attendance | null> {
  try {
    const options = to === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ page, place: to }), keepalive: true }
    const response = await fetch(ENDPOINT, options)
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null
    return (await response.json()) as Attendance
  } catch {
    return null
  }
}

function leave(): void {
  if (!isPresent) return
  isPresent = false
  calls++
  void call(null)
}

/** Calls again right away, for instance when the visitor has just left the register. */
export async function refreshAttendance(): Promise<void> {
  if (!place || document.hidden) return
  const current = ++calls
  // Whoever left the register can look at the others without being counted.
  const joins = isCounted() && !isRobot
  const wasPresent = isPresent
  isPresent = joins
  const attendance = await call(joins ? place : wasPresent ? null : undefined)
  // The page was hidden or called again in the meantime: this answer is out of date.
  if (attendance && current === calls) listen(attendance, joins)
}

/** Counts this page while it is visible, and passes on every new count. */
export function attend(where: Place, onChange: typeof listen): void {
  place = where
  listen = onChange
  document.addEventListener("visibilitychange", () => (document.hidden ? leave() : void refreshAttendance()))
  addEventListener("pagehide", leave)
  addEventListener("pageshow", (event) => event.persisted && void refreshAttendance())
  setInterval(() => void refreshAttendance(), BEAT)
  void refreshAttendance()
}
