import { TINT } from "./drawings.ts"

type Both = [fr: string, en: string]

export interface Shade {
  name: Both
  tint: string
}

/** The colours a door can turn out to have. Nobody has chosen before somebody asks. */
export const SHADES: readonly Shade[] = [
  { name: ["verte", "green"], tint: TINT.green },
  { name: ["bleue", "blue"], tint: TINT.blue },
  { name: ["rouge", "red"], tint: TINT.red },
  { name: ["jaune", "yellow"], tint: TINT.sun },
]

/** What has been said, and can no longer be taken back. */
export interface Facts {
  door: Shade | null
  /** Whether somebody is standing in front of the stool. */
  hasPasser: boolean
  hasSnow: boolean
  /** The word that was read in the mirror. */
  reflected: Both | null
}

export const facts: Facts = { door: null, hasPasser: false, hasSnow: false, reflected: null }

/** A word as a mirror shows it. */
export const backwards = (word: string): string => [...word.normalize("NFC")].reverse().join("")

/** Everything the world has to remember from now on, because somebody wanted to check. */
export function ledgerOf({ door, hasSnow, reflected }: Facts): Both[] {
  return [
    ...(door ? ([[`porte de la boulangerie : ${door.name[0]}`, `door of the bakery: ${door.name[1]}`], ["quelqu’un l’a dit", "somebody said so"]] as Both[]) : []),
    ...(reflected ? ([[`${reflected[0]} : aussi à l’envers`, `${reflected[1]}: backwards too`], ["votre visage : inconnu", "your face: unknown"]] as Both[]) : []),
    ...(hasSnow ? ([["neige : quatre centimètres", "snow: four centimetres"], ["le pigeon est passé par là", "the pigeon came this way"], ["le boulanger a dormi", "the baker slept in"], ["un gant rouge, à Wellington", "a red glove, in Wellington"]] as Both[]) : []),
  ]
}
