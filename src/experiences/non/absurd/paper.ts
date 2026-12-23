import type { Show } from "../show.ts"
import { play } from "../sound.ts"
import type { Line } from "../words.ts"
import type { StampTool } from "./stamp.ts"

/** Small helper: an element with a class and, often, a sentence. */
/** Seconds after which saying nothing is taken for what it is: not a yes. */
export const SILENCE = 40

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

/** One frame later, once the browser has seen the element where it starts from. */
export function settle(element: HTMLElement, className = "is-here"): void {
  element.getBoundingClientRect()
  element.classList.add(className)
}

/** Prints the refusal on a paper, exactly where the stamp came down. */
export function print(tool: StampTool, paper: HTMLElement, event: MouseEvent): void {
  const box = paper.getBoundingClientRect()
  // A key has no place on the paper: the stamp then comes down in the middle.
  const isKey = event.detail === 0
  const [x, y] = isKey ? [box.left + box.width * 0.6, box.top + box.height * 0.62] : [event.clientX, event.clientY]
  const angle = tool.hit(x, y)
  const mark = Object.assign(document.createElement("canvas"), { width: tool.mark.width, height: tool.mark.height, className: "mark" })
  mark.getContext("2d")!.drawImage(tool.mark, 0, 0)
  mark.style.left = `${((x - box.left) / box.width) * 100}%`
  mark.style.top = `${((y - box.top) / box.height) * 100}%`
  mark.style.rotate = `${angle}rad`
  paper.append(mark)
}

export interface Form {
  code: string
  title: Line
  body: Line
}

/** A sheet of the counter. The whole sheet can be stamped, wherever one wants. */
export function writeForm(show: Show, { code, title, body }: Form, tint: string): HTMLButtonElement {
  const form = make("button", `form is-${tint}`)
  form.type = "button"
  const head = make("span", "form-head")
  head.append(make("b", "", show.text(title)), make("i", "", code))
  const boxes = make("span", "form-boxes")
  boxes.ariaHidden = "true"
  for (let i = 0; i < 14; i++) boxes.append(make("i", ""))
  form.append(head, make("span", "form-body", show.text(body)), boxes)
  return form
}

/** Waits for a paper to be stamped, then sends it away. Answers false when nobody touched anything for too long. */
export async function stampPaper(show: Show, tool: StampTool, paper: HTMLButtonElement, desk: HTMLElement, patience = Infinity): Promise<boolean> {
  desk.append(paper)
  play.paper()
  settle(paper)
  if (show.hand.isKeyboard) paper.focus({ preventScroll: true })
  let isDone = false
  paper.addEventListener("click", (event) => {
    if (isDone) return
    isDone = true
    print(tool, paper, event)
    paper.classList.add("is-hit")
  })
  const since = show.now
  await show.until(() => isDone || (show.now - since > patience && show.hand.idle > patience))
  if (!isDone) {
    paper.classList.remove("is-here")
    await show.wait(0.4)
    paper.remove()
    return false
  }
  await show.wait(0.62)
  paper.classList.add("is-gone")
  play.paper()
  void show.wait(0.7).then(() => paper.remove())
  return true
}

/** A question on paper, with its two answers and, sometimes, a way to say that it makes no sense. */
export async function askOnPaper(show: Show, desk: HTMLElement, question: Line, yes: Line, no: Line, puzzled: Line | null, className = ""): Promise<"yes" | "no" | "puzzled"> {
  const paper = make("div", `form is-pink is-question ${className}`)
  paper.role = "group"
  const text = make("p", "form-question", show.text(question))
  text.id = "form-question"
  paper.setAttribute("aria-labelledby", text.id)
  const row = make("div", "form-answers")
  const given: { answer: "yes" | "no" | "puzzled" | null } = { answer: null }
  const add = (kind: "yes" | "no" | "puzzled", line: Line, parent: HTMLElement, style: string): HTMLButtonElement => {
    const button = make("button", style, show.text(line))
    button.type = "button"
    button.dataset.answer = kind
    button.addEventListener("click", () => (given.answer ??= kind))
    parent.append(button)
    return button
  }
  const first = add("yes", yes, row, "form-answer")
  add("no", no, row, "form-answer")
  paper.append(text, row)
  if (puzzled) add("puzzled", puzzled, paper, "form-puzzled")
  desk.append(paper)
  play.paper()
  settle(paper)
  if (show.hand.isKeyboard) first.focus({ preventScroll: true })
  await show.until(() => given.answer !== null, SILENCE)
  play.stamp()
  paper.classList.add("is-gone")
  await show.wait(0.45)
  paper.remove()
  // Whoever says nothing has not accepted anything.
  return given.answer ?? (puzzled ? "puzzled" : "no")
}
