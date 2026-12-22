import { GENES, type Genome } from "./genome.ts"
import { type Kind, KINDS } from "./kinds.ts"

/** One page of the bestiary, about the first specimen the visitor met. */
export interface Page {
  genome: Genome
  /** Scientific name of the first species of this kind. */
  species: string
  metAt: number
  /** Species of this kind that settled in the visitor's drops. None when a creature was only glimpsed. */
  settled: number
  /** Largest crowd seen alive at once. */
  peak: number
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">

const STORAGE_KEY = "labs:bestiary"

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)

function readPage(stored: unknown): Page | null {
  if (typeof stored !== "object" || !stored) return null
  const { genome, species, metAt, settled, peak } = stored as Partial<Page>
  if (!genome || !GENES.every((gene) => isNumber(genome[gene])) || typeof species !== "string") return null
  if (!isNumber(metAt) || !isNumber(settled) || !isNumber(peak)) return null
  return { genome, species, metAt, settled, peak }
}

/** The kinds met by the visitor, kept in this browser only. */
export class Collection {
  private readonly pages = new Map<string, Page>()
  private readonly storage: Storage | null

  constructor(storage: Storage | null) {
    this.storage = storage
    try {
      const stored = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null") as Record<string, unknown> | null
      for (const { id } of KINDS) {
        const page = readPage(stored?.[id])
        if (page) this.pages.set(id, page)
      }
    } catch {
      // An unreadable bestiary starts again from its first page.
    }
  }

  get size(): number {
    return this.pages.size
  }

  get isComplete(): boolean {
    return this.pages.size === KINDS.length
  }

  page(kind: Kind): Page | undefined {
    return this.pages.get(kind.id)
  }

  /** Writes a page the first time a kind is met. True when the page is new. */
  meet(kind: Kind, genome: Genome, species: string, now: number): boolean {
    if (this.pages.has(kind.id)) return false
    const rounded = Object.fromEntries(GENES.map((gene) => [gene, Math.round(genome[gene] * 1000) / 1000])) as unknown as Genome
    this.pages.set(kind.id, { genome: rounded, species, metAt: now, settled: 0, peak: 1 })
    this.save()
    return true
  }

  /** A species of a kind already met has just settled in the drop. */
  settle(kind: Kind): void {
    const page = this.pages.get(kind.id)
    if (!page) return
    page.settled++
    this.save()
  }

  /** Keeps the largest crowds. */
  count(crowds: Iterable<[Kind, number]>): void {
    let changed = false
    for (const [kind, size] of crowds) {
      const page = this.pages.get(kind.id)
      if (!page || page.peak >= size) continue
      page.peak = size
      changed = true
    }
    if (changed) this.save()
  }

  private save(): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.pages)))
    } catch {
      // Without storage the bestiary lasts as long as the page.
    }
  }
}

export function openCollection(): Collection {
  try {
    return new Collection(localStorage)
  } catch {
    return new Collection(null)
  }
}
