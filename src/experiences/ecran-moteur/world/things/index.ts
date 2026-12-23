import { type LandmarkId, LANDMARKS } from "../../thrust.ts"
import { createBacterium, createVirus } from "./living.ts"
import { createHair, createSand } from "./macro.ts"
import { createAtom, createDna } from "./quantum.ts"
import type { Quality, Thing } from "./thing.ts"

/** What is too small for any eye: these things are enlarged. All the others are at their own size, next to the device. */
export const BUILDERS: Partial<Record<LandmarkId, (quality: Quality) => Thing>> = {
  atom: createAtom,
  dna: createDna,
  virus: createVirus,
  bacterium: createBacterium,
  hair: createHair,
  sand: createSand,
}
export const SMALL = LANDMARKS.map(({ id }) => id).filter((id) => BUILDERS[id])
