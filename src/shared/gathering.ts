/**
 * What the pages and the server have to agree on when many people are there at once.
 * All times count from the beginning, in milliseconds: the clocks of the visitors are never trusted.
 */
export const LIGHTS = 42

const SECOND = 1000
/** Lights come in, everybody finds their own, each one gets a second, then all of them get the same ones. */
export const ACTS = {
  arrival: 0,
  yours: 6 * SECOND,
  round: 11 * SECOND,
  together: 53 * SECOND,
  answer: 61 * SECOND,
  question: 68 * SECOND,
  farewell: 77 * SECOND,
} as const
export const END = 84 * SECOND

/** A gesture older than this is not worth telling. */
export const MAX_AGO = 10_000

/** The first time it happened, and how many times since. Nothing else is ever written down. */
export interface Gathered {
  /** As YYYY-MM-DD. */
  first: string
  times: number
}

export interface Gathering extends Gathered {
  /** Time since the beginning. Negative before it. */
  at: number
  /** How long to wait before calling again. */
  pace: number
  /** The largest number of people so far. */
  people: number
  /** How many people stand behind each light. */
  lights: number[]
  /** The latest gestures: which light, and when. */
  rings: [light: number, at: number][]
  /** All the gestures so far. */
  touches: number
  /** Last time that most people did it at once. */
  chorus: number | null
  /** The light of the page that is asking, if it is counted. */
  light?: number
}
