import { clamp } from "../../shared/math.ts"

/** Seconds it takes to notice a text, then to read it without hurrying. */
export function readingTime(text: string): number {
  const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length
  return clamp(1.8 + words / 3.1, 5, 14)
}

/** Holds the button down for whoever would rather watch: at each stop, it waits for the text to have been read. */
export class Autopilot {
  isOn = false
  private left = 0

  /** Something has to be read before going on. */
  rest(seconds: number): void {
    this.left = seconds
  }

  /** Lets time go by at a stop. Says when it is time to go on. */
  wait(dt: number): boolean {
    this.left -= dt
    return this.isOn && this.left <= 0
  }
}

/** Seconds without a gesture before the page forgets its buttons. */
export const PATIENCE = 3

/** Knows since when nobody has touched anything. */
export class Stillness {
  private last = 0

  /** Something moved, at this second. */
  stir(now: number): void {
    this.last = now
  }

  /** Whether buttons can go: not while there is a reason to keep them. */
  isStill(now: number, isBusy: boolean): boolean {
    if (isBusy) this.last = now
    return now - this.last > PATIENCE
  }
}
