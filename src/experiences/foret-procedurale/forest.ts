import * as THREE from "three"
import { figure42 } from "../../shared/figure.ts"
import { clamp, damping, lerp, smoothstep, TAU } from "../../shared/math.ts"
import { createRandom, type Random } from "../../shared/random.ts"
import { drawShard } from "../../shared/trail.ts"
import { BEAST_CANVAS, Beast } from "./beast.ts"
import { paintGround, paintTree, TREE_TEXTURE } from "./botany.ts"

const LAYERS = [
  { depth: 0.08, ground: -0.36, height: [0.55, 0.85], trees: 26, grass: 0.35 },
  { depth: 0.3, ground: -0.46, height: [0.85, 1.25], trees: 17, grass: 0.5 },
  { depth: 0.52, ground: -0.6, height: [1.2, 1.7], trees: 11, grass: 0.7 },
  { depth: 0.76, ground: -0.77, height: [1.7, 2.25], trees: 7, grass: 0.9 },
  { depth: 1, ground: -0.98, height: [2.3, 3.0], trees: 4, grass: 1 },
] as const
const VARIANTS = 9
const FIREFLIES = 90
/** Growth at which a tree has branches but no leaves. */
const DEAD_WOOD = 0.24
/** How much larger trees are after forty-two years. */
const GIANT = 1.35
const FOLIAGE = ["#e8973c", "#c9772f", "#d8593f", "#b4632f", "#e0a04a", "#8a7a45", "#a34a3c"]
const RARE_FOLIAGE = "#7cc4ff"
const UNDERGROWTH = ["#7d5a35", "#8a5a33", "#6b5a38", "#5c4630", "#46382c"]
/** Position of the sun, and how far each layer of trees stays from it. */
const SUN_SPOT = 0.286
const CLEARING = [0, 0.12, 0.2, 0.3, 0.42]

const PLANT_VERTEX = /* glsl */ `
uniform float time; uniform float wind; uniform vec2 pointer; uniform float push; uniform float bend; uniform float phase;
varying vec2 vUv; varying vec2 vWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  float height = uv.y * uv.y;
  float gust = sin(time * 0.9 + world.x * 1.7 + phase) * 0.6 + sin(time * 2.1 + world.x * 4.0 + phase * 2.0) * 0.25;
  world.x += height * bend * (gust * 0.03 + wind * 0.16);
  vec2 away = world.xy - pointer;
  world.x += height * bend * push * 0.11 * sign(away.x + 0.0001) * exp(-dot(away, away) * 2.6);
  vWorld = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`

const PLANT_FRAGMENT = /* glsl */ `
uniform sampler2D map; uniform float growth; uniform vec3 ink; uniform vec3 fog; uniform float haze; uniform vec3 foliage; uniform vec3 sunlight; uniform float warmth; uniform vec2 sun; uniform float depth;
varying vec2 vUv; varying vec2 vWorld;
void main() {
  vec4 data = texture2D(map, vUv);
  // The texture is premultiplied, otherwise soft edges would carry a wrong birth date.
  data.rgb /= max(data.a, 0.004);
  float alive = 1.0 - smoothstep(growth - 0.015, growth + 0.015, data.g);
  float alpha = data.a * alive;
  if (alpha < 0.02) discard;
  float leaf = step(0.5, data.b);
  // Backlight: what stands near the sun glows, what stands far from it is a silhouette.
  float glow = exp(-distance(vWorld, sun) * 1.15);
  float lit = warmth * mix(0.5, 0.2, depth) + warmth * glow * 0.85;
  vec3 wood = mix(ink, sunlight, data.r * data.r * lit * 0.8);
  vec3 leaves = mix(ink * 1.5, foliage, (0.12 + data.r * 0.95) * (0.12 + lit));
  leaves += sunlight * glow * warmth * data.r * data.r * 0.3;
  vec3 color = mix(mix(wood, leaves, leaf), fog, haze * mix(1.0, 0.72, leaf));
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}`

const SKY_FRAGMENT = /* glsl */ `
uniform float warmth; uniform float aspect; uniform vec2 sun; uniform float time; uniform float age;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vec2((vUv.x * 2.0 - 1.0) * aspect, vUv.y * 2.0 - 1.0);
  float h = clamp((p.y + 0.4) / 1.4, 0.0, 1.0);
  vec3 cold = mix(vec3(0.075, 0.1, 0.17), vec3(0.012, 0.018, 0.045), pow(h, 0.7));
  vec3 warm = mix(vec3(0.95, 0.47, 0.2), vec3(0.36, 0.14, 0.17), smoothstep(0.0, 0.38, h));
  warm = mix(warm, vec3(0.035, 0.05, 0.13), smoothstep(0.25, 0.95, h));
  vec3 color = mix(cold, warm, warmth);
  float d = length(p - sun);
  color += vec3(1.0, 0.6, 0.28) * exp(-d * 2.6) * (0.12 + 0.5 * warmth);
  // In forty-two years the sun will not have changed at all. This one read too many novels.
  float radius = mix(0.258, 0.47, age);
  color += vec3(0.8, 0.16, 0.08) * exp(-d * 1.7) * 0.4 * age;
  float disc = smoothstep(radius + 0.004, radius - 0.003, d);
  float boil = noise(p * 9.0 + time * 0.05) * 0.5 + noise(p * 21.0 - time * 0.04) * 0.3;
  color = mix(color, mix(vec3(0.42, 0.3, 0.27), mix(mix(vec3(1.0, 0.45, 0.16), vec3(1.0, 0.86, 0.56), boil + 0.25), mix(vec3(0.62, 0.1, 0.06), vec3(1.0, 0.42, 0.18), boil + 0.15), age), warmth), disc);
  float bands = smoothstep(0.45, 0.8, noise(vec2(p.x * 1.4 + time * 0.012, p.y * 9.0)));
  color = mix(color, color * 0.72 + vec3(0.05, 0.03, 0.05), bands * 0.4 * smoothstep(-0.3, 0.2, p.y));
  vec2 cell = floor(gl_FragCoord.xy / 3.0);
  color += step(0.9986, hash(cell)) * smoothstep(0.35, 0.9, h) * (0.35 + 0.65 * hash(cell + 3.0));
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`

export interface Plant {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  layer: number
  x: number
  baseY: number
  height: number
  /** Width of the drawing, negative when it is mirrored. */
  width: number
  growth: number
  /** Growth this plant will never exceed. */
  vigour: number
  pace: number
  stride: number
  walkPhase: number
  isTree: boolean
}

interface Walker {
  beast: Beast
  texture: THREE.CanvasTexture
  mesh: THREE.Mesh
  layer: number
  x: number
  direction: number
  scale: number
  pause: number
  moving: number
  threshold: number
  present: boolean
}

/** Layer of the tree, then its position across the clearing. */
export type PlantedTree = [layer: number, spot: number]

export const LAYER_COUNT = LAYERS.length

export interface ForestState {
  /** 0 frightened, 1 at peace. Drives growth, colour and animals. */
  calm: number
  /** Seconds since the last movement. */
  stillness: number
  wind: number
  push: number
  pointerX: number
  pointerY: number
  /** 1 when the fireflies have something to say. */
  gather: number
  /** 1 when night has fallen on the forest. */
  night: number
  /** 1 when forty-two years have gone by. */
  age: number
}

export class Forest {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10)
  /** Distance walked by the trees while nobody was looking. */
  walked = 0
  aspect = 1

  private readonly random: Random
  private readonly plants: Plant[] = []
  private readonly walkers: Walker[] = []
  private readonly textures: THREE.Texture[] = []
  private readonly sky: THREE.ShaderMaterial
  private readonly shared = { time: { value: 0 }, wind: { value: 0 }, pointer: { value: new THREE.Vector2() }, push: { value: 0 }, warmth: { value: 0 }, sunlight: { value: new THREE.Color("#ffb866") }, sun: { value: new THREE.Vector2(0.35, -0.1) } }
  private readonly fireflies: THREE.Points
  private readonly fireflySeeds: { x: number; y: number; phase: number; speed: number }[] = []
  private readonly eyes: { group: THREE.Group; phase: number; x: number }[] = []
  private readonly windowCanvas = document.createElement("canvas")
  private readonly windowTexture: THREE.CanvasTexture
  private readonly windowMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private windowPlant: Plant | null = null
  warmth = 0
  /** After forty-two years the trees have found their place, and stay there. */
  private isViewOpen = false
  private readonly figure = figure42(FIREFLIES)
  private span = 2

  constructor(seed: number) {
    this.random = createRandom(seed)
    for (let i = 0; i < VARIANTS; i++) this.textures.push(this.asTexture(paintTree(Math.floor(this.random() * 2 ** 31))))
    this.sky = new THREE.ShaderMaterial({
      uniforms: { warmth: this.shared.warmth, aspect: { value: 1 }, sun: this.shared.sun, time: this.shared.time, age: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: SKY_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    })
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.sky)
    sky.frustumCulled = false
    sky.renderOrder = -1
    this.scene.add(sky)
    this.populate()
    this.fireflies = this.createFireflies()
    this.createEyes()
    this.createWalkers()

    this.windowCanvas.width = this.windowCanvas.height = 160
    this.windowTexture = new THREE.CanvasTexture(this.windowCanvas)
    this.windowTexture.colorSpace = THREE.SRGBColorSpace
    this.windowMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.27), new THREE.MeshBasicMaterial({ map: this.windowTexture, transparent: true, opacity: 0, depthTest: false, depthWrite: false }))
    this.windowMesh.renderOrder = 49
    this.scene.add(this.windowMesh)
  }

  private asTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.NoColorSpace
    texture.anisotropy = 4
    texture.premultiplyAlpha = true
    return texture
  }

  private material(map: THREE.Texture, layer: number, bend: number, foliage: string): THREE.ShaderMaterial {
    const haze = (1 - LAYERS[layer].depth) ** 1.25 * 0.82
    return new THREE.ShaderMaterial({
      uniforms: {
        ...this.shared,
        map: { value: map },
        growth: { value: 0 },
        bend: { value: bend },
        phase: { value: this.random() * TAU },
        ink: { value: new THREE.Color("#070a14") },
        fog: { value: new THREE.Color() },
        haze: { value: haze },
        depth: { value: LAYERS[layer].depth },
        foliage: { value: new THREE.Color(foliage) },
      },
      vertexShader: PLANT_VERTEX,
      fragmentShader: PLANT_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
  }

  private populate(): void {
    LAYERS.forEach((layer, index) => {
      const texture = this.asTexture(paintGround(Math.floor(this.random() * 2 ** 31), layer.grass))
      texture.wrapS = THREE.RepeatWrapping
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 64, 4).translate(0, 0.5, 0), this.material(texture, index, 0.35, UNDERGROWTH[index]))
      strip.renderOrder = index * 10 + 5
      strip.frustumCulled = false
      this.scene.add(strip)
      this.plants.push({ mesh: strip, layer: index, x: 0, baseY: layer.ground - 0.34, height: 0.62, width: 1, growth: 0.02, vigour: 1, pace: 0.8, stride: 0, walkPhase: 0, isTree: false })
      for (let i = 0; i < layer.trees; i++) {
        const spot = ((i + 0.5 + (this.random() - 0.5) * 0.85) / layer.trees) * 2 - 1
        const gap = spot - SUN_SPOT
        this.addTree(index, Math.abs(gap) < CLEARING[index] ? SUN_SPOT + (gap < 0 ? -1 : 1) * CLEARING[index] * (1 + this.random() * 0.3) : spot)
      }
    })
  }

  private addTree(layer: number, spot: number): Plant {
    const { ground, height } = LAYERS[layer]
    const size = lerp(height[0], height[1], this.random())
    const texture = this.textures[Math.floor(this.random() * this.textures.length)]
    const foliage = this.random() < 0.045 ? RARE_FOLIAGE : FOLIAGE[Math.floor(this.random() * FOLIAGE.length)]
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 14).translate(0, 0.5, 0), this.material(texture, layer, 0.7 + this.random() * 0.6, foliage))
    mesh.renderOrder = layer * 10 + this.random() * 4
    mesh.frustumCulled = false
    this.scene.add(mesh)
    const flip = this.random() < 0.5 ? -1 : 1
    const width = (size * TREE_TEXTURE.width * flip) / TREE_TEXTURE.height
    mesh.scale.set(width, size, 1)
    const plant: Plant = {
      mesh,
      layer,
      x: spot,
      baseY: ground - 0.03 - this.random() * 0.04,
      height: size,
      width,
      growth: 0.05 + this.random() * 0.12,
      vigour: 1,
      pace: 0.6 + this.random() * 0.9,
      stride: (this.random() < 0.5 ? -1 : 1) * (0.6 + this.random() * 0.8),
      walkPhase: this.random() * TAU,
      isTree: true,
    }
    this.plants.push(plant)
    return plant
  }

  /** Layer and position of a tree planted at this point, or null when the point is in the sky. */
  spotAt(x: number, y: number): PlantedTree | null {
    if (y > LAYERS[0].ground + 0.12) return null
    const [closest] = LAYERS.map((layer, index) => ({ index, gap: Math.abs(layer.ground - y) })).sort((a, b) => a.gap - b.gap)
    return [closest.index, Math.round((x / this.span) * 1000) / 1000]
  }

  plant([layer, spot]: PlantedTree): void {
    const tree = this.addTree(layer, spot)
    tree.growth = 0
    tree.pace = 2.4
  }

  get trees(): Plant[] {
    return this.plants.filter((plant) => plant.isTree)
  }

  /** Lets the trees make the most of the time nobody was looking. */
  skip(seconds: number, state: ForestState): void {
    for (const plant of this.plants) {
      const goal = Math.min(plant.vigour, (plant.isTree ? 0.14 : 0.12) + state.calm * 0.9)
      plant.growth = Math.max(plant.growth, Math.min(goal, plant.growth + seconds * 0.055 * plant.pace))
      if (plant.isTree && seconds > 32 && !this.isViewOpen) {
        plant.x += (plant.stride * Math.min(seconds - 32, 60) * 0.05) / this.span
        if (Math.abs(plant.x) > 1.25) plant.x = -Math.sign(plant.x) * (2.5 - Math.abs(plant.x))
      }
    }
    if (seconds > 32 && !this.isViewOpen) this.walked += seconds
  }

  /** Opens a wide view from `x` to the sun: trunks step aside, and whatever still stands in front of the sun is dead wood. */
  openView(x: number): void {
    this.isViewOpen = true
    const sunX = this.shared.sun.value.x
    for (const plant of this.trees) {
      const margin = plant.layer * 0.2
      const left = plant.layer < 3 ? sunX - 0.5 : x - margin
      const right = sunX + 0.42 + margin
      const position = plant.x * this.span
      if (position > left && position < right) plant.x = (position < (left + right) / 2 ? left - Math.random() * 0.3 : right + Math.random() * 0.3) / this.span
      const reach = 0.42 + Math.abs(plant.width) * GIANT * 0.5
      plant.vigour = Math.abs(plant.x * this.span - sunX) < reach ? DEAD_WOOD : 1
      plant.growth = Math.min(plant.growth, plant.vigour)
    }
  }

  closeView(): void {
    this.isViewOpen = false
    for (const plant of this.trees) plant.vigour = 1
  }

  /** The tree with the lit window that hides the shard, while it can be seen. */
  get home(): Plant | null {
    return this.windowMesh.visible ? this.windowPlant : null
  }

  private createFireflies(): THREE.Points {
    const count = FIREFLIES
    for (let i = 0; i < count; i++) this.fireflySeeds.push({ x: this.random() * 2 - 1, y: this.random(), phase: this.random() * TAU, speed: 0.3 + this.random() * 0.7 })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    geometry.setAttribute("glow", new THREE.BufferAttribute(new Float32Array(count), 1))
    const points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { ratio: { value: 1 } },
        vertexShader: "attribute float glow; uniform float ratio; varying float vGlow; void main() { vGlow = glow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = (10.0 + 16.0 * glow) * ratio; }",
        fragmentShader: "varying float vGlow; void main() { float d = length(gl_PointCoord - 0.5); float a = exp(-d * d * 34.0) + smoothstep(0.1, 0.05, d); gl_FragColor = vec4(1.0, 0.83, 0.45, a * vGlow); }",
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    points.frustumCulled = false
    points.renderOrder = 38
    this.scene.add(points)
    return points
  }

  private createEyes(): void {
    const geometry = new THREE.CircleGeometry(0.0085, 16)
    for (let i = 0; i < 9; i++) {
      const group = new THREE.Group()
      const color = i % 3 ? "#ffd694" : "#9fd4ff"
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false })
      const gap = 0.011 + this.random() * 0.012
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(geometry, material)
        eye.position.x = side * gap
        eye.renderOrder = 28
        group.add(eye)
      }
      group.scale.setScalar(0.8 + this.random() * 0.9)
      group.position.y = -0.55 + this.random() * 0.75
      this.scene.add(group)
      this.eyes.push({ group, phase: this.random() * 20, x: this.random() * 2 - 1 })
    }
  }

  private createWalkers(): void {
    const plans = [
      { layer: 2, scale: 0.42, threshold: 0.42 },
      { layer: 1, scale: 0.27, threshold: 0.58 },
      { layer: 3, scale: 0.72, threshold: 0.8 },
    ]
    for (const plan of plans) {
      const beast = new Beast(Math.floor(this.random() * 2 ** 31), this.random() < 0.6 ? "#ffd694" : "#9fd4ff")
      const texture = new THREE.CanvasTexture(beast.canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, BEAST_CANVAS.height / BEAST_CANVAS.width).translate(0, 0.5, 0),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
      )
      mesh.renderOrder = plan.layer * 10 + 4.5
      mesh.visible = false
      mesh.frustumCulled = false
      this.scene.add(mesh)
      const direction = this.random() < 0.5 ? -1 : 1
      this.walkers.push({ beast, texture, mesh, ...plan, x: -direction * 2, direction, pause: 0, moving: 1, present: false })
    }
  }

  resize(aspect: number, ratio: number): void {
    this.aspect = aspect
    this.span = Math.max(1.15, aspect * 1.12)
    this.camera.left = -aspect
    this.camera.right = aspect
    this.camera.updateProjectionMatrix()
    this.sky.uniforms.aspect.value = aspect
    this.shared.sun.value.set(SUN_SPOT * this.span, -0.1)
    ;(this.fireflies.material as THREE.ShaderMaterial).uniforms.ratio.value = ratio
    for (const plant of this.plants) {
      if (plant.isTree) continue
      const width = this.span * 2.5
      plant.mesh.scale.set(width, plant.height, 1)
      const uv = plant.mesh.geometry.getAttribute("uv")
      const position = plant.mesh.geometry.getAttribute("position")
      for (let i = 0; i < uv.count; i++) uv.setX(i, (position.getX(i) + 0.5) * (width / (plant.height * 8)) + plant.layer * 0.37)
      uv.needsUpdate = true
    }
  }

  /** True when the point is on the lit window of the inhabited tree. */
  isOnWindow(x: number, y: number): boolean {
    return this.windowMesh.visible && this.windowMesh.material.opacity > 0.25 && Math.hypot(this.windowMesh.position.x - x, this.windowMesh.position.y - y) < 0.1
  }

  update(dt: number, time: number, state: ForestState, hideWindow: boolean): void {
    this.warmth = lerp(this.warmth, clamp(state.calm * 1.25, 0, 1) * (1 - state.night * 0.93), damping(1.1, dt))
    this.sky.uniforms.age.value = state.age
    this.shared.time.value = time
    this.shared.wind.value = state.wind
    this.shared.push.value = state.push
    this.shared.pointer.value.set(state.pointerX, state.pointerY)
    this.shared.warmth.value = this.warmth
    const fog = new THREE.Color("#141c30").lerp(new THREE.Color("#b5613a"), this.warmth)
    const isWalking = state.stillness > 32 && !this.isViewOpen
    if (isWalking) this.walked += dt

    for (const plant of this.plants) {
      const uniforms = plant.mesh.material.uniforms
      ;(uniforms.fog.value as THREE.Color).copy(fog)
      // Growing takes time, losing leaves does not.
      const goal = Math.min(plant.vigour, (plant.isTree ? 0.14 : 0.12) + state.calm * 0.9)
      const rate = goal > plant.growth ? 0.055 * plant.pace : 0.5
      plant.growth += clamp(goal - plant.growth, -rate * dt, rate * dt)
      uniforms.growth.value = plant.growth
      const depth = LAYERS[plant.layer].depth
      if (!plant.isTree) {
        plant.mesh.position.set(0, plant.baseY, 0)
        continue
      }
      let hop = 0
      let tilt = 0
      if (isWalking && plant.growth > 0.4) {
        const eagerness = clamp((state.stillness - 32) / 5, 0, 1)
        plant.walkPhase += dt * 3.4
        plant.x += (plant.stride * dt * 0.05 * eagerness * (0.4 + depth)) / this.span
        if (Math.abs(plant.x) > 1.25) plant.x = -Math.sign(plant.x) * 1.24
        hop = Math.abs(Math.sin(plant.walkPhase)) * 0.028 * plant.height * eagerness
        tilt = Math.sin(plant.walkPhase) * 0.045 * eagerness
      }
      const giant = lerp(1, GIANT, state.age)
      plant.mesh.scale.set(plant.width * giant, plant.height * giant, 1)
      plant.mesh.position.set(plant.x * this.span, plant.baseY + hop, 0)
      plant.mesh.rotation.z = tilt
    }
    this.updateFireflies(time, state)
    this.updateEyes(time, state)
    this.updateWalkers(dt, time, state, fog)
    this.updateWindow(dt, time, state, hideWindow)
  }

  private updateFireflies(time: number, state: ForestState): void {
    // A message is written in front of the trees, ordinary wandering happens between them.
    this.fireflies.renderOrder = state.gather > 0.05 ? 48 : 38
    const position = this.fireflies.geometry.getAttribute("position") as THREE.BufferAttribute
    const glow = this.fireflies.geometry.getAttribute("glow") as THREE.BufferAttribute
    this.fireflySeeds.forEach((seed, i) => {
      const x = seed.x * this.span + Math.sin(time * 0.3 * seed.speed + seed.phase) * 0.16
      const y = -0.75 + seed.y * 0.95 + Math.sin(time * 0.5 * seed.speed + seed.phase * 2) * 0.09
      position.setXYZ(i, x, y, 0)
      const awake = clamp((state.calm - 0.16 - (i / this.fireflySeeds.length) * 0.5) * 5, 0, 1)
      const shine = awake * Math.max(0, Math.sin(time * seed.speed * 1.7 + seed.phase)) ** 2
      // Each firefly takes its place in the figure in its own time.
      const settled = smoothstep(0, 1, clamp(state.gather * 1.8 - seed.speed * 0.8, 0, 1))
      if (settled > 0) {
        const [figureX, figureY] = this.figure[i]
        const size = Math.min(0.56, this.aspect * 0.8)
        position.setXYZ(i, lerp(x, figureX * size + Math.sin(time * 2 + seed.phase) * 0.006, settled), lerp(y, 0.1 + figureY * size + Math.cos(time * 1.7 + seed.phase) * 0.006, settled), 0)
      }
      glow.setX(i, lerp(shine, 0.78 + 0.22 * Math.sin(time * 3 + seed.phase), settled))
    })
    position.needsUpdate = true
    glow.needsUpdate = true
  }

  private updateEyes(time: number, state: ForestState): void {
    this.eyes.forEach((eye, i) => {
      const x = eye.x * this.span
      const near = Math.hypot(x - state.pointerX, eye.group.position.y - state.pointerY)
      const awake = clamp((state.calm - 0.3 - i * 0.05) * 6, 0, 1) * clamp((near - 0.18) * 6, 0, 1)
      const blink = (time + eye.phase) % (3 + (i % 4)) < 0.14 ? 0.06 : 1
      eye.group.position.x = x
      eye.group.visible = awake > 0.02
      eye.group.scale.y = eye.group.scale.x * blink * Math.min(1, awake * 1.5)
    })
  }

  private updateWalkers(dt: number, time: number, state: ForestState, fog: THREE.Color): void {
    for (const walker of this.walkers) {
      const isStartled = state.calm < walker.threshold - 0.14
      if (!walker.present) {
        if (state.calm < walker.threshold || state.stillness < 6) continue
        walker.present = true
        walker.direction = Math.random() < 0.5 ? -1 : 1
        walker.x = -walker.direction * (this.aspect + walker.scale * 0.6)
      }
      walker.pause -= dt
      if (walker.pause < -5 - walker.scale * 4) walker.pause = 3 + Math.random() * 4
      const pace = isStartled ? 2.6 : walker.pause > 0 ? 0 : 1
      walker.moving = lerp(walker.moving, Math.min(1.6, pace), damping(isStartled ? 9 : 2.5, dt))
      walker.x += walker.direction * walker.moving * walker.scale * 0.17 * dt * (isStartled ? 3 : 1)
      if (Math.abs(walker.x) > this.aspect + walker.scale * 0.7) {
        walker.present = false
        walker.mesh.visible = false
        continue
      }
      const { depth, ground } = LAYERS[walker.layer]
      const haze = (1 - depth) ** 1.25 * 0.7
      const ink = new THREE.Color("#070a14").lerp(fog, haze)
      walker.beast.draw(dt, walker.moving, isStartled || walker.pause > 0, `#${ink.getHexString()}`, time)
      walker.texture.needsUpdate = true
      walker.mesh.visible = true
      walker.mesh.position.set(walker.x, ground - 0.05, 0)
      walker.mesh.scale.set(walker.scale * 1.35 * walker.direction, walker.scale * 1.35, 1)
    }
  }

  /** Someone lives in one of the front trees, chosen each time among those that nothing hides. */
  private chooseHome(): Plant | null {
    const trees = this.plants.filter((plant) => plant.isTree && plant.growth > 0.3)
    const isInSight = (plant: Plant) => Math.abs(plant.x * this.span) < this.aspect * 0.88
    const front = trees.filter((plant) => plant.layer === LAYERS.length - 1)
    const candidates = front.some(isInSight) ? front.filter(isInSight) : front
    return candidates.sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0] ?? null
  }

  private updateWindow(dt: number, time: number, state: ForestState, hidden: boolean): void {
    // It takes a while to light up and lingers long enough to be reached.
    const goal = !hidden && state.stillness > 18 ? 1 : 0
    const { material } = this.windowMesh
    if (goal && material.opacity < 0.01) this.windowPlant = this.chooseHome()
    material.opacity += clamp(goal - material.opacity, -dt / 9, dt / 5)
    const plant = this.windowPlant
    this.windowMesh.visible = plant !== null && material.opacity > 0.01 && !hidden
    if (!this.windowMesh.visible || !plant) return
    this.windowMesh.position.set(plant.mesh.position.x, plant.mesh.position.y + plant.height * 0.14, 0)
    this.windowMesh.rotation.z = plant.mesh.rotation.z
    const context = this.windowCanvas.getContext("2d")!
    context.clearRect(0, 0, 160, 160)
    context.save()
    context.beginPath()
    context.moveTo(52, 118)
    context.lineTo(52, 72)
    context.arc(80, 72, 28, Math.PI, 0)
    context.lineTo(108, 118)
    context.closePath()
    context.shadowColor = "#ffb14a"
    context.shadowBlur = 26 + Math.sin(time * 9) * 3
    context.fillStyle = "#ffcf7d"
    context.fill()
    context.shadowBlur = 0
    context.lineWidth = 5
    context.strokeStyle = "#1a0f08"
    context.stroke()
    context.restore()
    drawShard(context, 82, 86, 14, time)
    this.windowTexture.needsUpdate = true
  }
}
