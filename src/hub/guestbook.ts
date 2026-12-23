import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { t } from "../shared/i18n.ts"
import { reducedMotion } from "../shared/loop.ts"
import { damping } from "../shared/math.ts"

const WIDTH = 0.42
const HEIGHT = 0.54
const THICKNESS = 0.085
const COVER = 0.012
/** Leaning on its stand, like a book somebody wants you to open. */
const TILT = -0.2

function createCoverTexture(): THREE.CanvasTexture {
  const surface = document.createElement("canvas")
  surface.width = 420
  surface.height = 540
  const context = surface.getContext("2d")!
  context.fillStyle = "#16553f"
  context.fillRect(0, 0, 420, 540)
  // The grain of old leather.
  for (let i = 0; i < 5200; i++) {
    context.fillStyle = i % 2 ? "rgb(255 255 255 / 0.028)" : "rgb(0 0 0 / 0.07)"
    context.beginPath()
    context.ellipse(Math.random() * 420, Math.random() * 540, 1 + Math.random() * 3, 1 + Math.random() * 2, Math.random() * 3, 0, 7)
    context.fill()
  }
  context.strokeStyle = "#ffcf7d"
  context.lineWidth = 7
  context.strokeRect(30, 30, 360, 480)
  context.lineWidth = 3
  context.strokeRect(41, 41, 338, 458)
  context.fillStyle = "#ffd58a"
  context.beginPath()
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 - Math.PI / 2
    const reach = i % 2 ? 17 : i % 4 ? 48 : 74
    context.lineTo(210 + Math.cos(angle) * reach, 205 + Math.sin(angle) * reach)
  }
  context.fill()
  context.font = '600 66px "Space Grotesk Variable", sans-serif'
  context.textAlign = "center"
  context.fillText(t("Livre d’or", "Guestbook"), 210, 400)
  const texture = new THREE.CanvasTexture(surface)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** The guestbook, standing on top of the furniture. Its cover lifts when somebody comes close. */
export class ClosedBook {
  readonly group = new THREE.Group()
  isHovered = false
  private readonly floor: number
  private readonly hinge = new THREE.Group()
  private readonly glow: THREE.MeshStandardMaterial
  private angle = 0
  private isOpen = false
  /** Height left before it touches the furniture. */
  private fall = 0
  private speed = 0
  private onLanding: (() => void) | null = null

  constructor(floor: number, isThere: boolean) {
    this.floor = floor
    this.group.visible = isThere
    const leather = new THREE.MeshStandardMaterial({ color: "#16553f", roughness: 0.85, envMapIntensity: 0.45 })
    const cover = new THREE.MeshStandardMaterial({ map: createCoverTexture(), roughness: 0.85, envMapIntensity: 0.45 })
    const paper = new THREE.MeshStandardMaterial({ color: "#efe4c8", roughness: 0.95 })
    this.glow = new THREE.MeshStandardMaterial({ color: "#efe4c8", emissive: "#ffc978", emissiveIntensity: 0, roughness: 0.95 })
    const brass = new THREE.MeshStandardMaterial({ color: "#e0ab5c", metalness: 1, roughness: 0.26 })
    const book = new THREE.Group()
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.castShadow = mesh.receiveShadow = true
      parent.add(mesh)
      return mesh
    }
    const board = () => new RoundedBoxGeometry(WIDTH, HEIGHT, COVER, 2, 0.005)
    add(book, board(), leather, WIDTH / 2, HEIGHT / 2, 0)
    add(book, new THREE.BoxGeometry(WIDTH - 0.03, HEIGHT - 0.035, THICKNESS), paper, WIDTH / 2 - 0.006, HEIGHT / 2, THICKNESS / 2 + COVER / 2)
    add(book, new THREE.PlaneGeometry(WIDTH - 0.03, HEIGHT - 0.035), this.glow, WIDTH / 2 - 0.006, HEIGHT / 2, THICKNESS + COVER / 2 + 0.001)
    add(book, new RoundedBoxGeometry(0.02, HEIGHT, THICKNESS + COVER * 2, 2, 0.008), leather, 0, HEIGHT / 2, THICKNESS / 2 + COVER / 2)
    this.hinge.position.set(0, HEIGHT / 2, THICKNESS + COVER * 1.5)
    add(this.hinge, board(), leather, WIDTH / 2, 0, 0)
    add(this.hinge, new THREE.PlaneGeometry(WIDTH - 0.012, HEIGHT - 0.012), cover, WIDTH / 2, 0, COVER / 2 + 0.001)
    book.add(this.hinge)
    book.position.set(-WIDTH / 2, 0.055, 0)
    book.rotation.x = TILT

    add(this.group, new RoundedBoxGeometry(WIDTH + 0.1, 0.04, 0.3, 2, 0.012), brass, 0, 0.02, 0.03)
    add(this.group, new RoundedBoxGeometry(WIDTH + 0.1, 0.05, 0.02, 2, 0.008), brass, 0, 0.06, 0.17)
    this.group.add(book)
    this.group.position.set(-1.02, floor, 0.3)
    this.group.rotation.y = 0.24
  }

  get isThere(): boolean {
    return this.group.visible
  }

  /** Comes down from above, when somebody has earned it. */
  arrive(onLanding: () => void): void {
    this.group.visible = true
    this.fall = reducedMotion ? 0 : 3.2
    this.speed = 0
    this.onLanding = onLanding
  }

  open(): void {
    this.isOpen = true
  }

  close(): void {
    this.isOpen = this.isHovered = false
  }

  update(dt: number): void {
    if (!this.isThere) return
    if (this.fall > 0) {
      // It does not fall like a stone: somebody is putting it down.
      this.speed = Math.min(2.1, this.speed + dt * 2.4)
      this.fall = Math.max(0, this.fall - this.speed * Math.min(1, 0.12 + this.fall) * dt)
      if (this.fall < 0.004) this.fall = 0
      this.group.position.y = this.floor + this.fall
      this.group.rotation.y = 0.24 + this.fall * 0.5
    }
    if (!this.fall && this.onLanding) {
      const land = this.onLanding
      this.onLanding = null
      land()
    }
    const goal = this.isOpen ? -2.4 : this.isHovered ? -0.42 : 0
    this.angle += (goal - this.angle) * damping(this.isOpen ? 5 : 8, dt)
    this.hinge.rotation.y = this.angle
    this.glow.emissiveIntensity = Math.min(1.1, -this.angle * 1.4)
  }
}
