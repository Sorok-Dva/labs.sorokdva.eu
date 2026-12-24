import { Vector3 } from "three"
import { angleDelta, clamp, smoothstep } from "../../../shared/math.ts"
import type { Random } from "../../../shared/random.ts"
import { type CatRig, idleWill, type Will } from "./rig.ts"

/** The visitor, as a cat sees them: a hand, how fast it goes, and whether it pokes. */
export interface Hand {
  isOut: boolean
  at: Vector3
  /** Decimetres per second. */
  speed: number
  /** Pokes since the last look. */
  pokes: number
}

export type Mood = "perched" | "watching" | "descending" | "coming" | "doubting" | "sniffing" | "rubbing" | "settled" | "refusing" | "fleeing" | "apart" | "leaving"

/** What the cat decided. All three are fine. */
export type Verdict = "came" | "declined" | "apart"

/** Somewhere to sit above the ground, and the point where it lands when it comes down. */
export interface Perch {
  at: Vector3
  heading: number
  landing: Vector3
}

export interface Territory {
  perch: Perch
  /** Depth at which the hand is held out. */
  depth: number
  /** Sides of the picture, as distances from its middle. */
  reach: number
  /** What the perch stands on: a cat walks around it. */
  block: { x: number; z: number; radius: number }
}

/** Seconds of quiet before a perched cat takes an interest. */
const INTEREST = 1
/** Seconds without anybody before it comes down on its own. */
const ALONE = 12
/** A hand that never keeps still ends up being looked at from closer all the same. */
const CURIOUS = 6
/** Nothing lasts for ever: after this, it lies down where it is and the visit goes on. */
const LONGEST = 34
/** How long the last mood lasts before the visit goes on: longer after a yes, and longer still while it is being stroked. */
const REST = 5
const WELCOME = 8
const LONG_REST = 18
const FAST = 18
/** Decimetres per second under which a hand is a quiet one, and under which it is at least not a threat. */
const QUIET = 5
const BUSY = 11
/** After how many steps of a following hand the cat has had enough. */
const PURSUED = 2.4
/** How many times it can be driven away. */
const FLIGHTS = 2
/** Decimetres within which a gesture is felt. */
const NEAR = 5.5

export class CatMind {
  readonly will: Will = idleWill()
  mood: Mood = "perched"
  /** Seconds in this mood. */
  since = 0
  /** Seconds since the beginning. */
  age = 0
  /** 0 afraid, 1 at home. */
  trust = 0.62
  /** Loudness of the purr, from 0 to 1. */
  purr = 0
  verdict: Verdict | null = null
  /** Small things to be heard: a trill, a landing. */
  onSound: (sound: "trill" | "land" | "sniff" | "huff") => void = () => {}
  onMood: (mood: Mood) => void = () => {}

  private readonly rig: CatRig
  private readonly land: Territory
  private readonly random: Random
  private route: Vector3[] = []
  private pace = 3
  private calm = 0
  private alarm = 0
  private wince = 0
  private scares = 0
  private passes = 0
  private wanted = 0
  private doubts: number
  private blink = 3
  private lidsFor = 0
  private lidsAt = 0
  private glance = 0
  private readonly elsewhere = new Vector3()
  private readonly lastHand = new Vector3()
  private side = 1
  private strokes = 0
  /** Seconds since the last caress. */
  private sinceStroke = 99
  /** Back where it came from, above everybody. */
  private isUp = false
  /** Where it is about to jump: it looks there first. */
  private leapTo: Vector3 | null = null
  private aiming = 0
  /** How far a hand has been going after it, lately. */
  private pursuit = 0
  private flights = 0
  private hasTurned = false
  private hasBeenPoked = false

  constructor(rig: CatRig, land: Territory, random: Random) {
    this.rig = rig
    this.land = land
    this.random = random
    this.doubts = random() < 0.5 ? 1 : 2
    const { at, heading } = land.perch
    rig.place(at.x, at.z, heading, "sit")
    this.will.posture = "sit"
    this.lookAway()
  }

  /** The cat has made up its mind, and has been left to it for a while. */
  get isDone(): boolean {
    return this.verdict !== null && this.isResting && this.since > (this.mood !== "settled" ? REST : this.sinceStroke < 2.5 ? LONG_REST : WELCOME)
  }

  /** Something has just frightened it. */
  get isAlarmed(): boolean {
    return this.alarm > 0.05
  }

  /** The visitor leaves it alone, whatever it was about to do: that is an answer too. */
  leaveAlone(): void {
    if (this.verdict === null) this.keepApart()
    this.route = []
  }

  get isResting(): boolean {
    return this.route.length === 0 && !this.leapTo && !this.rig.isLeaping && ["settled", "refusing", "apart"].includes(this.mood)
  }

  private enter(mood: Mood): void {
    this.mood = mood
    this.since = 0
    this.hasTurned = false
    this.onMood(mood)
  }

  private lookAway(): void {
    const { front, heading } = this.rig
    const angle = heading + (this.random() - 0.5) * 2.2
    this.elsewhere.set(front.x + Math.sin(angle) * 14, 1.5 + this.random() * 3, front.z + Math.cos(angle) * 14)
  }

  private distanceTo(hand: Hand): number {
    const { front } = this.rig
    return Math.hypot(hand.at.x - front.x, hand.at.z - front.z)
  }

  /** Follows the visit to its end whatever happens: used once the visitor has answered. */
  depart(route: Vector3[], pace = 4.2): void {
    this.enter("leaving")
    if (this.isUp) {
      this.isUp = false
      this.leapTo = this.land.perch.landing
    }
    this.route = route.map((point) => point.clone())
    this.pace = pace
  }

  /** Goes somewhere without walking through things. */
  private go(...goals: Vector3[]): void {
    const { block } = this.land
    const { front } = this.rig
    this.route = []
    let [x, z] = [front.x, front.z]
    for (const goal of goals) {
      const [dx, dz] = [goal.x - x, goal.z - z]
      const share = clamp(((block.x - x) * dx + (block.z - z) * dz) / (dx * dx + dz * dz || 1), 0, 1)
      const [nearX, nearZ] = [x + dx * share - block.x, z + dz * share - block.z]
      if (Math.hypot(nearX, nearZ) < block.radius && share > 0.02 && share < 0.98) this.route.push(new Vector3(block.x + block.radius + 0.7, 0, block.z + (z > block.z ? 0.9 : -0.9)))
      this.route.push(goal)
      ;[x, z] = [goal.x, goal.z]
    }
  }

  /** Nowhere to put a paw: the same place, a little further from the obstacle. */
  private clear(point: Vector3): Vector3 {
    const { x, z, radius } = this.land.block
    const away = Math.hypot(point.x - x, point.z - z)
    if (away < radius + 0.3) point.x = x + Math.sqrt(Math.max(0, (radius + 0.3) ** 2 - (point.z - z) ** 2))
    return point
  }

  update(dt: number, hand: Hand): Will {
    if (dt <= 0) return this.will
    this.since += dt
    this.age += dt
    this.alarm = Math.max(0, this.alarm - dt * 0.55)
    this.wince = Math.max(0, this.wince - dt * 2.4)
    // A hand always moves a little. What was gained by keeping still is lost bit by bit, not at once.
    this.calm = !hand.isOut ? 0 : hand.speed < QUIET ? this.calm + dt : hand.speed < BUSY ? this.calm : Math.max(0, this.calm - dt * 3)
    this.sinceStroke += dt
    if (hand.isOut && hand.speed < QUIET) this.trust = Math.min(0.96, this.trust + dt * 0.012)
    if (this.mood !== "leaving") this.feel(dt, hand)
    this.act(dt, hand)
    this.travel(dt)
    this.express(dt, hand)
    this.lastHand.copy(hand.at)
    hand.pokes = 0
    return this.will
  }

  /** What the hand does to it, whatever it was up to. */
  private feel(dt: number, hand: Hand): void {
    const distance = this.distanceTo(hand)
    const { front } = this.rig
    const isNear = distance < NEAR
    if (hand.pokes) {
      // A poke is never a caress.
      this.trust = Math.max(0, this.trust - (isNear ? 0.24 : 0.05) * hand.pokes)
      this.wince = 1
      this.calm = 0
      // Everybody tries once.
      if (isNear && this.hasBeenPoked) this.startle(hand)
      this.hasBeenPoked = true
    } else if (hand.isOut && this.alarm < 0.35 && hand.speed > (isNear ? FAST : FAST * 2.6) && this.mood !== "perched") {
      this.trust = Math.max(0, this.trust - 0.12)
      this.startle(hand)
    }
    // A hand that is held out stays where it is. One that follows adds up, step after step.
    const isMovingAbout = ["descending", "coming", "doubting", "refusing", "fleeing", "apart"].includes(this.mood)
    const step = hand.at.x - this.lastHand.x
    const isFollowing = hand.isOut && isMovingAbout && (step * (front.x - this.lastHand.x) > 0 || Math.abs(front.x - hand.at.x) < 0.5)
    this.pursuit = Math.max(0, this.pursuit - dt * 0.6) + (isFollowing ? Math.min(Math.abs(step), 0.12) : 0)
    if (this.pursuit > PURSUED && this.mood !== "descending") {
      this.pursuit = 0
      this.trust = Math.max(0, this.trust - 0.2)
      this.scares++
      this.startle(hand)
    }
    // Going after it is the worst thing to do.
    const isGoing = this.mood === "fleeing" || (this.mood === "refusing" && this.route.length > 0)
    if (isGoing && !this.hasGone && hand.isOut && distance < 6.5 && hand.speed > 4 && this.lastHand.distanceTo(this.rig.front) > distance + 0.02 && this.alarm < 0.5) {
      this.trust = Math.max(0, this.trust - 0.16)
      this.alarm = 1
      this.flee(hand)
    }
  }

  /** Enough is enough: from there it watches, and nothing brings it closer nor sends it further. */
  private get hasGone(): boolean {
    return this.flights >= FLIGHTS
  }

  private startle(hand: Hand): void {
    if (this.hasGone) return
    this.alarm = 1
    this.scares++
    this.calm = 0
    if (["perched", "watching", "descending", "fleeing", "leaving"].includes(this.mood)) return
    if (this.mood === "apart" || this.mood === "refusing") {
      if (this.scares > 2) this.flee(hand)
      return
    }
    if (this.mood === "settled" && this.trust > 0.5 && this.scares < 3) return
    if (this.scares > 1 || this.trust < 0.4) {
      this.flee(hand)
      return
    }
    // The first time, it only freezes.
    this.route = []
    this.enter("doubting")
  }

  private flee(hand: Hand): void {
    const { front } = this.rig
    const away = Math.sign(front.x - hand.at.x) || 1
    const { reach, depth, block } = this.land
    // It stays on the open side: behind its perch, nobody would see it any more.
    const nearest = Math.max(-reach, block.x + block.radius + 0.3)
    let x = clamp(front.x + away * (4.5 + this.random() * 2), nearest, reach)
    // In a corner, the only way out is behind.
    if (Math.abs(x - front.x) < 2) x = clamp(front.x - away * 5, nearest, reach)
    this.flights++
    this.go(this.clear(new Vector3(x, 0, depth - 5.5 - this.random() * 1.5)))
    this.pace = 12
    if (this.verdict === "came") this.verdict = "apart"
    this.enter("fleeing")
  }

  /** Where to stand so that the nose meets the hand. */
  private meet(hand: Hand, distance: number): Vector3 {
    const { front } = this.rig
    this.side = front.x < hand.at.x ? -1 : 1
    const angle = this.side * 0.95
    return new Vector3(clamp(hand.at.x + Math.sin(angle) * distance, -this.land.reach, this.land.reach), 0, hand.at.z - Math.cos(angle) * distance)
  }

  private come(): void {
    this.pace = this.scares ? 3.4 : 4.4
    this.enter("coming")
  }

  /** The rest of the visit, spent a little further. */
  private keepApart(): void {
    this.verdict ??= "apart"
    this.enter("apart")
  }

  private act(dt: number, hand: Hand): void {
    const { rig, land } = this
    const isLate = this.age > LONGEST
    const distance = this.distanceTo(hand)
    switch (this.mood) {
      case "perched":
        if (this.calm > INTEREST) this.enter("watching")
        else if (hand.isOut && this.age > CURIOUS) this.enter("watching")
        else if (this.age > ALONE) this.comeDown()
        break
      case "watching":
        if (this.calm > INTEREST + 0.8 + this.scares * 0.6 && this.alarm < 0.1) this.comeDown()
        else if (this.since > CURIOUS) this.comeDown()
        break
      case "descending":
        if (this.since > 0.6 && !rig.isLeaping) {
          if (!this.hasTurned) {
            this.hasTurned = true
            this.onSound("land")
          }
          if (this.since > 1.5) {
            if (hand.isOut) this.come()
            else {
              this.go(this.clear(new Vector3(clamp(rig.front.x * 0.4, -3, 3), 0, land.depth - 1.6)))
              this.pace = 3
              this.keepApart()
            }
          }
        }
        break
      case "coming": {
        if (isLate) return this.keepApart()
        if (!hand.isOut) {
          // Nobody there any more: it waits a little where it is.
          this.route = []
          if (this.since > 7) this.keepApart()
          break
        }
        const goal = this.meet(hand, 1.85)
        const gap = Math.hypot(goal.x - rig.front.x, goal.z - rig.front.z)
        this.go(goal)
        if (this.doubts > 0 && gap < 2.2 + this.doubts * 1.3 && gap > 1.4) {
          this.doubts--
          this.route = []
          this.enter("doubting")
        } else if (gap < 0.35 || (gap < 0.8 && rig.speed < 0.4 && this.since > 1.5)) {
          this.route = []
          this.enter("sniffing")
        }
        break
      }
      case "doubting":
        if (isLate) return this.keepApart()
        if (this.since > 1.6 + this.scares * 0.8 && (this.calm > 0.5 || !hand.isOut)) this.come()
        else if (this.since > 8) this.keepApart()
        break
      case "sniffing":
        if (!this.hasTurned && this.since > 0.7) {
          this.hasTurned = true
          this.onSound("sniff")
        }
        if (!hand.isOut || distance > 3.4) return this.come()
        if (isLate) return this.keepApart()
        if (this.since > 1.7 && this.calm > 0.3) {
          // It can say no to somebody who did everything right.
          if (this.random() < clamp(0.34 + this.trust * 0.64, 0, 0.88)) {
            this.passes = 0
            this.wanted = this.random() < 0.5 ? 1 : 2
            this.onSound("trill")
            this.planPass(hand)
            this.enter("rubbing")
          } else this.decline(hand)
        }
        break
      case "rubbing":
        this.purr = Math.min(0.75, this.purr + dt * 0.16)
        this.verdict = "came"
        if (!hand.isOut && this.route.length < 2) return this.settle(hand)
        if (!this.route.length) {
          if (++this.passes >= this.wanted || isLate) this.settle(hand)
          else this.planPass(hand)
        }
        break
      case "settled":
        this.purr = Math.min(1, this.purr + dt * 0.1)
        // Even a caress can last too long.
        if (hand.isOut && hand.speed > 0.6 && hand.speed < FAST && distance < 2.6) {
          this.strokes += dt
          this.sinceStroke = 0
        } else this.strokes = Math.max(0, this.strokes - dt * 0.4)
        if (this.strokes > 13 || this.trust < 0.3) this.decline(hand)
        break
      case "refusing":
      case "apart":
        this.purr = Math.max(0, this.purr - dt * 0.5)
        break
      case "fleeing":
        this.purr = 0
        if (this.route.length) break
        if (isLate || this.trust < 0.22) this.keepApart()
        else if (this.since > 2.4 && this.calm > 1.4) this.come()
        else if (this.since > 8) this.keepApart()
        break
      case "leaving":
        this.purr = Math.max(0, this.purr - dt * 0.35)
        break
    }
  }

  private comeDown(): void {
    const { landing } = this.land.perch
    this.enter("descending")
    this.rig.jump(landing.x, landing.z)
  }

  /** One walk along the hand, cheek first, then all the rest. */
  private planPass(hand: Hand): void {
    const { front } = this.rig
    const from = front.x < hand.at.x ? 1 : -1
    const z = hand.at.z - 0.78
    this.pace = 3.2
    this.route = [new Vector3(hand.at.x - from * 0.7, 0, z - 0.12), new Vector3(hand.at.x + from * 1.5, 0, z + 0.05), new Vector3(hand.at.x + from * 2.5, 0, z - 0.9)]
    if (this.passes + 1 < this.wanted) this.route.push(new Vector3(hand.at.x + from * 1.6, 0, z - 1.9))
  }

  private settle(hand: Hand): void {
    const { front } = this.rig
    const x = hand.isOut ? hand.at.x : front.x
    const side = Math.sign(front.x - x) || 1
    this.route = [new Vector3(x + side * 1.35, 0, this.land.depth - 0.9)]
    this.pace = 2.9
    this.verdict = "came"
    this.strokes = 0
    this.enter("settled")
  }

  /** No, politely: it turns its back, and stays. */
  private decline(hand: Hand): void {
    const { front } = this.rig
    const side = Math.sign(front.x - hand.at.x) || 1
    const x = clamp(front.x + side * 2.6, -this.land.reach, this.land.reach)
    const { perch, block } = this.land
    this.verdict = "declined"
    this.pace = 3.2
    // Close to its perch, it would rather say no from up there.
    if (Math.hypot(x - block.x, this.land.depth - 3.1 - block.z) < block.radius + 1.6 && Math.hypot(front.x - perch.landing.x, front.z - perch.landing.z) < 3.2) {
      this.route = []
      this.isUp = true
      this.leapTo = perch.at
    } else this.go(this.clear(new Vector3(x, 0, this.land.depth - 3.1)))
    this.onSound("huff")
    this.enter("refusing")
  }

  private travel(dt: number): void {
    const { will, rig, route } = this
    while (route.length) {
      const { x, z } = route[0]
      if (Math.hypot(x - rig.front.x, z - rig.front.z) > (route.length > 1 ? 0.75 : 0.3)) break
      route.shift()
    }
    // A passage that asks for too sharp a turn is given up.
    if (route.length > 1 && Math.hypot(route[0].x - rig.front.x, route[0].z - rig.front.z) < 1.3 && Math.abs(angleDelta(rig.heading, Math.atan2(route[0].x - rig.front.x, route[0].z - rig.front.z))) > 2) route.shift()
    this.aiming = this.leapTo ? this.aiming + dt : 0
    if (this.leapTo && (this.aiming > 1.8 || (this.aiming > 0.35 && Math.abs(angleDelta(rig.heading, this.bearing(this.leapTo))) < 0.35))) {
      rig.jump(this.leapTo.x, this.leapTo.z)
      this.leapTo = null
    }
    will.way = rig.isLeaping || this.leapTo ? null : (route[0] ?? null)
    will.speed = this.pace
  }

  private bearing(point: Vector3): number {
    return Math.atan2(point.x - this.rig.front.x, point.z - this.rig.front.z)
  }

  /** Everything the visitor can read: ears, eyes, tail. */
  private express(dt: number, hand: Hand): void {
    const { will, rig, mood, since, alarm } = this
    const isSeated = this.route.length === 0
    this.glance -= dt
    if (this.glance < 0) {
      this.glance = 2.2 + this.random() * 3.6
      this.lookAway()
    }
    will.facing = null
    will.reach = 0
    will.tilt = 0
    will.lean = 0
    will.hook = 0.3
    will.tail = 0.1
    will.swish = 0.15 + alarm * 0.6
    will.look = this.elsewhere
    will.pupils = 0.3 + alarm * 0.6
    will.flat = alarm * 0.75 + this.wince * 0.4
    let [ear, otherEar] = [0, 0]
    let lids = 0.86
    const attention = hand.isOut ? hand.at : null
    const toCamera = (rig.front.x > 0 ? -1 : 1) * 0.55
    switch (mood) {
      case "perched":
        will.posture = "sit"
        lids = 0.6
        ear = Math.sin(this.age * 0.7) > 0.6 ? 0.5 : 0
        if (attention && this.calm > 0.8) will.look = attention
        break
      case "watching":
        will.posture = "sit"
        will.look = attention ?? this.elsewhere
        will.pupils = 0.55
        lids = 1
        break
      case "descending":
        will.posture = "stand"
        will.look = rig.isLeaping ? this.land.perch.landing : (attention ?? this.elsewhere)
        lids = 1
        break
      case "coming":
        will.posture = "stand"
        // It never walks straight at somebody while staring.
        will.look = Math.sin(this.age * 1.3) > -0.45 ? attention : this.elsewhere
        will.tail = this.scares ? 0.15 : 0.55
        will.hook = 0.7
        lids = 0.95
        break
      case "doubting":
        will.posture = alarm > 0.2 ? "crouch" : since > 1 ? "sit" : "stand"
        will.look = alarm > 0.2 || since < 0.9 || since > 2.4 ? attention : this.elsewhere
        otherEar = 0.45
        break
      case "sniffing":
        will.posture = hand.at.y < 1.5 ? "crouch" : "stand"
        will.look = attention
        will.reach = smoothstep(0.1, 0.9, since)
        will.tail = 0.4
        will.hook = 0.6
        will.pupils = 0.6
        this.rig.face.sniff = since > 0.6 ? Math.sin(this.age * 34) * 0.5 + 0.5 : 0
        lids = 0.75
        break
      case "rubbing": {
        will.posture = "stand"
        const near = 1 - smoothstep(0.6, 2.1, this.distanceTo(hand))
        const toHand = Math.sign(rig.joints.chestSide.x * (hand.at.x - rig.front.x) + rig.joints.chestSide.z * (hand.at.z - rig.front.z)) || 1
        const isAhead = Math.sin(rig.heading) * (hand.at.x - rig.front.x) + Math.cos(rig.heading) * (hand.at.z - rig.front.z) > 0.35
        will.lean = near * toHand
        will.look = isAhead ? attention : null
        will.reach = isAhead ? near * 0.55 : 0
        will.tilt = isAhead ? -toHand * near * 0.75 : 0
        will.tail = 1
        will.hook = 0.85
        will.swish = 0.05
        will.pupils = 0.25
        lids = near > 0.3 ? 0.18 : 0.6
        break
      }
      case "settled": {
        const isStroked = hand.isOut && this.distanceTo(hand) < 2.4 && hand.speed < FAST
        const isWeary = this.strokes > 8
        will.posture = since > 9 && !isStroked ? "loaf" : "sit"
        will.facing = isSeated ? toCamera : null
        will.look = isStroked ? attention : since % 9 < 5 ? null : attention
        will.reach = isStroked ? 0.45 : 0
        will.tilt = isStroked ? Math.sin(this.age * 1.6) * 0.3 : 0
        will.swish = isWeary ? 1 : 0.12
        if (isWeary) ear = 0.6
        will.pupils = isWeary ? 0.7 : 0.2
        lids = isStroked ? 0.12 : 0.34
        break
      }
      case "refusing": {
        // Its back, but its ears still listen.
        const away = Math.atan2(rig.front.x - hand.at.x, -4)
        will.posture = "sit"
        will.facing = isSeated ? away : null
        const isPeeking = since > 6 && since < 9.5
        will.look = isPeeking ? attention : isSeated ? null : this.elsewhere
        ear = isSeated ? 0.95 : 0.4
        otherEar = since % 7 > 3 ? 0.8 : 0.1
        lids = isPeeking && since > 7.4 ? 0.1 : 0.7
        will.swish = 0.35
        break
      }
      case "fleeing":
        will.posture = isSeated ? (since > 3 ? "sit" : "crouch") : "stand"
        will.look = isSeated ? attention : null
        will.facing = isSeated && attention ? Math.atan2(attention.x - rig.front.x, attention.z - rig.front.z) : null
        will.flat = Math.max(will.flat, isSeated ? 0.25 : 0.8)
        will.tail = 0.05
        will.pupils = 0.9
        lids = 1
        break
      case "apart":
        will.posture = since > 5 ? "loaf" : "sit"
        will.facing = isSeated ? toCamera * 1.5 : null
        will.look = since % 8 < 4.5 ? this.elsewhere : attention
        lids = 0.55
        break
      case "leaving":
        will.posture = "stand"
        will.look = null
        will.tail = 0.9
        will.hook = 0.8
        lids = 0.8
        break
    }
    if (mood !== "sniffing") this.rig.face.sniff = 0
    if (this.leapTo || rig.isLeaping) {
      will.posture = "stand"
      if (this.leapTo) [will.facing, will.look] = [this.bearing(this.leapTo), this.leapTo]
    }

    // Blinks: quick ones to see, slow ones to say something.
    this.blink -= dt
    if (this.blink < 0) {
      const isSlow = this.trust > 0.55 && alarm < 0.1 && ["settled", "apart", "refusing", "watching"].includes(mood) && this.random() < 0.6
      this.lidsFor = isSlow ? 1.9 : 0.16
      this.lidsAt = this.lidsFor
      this.blink = 3 + this.random() * 4
    }
    if (this.lidsFor > 0) {
      this.lidsFor -= dt
      const share = 1 - this.lidsFor / this.lidsAt
      lids *= 1 - Math.sin(clamp(share, 0, 1) * Math.PI) ** 0.6
    }
    will.lids = Math.max(lids, alarm > 0.3 ? 0.95 : 0)
    const twitch = Math.sin(this.age * 23) > 0.6 && Math.sin(this.age * 0.83) > 0.93 ? 0.35 : 0
    will.ears[0] = clamp(ear + twitch + this.wince * 0.8, 0, 1)
    will.ears[1] = clamp(otherEar + this.wince * 0.8, 0, 1)
  }
}
