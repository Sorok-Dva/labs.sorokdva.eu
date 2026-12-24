import type { Gathered, Gathering } from "./gathering.ts"

/**
 * What the cabinet counts about its visitors, shared by the pages and by the server.
 * An answer is only ever a column of a histogram: nobody is described, columns get taller.
 */
export interface Question {
  /** Number of possible answers. */
  size: number
  /** Named answers, for a choice. */
  options?: readonly string[]
  /** Limits between columns, for an amount. Column i holds the values from edges[i - 1] up to edges[i], excluded. */
  edges?: readonly number[]
}

function choice(...options: string[]): Question {
  return { size: options.length, options }
}

function amount(...edges: number[]): Question {
  return { size: edges.length + 1, edges }
}

/** Something people do or do not do. Those who did are compared with all visitors. */
const deed = (): Question => choice("yes")

export const DEEDS = ["broke-knob", "upset-eyes", "freed-marbles", "went-inside", "convinced-no", "became-specimen"] as const

export const QUESTIONS = {
  visit: deed(),
  "broke-knob": deed(),
  "upset-eyes": deed(),
  "freed-marbles": deed(),
  "went-inside": deed(),
  "convinced-no": deed(),
  "became-specimen": deed(),
  "first-drawer": choice("microcosm", "drone-swarm", "foret-procedurale", "illusions-visuelles", "fractales-vivantes", "lettres-muettes", "fake", "eyes", "slam", "about", "recursive", "stuck", "random", "empty", "le-detour", "personne-1-resultat", "ecran-moteur", "les-echasses", "bouchon-fantome", "un-peu-plus-tot", "retournez-vous"),
  "extinct-species": amount(2, 5, 10, 20, 50, 100),
  "fish-convinced": amount(10, 15, 20, 25, 30, 40, 60),
  // The last four limits are the appointments of the forest: 42 seconds, minutes, hours and years.
  stillness: amount(10, 20, 30, 42, 120, 600, 42 * 60, 42 * 3600, 42 * 365 * 86400),
  "eye-error": amount(1, 2, 4, 6, 9, 13, 20),
  "fractal-petals": choice("5", "6", "7", "8", "9"),
  "fractal-shape": choice("line", "loop", "curve"),
  "fractal-depth": amount(2, 5, 10, 20, 42, 43),
  "silent-letters": amount(10, 25, 50, 100, 250, 1000),
  "trial-control": amount(1, 2, 4, 7, 11, 16, 25),
  "trial-muller-lyer": amount(1, 2, 4, 7, 11, 16, 25),
  "trial-ebbinghaus": amount(1, 2, 4, 7, 11, 16, 25),
  "trial-vertical": amount(1, 2, 4, 7, 11, 16, 25),
  "trial-contrast": amount(1, 4, 8, 15, 25, 40),
  "trial-poggendorff": amount(2, 5, 10, 15, 25, 40),
  "trial-zollner": amount(0.3, 1, 2, 3, 5, 8),
  "trial-flash-lag": amount(2, 5, 10, 15, 25, 40),
  // What got the most room on the way, and how many things were walked over.
  "detour-most": choice("none", "crate", "puddle", "cards", "cat", "grave"),
  "detour-trampled": choice("0", "1", "2", "3", "4", "5"),
  "dark-first": choice("door", "window", "clock", "desk", "chair", "cup", "screen", "keyboard", "mouse", "mirror", "coat", "light", "bed", "cat", "key", "wall", "picture", "floor", "headphones", "suitcase", "lab", "liightman", "guitar"),
  // Doors between the room and the deepest place reached.
  "dark-depth": amount(2, 3, 5, 8, 13, 21, 42),
  // How far a screen would push itself in a year, before finding out.
  "screen-guess": choice("nothing", "guitar", "town", "moon"),
  // In steps.
  "ant-home": amount(1, 2, 3, 5, 8, 12),
  "ant-overshoot": amount(1, 3, 5, 7, 9, 12),
  // In km/h.
  "jam-slowest": amount(5, 15, 25, 35, 42, 47),
  // What the cat decided, whatever the visitor had answered before.
  "no-cat": choice("came", "declined", "apart"),
  // Seconds spent next to the little blue one, the first time, when nobody knows yet.
  "time-together": amount(5, 9, 12, 14, 16, 18, 20, 23),
  // Milliseconds of the quickest half-turn. Nobody goes under 120.
  "turn-fastest": amount(150, 200, 250, 300, 400, 600, 1000),
} satisfies Record<string, Question>

export type QuestionId = keyof typeof QUESTIONS

export function isQuestion(id: unknown): id is QuestionId {
  return typeof id === "string" && Object.hasOwn(QUESTIONS, id)
}

/** Column an answer falls into, or -1 when it is not a possible answer. */
export function columnOf(id: QuestionId, value: number | string): number {
  const { options, edges }: Question = QUESTIONS[id]
  if (options) return options.indexOf(String(value))
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return -1
  const column = edges!.findIndex((edge) => value < edge)
  return column < 0 ? edges!.length : column
}

/** An answer joins a column, changes column, or leaves. Only the browser that gave it holds its receipt. */
export interface Move {
  question: QuestionId
  /** Null to leave. */
  to: number | null
  /** 128 random bits, different for every answer. */
  ticket: string
}

export const TICKET = /^[0-9a-f]{32}$/

export interface Census {
  /** First day of counting, as YYYY-MM-DD. */
  since: string
  tallies: Partial<Record<QuestionId, number[]>>
}

/** Where somebody can be: in front of the cabinet, in one of its drawers, or reading the register or the guestbook. */
export const PLACES = ["cabinet", "registre", "microcosm", "drone-swarm", "foret-procedurale", "illusions-visuelles", "fractales-vivantes", "lettres-muettes", "le-detour", "personne-1-resultat", "ecran-moteur", "les-echasses", "bouchon-fantome", "livre-d-or", "non", "un-peu-plus-tot", "retournez-vous"] as const

export type Place = (typeof PLACES)[number]

export interface Attendance {
  /** Pages open right now, by place. */
  here: Partial<Record<Place, number>>
  /** Everybody who ever touched something. */
  visitors: number
  since: string
  gathering?: Gathering
  gathered?: Gathered
}

/** Fewer people than this say nothing about a crowd, and could be recognised in it. */
export const MIN_OTHERS = 20

export interface Standing {
  /** Shares of the other visitors, from 0 to 1. */
  same: number
  below: number
  above: number
  others: number
}

/** Compares one column with everybody else's. `isCounted` tells whether the visitor is already part of the tally. */
export function standingOf(tally: readonly number[] | undefined, column: number, isCounted: boolean): Standing | null {
  if (!tally || column < 0 || column >= tally.length) return null
  const others = tally.map((count, i) => Math.max(0, count - (isCounted && i === column ? 1 : 0)))
  const total = others.reduce((sum, count) => sum + count, 0)
  if (total < MIN_OTHERS) return null
  const below = others.slice(0, column).reduce((sum, count) => sum + count, 0)
  return { same: others[column] / total, below: below / total, above: (total - below - others[column]) / total, others: total }
}
