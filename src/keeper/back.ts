import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { formatDay, t } from "../shared/i18n.ts"
import { type Stop, STOPS } from "../shared/keeper.ts"
import { TAU } from "../shared/math.ts"
import { createRandom, type Random } from "../shared/random.ts"
import { createDoorway } from "./doorway.ts"
import { createThing, Lantern } from "./keepsakes.ts"
import { belongingOf } from "./pages.ts"
import type { Thing } from "./things.ts"

/** The side of the furniture that was never varnished. Everything is measured from the middle of the body, seen from behind. */
const BODY = { width: 4.27, height: 4.41 }
export const DOOR = { width: 1.34, height: 2.74, y: -0.76 }
const SURFACE = -0.744
const PIXELS = 300
const BOLTS = 5

/** Where each thing hangs, out of reach of the door when it opens. The lamp is on the other side, close at hand. */
const NAILS: Record<Thing, [x: number, y: number]> = {
  glasses: [-1.71, 0.62],
  whistle: [-1.68, 0.1],
  bell: [-1.77, -0.38],
  watch: [-1.68, -1.02],
  lamp: [1.06, 0.62],
}

type Pen = CanvasRenderingContext2D

/** Pine boards, straight from the saw. */
function paintBoards(context: Pen, width: number, height: number, boards: number, random: Random, tint = 1): void {
  let x = 0
  for (let i = 0; i < boards; i++) {
    const w = i === boards - 1 ? width - x : (width / boards) * (0.86 + random() * 0.28)
    const tone = (0.82 + random() * 0.3) * tint
    context.fillStyle = `rgb(${150 * tone}, ${108 * tone}, ${66 * tone})`
    context.fillRect(x, 0, w, height)
    context.save()
    context.beginPath()
    context.rect(x, 0, w, height)
    context.clip()
    const knots = Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({ x: x + w * (0.2 + random() * 0.6), y: random() * height, r: 5 + random() * 9 }))
    for (let k = 0; k < w / 3.4; k++) {
      const gx = x + (k + random()) * 3.4
      context.strokeStyle = random() < 0.24 ? `rgba(70, 38, 14, ${0.2 + random() * 0.25})` : `rgba(96, 58, 24, ${0.05 + random() * 0.14})`
      context.lineWidth = 0.6 + random() * 1.5
      context.beginPath()
      for (let y = -10; y <= height + 10; y += 22) {
        let dx = Math.sin(y * 0.004 + k * 0.35 + i * 5) * 5
        for (const knot of knots) {
          const near = Math.exp(-(((y - knot.y) / (knot.r * 3.4)) ** 2))
          dx += Math.sign(gx - knot.x || 1) * near * knot.r * Math.exp(-Math.abs(gx - knot.x) / (knot.r * 2.2))
        }
        context.lineTo(gx + dx, y)
      }
      context.stroke()
    }
    for (const knot of knots) {
      for (let r = knot.r; r > 1; r -= 1.8) {
        context.fillStyle = `rgba(${74 + r * 4}, ${40 + r * 2.6}, ${18 + r}, 0.6)`
        context.beginPath()
        context.ellipse(knot.x, knot.y, r * 0.72, r, 0.1, 0, TAU)
        context.fill()
      }
    }
    const edge = context.createLinearGradient(x, 0, x + w, 0)
    edge.addColorStop(0, "rgba(20, 9, 2, 0.75)")
    edge.addColorStop(0.03, "rgba(20, 9, 2, 0.08)")
    edge.addColorStop(0.97, "rgba(20, 9, 2, 0.05)")
    edge.addColorStop(1, "rgba(20, 9, 2, 0.8)")
    context.fillStyle = edge
    context.fillRect(x, 0, w, height)
    context.restore()
    x += w
  }
  // Damp from below, and the dust of all these years above.
  const stain = context.createLinearGradient(0, 0, 0, height)
  stain.addColorStop(0, "rgba(206, 190, 160, 0.2)")
  stain.addColorStop(0.3, "rgba(120, 90, 50, 0)")
  stain.addColorStop(1, "rgba(24, 12, 5, 0.5)")
  context.fillStyle = stain
  context.fillRect(0, 0, width, height)
}

/** A line drawn by hand, with something that wears out. */
function chalk(context: Pen, random: Random, points: [number, number][], width = 4, color = "rgba(240, 236, 222, 0.62)"): void {
  context.strokeStyle = color
  context.lineCap = context.lineJoin = "round"
  for (let pass = 0; pass < 3; pass++) {
    context.lineWidth = width * (0.35 + pass * 0.2)
    context.setLineDash([6 + random() * 16, 1 + random() * 3.5])
    context.beginPath()
    for (const [x, y] of points) context.lineTo(x + (random() - 0.5) * 2, y + (random() - 0.5) * 2)
    context.stroke()
  }
  context.setLineDash([])
}

const round = (cx: number, cy: number, rx: number, ry = rx, from = 0, to = TAU): [number, number][] =>
  Array.from({ length: 41 }, (_, i) => {
    const angle = from + ((to - from) * i) / 40
    return [cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry]
  })

/** The six first worlds, drawn on the days when nobody came. */
function drawWorlds(context: Pen, random: Random, x: number, y: number, gap: number): void {
  const draw = (points: [number, number][], width?: number): void => chalk(context, random, points, width)
  const at = (row: number, column: number): [number, number] => [x + column * gap, y + row * gap]
  let [cx, cy] = at(0, 0)
  draw(round(cx, cy, 42, 36))
  draw(round(cx + 10, cy - 4, 13))
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * TAU
    draw([[cx + Math.cos(angle) * 42, cy + Math.sin(angle) * 36], [cx + Math.cos(angle + 0.1) * 54, cy + Math.sin(angle + 0.1) * 48]], 3)
  }
  ;[cx, cy] = at(1, 0)
  draw([...round(cx, cy + 34, 54, 48, -Math.PI * 0.86, -Math.PI * 0.14), ...round(cx, cy - 34, 54, 48, Math.PI * 0.14, Math.PI * 0.86), [cx - 72, cy + 22], [cx - 66, cy], [cx - 72, cy - 20], [cx - 48, cy + 12]])
  draw(round(cx + 26, cy - 4, 3), 4)
  ;[cx, cy] = at(0, 1)
  draw([[cx - 12, cy + 52], [cx - 9, cy + 4], [cx - 34, cy - 30]])
  draw([[cx + 12, cy + 52], [cx + 9, cy + 4], [cx + 32, cy - 34]])
  draw([[cx - 9, cy + 4], [cx - 2, cy - 46], [cx - 16, cy - 60]])
  draw([[cx + 9, cy + 4], [cx + 6, cy - 34], [cx + 16, cy - 58]])
  context.fillStyle = "rgba(255, 196, 96, 0.75)"
  context.fillRect(cx - 5, cy + 16, 10, 13)
  ;[cx, cy] = at(1, 1)
  draw([[cx - 46, cy - 16], [cx + 46, cy - 16]])
  draw([[cx - 46, cy + 20], [cx + 46, cy + 20]])
  for (const [side, way] of [[-1, 1], [1, 1]]) draw([[cx + side * 46 + side * way * 14, cy - 30], [cx + side * 46, cy - 16], [cx + side * 46 + side * way * 14, cy - 2]])
  for (const side of [-1, 1]) draw([[cx + side * 46 - side * 14, cy + 6], [cx + side * 46, cy + 20], [cx + side * 46 - side * 14, cy + 34]])
  ;[cx, cy] = at(0, 2)
  draw(Array.from({ length: 90 }, (_, i) => [cx + Math.cos(i * 0.21) * i * 0.52, cy + Math.sin(i * 0.21) * i * 0.52]))
  ;[cx, cy] = at(1, 2)
  // A letter that nobody says.
  draw([[cx - 16, cy - 44], [cx - 16, cy + 38]], 5)
  draw([[cx - 16, cy + 4], [cx - 2, cy - 10], [cx + 13, cy - 6], [cx + 17, cy + 10], [cx + 17, cy + 38]], 5)
}

/** One line per week, or per year: it is written nowhere. */
function drawTally(context: Pen, random: Random, x: number, y: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const group = Math.floor(i / 5)
    const [gx, gy] = [x + (group % 5) * 88, y + Math.floor(group / 5) * 84]
    const inGroup = i % 5
    const points: [number, number][] = inGroup < 4 ? [[gx + inGroup * 15, gy + random() * 5], [gx + inGroup * 15 + (random() - 0.5) * 5, gy + 54 + random() * 6]] : [[gx - 9, gy + 46], [gx + 56, gy + 10]]
    // Cut with a knife rather than drawn.
    chalk(context, random, points.map(([px, py]) => [px + 1.6, py + 1.6]), 5, "rgba(236, 206, 156, 0.5)")
    chalk(context, random, points, 5, "rgba(38, 18, 6, 0.85)")
  }
}

function toTexture(surface: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(surface)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function createCanvas(width: number, height: number): [HTMLCanvasElement, Pen] {
  const surface = document.createElement("canvas")
  surface.width = Math.round(width)
  surface.height = Math.round(height)
  return [surface, surface.getContext("2d")!]
}

/** Engraved brass, above the door. */
function createPlateTexture(since: string | null): THREE.CanvasTexture {
  const [surface, context] = createCanvas(640, 168)
  const brass = context.createLinearGradient(0, 0, 640, 168)
  brass.addColorStop(0, "#c08a3c")
  brass.addColorStop(0.45, "#f0cd86")
  brass.addColorStop(1, "#a87328")
  context.fillStyle = brass
  context.fillRect(0, 0, 640, 168)
  context.textAlign = "center"
  context.textBaseline = "middle"
  const engrave = (text: string, y: number, size: number): void => {
    do context.font = `500 ${size}px "Space Grotesk Variable", sans-serif`
    while (context.measureText(text).width > 580 && (size -= 2) > 20)
    context.fillStyle = "rgba(255, 244, 214, 0.7)"
    context.fillText(text, 320, y + 2)
    context.fillStyle = "#3b2208"
    context.fillText(text, 320, y)
  }
  engrave(t("Gardien", "Keeper"), 58, 62)
  engrave(since ? t(`depuis le ${formatDay(since)}`, `since ${formatDay(since)}`) : t("place libre", "position open"), 124, 42)
  return toTexture(surface)
}

interface Pose {
  /** How far each bolt has slid, from 0 to 1. */
  bolts: readonly number[]
  lock: number
  door: number
}

/** The moving parts, on the furniture as on the small one. */
export class DoorParts {
  private readonly leaf: THREE.Object3D
  private readonly bolts: THREE.Object3D[]
  private readonly keyhole: THREE.Object3D
  private readonly doorway: THREE.Object3D

  constructor(root: THREE.Object3D) {
    const find = (name: string): THREE.Object3D => root.getObjectByName(name)!
    this.leaf = find("leaf")
    this.keyhole = find("keyhole")
    this.doorway = find("doorway")
    this.bolts = Array.from({ length: BOLTS }, (_, i) => find(`bolt-${i}`))
  }

  pose({ bolts, lock, door }: Pose): void {
    this.bolts.forEach((bolt, i) => (bolt.position.x = -0.17 * bolts[i]))
    this.keyhole.rotation.z = (-lock * Math.PI) / 2
    this.leaf.rotation.y = -door * 1.92
    this.doorway.visible = door > 0.002
  }
}

export class Back {
  /** To be put in the body of the furniture. */
  readonly group = new THREE.Group()
  readonly lantern: Lantern
  readonly doorway = createDoorway(DOOR.width, DOOR.height)
  private readonly things = new Map<Stop, THREE.Object3D>()
  private readonly plate: THREE.MeshStandardMaterial
  private readonly brass = new THREE.MeshStandardMaterial({ color: "#e0ab5c", metalness: 1, roughness: 0.3 })
  private readonly iron = new THREE.MeshStandardMaterial({ color: "#2a211b", metalness: 0.6, roughness: 0.62 })

  constructor(glow: THREE.Texture, since: string | null) {
    this.group.name = "back"
    this.group.position.z = SURFACE
    this.group.rotation.y = Math.PI
    this.addBoards()
    this.plate = new THREE.MeshStandardMaterial({ map: createPlateTexture(since), metalness: 0.35, roughness: 0.42 })
    this.addDoor()
    for (const stop of STOPS) {
      const { thing } = belongingOf(stop)
      const [x, y] = NAILS[thing]
      const nail = this.add(new THREE.CylinderGeometry(0.013, 0.013, 0.11, 8).rotateX(Math.PI / 2), this.iron, x, y, 0.045)
      nail.rotation.x = -0.25
      if (thing === "lamp") continue
      const object = createThing(thing, this.brass, this.iron)
      object.name = `thing-${stop}`
      object.position.set(x, y - 0.005, 0.07)
      object.rotation.z = (x * 7 % 1) * 0.12
      this.group.add(object)
      this.things.set(stop, object)
    }
    this.lantern = new Lantern(this.brass, glow)
    this.lantern.group.name = "lantern"
    this.lantern.group.scale.setScalar(1.25)
    this.lantern.update(0, true)
    this.hangLantern()
    this.group.add(this.lantern.group)
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.group): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  private addBoards(): void {
    const random = createRandom(1842)
    const [surface, context] = createCanvas(BODY.width * PIXELS, BODY.height * PIXELS)
    paintBoards(context, surface.width, surface.height, 9, random)
    drawTally(context, random, 92, 96, 42)
    drawWorlds(context, random, 850, 150, 165)
    for (let i = 0; i < 26; i++) {
      context.fillStyle = "rgba(20, 12, 8, 0.8)"
      context.beginPath()
      context.arc(((i % 13) + 0.5) * (surface.width / 13), i < 13 ? 26 : surface.height - 26, 4, 0, TAU)
      context.fill()
    }
    const map = toTexture(surface)
    const boards = this.add(new THREE.PlaneGeometry(BODY.width, BODY.height), new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.4, roughness: 0.96 }), 0, 0, 0)
    boards.castShadow = false
  }

  private addDoor(): void {
    const { width, height, y } = DOOR
    const random = createRandom(77)
    const [surface, context] = createCanvas(width * PIXELS, height * PIXELS)
    paintBoards(context, surface.width, surface.height, 5, random, 0.74)
    const boards = toTexture(surface)
    const wood = new THREE.MeshStandardMaterial({ map: boards, bumpMap: boards, bumpScale: 1.2, roughness: 0.9 })
    const [strip, paint] = createCanvas(64, 512)
    paintBoards(paint, 64, 512, 1, random, 0.6)
    const beam = new THREE.MeshStandardMaterial({ map: toTexture(strip), roughness: 0.92 })

    const { mesh } = this.doorway
    mesh.name = "doorway"
    mesh.position.set(0, y, 0.006)
    this.group.add(mesh)

    const side = 0.11
    for (const x of [-1, 1]) this.add(new RoundedBoxGeometry(side, height + side, 0.12, 2, 0.012), beam, x * (width / 2 + side / 2), y + side / 2, 0.05)
    this.add(new RoundedBoxGeometry(side, width + side * 2, 0.12, 2, 0.012).rotateZ(Math.PI / 2), beam, 0, y + height / 2 + side / 2, 0.05)
    this.add(new THREE.BoxGeometry(width + side * 2, 0.05, 0.2), beam, 0, y - height / 2 - 0.008, 0.09)

    // The hinge is on the left, the bolts on the right.
    const leaf = new THREE.Group()
    leaf.name = "leaf"
    leaf.position.set(-width / 2 + 0.004, y, 0.06)
    this.group.add(leaf)
    const panel = this.add(new THREE.BoxGeometry(width - 0.012, height - 0.012, 0.05), wood, width / 2 - 0.004, 0, 0, leaf)
    panel.name = "door"
    for (const by of [-0.92, 0.92]) {
      this.add(new RoundedBoxGeometry(0.15, width - 0.12, 0.035, 2, 0.008).rotateZ(Math.PI / 2), beam, width / 2, by, 0.04, leaf)
      this.add(new THREE.BoxGeometry(0.5, 0.05, 0.012), this.iron, 0.24, by, 0.062, leaf)
      this.add(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 12), this.iron, 0.0, by, 0.05, leaf)
    }
    const brace = this.add(new RoundedBoxGeometry(0.13, 1.95, 0.03, 2, 0.008), beam, width / 2, 0, 0.036, leaf)
    brace.rotation.z = -0.55
    // Above the door, where it can be read whether the door is open or not.
    const plate = this.add(new RoundedBoxGeometry(0.78, 0.22, 0.02, 2, 0.006), this.brass, 0, y + height / 2 + side + 0.17, 0.016)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.2), this.plate)
    face.position.z = 0.0105
    plate.add(face)

    // Rods that go through two rings of the door and one of its frame.
    for (let i = 0; i < BOLTS; i++) {
      const by = -1.02 + i * 0.51
      const bolt = new THREE.Group()
      bolt.name = `bolt-${i}`
      this.add(new THREE.CylinderGeometry(0.03, 0.03, 0.44, 14).rotateZ(Math.PI / 2), this.brass, width - 0.08, by, 0.092, bolt)
      this.add(new THREE.SphereGeometry(0.042, 16, 12), this.brass, width - 0.26, by, 0.135, bolt)
      leaf.add(bolt)
      for (const x of [width - 0.2, width - 0.06]) this.add(new RoundedBoxGeometry(0.035, 0.1, 0.09, 2, 0.008), this.iron, x, by, 0.075, leaf)
      this.add(new RoundedBoxGeometry(0.04, 0.1, 0.09, 2, 0.008), this.iron, width / 2 + 0.075, y + by, 0.135)
    }
    // The lock, between two bolts.
    const lock = this.add(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 32).rotateX(Math.PI / 2), this.brass, width - 0.42, -0.25, 0.045, leaf)
    const keyhole = new THREE.Group()
    keyhole.name = "keyhole"
    const black = new THREE.MeshBasicMaterial({ color: "#070302" })
    for (const [geometry, ky] of [[new THREE.CircleGeometry(0.03, 20), 0.022], [new THREE.PlaneGeometry(0.026, 0.075), -0.02]] as const) {
      const mark = new THREE.Mesh(geometry, black)
      mark.position.set(0, ky, 0.0165)
      keyhole.add(mark)
    }
    lock.add(keyhole)
  }

  /** Back on its nail, by the door. */
  private hangLantern(): void {
    const [x, y] = NAILS.lamp
    this.lantern.group.position.set(x, y, 0.16)
  }

  /** Whatever has been found is on its nail. */
  furnish(found: readonly Stop[]): void {
    for (const [stop, object] of this.things) object.visible = found.includes(stop)
  }

  engrave(since: string | null): void {
    this.plate.map?.dispose()
    this.plate.map = createPlateTexture(since)
  }
}
