import * as THREE from "three"
import { clamp, damping, lerp, smoothstep } from "../../shared/math.ts"
import type { Spot, World } from "./kit.ts"
import type { Door, Name, PlaceId } from "./places.ts"

export interface Pose {
  position: THREE.Vector3
  target: THREE.Vector3
  fov: number
}

export interface Step {
  id: PlaceId
  /** What it was entered through. */
  through: Name | null
}

/** How much bigger the bulb is once inside. */
export const BULB_SCALE = 5 / 0.225

/** How fast one comes closer. */
const EASE = 2.4

const UP = new THREE.Vector3(0, 1, 0)

/** Seconds from one spot to another. */
const STEP = 2.1

/**
 * Where one stands in the places entered so far. `depth` is 0 in the room, 1 inside something of the room, 2 inside something of that.
 * In between, one is on the way: up to the half, still outside; from there on, already inside.
 */

export class Journey {
  way: Step[] = [{ id: "room", through: null }]
  depth = 0
  goal = 0
  /** Moved by the wheel or by two fingers. */
  isByHand = false
  /** Where the last move by hand started from. */
  private start = 0
  readonly look = { x: 0, y: 0, goalX: 0, goalY: 0 }
  readonly pointer = { x: 0, y: 0 }
  /** How close one has come, in the places where one can: from 0 to 1. */
  closeness = 0
  closenessGoal = 0
  private closenessSpeed = 0
  private restTime = 0
  /** What one is looking at from close up, place by place. */
  private readonly spots = new Map<PlaceId, string>()
  /** The last step from one spot to another, and how much of it has been made. */
  private step: { id: PlaceId; from: Pose; amount: number } | null = null
  /** How much closer the wheel has gone, from 0 to 1. Below, one is about to leave. */
  private lean = 0
  private leanGoal = 0
  private readonly pose: Pose = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40 }
  private readonly worldOf: (id: PlaceId) => World | undefined
  private readonly size: { width: number; height: number }
  private readonly passage: number
  private readonly isStill: boolean

  constructor(worldOf: (id: PlaceId) => World | undefined, size: { width: number; height: number }, isStill: boolean) {
    this.worldOf = worldOf
    this.size = size
    this.isStill = isStill
    this.passage = isStill ? 0.8 : 3.4
  }

  get level(): number {
    return Math.round(this.depth)
  }
  get id(): PlaceId {
    return this.way[this.level].id
  }
  get world(): World {
    return this.worldOf(this.id)!
  }
  get isSettled(): boolean {
    return this.depth === this.goal && Number.isInteger(this.depth)
  }
  get isTravelling(): boolean {
    return Math.abs(this.depth - this.level) > 0.03
  }
  /** What is being gone through, and how far. */
  get passing(): { step: Step; amount: number } | null {
    const outer = Math.floor(this.depth)
    return this.depth === outer ? null : { step: this.way[outer + 1], amount: this.depth - outer }
  }
  private get aspect(): number {
    return this.size.width / this.size.height
  }

  enter(name: Name): void {
    if (!this.isSettled || !name.door) return
    this.open(name)
    this.goal = this.depth + 1
    this.isByHand = false
  }

  open(name: Name): void {
    this.way = [...this.way.slice(0, this.level + 1), { id: name.door!.to, through: name }]
  }

  leaveTo(level: number): void {
    this.goal = clamp(level, 0, this.way.length - 1)
    this.isByHand = false
  }

  /** Moves by hand, as far as the next place or the previous one. */
  push(amount: number): void {
    if (Number.isInteger(this.depth)) this.start = this.depth
    const [low, high] = [Math.max(0, Math.ceil(this.depth) - 1), Math.min(this.way.length - 1, Math.floor(this.depth) + 1)]
    this.goal = clamp((this.isByHand ? this.goal : this.depth) + amount, low, high)
    this.isByHand = true
    this.restTime = 0
  }

  spotIn = (id: PlaceId): string | null => this.spots.get(id) ?? null
  get spot(): string | null {
    return this.spotIn(this.id)
  }

  /** Goes to stand in a spot, or back to where one sees the whole place. With a cut, one is already there. */
  stand(spot: string | null, isCut = false): void {
    if (spot === this.spot || (spot && !this.world.view.spots.has(spot))) return
    this.step = this.isStill || isCut ? null : { id: this.id, from: this.viewOf(this.id), amount: 0 }
    this.lean = this.leanGoal = 0
    if (spot) this.spots.set(this.id, spot)
    else this.spots.delete(this.id)
    Object.assign(this.look, { goalX: 0, goalY: 0 })
  }

  /** Forgets where one stood in the places that are left behind. */
  forget(): void {
    const kept = new Set(this.way.slice(0, this.level + 1).map(({ id }) => id))
    for (const id of this.spots.keys()) if (!kept.has(id)) this.spots.delete(id)
  }

  /** Back to where one sees the whole place. */
  stepBack(): void {
    this.closeness = this.closenessGoal = this.closenessSpeed = 0
  }

  /** Whether one has come closer than where one first stood. */
  get isClose(): boolean {
    return this.spot ? this.leanGoal > 0.12 : this.closenessGoal > 0
  }

  /**
   * Comes closer, or steps back. Returns whether there was still some way to go. A movement that starts from
   * close up (`isHeld`) stops where one first stood: leaving it takes another one.
   */
  come(amount: number, isHeld = false): boolean {
    if (this.spot) {
      this.leanGoal = clamp(this.leanGoal + amount * 2.4, isHeld ? 0 : -1, 1)
      if (this.leanGoal < -0.3) this.stand(null)
      return true
    }
    // On the way back from a spot, one does not leave the place yet.
    if (amount < 0 && this.step) return true
    if (!this.world.view.closer || (amount < 0 && this.closenessGoal <= 0)) return false
    this.closenessGoal = clamp(this.closenessGoal + amount, 0, 1)
    return true
  }

  advance(dt: number, isReady: (id: PlaceId) => boolean): void {
    const before = this.depth
    if (this.step && (this.step.amount += dt / STEP) >= 1) this.step = null
    // Whoever leans back without leaving comes back.
    if (this.leanGoal < 0) this.leanGoal *= 1 - damping(1.5, dt)
    this.lean += (this.leanGoal - this.lean) * damping(this.isStill ? 20 : 5, dt)
    if (this.isStill) this.closeness = this.closenessGoal
    // It starts as softly as it ends.
    else {
      this.closenessSpeed += (EASE * EASE * (this.closenessGoal - this.closeness) - 2 * EASE * this.closenessSpeed) * dt
      this.closeness = clamp(this.closeness + this.closenessSpeed * dt, 0, 1)
    }
    if (this.isByHand) {
      this.restTime += dt
      this.depth += (this.goal - this.depth) * damping(9, dt)
      if (Math.abs(this.goal - this.depth) < 0.002) this.depth = this.goal
      // Letting go on the way finishes the journey, on the side one was heading to.
      if (this.restTime > 0.7) {
        const outer = Math.floor(this.depth)
        this.goal = Number.isInteger(this.depth) ? this.depth : this.depth - outer > (this.start <= outer ? 0.16 : 0.84) ? outer + 1 : outer
        this.isByHand = false
      }
    } else if (this.depth !== this.goal) {
      const along = this.depth - Math.floor(this.depth)
      // Several places at once go faster.
      const hurry = Math.max(1, Math.abs(this.goal - this.depth) * 0.8)
      const step = (dt / this.passage) * hurry * (0.35 + 1.3 * Math.sin(Math.PI * clamp(along, 0.02, 0.98)) ** 0.7)
      this.depth = this.goal > this.depth ? Math.min(this.goal, this.depth + step) : Math.max(this.goal, this.depth - step)
    }
    // Nobody goes into a place that is not there yet: they wait at the door.
    const outer = Math.floor(before)
    const next = this.way[outer + 1]
    if (next && !isReady(next.id) && this.depth > outer + 0.44) this.depth = outer + 0.44
    const previous = this.way[Math.ceil(before) - 1]
    if (previous && !isReady(previous.id) && this.depth < Math.ceil(before) - 0.4) this.depth = Math.ceil(before) - 0.4
  }

  /** A place is composed for a wide window. A tall one stands further back. */
  viewOf(id: PlaceId): Pose {
    const spot = this.spots.get(id)
    const goal = spot ? this.spotView(this.worldOf(id)!.view.spots.get(spot)!) : this.wholeView(id)
    if (this.step?.id !== id) return goal
    return this.between(this.step.from, goal, smoothstep(0, 1, this.step.amount))
  }

  private spotView({ position, target, fov, wide = 1.3, closest = 0.5, detail = target }: Spot): Pose {
    const back = Math.max(1, wide / this.aspect) * Math.exp(Math.log(closest) * this.lean)
    const goal = target.clone().lerp(detail, Math.max(0, this.lean))
    return { position: goal.clone().add(position.clone().sub(target).multiplyScalar(back)), target: goal, fov }
  }

  private wholeView(id: PlaceId): Pose {
    const { position, target, fov, wide, tall, isInside, closer } = this.worldOf(id)!.view
    if (isInside) return { position: position.clone(), target: target.clone(), fov: this.aspect < 1 ? Math.min(80, fov * 1.35) : fov }
    const back = Math.max(1, (this.aspect < 1 ? tall : wide) / this.aspect)
    const stand = (pose: Pose): Pose => ({ position: pose.target.clone().add(pose.position.clone().sub(pose.target).multiplyScalar(back)), target: pose.target.clone(), fov: pose.fov })
    if (!closer || !this.closeness) return stand({ position, target, fov })
    const poses = [{ position, target, fov, reached: 0 }, ...closer]
    const next = Math.max(1, poses.findIndex(({ reached }) => reached >= this.closeness))
    const [before, after] = [poses[next - 1], poses[next]]
    return this.between(stand(before), stand(after), clamp((this.closeness - before.reached) / (after.reached - before.reached), 0, 1))
  }

  /** Distances are divided, not subtracted: the last steps are as smooth as the first ones. */
  private between(from: Pose, to: Pose, amount: number): Pose {
    const [start, end] = [from.position.clone().sub(from.target), to.position.clone().sub(to.target)]
    const distance = Math.exp(lerp(Math.log(start.length()), Math.log(end.length()), amount))
    const isCloser = end.length() < start.length()
    const goal = from.target.clone().lerp(to.target, isCloser ? 1 - (1 - amount) ** 2 : amount * amount)
    return { position: start.normalize().lerp(end.normalize(), amount).normalize().multiplyScalar(distance).add(goal), target: goal, fov: lerp(from.fov, to.fov, amount) }
  }

  /** The last place to stand on the outside. */
  gateOf(outer: PlaceId, name: Name): { centre: THREE.Vector3; position: THREE.Vector3 } {
    const { at = [0, 0, 0], away = [0, 0, 1], kind, size = [1, 1], near = 0.12 } = name.door as Door
    const { group } = this.worldOf(outer)!.things.get(name.key)!
    group.updateWorldMatrix(true, false)
    const centre = new THREE.Vector3(...at).applyMatrix4(group.matrixWorld)
    const way = new THREE.Vector3(...away).transformDirection(group.matrixWorld)
    if (kind === "glass") return { centre, position: centre.clone().add(new THREE.Vector3(-0.02, 0, 0.262)) }
    if (kind === "dark") return { centre, position: centre.clone().addScaledVector(way, near) }
    // As close as it takes for the picture to fill the window, which is a little off centre.
    const half = Math.tan(THREE.MathUtils.degToRad(this.viewOf(outer).fov / 2))
    return { centre, position: centre.clone().addScaledVector(way, Math.min(size[1] / (2.28 * half), size[0] / (2 * this.aspect * half)) * 0.98) }
  }

  /** Where one stands just after going through. */
  entryOf(inner: PlaceId, outer: PlaceId, name: Name): Pose {
    const { fov } = this.viewOf(outer)
    if (name.door!.kind === "glass") {
      const gate = this.gateOf(outer, name)
      return { position: gate.position.sub(gate.centre).multiplyScalar(BULB_SCALE), target: new THREE.Vector3(), fov }
    }
    const { entry } = this.worldOf(inner)!.view
    if (entry) return { position: entry.position.clone(), target: entry.target.clone(), fov }
    const { position, target } = this.viewOf(inner)
    return { position: position.clone().add(position.clone().sub(target).multiplyScalar(0.55)), target, fov }
  }

  /** The camera that takes the picture shown by a door. */
  frame(outer: PlaceId, name: Name, camera: THREE.PerspectiveCamera): void {
    const gate = this.gateOf(outer, name)
    const { position, target } = this.entryOf(name.door!.to, outer, name)
    const [width, height] = name.door!.size!
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / 2 / gate.position.distanceTo(gate.centre)))
    camera.aspect = width / height
    camera.position.copy(position)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
  }

  /** Approaching something at a steady speed means dividing the distance, not subtracting from it. */
  private approach(from: Pose, centre: THREE.Vector3, to: THREE.Vector3, amount: number): void {
    const [start, end] = [from.position.clone().sub(centre), to.clone().sub(centre)]
    const distance = Math.exp(lerp(Math.log(start.length()), Math.log(end.length()), amount))
    const way = start.normalize().lerp(end.normalize(), smoothstep(0, 0.9, amount)).normalize()
    this.pose.position.copy(centre).addScaledVector(way, distance)
    this.pose.target.lerpVectors(from.target, centre, smoothstep(0, 0.45, amount))
    this.pose.fov = from.fov
  }

  place(camera: THREE.PerspectiveCamera, time: number, dt: number): void {
    const { pose, look, pointer } = this
    look.x += (look.goalX - look.x) * damping(this.isStill ? 20 : 1.8, dt)
    look.y += (look.goalY - look.y) * damping(this.isStill ? 20 : 1.8, dt)
    const outer = Math.floor(this.depth)
    const along = this.depth - outer
    if (!along) Object.assign(pose, this.viewOf(this.way[outer].id))
    else {
      const { id, through } = this.way[outer + 1]
      const from = this.way[outer].id
      if (along < 0.5) {
        const gate = this.gateOf(from, through!)
        this.approach(this.viewOf(from), gate.centre, gate.position, along * 2)
      } else {
        const amount = smoothstep(0, 1, (along - 0.5) * 2)
        const [entry, view] = [this.entryOf(id, from, through!), this.viewOf(id)]
        pose.position.lerpVectors(entry.position, view.position, amount)
        pose.target.lerpVectors(entry.target, view.target, amount)
        pose.fov = lerp(entry.fov, view.fov, amount)
      }
    }
    // Nobody stands perfectly still.
    const free = 1 - smoothstep(0, 0.35, Math.min(along, 1 - along) * 2)
    const drift = this.isStill ? 0 : 1
    const { sway, isInside, closer, floor } = this.world.view
    const angleX = (look.x + drift * (Math.sin(time * 0.17) * 0.022 + pointer.x * 0.05) * sway) * free
    const angleY = (look.y + drift * (Math.sin(time * 0.23) * 0.01 - pointer.y * 0.025) * sway) * free
    const reach = pose.position.distanceTo(pose.target)
    if (isInside) {
      const gaze = pose.target.clone().sub(pose.position).applyAxisAngle(UP, -angleX * 1.6)
      gaze.y += angleY * 1.25 * reach
      pose.position.applyAxisAngle(UP, -angleX * 0.7)
      pose.target.copy(pose.position).add(gaze)
    } else if (closer) {
      const arm = pose.position.clone().sub(pose.target).applyAxisAngle(UP, -angleX * 2.4)
      const side = new THREE.Vector3().crossVectors(UP, arm).normalize()
      const rise = Math.asin(clamp(arm.y / reach, -1, 1))
      arm.applyAxisAngle(side, -(clamp(rise + angleY * 1.6, -0.35, 1.35) - rise))
      pose.position.copy(pose.target).add(arm)
    } else {
      const side = pose.target.clone().sub(pose.position).cross(UP).normalize()
      pose.position.addScaledVector(side, Math.sin(angleX) * reach * 0.32)
      pose.target.addScaledVector(side, Math.sin(angleX) * reach * (this.aspect < 1 ? 0.7 : 0.2))
      pose.position.y += angleY * reach * 0.3
    }
    if (floor) pose.position.y = Math.max(pose.position.y, floor(pose.position.x, pose.position.z) + 0.3)
    camera.position.copy(pose.position)
    camera.lookAt(pose.target)
    camera.fov = pose.fov
  }

  /** Turns towards something that has just been named. */
  face(at: THREE.Vector3): void {
    const { position, target } = this.viewOf(this.id)
    const [ahead, wish] = [target.sub(position), at.clone().sub(position)]
    const turn = Math.atan2(wish.x, -wish.z) - Math.atan2(ahead.x, -ahead.z)
    const { isInside } = this.world.view
    const limit = isInside ? 1.3 : 0.5
    this.look.goalX = clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * (isInside ? 0.42 : this.aspect < 1 ? 1.25 : 0.3), -limit, limit)
  }
}
