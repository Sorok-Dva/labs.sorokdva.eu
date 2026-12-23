import { isCounted, isRobot } from "./community.ts"
import type { Moment } from "./moments.ts"

const sent = new Set<Moment>()

/** Tells the cabinet that something has just happened, once per page, and nothing about whom it happened to. */
export function signal(moment: Moment): void {
  if (sent.has(moment) || isRobot || !isCounted()) return
  sent.add(moment)
  fetch("/api/moment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ moment }), keepalive: true }).catch(() => {})
}
