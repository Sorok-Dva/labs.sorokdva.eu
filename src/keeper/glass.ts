import { PLATE } from "../shared/keeper.ts"
import { createRandom, randomSeed } from "../shared/random.ts"
import { fingerprint } from "./seal.ts"

/**
 * Plates of glass with dust on them. One alone is noise, and stays noise whatever is done to it.
 * See Naor and Shamir, 1994.
 */
export const GRID = 84
/** Share of the glass that is covered. */
const DUSTY = 0.28
/** The dust they all have in common. */
const COMMON = 0x5f3759df

/** Without the letters that are mistaken for a digit when they are read aloud. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

function numberOf(seed: number): string {
  const check = fingerprint(`plate ${seed}`) & 0xff
  let rest = BigInt(seed >>> 0) * 256n + BigInt(check)
  let text = ""
  for (let i = 0; i < 8; i++) {
    text = LETTERS[Number(rest & 31n)] + text
    rest >>= 5n
  }
  return text
}

export function drawPlate(): string {
  return numberOf(randomSeed())
}

function seedOf(plate: string): number {
  let value = 0n
  for (const letter of plate) value = value * 32n + BigInt(LETTERS.indexOf(letter))
  return Number(value >> 8n)
}

/** Reads a number as people write it. Null when it belongs to no plate. */
export function readPlate(text: string): string | null {
  const plate = text.toUpperCase().replace(/[\s.·-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1")
  return PLATE.test(plate) && numberOf(seedOf(plate)) === plate ? plate : null
}

/** In two halves, like a telephone number. */
export function writePlate(plate: string): string {
  return `${plate.slice(0, 4)}\u00a0${plate.slice(4)}`
}

/** What neither of them shows. Distances are in cells, from the middle of the plate. */
function isHidden(column: number, row: number): boolean {
  const x = column - GRID / 2 + 0.5
  const y = row - GRID / 2 + 0.5
  const ring = Math.hypot(x, y + 18)
  if (ring < 14.5) return ring > 6.5
  if (Math.abs(x) < 3.6 && y > -6 && y < 32) return true
  if (x >= 3 && x < 14 && y >= 14 && y < 20) return true
  return x >= 3 && x < 11.5 && y >= 25 && y < 32
}

/** Which cells of a plate have dust on them, row after row. */
export function dustOn(plate: string): Uint8Array {
  const common = createRandom(COMMON)
  const own = createRandom(seedOf(plate))
  const cells = new Uint8Array(GRID * GRID)
  for (let i = 0; i < cells.length; i++) {
    // Both are drawn every time, so that no cell depends on what is hidden.
    const [shared, alone] = [common(), own()]
    cells[i] = Number((isHidden(i % GRID, Math.floor(i / GRID)) ? alone : shared) < DUSTY)
  }
  return cells
}
