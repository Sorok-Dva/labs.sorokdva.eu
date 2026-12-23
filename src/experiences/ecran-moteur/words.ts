import { formatNumber, lang, t } from "../../shared/i18n.ts"
import { LIGHT_YEAR } from "./expansion.ts"
import type { MomentId } from "./rewind.ts"
import type { DeviceId, LandmarkId } from "./thrust.ts"
import { YEAR } from "./voyage.ts"

/** Up to `limit`, counted in `size`: one of them, then several. */
type Unit = [limit: number, size: number, one: string, many: string]

const LENGTHS: Unit[] = [
  [1e-9, 1e-12, t("picomètre", "picometre"), t("picomètres", "picometres")],
  [1e-6, 1e-9, t("nanomètre", "nanometre"), t("nanomètres", "nanometres")],
  [1e-3, 1e-6, t("micromètre", "micrometre"), t("micromètres", "micrometres")],
  [1e-2, 1e-3, t("millimètre", "millimetre"), t("millimètres", "millimetres")],
  [1, 1e-2, t("centimètre", "centimetre"), t("centimètres", "centimetres")],
  [1e3, 1, t("mètre", "metre"), t("mètres", "metres")],
  [1e9, 1e3, t("kilomètre", "kilometre"), t("kilomètres", "kilometres")],
  [1e12, 1e9, t("million de kilomètres", "million kilometres"), t("millions de kilomètres", "million kilometres")],
  [0.1 * LIGHT_YEAR, 1e12, t("milliard de kilomètres", "billion kilometres"), t("milliards de kilomètres", "billion kilometres")],
  [1e6 * LIGHT_YEAR, LIGHT_YEAR, t("année-lumière", "light-year"), t("années-lumière", "light-years")],
  [1e9 * LIGHT_YEAR, 1e6 * LIGHT_YEAR, t("million d’années-lumière", "million light-years"), t("millions d’années-lumière", "million light-years")],
  [Infinity, 1e9 * LIGHT_YEAR, t("milliard d’années-lumière", "billion light-years"), t("milliards d’années-lumière", "billion light-years")],
]

/** In French there have to be two of them to make several, in English anything but one does. */
const nameOf = (value: number, one: string, many: string): string => (lang === "fr" ? value < 2 : value === 1) ? one : many

/** A length in its most natural unit, from atoms to the edge of what can be reached. `digits` caps the figures after the point. */
export function formatDistance(metres: number, digits = 2): string {
  const [, unit, one, many] = LENGTHS.find(([limit]) => metres < limit) ?? LENGTHS.at(-1)!
  const value = metres / unit
  // Never more than what can be read while it changes.
  const figures = Math.min(digits, value < 10 ? 2 : value < 100 ? 1 : 0)
  return `${formatNumber(value, figures)}\u00a0${nameOf(Number(value.toFixed(figures)), one, many)}`
}

const MONTH = YEAR / 12
const SPANS: Unit[] = [
  [120, 1, t("seconde", "second"), t("secondes", "seconds")],
  [2 * 3600, 60, t("minute", "minute"), t("minutes", "minutes")],
  [48 * 3600, 3600, t("heure", "hour"), t("heures", "hours")],
  [60 * 86400, 86400, t("jour", "day"), t("jours", "days")],
  [2 * YEAR, MONTH, t("mois", "month"), t("mois", "months")],
  [1e6 * YEAR, YEAR, t("an", "year"), t("ans", "years")],
  [1e9 * YEAR, 1e6 * YEAR, t("million d’années", "million years"), t("millions d’années", "million years")],
  [Infinity, 1e9 * YEAR, t("milliard d’années", "billion years"), t("milliards d’années", "billion years")],
]
/** Past a million years, a figure after the point still says something. */
const isLong = (size: number): boolean => size > YEAR

/** A span of time in one unit. Past ten thousand years, nobody counts the last ones. */
export function formatSpan(seconds: number): string {
  // Not twelve months.
  if (Math.abs(seconds - YEAR) < 1) return t("un\u00a0an", "one\u00a0year")
  const [, size, one, many] = SPANS.find(([limit]) => seconds < limit) ?? SPANS.at(-1)!
  const value = seconds / size
  if (isLong(size)) return `${formatNumber(value, value < 10 || size > 1e6 * YEAR ? 1 : 0)}\u00a0${nameOf(value, one, many)}`
  const step = value >= 1e4 ? 10 ** (Math.floor(Math.log10(value)) - 1) : 1
  const whole = Math.max(1, Math.floor(value / step) * step)
  return `${formatNumber(whole)}\u00a0${nameOf(whole, one, many)}`
}

/** The same with a second unit under it, for a clock that has to be seen moving. */
export function formatClock(seconds: number): string {
  if (Math.abs(seconds - YEAR) < 1) return t("un\u00a0an", "one\u00a0year")
  const i = SPANS.findIndex(([limit]) => seconds < limit)
  const [, size, one, many] = SPANS[i]
  if (isLong(size)) return `${formatNumber(seconds / size, seconds / size < 10 ? 2 : 1)}\u00a0${nameOf(seconds / size, one, many)}`
  const whole = Math.floor(seconds / size)
  const main = `${formatNumber(whole)}\u00a0${nameOf(whole, one, many)}`
  if (!i || whole >= 10) return main
  const [, smaller, smallerOne, smallerMany] = SPANS[i - 1]
  const rest = Math.floor((seconds - whole * size) / smaller)
  const more = `${formatNumber(rest)}\u00a0${nameOf(rest, smallerOne, smallerMany)}`
  return rest ? t(`${main} et ${more}`, `${main} and ${more}`) : main
}

const LIGHT = 299_792_458
/** How fast it goes, in the words of somebody watching. */
export function formatSpeed(speed: number): string {
  if (speed < 0.1) return t(`${formatDistance(speed, 1)} par seconde`, `${formatDistance(speed, 1)} per second`)
  if (speed > LIGHT / 100) return t(`${formatNumber((speed / LIGHT) * 100)}\u00a0% de la vitesse de la lumière`, `${formatNumber((speed / LIGHT) * 100)}% of the speed of light`)
  const hourly = speed * 3.6
  if (hourly >= 1e6) return t(`${formatNumber(hourly / 1e6, 1)}\u00a0${hourly < 2e6 ? "million" : "millions"} de km/h`, `${formatNumber(hourly / 1e6, 1)} million km/h`)
  return `${formatNumber(hourly, hourly < 10 ? 1 : 0)}\u00a0km/h`
}

const POWERS = "⁰¹²³⁴⁵⁶⁷⁸⁹"
/** Age of the universe. Its first moments are too short for words. */
export function formatAge(seconds: number): string {
  if (seconds >= 1) return formatSpan(seconds)
  if (seconds >= 0.001) return t(`${formatNumber(seconds, 3)}\u00a0seconde`, `${formatNumber(seconds, 3)}\u00a0seconds`)
  const power = [...String(Math.round(-Math.log10(Math.max(1e-43, seconds))))].map((figure) => POWERS[Number(figure)]).join("")
  return t(`10⁻${power}\u00a0seconde`, `10⁻${power}\u00a0seconds`)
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
  tower: t("la tour Eiffel", "the Eiffel Tower"),
  paris: t("Paris d’un bout à l’autre", "Paris from end to end"),
  france: t("la France d’un bout à l’autre", "France from end to end"),
  earth: t("la Terre de part en part", "the Earth from side to side"),
  moon: t("la Lune", "the Moon"),
  venus: t("Vénus", "Venus"),
  mercury: t("Mercure", "Mercury"),
  sun: t("le Soleil", "the Sun"),
  mars: t("Mars", "Mars"),
  asteroids: t("la ceinture d’astéroïdes", "the asteroid belt"),
  jupiter: t("Jupiter", "Jupiter"),
  saturn: t("Saturne", "Saturn"),
  uranus: t("Uranus", "Uranus"),
  neptune: t("Neptune", "Neptune"),
  kuiper: t("la ceinture de Kuiper", "the Kuiper belt"),
  voyager: t("Voyager 1", "Voyager 1"),
  star: t("Proxima, l’étoile la plus proche", "Proxima, the nearest star"),
  nebula: t("la nébuleuse d’Orion", "the Orion Nebula"),
  galaxy: t("la Voie lactée d’un bout à l’autre", "the Milky Way from end to end"),
  andromeda: t("la galaxie d’Andromède", "the Andromeda Galaxy"),
  group: t("le Groupe local", "the Local Group"),
  virgo: t("l’amas de la Vierge", "the Virgo Cluster"),
  laniakea: t("Laniakea, notre superamas", "Laniakea, our supercluster"),
  web: t("la toile cosmique", "the cosmic web"),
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
  venus: t("Vénus est derrière. Elle met plus de temps à tourner sur elle-même qu’à faire le tour du Soleil.", "Venus is behind. It takes longer to spin once than to go around the Sun."),
  mercury: t("Mercure est derrière. C’est la plus petite des planètes.", "Mercury is behind. It is the smallest of the planets."),
  sun: t("Le Soleil est derrière. Plus d’un million de Terres tiendraient dedans.", "The Sun is behind. More than a million Earths would fit inside."),
  mars: t("Mars est derrière. Pour l’instant, seuls des robots y habitent.", "Mars is behind. For now, only robots live there."),
  asteroids: t("Cérès est derrière, la plus grosse de la ceinture d’astéroïdes. En vrai, tout y est presque vide.", "Ceres is behind, the largest thing in the asteroid belt. In reality the belt is almost empty."),
  jupiter: t("Jupiter est derrière. Elle pèse plus que toutes les autres planètes réunies.", "Jupiter is behind. It weighs more than all the other planets put together."),
  saturn: t("Saturne est derrière. Ses anneaux sont faits de glace.", "Saturn is behind. Its rings are made of ice."),
  uranus: t("Uranus est derrière. Elle tourne couchée.", "Uranus is behind. It spins lying on its side."),
  neptune: t("Neptune est derrière. C’était la dernière planète.", "Neptune is behind. That was the last planet."),
  kuiper: t("Arrokoth est derrière. Aucune sonde n’a visité de monde plus lointain.", "Arrokoth is behind. No probe has ever visited a more distant world."),
  voyager: t("Voyager 1 est derrière. L’objet humain le plus lointain, maintenant, c’est votre écran.", "Voyager 1 is behind. The most distant human object is now your screen."),
  star: t("Proxima est derrière. C’était l’étoile la plus proche du Soleil.", "Proxima is behind. It was the nearest star to the Sun."),
  nebula: t("La nébuleuse d’Orion est derrière. Des étoiles y naissent.", "The Orion Nebula is behind. Stars are being born there."),
  galaxy: t("C’est plus que toute la Voie lactée.", "That is more than the whole Milky Way."),
  andromeda: t("Andromède est derrière. C’est la grande galaxie la plus proche de la nôtre.", "Andromeda is behind. It is the nearest large galaxy to ours."),
  group: t("C’est plus que tout notre groupe de galaxies.", "That is more than our whole group of galaxies."),
  virgo: t("L’amas de la Vierge est derrière. Il tient ensemble plus d’un millier de galaxies.", "The Virgo Cluster is behind. It holds more than a thousand galaxies together."),
  laniakea: t("C’est plus que Laniakea, l’amas d’amas où nous habitons.", "That is more than Laniakea, the cluster of clusters we live in."),
  web: t("Les galaxies dessinent des fils, et entre les fils il n’y a presque rien.", "Galaxies draw threads, and between the threads there is almost nothing."),
}

/** What is being looked at, once each moment has been reached. */
export const SEEN: Record<MomentId, string> = {
  stars: t("Les galaxies fabriquent bien plus d’étoiles qu’aujourd’hui.", "Galaxies are making far more stars than they do today."),
  galaxies: t("Personne n’a jamais vu de galaxie plus ancienne.", "Nobody has ever seen an earlier galaxy."),
  dark: t("Il n’y a pas encore d’étoiles. Il fait noir partout.", "There are no stars yet. It is dark everywhere."),
  glow: t("Avant, l’Univers était trop chaud et trop dense pour laisser passer la lumière.", "Before that, the Universe was too hot and too dense to let light through."),
  nuclei: t("Les premiers noyaux d’atomes se forment en quelques minutes.", "The first atomic nuclei form within a few minutes."),
  second: t("Il fait plus de dix milliards de degrés, partout.", "It is more than ten billion degrees, everywhere."),
  protons: t("Plus tôt, il n’y avait pas même un proton. Ceux de votre écran datent d’ici.", "Earlier than this, there was not even a proton. The ones in your screen date from here."),
  fog: t("Avant cela, personne n’est sûr de rien.", "Before this, nobody is sure of anything."),
  beginning: t("Ce n’est pas un point quelque part dans l’espace : c’était partout. Ici aussi.", "It is not a point somewhere in space: it was everywhere. Here too."),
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
