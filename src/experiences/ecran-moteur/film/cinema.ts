import type * as THREE from "three"
import { reducedMotion } from "../../../shared/loop.ts"
import type { Darkroom, Shot } from "../world/develop.ts"
import type { Quality } from "../world/things/thing.ts"
import { mapsReady } from "../world/maps.ts"
import { Crater, Scar, Shroud } from "./aftermath.ts"
import { Cave } from "./cave.ts"
import { LastEvening } from "./evening.ts"
import { Forest, Survivor } from "./land.ts"
import { BIRTH_STAGE, FirstLight, FirstStars, Gathering } from "./light.ts"
import type { Take } from "./optics.ts"
import { Reef } from "./reef.ts"
import { type Chapter, type Reel, startOf } from "./reel.ts"
import { FirstCells, Shore } from "./waters.ts"
import { Crucible, Frost, Nursery } from "./worlds.ts"

/** Chapters drawn here. The last two belong to the world of the journey. */
export type Staged = Exclude<Chapter, "cities" | "home">

interface Casting {
  take: (quality: Quality) => Take
  part?: readonly [number, number]
}

/** Which picture plays each chapter, and which part of it: some of them go on from one chapter to the next. */
const CAST: Record<Staged, Casting> = (() => {
  const firstLight = () => new FirstLight()
  const shore = (quality: Quality) => new Shore(quality)
  const plays = (from: number, to: number) => ({ take: firstLight, part: [from, to] as const })
  const evening = (quality: Quality) => new LastEvening(quality)
  // This one is told in seconds, from the first to the last.
  const during = (id: Chapter, next: Chapter) => ({ take: evening, part: [startOf(id) - startOf("dinosaurs"), startOf(next) - startOf("dinosaurs")] as const })
  return {
    hush: plays(0, 0), birth: plays(0, BIRTH_STAGE), nuclei: plays(BIRTH_STAGE, 2.05), glow: plays(2.05, 3),
    stars: { take: (quality) => new FirstStars(quality) },
    galaxies: { take: (quality) => new Gathering(quality) },
    sun: { take: (quality) => new Nursery(quality) },
    moon: { take: (quality) => new Crucible(quality) },
    sea: { take: shore, part: [0, 1] },
    cells: { take: (quality) => new FirstCells(quality) },
    oxygen: { take: shore, part: [2, 3] },
    ice: { take: () => new Frost() },
    cambrian: { take: (quality) => new Reef(quality) },
    land: { take: (quality) => new Forest(quality) },
    dinosaurs: during("dinosaurs", "flash"), flash: during("flash", "blast"), blast: during("blast", "fire"), fire: during("fire", "shroud"),
    shroud: { take: (quality) => new Shroud(quality) },
    crater: { take: (quality) => new Crater(quality) },
    scar: { take: () => new Scar() },
    mammals: { take: (quality) => new Survivor(quality) },
    hands: { take: (quality) => new Cave(quality) },
  }
})()

const isStaged = (id: Chapter): id is Staged => id in CAST

/** Shows the film. Each picture is made, then drawn once out of sight, long before it is needed. */
export class Cinema {
  private readonly takes: Map<(quality: Quality) => Take, Take>
  private readonly darkroom: Darkroom
  private readonly renderer: THREE.WebGLRenderer
  private readonly center: THREE.Vector2

  private constructor(renderer: THREE.WebGLRenderer, darkroom: Darkroom, takes: Map<(quality: Quality) => Take, Take>, center: THREE.Vector2) {
    this.renderer = renderer
    this.darkroom = darkroom
    this.takes = takes
    this.center = center
  }

  static async open(renderer: THREE.WebGLRenderer, darkroom: Darkroom, quality: Quality, size: { width: number; height: number }, center: THREE.Vector2, breathe: () => Promise<void>): Promise<Cinema> {
    const takes = new Map<(quality: Quality) => Take, Take>()
    for (const { take: make } of Object.values(CAST)) {
      if (takes.has(make)) continue
      const take = make(quality)
      takes.set(make, take)
      await breathe()
      take.setSize?.(size.width, size.height)
      take.update({ u: 0.5, way: 0.5, time: 0, aspect: size.width / size.height, pixels: size.height, isQuiet: true })
      take.prepare?.(renderer)
      await mapsReady()
      await breathe()
      await darkroom.rehearseAll(take)
    }
    return new Cinema(renderer, darkroom, takes, center)
  }

  setSize(width: number, height: number): void {
    for (const take of this.takes.values()) take.setSize?.(width, height)
  }

  /** Gets the picture of a chapter ready, as it is at this point of the film. */
  private set(id: Staged, reel: Reel, time: number, width: number, height: number): Take {
    const { take: make, part: [from, to] = [0, 1] } = CAST[id]
    const take = this.takes.get(make)!
    const gone = reel.progressOf(id)
    const u = from + (to - from) * gone
    take.update({ u, way: reducedMotion ? (from + to) / 2 : u, time, aspect: width / height, pixels: height, isQuiet: reducedMotion })
    take.prepare?.(this.renderer)
    return take
  }

  /** One moment of it, for a card. */
  still(id: Staged, u: number, width: number, height: number): void {
    const { take: make, part: [from, to] = [0, 1] } = CAST[id]
    const take = this.takes.get(make)!
    const at = from + (to - from) * u
    take.update({ u: at, way: at, time: 4, aspect: width / height, pixels: height, isQuiet: false })
    take.prepare?.(this.renderer)
    this.darkroom.render(take, { exposure: 1, halo: 0.85, time: 0, center: this.center })
  }

  /** What is still seen of the chapter before, over the first pictures of the last two. */
  veil(reel: Reel, time: number, width: number, height: number): { shot: Shot; share: number } | null {
    const { melting } = reel
    return melting && isStaged(melting.from) ? { shot: this.set(melting.from, reel, time, width, height), share: 1 - melting.share } : null
  }

  /** Draws the film. Says whether it had something to show. */
  render(reel: Reel, time: number, width: number, height: number): boolean {
    const { chapter, melting } = reel
    if (!isStaged(chapter)) return false
    const look = { exposure: 1, halo: 0.85, time: reducedMotion ? 0 : time, center: this.center }
    const next = this.set(chapter, reel, time, width, height)
    if (!melting || !isStaged(melting.from) || CAST[melting.from].take === CAST[chapter].take) {
      this.darkroom.render(next, look)
      return true
    }
    // The one that is seen the most is drawn in full, the other one laid over it.
    const last = this.set(melting.from, reel, time, width, height)
    const isMostlyNew = melting.share > 0.5
    this.darkroom.takeGhost(isMostlyNew ? last : next)
    this.darkroom.render(isMostlyNew ? next : last, look, false, { share: isMostlyNew ? 1 - melting.share : melting.share, isOver: true })
    return true
  }
}
