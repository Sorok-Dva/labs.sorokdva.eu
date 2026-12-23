import { refuses } from "../../shared/weeds.ts"
import { PLACES, type PlaceId } from "./places.ts"

const STORAGE_KEY = "labs:nobody"
/** A garden can only hold so much. */
export const MOST_SEEDS = 60

export interface Stored {
  /** What was lit, place by place. */
  lit: Partial<Record<PlaceId, string[]>>
  /** Words that belonged nowhere, and grew in the desert. */
  seeds: string[]
  /** Behind what the two dots were found, place by place. */
  fled: Partial<Record<PlaceId, string>> | null
  deepest: number
}

const isPlace = (id: string): id is PlaceId => id in PLACES
const isWord = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length < 60

/** What was lit in this browser. It never leaves it. */
export function recall(): Stored {
  const empty: Stored = { lit: {}, seeds: [], fled: null, deepest: 0 }
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Stored> | null
    if (!stored) return empty
    for (const [id, keys] of Object.entries(stored.lit ?? {})) if (isPlace(id) && Array.isArray(keys)) empty.lit[id] = keys.filter(isWord)
    if (Array.isArray(stored.seeds)) empty.seeds = stored.seeds.filter((seed) => isWord(seed) && !refuses(seed)).slice(-MOST_SEEDS)
    if (stored.fled) empty.fled = Object.fromEntries(Object.entries(stored.fled).filter(([id, key]) => isPlace(id) && isWord(key)))
    if (Number.isInteger(stored.deepest)) empty.deepest = Math.max(0, stored.deepest!)
  } catch {
    // An unreadable memory starts again from nothing.
  }
  return empty
}

export function keep(stored: Stored): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
  } catch {
    // Without storage, it lasts as long as the page.
  }
}
