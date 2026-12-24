import { t } from "../shared/i18n.ts"
import { playTone } from "../shared/sound.ts"
import type { Figure } from "./figures.ts"

export interface Note {
  /** Steps above the lowest one, on a scale of five notes where nothing sounds wrong. */
  step: number
  figure: Figure
  /** The figure in words, for whoever cannot see it. */
  shape: string
}

/** The deepest drawers are the lowest ones, as they would be if they were bells. */
const RANKED: readonly [drawer: string, figure: Figure, shape: string][] = [
  ["foret-procedurale", [1, 2, -1], t("une diagonale entre deux arcs", "a diagonal between two arcs")],
  ["microcosm", [2, 2, 1], t("quatre droites qui se croisent", "four straight lines crossing")],
  ["illusions-visuelles", [1, 3, 1], t("une croix et quatre coins ronds", "a cross and four round corners")],
  ["personne-1-resultat", [2, 3, -1], t("une diagonale, et une marche de chaque côté", "a diagonal with a step on each side")],
  ["fractales-vivantes", [1, 3, -1], t("une étoile à huit branches", "a star with eight arms")],
  ["drone-swarm", [2, 4, 1], t("un losange autour d’un rond", "a diamond around a circle")],
  ["lettres-muettes", [2, 4, -1], t("deux diagonales et quatre demi-ronds", "two diagonals and four half circles")],
  ["bouchon-fantome", [1, 4, 1], t("une diagonale et deux vagues", "a diagonal and two waves")],
  ["le-detour", [1, 5, 1], t("une croix et quatre gouttes", "a cross and four drops")],
  ["ecran-moteur", [2, 5, 1], t("une diagonale à travers un œuf", "a diagonal through an egg")],
  ["les-echasses", [3, 4, 1], t("une diagonale entre des escaliers", "a diagonal between staircases")],
  ["random", [1, 6, 1], t("une diagonale et des virages", "a diagonal and many bends")],
  ["empty", [3, 5, 1], t("une croix dans un cercle", "a cross inside a circle")],
  ["fake", [2, 6, 1], t("un quadrillage, un rond au milieu", "a grid with a circle in the middle")],
  ["slam", [3, 3, 1], t("un quadrillage serré", "a tight grid")],
  ["eyes", [3, 6, 1], t("deux ronds dans un losange", "two circles in a diamond")],
  ["about", [2, 6, -1], t("quatre étoiles", "four stars")],
  ["recursive", [4, 6, 1], t("un trèfle dans un losange", "a clover in a diamond")],
  ["stuck", [1, 7, 1], t("une croix et quatre losanges", "a cross and four diamonds")],
  ["un-peu-plus-tot", [2, 8, 1], t("un octogone autour d’un coussin", "an octagon around a cushion")],
  ["retournez-vous", [3, 7, 1], t("une croix et quatre galets", "a cross and four pebbles")],
]

/** What each drawer of the furniture sounds like, and what its dust draws. */
export const NOTES: Readonly<Record<string, Note>> = Object.fromEntries(RANKED.map(([drawer, figure, shape], step) => [drawer, { step, figure, shape }]))
export const DRAWER_KEYS = RANKED.map(([drawer]) => drawer)

const LOWEST = 110
const SCALE = [0, 3, 5, 7, 10]

export function pitchOf(step: number): number {
  return LOWEST * 2 ** (Math.floor(step / SCALE.length) + SCALE[((step % SCALE.length) + SCALE.length) % SCALE.length] / 12)
}

/** Brass, struck with something soft. */
export function strike(step: number, { gain = 1, delay = 0, length = 1 } = {}): void {
  const frequency = pitchOf(step)
  // Small loudspeakers lose the lowest notes: their harmonics are what is heard there.
  const depth = Math.min(1, 260 / frequency)
  playTone({ frequency, duration: 2.6 * length, gain: 0.17 * gain, delay })
  playTone({ frequency: frequency * 2, duration: 1.5 * length, gain: (0.035 + 0.05 * depth) * gain, delay })
  playTone({ frequency: frequency * 2.76, duration: 0.7 * length, gain: 0.045 * gain, delay })
  playTone({ frequency: frequency * 5.4, duration: 0.16, gain: 0.02 * gain, delay })
}
