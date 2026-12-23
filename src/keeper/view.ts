import * as THREE from "three"
import type { Drawer } from "../hub/cabinet.ts"
import { createGlowTexture } from "../hub/textures.ts"
import { keeper } from "../shared/keeper.ts"
import { reducedMotion } from "../shared/loop.ts"
import { TAU } from "../shared/math.ts"
import type { Act, View } from "./act.ts"
import { Back, DoorParts } from "./back.ts"
import { Clouds } from "./cloud.ts"
import { Finale, type Shot } from "./finale.ts"
import { NOTES } from "./notes.ts"
import { Small } from "./small.ts"

/** The furniture of the front page, as far as it is lent to this half of the story. */
export interface Furniture {
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly canvas: HTMLCanvasElement
  readonly rig: THREE.Group
  readonly body: THREE.Object3D
  readonly small: THREE.Object3D
  readonly drawers: readonly Drawer[]
  /** The lights of the front, that can be dimmed. */
  readonly lights: readonly THREE.Light[]
  /** How the furniture stands when nobody turns it. */
  readonly homeYaw: number
  /** Where the front page is looked at from. */
  home(): Shot
  isOpen(kind: Drawer["spec"]["kind"]): boolean
  close(): void
}

/** The same, with what only the finale needs. */
export interface Instrument extends Furniture {
  knock(key: string): void
}

export const keyOf = ({ spec }: Drawer): string => spec.experience?.id ?? spec.kind
/** Others of the cabinet who come around the lamp. More would hide it. */
const MOST_COMPANY = 14

export class FurnitureView implements View {
  readonly small: Small
  private readonly furniture: Furniture
  private readonly act: Act
  private readonly clouds = new Clouds()
  private readonly back: Back
  private readonly finale: Finale
  private readonly labs: Drawer
  private readonly moths: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private company = 0
  private grip: { x: number; moved: number } | null = null

  constructor(furniture: Furniture, act: Act) {
    this.furniture = furniture
    this.act = act
    const glow = createGlowTexture([
      [0, "rgba(255,226,170,1)"],
      [0.08, "rgba(255,196,112,0.62)"],
      [0.3, "rgba(255,150,60,0.17)"],
      [1, "rgba(255,120,40,0)"],
    ])
    // Seen from afar, only the middle of it is left.
    const spark = createGlowTexture([
      [0, "rgba(255,246,222,1)"],
      [0.26, "rgba(255,214,140,0.95)"],
      [0.5, "rgba(255,160,70,0.28)"],
      [1, "rgba(255,120,40,0)"],
    ])
    this.back = new Back(glow, keeper.read().since)
    this.labs = furniture.drawers.find(({ spec }) => spec.kind === "recursive")!
    this.small = new Small(furniture.small, this.back)
    furniture.body.add(this.back.group)
    furniture.rig.add(this.clouds.group)
    this.moths = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(MOST_COMPANY * 3), 3)), new THREE.PointsMaterial({ map: spark, color: "#ffe2ad", size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
    this.moths.frustumCulled = false
    this.finale = new Finale({ ...furniture, knock: (key) => this.knock(key) }, this.back, new DoorParts(this.back.group), this.small, () => act.comeBack())
    this.finale.hook.add(this.moths)
    act.view = this
    this.refresh()
  }

  /** People who are here at the same time: each of them is a glow around the lamp. */
  gather(others: number): void {
    this.company = Math.min(MOST_COMPANY, Math.max(0, others))
  }

  get isTelling(): boolean {
    return this.finale.isOn
  }

  /** What is added to the way the furniture stands. */
  get yaw(): number {
    return this.finale.isOn ? this.finale.yaw : this.small.pull
  }

  /** How far a drawer stays open when nobody touches it. */
  restOf(drawer: Drawer): number {
    return drawer === this.labs && this.act.isUnlocked && !this.act.isKeeper && !this.finale.isOn ? 0.15 : 0
  }

  sound(key: string): void {
    const drawer = this.furniture.drawers.find((entry) => keyOf(entry) === key)
    if (!drawer) return
    const { center, width, height } = drawer
    this.small.tremble()
    this.clouds.isShaded = !this.finale.isOn
    const { figure } = NOTES[key]
    if (drawer === this.labs || this.furniture.isOpen("recursive")) {
      // Seen from close up: next to the small one, or over it when there is no room.
      const isBeside = innerWidth > 960
      const at = this.labs.center.clone().add(isBeside ? new THREE.Vector3(0.32, 0.5, 0.62) : new THREE.Vector3(0, 0.76, 0.6))
      return this.clouds.draw(at, figure, isBeside ? 0.17 : 0.165, width, height)
    }
    this.clouds.draw(new THREE.Vector3(center.x, center.y + height / 2 + 0.36, center.z + 1.2), figure, 0.98, width, height)
  }

  knock(key: string): void {
    const drawer = this.furniture.drawers.find((entry) => keyOf(entry) === key)
    if (drawer) drawer.velocity += 5.5
    this.sound(key)
  }

  turn(yaw: number): void {
    this.small.yaw = yaw
  }

  refresh(): void {
    this.small.refresh()
    this.back.furnish(keeper.read().found)
  }

  goBehind(): void {
    this.clouds.clear()
    this.finale.start()
  }

  // The hand

  /** The small one is taken by the hand. */
  press(raycaster: THREE.Raycaster, x: number): boolean {
    if (!this.furniture.isOpen("recursive") || this.finale.isOn || this.small.pick(raycaster) === null) return false
    this.grip = { x, moved: 0 }
    this.small.isHeld = true
    return true
  }

  drag(x: number): void {
    if (!this.grip) return
    const dx = x - this.grip.x
    this.grip.x = x
    this.grip.moved += Math.abs(dx)
    this.small.push((dx / Math.min(520, innerWidth)) * Math.PI)
    if (this.grip.moved > 8) this.act.turned(this.small.turned)
  }

  release(): void {
    this.grip = null
    this.small.isHeld = false
  }

  get isHolding(): boolean {
    return this.grip !== null
  }

  isUnder(raycaster: THREE.Raycaster): boolean {
    return this.furniture.isOpen("recursive") && this.small.pick(raycaster) !== null
  }

  /** A touch on the small one. False when it was somewhere else. */
  touch(raycaster: THREE.Raycaster): boolean {
    if (this.finale.isOn) return true
    if (!this.furniture.isOpen("recursive")) return false
    const picked = this.small.pick(raycaster)
    if (picked === null) return false
    if (picked === "door") this.act.tryDoor()
    else if (picked !== "body") {
      const drawer = this.furniture.drawers[picked]
      drawer.velocity += drawer === this.labs ? 2 : 6.5
      this.act.pulled(keyOf(drawer))
    }
    return true
  }

  // Every frame

  update(dt: number, time: number): void {
    const isOpen = this.furniture.isOpen("recursive")
    if (!isOpen && !this.finale.isOn && this.small.yaw) this.small.rest()
    this.act.showControls(isOpen && !this.finale.isOn)
    this.small.update(dt, time, this.furniture.drawers, this.act.isUnlocked)
    this.clouds.update(dt)
    this.finale.update(dt, time)
    this.flutter(time)
  }

  private flutter(time: number): void {
    this.moths.visible = this.company > 0 && this.finale.isLit
    if (!this.moths.visible) return
    const position = this.moths.geometry.getAttribute("position") as THREE.BufferAttribute
    const t = reducedMotion ? 0 : time
    for (let i = 0; i < this.company; i++) {
      const angle = (i / this.company) * TAU + t * (0.5 + (i % 3) * 0.17)
      const reach = 0.27 + 0.08 * Math.sin(t * 1.3 + i * 2.1)
      position.setXYZ(i, Math.cos(angle) * reach, -0.4 + Math.sin(t * 0.9 + i * 1.9) * 0.14, Math.sin(angle) * reach)
    }
    position.needsUpdate = true
    this.moths.geometry.setDrawRange(0, this.company)
  }

  /** Where to look at the small one from: close enough to touch its drawers. */
  approach(position: THREE.Vector3, focus: THREE.Vector3): void {
    const { camera, small } = this.furniture
    const target = small.getWorldPosition(new THREE.Vector3())
    const visible = 2 * Math.tan((camera.fov * Math.PI) / 360)
    const isBeside = innerWidth > 960
    const distance = Math.max(0.55 / (visible * 0.6), 0.5 / (visible * camera.aspect * (isBeside ? 0.4 : 0.8)))
    // Lower on a narrow window, where the dust has to fit above it.
    if (!isBeside) target.y += 0.06
    focus.copy(target)
    position.copy(target).add(new THREE.Vector3(0, 0.18, 1).normalize().multiplyScalar(distance))
  }

  /** Where the camera is while the furniture turns round. Null the rest of the time. */
  shot(): Shot | null {
    return this.finale.isOn ? this.finale.shot() : null
  }
}
