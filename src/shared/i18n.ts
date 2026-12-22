import { addressIn, type Lang } from "./address.ts"

export type { Lang }

const STORAGE_KEY = "labs:lang"

function detectLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === "fr" || stored === "en") return stored
  } catch {
    // Storage can be blocked: fall through to the browser language.
  }
  return navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en"
}

export const lang: Lang = detectLang()

/** French punctuation and thousands must never be left alone at the start of a line, and 42 is never cut in two. */
function bindSpaces(text: string): string {
  return text.replace(/« /g, "«\u00a0").replace(/ (?=[»?!:;%])/g, "\u00a0").replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0").replace(/(quarante-)(?=deux)/gi, "$1\u2060")
}

export function t(fr: string, en: string): string {
  return lang === "fr" ? bindSpaces(fr) : en
}

export function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString(lang === "fr" ? "fr-FR" : "en-GB", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

/** A day written as YYYY-MM-DD, in full. */
export function formatDay(day: string): string {
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`))
}

/** A span of time in its most natural unit, from seconds to years. */
export function formatDuration(seconds: number): string {
  const units: [limit: number, size: number, fr: string, en: string][] = [
    [120, 1, "seconde", "second"],
    [2 * 3600, 60, "minute", "minute"],
    [72 * 3600, 3600, "heure", "hour"],
    [2 * 365 * 86400, 86400, "jour", "day"],
    [Infinity, 365 * 86400, "an", "year"],
  ]
  const [, size, fr, en] = units.find(([limit]) => seconds < limit)!
  const count = Math.floor(seconds / size)
  const value = formatNumber(count)
  return t(`${value} ${fr}${count > 1 ? "s" : ""}`, `${value} ${en}${count === 1 ? "" : "s"}`)
}

export function setLang(next: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Without storage the choice cannot survive the reload; nothing else to do.
  }
  location.reload()
}

/**
 * Pages are written in one language and carry the other one in `data-en` or `data-fr`.
 * The address follows, so that a link copied from the address bar shows a preview in the language of whoever sends it.
 */
export function localizeDocument(): void {
  document.documentElement.lang = lang
  for (const element of document.querySelectorAll<HTMLElement>(`[data-${lang}]`)) {
    const text = element.dataset[lang] ?? ""
    if (element instanceof HTMLMetaElement) element.content = text
    else element.textContent = text
  }
  const address = addressIn(lang, location.pathname)
  if (address !== location.pathname) history.replaceState(history.state, "", address + location.search + location.hash)
}
