import { clamp } from "../../shared/math.ts"

export type Answer = "yes" | "no" | "silence"
export type Way = "absurd" | "dark"

export interface Reply {
  id: string
  answer: Answer
  /** Seconds between the end of the reading and the answer. */
  after: number
}

/** Below this many seconds an answer is quick, above it takes its time. */
const PIVOT = 2.6
/** From this many times in a row, the same answer says something else than itself. */
const TIRED = 3

/**
 * Listens to the way people answer rather than to what they answer.
 * Quick, changing, contradictory: the funny way. Slow, silent, always willing: the dark one.
 */
export class Compass {
  readonly replies: Reply[] = []
  private turns = 0
  private slips = 0

  answer(id: string, answer: Answer, after: number): void {
    this.replies.push({ id, answer, after })
  }

  /** Something already answered has been answered again, the other way. */
  changeMind(): void {
    this.turns++
  }

  /** Did the thing right after having refused it. */
  contradict(): void {
    this.slips++
  }

  get score(): number {
    let score = Math.min(this.turns, 2) * 0.8 + this.slips * 0.6
    let run = 0
    this.replies.forEach(({ answer, after }, i) => {
      const previous = this.replies[i - 1]?.answer
      run = answer === previous ? run + 1 : 1
      if (answer === "silence") {
        score -= 1.6
        return
      }
      score += clamp((PIVOT - after) / 2.6, -1, 1)
      if (previous && answer !== previous) score += 0.25
      // Somebody who keeps saying yes may be tired. Somebody who keeps saying no deserves a real counter.
      if (run >= TIRED) score += answer === "yes" ? -0.35 : 0.35
    })
    return score
  }

  get way(): Way {
    return this.score >= 0 ? "absurd" : "dark"
  }

  /** How clearly it leans, from -1 (dark) to 1 (absurd). It takes a few answers to lean at all. */
  get lean(): number {
    return clamp(this.score / 3, -1, 1) * clamp((this.replies.length - 2) / 4, 0, 1)
  }

  /** How fast this person goes, to speak at the same pace: under 1 for those in a hurry. */
  get tempo(): number {
    const spoken = this.replies.filter(({ answer }) => answer !== "silence")
    if (spoken.length < 2) return 1
    const mean = spoken.reduce((sum, { after }) => sum + after, 0) / spoken.length
    return clamp(0.62 + mean * 0.14, 0.7, 1.15)
  }
}

/** The dark way asks before it starts: only a yes opens it. */
export function openGate(way: Way, answer: Answer | null): Way {
  return way === "dark" && answer === "yes" ? "dark" : "absurd"
}

/** Whether a sentence that piles up refusals still means yes. Each of its words that denies turns it over. */
export function meansYes(denials: number): boolean {
  return denials % 2 === 0
}
