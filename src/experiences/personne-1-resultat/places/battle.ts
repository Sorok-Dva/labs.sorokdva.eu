import * as THREE from "three"
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js"
import type { Spot, Vec } from "../kit.ts"
import { flashAt, redAt } from "./battle-crowd.ts"
import { Hall } from "./battle-hall.ts"
import { Canvas, Shade } from "./battle-ink.ts"
import { createStrokes, createUniforms, type Uniforms, WEIGHTLESS } from "./battle-light.ts"
import { People } from "./battle-people.ts"
import { Squall } from "./battle-storm.ts"
import { Tape } from "./battle-tape.ts"
import { unpack } from "./packs.ts"

/** From this shape on, the whole width of the video is shown. Narrower windows come closer to the one who speaks. */
const WIDE = 1.5
/** How many people there are, besides those of the first rows. */
const [CROWD, SMALL_CROWD] = [520, 260]

/** Where his lamp hangs. */
const [AHEAD, BESIDE] = [[1.7, 3.5, 1.5], [-2, 3.6, 1.4]] satisfies Vec[]

const PLAIN = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }"
/** Gathers what is around each point, in a disc: small lamps become moons. */
const discOf = (taps: number, spread: string, isLast = false): string => `${isLast ? WEIGHTLESS : ""}
varying vec2 vUv; uniform sampler2D tPicture; uniform float uSpread, uAspect;
void main() { vec3 sum = vec3(0.0); float all = 0.0;
  for (int i = 0; i < ${taps}; i++) { float f = float(i); float r = sqrt((f + 0.5) / ${taps}.0), a = f * 2.39996; vec3 c = min(texture2D(tPicture, clamp(vUv + vec2(cos(a) / uAspect, sin(a)) * r * uSpread * ${spread}, 0.001, 0.999)).rgb, vec3(7.0)); float w = 1.0 + dot(c, vec3(0.6)); sum += c * w; all += w; }
  gl_FragColor = vec4(sum / all, 1.0); ${isLast ? "inkAndDepth = vec4(0.0);" : ""} }`

/** Tight shots only see him: the others melt behind. */
class Blur {
  readonly mesh: THREE.Mesh
  private readonly alone = new THREE.Scene()
  private readonly sharp = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType })
  private readonly soft = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false })
  private readonly size = new THREE.Vector2()

  constructor(behind: THREE.Object3D[]) {
    // They are lent, and never leave their own scene.
    this.alone.children.push(...behind)
    /** How wide a point becomes, for a picture whose height is 1. */
    const lens = { uSpread: { value: 0.036 }, uAspect: { value: 1 } }
    const first = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { ...lens, tPicture: { value: this.sharp.texture } }, depthTest: false, depthWrite: false, vertexShader: PLAIN, fragmentShader: discOf(56, "1.0") }))
    // Once more, just enough to hide the grain of the first time
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { ...lens, tPicture: { value: this.soft.texture } }, depthTest: false, depthWrite: false, vertexShader: PLAIN, fragmentShader: discOf(18, "0.2", true) }))
    this.mesh.renderOrder = -20
    this.mesh.visible = false
    this.mesh.onBeforeRender = (renderer, _, camera) => {
      const target = renderer.getRenderTarget()
      if (target) this.size.set(target.width, target.height)
      const [width, height] = [Math.ceil(this.size.x / 2), Math.ceil(this.size.y / 2)]
      if (this.sharp.width !== width || this.sharp.height !== height) for (const sheet of [this.sharp, this.soft]) sheet.setSize(width, height)
      lens.uAspect.value = width / height
      const seen = behind.map((object) => object.visible)
      behind.forEach((object) => (object.visible = true))
      const { autoUpdate } = renderer.shadowMap
      renderer.shadowMap.autoUpdate = false
      renderer.setRenderTarget(this.sharp)
      renderer.clear()
      renderer.render(this.alone, camera)
      renderer.setRenderTarget(this.soft)
      first.render(renderer)
      renderer.setRenderTarget(target)
      renderer.shadowMap.autoUpdate = autoUpdate
      behind.forEach((object, i) => (object.visible = seen[i]))
    }
  }
}

/** The bottom of the picture goes dark: this is where the words are. */
function createGround({ uStorm, uBolt }: Uniforms): THREE.Mesh {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uStorm, uBolt }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: PLAIN, fragmentShader: "uniform float uStorm, uBolt; varying vec2 vUv; void main() { gl_FragColor = vec4(vec3(mix(0.22 - 0.06 * uStorm - 0.1 * uBolt, 1.0, smoothstep(0.02 + 0.1 * uBolt, 0.4 + 0.08 * uBolt, vUv.y))), 1.0); }",
  }))
  ground.renderOrder = 40
  return ground
}

/**
 * The third round, played again: the same cuts, the same places to film from, the same gestures. The movement was read
 * from the video, picture after picture; the people are drawn, and nobody’s face was copied.
 */
export class Battle {
  readonly group = new THREE.Group()
  private readonly uniforms = createUniforms()
  private readonly isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches
  private tape: Tape | null = null
  private people: People | null = null
  private hall: Hall | null = null
  private blur: Blur | null = null
  private squall: Squall | null = null
  private loading: Promise<void> | null = null

  constructor() {
    this.group.visible = false
    this.group.userData.isShadeless = true
  }

  /** Whether everybody has arrived. */
  get isReady(): boolean {
    return this.tape !== null
  }

  /** Fetches what was read from the video, and the people. Can be asked for several times. */
  load(): Promise<void> {
    return (this.loading ??= this.build().catch((error: unknown) => {
      this.loading = null
      throw error
    }))
  }

  private async build(): Promise<void> {
    const [cast, motion] = await Promise.all(["cast", "motion"].map((name) => unpack(`/songs/round-3-${name}.pack`)))
    const tape = new Tape(motion)
    const isSmall = Math.min(innerWidth, innerHeight) < 600
    const hall = new Hall(this.uniforms)
    const people = new People(cast, this.uniforms, isSmall ? SMALL_CROWD : CROWD, tape.grounds())
    const behind = [hall.group, ...people.others]
    const blur = new Blur(behind)
    this.uniforms.uStrokes.value = createStrokes()
    const canvas = new Canvas(new Shade(this.uniforms, people.shades), isSmall)
    canvas.scene.add(blur.mesh, hall.group, people.group)
    const squall = new Squall(isSmall ? 2200 : 4600, this.isCalm)
    this.group.add(canvas.mesh, squall.group, createGround(this.uniforms))
    for (const root of [this.group, canvas.scene, ...people.shades])
      root.traverse((object) => {
        object.userData.isShadeless = true
        object.frustumCulled = false
      })
    Object.assign(this, { tape, hall, people, blur, squall })
  }

  /** The time is the one of the video, in seconds. The clock never stops, even when the song does. */
  update(time: number, clock: number, _dt: number, amount: number): void {
    const { tape, people, hall, blur, squall, uniforms } = this
    this.group.visible = amount > 0.001 && tape !== null
    if (!this.group.visible || !tape || !people || !hall || !blur || !squall) return
    const place = tape.locate(time)
    uniforms.uTime.value = clock
    uniforms.uShow.value = amount * Hall.presence(time)
    uniforms.uFlash.value = this.isCalm ? 0 : flashAt(time)
    uniforms.uRed.value = redAt(time)
    const { kind } = tape.shots[place.shot]
    const isTight = kind === "P"
    uniforms.uTight.value = isTight ? 1 : 0
    const { storm, bolt } = squall.update(time, clock, uniforms.uShow.value, isTight)
    uniforms.uStorm.value = storm
    uniforms.uBolt.value = bolt
    uniforms.uCrowd.value = kind === "H" || kind === "C" ? 2 : kind === "T" ? 0.9 : isTight ? 0.5 : 1
    hall.update(time, kind)
    people.update(tape, place, time, clock)
    uniforms.uHim.value.copy(people.head).setY(1.25)
    // From the front, his lamp shines on the side he looks at; from close by, it leaves half of his face in the dark.
    uniforms.uKey.value.set(...(isTight ? BESIDE : AHEAD))
    blur.mesh.visible = isTight
    hall.group.visible = !isTight
    for (const mesh of people.others) mesh.visible = !isTight
  }

  /** Stands where the camera stood. */
  walk(spot: Spot, time: number): void {
    const { tape, people } = this
    // Never further back: narrow windows see less on the sides instead.
    spot.wide = 0.01
    if (!tape || !people) return
    const place = tape.locate(time)
    const reach = tape.film(spot, place)
    const shape = innerWidth / innerHeight
    const tall = shape >= WIDE ? (reach * 0.97) / shape : ((reach * 0.97) / WIDE) * (WIDE / shape) ** 0.36
    spot.fov = THREE.MathUtils.radToDeg(Math.atan(tall)) * 2
    if (shape < WIDE) {
      // What is left of the picture is around him.
      const [way, to] = [spot.target.clone().sub(spot.position), people.head.clone().sub(spot.position)]
      const [aim, his] = [Math.atan2(way.x, -way.z), Math.atan2(to.x, -to.z)]
      const off = Math.atan2(Math.sin(his - aim), Math.cos(his - aim))
      const [edge, limit] = [Math.atan(tall * shape), Math.atan(reach)]
      const wanted = Math.max(-limit + edge, Math.min(limit - edge, off * 0.85))
      way.applyAxisAngle(new THREE.Vector3(0, 1, 0), -wanted)
      spot.target.copy(spot.position).add(way)
    }
    people.lens.copy(spot.position)
    // The hall, at the very end: the crane goes on alone.
    const late = Math.max(0, time - 202.6)
    if (late > 0) spot.position.add(new THREE.Vector3(-0.05, 0.05, 0.09).multiplyScalar(late))
    if (late > 0) spot.target.add(new THREE.Vector3(-0.05, 0.05, 0.09).multiplyScalar(late))
  }
}
