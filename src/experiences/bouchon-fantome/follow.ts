import { clamp } from "../../shared/math.ts"
import { CAR_LENGTH, CRUISE, type Drive, MAX_SPEED, SAMPLES, SAMPLES_PER_SECOND, SPACING } from "../../shared/road.ts"

export interface Moment {
  /** Metres. */
  position: number
  /** Metres per second. */
  speed: number
}

/** Position and speed at any time of a recorded drive, without jolts between two samples. */
export function readDrive(drive: Drive, time: number): Moment {
  const last = drive.length - 1
  const at = clamp(time * SAMPLES_PER_SECOND, 0, last)
  const i = Math.min(last - 1, Math.floor(at))
  const u = at - i
  const point = (index: number) => drive[clamp(index, 0, last)] / 10
  const [from, to] = [point(i), point(i + 1)]
  const slopeFrom = i > 0 ? (to - point(i - 1)) / 2 : to - from
  const slopeTo = i < last - 1 ? (point(i + 2) - from) / 2 : to - from
  const cubic = 2 * (from - to) + slopeFrom + slopeTo
  const square = 3 * (to - from) - 2 * slopeFrom - slopeTo
  return {
    position: from + slopeFrom * u + square * u * u + cubic * u * u * u,
    speed: Math.max(0, (slopeFrom + 2 * square * u + 3 * cubic * u * u) * SAMPLES_PER_SECOND),
  }
}

/**
 * What the pedal does, tuned with simulated drivers so that a jam needs five to twelve of them to appear.
 * Speeds in metres per second, durations in seconds.
 */
const PEDAL = {
  /** Speed the car tends to while the pedal is held, and a little more when it is held for long. */
  held: 18,
  extra: 7,
  extraAfter: 1.2,
  extraOver: 2,
  /** Speed it tends to when the pedal is released, down to a stop when it stays released. */
  released: 11.5,
  brakeAfter: 0.7,
  brakeOver: 1.6,
  /** How long the car takes to follow. */
  inertia: 2.2,
  lag: 8,
  hardest: 7,
}

/** The visitor's car: one pedal, held or not. Short taps are gentle, long ones are not. */
export class Car {
  position: number
  speed = CRUISE
  acceleration = 0
  bumps = 0
  private held = 0
  private released = 0
  private isTouching = false

  constructor(position: number) {
    this.position = position
  }

  /** Never goes through the car in front: touching it costs all the speed in excess. */
  update(dt: number, isPressed: boolean, ahead: Moment): void {
    // What was built up by a long press fades in a moment, not at once.
    this.held = isPressed ? this.held + dt : Math.max(0, this.held - 4 * dt)
    this.released = isPressed ? Math.max(0, this.released - 4 * dt) : this.released + dt
    const goal = isPressed
      ? PEDAL.held + PEDAL.extra * clamp((this.held - PEDAL.extraAfter) / PEDAL.extraOver, 0, 1)
      : PEDAL.released * (1 - clamp((this.released - PEDAL.brakeAfter) / PEDAL.brakeOver, 0, 1))
    const wanted = Math.max(-PEDAL.hardest, (goal - this.speed) / PEDAL.inertia)
    this.acceleration += (wanted - this.acceleration) * (1 - Math.exp(-PEDAL.lag * dt))
    this.speed = clamp(this.speed + this.acceleration * dt, 0, MAX_SPEED)
    this.position += this.speed * dt
    const limit = ahead.position - CAR_LENGTH
    const isTouching = this.position >= limit
    if (isTouching) {
      this.position = limit
      if (!this.isTouching && this.speed > ahead.speed + 0.5) this.bumps++
      this.speed = Math.min(this.speed, ahead.speed * 0.7)
    }
    this.isTouching = isTouching
  }
}

/** Whether an ordinary driver would press now: far from the car in front, or about to be. */
export function wouldPress(car: Car, ahead: Moment, wanted: number): boolean {
  return ahead.position - car.position - CAR_LENGTH + (ahead.speed - car.speed) * 1.6 > wanted
}

/** Gap an ordinary driver keeps per metre per second, chosen so that everybody starts in balance. */
const HEADWAY = (SPACING - CAR_LENGTH - 2) / CRUISE
/** How quickly a simulated driver corrects the speed. Below 2 / HEADWAY, every slowdown grows from car to car. */
const REACTION = 0.8

/** Drives of simulated cars, each following the previous one. Used behind the visitor, and always shown as simulated. */
export function simulateFollowers(ahead: Drive, count: number): Drive[] {
  const drives: Drive[] = []
  const dt = 1 / 40
  const stepsPerSample = Math.round(1 / dt / SAMPLES_PER_SECOND)
  let lead = ahead
  for (let n = 0; n < count; n++) {
    let position = lead[0] / 10 - SPACING
    let speed = CRUISE
    const drive: Drive = [Math.round(position * 10)]
    for (let step = 1; step <= (SAMPLES - 1) * stepsPerSample; step++) {
      const front = readDrive(lead, step * dt).position
      const gap = front - position - CAR_LENGTH
      const wanted = clamp((gap - 2) / HEADWAY, 0, MAX_SPEED)
      speed = Math.max(0, speed + clamp((wanted - speed) * REACTION, -8, 2.6) * dt)
      position = Math.min(position + speed * dt, front - CAR_LENGTH)
      if (step % stepsPerSample === 0) drive.push(Math.max(drive[drive.length - 1], Math.round(position * 10)))
    }
    drives.push(drive)
    lead = drive
  }
  return drives
}

/** Lowest speed of a drive, in km/h. The first seconds are left out: everybody is finding the pedal. */
export function lowestSpeed(drive: Drive, from = 4): number {
  let lowest = Infinity
  for (let time = from; time <= (drive.length - 1) / SAMPLES_PER_SECOND; time += 0.25) lowest = Math.min(lowest, readDrive(drive, time).speed)
  return lowest * 3.6
}
