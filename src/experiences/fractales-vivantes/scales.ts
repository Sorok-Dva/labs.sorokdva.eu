import { formatNumber, t } from "../../shared/i18n.ts"

/** Lengths in metres, used to say how big the first stroke has become. */
const LANDMARKS: [number, string, string][] = [
  [1.8, "une personne debout", "a person standing"],
  [30, "une baleine bleue", "a blue whale"],
  [330, "la tour Eiffel", "the Eiffel Tower"],
  [8849, "l’Everest", "Mount Everest"],
  [660_000, "la distance de Paris à Marseille", "the distance from Paris to Marseille"],
  [12_742_000, "le diamètre de la Terre", "the diameter of the Earth"],
  [384_400_000, "la distance de la Terre à la Lune", "the distance from the Earth to the Moon"],
  [1.496e11, "la distance de la Terre au Soleil", "the distance from the Earth to the Sun"],
  [4.5e12, "la distance du Soleil à Neptune", "the distance from the Sun to Neptune"],
  [4.02e16, "la distance jusqu’à l’étoile la plus proche du Soleil", "the distance to the star nearest the Sun"],
  [9.5e20, "la Voie lactée", "the Milky Way"],
  [2.4e22, "la distance jusqu’à Andromède", "the distance to Andromeda"],
  [8.8e26, "l’univers observable", "the observable universe"],
]

export const UNIVERSE = LANDMARKS[LANDMARKS.length - 1][0]

/** Says how long the original stroke would be, if what is on screen kept its size. */
export function describeSize(metres: number): string {
  if (metres < 1) return t(`${formatNumber(metres * 100)} cm`, `${formatNumber(metres * 100)} cm`)
  let landmark = LANDMARKS[0]
  for (const candidate of LANDMARKS) if (metres >= candidate[0]) landmark = candidate
  const ratio = metres / landmark[0]
  const name = t(landmark[1], landmark[2])
  if (ratio < 1.5) return ratio < 1 ? t(`${formatNumber(metres, 1)} m`, `${formatNumber(metres, 1)} m`) : name
  if (ratio > 10_000) return t(`bien plus que ${name}`, `far more than ${name}`)
  return t(`${formatNumber(ratio)} fois ${name}`, `${formatNumber(ratio)} times ${name}`)
}
