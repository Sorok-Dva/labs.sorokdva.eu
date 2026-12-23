import { formatNumber, t } from "../../shared/i18n.ts"
import type { DeviceId, LandmarkId } from "./thrust.ts"
import { YEAR } from "./voyage.ts"

type Unit = [limit: number, size: number, fr: string, en: string]

const LENGTHS: Unit[] = [
  [1e-9, 1e-12, "picomètre", "picometre"],
  [1e-6, 1e-9, "nanomètre", "nanometre"],
  [1e-3, 1e-6, "micromètre", "micrometre"],
  [1e-2, 1e-3, "millimètre", "millimetre"],
  [1, 1e-2, "centimètre", "centimetre"],
  [1e3, 1, "mètre", "metre"],
  [1e9, 1e3, "kilomètre", "kilometre"],
  [Infinity, 1e9, "million de kilomètres", "million kilometres"],
]

/** A length in its most natural unit, from atoms to planets. `digits` caps the figures after the point. */
export function formatDistance(metres: number, digits = 2): string {
  const [, unit, fr, en] = LENGTHS.find(([limit]) => metres < limit)!
  const value = metres / unit
  // Never more than what can be read while it changes.
  const text = formatNumber(value, Math.min(digits, value < 10 ? 2 : value < 100 ? 1 : 0))
  if (unit === 1e9) return t(`${text}\u00a0${value >= 2 ? "millions de kilomètres" : fr}`, `${text}\u00a0${en}`)
  return t(`${text}\u00a0${fr}${value >= 2 ? "s" : ""}`, `${text}\u00a0${en}${value === 1 ? "" : "s"}`)
}

const MONTH = YEAR / 12
const SPANS: Unit[] = [
  [120, 1, "seconde", "second"],
  [2 * 3600, 60, "minute", "minute"],
  [48 * 3600, 3600, "heure", "hour"],
  [60 * 86400, 86400, "jour", "day"],
  [2 * YEAR, MONTH, "mois", "month"],
  [Infinity, YEAR, "an", "year"],
]

function count(value: number, fr: string, en: string): string {
  return t(`${formatNumber(value)}\u00a0${fr}${value > 1 && fr !== "mois" ? "s" : ""}`, `${formatNumber(value)}\u00a0${en}${value === 1 ? "" : "s"}`)
}

/** A span of time in one unit. Past ten thousand years, nobody counts the last ones. */
export function formatSpan(seconds: number): string {
  // Not twelve months.
  if (Math.abs(seconds - YEAR) < 1) return t("un\u00a0an", "one\u00a0year")
  const [, size, fr, en] = SPANS.find(([limit]) => seconds < limit)!
  const value = seconds / size
  const step = value >= 1e4 ? 10 ** (Math.floor(Math.log10(value)) - 1) : 1
  return count(Math.max(1, Math.floor(value / step) * step), fr, en)
}

/** The same with a second unit under it, for a clock that has to be seen moving. */
export function formatClock(seconds: number): string {
  if (Math.abs(seconds - YEAR) < 1) return t("un\u00a0an", "one\u00a0year")
  const i = SPANS.findIndex(([limit]) => seconds < limit)
  const [, size, fr, en] = SPANS[i]
  const whole = Math.floor(seconds / size)
  const main = count(whole, fr, en)
  if (!i || whole >= 10) return main
  const [, smaller, smallerFr, smallerEn] = SPANS[i - 1]
  const rest = Math.floor((seconds - whole * size) / smaller)
  return rest ? t(`${main} et ${count(rest, smallerFr, smallerEn)}`, `${main} and ${count(rest, smallerFr, smallerEn)}`) : main
}

/** How fast it goes, in the words of somebody watching. */
export function formatSpeed(speed: number): string {
  if (speed < 0.1) return t(`${formatDistance(speed, 1)} par seconde`, `${formatDistance(speed, 1)} per second`)
  const value = formatNumber(speed * 3.6, speed * 3.6 < 10 ? 1 : 0)
  return `${value}\u00a0km/h`
}

/** Pairs of towns, by the distance between them as the crow flies, in kilometres. */
const TRIPS: [number, string][] = [
  [83, t("de Paris à Beauvais", "London to Oxford")],
  [112, t("de Paris à Rouen", "London to Oxford")],
  [163, t("de Paris à Rouen", "London to Birmingham")],
  [204, t("de Paris à Lille", "London to Birmingham")],
  [343, t("de Paris à Nantes", "London to Paris")],
  [392, t("de Paris à Lyon", "London to Paris")],
  [505, t("de Paris à Brest", "London to Paris")],
]

/** The longest trip already covered, or null when there is none. */
export function describeTrip(metres: number): string | null {
  return TRIPS.findLast(([kilometres]) => metres >= kilometres * 1000)?.[1] ?? null
}

export const NAMES: Record<LandmarkId, string> = {
  atom: t("un atome", "an atom"),
  dna: t("un brin d’ADN", "a strand of DNA"),
  virus: t("un virus", "a virus"),
  bacterium: t("une bactérie", "a bacterium"),
  hair: t("l’épaisseur d’un cheveu", "the thickness of a hair"),
  sand: t("un grain de sable", "a grain of sand"),
  ant: t("une fourmi", "an ant"),
  coin: t("une pièce d’un euro", "a one-euro coin"),
  guitar: t("une guitare", "a guitar"),
  bus: t("un bus", "a bus"),
  tower: t("la tour Eiffel couchée", "the Eiffel Tower lying down"),
  paris: t("Paris d’un bout à l’autre", "Paris from end to end"),
  france: t("la France d’un bout à l’autre", "France from end to end"),
  earth: t("la Terre de part en part", "the Earth from side to side"),
  moon: t("la Lune", "the Moon"),
  sun: t("le Soleil", "the Sun"),
}

/** Said once the thing has been crossed. */
export const CROSSED: Record<LandmarkId, string> = {
  atom: t("C’est plus qu’un atome.", "That is more than an atom."),
  dna: t("C’est plus que la largeur d’un brin d’ADN.", "That is more than the width of a strand of DNA."),
  virus: t("C’est plus qu’un virus.", "That is more than a virus."),
  bacterium: t("C’est plus qu’une bactérie.", "That is more than a bacterium."),
  hair: t("C’est plus que l’épaisseur d’un cheveu.", "That is more than the thickness of a hair."),
  sand: t("C’est plus qu’un grain de sable.", "That is more than a grain of sand."),
  ant: t("C’est plus qu’une fourmi.", "That is more than an ant."),
  coin: t("C’est plus qu’une pièce d’un euro.", "That is more than a one-euro coin."),
  guitar: t("C’est plus qu’une guitare.", "That is more than a guitar."),
  bus: t("C’est plus qu’un bus.", "That is more than a bus."),
  tower: t("C’est plus que la tour Eiffel.", "That is more than the Eiffel Tower."),
  paris: t("C’est plus que tout Paris.", "That is more than the whole of Paris."),
  france: t("C’est plus que toute la France.", "That is more than the whole of France."),
  earth: t("C’est plus que la Terre entière.", "That is more than the whole Earth."),
  moon: t("La Lune est derrière.", "The Moon is behind."),
  sun: t("Le Soleil est derrière.", "The Sun is behind."),
}

interface DeviceWords {
  /** "Votre téléphone". */
  yours: string
  mine: string
  /** In the list: "un téléphone". */
  one: string
  isShe: boolean
}

export const DEVICE_WORDS: Record<DeviceId, DeviceWords> = {
  phone: { yours: t("votre téléphone", "your phone"), mine: t("mon téléphone", "my phone"), one: t("un téléphone", "a phone"), isShe: false },
  tablet: { yours: t("votre tablette", "your tablet"), mine: t("ma tablette", "my tablet"), one: t("une tablette", "a tablet"), isShe: true },
  laptop: { yours: t("votre ordinateur", "your laptop"), mine: t("mon ordinateur", "my laptop"), one: t("un ordinateur portable", "a laptop"), isShe: false },
  monitor: { yours: t("votre grand écran", "your monitor"), mine: t("mon grand écran", "my monitor"), one: t("un grand écran", "a monitor"), isShe: false },
}
