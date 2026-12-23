import * as THREE from "three"
import { clamp, lerp, smoothstep, TAU } from "../../../shared/math.ts"
import { createRandom, gaussian, type Random } from "../../../shared/random.ts"
import { NOISE } from "./glsl.ts"

const glow = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const

/** Shape of a galaxy too far for its stars to be told apart: an ellipse, brighter in the middle. `kind` is its angle, how thin it is, then its colour. */
const SMUDGE = /* glsl */ `
varying vec3 vTint; varying vec2 vShape; varying float vWide;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0; p = mat2(cos(vShape.x), sin(vShape.x), -sin(vShape.x), cos(vShape.x)) * p; p.y /= vShape.y;
  float d = length(p); if (d > 1.0 && vWide > 3.0) discard;
  float arms = 0.72 + 0.5 * smoothstep(4.0, 14.0, vWide) * sin(atan(p.y, p.x) * 2.0 - log(d + 0.08) * 6.5);
  float level = exp(-d * 9.0) * 2.4 + exp(-d * 3.6) * 0.75 * arms;
  level = mix(1.0 - smoothstep(0.3, 1.0, length(gl_PointCoord - 0.5) * 2.0), level * smoothstep(1.0, 0.6, d), smoothstep(2.0, 5.0, vWide));
  gl_FragColor = vec4(mix(vTint, vec3(1.0, 0.86, 0.64), exp(-d * 7.0) * 0.8) * level, 1.0);
}`
const DOT = "varying vec3 vTint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = max(0.0, 1.0 - d); gl_FragColor = vec4(vTint * a * a * 1.6, 1.0); }"

function tintOf(random: Random, target: THREE.Color): THREE.Color {
  // Most stars are small and warm, the few large ones are blue.
  const draw = random()
  return draw < 0.5 ? target.setHSL(0.07 + random() * 0.04, 0.55, 0.72) : draw < 0.8 ? target.setHSL(0.12, 0.25, 0.86) : target.setHSL(0.6, 0.6, 0.76)
}

const LAYERS = 3
const FLOW_VERTEX = /* glsl */ `
uniform vec3 shift; uniform float level; uniform float density; uniform float power; uniform float most; attribute vec3 tint; attribute vec3 kind; varying vec3 vTint; varying vec2 vShape; varying float vWide;
void main() {
  vec3 p = fract(position - shift) - 0.5; float far = length(p);
  vec4 at = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * at;
  float wide = power * kind.z / max(0.012, far); vWide = clamp(wide, 0.0, most);
  gl_PointSize = max(1.35, vWide) * density; vWide *= density;
  vTint = tint * level * min(1.0, wide * wide / 1.8 + 0.06) * smoothstep(0.5, 0.34, far) * smoothstep(0.004, 0.03, far);
  vShape = kind.xy;
}`

/** Stars, then galaxies, going past: a few boxes one inside the other, each one eight times as wide as the one before, repeated for ever. */
export class Flow {
  readonly group = new THREE.Group()
  private readonly layers: { points: THREE.Points; uniforms: Record<string, THREE.IUniform> }[] = []

  constructor(count: number, isGalaxies: boolean) {
    const random = createRandom(isGalaxies ? 9 : 4)
    const color = new THREE.Color()
    for (let k = 0; k < LAYERS; k++) {
      const [places, tints, kinds] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3)]
      for (let i = 0; i < count; i++) {
        places.set([random(), random(), random()], i * 3)
        if (isGalaxies) color.setHSL(random() < 0.4 ? 0.09 : 0.6, 0.45 * random() + 0.1, 0.72).multiplyScalar(0.35 + random() * 0.5)
        else tintOf(random, color).multiplyScalar(0.8 + random() ** 6 * 5)
        color.toArray(tints, i * 3)
        kinds.set([random() * TAU, 0.22 + random() * 0.78, 0.45 + random() ** 3 * 1.6], i * 3)
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute("position", new THREE.BufferAttribute(places, 3))
      geometry.setAttribute("tint", new THREE.BufferAttribute(tints, 3))
      geometry.setAttribute("kind", new THREE.BufferAttribute(kinds, 3))
      const uniforms = { shift: { value: new THREE.Vector3() }, level: { value: 0 }, density: { value: 1 }, power: { value: isGalaxies ? 1.1 : 0.3 }, most: { value: isGalaxies ? 46 : 5 } }
      const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ ...glow, uniforms, vertexShader: FLOW_VERTEX, fragmentShader: isGalaxies ? SMUDGE : DOT }))
      points.frustumCulled = false
      points.renderOrder = 3
      this.layers.push({ points, uniforms })
      this.group.add(points)
    }
  }

  /** The group has to be turned so that its x goes where the device goes. `scale` is the width of its boxes for the eye. */
  update(distance: number, level: number, density: number): void {
    this.group.visible = level > 0.002
    if (!this.group.visible) return
    const at = Math.log(distance * 1.5) / Math.log(8)
    this.layers.forEach(({ points, uniforms }, i) => {
      const step = i + LAYERS * Math.round((at + 0.75 - i) / LAYERS)
      const above = step - at
      const presence = smoothstep(-0.65, 0.25, above) * smoothstep(2.3, 1.3, above)
      points.visible = presence > 0
      const turns = distance / 8 ** step
      uniforms.shift.value.set(turns - Math.floor(turns), step * 0.37, step * 0.61)
      uniforms.level.value = level * presence
      uniforms.density.value = density
    })
  }
}

/** A box of clouds that repeats itself, to be read by the graphics card. */
export function createClouds(size: number): THREE.Data3DTexture {
  const data = new Uint8Array(size ** 3)
  const random = createRandom(77)
  const octaves = [5, 10, 20].map((cells, i) => ({ cells, share: [0.55, 0.29, 0.16][i], grid: Float32Array.from({ length: cells ** 3 }, random) }))
  let at = 0
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0
        for (const { cells, share, grid } of octaves) {
          const [px, py, pz] = [(x / size) * cells, (y / size) * cells, (z / size) * cells]
          const [ix, iy, iz] = [Math.floor(px), Math.floor(py), Math.floor(pz)]
          const [fx, fy, fz] = [smoothstep(0, 1, px - ix), smoothstep(0, 1, py - iy), smoothstep(0, 1, pz - iz)]
          const read = (a: number, b: number, c: number) => grid[((iz + c) % cells) * cells * cells + ((iy + b) % cells) * cells + ((ix + a) % cells)]
          sum += share * lerp(lerp(lerp(read(0, 0, 0), read(1, 0, 0), fx), lerp(read(0, 1, 0), read(1, 1, 0), fx), fy), lerp(lerp(read(0, 0, 1), read(1, 0, 1), fx), lerp(read(0, 1, 1), read(1, 1, 1), fx), fy), fz)
        }
        data[at++] = Math.round(clamp(sum, 0, 1) * 255)
      }
    }
  }
  const texture = new THREE.Data3DTexture(data, size, size, size)
  texture.format = THREE.RedFormat
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  return texture
}

const FULL = "varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }"
const NEBULA = /* glsl */ `
precision highp sampler3D;
uniform sampler3D clouds; uniform mat4 lens; uniform vec3 middle; uniform float steps; varying vec2 vAt;
/** How thick the gas is, then how much dust there is in it. */
vec2 gas(vec3 p) {
  vec3 bent = p + (texture(clouds, p * 0.31 + 0.6).r - 0.5) * vec3(0.7, 0.5, 0.6);
  float a = texture(clouds, bent * 0.33 + 0.2).r; float b = texture(clouds, bent * 0.9 + a * 0.3).r; float c = texture(clouds, bent * 2.4 - b * 0.4).r; float d = texture(clouds, bent * 5.6 + c * 0.3).r;
  float folds = 1.0 - abs(b * 2.0 - 1.0) * 1.7; float threads = 1.0 - abs(c * 2.0 - 1.0) * 1.9;
  float n = a * 0.42 + folds * 0.26 + threads * 0.20 + d * 0.12; float r = length(p * vec3(1.0, 1.25, 1.0));
  // A bowl dug by the young stars in its middle, open towards us.
  float bowl = smoothstep(0.08, 0.50, length((p - vec3(0.08, 0.02, 0.24)) * vec3(1.0, 1.2, 0.8)));
  float edge = smoothstep(1.0, 0.5, r);
  return vec2(max(0.0, n - 0.42 - r * 0.20) * edge * bowl * 7.0, max(0.0, texture(clouds, bent * 0.7 + 0.45).r * 0.7 + c * 0.3 - 0.52) * edge * smoothstep(0.15, 0.5, r) * 14.0);
}
void main() {
  vec4 ray = lens * vec4(vAt, 0.5, 1.0); vec3 d = normalize(ray.xyz / ray.w); vec3 o = -middle;
  float b = dot(o, d); float h = b * b - dot(o, o) + 1.0;
  if (h <= 0.0) { gl_FragColor = vec4(0.0); return; }
  h = sqrt(h); float from = max(0.0, -b - h); float to = -b + h;
  if (to <= 0.0) { gl_FragColor = vec4(0.0); return; }
  float step_ = (to - from) / steps; float t = from + step_ * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = vec3(0.0); float clear = 1.0;
  for (float i = 0.0; i < 48.0; i++) {
    if (i >= steps || clear < 0.03) break;
    vec3 p = o + d * t; vec2 matter = gas(p);
    if (matter.x + matter.y > 0.0) {
      float away = length(p - vec3(0.05, 0.0, 0.1));
      vec3 tint = mix(vec3(0.38, 0.78, 0.95), vec3(1.0, 0.34, 0.42), smoothstep(0.14, 0.44, away));
      tint = mix(tint, vec3(0.48, 0.17, 0.46), smoothstep(0.42, 0.72, away)); tint = mix(tint, vec3(0.16, 0.12, 0.34), smoothstep(0.7, 1.0, away));
      float light = 0.10 + 0.20 / (0.10 + away * away * 2.4);
      float took = 1.0 - exp(-(matter.x + matter.y) * step_ * 4.2);
      sum += tint * light * took * clear * matter.x / (matter.x + matter.y); clear *= 1.0 - took * 0.9;
    }
    t += step_;
  }
  gl_FragColor = vec4(sum, 1.0 - clear);
}`

/** The nebula of Orion: gas lit from the inside by stars being born. Taken in small, then enlarged: it is only made of clouds. */
export class Nebula {
  readonly mesh: THREE.Mesh
  private readonly small: THREE.WebGLRenderTarget
  private readonly scene = new THREE.Scene()
  private readonly lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly uniforms: Record<string, THREE.IUniform>
  private readonly level = { value: 1 }
  readonly stars: THREE.Points
  private readonly share: number

  constructor(detail: number) {
    this.share = detail < 1 ? 0.3 : 0.4
    this.uniforms = { clouds: { value: createClouds(48) }, lens: { value: new THREE.Matrix4() }, middle: { value: new THREE.Vector3() }, steps: { value: detail < 1 ? 20 : 36 } }
    this.small = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false })
    const sheet = () => new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    const maker = new THREE.Mesh(sheet(), new THREE.ShaderMaterial({ glslVersion: null, uniforms: this.uniforms, vertexShader: FULL, fragmentShader: NEBULA, depthTest: false, depthWrite: false }))
    maker.frustumCulled = false
    this.scene.add(maker)
    this.mesh = new THREE.Mesh(
      sheet(),
      new THREE.ShaderMaterial({
        ...glow, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { small: { value: this.small.texture }, level: this.level }, vertexShader: FULL,
        fragmentShader: "uniform sampler2D small; uniform float level; varying vec2 vAt; void main() { gl_FragColor = texture2D(small, vAt * 0.5 + 0.5) * level; }",
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    // The four stars of the Trapezium, then the thousands of younger ones around them.
    const random = createRandom(1610)
    const count = detail < 1 ? 260 : 620
    const [places, tints] = [new Float32Array(count * 3), new Float32Array(count * 3)]
    const color = new THREE.Color()
    for (let i = 0; i < count; i++) {
      const far = i < 4 ? 0.012 : 0.05 + random() ** 2 * 0.75
      const place = new THREE.Vector3(gaussian(random), gaussian(random), gaussian(random)).normalize().multiplyScalar(far)
      place.add(new THREE.Vector3(0.05, 0, 0.12)).toArray(places, i * 3)
      if (i < 4) color.set("#d6e6ff").multiplyScalar(9)
      else tintOf(random, color).multiplyScalar(0.35 + random() ** 5 * 3)
      color.toArray(tints, i * 3)
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(places, 3)).setAttribute("tint", new THREE.BufferAttribute(tints, 3))
    this.stars = new THREE.Points(geometry, new THREE.ShaderMaterial({ ...glow, uniforms: { level: this.level, density: { value: 1 } }, vertexShader: "uniform float level; uniform float density; attribute vec3 tint; varying vec3 vTint; void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * at; float power = max(tint.r, tint.b); gl_PointSize = clamp((1.5 + power * 0.9) / max(0.25, -at.z), 1.4, 9.0) * density; vTint = tint * level * smoothstep(0.03, 0.2, -at.z); }", fragmentShader: DOT }))
    this.stars.frustumCulled = false
    this.stars.renderOrder = 5
  }

  setSize(width: number, height: number): void {
    this.small.setSize(Math.max(2, Math.round(width * this.share)), Math.max(2, Math.round(height * this.share)))
  }

  /** `middle` is where it is for the eye, in radii. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, middle: THREE.Vector3, level: number, density: number): void {
    this.mesh.visible = this.stars.visible = level > 0.002
    if (!this.mesh.visible) return
    this.level.value = level
    ;(this.stars.material as THREE.ShaderMaterial).uniforms.density.value = density
    this.uniforms.lens.value.copy(camera.projectionMatrixInverse)
    this.uniforms.middle.value.copy(middle)
    this.stars.position.copy(middle)
    renderer.setRenderTarget(this.small)
    renderer.render(this.scene, this.lens)
    renderer.setRenderTarget(null)
  }

  /** Its picture has to be taken once for its shader to be there. */
  warm(renderer: THREE.WebGLRenderer): void {
    renderer.setRenderTarget(this.small)
    renderer.render(this.scene, this.lens)
    renderer.setRenderTarget(null)
  }
}

const DISC = /* glsl */ `
uniform float level; uniform vec4 shape; varying vec2 vAt;
${NOISE}
void main() {
  float r = length(vAt); if (r > 1.0) discard;
  float angle = atan(vAt.y, vAt.x); float turns = log(r + 0.03) * shape.x;
  float torn = fbm3(vec3(vAt * 6.0, shape.w)); float fine = fbm3(vec3(vAt * 26.0, shape.w + 4.0));
  float wave = angle * 2.0 - turns + (torn - 0.5) * 2.6;
  // Never under zero, not even by a rounding: its power would be a hole in the picture.
  float arms = pow(max(0.0, 0.5 + 0.5 * cos(wave)), 2.2) + 0.45 * pow(max(0.0, 0.5 + 0.5 * cos(wave + 3.14159)), 3.0) * shape.y;
  float lanes = smoothstep(0.35, 0.95, 0.5 + 0.5 * cos(wave + 0.95)) * smoothstep(0.32, 0.62, fine * 0.6 + torn * 0.5);
  float fade = exp(-r * 3.1) * smoothstep(1.0, 0.72, r);
  // A bar in the middle, for ours.
  vec2 turned = mat2(0.86, -0.5, 0.5, 0.86) * vAt; float bar = exp(-pow(length(turned * vec2(1.0, 2.7)) / 0.17, 2.0)) * shape.z;
  float core = exp(-r * 15.0) * 1.7 + bar * 0.7 + exp(-r * 6.0) * 0.32;
  vec3 color = vec3(0.50, 0.66, 1.0) * arms * (0.35 + fine * 1.1) * fade * 1.5 * smoothstep(0.03, 0.22, r) + vec3(0.86, 0.80, 0.78) * fade * 0.26;
  color += vec3(1.0, 0.30, 0.42) * pow(fine, 4.0) * arms * smoothstep(0.12, 0.3, r) * fade * 5.0;
  color = color * (1.0 - lanes * 0.72 * smoothstep(0.05, 0.2, r)) + vec3(1.0, 0.76, 0.46) * core * (1.0 - lanes * 0.45);
  gl_FragColor = vec4(color * level, 1.0);
}`

/** A spiral galaxy, one unit in radius, lying in the plane of x and z. `shape`: how wound up it is, its second pair of arms, its bar, then its own chance. */
export class Galaxy {
  readonly group = new THREE.Group()
  private readonly disc = { level: { value: 1 }, shape: { value: new THREE.Vector4() } }
  private readonly dots = { level: { value: 1 }, density: { value: 1 } }

  constructor(count: number, shape: [number, number, number, number]) {
    this.disc.shape.value.set(...shape)
    const random = createRandom(Math.round(shape[3] * 100))
    const [places, tints] = [new Float32Array(count * 3), new Float32Array(count * 3)]
    const color = new THREE.Color()
    for (let i = 0; i < count; i++) {
      const isCore = random() < 0.22
      let [r, angle, high] = [0, random() * TAU, 0]
      if (isCore) {
        r = Math.abs(gaussian(random)) * 0.085
        high = gaussian(random) * 0.045 * Math.exp(-r * 4)
        color.setHSL(0.09, 0.6, 0.66)
      } else {
        r = clamp(0.06 - Math.log(1 - random()) * 0.27, 0, 1)
        high = gaussian(random) * 0.011
        if (random() < 0.7) {
          // Along an arm: the angle at which the wave of the disc is at its highest.
          const turns = Math.log(r + 0.03) * shape[0]
          angle = turns / 2 + (random() < 0.5 ? 0 : Math.PI) + gaussian(random) * (0.2 + r * 0.12)
        }
        color.setHSL(random() < 0.6 ? 0.6 : 0.08, 0.5, 0.7)
      }
      // Seen from above, angles go the other way round in the plane of the disc.
      places.set([Math.cos(angle) * r, high, -Math.sin(angle) * r], i * 3)
      color.multiplyScalar(0.10 + random() ** 7 * 1.5).toArray(tints, i * 3)
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(places, 3)).setAttribute("tint", new THREE.BufferAttribute(tints, 3))
    const stars = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...glow, uniforms: this.dots,
      vertexShader: "uniform float level; uniform float density; attribute vec3 tint; varying vec3 vTint; void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * at; gl_PointSize = 1.6 * density; vTint = tint * level * smoothstep(0.0, 0.05, -at.z); }",
      fragmentShader: DOT,
    }))
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ ...glow, uniforms: this.disc, side: THREE.DoubleSide, vertexShader: "varying vec2 vAt; void main() { vAt = vec2(position.x, -position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: DISC }))
    stars.frustumCulled = plane.frustumCulled = false
    stars.renderOrder = plane.renderOrder = 4
    this.group.add(plane, stars)
  }

  /** `size` is the angle it covers: its stars add up to too much light once they are all on a few pixels. */
  update(level: number, size: number, density: number): void {
    this.disc.level.value = level
    this.dots.level.value = level * clamp(size / 0.55, 0.004, 1.15) ** 1.5
    this.dots.density.value = density
  }
}

/** Galaxies with a place of their own: the small ones around ours, or those of a cluster. */
export function createCompany(count: number, seed: number, place: (random: Random, i: number) => THREE.Vector3, size: (random: Random) => number, warmth: number): { points: THREE.Points; uniforms: Record<string, THREE.IUniform> } {
  const random = createRandom(seed)
  const color = new THREE.Color()
  const [places, tints, kinds] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3)]
  for (let i = 0; i < count; i++) {
    place(random, i).toArray(places, i * 3)
    color.setHSL(random() < warmth ? 0.09 : 0.6, 0.5, 0.7).multiplyScalar(0.45 + random() * 0.6).toArray(tints, i * 3)
    kinds.set([random() * TAU, random() < warmth ? 0.65 + random() * 0.35 : 0.25 + random() * 0.6, size(random)], i * 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.BufferAttribute(places, 3))
  geometry.setAttribute("tint", new THREE.BufferAttribute(tints, 3))
  geometry.setAttribute("kind", new THREE.BufferAttribute(kinds, 3))
  const uniforms = { level: { value: 1 }, density: { value: 1 }, height: { value: 900 } }
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    ...glow, uniforms,
    vertexShader: "uniform float level; uniform float density; uniform float height; attribute vec3 tint; attribute vec3 kind; varying vec3 vTint; varying vec2 vShape; varying float vWide; void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * at; float wide = kind.z * length(modelViewMatrix[0].xyz) / max(1e-4, -at.z) * projectionMatrix[1][1] * height; vWide = clamp(wide, 0.0, 190.0); gl_PointSize = max(1.5 * density, vWide); vTint = tint * level * clamp(wide / (1.5 * density), 0.12, 1.0) * smoothstep(190.0, 90.0, wide * 0.5); vShape = kind.xy; }",
    fragmentShader: SMUDGE,
  }))
  points.frustumCulled = false
  points.renderOrder = 4
  return { points, uniforms }
}

/** Metres across which the web repeats itself. */
export const WEB_SPAN = 5.5e24

/**
 * The largest thing there is. Matter starts almost evenly spread, then falls towards where there was a little more of it:
 * sheets, threads, then knots. Each grain is moved along its own fall, which can be run backwards.
 */
export class Web {
  readonly points: THREE.Points
  private readonly side: number
  private readonly uniforms = { shift: { value: new THREE.Vector3() }, growth: { value: 1 }, level: { value: 0 }, density: { value: 1 }, heat: { value: 0 } }

  constructor(detail: number) {
    this.side = detail < 1 ? 36 : 60
    const count = this.side ** 3
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    geometry.setAttribute("fall", new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    geometry.setAttribute("rich", new THREE.BufferAttribute(new Float32Array(count), 1))
    this.points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...glow, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        uniform vec3 shift; uniform float growth; uniform float level; uniform float density; uniform float heat; attribute vec3 fall; attribute float rich; varying vec3 vTint;
        void main() {
          // Most of the box is ahead of the eye, on the side it looks to.
          const vec3 behind = vec3(0.04, 0.5, 0.80);
          vec3 box = fract(position + fall * growth - shift); vec3 p = box - behind; float far = length(p);
          vec3 rim = smoothstep(vec2(0.0).xxx, vec3(0.05), min(box, 1.0 - box)); float edge = rim.y * rim.z * smoothstep(1.0, 0.86, box.x);
          vec4 at = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * at;
          float full = smoothstep(0.4, 3.2, rich) * growth;
          gl_PointSize = clamp((0.55 + full * 0.9) / max(0.03, far), 1.5, 8.0) * density;
          vec3 tint = mix(vec3(0.20, 0.26, 0.85), mix(vec3(0.80, 0.42, 0.95), vec3(1.0, 0.82, 0.52), smoothstep(0.35, 0.95, full)), smoothstep(0.0, 0.5, full));
          tint = mix(tint, vec3(0.45, 0.68, 1.0) * (0.5 + full), heat);
          vTint = tint * (0.30 + full * 1.0) * level * edge * smoothstep(1.05, 0.35, far) * smoothstep(0.004, 0.06, far);
        }`,
      fragmentShader: DOT,
    }))
    this.points.frustumCulled = false
    this.points.renderOrder = 3
  }

  /**
   * Long waves first, then a few steps in which each grain slides towards where there are more of them.
   * Millions of sums: a little at a time, so that nothing freezes.
   */
  async grow(breathe: () => Promise<void>): Promise<void> {
    const { side } = this
    const random = createRandom(13)
    const waves: { x: number; y: number; z: number; long: number; power: number; phase: number }[] = []
    while (waves.length < 90) {
      const wanted = 2 * 4.5 ** random()
      const [x, y, z] = new THREE.Vector3(gaussian(random), gaussian(random), gaussian(random)).normalize().multiplyScalar(wanted).round().toArray()
      const long = Math.hypot(x, y, z)
      if (long > 1.4) waves.push({ x, y, z, long, power: gaussian(random) * long ** -1.7, phase: random() * TAU })
    }
    const strength = 0.9 / Math.sqrt(waves.reduce((sum, { power, long }) => sum + (power * long ** 2 * TAU) ** 2 / 2, 0))
    const count = side ** 3
    const [from, to] = [new Float32Array(count * 3), new Float32Array(count * 3)]
    for (let i = 0; i < count; i++) {
      if (i % 2500 === 2499) await breathe()
      const [x, y, z] = [((i % side) + random()) / side, ((Math.floor(i / side) % side) + random()) / side, (Math.floor(i / side / side) + random()) / side]
      from.set([x, y, z], i * 3)
      let [fx, fy, fz] = [x, y, z]
      for (const wave of waves) {
        const push = Math.sin((wave.x * x + wave.y * y + wave.z * z) * TAU + wave.phase) * wave.power * strength
        fx += wave.x * push
        fy += wave.y * push
        fz += wave.z * push
      }
      to.set([fx, fy, fz], i * 3)
    }
    const { geometry } = this.points
    const rich = geometry.getAttribute("rich") as THREE.BufferAttribute
    const cells = side < 50 ? 44 : 64
    let crowd = new Float32Array(cells ** 3)
    let spare = new Float32Array(cells ** 3)
    const wrap = (value: number): number => ((value % cells) + cells) % cells
    const at = (x: number, y: number, z: number): number => (wrap(z) * cells + wrap(y)) * cells + wrap(x)
    const mean = count / cells ** 3
    const steps = 7
    for (let step = 0; step < steps; step++) {
      await breathe()
      crowd.fill(mean * 0.02)
      for (let i = 0; i < count; i++) {
        const [x, y, z] = [to[i * 3] * cells - 0.5, to[i * 3 + 1] * cells - 0.5, to[i * 3 + 2] * cells - 0.5]
        const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)]
        const [u, v, w] = [x - ix, y - iy, z - iz]
        for (let d = 0; d < 8; d++) crowd[at(ix + (d & 1), iy + ((d >> 1) & 1), iz + (d >> 2))] += (d & 1 ? u : 1 - u) * (d & 2 ? v : 1 - v) * (d & 4 ? w : 1 - w)
      }
      await breathe()
      for (let pass = 0; pass < 2; pass++) {
        for (const stride of [1, cells, cells * cells]) {
          const span = stride * cells
          for (let i = 0; i < crowd.length; i++) {
            const place = Math.floor(i / stride) % cells
            spare[i] = crowd[i] * 0.5 + 0.25 * (crowd[place ? i - stride : i - stride + span] + crowd[place < cells - 1 ? i + stride : i + stride - span])
          }
          ;[crowd, spare] = [spare, crowd]
        }
      }
      await breathe()
      for (let i = 0; i < count; i++) {
        const [x, y, z] = [Math.floor(to[i * 3] * cells), Math.floor(to[i * 3 + 1] * cells), Math.floor(to[i * 3 + 2] * cells)]
        const here = crowd[at(x, y, z)]
        if (step === steps - 1) rich.setX(i, Math.log(here / mean))
        const pull = 0.5 / here / cells
        to[i * 3] += pull * (crowd[at(x + 1, y, z)] - crowd[at(x - 1, y, z)])
        to[i * 3 + 1] += pull * (crowd[at(x, y + 1, z)] - crowd[at(x, y - 1, z)])
        to[i * 3 + 2] += pull * (crowd[at(x, y, z + 1)] - crowd[at(x, y, z - 1)])
      }
    }
    await breathe()
    const [places, falls] = [geometry.getAttribute("position") as THREE.BufferAttribute, geometry.getAttribute("fall") as THREE.BufferAttribute]
    // A little disorder hides the cells of the calculation.
    places.copyArray(from)
    falls.copyArray(to.map((value, i) => value - from[i] + gaussian(random) * 0.0016))
    for (const attribute of [places, falls, rich]) attribute.needsUpdate = true
  }

  /** `growth` is 1 today, and 0 when everything was still evenly spread. */
  update(distance: number, growth: number, level: number, heat: number, density: number): void {
    this.points.visible = level > 0.002
    const turns = distance / WEB_SPAN
    this.uniforms.shift.value.set(turns - Math.floor(turns), 0.31, 0.57)
    this.uniforms.growth.value = growth
    this.uniforms.level.value = level
    this.uniforms.heat.value = heat
    this.uniforms.density.value = density
  }
}

const GLOW = /* glsl */ `
uniform float moment; uniform float time; uniform vec3 heart; varying vec3 vWay;
${NOISE}
/** The first light, a hair warmer here and a hair colder there: what the Planck satellite has drawn. */
float spots(vec3 p) { return (noise(p * 9.0) - 0.5) * 0.5 + (noise(p * 21.0 + 3.0) - 0.5) * 0.8 + (noise(p * 43.0 + 7.0) - 0.5) * 0.7 + (noise(p * 90.0) - 0.5) * 0.4; }
/** Folds of something too hot to be anything. */
float folds(vec3 p) { vec3 q = p + vec3(fbm3(p * 1.3), fbm3(p * 1.3 + 5.0), fbm3(p * 1.3 + 9.0)) * 1.5; return 1.0 - abs(fbm(q) * 2.2 - 1.0); }
void main() {
  vec3 way = normalize(vWay); float at = moment;
  float away = acos(clamp(dot(way, heart), -1.0, 1.0));
  // Dark ages: gas, cold and black, with nothing in it to shine yet.
  float mist = fbm(way * 3.0 + vec3(0.0, time * 0.01, 2.0));
  vec3 color = vec3(0.060, 0.018, 0.012) * mist * mist * smoothstep(1.6, 2.7, at);
  // The wall of light comes up slowly, then lets the eye in.
  float wallness = smoothstep(2.85, 4.0, at) * smoothstep(5.0, 4.15, at);
  if (wallness > 0.0) {
    float s = spots(way + vec3(0.0, 0.0, time * 0.0015));
    vec3 wall = mix(vec3(0.20, 0.035, 0.012), vec3(0.78, 0.33, 0.09), smoothstep(-0.55, 0.30, s)); wall = mix(wall, vec3(1.0, 0.72, 0.40), smoothstep(0.18, 0.75, s) * 0.75);
    color = mix(color, wall * (0.24 + 0.26 * exp(-away * away * 0.9)), smoothstep(2.85, 4.0, at));
  }
  // Behind it: a fog of light, hotter and hotter, that boils and folds.
  float inside = smoothstep(4.0, 4.9, at);
  if (inside > 0.0) {
    float hush = smoothstep(6.6, 8.2, at);
    vec3 flow = way * mix(2.6, 4.6, smoothstep(5.0, 8.0, at)) + heart * at * 2.6 + vec3(0.0, time * 0.02, 0.0);
    float churn = folds(flow); float threads = pow(max(0.0, churn), 5.0);
    vec3 deep = mix(vec3(0.42, 0.10, 0.02), vec3(0.46, 0.17, 0.04), smoothstep(4.3, 5.4, at)); deep = mix(deep, vec3(0.05, 0.10, 0.34), smoothstep(5.4, 6.6, at)); deep = mix(deep, vec3(0.13, 0.05, 0.34), smoothstep(6.8, 8.0, at));
    vec3 hot = mix(vec3(1.0, 0.58, 0.20), vec3(1.0, 0.80, 0.40), smoothstep(4.3, 5.4, at)); hot = mix(hot, vec3(0.66, 0.84, 1.0), smoothstep(5.4, 6.6, at)); hot = mix(hot, vec3(0.80, 0.70, 1.0), smoothstep(6.8, 8.0, at));
    float core = exp(-away * away * 3.0);
    vec3 fog = deep * (0.35 + churn * 0.9) * (0.45 + 0.75 * exp(-away * 0.9)) + hot * (threads * 0.5 * (0.30 + core) + core * (0.24 + 0.26 * churn)); fog *= 0.62;
    color = mix(color, fog, inside);
    // Then all of it draws together.
    float shrink = clamp((at - 7.0) / 2.0, 0.0, 1.0); float reach = mix(1.5, 0.010, pow(shrink, 0.5));
    float ball = exp(-pow(away / reach, 2.0)) + 0.26 * reach / (away + reach) * exp(-away * 1.4);
    color = mix(color, mix(fog * smoothstep(reach * 2.2, reach * 0.4, away) * 1.3, hot * ball * mix(0.9, 2.6, shrink * shrink), smoothstep(0.25, 0.85, shrink)) + hot * ball * 0.25 * hush, smoothstep(7.0, 7.7, at));
  }
  gl_FragColor = vec4(color, 1.0);
}`

const GRAIN_COUNT = 1400

/** What is left once the web is undone: the first light, the fog behind it, then a point. */
export class Dawn {
  readonly group = new THREE.Group()
  /** Where everything seems to come from: only for the eye, since it was everywhere. */
  private readonly heart = new THREE.Vector3(0, 0, -1)
  private readonly glow = { moment: { value: 0 }, time: { value: 0 }, heart: { value: this.heart } }
  private readonly dust = { zoom: { value: 0 }, level: { value: 0 }, density: { value: 1 }, tint: { value: new THREE.Color() }, heart: { value: this.heart } }
  private readonly dome: THREE.Mesh
  private readonly grains: THREE.Points

  constructor() {
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ ...glow, uniforms: this.glow, side: THREE.BackSide, vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: GLOW }))
    this.dome.scale.setScalar(40)
    this.dome.renderOrder = 6
    const random = createRandom(138)
    const places = new Float32Array(GRAIN_COUNT * 3)
    const kinds = new Float32Array(GRAIN_COUNT * 2)
    for (let i = 0; i < GRAIN_COUNT; i++) {
      new THREE.Vector3(gaussian(random), gaussian(random), gaussian(random)).normalize().toArray(places, i * 3)
      kinds.set([random(), random()], i * 2)
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(places, 3)).setAttribute("kind", new THREE.BufferAttribute(kinds, 2))
    // They all go towards the same place, for ever: a scale that shrinks has no last step.
    this.grains = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...glow, uniforms: this.dust,
      vertexShader: "uniform float zoom; uniform float level; uniform float density; uniform vec3 tint; uniform vec3 heart; attribute vec2 kind; varying vec3 vTint; void main() { float phase = fract(kind.x - zoom); float far = 0.08 * exp(phase * 5.0); vec4 at = modelViewMatrix * vec4(heart * 9.0 + position * far, 1.0); gl_Position = projectionMatrix * at; gl_PointSize = clamp(9.0 * (0.4 + kind.y) / max(0.5, -at.z), 1.4, 6.0) * density; vTint = tint * (0.4 + kind.y) * level * smoothstep(0.0, 0.15, phase) * smoothstep(1.0, 0.8, phase) * smoothstep(0.3, 1.2, -at.z); }",
      fragmentShader: DOT,
    }))
    this.grains.frustumCulled = false
    this.grains.renderOrder = 7
    this.group.add(this.dome, this.grains)
  }

  /** `position` counts the moments gone through. */
  update(position: number, time: number, density: number, isNarrow: boolean): void {
    this.group.visible = position > 0
    if (isNarrow) this.heart.set(-0.09, 0.2, -1).normalize()
    else this.heart.set(-0.2, 0.1, -1).normalize()
    this.dome.visible = position > 1.6
    this.glow.moment.value = position
    this.glow.time.value = time
    this.dust.zoom.value = position * 0.55
    this.dust.density.value = density
    this.dust.level.value = smoothstep(0.1, 0.8, position) * smoothstep(9, 8.2, position) * lerp(0.55, 0.9, smoothstep(4, 6, position)) * lerp(1, 0.12, smoothstep(2, 2.7, position) * smoothstep(4.6, 3.6, position))
    this.dust.tint.value.set("#b9ccff").lerp(new THREE.Color("#fff0cf"), smoothstep(3.6, 4.6, position)).lerp(new THREE.Color("#ffffff"), smoothstep(6, 7.5, position))
  }
}
