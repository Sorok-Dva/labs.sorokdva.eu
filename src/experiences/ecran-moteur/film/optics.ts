import * as THREE from "three"
import type { Shot } from "../world/develop.ts"
import { NOISE } from "../world/glsl.ts"

/** What a picture has to know to draw itself. */
export interface Cue {
  /** Share of the chapter gone by, past 1 while the next one comes over it. */
  u: number
  /** Where the camera is on its way: it does not move for those who asked for less motion. */
  way: number
  time: number
  aspect: number
  /** Height of the picture, in points. */
  pixels: number
  isQuiet: boolean
}

export interface Take extends Shot {
  camera: THREE.PerspectiveCamera
  update(cue: Cue): void
  /** What has to be drawn before the picture itself. */
  prepare?(renderer: THREE.WebGLRenderer): void
  setSize?(width: number, height: number): void
}

/** From a point of the picture to the direction it looks to. */
export const RAY = /* glsl */ `
uniform vec2 lens; uniform mat3 turn; uniform vec3 eye; uniform float time; uniform float pixel; varying vec2 vAt;
vec3 ray() { return normalize(turn * vec3(vAt * lens, -1.0)); }
${NOISE}`

const COVER = "varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }"
/** Reads a smaller picture softly, all around: neither its squares nor its grain show. */
export const ENLARGE = /* glsl */ `
vec3 enlarge(sampler2D small, vec2 texel, vec2 at) {
  vec3 sum = texture2D(small, at).rgb * 4.0;
  for (int i = 0; i < 4; i++) { vec2 side = i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1); sum += texture2D(small, at + side * texel).rgb * 2.0 + texture2D(small, at + (side + side.yx * vec2(1, -1)) * texel).rgb; }
  return sum / 16.0;
}`
const LARGE = `uniform sampler2D small; uniform vec2 texel; varying vec2 vAt; ${ENLARGE}
void main() { gl_FragColor = vec4(enlarge(small, texel, vAt * 0.5 + 0.5), 1.0); }`

const triangle = (): THREE.BufferGeometry => new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))

/** Paints the whole picture. */
export function cover(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.Mesh {
  const paint = new THREE.Mesh(triangle(), new THREE.ShaderMaterial({ uniforms, vertexShader: COVER, fragmentShader, depthTest: false, depthWrite: false }))
  paint.frustumCulled = false
  paint.renderOrder = -50
  return paint
}

/** What is only made of mist is painted smaller, then read softly. */
export class Sketch {
  readonly texel = { value: new THREE.Vector2(1, 1) }
  private readonly target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false })
  private readonly easel = new THREE.Scene()
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly share: number

  constructor(fragment: string, uniforms: Record<string, THREE.IUniform>, share: number) {
    this.share = share
    this.easel.add(cover(fragment, uniforms))
  }

  get texture(): THREE.Texture {
    return this.target.texture
  }

  setSize(width: number, height: number): void {
    const [w, h] = [Math.max(2, Math.round(width * this.share)), Math.max(2, Math.round(height * this.share))]
    this.target.setSize(w, h)
    this.texel.value.set(1 / w, 1 / h)
  }

  draw(renderer: THREE.WebGLRenderer): void {
    renderer.setRenderTarget(this.target)
    renderer.render(this.easel, this.flat)
    renderer.setRenderTarget(null)
  }
}

/** Past this, there is nothing more to see on the sides. */
const WIDEST = 2.4

/**
 * A picture painted point by point, over which things can be added. `share` is for what is only made of mist:
 * painted smaller, then enlarged.
 */
export class Canvas implements Take {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.05, 400)
  protected readonly sight = {
    lens: { value: new THREE.Vector2(1, 1) }, turn: { value: new THREE.Matrix3() }, eye: { value: new THREE.Vector3() }, time: { value: 0 }, pixel: { value: 1e-3 },
  }
  private readonly small: Sketch | null = null

  constructor(fragment: string, uniforms: Record<string, THREE.IUniform> = {}, share = 1) {
    const [painting, known] = [`${RAY}\n${fragment}`, { ...this.sight, ...uniforms }]
    if (share === 1) {
      this.scene.add(cover(painting, known))
      return
    }
    this.small = new Sketch(painting, known, share)
    this.scene.add(cover(LARGE, { small: { value: this.small.texture }, texel: this.small.texel }))
  }

  setSize(width: number, height: number): void {
    this.small?.setSize(width, height)
  }

  prepare(renderer: THREE.WebGLRenderer): void {
    this.small?.draw(renderer)
  }

  /** Points the camera. On a tall page the lens is wider, but never by as much as the page is narrow. On a ribbon, only the middle is seen. */
  protected look({ time, aspect, pixels }: Cue, from: THREE.Vector3, to: THREE.Vector3, lens: number, tall = lens * 1.35, roll = 0): void {
    const { camera, sight } = this
    camera.fov = aspect < 1 ? tall : aspect > WIDEST ? THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(lens / 2)) * WIDEST) / aspect)) : lens
    camera.aspect = aspect
    camera.position.copy(from)
    camera.lookAt(to)
    camera.rotateZ(roll)
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    const high = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    sight.lens.value.set(high * aspect, high)
    sight.turn.value.setFromMatrix4(camera.matrixWorld)
    sight.eye.value.copy(from)
    sight.time.value = time
    sight.pixel.value = (2 * high) / pixels
  }

  update(cue: Cue): void {
    this.look(cue, new THREE.Vector3(), new THREE.Vector3(0, 0, -1), 42)
  }
}

export const vec = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)
/** Halfway points between two places. */
export const path = (from: THREE.Vector3, to: THREE.Vector3, u: number): THREE.Vector3 => from.clone().lerp(to, u)

/** Light added to light. */
export const shining = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const
