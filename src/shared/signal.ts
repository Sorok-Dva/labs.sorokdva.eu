import { isCounted, isRobot } from "./community.ts"
import { find } from "./follow.ts"
import type { Moment } from "./moments.ts"

const sent = new Set<Moment>()

/** Tells the cabinet that something has just happened, once per page. Only those who agreed to be recognised are named to the author. */
export function signal(moment: Moment): void {
  if (sent.has(moment) || isRobot || !isCounted()) return
  sent.add(moment)
  find(moment)
  fetch("/api/moment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ moment }), keepalive: true }).catch(() => {})
}
