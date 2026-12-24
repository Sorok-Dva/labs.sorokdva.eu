import { LATE_COMES, type Life } from "./life.ts"

/** What is whispered during the first life, so that there is always something to do. */
export type Hint = "arrives" | "still" | "turning" | "call" | "answers" | "tag" | "one" | "two" | "three" | "hide" | "found" | "draw" | "faster" | "unanswered" | "away" | "onward" | "late"

/** Seconds of silence once it has stopped: nobody comments on it straight away. */
const SILENCE = 2.6

/** The right words for the present moment, or none. */
export function hintFor(life: Life): Hint | null {
  const { act, second, end, isWon, catches } = life
  const since = second - life.actBegan
  switch (act) {
    case "shy":
      return since > 0.3 ? "arrives" : null
    case "still":
      return isWon ? "turning" : "still"
    case "call":
      return isWon ? "answers" : "call"
    case "tag":
      return (["tag", "one", "two", "three"] as const)[Math.min(3, catches)]
    case "hide":
      return isWon ? "found" : "hide"
    case "dance":
      // It is about to stop. Whoever is drawing will notice by themselves.
      if (end - second < 1.6) return null
      return since > 4.5 && end - life.actBegan > 8.6 ? "faster" : "draw"
    case "gone": {
      if (second > LATE_COMES + 0.3) return "late"
      // The first time they call, somebody has to say it.
      const call = life.rings.find(({ by, born }) => by === "you" && born > end)
      if (call && second - call.born > 1.2 && second - call.born < 3.8) return "unanswered"
      return since < SILENCE ? null : since < SILENCE + 3.4 ? "away" : "onward"
    }
  }
}
