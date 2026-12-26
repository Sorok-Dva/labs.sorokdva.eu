import { byId } from "../../shared/page.ts"
import { finalQuestion, replyTo } from "./choice.ts"
import type { Answer } from "./compass.ts"
import type { Show } from "./show.ts"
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
export async function askForReal(show: Show, direct: string | null = null): Promise<Answer> {
  const question = finalQuestion(direct === "registre")
  const lines = REAL[question]
  const why = byId("why")
  await show.hush()
  if (direct === null) {
    await show.say(REAL.intro, 0.4)
    await show.hush()
  }
  why.replaceChildren()
  why.hidden = false
  // The reasons stay in sight until the end: nobody has to remember them to choose.
  for (const reason of lines.why) {
    const paragraph = write(show, why, reason)
    paragraph.getBoundingClientRect()
    paragraph.classList.add("is-visible")
    if (direct === null) await show.wait(show.reading(paragraph.textContent!) * 0.8)
  }
  write(show, why, show.isAsking ? lines.ask : lines.state, "why-ask is-visible")
  why.scrollTop = why.scrollHeight
  if (show.hand.isKeyboard) why.focus({ preventScroll: true })

  const skip = byId<HTMLButtonElement>("skip")
  const kept = byId("kept")
  kept.textContent = show.text(lines.kept)
  skip.textContent = show.text(REAL.skip)
  skip.parentElement!.hidden = false
  const halves = byId("halves")
  halves.classList.add("is-low")
  halves.setAttribute("role", "group")
  halves.setAttribute("aria-labelledby", "why")
  const { answer } = await show.choose({ yes: lines.yes, no: lines.no, patience: direct === null ? PATIENCE : Infinity, skip })
  halves.classList.remove("is-low")
  halves.removeAttribute("role")
  halves.removeAttribute("aria-labelledby")
  skip.parentElement!.hidden = true
  why.hidden = true
  why.replaceChildren()
  return replyTo(question, answer)
}
