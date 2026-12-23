/**
 * The road of the phantom jam, shared by its page and by the server. Every visitor drives behind the recording of the previous one.
 * A drive is only a list of positions: no name, no date, nothing about the visitor.
 */

/** Speed of the first car, driven by the machine. It never changes. In metres per second: 50 km/h. */
export const CRUISE = 50 / 3.6
export const MAX_SPEED = 90 / 3.6
export const CAR_LENGTH = 4.5
/** Between the noses of two cars at the start, in metres. */
export const SPACING = 20
export const DRIVE_SECONDS = 45
export const SAMPLES_PER_SECOND = 2
export const SAMPLES = DRIVE_SECONDS * SAMPLES_PER_SECOND + 1
/** Drivers in one line of cars, the machine at its head not included. Then a new line starts. */
export const LINE_LENGTH = 22
/** Beyond this gap nobody can say that the car was following anything, in metres. */
export const LOST_GAP = 160

/** Position of the nose of a car every half second, in decimetres. The first car starts at 0. */
export type Drive = number[]

/** What the server hands to the next driver. */
export interface Line {
  /** Number of the line of cars. */
  line: number
  /** Drives of the visitors in front, the first one right behind the machine. */
  drives: Drive[]
}

/** The perfectly steady car in front of everybody. */
export function leadDrive(): Drive {
  return Array.from({ length: SAMPLES }, (_, i) => Math.round((CRUISE * i * 10) / SAMPLES_PER_SECOND))
}

/** Whether a drive could really have happened in a given place of the line, behind the given car. */
export function isPlausible(drive: unknown, place: number, ahead: Drive): drive is Drive {
  if (!Array.isArray(drive) || drive.length !== SAMPLES) return false
  if (!drive.every((position) => Number.isSafeInteger(position))) return false
  if (drive[0] !== -(place + 1) * SPACING * 10) return false
  // One decimetre of tolerance for each rounded position.
  const longest = (MAX_SPEED * 10) / SAMPLES_PER_SECOND + 1
  for (let i = 0; i < SAMPLES; i++) {
    if (i && (drive[i] < drive[i - 1] || drive[i] - drive[i - 1] > longest)) return false
    const gap = ahead[i] - drive[i] - CAR_LENGTH * 10
    if (gap < -1 || gap > LOST_GAP * 10) return false
  }
  return true
}
