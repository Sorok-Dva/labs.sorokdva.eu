import * as THREE from "three"
import { figure42 } from "../../shared/figure.ts"
import { reducedMotion } from "../../shared/loop.ts"
import type { Occasion } from "../../shared/occasions.ts"
import { clamp, damping, lerp, TAU } from "../../shared/math.ts"
import type { Forest, Plant } from "./forest.ts"
import { paintRuin, RUIN_CANVAS } from "./ruin.ts"

const CANDLES = 42
const METEORS = 8
/** Seconds a stubborn flame needs. */
const RELIGHT = 6

interface Home {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  plant: Plant
  /** Height of the window on the trunk, as a share of the tree. */
  level: number
  /** Distance from the trunk: the highest homes are cabins in the branches. */
  aside: number
  delay: number
  phase: number
  strength: number
}

interface Meteor {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  age: number
  x: number
  y: number
}

function flat(map: THREE.Texture, isAdditive = false): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending })
}

function colorTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** A lit window, with or without somebody behind it. */
function paintHome(tenant: "nobody" | "someone" | "antlers"): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 160
  const context = canvas.getContext("2d")!
  context.beginPath()
  context.moveTo(54, 116)
  context.lineTo(54, 72)
  context.arc(80, 72, 26, Math.PI, 0)
  context.lineTo(106, 116)
  context.closePath()
  context.shadowColor = "#ffab3d"
  context.shadowBlur = 40
  context.fillStyle = "#ffc76b"
  context.fill()
  context.fill()
  context.shadowBlur = 0
  context.save()
  context.clip()
  context.fillStyle = context.strokeStyle = "#3a1c08"
  if (tenant !== "nobody") {
    context.beginPath()
    context.arc(84, 88, 9, 0, TAU)
    context.ellipse(84, 118, 17, 21, 0, 0, TAU)
    context.fill()
  }
  if (tenant === "antlers") {
    context.lineWidth = 2.6
    for (const side of [-1, 1]) {
      context.beginPath()
      context.moveTo(84 + side * 4, 82)
      context.quadraticCurveTo(84 + side * 16, 76, 84 + side * 13, 60)
      context.moveTo(84 + side * 12, 74)
      context.lineTo(84 + side * 21, 66)
      context.stroke()
    }
  }
  context.restore()
  context.strokeStyle = "#1a0f08"
  context.lineWidth = 4
  context.stroke()
  context.lineWidth = 2.5
  context.beginPath()
  context.moveTo(80, 46)
  context.lineTo(80, 116)
  context.moveTo(54, 80)
  context.lineTo(106, 80)
  context.stroke()
  return canvas
}

const CANDLE_VERTEX = /* glsl */ `
attribute float flame; attribute float phase; uniform float size; uniform float presence; varying float vFlame; varying float vPhase;
void main() { vFlame = flame; vPhase = phase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * presence; }`

const CANDLE_FRAGMENT = /* glsl */ `
uniform float time; uniform float presence; varying float vFlame; varying float vPhase;
void main() {
  vec2 p = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  float stick = step(abs(p.x), 0.045) * step(p.y, -0.06) * step(-0.46, p.y);
  float stripe = step(0.5, fract((p.y + p.x * 0.8) * 9.0));
  vec3 wax = mix(vec3(0.95, 0.9, 0.78), vec3(1.0, 0.42, 0.35), stripe) * (0.35 + 0.65 * vFlame);
  float sway = sin(time * 7.0 + vPhase) * 0.02 * (p.y + 0.06) * 6.0;
  vec2 f = vec2((p.x - sway) / 0.062, (p.y - 0.045) / 0.12);
  f.x *= 1.0 + max(f.y, 0.0) * 0.9;
  float core = smoothstep(1.0, 0.2, length(f)) * vFlame;
  float halo = exp(-length(p - vec2(0.0, 0.03)) * 6.0) * 0.85 * vFlame * smoothstep(0.5, 0.36, length(p));
  float wick = step(abs(p.x), 0.008) * step(-0.06, p.y) * step(p.y, -0.025);
  vec3 color = wax * stick + vec3(0.1, 0.07, 0.05) * wick + vec3(1.0, 0.62, 0.22) * halo + mix(vec3(1.0, 0.5, 0.12), vec3(1.0, 0.95, 0.75), core) * core;
  gl_FragColor = vec4(color, clamp(max(stick, max(wick, max(core, halo))), 0.0, 1.0) * presence);
  #include <colorspace_fragment>
}`

/** Everything the forest only shows to people who wait long enough, or who come on the right day. */
export class Wonders {
  /** 1 while the whole forest believes the visitor has gone. */
  village = 0
  private readonly forest: Forest
  private readonly homes: Home[] = []
  /** The one that did not go out with the others. */
  private sleepless: Home | null = null
  private ruin: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null
  private candles: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null
  private readonly flames = new Float32Array(CANDLES).fill(1)
  /** The candle that always comes back, once all of them have been blown out, and the time it still needs. */
  private stubborn: { candle: number; wait: number } | null = null
  private constellation: THREE.Group | null = null
  private readonly meteors: Meteor[] = []
  private meteorTimer = 1.5
  private meteorsLeft = 0
  private occasion: Occasion | null = null

  constructor(forest: Forest) {
    this.forest = forest
  }

  get candlesLeft(): number {
    return this.occasion === "birthday" ? this.flames.reduce((sum, flame) => sum + (flame > 0.5 ? 1 : 0), 0) : 0
  }

  /** Lets one window stay lit, on the trunk of a tree that nothing hides: branches lose their leaves. */
  keepOne(): void {
    const { aspect } = this.forest
    const isInSight = ({ mesh, aside }: Home) => !aside && mesh.material.opacity > 0.3 && Math.abs(mesh.position.x) < aspect * 0.86 && Math.abs(mesh.position.y) < 0.74
    this.sleepless = this.homes.filter(isInSight).sort((a, b) => b.plant.layer - a.plant.layer || Math.abs(b.mesh.position.x) - Math.abs(a.mesh.position.x))[0] ?? null
  }

  get hasSleepless(): boolean {
    return this.sleepless !== null
  }

  /** Where the window that stayed lit is. */
  get lantern(): { x: number; y: number } | null {
    return this.sleepless && this.village === 0 ? this.sleepless.mesh.position : null
  }

  /** Where the flame that came back is. */
  get flame(): { x: number; y: number } | null {
    if (this.occasion !== "birthday" || !this.candles || !this.stubborn || this.flames[this.stubborn.candle] < 0.5) return null
    const position = this.candles.geometry.getAttribute("position")
    return { x: position.getX(this.stubborn.candle), y: position.getY(this.stubborn.candle) }
  }

  private buildVillage(): void {
    const maps = (["nobody", "someone", "nobody", "antlers"] as const).map((tenant) => colorTexture(paintHome(tenant)))
    const geometry = new THREE.PlaneGeometry(1, 1)
    for (const plant of this.forest.trees) {
      const count = 1 + Math.floor(Math.random() * 3.6)
      for (let i = 0; i < count; i++) {
        const mesh = new THREE.Mesh(geometry, flat(maps[Math.floor(Math.random() * maps.length)]))
        mesh.renderOrder = plant.mesh.renderOrder + 0.01
        mesh.frustumCulled = false
        this.forest.scene.add(mesh)
        this.homes.push({ mesh, plant, level: [0.1, 0.18, 0.31, 0.44][i] + Math.random() * 0.02, aside: i > 1 ? (Math.random() - 0.5) * 0.22 : 0, delay: Math.random(), phase: Math.random() * TAU, strength: 0.6 + plant.layer * 0.1 })
      }
    }
  }

  /** Raises the cabinet among the trees, or takes it away. */
  showRuin(isVisible: boolean): void {
    if (!isVisible) {
      if (this.ruin) this.ruin.visible = false
      this.forest.closeView()
      return
    }
    if (!this.ruin) {
      this.ruin = new THREE.Mesh(new THREE.PlaneGeometry(RUIN_CANVAS.width / RUIN_CANVAS.height, 1).translate(0, 0.5, 0), flat(colorTexture(paintRuin())))
      // In front of every tree, behind the last strip of grass.
      this.ruin.renderOrder = 44.5
      this.forest.scene.add(this.ruin)
    }
    this.ruin.visible = true
    this.ruin.scale.setScalar(this.forest.aspect < 0.8 ? 1.05 : 1.55)
    this.ruin.position.set(this.forest.aspect < 0.8 ? 0 : -this.forest.aspect * 0.36, -1.02, 0)
    this.forest.openView(this.ruin.position.x)
  }

  isOnRuin(x: number, y: number): boolean {
    if (!this.ruin?.visible || this.ruin.material.opacity < 0.5) return false
    const scale = this.ruin.scale.x
    return Math.abs(x - this.ruin.position.x) < scale * 0.27 && y > this.ruin.position.y && y < this.ruin.position.y + scale * 0.66
  }

  setOccasion(occasion: Occasion | null): void {
    this.occasion = occasion
    if (occasion === "birthday" && !this.candles) this.buildCandles()
    if (occasion?.includes("forty-two") && !this.constellation) this.buildConstellation()
    if (occasion === "four-two-forty-two") this.meteorsLeft = 42
    if (occasion === "birthday") this.flames.fill(1)
    this.stubborn = null
  }

  private buildCandles(): void {
    const { aspect } = this.forest
    const rows = aspect < 1 ? 4 : 2
    const positions = new Float32Array(CANDLES * 3)
    const phases = new Float32Array(CANDLES)
    for (let i = 0; i < CANDLES; i++) {
      const row = i % rows
      const column = Math.floor(i / rows)
      const columns = Math.ceil(CANDLES / rows)
      const x = (((column + 0.5 + row / rows) / (columns + 0.5)) * 2 - 1) * aspect * 0.93
      positions.set([x, (aspect < 1 ? -0.43 : -0.63) - row * (aspect < 1 ? 0.075 : 0.13) + Math.sin(i * 2.4) * 0.018, 0], i * 3)
      phases[i] = i * 1.7
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute("flame", new THREE.BufferAttribute(this.flames, 1))
    geometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1))
    const material = new THREE.ShaderMaterial({ uniforms: { time: { value: 0 }, size: { value: 1 }, presence: { value: 0 } }, vertexShader: CANDLE_VERTEX, fragmentShader: CANDLE_FRAGMENT, transparent: true, depthTest: false, depthWrite: false })
    this.candles = new THREE.Points(geometry, material)
    this.candles.frustumCulled = false
    this.candles.renderOrder = 44.6
    this.forest.scene.add(this.candles)
  }

  /** A quick gesture is a breath of wind. Returns true when it puts out the last candle. */
  blow(x: number, y: number, speed: number): boolean {
    if (this.occasion !== "birthday" || !this.candles || speed < 9) return false
    const before = this.candlesLeft
    const position = this.candles.geometry.getAttribute("position")
    for (let i = 0; i < CANDLES; i++) {
      const isClose = Math.abs(position.getX(i) - x) < 0.11 && Math.abs(position.getY(i) - y) < 0.2
      if (isClose && this.flames[i] > 0.5 && Math.random() < 0.8) this.flames[i] = 0
    }
    if (this.stubborn) {
      if (before && !this.candlesLeft) this.stubborn.wait = 1.2
      return false
    }
    if (!before || this.candlesLeft) return false
    // The one closest to the middle.
    const middles = Array.from({ length: CANDLES }, (_, i) => i).sort((a, b) => Math.abs(position.getX(a)) - Math.abs(position.getX(b)))
    this.stubborn = { candle: middles[0], wait: RELIGHT }
    return true
  }

  /** Forty-two stars, and the lines that every civilisation ends up drawing between them. */
  private buildConstellation(): void {
    const group = new THREE.Group()
    const points = figure42(CANDLES).map(([x, y], i) => new THREE.Vector3(x + Math.sin(i * 12.9) * 0.02, y + Math.sin(i * 7.7) * 0.02, 0))
    const material = { transparent: true, opacity: 0, depthTest: false, depthWrite: false }
    // The 4 is made of two strokes and the 2 of one: a line only joins neighbours.
    const segments = points.slice(1).flatMap((point, i) => (point.distanceTo(points[i]) < 0.3 ? [points[i], point] : []))
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segments), new THREE.LineBasicMaterial({ color: "#9fb4da", ...material }))
    const stars = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), new THREE.PointsMaterial({ color: "#fff4dc", size: 5 * Math.min(2, devicePixelRatio || 1), sizeAttenuation: false, map: colorTexture(paintStar()), blending: THREE.AdditiveBlending, ...material }))
    group.add(lines, stars)
    for (const object of [lines, stars]) {
      object.frustumCulled = false
      object.renderOrder = -0.5
    }
    this.constellation = group
    this.forest.scene.add(group)
  }

  private launchMeteor(): void {
    let meteor = this.meteors.find((candidate) => candidate.age > 1)
    if (!meteor) {
      if (this.meteors.length === METEORS) return
      const canvas = document.createElement("canvas")
      canvas.width = 256
      canvas.height = 8
      const context = canvas.getContext("2d")!
      const trail = context.createLinearGradient(0, 0, 256, 0)
      trail.addColorStop(0, "rgba(255,236,200,0)")
      trail.addColorStop(0.95, "rgba(255,240,214,0.9)")
      trail.addColorStop(1, "#ffffff")
      context.fillStyle = trail
      context.fillRect(0, 2, 256, 4)
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.012).translate(-0.27, 0, 0), flat(colorTexture(canvas), true))
      mesh.rotation.z = -0.5
      mesh.renderOrder = -0.4
      this.forest.scene.add(mesh)
      meteor = { mesh, age: 0, x: 0, y: 0 }
      this.meteors.push(meteor)
    }
    meteor.age = 0
    meteor.x = (Math.random() * 2 - 1.3) * this.forest.aspect
    meteor.y = 0.55 + Math.random() * 0.6
  }

  update(dt: number, time: number, warmth: number, ratio: number): void {
    const { forest } = this
    if (this.village > 0.01 && !this.homes.length) this.buildVillage()
    for (const home of this.homes) {
      const { mesh, plant } = home
      const isLit = home === this.sleepless || (plant !== forest.home && this.village > home.delay * 0.96 + 0.02)
      const flicker = 0.93 + Math.sin(time * 6 + home.phase) * 0.05
      mesh.material.opacity = lerp(mesh.material.opacity, isLit ? home.strength * flicker : 0, damping(isLit ? 2.5 : 9, dt))
      mesh.visible = mesh.material.opacity > 0.01
      if (!mesh.visible) continue
      const height = plant.mesh.scale.y
      mesh.position.set(plant.mesh.position.x + height * home.aside, plant.mesh.position.y + height * home.level, 0)
      mesh.scale.setScalar(height * (0.13 - plant.layer * 0.0075))
    }

    if (this.ruin?.visible) this.ruin.material.opacity = Math.min(1, this.ruin.material.opacity + dt / 4)

    if (this.stubborn && this.stubborn.wait > 0) {
      this.stubborn.wait -= dt
      if (this.stubborn.wait <= 0) this.flames[this.stubborn.candle] = 1
    }

    if (this.candles) {
      const { uniforms } = this.candles.material
      const goal = this.occasion === "birthday" ? 1 : 0
      uniforms.presence.value = clamp(uniforms.presence.value + (goal ? dt / 2 : -dt), 0, 1)
      uniforms.time.value = time
      uniforms.size.value = (forest.aspect < 1 ? 62 : 96) * ratio
      this.candles.visible = uniforms.presence.value > 0
      this.candles.geometry.getAttribute("flame").needsUpdate = true
    }

    if (this.constellation) {
      const isUp = this.occasion?.includes("forty-two")
      const [lines, stars] = this.constellation.children as [THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>, THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>]
      const scale = Math.min(0.42, forest.aspect * 0.42)
      this.constellation.scale.setScalar(scale)
      this.constellation.position.set(forest.aspect < 0.8 ? 0 : -forest.aspect * 0.62, 0.6, 0)
      stars.material.opacity = lerp(stars.material.opacity, isUp ? 0.95 - warmth * 0.2 : 0, damping(0.8, dt))
      lines.material.opacity = stars.material.opacity * 0.3
      stars.material.size = (5 + Math.sin(time * 1.3)) * ratio
    }

    if (this.occasion === "four-two-forty-two") {
      this.meteorTimer -= dt
      if (this.meteorTimer <= 0) {
        this.launchMeteor()
        // Forty-two in a row, then one every 4.2 seconds.
        this.meteorTimer = this.meteorsLeft-- > 0 ? 0.42 : 4.2
      }
    }
    for (const meteor of this.meteors) {
      meteor.age += dt / 0.9
      meteor.mesh.visible = meteor.age < 1
      const travel = reducedMotion ? 0.5 : meteor.age
      meteor.mesh.position.set(meteor.x + travel * 1.1, meteor.y - travel * 0.6, 0)
      meteor.mesh.material.opacity = Math.sin(Math.min(1, meteor.age) * Math.PI)
    }
  }
}

function paintStar(): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 32
  const context = canvas.getContext("2d")!
  const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16)
  glow.addColorStop(0, "#ffffff")
  glow.addColorStop(0.35, "rgba(255,244,220,0.85)")
  glow.addColorStop(1, "rgba(255,244,220,0)")
  context.fillStyle = glow
  context.fillRect(0, 0, 32, 32)
  return canvas
}
