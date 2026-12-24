import type { Place } from "./census.ts"

/**
 * How far somebody can go in each experience, one step after the other. Shared by the pages, the server and the panel.
 * Steps are stored by their rank: add new ones at the end, never in the middle.
 */
export const STAGES = {
  microcosm: ["light", "kinds-2", "kinds-5", "kinds-10", "kinds-21", "kinds-42"],
  "drone-swarm": ["first-fish", "tipped", "first-ring", "rival", "won"],
  "foret-procedurale": ["still-10", "still-42", "minutes", "hours", "years"],
  "illusions-visuelles": ["figure-1", "figure-2", "figure-3", "figure-4", "figure-5", "figure-6", "figure-7", "figure-8", "scores", "colour", "picture"],
  "fractales-vivantes": ["flower", "floor-1", "floor-5", "floor-10", "floor-20", "floor-42", "floor-43"],
  "lettres-muettes": ["sentence", "letters-25", "letters-100", "letters-250", "letters-1000"],
  "personne-1-resultat": ["first-thing", "first-door", "doors-3", "chase", "chase-over", "somebody"],
  "le-detour": ["crossing-1", "crossing-2", "crossing-3", "crossing-4", "crossing-5", "verdict"],
  "ecran-moteur": ["guess", "year", "moon", "sun", "star", "galaxy", "web", "glow", "beginning", "film"],
  "les-echasses": ["crumb", "home-1", "home-2", "home-3", "end"],
  "bouchon-fantome": ["driving", "arrived", "again"],
  non: ["room", "way", "cat", "question", "end"],
  "un-peu-plus-tot": ["company", "alone", "outside", "held", "again"],
  "retournez-vous": ["turned", "late", "caught", "above", "question", "witness", "mirror", "night", "price"],
} as const satisfies Partial<Record<Place, readonly string[]>>

/** A place somebody can go through, and have an opinion about. */
export type Experience = keyof typeof STAGES
export type Stage<P extends Experience = Experience> = (typeof STAGES)[P][number]

export const EXPERIENCE_IDS = Object.keys(STAGES) as Experience[]

export function isExperience(value: unknown): value is Experience {
  return typeof value === "string" && Object.hasOwn(STAGES, value)
}

/** Number of steps of a place. Zero where there is nowhere to go. */
export function stageCount(place: Place): number {
  return isExperience(place) ? STAGES[place].length : 0
}

/**
 * When an experience can be asked about: at its end if it has one, or once somebody has been there for a while, in seconds.
 * The long ones have both.
 */
export const RIPE: Record<Experience, { at?: Stage; after?: number }> = {
  microcosm: { after: 180 },
  "drone-swarm": { at: "won" },
  "foret-procedurale": { after: 150 },
  "illusions-visuelles": { at: "scores" },
  "fractales-vivantes": { after: 120 },
  "lettres-muettes": { after: 120 },
  "personne-1-resultat": { at: "somebody", after: 300 },
  "le-detour": { at: "verdict" },
  "ecran-moteur": { at: "beginning", after: 240 },
  "les-echasses": { at: "end" },
  "bouchon-fantome": { at: "arrived" },
  non: { at: "end" },
  "un-peu-plus-tot": { at: "held" },
  "retournez-vous": { at: "price", after: 240 },
}
