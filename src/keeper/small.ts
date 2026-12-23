import * as THREE from "three"
import type { Drawer } from "../hub/cabinet.ts"
import { keeper } from "../shared/keeper.ts"
import { reducedMotion } from "../shared/loop.ts"
import { angleDelta, clamp, damping, TAU } from "../shared/math.ts"
import { type Back, DoorParts } from "./back.ts"

/** The big one is heavy: it follows a little, then no more. */
const FOLLOWS = 0.13
const LIMIT = 0.3

/** The furniture inside the furniture. Whatever happens to the big one happens to it, and it can be turned round. */
export class Small {
  readonly parts: DoorParts
  private readonly root: THREE.Object3D
  private readonly drawers: THREE.Object3D[]
  private readonly things: THREE.Object3D[]
  private readonly lantern: THREE.Object3D
  /** From its front, in radians, as far as the hand has taken it. */
  yaw = 0
  private shown = 0
  private spin = 0
  private tremor = 0
  isHeld = false
  door = 0

  constructor(root: THREE.Object3D, back: Back) {
    this.root = root
    this.drawers = root.children.filter(({ name }) => name === "drawer")
    root.add(back.group.clone(true))
    this.parts = new DoorParts(root)
    this.lantern = root.getObjectByName("lantern")!
    this.things = []
    root.traverse((object) => object.name.startsWith("thing-") && this.things.push(object))
    this.refresh()
  }

  refresh(): void {
    const { found, since } = keeper.read()
    for (const thing of this.things) thing.visible = found.some((stop) => thing.name === `thing-${stop}`)
    this.lantern.visible = found.includes("ecran-moteur") && !since
  }

  /** What is under a ray: one of its drawers, by its rank, or its little door. */
  pick(raycaster: THREE.Raycaster): number | "door" | "body" | null {
    const hit = raycaster.intersectObject(this.root, true)[0]
    if (!hit) return null
    for (let object: THREE.Object3D | null = hit.object; object && object !== this.root; object = object.parent) {
      if (object.name === "drawer") return this.drawers.indexOf(object)
      if (object.name === "leaf" || object.name === "doorway") return "door"
    }
    return "body"
  }

  tremble(): void {
    this.tremor = 1
  }

  push(angle: number): void {
    this.yaw += angle
    this.spin = angle * 40
  }

  /** Signed angle from its front. */
  get turned(): number {
    return angleDelta(0, this.yaw)
  }

  /** How far the big one lets itself be taken. */
  get pull(): number {
    return clamp(this.turned * FOLLOWS, -LIMIT, LIMIT)
  }

  rest(): void {
    this.yaw = Math.round(this.yaw / TAU) * TAU
    this.spin = 0
  }

  update(dt: number, time: number, drawers: readonly Drawer[], isUnlocked: boolean): void {
    drawers.forEach((drawer, i) => (this.drawers[i].position.z = drawer.group.position.z))
    if (!this.isHeld) {
      this.yaw += this.spin * dt
      this.spin *= 1 - damping(3.4, dt)
    }
    this.shown += (this.yaw - this.shown) * (reducedMotion ? 1 : damping(14, dt))
    const sway = reducedMotion || this.isHeld ? 0 : Math.sin(time * 0.7) * 0.05
    this.root.rotation.y = this.shown + sway
    this.tremor *= 1 - damping(1.8, dt)
    const { tune, other } = keeper.read()
    const shake = (i: number): number => (tune.length ? 1 : reducedMotion ? 0 : this.tremor * 0.22 * Math.abs(Math.sin(time * 41 + i * 1.7)))
    this.parts.pose({ bolts: [0, 1, 2, 3, 4].map(shake), lock: other ? 1 : 0, door: Math.max(this.door, isUnlocked ? 0.1 + (reducedMotion ? 0 : Math.sin(time * 1.3) * 0.02) : 0) })
  }
}
