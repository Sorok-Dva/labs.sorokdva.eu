import { t } from "./i18n.ts"

export function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Élément introuvable : ${id}`)
  return element as T
}

/** Changes the tab title while the visitor looks elsewhere. */
export function setAwayTitle(fr: string, en: string): void {
  const title = document.title
  document.addEventListener("visibilitychange", () => {
    document.title = document.hidden ? t(fr, en) : title
  })
}

/** One line of narration at a time. Later lines wait for the current one to have been read. */
export class Narrator {
  private readonly element: HTMLElement
  private readonly queue: { text: string; seconds: number }[] = []
  private remaining = 0

  constructor(element: HTMLElement) {
    this.element = element
  }

  say(text: string, seconds = 5): void {
    this.queue.push({ text, seconds })
  }

  /** Drops everything that was waiting and speaks at once. */
  interrupt(text: string, seconds = 5): void {
    this.queue.length = 0
    this.remaining = 0
    this.element.classList.remove("is-visible")
    this.say(text, seconds)
  }

  silence(): void {
    this.queue.length = 0
    this.remaining = 0
    this.element.classList.remove("is-visible")
  }

  update(dt: number): void {
    this.remaining -= dt
    if (this.remaining > 0) return
    if (this.element.classList.contains("is-visible") && this.queue.length) {
      this.element.classList.remove("is-visible")
      this.remaining = 0.5
      return
    }
    const next = this.queue.shift()
    if (next) {
      this.element.textContent = next.text
      this.element.classList.add("is-visible")
      this.remaining = next.seconds
    } else if (this.element.classList.contains("is-visible")) {
      this.element.classList.remove("is-visible")
      this.remaining = 0.5
    }
  }
}
