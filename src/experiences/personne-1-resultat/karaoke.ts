import { lang } from "../../shared/i18n.ts"

/** One sung line: each word with the seconds it starts and ends at, and what the line means. */
export interface Line {
  words: [word: string, from: number, to: number][]
  en: string
  fr: string
}

/** A line shows up a little before it is sung, and stays a little after. */
const [LEAD, STAY] = [0.35, 1.7]

export const startOf = (line: Line): number => line.words[0][1]
export const endOf = (line: Line): number => line.words.at(-1)![2]

/** The line to show at a given time, or -1 when nobody sings. */
export function lineAt(lines: readonly Line[], time: number): number {
  const at = lines.findLastIndex((line) => startOf(line) - LEAD <= time)
  return at >= 0 && time <= endOf(lines[at]) + STAY ? at : -1
}

/** How much of the translation has been said, from 0 to 1: it follows the words, not the clock. */
export function progressOf({ words }: Line, time: number): number {
  const total = words.reduce((sum, [word]) => sum + word.length, 0)
  let said = 0
  for (const [word, from, to] of words) said += word.length * Math.min(1, Math.max(0, (time - from) / Math.max(0.05, to - from)))
  return said / total
}

/** Shows the words of a song as they are sung, with what they mean in the language of the visitor. */
export class Karaoke {
  private readonly sung = Object.assign(document.createElement("p"), { lang: "ru", className: "karaoke-sung" })
  private readonly meant = Object.assign(document.createElement("p"), { className: "karaoke-meant" })
  private readonly note = Object.assign(document.createElement("p"), { className: "karaoke-note" })
  private readonly box: HTMLElement
  private lines: Line[] = []
  private shown = -1
  private wanted = ""

  constructor(box: HTMLElement) {
    this.box = box
    box.append(this.sung, this.meant, this.note)
  }

  /** `note` is what should be known before listening. It leaves with the first word. */
  async open(address: string, note = "", color = ""): Promise<void> {
    this.close()
    this.box.style.setProperty("--song", color || "var(--accent)")
    this.wanted = address
    this.note.textContent = note
    this.box.hidden = false
    const lines: Line[] = await fetch(address).then((answer) => (answer.ok ? answer.json() : []), () => [])
    if (this.wanted === address) this.lines = lines
  }

  close(): void {
    this.wanted = ""
    this.lines = []
    this.shown = -1
    this.box.hidden = true
    for (const line of [this.sung, this.meant, this.note]) line.replaceChildren()
  }

  update(time: number): void {
    if (this.box.hidden) return
    const at = lineAt(this.lines, time)
    if (at !== this.shown) this.show(at)
    if (at < 0) return
    const line = this.lines[at]
    for (const [i, [, from, to]] of line.words.entries()) {
      const { classList } = this.sung.children[i]
      classList.toggle("is-now", time >= from - 0.04 && time < to)
      classList.toggle("is-past", time >= to)
    }
    const progress = progressOf(line, time)
    const letters = [...this.meant.children].reduce((sum, { textContent }) => sum + textContent!.length, 0)
    let before = 0
    for (const word of this.meant.children) {
      word.classList.toggle("is-past", progress * letters >= before + word.textContent!.length / 2)
      before += word.textContent!.length
    }
  }

  private show(at: number): void {
    this.shown = at
    if (at >= 0) this.note.replaceChildren()
    const spread = (box: HTMLElement, words: string[]): void => box.replaceChildren(...words.flatMap((word, i) => {
      const part = document.createElement("span")
      part.textContent = word
      return i ? [" ", part] : [part]
    }))
    const line = this.lines[at]
    spread(this.sung, line ? line.words.map(([word]) => word) : [])
    // French punctuation holds on to the word before it.
    spread(this.meant, line ? line[lang].replace(/ (?=[?!:;»])/g, "\u00a0").replace(/« /g, "«\u00a0").split(" ") : [])
  }
}
