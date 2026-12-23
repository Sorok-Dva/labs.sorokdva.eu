/**
 * What this browser remembers of the second half of the hunt, once the last drawer has been opened.
 * It never leaves it, and "start over" erases it with the rest (see trail.ts).
 */
const STORAGE_KEY = "labs:keeper"

/** Where the keeper went through on the way out. */
export const STOPS = ["personne-1-resultat", "le-detour", "ecran-moteur", "les-echasses", "bouchon-fantome"] as const
export type Stop = (typeof STOPS)[number]

/** The number written on a plate of glass, see keeper/glass.ts. */
export const PLATE = /^[0-9A-HJKMNP-TV-Z]{8}$/

interface KeeperState {
  /** Places where something was picked up. */
  found: Stop[]
  /** The drawers that opened the bolts, in order. */
  tune: string[]
  /** The plate of this browser, drawn the first time it is looked at. */
  plate: string | null
  /** Last time it was lent, in milliseconds. */
  lentAt: number
  /** The plate of somebody else that went with it. */
  other: string | null
  /** The back has been seen. */
  isBehindKnown: boolean
  /** Day on which this visitor took the position, as YYYY-MM-DD. */
  since: string | null
}

const empty = (): KeeperState => ({ found: [], tune: [], plate: null, lentAt: 0, other: null, isBehindKnown: false, since: null })
/** Used instead of the storage when it is blocked: the memory then lasts as long as the page. */
let fallback: KeeperState | null = null

/** Always read again: another page may have written in the meantime. */
function read(): KeeperState {
  if (fallback) return fallback
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<KeeperState> | null
    if (!stored) return empty()
    const plateIn = (value: unknown): string | null => (typeof value === "string" && PLATE.test(value) ? value : null)
    return {
      found: STOPS.filter((id) => Array.isArray(stored.found) && stored.found.includes(id)),
      tune: Array.isArray(stored.tune) ? stored.tune.filter((key) => typeof key === "string").slice(0, 5) : [],
      plate: plateIn(stored.plate),
      lentAt: Number(stored.lentAt) || 0,
      other: plateIn(stored.other),
      isBehindKnown: stored.isBehindKnown === true,
      since: typeof stored.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(stored.since) ? stored.since : null,
    }
  } catch {
    return empty()
  }
}

function write(changes: Partial<KeeperState>): void {
  const next = { ...read(), ...changes }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    fallback = next
  }
}

export const keeper = {
  read,
  write,
  /** Picks something up. False when it had already been. */
  find(stop: Stop): boolean {
    const { found } = read()
    if (found.includes(stop)) return false
    write({ found: [...found, stop] })
    return true
  },
  forget(): void {
    fallback = null
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Nothing was kept either.
    }
  },
}
