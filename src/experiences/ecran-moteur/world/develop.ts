import * as THREE from "three"

const FRAME = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/** Halves a picture. The first time, only what is bright is kept, and lonely sparks are calmed down. */
const SHRINK = /* glsl */ `
uniform sampler2D source; uniform vec2 texel; uniform float threshold; varying vec2 vUv;
vec3 take(vec2 o) { return min(texture2D(source, vUv + o * texel).rgb, vec3(40.0)); }
vec3 keep(vec3 c) {
  if (threshold <= 0.0) return c;
  float level = max(c.r, max(c.g, c.b));
  float soft = clamp(level - threshold * 0.5, 0.0, threshold); soft = soft * soft / (2.0 * threshold + 1e-4);
  return c * max(soft, level - threshold) / max(level, 1e-4);
}
vec3 calm(vec3 c) { return threshold > 0.0 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25) : c; }
void main() {
  vec3 a = take(vec2(-2, 2)), b = take(vec2(0, 2)), c = take(vec2(2, 2)), d = take(vec2(-2, 0)), e = take(vec2(0)), f = take(vec2(2, 0));
  vec3 g = take(vec2(-2, -2)), h = take(vec2(0, -2)), i = take(vec2(2, -2)), j = take(vec2(-1, 1)), k = take(vec2(1, 1)), l = take(vec2(-1, -1)), m = take(vec2(1, -1));
  vec3 sum = calm(keep((j + k + l + m) * 0.25)) * 0.5 + calm(keep((a + b + d + e) * 0.25)) * 0.125 + calm(keep((b + c + e + f) * 0.25)) * 0.125 + calm(keep((d + e + g + h) * 0.25)) * 0.125 + calm(keep((e + f + h + i) * 0.25)) * 0.125;
  gl_FragColor = vec4(sum, 1.0);
}`

/** Doubles it back, softly. */
const SPREAD = /* glsl */ `
uniform sampler2D source; uniform vec2 texel; uniform float share; varying vec2 vUv;
void main() {
  vec3 sum = texture2D(source, vUv).rgb * 4.0;
  sum += (texture2D(source, vUv + vec2(texel.x, 0)).rgb + texture2D(source, vUv - vec2(texel.x, 0)).rgb + texture2D(source, vUv + vec2(0, texel.y)).rgb + texture2D(source, vUv - vec2(0, texel.y)).rgb) * 2.0;
  sum += texture2D(source, vUv + texel).rgb + texture2D(source, vUv - texel).rgb + texture2D(source, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(source, vUv + vec2(-texel.x, texel.y)).rgb;
  gl_FragColor = vec4(sum / 16.0 * share, 1.0);
}`

/** Halo, film curve, darker corners, a little grain. */
const PRINT = /* glsl */ `
uniform sampler2D source; uniform sampler2D halo; uniform float strength; uniform float exposure; uniform float time; uniform vec2 center; uniform float aspect; varying vec2 vUv;
vec3 film(vec3 v) {
  v = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v;
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0);
}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec3 color = texture2D(source, vUv).rgb + texture2D(halo, vUv).rgb * strength;
  vec2 away = (vUv - center) * vec2(aspect, 1.0);
  color *= exposure * mix(1.0, 0.42, smoothstep(0.35, 1.25, length(away)));
  color = film(color * 1.25);
  color = mix(color * 12.92, 1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));
  float speck = grain(gl_FragCoord.xy + fract(time * 7.0) * 61.0) - 0.5;
  color += speck * (0.028 * (1.0 - color) + 0.006);
  gl_FragColor = vec4(color, 1.0);
}`

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader: FRAME, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra })

export interface Look {
  exposure: number
  halo: number
  time: number
  /** Middle of the picture, from 0 to 1. */
  center: THREE.Vector2
}

/** What is looked at, and from where. */
export interface Shot {
  scene: THREE.Scene
  camera: THREE.Camera
}

/** A picture laid over another one. Under the things of the front scene, or over all of them. */
const LAID = "uniform sampler2D ghost; uniform float share; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(ghost, vUv).rgb, share); }"

/** Lets the page breathe between two heavy things. */
export const nextFrame = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 24))

/**
 * Takes the picture with its whole range of light, then prints it: halo, film curve, vignette, grain.
 * What is far away is taken first, and used as a backdrop: depth is never shared between a hand and a galaxy.
 */
export class Darkroom {
  private readonly plate: THREE.WebGLRenderTarget
  private readonly backdrop: THREE.WebGLRenderTarget
  private readonly ghost: THREE.WebGLRenderTarget
  private readonly stamp: THREE.WebGLRenderTarget
  private readonly probe = new THREE.PerspectiveCamera(50, 1, 0.1, 50)
  /** Stands in for the light of the screen: one lamp more or less, and every material has to be prepared again. */
  private readonly understudy = new THREE.SpotLight("#ffffff", 0)
  private readonly halves: THREE.WebGLRenderTarget[]
  private readonly sheet: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly shrink = pass(SHRINK, { source: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 0 } })
  private readonly spread = pass(SPREAD, { source: { value: null }, texel: { value: new THREE.Vector2() }, share: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true })
  private readonly print = pass(PRINT, { source: { value: null }, halo: { value: null }, strength: { value: 1 }, exposure: { value: 1 }, time: { value: 0 }, center: { value: new THREE.Vector2(0.5, 0.5) }, aspect: { value: 1 } })
  private readonly laid: Record<string, THREE.IUniform>
  private readonly under: THREE.Mesh
  private readonly over: THREE.Mesh

  private readonly renderer: THREE.WebGLRenderer

  constructor(renderer: THREE.WebGLRenderer, samples: number, levels: number) {
    this.renderer = renderer
    const options: THREE.RenderTargetOptions = { type: THREE.HalfFloatType, depthBuffer: false }
    this.plate = new THREE.WebGLRenderTarget(1, 1, { ...options, depthBuffer: true, samples })
    this.backdrop = new THREE.WebGLRenderTarget(1, 1, { ...options, depthBuffer: true, samples })
    this.ghost = new THREE.WebGLRenderTarget(1, 1, { ...options, depthBuffer: true, samples: 2 })
    this.stamp = new THREE.WebGLRenderTarget(16, 16, { ...options, depthBuffer: true, samples })
    this.probe.position.set(0.3, 0.8, 2)
    this.probe.lookAt(0.5, -0.4, 0)
    this.probe.updateMatrixWorld()
    this.halves = Array.from({ length: levels }, () => new THREE.WebGLRenderTarget(1, 1, options))
    const triangle = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    this.sheet = new THREE.Mesh(triangle, this.print)
    this.sheet.frustumCulled = false
    this.laid = { ghost: { value: this.ghost.texture }, share: { value: 0 } }
    const mix = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const
    // Drawn with what is opaque, so that it stays behind.
    this.under = new THREE.Mesh(triangle, pass(LAID, this.laid, { ...mix, transparent: false }))
    this.over = new THREE.Mesh(triangle, pass(LAID, this.laid, { ...mix, transparent: true }))
    this.under.renderOrder = -100
    this.over.renderOrder = 1000
    this.under.frustumCulled = this.over.frustumCulled = false
  }

  /** Gets the materials of a thing ready for this film, then takes a tiny picture of it: the first one is always the slowest. */
  async rehearse(thing: THREE.Object3D, scene: THREE.Scene): Promise<void> {
    const { renderer, plate, stamp, probe } = this
    renderer.setRenderTarget(plate)
    const ready = this.withLamp(scene, () => renderer.compileAsync(thing, probe, scene))
    renderer.setRenderTarget(null)
    await ready
    // Gone in the meantime: somebody started over.
    if (thing.parent !== scene) return
    const others = scene.children.filter((child) => child !== thing && child.visible && !(child instanceof THREE.Light))
    for (const other of others) other.visible = false
    thing.visible = true
    renderer.setRenderTarget(stamp)
    this.withLamp(scene, () => renderer.render(scene, probe))
    renderer.setRenderTarget(null)
    thing.visible = false
    for (const other of others) other.visible = true
  }

  /** Does something as if the device were in the scene, even when it is elsewhere. */
  private withLamp<T>(scene: THREE.Scene, work: () => T): T {
    let isThere = false
    scene.traverseVisible((part) => void (isThere ||= part instanceof THREE.SpotLight))
    if (!isThere) scene.add(this.understudy)
    const result = work()
    if (!isThere) scene.remove(this.understudy)
    return result
  }

  /** The same for a whole scene, one thing after the other, with time to breathe in between. `isStage` is for the scenes the device goes through. */
  async rehearseAll({ scene, camera }: Shot, isStage = false): Promise<void> {
    const { renderer, plate, stamp } = this
    const play = <T>(work: () => T): T => (isStage ? this.withLamp(scene, work) : work())
    renderer.setRenderTarget(plate)
    const ready = play(() => renderer.compileAsync(scene, camera))
    renderer.setRenderTarget(null)
    await ready
    const parts: THREE.Object3D[] = []
    scene.traverse((part) => {
      if (part instanceof THREE.Mesh || part instanceof THREE.Points) parts.push(part)
    })
    for (let i = 0; i < parts.length; i += 3) {
      await nextFrame()
      const few = parts.slice(i, i + 3)
      const hidden = parts.filter((part) => !few.includes(part) && part.layers.test(camera.layers))
      const parents = new Set<THREE.Object3D>()
      for (const part of few) part.traverseAncestors((parent) => void (parent.visible || parents.add(parent)))
      const seen = few.map((part) => [part, part.visible, part.frustumCulled] as const)
      for (const part of hidden) part.layers.disable(0)
      for (const parent of parents) parent.visible = true
      for (const part of few) [part.visible, part.frustumCulled] = [true, false]
      renderer.setRenderTarget(stamp)
      play(() => renderer.render(scene, camera))
      renderer.setRenderTarget(null)
      for (const part of hidden) part.layers.enable(0)
      for (const parent of parents) parent.visible = false
      for (const [part, visible, culled] of seen) [part.visible, part.frustumCulled] = [visible, culled]
    }
  }

  setSize(width: number, height: number): void {
    this.plate.setSize(width, height)
    this.backdrop.setSize(width, height)
    this.ghost.setSize(Math.round(width * 0.7), Math.round(height * 0.7))
    this.halves.forEach((half, i) => half.setSize(Math.max(2, Math.round(width / 2 ** (i + 1))), Math.max(2, Math.round(height / 2 ** (i + 1)))))
    this.print.uniforms.aspect.value = width / height
  }

  /** Takes what is behind everything. */
  takeBackdrop({ scene, camera }: Shot): void {
    this.renderer.setRenderTarget(this.backdrop)
    this.renderer.render(scene, camera)
  }

  /** Takes a picture that will be seen through another one. */
  takeGhost({ scene, camera }: Shot): void {
    this.renderer.setRenderTarget(this.ghost)
    this.renderer.render(scene, camera)
  }

  /** `ghost` is how much of the ghost is seen, and whether it goes over the things of the scene or behind them. */
  render({ scene, camera }: Shot, { exposure, halo, time, center }: Look, hasBackdrop = false, ghost: { share: number; isOver: boolean } | null = null): void {
    const { renderer, plate, halves, shrink, spread, print } = this
    scene.background = hasBackdrop ? this.backdrop.texture : null
    const sheet = ghost && (ghost.isOver ? this.over : this.under)
    if (sheet) {
      this.laid.share.value = ghost.share
      scene.add(sheet)
    }
    renderer.setRenderTarget(plate)
    renderer.render(scene, camera)
    if (sheet) scene.remove(sheet)
    renderer.autoClear = false
    let from = plate
    halves.forEach((to, i) => {
      shrink.uniforms.source.value = from.texture
      shrink.uniforms.texel.value.set(1 / from.width, 1 / from.height)
      shrink.uniforms.threshold.value = i ? 0 : 0.9
      this.expose(shrink, to)
      from = to
    })
    for (let i = halves.length - 1; i > 0; i--) {
      spread.uniforms.source.value = halves[i].texture
      spread.uniforms.texel.value.set(1 / halves[i].width, 1 / halves[i].height)
      spread.uniforms.share.value = 0.72
      this.expose(spread, halves[i - 1])
    }
    print.uniforms.source.value = plate.texture
    print.uniforms.halo.value = halves[0].texture
    print.uniforms.strength.value = halo / halves.length
    print.uniforms.exposure.value = exposure
    print.uniforms.time.value = time
    print.uniforms.center.value.copy(center)
    this.expose(print, null)
    renderer.autoClear = true
  }

  private expose(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.sheet.material = material
    this.renderer.setRenderTarget(target)
    this.renderer.render(this.sheet, this.eye)
  }
}
