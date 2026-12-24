import type { Who } from "../../server/thread.ts"
import type { Favorite } from "../../server/reports.ts"
import { EXPERIENCES } from "../hub/catalog.ts"
import { COLORS, nameOf } from "../shared/alias.ts"
import type { Place } from "../shared/census.ts"
import { formatNumber, lang, t } from "../shared/i18n.ts"
import type { Moment } from "../shared/moments.ts"
import { type Experience, isExperience, STAGES } from "../shared/stages.ts"
import { el } from "./dom.ts"

const OTHERS: Partial<Record<Place, string>> = { cabinet: t("Devant le cabinet", "In front of the cabinet"), registre: t("Le registre", "The register"), "livre-d-or": t("Le livre d’or", "The guestbook"), non: t("Non", "No") }
export const titleOf = (place: Place): string => EXPERIENCES.find(({ id }) => id === place)?.title ?? OTHERS[place] ?? place
export const colorOf = (place: Place): string => EXPERIENCES.find(({ id }) => id === place)?.color ?? "#97a0b5"

/** What each step is called here. The keys are those of the code. */
const STAGE_NAMES: { [P in Experience]: Record<(typeof STAGES)[P][number], string> } = {
  microcosm: { light: t("bouge la lumière", "moves the light"), "kinds-2": t("2 pages du bestiaire", "2 bestiary pages"), "kinds-5": t("5 pages", "5 pages"), "kinds-10": t("10 pages", "10 pages"), "kinds-21": t("21 pages", "21 pages"), "kinds-42": t("bestiaire complet", "whole bestiary") },
  "drone-swarm": { "first-fish": t("un premier poisson", "a first fish"), tipped: t("le banc bascule", "the school turns"), "first-ring": t("un premier cercle", "a first circle"), rival: t("le rival arrive", "the rival comes"), won: t("banc repris, fin", "school won back, end") },
  "foret-procedurale": { "still-10": t("10 s immobile", "still for 10 s"), "still-42": t("42 secondes", "42 seconds"), minutes: t("42 minutes", "42 minutes"), hours: t("42 heures", "42 hours"), years: t("42 ans", "42 years") },
  "illusions-visuelles": {
    "figure-1": t("figure 1", "figure 1"),
    "figure-2": t("figure 2", "figure 2"),
    "figure-3": t("figure 3", "figure 3"),
    "figure-4": t("figure 4", "figure 4"),
    "figure-5": t("figure 5", "figure 5"),
    "figure-6": t("figure 6", "figure 6"),
    "figure-7": t("figure 7", "figure 7"),
    "figure-8": t("figure 8", "figure 8"),
    scores: t("le bilan", "the results"),
    colour: t("la couleur de la page", "the colour of the page"),
    picture: t("la dernière image", "the last picture"),
  },
  "fractales-vivantes": { flower: t("une fleur", "a flower"), "floor-1": t("étage 1", "floor 1"), "floor-5": t("étage 5", "floor 5"), "floor-10": t("étage 10", "floor 10"), "floor-20": t("étage 20", "floor 20"), "floor-42": t("étage 42", "floor 42"), "floor-43": t("plus bas encore", "even lower") },
  "lettres-muettes": { sentence: t("une phrase à soi", "their own sentence"), "letters-25": t("25 lettres tombées", "25 letters down"), "letters-100": t("100 lettres", "100 letters"), "letters-250": t("250 lettres", "250 letters"), "letters-1000": t("1 000 lettres", "1,000 letters") },
  "personne-1-resultat": { "first-thing": t("une première chose", "a first thing"), "first-door": t("une première porte", "a first door"), "doors-3": t("3 portes", "3 doors"), chase: t("la poursuite", "the chase"), "chase-over": t("poursuite finie", "chase over"), somebody: t("quelqu’un, fin", "somebody, end") },
  "le-detour": { "crossing-1": t("traversée 1", "crossing 1"), "crossing-2": t("traversée 2", "crossing 2"), "crossing-3": t("traversée 3", "crossing 3"), "crossing-4": t("traversée 4", "crossing 4"), "crossing-5": t("traversée 5", "crossing 5"), verdict: t("le bilan, fin", "the verdict, end") },
  "ecran-moteur": { guess: t("a parié", "made a guess"), year: t("un an", "one year"), moon: t("la Lune", "the Moon"), sun: t("le Soleil", "the Sun"), star: t("une étoile", "a star"), galaxy: t("la galaxie", "the galaxy"), web: t("la toile cosmique", "the cosmic web"), glow: t("la première lumière", "the first light"), beginning: t("le commencement", "the beginning"), film: t("le film, fin", "the film, end") },
  "les-echasses": { crumb: t("la miette", "the crumb"), "home-1": t("retour 1", "return 1"), "home-2": t("retour 2, échasses", "return 2, stilts"), "home-3": t("retour 3", "return 3"), end: t("la fin", "the end") },
  "bouchon-fantome": { driving: t("démarre", "sets off"), arrived: t("arrive, fin", "arrives, end"), again: t("repart", "sets off again") },
  non: { room: t("la pièce", "the room"), way: t("un des deux chemins", "one of the two ways"), cat: t("le chat", "the cat"), question: t("la vraie question", "the real question"), end: t("la fin", "the end") },
  "un-peu-plus-tot": { company: t("12 s de compagnie", "12 s of company"), alone: t("le bleu s’arrête", "the blue one stops"), outside: t("vu du dehors", "seen from outside"), held: t("tient maintenant, fin", "holds now, end"), again: t("une autre vie", "another life") },
  "retournez-vous": { turned: t("se retourne", "turns around"), late: t("le décor est en retard", "the scenery is late"), caught: t("a lu un mot", "read a word"), above: t("vu d’en haut", "seen from above"), question: t("la question, fin", "the question, end"), witness: t("a demandé à quelqu’un", "asked somebody"), mirror: t("a lu dans le miroir", "read in the mirror"), night: t("a dormi", "slept"), price: t("le prix du monde", "the price of the world") },
}

const FIND_NAMES: Record<Moment, string> = {
  "allodex-passage": t("le passage d’Allodex", "the Allodex passage"),
  ehdia: "Ehdia",
  letter: t("la lettre", "the letter"),
  somebody: t("quelqu’un", "somebody"),
  "chase-over": t("Lyra est rentrée", "Lyra is home"),
  "desert-seed": t("un mot dans le désert", "a word in the desert"),
  "everything-lit": t("un lieu tout éclairé", "a place fully lit"),
  "five-bolts": t("les cinq verrous", "the five bolts"),
  "two-plates": t("deux plaques de verre", "two plates of glass"),
  "new-keeper": t("gardien", "keeper"),
}
export const findName = (find: string): string => FIND_NAMES[find as Moment] ?? find

/** Name of a step, counted from 1. */
export function stageName(place: Place, stage: number): string {
  if (!isExperience(place) || stage < 1) return ""
  const key = (STAGES[place] as readonly string[])[stage - 1]
  return (STAGE_NAMES[place] as Record<string, string>)[key] ?? key
}

/** Somebody who agreed to be recognised is a full star with a name. Whoever is only passing is a ring without one. */
export function light(who: Who | null): HTMLElement {
  const star = el("i", who ? "light is-known" : "light")
  if (who) star.style.setProperty("--light", COLORS[who.color].hex)
  star.ariaHidden = "true"
  return star
}

export const nameFor = (who: Who | null): string => (who ? nameOf(who, lang, who.rank) : t("Quelqu’un", "Somebody"))

/** Short spans of time, as read on a control board. */
export function span(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  if (whole < 60) return `${whole} s`
  if (whole < 3600) return `${Math.floor(whole / 60)} min${whole < 600 && whole % 60 ? ` ${String(whole % 60).padStart(2, "0")}` : ""}`
  if (whole < 360_000) return `${Math.floor(whole / 3600)} h${Math.floor((whole % 3600) / 60) ? ` ${String(Math.floor((whole % 3600) / 60)).padStart(2, "0")}` : ""}`
  return `${formatNumber(whole / 3600)} h`
}

export const share = (value: number): string => (lang === "fr" ? `${Math.round(value * 100)}\u00a0%` : `${Math.round(value * 100)}%`)
export const count = (value: number, fr: string, en: string): string => t(`${formatNumber(value)} ${fr}${value > 1 ? "s" : ""}`, `${formatNumber(value)} ${en}${value === 1 ? "" : "s"}`)

const locale = lang === "fr" ? "fr-FR" : "en-GB"
export const clock = (at: number): string => new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
export function moment(at: number): string {
  const date = new Date(at)
  const isToday = date.toDateString() === new Date().toDateString()
  return isToday ? clock(at) : `${date.toLocaleDateString(locale, { day: "numeric", month: "short", ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) })}, ${clock(at)}`
}
export const dayName = (day: string, options: Intl.DateTimeFormatOptions): string => new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", ...options })

/** What somebody likes most, and how the panel knows. */
export function favorites(list: Favorite[]): HTMLElement {
  const line = el("span", "favorites")
  for (const { place, because, mark, seconds } of list) {
    const reason = because === "mark" ? t(`${mark} sur 10`, `${mark} out of 10`) : because === "like" ? t("aime", "likes it") : span(seconds)
    line.append(el("span", because === "time" ? "favorite" : "favorite is-said", titleOf(place), el("small", "", reason)))
  }
  return line
}
