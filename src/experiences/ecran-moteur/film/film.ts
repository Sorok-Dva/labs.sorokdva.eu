import { homecoming, type Homecoming } from "./homeward.ts"
import { type Caption, captionOf, LAST_WORDS } from "./lines.ts"
import { Reel, RUNNING_TIME } from "./reel.ts"
import { Score } from "./score.ts"
import { paintFlat } from "./flat.ts"

export { LAST_WORDS, paintFlat, RUNNING_TIME }

/** One showing of the film: its time, its words and its sounds. The pictures belong to the world. */
export class Film {
  readonly reel = new Reel()
  private readonly score = new Score()
  /** Goes on after the end: the street is still there. */
  time = 0
  /** Seconds gone by since the end. */
  rested = 0

  get isOver(): boolean {
    return this.reel.isOver
  }

  get caption(): Caption {
    return captionOf(this.reel)
  }

  /** Moves on by `dt` seconds. Says whether that was the end. */
  advance(dt: number): boolean {
    const { reel, score } = this
    this.time += dt
    if (reel.isOver) {
      this.rested += dt
      return false
    }
    const before = reel.at
    reel.advance(dt)
    score.play(reel, before)
    if (reel.isOver) score.close()
    return reel.isOver
  }

  wayHome(isQuiet: boolean): Homecoming {
    return homecoming(this.reel, isQuiet)
  }

  hush(): void {
    this.score.hush()
  }

  close(): void {
    this.score.close()
  }
}
