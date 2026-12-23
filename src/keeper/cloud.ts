import * as THREE from "three"
import { reducedMotion } from "../shared/loop.ts"
import { smoothstep } from "../shared/math.ts"
import { Dust, type Figure } from "./figures.ts"

const GRAINS = 1500
/** Enough for a whole tune to hang in the air. */
const AT_ONCE = 6
const LIFE = 6.4
const FADE = 1.7

function createGrainTexture(): THREE.CanvasTexture {
  const surface = document.createElement("canvas")
  surface.width = surface.height = 32
  const context = surface.getContext("2d")!
  const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16)
  glow.addColorStop(0, "rgba(255,255,255,1)")
  glow.addColorStop(0.32, "rgba(255,240,214,0.95)")
  glow.addColorStop(0.6, "rgba(255,214,150,0.22)")
  glow.addColorStop(1, "rgba(255,200,120,0)")
  context.fillStyle = glow
  context.fillRect(0, 0, 32, 32)
  return new THREE.CanvasTexture(surface)
}

/** The air behind the dust is a little darker: the wood and the paper of the labels would swallow it. */
function createShadeTexture(): THREE.CanvasTexture {
  const surface = document.createElement("canvas")
  surface.width = surface.height = 256
  const context = surface.getContext("2d")!
  const shade = context.createRadialGradient(128, 128, 0, 128, 128, 128)
  shade.addColorStop(0, "rgba(6, 5, 10, 0.9)")
  shade.addColorStop(0.62, "rgba(6, 5, 10, 0.84)")
  shade.addColorStop(1, "rgba(6, 5, 10, 0)")
  context.fillStyle = shade
  context.fillRect(0, 0, 256, 256)
  const texture = new THREE.CanvasTexture(surface)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** The dust of one drawer, which hangs in front of it for as long as the note can be remembered. */
class Cloud {
  readonly group = new THREE.Group()
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private readonly shade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private readonly dust = new Dust(GRAINS)
  /** Distance of each grain to the plane of the figure, and how fast it falls in the end. */
  private readonly depths = Float32Array.from({ length: GRAINS }, () => Math.random() * 2 - 1)
  private readonly weights = Float32Array.from({ length: GRAINS }, () => 0.35 + Math.random())
  private figure: Figure = [1, 2, 1]
  private size = 1
  private readonly spread = new THREE.Vector2()
  age = LIFE

  constructor(map: THREE.Texture, shade: THREE.Texture) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(GRAINS * 3), 3).setUsage(THREE.DynamicDrawUsage))
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({ map, color: "#ffcf85", size: 0.03, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
    this.points.frustumCulled = false
    this.points.renderOrder = 4
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, toneMapped: false }))
    this.shade.position.z = -0.02
    this.shade.renderOrder = 3
    this.group.add(this.shade, this.points)
    this.group.visible = false
  }

  draw(at: THREE.Vector3, figure: Figure, size: number, width: number, height: number, isShaded: boolean): void {
    this.shade.visible = isShaded
    this.figure = figure
    this.size = size
    this.age = 0
    this.spread.set(width / size, height / size)
    this.group.position.copy(at)
    this.shade.scale.setScalar(size * 1.72)
    this.points.material.size = size * 0.042
    this.group.visible = true
    this.dust.scatter()
    // It comes off the front of the drawer, whatever its shape.
    const { grains } = this.dust
    for (let i = 0; i < grains.length; i += 2) {
      grains[i] = 0.5 + (grains[i] - 0.5) * Math.min(1, this.spread.x)
      grains[i + 1] = 0.5 + (grains[i + 1] - 0.5) * Math.min(1, this.spread.y)
    }
    if (reducedMotion) for (let i = 0; i < 90; i++) this.dust.settle(figure, 1 / 60)
  }

  update(dt: number): void {
    if (!this.group.visible) return
    this.age += dt
    if (this.age >= LIFE) {
      this.group.visible = false
      return
    }
    const { grains } = this.dust
    if (!reducedMotion && this.age < LIFE - FADE) this.dust.settle(this.figure, dt, this.age < 0.12 ? 0 : 6)
    const leaving = Math.max(0, this.age - (LIFE - FADE))
    const fall = reducedMotion ? 0 : leaving * leaving * 0.2
    const thickness = reducedMotion ? 0.01 : 0.012 + 0.34 * Math.exp(-this.age * 4.2) + leaving * 0.06
    const position = this.points.geometry.getAttribute("position") as THREE.BufferAttribute
    const array = position.array as Float32Array
    for (let i = 0; i < GRAINS; i++) {
      array[i * 3] = (grains[i * 2] - 0.5) * this.size + this.depths[i] * leaving * 0.05
      array[i * 3 + 1] = (0.5 - grains[i * 2 + 1]) * this.size - fall * this.weights[i]
      array[i * 3 + 2] = this.depths[i] * thickness
    }
    position.needsUpdate = true
    this.points.material.opacity = smoothstep(0, 0.16, this.age) * (1 - smoothstep(LIFE - FADE, LIFE, this.age))
    this.shade.material.opacity = smoothstep(0, 0.35, this.age) * (1 - smoothstep(LIFE - FADE, LIFE - 0.4, this.age))
  }

  hurryAway(): void {
    if (this.group.visible) this.age = Math.max(this.age, LIFE - FADE)
  }
}

/** Every figure in the air. */
export class Clouds {
  /** False when it is dark enough around. */
  isShaded = true
  readonly group = new THREE.Group()
  private readonly pool: Cloud[]

  constructor() {
    const [map, shade] = [createGrainTexture(), createShadeTexture()]
    this.pool = Array.from({ length: AT_ONCE }, () => new Cloud(map, shade))
    this.group.add(...this.pool.map(({ group }) => group))
  }

  draw(at: THREE.Vector3, figure: Figure, size: number, width: number, height: number): void {
    const oldest = this.pool.reduce((a, b) => (b.age > a.age ? b : a))
    oldest.draw(at, figure, size, width, height, this.isShaded)
  }

  clear(): void {
    for (const cloud of this.pool) cloud.hurryAway()
  }

  update(dt: number): void {
    for (const cloud of this.pool) cloud.update(dt)
  }
}
