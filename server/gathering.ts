import { ACTS, END, type Gathered, type Gathering, LIGHTS } from "../src/shared/gathering.ts"
import type { Presence } from "./presence.ts"

/** Pages call every twenty seconds: by the end of this time, all of them know, and are ready. */
export const LEAD = 24_000
/** Networks are only looked at when there are at least this many pages. */
const NEAR = 30
/** Each other network present lets one network count for this many more pages. */
const TRUST = 3
/** The crowd must have become this small before it can happen again. */
const QUIET = 21
const REST = 42 * 60_000
/** After a restart, every open page has called again by the end of this time. */
const SETTLE = 60_000
const FASTEST = 1400
const SLOWEST = 10_000
/** A page tells one gesture per call at most, and a light cannot blink faster than this. */
const BREATH = 300
/** Gestures this close to each other were made together. */
export const TOGETHER = 4200
const CHORUS_REST = 12_000
const FEWEST_IN_CHORUS = 7

interface Register {
  readonly gathered: Gathered | null
  gather(): Gathered
}

interface Witness {
  gathered(times: number): void
  parted(hands: number, touches: number, hasChorus: boolean): void
}

/** How many people a crowd is worth. A network full of pages needs other networks around it to be believed. */
export function weigh(networks: Iterable<string>): number {
  const pages = new Map<string, number>()
  for (const network of networks) pages.set(network, (pages.get(network) ?? 0) + 1)
  const most = TRUST * (pages.size - 1)
  let weight = 0
  for (const count of pages.values()) weight += Math.min(count, most)
  return weight
}

/**
 * What happens when enough people are there at the same moment. Everything lives in memory while it lasts,
 * except the day of the first time and the number of times.
 */
export class Gatherings {
  private readonly presence: Presence
  private readonly register: Register
  private readonly witness: Witness | null
  private readonly rest: number
  /** Network of each open page, only while the crowd is large and nothing has started yet. */
  private readonly networks = new Map<string, string>()
  private isReady: boolean
  private readyAfter: number
  private start: number | null = null
  private people = 0
  /** Light of each page. A page that comes back finds its own again. */
  private readonly seats = new Map<string, number>()
  private readonly touched = new Map<string, number>()
  private rings: [light: number, at: number][] = []
  private readonly lastRing: number[] = []
  private touches = 0
  private chorus: number | null = null

  constructor(presence: Presence, register: Register, witness: Witness | null = null, { rest = REST, settle = SETTLE, now = Date.now() } = {}) {
    this.presence = presence
    this.register = register
    this.witness = witness
    this.rest = rest
    // Pages come back one by one after a restart: that is not a new crowd.
    this.isReady = !register.gathered
    this.readyAfter = now + settle
  }

  get isOn(): boolean {
    return this.start !== null
  }

  /** A page has just called. `ago` is the age of its last gesture, if it made one. */
  enter(page: string, network: string, ago?: number, now = Date.now()): void {
    this.settle(now)
    const crowd = this.presence.size(now)
    if (this.start === null) this.watch(page, network, crowd, now)
    if (this.start === null || !this.presence.has(page)) return
    this.people = Math.max(this.people, crowd)
    this.seat(page)
    if (ago !== undefined) this.ring(page, now - ago - this.start, now)
  }

  private watch(page: string, network: string, crowd: number, now: number): void {
    if (!this.isReady && crowd < QUIET && now >= this.readyAfter) this.isReady = true
    if (!this.isReady || crowd < NEAR) return this.networks.clear()
    this.networks.set(page, network)
    // A page that has gone takes its network with it.
    for (const known of this.networks.keys()) if (!this.presence.has(known)) this.networks.delete(known)
    if (crowd >= LIGHTS && weigh(this.networks.values()) >= LIGHTS) this.begin(now)
  }

  private begin(now: number): void {
    // Networks have said all they had to say.
    this.networks.clear()
    this.start = now + LEAD
    this.isReady = false
    const { times } = this.register.gather()
    this.witness?.gathered(times)
    setTimeout(() => this.settle(), LEAD + END + 1000).unref()
  }

  /** Forgets everything once it is over. */
  private settle(now = Date.now()): void {
    if (this.start === null || now < this.start + END) return
    this.witness?.parted(this.touched.size, this.touches, this.chorus !== null)
    this.readyAfter = now + this.rest
    this.start = this.chorus = null
    this.people = this.touches = this.lastRing.length = 0
    this.seats.clear()
    this.touched.clear()
    this.rings = []
  }

  private countLights(): number[] {
    const lights = Array.from({ length: LIGHTS }, () => 0)
    for (const [page, light] of this.seats) if (this.presence.has(page)) lights[light]++
    return lights
  }

  /** Newcomers take over the lights left alone first, then share the others evenly. */
  private seat(page: string): void {
    if (this.seats.has(page)) return
    const lights = this.countLights()
    const fewest = Math.min(...lights)
    const free = lights.flatMap((count, light) => (count === fewest ? [light] : []))
    this.seats.set(page, free[Math.floor(Math.random() * free.length)])
  }

  private ring(page: string, at: number, now: number): void {
    const light = this.seats.get(page)!
    if (at < 0 || at < (this.touched.get(page) ?? -Infinity) + FASTEST / 2) return
    this.touched.set(page, at)
    this.touches++
    if (at < (this.lastRing[light] ?? -Infinity) + BREATH) return
    this.lastRing[light] = at
    this.rings.push([light, at])
    this.rings = this.rings.filter(([, time]) => time > now - this.start! - 2 * SLOWEST)
    const lit = this.lastRing.filter((time) => time > at - TOGETHER).length
    const inhabited = this.countLights().filter(Boolean).length
    if (lit < Math.max(FEWEST_IN_CHORUS, inhabited / 2) || at >= ACTS.farewell) return
    if (this.chorus === null || at > this.chorus + CHORUS_REST) this.chorus = at
  }

  /** What a page needs to follow, or nothing on ordinary days. */
  read(page: string | null, now = Date.now()): Gathering | undefined {
    this.settle(now)
    if (this.start === null || !this.register.gathered) return undefined
    const at = now - this.start
    // The more pages there are, the less often each of them calls.
    const pace = at < 0 ? -at : Math.min(SLOWEST, Math.max(FASTEST, this.presence.size(now) * 10))
    const state: Gathering = {
      ...this.register.gathered,
      at,
      pace,
      people: this.people,
      lights: this.countLights(),
      rings: this.rings.filter(([, time]) => time > at - pace - 2500),
      touches: this.touches,
      chorus: this.chorus,
    }
    const light = page === null ? undefined : this.seats.get(page)
    return light === undefined ? state : { ...state, light }
  }
}
