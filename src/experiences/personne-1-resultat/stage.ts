import * as THREE from "three"
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js"
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js"
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js"
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js"
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js"
import { INK_LAYER, type World } from "./kit.ts"

const TINTS = 256

/** Renders a world, then draws the outlines of what is lit over it. */
class InkPass extends Pass {
  world: World | null = null
  readonly camera: THREE.PerspectiveCamera
  /** Drawn last, straight over the picture. */
  above: THREE.Scene | null = null
  veil = 0
  readonly veilColor = new THREE.Color(0)
  private readonly colors = new Float32Array(TINTS * 4)
  private readonly tints = new THREE.DataTexture(this.colors, TINTS, 1, THREE.RGBAFormat, THREE.FloatType)
  private readonly picture = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
  private readonly info = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  private readonly quad: FullScreenQuad
  private readonly material: THREE.ShaderMaterial

  constructor(camera: THREE.PerspectiveCamera) {
    super()
    this.camera = camera
    this.material = new THREE.ShaderMaterial({
      uniforms: { tPicture: { value: this.picture.texture }, tInfo: { value: this.info.texture }, tTints: { value: this.tints }, uPixel: { value: new THREE.Vector2() }, uInk: { value: 1 }, uPainted: { value: 0 }, uVeil: { value: 0 }, uVeilColor: { value: new THREE.Color(0) }, uWhite: { value: 0 }, uTime: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `varying vec2 vUv;
uniform sampler2D tPicture, tInfo, tTints; uniform vec2 uPixel; uniform float uInk, uPainted, uVeil, uWhite, uTime; uniform vec3 uVeilColor;
vec4 infoAt(vec2 shift) { vec4 i = texture2D(tInfo, vUv + shift * uPixel * uInk); if (i.a <= 0.0) i.a = 9999.0; return i; }
vec3 lineBetween(vec4 a, vec4 b) {
  float id = a.a < b.a ? a.b : b.b;
  float edge = abs(a.b - b.b) > 0.5 ? 1.0 : max(smoothstep(0.35, 0.8, distance(a.rg, b.rg)), smoothstep(0.05, 0.12, abs(a.a - b.a) / min(a.a, b.a)) );
  return texture2D(tTints, vec2((id + 0.5) / ${TINTS}.0, 0.5)).rgb * edge;
}
vec3 brushed(vec2 uv) {
  vec3 best = vec3(0.0); float calmest = 1e9;
  for (int side = 0; side < 4; side++) {
    vec2 way = vec2(side == 0 || side == 2 ? -1.0 : 1.0, side < 2 ? -1.0 : 1.0);
    vec3 sum = vec3(0.0), squares = vec3(0.0);
    for (int x = 0; x < 5; x++) for (int y = 0; y < 5; y++) {
      vec3 c = min(texture2D(tPicture, uv + vec2(float(x), float(y)) * way * uPixel * uPainted).rgb, vec3(6.0));
      sum += c; squares += c * c;
    }
    sum /= 25.0; vec3 spread = abs(squares / 25.0 - sum * sum); float noise = (spread.r + spread.g + spread.b) / (0.02 + dot(sum, sum));
    if (noise < calmest) { calmest = noise; best = sum; }
  }
  return best;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 color = uPainted > 0.0 ? brushed(vUv) : texture2D(tPicture, vUv).rgb;
  vec4 here = infoAt(vec2(0.0));
  vec3 ink = max(max(lineBetween(here, infoAt(vec2(1.0, 0.0))), lineBetween(here, infoAt(vec2(0.0, 1.0)))), max(lineBetween(here, infoAt(vec2(-1.0, 0.0))), lineBetween(here, infoAt(vec2(0.0, -1.0)))));
  color = uWhite > 0.5 ? color * (1.0 - min(vec3(1.0), ink.ggg * 1.7)) : color + ink;
  color *= 1.0 - (uWhite > 0.5 ? 0.12 : 0.45) * smoothstep(0.35, 0.95, length((vUv - 0.5) * vec2(1.0, 0.9)) * 1.25);
  color += (hash(vUv * 913.0 + fract(uTime)) - 0.5) * 0.006;
  gl_FragColor = vec4(mix(max(color, 0.0), uVeilColor, uVeil), 1.0);
}`,
    })
    this.quad = new FullScreenQuad(this.material)
  }

  override setSize(width: number, height: number): void {
    this.picture.setSize(width, height)
    this.info.setSize(width, height)
    this.material.uniforms.uPixel.value.set(1 / width, 1 / height)
    this.material.uniforms.uInk.value = Math.max(1, Math.min(2, height / 1100))
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget): void {
    const { world, camera } = this
    if (!world) return
    this.colors.fill(0)
    // Walls and ground are never quite invisible.
    this.colors.set([0.03, 0.03, 0.026, 1], 4)
    for (const { id, lit, isMemory } of world.things.values()) {
      const bright = lit * (world.isPainted ? 0 : 0.07)
      this.colors.set(isMemory ? [bright * 0.6, bright * 0.75, bright] : [bright, bright * 0.85, bright * 0.4], id * 4)
    }
    this.tints.needsUpdate = true
    renderer.setRenderTarget(this.picture)
    renderer.clear()
    camera.layers.set(0)
    renderer.render(world.scene, camera)
    const { background, environment } = world.scene
    world.scene.background = null
    camera.layers.set(INK_LAYER)
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(this.info)
    renderer.clear()
    renderer.render(world.scene, camera)
    renderer.shadowMap.autoUpdate = true
    world.scene.background = background
    world.scene.environment = environment
    camera.layers.set(0)
    const { uniforms } = this.material
    uniforms.uPainted.value = world.isPainted ? Math.max(1, this.picture.height / 900) : 0
    uniforms.uVeil.value = this.veil
    uniforms.uVeilColor.value.copy(this.veilColor)
    uniforms.uWhite.value = world.isWhite ? 1 : 0
    uniforms.uTime.value = (performance.now() / 1000) % 10
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    this.quad.render(renderer)
    if (!this.above) return
    // Over the brush strokes, which would sweep it away.
    const { autoClear } = renderer
    renderer.autoClear = false
    renderer.render(this.above, camera)
    renderer.autoClear = autoClear
  }
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.05, 1200)
  readonly size = { width: 1, height: 1 }
  /** What floats over every world. */
  set above(scene: THREE.Scene) {
    this.inkPass.above = scene
  }
  private readonly composer: EffectComposer
  private readonly inkPass: InkPass
  private readonly bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.65, 1.05)
  private readonly glints: THREE.Texture
  private readonly sheet = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 })
  private readonly copier = new FullScreenQuad(new THREE.MeshBasicMaterial({ map: this.sheet.texture, toneMapped: false }))
  /** Fewer pixels on the machines that struggle. */
  private sharpness = 1
  private slowness = 0

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance" })
    this.renderer.setClearColor(0, 0)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.15
    const maker = new THREE.PMREMGenerator(this.renderer)
    this.glints = maker.fromScene(new RoomEnvironment(), 0.03).texture
    maker.dispose()
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }))
    this.inkPass = new InkPass(this.camera)
    this.composer.addPass(this.inkPass)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    new ResizeObserver(() => this.fit()).observe(canvas)
    this.fit()
  }

  get world(): World | null {
    return this.inkPass.world
  }
  set world(world: World | null) {
    this.inkPass.world = world
    if (!world) return
    world.scene.environment = this.glints
    world.scene.environmentIntensity = world.isPainted ? 0.1 : 0.22
    this.bloom.strength = world.bloom
  }
  /** Hides everything, in black or in white. */
  cover(amount: number, isWhite: boolean): void {
    this.inkPass.veil = amount
    this.inkPass.veilColor.setScalar(isWhite ? 3 : 0)
  }

  /** Gets a world ready before anybody sees it: otherwise the first thing to light up freezes the page. */
  async prepare(world: World): Promise<void> {
    world.scene.environment = this.glints
    await this.renderer.compileAsync(world.scene, this.camera)
    world.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return
      for (const texture of [object.material.map, object.material.bumpMap, object.material.emissiveMap]) if (texture instanceof THREE.CanvasTexture) this.renderer.initTexture(texture)
    })
  }

  /** Of the same kind as the real picture, or nothing would be gained. */
  private readonly backstage = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 })
  /** Draws something once where nobody sees it. The first time is always slow, however well it has been prepared. */
  rehearse(object: THREE.Object3D): void {
    const { renderer } = this
    const before = new Map<THREE.Object3D, [isVisible: boolean, isCulled: boolean]>()
    object.traverse((part) => {
      before.set(part, [part.visible, part.frustumCulled])
      Object.assign(part, { visible: true, frustumCulled: false })
    })
    // It is lent to an empty scene, without leaving its own.
    const alone = new THREE.Scene()
    alone.children.push(object)
    const target = renderer.getRenderTarget()
    renderer.setRenderTarget(this.backstage)
    renderer.render(alone, this.camera)
    renderer.setRenderTarget(target)
    alone.children.length = 0
    for (const [part, [visible, frustumCulled]] of before) Object.assign(part, { visible, frustumCulled })
  }

  private fit(): void {
    const canvas = this.renderer.domElement
    const [width, height] = [canvas.clientWidth, canvas.clientHeight]
    if (!width || !height) return
    Object.assign(this.size, { width, height })
    this.renderer.setPixelRatio(Math.min(1.75, devicePixelRatio || 1) * this.sharpness)
    this.renderer.setSize(width, height, false)
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.composer.setSize(width, height)
    this.camera.aspect = width / height
  }

  /** What is on screen right now, as an image that can be kept. */
  still(): HTMLCanvasElement {
    this.render(0)
    const { domElement } = this.renderer
    const image = document.createElement("canvas")
    Object.assign(image, { width: domElement.width, height: domElement.height })
    image.getContext("2d")!.drawImage(domElement, 0, 0)
    return image
  }

  /** Gives up some pixels when the machine cannot follow. */
  private spare(dt: number): void {
    this.slowness = dt > 0.026 && dt < 0.2 ? this.slowness + dt : Math.max(0, this.slowness - dt * 2)
    if (this.slowness < 2.5 || this.sharpness < 0.55) return
    this.slowness = 0
    this.sharpness *= 0.8
    this.fit()
  }

  render(dt: number): void {
    this.spare(dt)
    const { near = 0.05, far = 1200 } = this.world?.view ?? {}
    Object.assign(this.camera, { near, far })
    // The words are written at the bottom: what matters is a little higher than the middle.
    const { width, height } = this.size
    this.camera.setViewOffset(width, height, 0, height * 0.07, width, height)
    this.camera.updateProjectionMatrix()
    this.composer.render(dt)
  }

  /** Everything there is to see from a point, all around. */
  lookAround(world: World, from: THREE.Vector3, target: THREE.WebGLCubeRenderTarget, without: THREE.Object3D[] = []): void {
    const eye = new THREE.CubeCamera(0.05, 400, target)
    eye.position.copy(from)
    const seen = without.map((object) => object.visible)
    without.forEach((object) => (object.visible = false))
    world.scene.environment = this.glints
    world.scene.environmentIntensity = 0.22
    const { toneMapping } = this.renderer
    this.renderer.toneMapping = THREE.NoToneMapping
    eye.update(this.renderer, world.scene)
    this.renderer.toneMapping = toneMapping
    without.forEach((object, i) => (object.visible = seen[i]))
  }

  /** What a world looks like from a point, as a flat picture. One that shows itself needs a sheet to be drawn on first. */
  photograph(world: World, camera: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget, isSelf: boolean): void {
    if (isSelf) this.sheet.setSize(target.width, target.height)
    const { near, far } = world.view
    if (camera.near !== near || camera.far !== far) (Object.assign(camera, { near, far }), camera.updateProjectionMatrix())
    world.scene.environment = this.glints
    world.scene.environmentIntensity = 0.1
    const { toneMapping } = this.renderer
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.setRenderTarget(isSelf ? this.sheet : target)
    this.renderer.clear()
    this.renderer.render(world.scene, camera)
    if (isSelf) {
      this.renderer.setRenderTarget(target)
      this.copier.render(this.renderer)
    }
    this.renderer.setRenderTarget(null)
    this.renderer.toneMapping = toneMapping
  }
}
