import type { Place } from "../src/shared/census.ts"
import type { Moment } from "../src/shared/moments.ts"

/** Somebody who agreed to be recognised. The number is the one of a line in the file, and the rest makes a name. */
export interface Who {
  id: number
  star: number
  color: number
  rank: number
}

/** What the panel can tell. Without `who`, it was somebody. */
export type News =
  | { kind: "enter"; who: Who | null; place: Place; visits: number; isBack: boolean }
  | { kind: "move"; who: Who; place: Place; from: Place; seconds: number }
  | { kind: "stage"; who: Who | null; place: Place; stage: number }
  | { kind: "find"; who: Who | null; place: Place; moment: Moment }
  | { kind: "leave"; who: Who | null; place: Place; seconds: number; stage: number }
  | { kind: "opinion"; who: Who | null; place: Place; opinion: number; liked: boolean; mark: number | null; comment: string }
  | { kind: "message"; who: null; message: number; text: string; signature: string }
export type Happening = News & { id: number; at: number }

const MOST_KEPT = 300

/** What has just happened, for the panel only. Kept in memory: restarting the server forgets it. */
export class Thread {
  private readonly kept: Happening[] = []
  /** Told of each new thing, and with nothing at all when what was told before has changed. */
  private readonly listeners = new Set<(happening: Happening | null) => void>()
  private next = 1

  tell(news: News, at = Date.now()): void {
    const happening = { ...news, id: this.next++, at } as Happening
    this.kept.push(happening)
    if (this.kept.length > MOST_KEPT) this.kept.shift()
    for (const listener of this.listeners) listener(happening)
  }

  recent(): readonly Happening[] {
    return this.kept
  }

  /** Somebody asked to be forgotten, or took back what they wrote: it does not stay here either. */
  drop(matches: (happening: Happening) => boolean): void {
    const others = this.kept.filter((happening) => !matches(happening))
    if (others.length === this.kept.length) return
    this.kept.splice(0, this.kept.length, ...others)
    for (const listener of this.listeners) listener(null)
  }

  listen(listener: (happening: Happening | null) => void): () => void {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
}
