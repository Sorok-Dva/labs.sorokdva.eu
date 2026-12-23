import { ACTS, END, type Gathering } from "../shared/gathering.ts"
import { Show } from "./show.ts"

/** The page forgets what it was asked to put away when it closes. The next page of the same tab still knows. */
const STORAGE_KEY = "labs:gathering"
/** Enough to get everything ready before the first light. */
const WARM_UP = 1500

let show: Show | null = null
let waiting = 0
let isOver = false
let latest: Gathering
/** Where zero falls on the clock of this page. */
let startAt = 0

function nameOf({ first, times }: Gathering): string {
  return `${first}/${times}`
}

function wasPutAway(state: Gathering): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === nameOf(state)
  } catch {
    return false
  }
}

function putAway(): void {
  isOver = true
  show = null
  try {
    sessionStorage.setItem(STORAGE_KEY, nameOf(latest))
  } catch {
    // It will come back on the next page, for a minute at most.
  }
}

/** Follows what the server says, received around `heardAt`. Returns false when there is nothing to follow any more. */
export function follow(state: Gathering, heardAt: number): boolean {
  if (isOver || wasPutAway(state)) return false
  latest = state
  if (show) {
    show.update(state)
    return true
  }
  startAt = heardAt - state.at
  if (performance.now() - startAt > ACTS.farewell) return false
  clearTimeout(waiting)
  waiting = window.setTimeout(() => {
    // A page that was hidden in the meantime hears about it again when it comes back.
    if (!document.hidden && !isOver && performance.now() - startAt < END) show ??= new Show(latest, startAt, putAway)
  }, Math.max(0, startAt - WARM_UP - performance.now()))
  return true
}
