import { byId } from "../../shared/page.ts"
import { type Choice, isVisitCounted, keepChoice, readChoice } from "./choice.ts"
import type { Answer } from "./compass.ts"
import { PLAIN, type Show } from "./show.ts"
import { type Line, REAL } from "./words.ts"

/** Seconds without an answer before the visit goes on. What had been chosen before is then kept. */
const PATIENCE = 45

function write(show: Show, parent: HTMLElement, line: Line, className = ""): HTMLElement {
  const paragraph = document.createElement("p")
  paragraph.className = className
  paragraph.textContent = show.text(line)
  parent.append(paragraph)
  return paragraph
}

/**
 * The real one. It says why, it says what changes, and both answers weigh the same.
 * Whoever does not answer has not changed anything.
 */
export async function askForReal(show: Show): Promise<Answer> {
  const before: Choice | null = readChoice()
  const why = byId("why")
  await show.hush()
  await show.say(REAL.after[before ?? "null"], 0.4)
  await show.hush()
  why.replaceChildren()
  why.hidden = false
  if (show.hand.isKeyboard) why.focus({ preventScroll: true })
  // The reasons stay in sight until the end: nobody has to remember them to choose.
  for (const reason of [...REAL.why, isVisitCounted() ? REAL.counted : REAL.uncounted]) {
    const paragraph = write(show, why, reason)
    paragraph.getBoundingClientRect()
    paragraph.classList.add("is-visible")
    await show.wait(show.reading(paragraph.textContent!) * 0.8)
  }
  write(show, why, show.isAsking ? REAL.ask : REAL.state, "why-ask is-visible")

  const skip = byId<HTMLButtonElement>("skip")
  const kept = byId("kept")
  kept.textContent = show.text(REAL.kept[before ?? "null"])
  skip.textContent = show.text(REAL.skip)
  skip.parentElement!.hidden = false
  byId("halves").classList.add("is-low")
  const { answer } = await show.choose({ ...PLAIN, patience: PATIENCE, skip })
  byId("halves").classList.remove("is-low")
  skip.parentElement!.hidden = true
  why.hidden = true
  why.replaceChildren()
  if (answer !== "silence") void keepChoice(answer)
  return answer
}
