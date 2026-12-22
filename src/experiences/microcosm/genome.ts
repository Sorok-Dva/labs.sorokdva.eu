import { clamp } from "../../shared/math.ts"
import { gaussian, pick, type Random } from "../../shared/random.ts"

/** Every gene is a number between 0 and 1. Each one has a benefit and a cost in `world.ts`. */
export interface Genome {
  size: number
  speed: number
  sense: number
  /** 0 grazes on algae, 1 only eats other creatures. */
  diet: number
  armor: number
  tail: number
  /** 0 digests the golden algae of the light, 1 the blue plankton of the shade. It is also the body colour. */
  hue: number
}

export const GENES = ["size", "speed", "sense", "diet", "armor", "tail", "hue"] as const satisfies readonly (keyof Genome)[]

const WEIGHTS: Record<keyof Genome, number> = { size: 1.1, speed: 0.9, sense: 0.7, diet: 1.5, armor: 0.9, tail: 0.6, hue: 1.05 }
const DRIFT = 0.062
const MUTATION_CHANCE = 0.55
const LEAP_CHANCE = 0.09

export function ancestorGenome(): Genome {
  return { size: 0.28, speed: 0.34, sense: 0.3, diet: 0.06, armor: 0.05, tail: 0.3, hue: 0.32 }
}

export function mutate(parent: Genome, random: Random): Genome {
  const child = { ...parent }
  for (const gene of GENES) {
    if (random() < MUTATION_CHANCE) child[gene] = clamp(child[gene] + gaussian(random) * DRIFT, 0, 1)
  }
  if (random() < LEAP_CHANCE) {
    const gene = pick(random, GENES)
    child[gene] = clamp(child[gene] + gaussian(random) * 0.32, 0, 1)
  }
  return child
}

export function geneticDistance(a: Genome, b: Genome): number {
  let sum = 0
  for (const gene of GENES) sum += ((a[gene] - b[gene]) * WEIGHTS[gene]) ** 2
  return Math.sqrt(sum)
}

const STEMS = ["Vibr", "Lum", "Hydr", "Cili", "Noct", "Spir", "Vol", "Rot", "Stell", "Umbr", "Gemm", "Fil", "Orb", "Pelag", "Tard", "Cor", "Dent", "Aur", "Nebul", "Vagr"]
const GENUS_ENDINGS = ["ella", "ium", "aria", "oides", "ina", "opsis", "ula", "omonas"]
const TRAIT_EPITHETS: { test: (genome: Genome) => boolean; words: string[] }[] = [
  { test: (g) => g.diet > 0.62, words: ["vorax", "ferox", "rapax", "atrox"] },
  { test: (g) => g.armor > 0.5, words: ["armata", "spinosa", "aculeata", "hirsuta"] },
  { test: (g) => g.size > 0.62, words: ["gigantea", "magna", "robusta"] },
  { test: (g) => g.size < 0.14, words: ["minima", "pusilla", "nana"] },
  { test: (g) => g.speed > 0.6, words: ["velox", "fugax", "celeris"] },
  { test: (g) => g.sense > 0.6, words: ["vigilans", "oculata", "argus"] },
  { test: (g) => g.tail > 0.65, words: ["longicauda", "flagellata", "serpens"] },
]
const PLAIN_EPITHETS = ["lucens", "vulgaris", "communis", "errans", "mirabilis", "tranquilla", "solaris", "obscura", "incerta", "gregaria", "pallida", "nova", "secunda", "vernalis"]

export function nameGenus(random: Random): string {
  return pick(random, STEMS) + pick(random, GENUS_ENDINGS)
}

/** Picks an epithet that describes the creature when a trait stands out. */
export function nameEpithet(genome: Genome, random: Random, taken: (word: string) => boolean): string {
  const words = TRAIT_EPITHETS.filter((entry) => entry.test(genome)).flatMap((entry) => entry.words)
  const free = [...words, ...PLAIN_EPITHETS].filter((word) => !taken(word))
  if (!free.length) return pick(random, PLAIN_EPITHETS)
  const described = words.filter((word) => !taken(word))
  return pick(random, described.length ? described : free)
}
