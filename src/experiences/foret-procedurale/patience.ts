export type Rendezvous = "seconds" | "minutes" | "hours" | "years"

const HOUR = 3600
const YEAR = 365 * 24 * HOUR

/** The forest keeps four appointments with whoever leaves it alone, in seconds. */
export const APPOINTMENTS: readonly { id: Rendezvous; after: number }[] = [
  { id: "seconds", after: 42 },
  { id: "minutes", after: 42 * 60 },
  { id: "hours", after: 42 * HOUR },
  { id: "years", after: 42 * YEAR },
]
/** Clocks are adjusted all the time. Beyond this, somebody travelled. */
const PARADOX = 90

/** Whether someone who left at `last` deserves to be waited for: gone for long, or back before leaving. */
export function isLongAbsence(now: number, last: number): boolean {
  const away = (now - last) / 1000
  return away >= APPOINTMENTS[2].after || away < -PARADOX
}

/**
 * Time since the last gesture, read on the visitor's clock and nowhere else.
 * A sleeping computer, a closed page or a clock set forty-two years ahead are all the same to the forest.
 */
export class Patience {
  private last: number
  private rank = -1

  /** `remembered` is the date of the last gesture of a previous visit, if there was one. */
  constructor(now: number, remembered?: number) {
    // Shorter absences are ordinary: they do not deserve a welcome.
    this.last = remembered !== undefined && isLongAbsence(now, remembered) ? remembered : now
  }

  waited(now: number): number {
    return Math.max(0, (now - this.last) / 1000)
  }

  /** The appointment that has just been reached. When several are reached at once, only the longest counts. */
  check(now: number): Rendezvous | "paradox" | null {
    if ((now - this.last) / 1000 < -PARADOX) {
      this.gesture(now)
      return "paradox"
    }
    const waited = this.waited(now)
    const rank = APPOINTMENTS.findLastIndex(({ after }) => waited >= after)
    if (rank <= this.rank) return null
    this.rank = rank
    return APPOINTMENTS[rank].id
  }

  gesture(now: number): void {
    this.last = now
    this.rank = -1
  }

  /** Date of the last gesture, to be remembered until the next visit. */
  get since(): number {
    return this.last
  }
}
