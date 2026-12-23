import type { LandmarkId } from "../../thrust.ts"
import { createBacterium, createVirus } from "./living.ts"
import { createParis, createTower } from "./city.ts"
import { createBus, createGuitar } from "./human.ts"
import { createHair, createSand } from "./macro.ts"
import { createEarth, createFrance, createMoon, createSun } from "./planet.ts"
import { createAnt, createCoin } from "./pocket.ts"
import { createAtom, createDna } from "./quantum.ts"
import type { Quality, Thing } from "./thing.ts"

export const BUILDERS: Record<LandmarkId, (quality: Quality) => Thing> = {
  atom: createAtom,
  dna: createDna,
  virus: createVirus,
  bacterium: createBacterium,
  hair: createHair,
  sand: createSand,
  ant: createAnt,
  coin: createCoin,
  guitar: createGuitar,
  bus: createBus,
  tower: createTower,
  paris: createParis,
  france: createFrance,
  earth: createEarth,
  moon: createMoon,
  sun: createSun,
}
