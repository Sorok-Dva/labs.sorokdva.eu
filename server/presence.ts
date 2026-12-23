import type { Place } from "../src/shared/census.ts"

/** A page that stopped calling for this long is gone, even if it never said goodbye. */
export const STAY = 50_000
const MAX_PAGES = 5000

/**
 * Who is in the cabinet right now. Each open page has its own random number, kept here in memory while it stays open.
 * Nothing is written down, and nothing links two pages opened by the same visitor.
 */
export class Presence {
  /** In the order of their last call, the oldest first. */
  private readonly pages = new Map<string, { place: Place; until: number }>()

  enter(page: string, place: Place, now = Date.now()): void {
    this.forget(now)
    this.pages.delete(page)
    if (this.pages.size < MAX_PAGES) this.pages.set(page, { place, until: now + STAY })
  }

  leave(page: string): void {
    this.pages.delete(page)
  }

  has(page: string): boolean {
    return this.pages.has(page)
  }

  size(now = Date.now()): number {
    this.forget(now)
    return this.pages.size
  }

  count(now = Date.now()): Partial<Record<Place, number>> {
    this.forget(now)
    const here: Partial<Record<Place, number>> = {}
    for (const { place } of this.pages.values()) here[place] = (here[place] ?? 0) + 1
    return here
  }

  private forget(now: number): void {
    for (const [page, { until }] of this.pages) {
      if (until > now) return
      this.pages.delete(page)
    }
  }
}
