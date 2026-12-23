import * as THREE from "three"
import { figure42 } from "../shared/figure.ts"
import { LIGHTS } from "../shared/gathering.ts"
import { damping } from "../shared/math.ts"
import { createRandom } from "../shared/random.ts"
import { createGlowTexture } from "./textures.ts"

/** Where it hangs in the picture, from the top left corner, and its height: beside the furniture, or under it on a small screen. */
const BESIDE = { x: 0.385, y: 0.155, size: 0.1 }
const UNDER = { x: 0.5, y: 0.925, size: 0.075 }

const TINTS = ["#ffffff", "#cfe0ff", "#ffe3cf", "#dcd6ff"]

/** Stars that were not there before. They are at very different distances: only from here do they stand in line. */
export class Keepsake {
  readonly group = new THREE.Group()
  private readonly figure = figure42(LIGHTS)
  private readonly depths: number[]
  private readonly stars: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private readonly yours: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null
  private readonly light: number | null

  constructor(light: number | null) {
    this.light = light
    const random = createRandom(4242)
    this.depths = this.figure.map(() => 42 + random() * 30)
    const map = createGlowTexture([
      [0, "rgba(255,255,255,1)"],
      [0.12, "rgba(255,255,255,0.95)"],
      [0.24, "rgba(255,255,255,0.3)"],
      [0.5, "rgba(255,255,255,0.07)"],
      [1, "rgba(255,255,255,0)"],
    ])
    const paint = (color: string) => new THREE.PointsMaterial({ map, color, vertexColors: color === "white", toneMapped: false, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
    this.stars = new THREE.Points(new THREE.BufferGeometry(), paint("white"))
    this.yours = light === null ? null : new THREE.Points(new THREE.BufferGeometry(), paint("#ffb347"))
    // No two of them shine alike.
    const colors = this.figure.map(() => new THREE.Color(TINTS[Math.floor(random() * TINTS.length)]).multiplyScalar(0.3 + 0.7 * random()))
    this.stars.geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors.filter((_, i) => i !== light).flatMap((color) => color.toArray()), 3))
    this.group.add(this.stars)
    if (this.yours) this.group.add(this.yours)
    for (const points of this.group.children) points.frustumCulled = false
  }

  /** Puts every star back on the line that goes from the eye to its place in the figure. */
  align(camera: THREE.PerspectiveCamera, isBeside: boolean, height: number, ratio: number): void {
    const { x, y, size } = isBeside ? BESIDE : UNDER
    // The figure keeps its proportions, whatever those of the window.
    const across = size / camera.aspect
    const places = this.figure.map(([fx, fy], i) => {
      const point = new THREE.Vector3((x + fx * across) * 2 - 1, 1 - (y - fy * size) * 2, 0.5).unproject(camera)
      return point.sub(camera.position).normalize().multiplyScalar(this.depths[i]).add(camera.position)
    })
    this.stars.geometry.setFromPoints(places.filter((_, i) => i !== this.light))
    if (this.yours) this.yours.geometry.setFromPoints([places[this.light!]])
    const width = Math.max(7, (height * size) / 7) * ratio
    this.stars.material.size = width
    if (this.yours) this.yours.material.size = width * 2.1
  }

  update(dt: number, time: number): void {
    this.stars.material.opacity += (1 - this.stars.material.opacity) * damping(0.5, dt)
    if (this.yours) this.yours.material.opacity = this.stars.material.opacity * (0.85 + 0.15 * Math.sin(time * 1.4))
  }
}
