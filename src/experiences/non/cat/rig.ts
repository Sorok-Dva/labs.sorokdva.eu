import { Euler, Quaternion, Vector2, Vector3 } from "three"
import { angleDelta, clamp, damping, lerp, smoothstep, TAU } from "../../../shared/math.ts"
import { createJoints, type Joints, TAIL } from "./anatomy.ts"
import type { Face } from "./coat.ts"

export type Posture = "stand" | "sit" | "loaf" | "crouch"

/** What the cat wants to do with its body. How it gets there is the business of the rig. */
export interface Will {
  posture: Posture
  /** Where its chest wants to be, on the ground. Null to stay. */
  way: Vector3 | null
  /** Decimetres per second. */
  speed: number
  /** Which way to turn once there. */
  facing: number | null
  /** What it looks at. */
  look: Vector3 | null
  /** How far it stretches its neck towards what it looks at, from 0 to 1. */
  reach: number
  /** Head on one side: a question, or a cheek offered. */
  tilt: number
  /** 0 hanging, 1 straight up. */
  tail: number
  /** The hook at the end of the tail. */
  hook: number
  swish: number
  /** Leans on whatever is on its left (-1) or on its right (1). */
  lean: number
  lids: number
  pupils: number
  ears: [number, number]
  flat: number
}

export function idleWill(): Will {
  return { posture: "stand", way: null, speed: 0, facing: null, look: null, reach: 0, tilt: 0, tail: 0.1, hook: 0.3, swish: 0.15, lean: 0, lids: 0.9, pupils: 0.4, ears: [0, 0], flat: 0 }
}

interface Shape {
  chest: number
  hip: number
  /** Distance on the ground between the chest and the hips. */
  length: number
  arch: number
  napeUp: number
  napeForward: number
  headUp: number
  headForward: number
  handForward: number
  handOut: number
  footForward: number
  footOut: number
  /** How flat the hind feet lie on the ground. */
  lay: number
  /** How much the tail wraps around the feet. */
  wrap: number
}

const SHAPES: Record<Posture, Shape> = {
  stand: { chest: 2.02, hip: 2.1, length: 1.95, arch: 0.07, napeUp: 0.4, napeForward: 0.48, headUp: 0.46, headForward: 0.46, handForward: 0.24, handOut: 0.27, footForward: 0.06, footOut: 0.29, lay: 0, wrap: 0 },
  sit: { chest: 1.88, hip: 0.6, length: 0.88, arch: 0.32, napeUp: 0.6, napeForward: 0.12, headUp: 0.54, headForward: 0.24, handForward: 0.32, handOut: 0.17, footForward: 0.68, footOut: 0.45, lay: 1, wrap: 1 },
  loaf: { chest: 0.62, hip: 0.62, length: 1.55, arch: 0.36, napeUp: 0.44, napeForward: 0.3, headUp: 0.42, headForward: 0.28, handForward: 0.08, handOut: 0.13, footForward: 0.62, footOut: 0.32, lay: 1, wrap: 1 },
  crouch: { chest: 1.45, hip: 1.86, length: 1.86, arch: 0.14, napeUp: 0.26, napeForward: 0.56, headUp: 0.2, headForward: 0.6, handForward: 0.4, handOut: 0.29, footForward: 0.16, footOut: 0.31, lay: 0.15, wrap: 0 },
}
const KEYS = Object.keys(SHAPES.stand) as (keyof Shape)[]

interface Foot {
  at: Vector3
  from: Vector3
  /** Progress of the step, or -1 while it carries weight. */
  step: number
  lasts: number
}

/** Order in which feet leave the ground when a cat walks: hind left, front left, hind right, front right. */
const PHASES = { front: [0.25, 0.75], hind: [0, 0.5] } as const
const DUTY = 0.64
const [UPPER_ARM, FOREARM, THIGH, SHANK, SOLE] = [0.86, 0.92, 0.92, 1.01, 0.58]
const SEGMENT = 0.41
/** Turns of the tail around a seated cat, segment by segment: along the flank, then over the front paws. */
const WRAP = [0.6, 1.25, 1.95, 2.6, 3, 3.45, 4.2]

export type Ground = (x: number, z: number) => number

const [up, spine, back, normal, pole, to, wish, aim] = [new Vector3(0, 1, 0), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()]
const [turn, euler] = [new Quaternion(), new Euler()]

/** Elbow or knee between two ends, on the side of `pole`. */
function bendLimb(root: Vector3, end: Vector3, first: number, second: number, towards: Vector3, joint: Vector3): void {
  to.copy(end).sub(root)
  const distance = Math.max(0.01, to.length())
  const stretch = Math.max(1, distance / (first + second) + 0.001)
  const [a, b] = [first * stretch, second * stretch]
  to.divideScalar(distance)
  const along = clamp((a * a - b * b + distance * distance) / (2 * distance), -a, a)
  const height = Math.sqrt(Math.max(0, a * a - along * along))
  normal.copy(towards).addScaledVector(to, -towards.dot(to)).normalize()
  joint.copy(root).addScaledVector(to, along).addScaledVector(normal, height)
}

const forwardOf = (angle: number, target = new Vector3()): Vector3 => target.set(Math.sin(angle), 0, Math.cos(angle))
const sideOf = (angle: number, target = new Vector3()): Vector3 => target.set(Math.cos(angle), 0, -Math.sin(angle))

interface Leap {
  time: number
  lasts: number
  front: Vector3
  rear: Vector3
  to: Vector3
  height: number
}

/** Between two paws, a difference this high is not a slope any more. */
const CLIFF = 1.7

export class CatRig {
  readonly joints: Joints = createJoints()
  readonly face: Face
  /** Ground under the chest and under the hips. */
  readonly front = new Vector3()
  readonly rear = new Vector3(0, 0, -1.9)
  heading = 0
  speed = 0
  private readonly shape: Shape = { ...SHAPES.stand }
  private readonly hands: Foot[]
  private readonly feet: Foot[]
  private phase = 0
  private time = 0
  private readonly headAt = new Vector3()
  private readonly headPull = new Vector3()
  private readonly gaze = new Quaternion()
  private readonly tailYaw = new Float32Array(TAIL)
  private readonly tailPitch = new Float32Array(TAIL)
  private tilt = 0
  private lean = 0
  private reach = 0
  private leap: Leap | null = null
  private readonly ground: Ground
  private heights = { front: 0, rear: 0 }
  /** A paw has just been put down. */
  onStep: (at: Vector3, heading: number) => void = () => {}

  constructor(ground: Ground) {
    this.ground = ground
    const foot = (): Foot => ({ at: new Vector3(), from: new Vector3(), step: -1, lasts: 0.3 })
    this.hands = [foot(), foot()]
    this.feet = [foot(), foot()]
    this.face = { lids: 0.9, pupils: 0.4, glance: new Vector2(), ears: [0, 0], flat: 0, sniff: 0 }
  }

  /** Puts the cat somewhere at once, already settled. */
  place(x: number, z: number, heading: number, posture: Posture): void {
    Object.assign(this.shape, SHAPES[posture])
    this.heading = heading
    this.speed = 0
    this.leap = null
    this.front.set(x, 0, z)
    this.rear.copy(this.front).addScaledVector(forwardOf(heading), -this.shape.length)
    this.heights = { front: this.ground(x, z), rear: this.footing(this.rear.x, this.rear.z) }
    for (const s of [0, 1]) {
      for (const [foot, isFront] of [[this.hands[s], true], [this.feet[s], false]] as const) {
        this.restOf(s, isFront, foot.at)
        foot.step = -1
      }
    }
    this.tailYaw.fill(heading + Math.PI)
    this.tailPitch.fill(0)
    this.headAt.set(0, 0, 0)
    this.gaze.setFromEuler(euler.set(0, heading, 0))
    for (let i = 0; i < 90; i++) this.update(1 / 30, { ...idleWill(), posture })
  }

  get isLeaping(): boolean {
    return this.leap !== null
  }

  /** Jumps down, or up, to a point of the ground straight ahead. */
  jump(x: number, z: number): void {
    const target = new Vector3(x, this.ground(x, z), z)
    const drop = Math.abs(target.y - this.heights.front)
    this.leap = { time: -0.42, lasts: 0.34 + Math.sqrt(drop) * 0.07, front: this.front.clone().setY(this.heights.front), rear: this.rear.clone().setY(this.heights.rear), to: target, height: 0.5 + Math.max(0, target.y - this.heights.front) * 0.4 }
  }

  /** The ground under a paw. Past the edge of a perch there is none: the paw stays on the edge. */
  private footing(x: number, z: number): number {
    const height = this.ground(x, z)
    if (this.leap && this.leap.time >= 0) return height
    const level = this.ground(this.front.x, this.front.z)
    return Math.abs(height - level) > CLIFF ? level : height
  }

  /** Where a foot would rest under the body as it is now. */
  private restOf(s: number, isFront: boolean, target: Vector3): Vector3 {
    const { shape, heading } = this
    const bodyWay = this.spineWay()
    const angle = isFront ? heading : bodyWay
    const side = s ? 1 : -1
    target.copy(isFront ? this.front : this.rear)
    target.addScaledVector(forwardOf(angle, aim), isFront ? shape.handForward : shape.footForward)
    target.addScaledVector(sideOf(angle, aim), side * (isFront ? shape.handOut : shape.footOut))
    return target.setY(this.footing(target.x, target.z))
  }

  private spineWay(): number {
    return Math.atan2(this.front.x - this.rear.x, this.front.z - this.rear.z)
  }

  update(dt: number, will: Will): void {
    if (dt <= 0) return
    this.time += dt
    const { shape, joints, front, rear } = this
    const cameFrom = this.headAt.lengthSq() ? joints.nape.clone() : null
    const isMoving = will.way !== null && !this.leap
    const goal = SHAPES[isMoving && will.posture !== "crouch" ? "stand" : will.posture]
    // Hips lead when sitting down, the chest leads when getting up.
    for (const key of KEYS) shape[key] += (goal[key] - shape[key]) * damping(key === "hip" || key === "length" ? 4.6 : key === "wrap" ? 1.8 : 3.9, dt)

    // Going somewhere
    let wanted = 0
    let turning = 0
    if (isMoving) {
      const [dx, dz] = [will.way!.x - front.x, will.way!.z - front.z]
      const distance = Math.hypot(dx, dz)
      const error = angleDelta(this.heading, Math.atan2(dx, dz))
      if (distance > 0.12) {
        wanted = will.speed * clamp(distance / 1.4, 0.25, 1) * clamp(1.25 - Math.abs(error) * 0.75, 0.12, 1)
        turning = clamp(error * 3.2, -2.4, 2.4) * smoothstep(0, 0.4, distance)
      }
    } else if (will.facing !== null && !this.leap) turning = clamp(angleDelta(this.heading, will.facing) * 3, -1.7, 1.7)
    const readiness = smoothstep(1.2, 1.8, shape.hip)
    this.speed += (wanted * readiness - this.speed) * damping(wanted > this.speed ? 3.2 : 6, dt)
    const before = this.heading
    this.heading += turning * dt * (isMoving ? readiness : 1)
    // A spine only bends so far.
    const bendMax = 0.95
    front.addScaledVector(forwardOf(this.heading, aim), this.speed * dt)

    if (this.leap) this.advanceLeap(dt)
    else {
      const rate = damping(14, dt)
      this.heights.front += (this.ground(front.x, front.z) - this.heights.front) * rate
      this.heights.rear += (this.footing(rear.x, rear.z) - this.heights.rear) * rate
    }

    back.copy(rear).sub(front).setY(0).normalize()
    if (back.lengthSq() < 0.5) forwardOf(this.heading, back).negate()
    let way = Math.atan2(-back.x, -back.z)
    const bend = angleDelta(way, this.heading)
    if (Math.abs(bend) > bendMax) way = this.heading - Math.sign(bend) * bendMax
    rear.copy(front).addScaledVector(forwardOf(way, aim), -shape.length)
    const curve = clamp(bend, -bendMax, bendMax)

    // Trunk
    const stride = 2.4 + this.speed * 0.36
    const isWalking = this.speed > 0.25
    if (isWalking) this.phase = (this.phase + (this.speed / stride) * dt) % 1
    const vigour = clamp(this.speed / 5, 0, 1)
    const beat = this.phase * TAU
    joints.breath = Math.sin(this.time * (1.9 + vigour * 2))
    this.lean += (will.lean - this.lean) * damping(5, dt)
    const push = this.lean * 0.16
    const [chestSide, hipSide] = [sideOf(this.heading, joints.chestSide), sideOf(way - curve * 0.35, joints.hipSide)]
    const crouch = this.leap ? smoothstep(-0.42, -0.05, this.leap.time) * (1 - smoothstep(-0.05, 0.08, this.leap.time)) : 0
    joints.chest.copy(front).setY(this.heights.front + shape.chest + joints.breath * 0.012 + Math.cos(beat * 2) * 0.035 * vigour - crouch * 0.75).addScaledVector(chestSide, push + Math.sin(beat) * 0.035 * vigour)
    joints.pelvis.copy(rear).setY(this.heights.rear + shape.hip + Math.cos(beat * 2 + 1.6) * 0.045 * vigour - crouch * 0.45).addScaledVector(hipSide, push * 1.2 + Math.sin(beat + 1.4) * 0.05 * vigour)
    spine.copy(joints.chest).sub(joints.pelvis)
    const spineLength = spine.length()
    spine.divideScalar(spineLength)
    normal.copy(up).addScaledVector(spine, -spine.y).normalize()
    joints.loin.copy(joints.pelvis).lerp(joints.chest, 0.47).addScaledVector(normal, shape.arch + Math.abs(this.lean) * 0.1 + joints.breath * 0.01).addScaledVector(chestSide, -curve * 0.2 + push * 0.6)

    this.stepFeet(dt, isWalking, stride, way)
    this.bendLegs(way, vigour)
    this.moveHead(dt, will, angleDelta(before, this.heading), cameFrom)
    this.moveTail(dt, will, way - curve * 0.6)

    const { face } = this
    const quick = damping(16, dt)
    face.lids += (will.lids - face.lids) * damping(will.lids < 0.3 ? 5 : 9, dt)
    face.pupils += (will.pupils - face.pupils) * damping(4, dt)
    face.flat += (will.flat - face.flat) * quick
    for (const s of [0, 1]) face.ears[s] += (will.ears[s] - face.ears[s]) * quick
  }

  private advanceLeap(dt: number): void {
    const leap = this.leap!
    leap.time += dt
    if (leap.time < 0) return
    const fly = (from: Vector3, end: Vector3, delay: number, ground: Vector3): number => {
      const u = clamp((leap.time - delay) / leap.lasts, 0, 1)
      ground.set(lerp(from.x, end.x, u), 0, lerp(from.z, end.z, u))
      return lerp(from.y, end.y, u * u * 0.65 + u * 0.35) + Math.sin(u * Math.PI) * leap.height * (1 - u * 0.4)
    }
    this.heights.front = fly(leap.front, leap.to, 0, this.front)
    aim.copy(leap.to).addScaledVector(forwardOf(this.heading, wish), -this.shape.length)
    aim.y = this.ground(aim.x, aim.z)
    this.heights.rear = fly(leap.rear, aim.clone(), 0.14, this.rear)
    if (leap.time < leap.lasts + 0.14) return
    this.leap = null
    for (const { at } of [...this.hands, ...this.feet]) this.onStep(at, this.heading)
  }

  private stepFeet(dt: number, isWalking: boolean, stride: number, way: number): void {
    const cycle = stride / Math.max(0.4, this.speed)
    const everyFoot = [...this.hands, ...this.feet]
    const isAnyUp = everyFoot.some(({ step }) => step >= 0)
    for (const isFront of [true, false]) {
      const feet = isFront ? this.hands : this.feet
      for (const s of [0, 1]) {
        const foot = feet[s]
        this.restOf(s, isFront, wish)
        if (this.leap && this.leap.time > 0) {
          // In the air: hands reach for the ground, feet follow.
          const height = isFront ? this.heights.front : this.heights.rear
          const u = this.leap.time / this.leap.lasts
          wish.addScaledVector(forwardOf(this.heading, aim), isFront ? 0.5 * (1 - u) : -0.8 * (1 - u))
          wish.y = Math.max(wish.y, height + (isFront ? 0.1 : 0.35))
          foot.at.lerp(wish, damping(22, dt))
          foot.step = -1
          continue
        }
        if (isWalking) wish.addScaledVector(forwardOf(isFront ? this.heading : way, aim), this.speed * cycle * DUTY * 0.5)
        const local = (this.phase + PHASES[isFront ? "front" : "hind"][s]) % 1
        const gap = Math.hypot(foot.at.x - wish.x, foot.at.z - wish.z)
        if (foot.step < 0) {
          const mustStep = isWalking ? local >= DUTY && gap > 0.12 : gap > (isAnyUp ? 0.95 : 0.24)
          if (mustStep) {
            foot.step = 0
            foot.from.copy(foot.at)
            foot.lasts = isWalking ? cycle * (1 - DUTY) : 0.24 + gap * 0.05
          } else foot.at.y = this.footing(foot.at.x, foot.at.z)
        }
        if (foot.step >= 0) {
          foot.step = Math.min(1, foot.step + dt / foot.lasts)
          const u = foot.step
          const ease = u * u * (3 - 2 * u)
          foot.at.lerpVectors(foot.from, wish, ease)
          foot.at.y = lerp(foot.from.y, wish.y, ease) + Math.sin(u * Math.PI) * (isWalking ? 0.3 : 0.16) * (isFront ? 1.15 : 0.9)
          if (u >= 1) {
            foot.step = -1
            this.onStep(foot.at, isFront ? this.heading : way)
          }
        }
      }
    }
  }

  private bendLegs(way: number, vigour: number): void {
    const { joints, shape, heading } = this
    const [ahead, rearAhead] = [forwardOf(heading), forwardOf(way)]
    for (const s of [0, 1]) {
      const side = s ? 1 : -1
      const [hand, foot] = [this.hands[s], this.feet[s]]
      const swing = hand.step >= 0 ? Math.sin(hand.step * Math.PI) : 0
      const fore = clamp(aim.copy(hand.at).sub(this.front).dot(ahead) - shape.handForward, -1.4, 1.4)
      joints.hand[s].copy(hand.at)
      joints.hand[s].y += 0.13
      // The wrist folds as soon as the paw leaves the ground.
      joints.wrist[s].copy(joints.hand[s]).addScaledVector(ahead, lerp(-0.24, 0.1, swing)).setY(joints.hand[s].y + lerp(0.17, 0.24, swing))
      joints.shoulder[s].copy(joints.chest).addScaledVector(joints.chestSide, side * 0.27).addScaledVector(ahead, 0.08 + fore * 0.16)
      joints.shoulder[s].y += (1 - Math.abs(fore)) * 0.05 * vigour - swing * 0.05 - shape.lay * 0.02
      pole.copy(ahead).multiplyScalar(-1).addScaledVector(joints.chestSide, side * 0.22)
      bendLimb(joints.shoulder[s], joints.wrist[s], UPPER_ARM, FOREARM, pole, joints.elbow[s])

      const lift = foot.step >= 0 ? Math.sin(foot.step * Math.PI) : 0
      joints.foot[s].copy(foot.at)
      joints.foot[s].y += 0.12
      joints.heel[s].copy(joints.foot[s]).addScaledVector(rearAhead, -0.3).setY(joints.foot[s].y + 0.03 + lift * 0.06)
      const trailing = clamp(-(aim.copy(foot.at).sub(this.rear).dot(rearAhead) - shape.footForward), -1, 1.3)
      const steep = lerp(1.3 - Math.max(0, trailing) * 0.42 - lift * 0.35, 0.1, shape.lay)
      joints.hock[s].copy(joints.heel[s]).addScaledVector(rearAhead, -Math.cos(steep) * SOLE)
      joints.hock[s].y += Math.sin(steep) * SOLE
      joints.hip[s].copy(joints.pelvis).addScaledVector(joints.hipSide, side * 0.25).addScaledVector(rearAhead, shape.lay * 0.12)
      joints.hip[s].y -= 0.08
      pole.copy(rearAhead).addScaledVector(joints.hipSide, side * (0.22 + shape.lay * 0.2)).addScaledVector(up, shape.lay * 0.75)
      bendLimb(joints.hip[s], joints.hock[s], THIGH, SHANK, pole, joints.knee[s])
    }
  }

  private moveHead(dt: number, will: Will, turned: number, cameFrom: Vector3 | null): void {
    const { joints, shape, heading } = this
    const ahead = forwardOf(heading)
    this.reach += (will.reach - this.reach) * damping(3.4, dt)
    this.tilt += (will.tilt - this.tilt) * damping(5, dt)
    joints.nape.copy(joints.chest).addScaledVector(ahead, shape.napeForward + this.reach * 0.1).addScaledVector(joints.chestSide, this.lean * 0.04)
    joints.nape.y += shape.napeUp - this.reach * 0.12
    // The neck carries it along; only the rest is left to inertia.
    if (cameFrom) this.headAt.add(aim.copy(joints.nape).sub(cameFrom).multiplyScalar(0.94))
    wish.copy(joints.nape).addScaledVector(ahead, shape.headForward).addScaledVector(up, shape.headUp)
    if (will.look && this.reach > 0.01) {
      // The nose, not the middle of the skull, goes to meet things.
      to.copy(will.look).sub(joints.nape)
      const distance = Math.max(0.001, to.length())
      aim.copy(joints.nape).addScaledVector(to.divideScalar(distance), clamp(distance - 0.6, 0.42, 0.98))
      wish.lerp(aim, this.reach)
    }
    if (this.headAt.lengthSq() === 0) this.headAt.copy(wish)
    // A head has weight: it arrives a little after the rest, and settles.
    this.headPull.addScaledVector(aim.copy(wish).sub(this.headAt), 95 * dt).multiplyScalar(Math.exp(-17 * dt))
    this.headAt.addScaledVector(this.headPull, dt)
    aim.copy(this.headAt).sub(joints.nape)
    this.headAt.copy(joints.nape).addScaledVector(aim, clamp(aim.length(), 0.4, 1.02) / Math.max(0.01, aim.length()))
    joints.head.copy(this.headAt)

    let [yaw, pitch] = [0, -0.08]
    if (will.look) {
      to.copy(will.look).sub(joints.head)
      yaw = angleDelta(heading, Math.atan2(to.x, to.z))
      pitch = Math.atan2(to.y, Math.hypot(to.x, to.z))
      // What is behind is only watched from the corner of the eye.
      yaw = Math.abs(yaw) > 2.5 ? Math.sign(yaw) * 1.1 : clamp(yaw, -1.5, 1.5)
      pitch = clamp(pitch, -1.05, 0.8)
    }
    turn.setFromEuler(euler.set(-pitch, heading + yaw, this.tilt, "YXZ"))
    this.gaze.premultiply(new Quaternion().setFromAxisAngle(up, turned)).slerp(turn, damping(7.5, dt))
    joints.gaze.copy(this.gaze)
  }

  private moveTail(dt: number, will: Will, way: number): void {
    const { joints, shape } = this
    joints.tail[0].copy(joints.pelvis).addScaledVector(forwardOf(way, aim), -0.34)
    joints.tail[0].y += lerp(0.12, -0.18, shape.wrap)
    const lift = clamp(will.tail, 0, 1)
    for (let i = 0; i < TAIL; i++) {
      const u = i / (TAIL - 1)
      const hanging = -0.95 + u * u * 1.75
      const raised = 1.42 - u * u * will.hook * 1.9
      // Seated, it goes around the feet.
      const pitch = lerp(lerp(hanging, raised, lift), i ? 0 : -0.5, shape.wrap * (1 - lift))
      const wave = Math.sin(this.time * (1.1 + will.swish * 3.4) - i * 0.6) * (0.08 + will.swish * 0.5) * (0.25 + u) * (1 - shape.wrap * 0.8)
      const flick = Math.sin(this.time * 0.9) * shape.wrap * (u > 0.75 ? will.swish * 0.8 : 0)
      const rate = damping(9 - u * 4.5, dt)
      this.tailYaw[i] += angleDelta(this.tailYaw[i], way + Math.PI + wave + flick + shape.wrap * WRAP[i]) * rate
      this.tailPitch[i] += (pitch - this.tailPitch[i]) * rate
      const [turned, raise] = [this.tailYaw[i], this.tailPitch[i]]
      const next = joints.tail[i + 1].copy(joints.tail[i])
      next.x += Math.sin(turned) * Math.cos(raise) * SEGMENT
      next.y += Math.sin(raise) * SEGMENT
      next.z += Math.cos(turned) * Math.cos(raise) * SEGMENT
      next.y = Math.max(next.y, this.ground(next.x, next.z) + 0.13)
    }
  }
}
