import "./base.css"
import { addressIn } from "./address.ts"
import { describeCompany } from "./attendance.ts"
import type { Place } from "./census.ts"
import { countVisitor } from "./community.ts"
import { visit } from "./follow.ts"
import { lang, localizeDocument, setLang, t } from "./i18n.ts"
import { hasOpinion, mountOpinion, openOpinion } from "./opinion.ts"
import { attend } from "./presence.ts"
import { createPrivacyNote } from "./privacy.ts"
import { isSoundOn, onSoundChange, setSound } from "./sound.ts"
import { isExperience } from "./stages.ts"

export interface ChromeOptions {
  /** Drawer to show open when the visitor goes back to the cabinet. */
  slug: Place
  title: string
  /** Paragraphs of the notice, in the current language. */
  notice: string[]
  hasSound?: boolean
  /** Writes the title and the live count, when they must not be plain text. */
  write?: (element: HTMLElement, text: string) => void
}

export function createLangSwitch(): HTMLElement {
  const group = document.createElement("div")
  group.className = "lang-switch"
  group.role = "group"
  group.ariaLabel = t("Langue", "Language")
  for (const code of ["fr", "en"] as const) {
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = code.toUpperCase()
    button.lang = code
    button.ariaPressed = String(code === lang)
    button.addEventListener("click", () => code !== lang && setLang(code))
    group.append(button)
  }
  return group
}

export function createSoundToggle(): HTMLButtonElement {
  const button = document.createElement("button")
  button.type = "button"
  button.className = "bar-button"
  const render = (enabled: boolean) => {
    button.textContent = enabled ? t("Couper le son", "Mute") : t("Activer le son", "Turn sound on")
  }
  render(isSoundOn())
  onSoundChange(render)
  button.addEventListener("click", () => setSound(!isSoundOn()))
  return button
}

/** Shared frame of every experience: way back to the cabinet, title, notice, sound and language. */
export function mountChrome(options: ChromeOptions): void {
  localizeDocument()
  countVisitor()
  visit(options.slug)

  const bar = document.createElement("header")
  bar.className = "bar"

  const back = document.createElement("a")
  back.className = "bar-back"
  back.href = `/#${options.slug}`
  back.innerHTML = `<b>[42]</b><span>${t("Cabinet", "Cabinet")}</span>`
  back.ariaLabel = t("Refermer le tiroir et revenir au cabinet", "Close the drawer and go back to the cabinet")

  const title = document.createElement("div")
  title.className = "bar-title"
  const name = document.createElement("h1")
  const write = options.write ?? ((element, text) => (element.textContent = text))
  write(name, options.title)
  const company = document.createElement("p")
  title.append(name, company)
  attend(options.slug, (attendance, isPresent) => write(company, describeCompany(attendance, options.slug, isPresent)))

  const notice = document.createElement("dialog")
  notice.className = "notice"
  const heading = document.createElement("h2")
  heading.textContent = options.title
  notice.append(heading)
  for (const text of options.notice) {
    const paragraph = document.createElement("p")
    paragraph.textContent = text
    notice.append(paragraph)
  }
  notice.append(createPrivacyNote())
  const close = document.createElement("button")
  close.type = "button"
  close.className = "button"
  close.textContent = t("Fermer la notice", "Close the notes")
  close.addEventListener("click", () => notice.close())
  const actions = document.createElement("div")
  actions.className = "notice-actions"
  actions.append(close)
  notice.append(actions)
  let beforeNotice: () => unknown = () => {}
  const { slug, title: label } = options
  if (isExperience(slug)) {
    const opinion = document.createElement("button")
    opinion.type = "button"
    opinion.className = "text-button"
    opinion.addEventListener("click", () => {
      notice.close()
      openOpinion(slug, label)
    })
    actions.append(opinion)
    beforeNotice = () => (opinion.textContent = hasOpinion(slug) ? t("Changer mon avis", "Change my opinion") : t("Donner mon avis", "Give my opinion"))
  }
  notice.addEventListener("click", (event) => {
    if (event.target === notice) notice.close()
  })

  const openNotice = document.createElement("button")
  openNotice.type = "button"
  openNotice.className = "bar-button"
  openNotice.textContent = t("Notice", "Notes")
  openNotice.addEventListener("click", () => {
    beforeNotice()
    notice.showModal()
  })

  const tools = document.createElement("div")
  tools.className = "bar-tools"
  if (options.hasSound) tools.append(createSoundToggle())
  tools.append(openNotice, createLangSwitch())

  bar.append(back, title, tools)
  document.body.prepend(bar)
  document.body.append(notice)
  if (isExperience(options.slug)) mountOpinion(options.slug, options.title)
}

/** Shares through the system sheet when there is one, otherwise copies. Returns the feedback to show. */
export async function shareText(text: string, path = location.pathname): Promise<string> {
  const url = new URL(addressIn(lang, path), location.origin).href
  const isTouch = matchMedia("(pointer: coarse)").matches
  if (isTouch && navigator.share) {
    try {
      await navigator.share({ text, url })
      return t("Partagé", "Shared")
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return ""
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`)
    return t("Copié dans le presse-papiers", "Copied to the clipboard")
  } catch {
    return t("Copie refusée par le navigateur", "The browser refused the copy")
  }
}
