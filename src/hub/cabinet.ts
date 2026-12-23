import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { clamp, smoothstep } from "../shared/math.ts"
import { playNoise } from "../shared/sound.ts"
import { DRAWERS, type DrawerSpec, GRID } from "./catalog.ts"
import { createSpecimen, type Specimen } from "./specimens.ts"
import { createLabelTexture, createWoodTexture } from "./textures.ts"

const CELL = { width: 0.58, height: 0.6 }
const DEPTH = 1.5
const FRAME = 0.13
const GAP = 0.022
const PANEL = 0.075
export const TRAVEL = 1.02

const BODY = {
  width: GRID.columns * CELL.width + FRAME * 2,
  height: GRID.rows * CELL.height + FRAME * 2,
}
export const CABINET_SIZE = { width: BODY.width + 0.3, height: BODY.height + 0.95, top: BODY.height / 2 + 0.16 }

/** Which drawer a mesh belongs to. Kept outside `userData`, which three.js serialises when cloning. */
export const drawerOf = new WeakMap<THREE.Object3D, Drawer>()

export class Drawer {
  readonly spec: DrawerSpec
  readonly index: number
  readonly group = new THREE.Group()
  readonly center: THREE.Vector3
  readonly width: number
  readonly height: number
  readonly knobs: THREE.Group[] = []
  readonly content = new THREE.Group()
  specimen: Specimen | null = null
  open = 0
  target = 0
  velocity = 0
  stiffness = 70
  private readonly lining: THREE.MeshStandardMaterial
  private paper: THREE.MeshStandardMaterial | null = null
  private readonly closedZ = DEPTH / 2

  constructor(spec: DrawerSpec, index: number, materials: CabinetMaterials) {
    this.spec = spec
    this.index = index
    this.width = spec.w * CELL.width - GAP
    this.height = spec.h * CELL.height - GAP
    this.center = new THREE.Vector3(
      (spec.x + spec.w / 2 - GRID.columns / 2) * CELL.width,
      (GRID.rows / 2 - spec.y - spec.h / 2) * CELL.height,
      this.closedZ,
    )
    this.group.position.copy(this.center)
    this.group.name = "drawer"

    const color = new THREE.Color(spec.experience?.color ?? "#97a0b5")
    this.lining = new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.28), emissive: color, emissiveIntensity: 0, roughness: 0.95 })

    const front = new THREE.Mesh(projectGrain(new RoundedBoxGeometry(this.width, this.height, PANEL, 4, 0.018), index), materials.wood)
    front.position.z = PANEL / 2
    const inset = new THREE.Mesh(projectGrain(new RoundedBoxGeometry(this.width - 0.11, this.height - 0.11, 0.03, 3, 0.012), index + 0.4), materials.wood)
    inset.position.z = PANEL + 0.006
    this.group.add(front, inset)
    this.addTray()
    this.addHardware(materials)

    this.content.position.set(0, 0, -TRAVEL * 0.42)
    this.content.scale.setScalar(0.001)
    this.group.add(this.content)
    if (spec.experience) {
      this.specimen = createSpecimen(spec.experience.specimen)
      this.content.add(this.specimen.group)
    }
    for (const mesh of [front, inset]) drawerOf.set(mesh, this)
  }

  private addTray(): void {
    const wall = 0.02
    const depth = DEPTH * 0.8
    const inner = this.height * 0.72
    const base = -this.height / 2 + 0.03
    const parts: [number, number, number, number, number, number][] = [
      [this.width - 0.05, wall, depth, 0, base, -depth / 2],
      [wall, inner, depth, -this.width / 2 + 0.04, base + inner / 2, -depth / 2],
      [wall, inner, depth, this.width / 2 - 0.04, base + inner / 2, -depth / 2],
      [this.width - 0.05, inner, wall, 0, base + inner / 2, -depth],
    ]
    for (const [w, h, d, x, y, z] of parts) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.lining)
      mesh.position.set(x, y, z)
      this.group.add(mesh)
    }
  }

  private addHardware(materials: CabinetMaterials): void {
    const labelHeight = 0.135
    const labelWidth = this.spec.w === 1 ? 0.36 : 0.86
    const z = PANEL + 0.022
    const labelY = this.spec.h === 1 ? 0.1 : 0.2
    const plate = new THREE.Mesh(new RoundedBoxGeometry(labelWidth + 0.035, labelHeight + 0.035, 0.018, 2, 0.008), materials.brass)
    plate.position.set(0, labelY, z)
    this.paper = new THREE.MeshStandardMaterial({ map: createLabelTexture(this.spec.label, labelWidth / labelHeight), roughness: 0.9 })
    const label = new THREE.Mesh(new THREE.PlaneGeometry(labelWidth, labelHeight), this.paper)
    label.position.set(0, labelY, z + 0.0105)
    this.group.add(plate, label)

    const positions = this.spec.w >= 3 ? [-this.width * 0.37, this.width * 0.37] : [0]
    for (const x of positions) {
      const knob = new THREE.Group()
      const stem = new THREE.Mesh(materials.stemGeometry, materials.brass)
      stem.position.z = 0.03
      const ball = new THREE.Mesh(materials.knobGeometry, materials.brass)
      ball.position.z = 0.085
      ball.scale.z = 0.8
      knob.add(stem, ball)
      knob.position.set(x, this.spec.w >= 3 ? labelY - 0.01 : labelY - 0.215, z - 0.005)
      drawerOf.set(ball, this)
      this.group.add(knob)
      this.knobs.push(knob)
    }
  }

  relabel(text: string): void {
    if (this.paper) this.paper.map = createLabelTexture(text, this.spec.w === 1 ? 0.36 / 0.135 : 0.86 / 0.135)
  }

  dropKnob(): THREE.Group | null {
    const knob = this.knobs.pop() ?? null
    if (knob) this.group.remove(knob)
    return knob
  }

  restoreKnob(knob: THREE.Group): void {
    knob.traverse((part) => drawerOf.set(part, this))
    this.group.add(knob)
    this.knobs.push(knob)
  }

  /** Point the camera and the visitor look at when this drawer is open. */
  focusPoint(target: THREE.Vector3): THREE.Vector3 {
    return target.set(this.center.x, this.center.y + this.height * 0.5 + 0.25, this.closedZ + TRAVEL * 0.5)
  }

  update(dt: number, time: number): void {
    const damping = 2 * Math.sqrt(this.stiffness) * 0.82
    this.velocity += ((this.target - this.open) * this.stiffness - this.velocity * damping) * dt
    this.open += this.velocity * dt
    if (this.open < 0) {
      if (this.velocity < -0.9) playNoise({ frequency: 210, duration: 0.12, gain: Math.min(1, -this.velocity * 0.22), q: 0.8 })
      this.open = 0
      this.velocity *= -0.18
    }
    this.group.position.z = this.closedZ + this.open * TRAVEL
    const reveal = smoothstep(0.22, 0.95, this.open)
    this.lining.emissiveIntensity = clamp(this.open, 0, 1) * 0.12
    this.content.visible = reveal > 0.002
    if (!this.content.visible) return
    this.content.scale.setScalar(Math.max(0.001, reveal) * (this.spec.w === 1 ? 0.72 : 1.3))
    this.content.position.y = -this.height * 0.2 + reveal * (this.height * 0.7 + (this.spec.w === 1 ? 0.1 : 0.42)) + Math.sin(time * 1.1 + this.index) * 0.02 * reveal
    this.specimen?.update(time)
  }
}

interface CabinetMaterials {
  wood: THREE.Material
  brass: THREE.Material
  knobGeometry: THREE.BufferGeometry
  stemGeometry: THREE.BufferGeometry
}

/** Maps the veneer in world units, picking the plane each face looks at, so that no board repeats. */
function projectGrain<T extends THREE.BufferGeometry>(geometry: T, seed: number, vertical = false): T {
  const position = geometry.getAttribute("position")
  const normal = geometry.getAttribute("normal")
  const uv = new Float32Array(position.count * 2)
  const offset = (seed * 0.6180339) % 1
  for (let i = 0; i < position.count; i++) {
    const nx = Math.abs(normal.getX(i))
    const ny = Math.abs(normal.getY(i))
    const nz = Math.abs(normal.getZ(i))
    let along = position.getX(i)
    let across = position.getY(i)
    if (nx > ny && nx > nz) along = position.getZ(i)
    else if (ny > nz) across = position.getZ(i)
    if (vertical) [along, across] = [across, along]
    uv[i * 2] = along * 0.32 + offset * 7.3
    uv[i * 2 + 1] = across * 0.55 + offset * 3.1
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
  return geometry
}

export interface Cabinet {
  root: THREE.Group
  drawers: Drawer[]
}

export function createCabinet(): Cabinet {
  const root = new THREE.Group()
  const materials: CabinetMaterials = {
    wood: new THREE.MeshPhysicalMaterial({ map: createWoodTexture(), roughness: 0.58, clearcoat: 0.28, clearcoatRoughness: 0.38 }),
    brass: new THREE.MeshStandardMaterial({ color: "#e0ab5c", metalness: 1, roughness: 0.26 }),
    knobGeometry: new THREE.SphereGeometry(0.052, 28, 20),
    stemGeometry: new THREE.CylinderGeometry(0.02, 0.03, 0.06, 16).rotateX(Math.PI / 2),
  }
  const board = (w: number, h: number, d: number, x: number, y: number, z: number, vertical = false, radius = 0.02) => {
    const mesh = new THREE.Mesh(projectGrain(new RoundedBoxGeometry(w, h, d, 3, radius), root.children.length * 1.7 + 3, vertical), materials.wood)
    mesh.position.set(x, y, z)
    root.add(mesh)
    return mesh
  }
  const halfW = BODY.width / 2
  const halfH = BODY.height / 2
  board(FRAME, BODY.height, DEPTH, -halfW + FRAME / 2, 0, 0, true)
  board(FRAME, BODY.height, DEPTH, halfW - FRAME / 2, 0, 0, true)
  board(BODY.width, FRAME, DEPTH, 0, halfH - FRAME / 2, 0)
  board(BODY.width, FRAME, DEPTH, 0, -halfH + FRAME / 2, 0)
  board(BODY.width - 0.05, BODY.height - 0.05, 0.05, 0, 0, -DEPTH / 2 + 0.04)
  board(BODY.width + 0.16, 0.07, DEPTH + 0.16, 0, halfH + 0.035, 0.02)
  board(BODY.width + 0.3, 0.09, DEPTH + 0.28, 0, halfH + 0.115, 0.03)
  board(BODY.width + 0.12, 0.12, DEPTH + 0.12, 0, -halfH - 0.06, 0.02)

  const hollow = new THREE.Mesh(new THREE.PlaneGeometry(BODY.width - FRAME, BODY.height - FRAME), new THREE.MeshBasicMaterial({ color: "#020308" }))
  hollow.position.z = DEPTH / 2 - 0.03
  root.add(hollow)

  const legProfile = [
    [0.03, 0],
    [0.055, 0.03],
    [0.04, 0.08],
    [0.075, 0.2],
    [0.1, 0.3],
    [0.06, 0.36],
    [0.1, 0.4],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const legGeometry = projectGrain(new THREE.LatheGeometry(legProfile, 24), 9, true)
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const leg = new THREE.Mesh(legGeometry, materials.wood)
      leg.position.set(x * (halfW - 0.13), -halfH - 0.52, z * (DEPTH / 2 - 0.14))
      root.add(leg)
    }
  }

  const drawers = DRAWERS.map((spec, index) => new Drawer(spec, index, materials))
  for (const drawer of drawers) root.add(drawer.group)
  root.traverse((object) => {
    if (object instanceof THREE.Mesh && !(object.material instanceof THREE.ShaderMaterial) && object.material !== hollow.material) {
      object.castShadow = true
      object.receiveShadow = true
    }
  })
  return { root, drawers }
}
