/** What the drums do by themselves, for whoever has kept going long enough. */

export type Drum = "kick" | "snare" | "hat" | "high" | "low" | "floor" | "crash"
export interface Hit {
  /** In seconds. */
  at: number
  drum: Drum
  /** From 0 to 1. */
  force: number
}

/** How many hits in a row it takes. */
export const ENOUGH = 42
/** The longest silence that does not break the row, in seconds. */
const PATIENCE = 1.4

/** Counts the hits that follow each other. */
export class Streak {
  count = 0
  private last = -Infinity

  hit(now: number): number {
    this.count = now - this.last > PATIENCE ? 1 : this.count + 1
    this.last = now
    return this.count
  }

  /** What is left of it when nobody has hit anything for a while. */
  at(now: number): number {
    return now - this.last > PATIENCE ? 0 : this.count
  }
}

/** Seconds for a sixteenth note, at 140 beats a minute. */
export const STEP = 60 / 140 / 4
/** Four hits with the sticks first. */
export const COUNT_IN = 16 * STEP

type Bar = Partial<Record<Drum, string>>
const groove: Bar = { kick: "X..x..x.X..x....", snare: "....X..o.o..X..o", hat: "x.x.x.x.x.x.x.x." }
const gallop: Bar = { kick: "X.xxX.xxX.xxX.xx", snare: "....X.......X...", crash: "X.......X......." }
const BARS: Bar[] = [
  { ...groove, crash: "X..............." },
  { ...groove, snare: "....X..o.o..X.oo" },
  { ...groove, kick: "X..x..x.X.xx..x." },
  { kick: "X.......X.......", snare: "X.xx............", high: "....X.xx........", low: "........X.xx....", floor: "............X.xx" },
  gallop,
  { ...gallop, crash: "X..............." },
  { kick: "X...X...X...X...", snare: "Xx..Xx..Xx..Xx..", high: "..xx......xx....", low: "......xx......xx" },
  { snare: "ooooooxxxxxxXXXX", kick: "X...X...X...X.X." },
  { kick: "X.....X.X.......", snare: "........X.......", crash: "X.......x.......", floor: "..x.x.....x.x.x." },
  { kick: "X.....X.X...x.x.", snare: "........X.....xx", crash: "X...............", high: "..xx............", low: "....xx....xx...." },
  { kick: "xxxxxxxxxxxxxxxx", snare: "X..X..X..X..X.X.", crash: "X.....X.....X..." },
  { snare: "XxxXxxXxxXxxXXXX", floor: "X..X..X..X..X.X.", kick: "X..X..X..X..XXXX" },
  { crash: "X...............", kick: "X...............", snare: "X...............", floor: "X..............." },
]
const FORCE: Record<string, number> = { X: 1, x: 0.68, o: 0.34 }

export function createSolo(): { hits: Hit[]; length: number } {
  const hits = BARS.flatMap((bar, i) => Object.entries(bar).flatMap(([drum, steps]) => [...steps].flatMap((step, k) => (step in FORCE ? [{ at: COUNT_IN + (i * 16 + k) * STEP, drum: drum as Drum, force: FORCE[step] }] : []))))
  hits.sort((a, b) => a.at - b.at)
  return { hits, length: COUNT_IN + (BARS.length - 1) * 16 * STEP }
}
