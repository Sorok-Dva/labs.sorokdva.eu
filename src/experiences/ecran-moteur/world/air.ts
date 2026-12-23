import * as THREE from "three"
import { createRandom, gaussian, type Random } from "../../../shared/random.ts"
import { NOISE } from "./glsl.ts"
import type { Mood } from "./moods.ts"

/** Units between the start and the device. The whole world shrinks towards the start, so that this never changes. */
export const WAY = 8

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 sky; uniform vec3 haze; uniform vec3 veil; uniform vec3 rim; uniform float clouds; uniform float drift; varying vec3 vWay;
${NOISE}
void main() {
  vec3 way = normalize(vWay);
  float up = way.y;
  vec3 color = mix(haze, sky, smoothstep(-0.03, 0.42, up));
  float folds = fbm(way * 2.3 + vec3(drift, 4.0, 1.0));
  float mist = fbm(way * vec3(3.0, 5.5, 3.0) + folds * 2.2 + 9.0);
  float band = exp(-pow((up - 0.17 - way.z * 0.18) * 2.5, 2.0));
  color += veil * smoothstep(0.42, 0.95, mist) * band * 0.55 * clouds;
  // Somewhere ahead, it is a little brighter.
  float ahead = max(0.0, dot(way, normalize(vec3(0.86, 0.10, -0.5))));
  color += rim * (pow(ahead, 9.0) * 0.12 + pow(ahead, 60.0) * 0.10) * clouds;
  gl_FragColor = vec4(color, 1.0);
}`

const STAR_VERTEX = /* glsl */ `
uniform float density; uniform float time; attribute float size; attribute vec3 tint; varying vec3 vTint;
void main() {
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * at;
  gl_PointSize = size * density;
  vTint = tint * (0.78 + 0.22 * sin(time * (0.7 + fract(size * 37.0)) + size * 91.0));
}`
const STAR_FRAGMENT = /* glsl */ `
uniform float level; varying vec3 vTint;
void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(vTint * a * a * level, 1.0); }`

/** Grains are the same whatever the scale: one that vanishes near the start comes back far away. */
const DUST_VERTEX = /* glsl */ `
uniform float zoom; uniform float smear; uniform float grain; uniform float blur; uniform float amount; uniform float time; uniform float aspect; uniform float focus;
attribute vec4 way; attribute vec2 kind;
varying vec2 vAt; varying float vLong; varying float vAlpha; varying float vKind;
const float SPAN = 5.0;
void main() {
  float phase = fract(way.w - zoom / SPAN);
  float far = 0.42 * exp(phase * SPAN);
  vec3 sway = vec3(sin(time * 0.31 + kind.x * 40.0), cos(time * 0.23 + kind.x * 70.0), sin(time * 0.19 + kind.x * 90.0)) * 0.02 * far;
  vec3 start = vec3(-${WAY.toFixed(1)}, 0.0, 0.0);
  vec4 a = viewMatrix * vec4(start + way.xyz * far + sway, 1.0);
  vec4 b = viewMatrix * vec4(start + way.xyz * far * (1.0 + smear) + sway, 1.0);
  float depth = max(0.05, -a.z);
  float real = 0.0045 * grain * (0.35 + kind.x * kind.x * 1.6) * min(far, 14.0);
  float spread = 0.05 * blur * abs(depth - focus) / focus * (0.5 + kind.x);
  float radius = real + spread;
  vec2 pa = a.xy / depth; vec2 pb = b.z < -0.05 ? b.xy / -b.z : pa;
  vec2 along = pb - pa; float len = length(along); vec2 dir = len > 1e-5 ? along / len : vec2(1.0, 0.0);
  float seen = radius / depth;
  vec2 corner = vec2(position.x * (seen + len * 0.5), position.y * seen);
  vec2 at = (pa + pb) * 0.5 + dir * corner.x + vec2(-dir.y, dir.x) * corner.y;
  gl_Position = projectionMatrix * vec4(at * depth, -depth, 1.0);
  vAt = corner / seen; vLong = len * 0.5 / seen; vKind = kind.y;
  float keep = step(kind.x * 0.97, amount);
  vAlpha = keep * smoothstep(0.0, 0.1, phase) * smoothstep(1.0, 0.8, phase) * clamp(real * real / (radius * radius) * 2.6, 0.035, 1.0) / (1.0 + vLong * 0.6) * smoothstep(0.7, 2.2, depth);
  if (keep < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const DUST_FRAGMENT = /* glsl */ `
uniform vec3 tint; uniform float blur; varying vec2 vAt; varying float vLong; varying float vAlpha; varying float vKind;
void main() {
  float d = length(vec2(max(0.0, abs(vAt.x) - vLong), vAt.y));
  // Out of focus, a point becomes a disc with a brighter edge.
  float disc = smoothstep(1.0, 0.86, d) * (0.5 + 0.75 * smoothstep(0.55, 0.95, d));
  float soft = pow(max(0.0, 1.0 - d), 1.7) * 1.6;
  float alpha = mix(soft, disc, clamp(blur * 0.75, 0.0, 1.0) * smoothstep(2.2, 0.2, vLong)) * vAlpha;
  gl_FragColor = vec4(tint * (0.6 + vKind * 0.9) * alpha, 1.0);
}`

const TRACK_VERTEX = `varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
/** The way already covered, then a dotted line, over a rule whose marks slide as the scale changes. */
const TRACK_FRAGMENT = /* glsl */ `
uniform float decade; uniform float presence; uniform vec3 tint; varying vec3 vAt;
float marks(float x, float gap, float thick) { float at = abs(fract(x / gap + 0.5) - 0.5) * gap; return smoothstep(thick, thick * 0.4, at); }
void main() {
  float x = vAt.x; float across = abs(vAt.z);
  float soft = max(0.010, fwidth(across) * 0.8);
  float core = smoothstep(0.016 + soft, 0.016 - soft * 0.4, across) * min(1.0, 0.02 / soft + 0.3);
  float done = step(x, ${WAY.toFixed(1)});
  float dash = step(0.5, fract(x * 1.6));
  float line = core * mix(0.42 * dash, 1.5, done);
  float small = pow(10.0, -decade);
  float wide = max(0.012, fwidth(x) * 0.9);
  float rule = marks(x, small, wide) * step(across, 0.09) * smoothstep(0.1, 0.5, small) * 0.4 + marks(x, small * 10.0, wide) * step(across, mix(0.2, 0.09, decade)) * mix(0.8, 0.4, decade);
  float ends = smoothstep(0.0, 0.05, x) * smoothstep(70.0, 6.0, x);
  float alpha = (line + rule * (1.0 - core)) * ends * presence;
  gl_FragColor = vec4(tint * alpha, alpha);
}`

const GATE_FRAGMENT = /* glsl */ `
uniform float presence; uniform float flash; uniform vec3 tint; varying vec3 vAt;
void main() {
  float d = length(vAt.xy); float wide = 0.012 + flash * 0.05;
  float soft = fwidth(d);
  float ring = smoothstep(wide + soft, wide * 0.4, abs(d - 0.93)) * min(1.0, wide / soft + 0.25);
  float inner = smoothstep(0.55, 0.93, d) * step(d, 0.93) * (0.05 + flash * 0.5);
  float ticks = step(0.86, d) * step(d, 0.92) * step(0.965, cos(atan(vAt.y, vAt.x) * 42.0));
  float alpha = (ring * (1.1 + flash * 3.0) + inner + ticks * 0.5) * presence;
  gl_FragColor = vec4(tint * alpha, alpha);
}`

const glow = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const

export type StarLight = Record<"density" | "time" | "level", THREE.IUniform<number>>

/** Stars on a sphere around the eye. */
export function createStars(count: number, random: Random, uniforms: StarLight): THREE.Points {
  const [positions, sizes, tints] = [new Float32Array(count * 3), new Float32Array(count), new Float32Array(count * 3)]
  const color = new THREE.Color()
  for (let i = 0; i < count; i++) {
    // A third of them along a band, as in any night far from towns.
    const isBand = random() < 0.4
    const angle = random() * Math.PI * 2
    const height = isBand ? gaussian(random) * 0.12 : random() * 2 - 1
    const place = new THREE.Vector3(Math.cos(angle), height, Math.sin(angle)).normalize()
    if (isBand) place.applyAxisAngle(new THREE.Vector3(0.7, 0, 0.7).normalize(), 0.85)
    place.multiplyScalar(1100).toArray(positions, i * 3)
    const bright = random() ** 9
    sizes[i] = 1.3 + bright * 2.6 + random() * 0.6
    color.setHSL(random() < 0.65 ? 0.6 : 0.08, 0.55 * random(), 0.75).multiplyScalar(0.22 + random() * 0.5 + bright * 3).toArray(tints, i * 3)
  }
  const field = new THREE.BufferGeometry()
  field.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  field.setAttribute("size", new THREE.BufferAttribute(sizes, 1))
  field.setAttribute("tint", new THREE.BufferAttribute(tints, 3))
  const stars = new THREE.Points(field, new THREE.ShaderMaterial({ ...glow, uniforms, vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT }))
  stars.renderOrder = -9
  return stars
}

/** All that is around the things: the sky, its stars, the grains in suspension, and the marks of the journey. */
export class Air {
  readonly group = new THREE.Group()
  /** Follows the eye. */
  readonly far = new THREE.Group()
  private readonly sky = { sky: { value: new THREE.Color() }, haze: { value: new THREE.Color() }, veil: { value: new THREE.Color() }, rim: { value: new THREE.Color() }, clouds: { value: 1 }, drift: { value: 0 } }
  private readonly stars = { density: { value: 1 }, time: { value: 0 }, level: { value: 1 } }
  private readonly dust = {
    zoom: { value: 0 }, smear: { value: 0 }, grain: { value: 1 }, blur: { value: 1 }, amount: { value: 1 }, time: { value: 0 }, aspect: { value: 1 }, focus: { value: 12 }, tint: { value: new THREE.Color() },
  }
  private readonly track = { decade: { value: 0 }, presence: { value: 0 }, tint: { value: new THREE.Color("#eaf2ff") } }
  readonly gate = { presence: { value: 0 }, flash: { value: 0 }, tint: { value: new THREE.Color("#ffffff") } }
  readonly ring: THREE.Mesh

  constructor(starCount: number, grainCount: number) {
    const random = createRandom(42)
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.ShaderMaterial({ uniforms: this.sky, side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: SKY_FRAGMENT }),
    )
    dome.scale.setScalar(1200)
    dome.renderOrder = -10
    const stars = createStars(starCount, random, this.stars)
    this.far.add(dome, stars)

    const quad = new THREE.PlaneGeometry(2, 2)
    const [ways, kinds] = [new Float32Array(grainCount * 4), new Float32Array(grainCount * 2)]
    for (let i = 0; i < grainCount; i++) {
      const place = new THREE.Vector3(0.35 + random() * 1.1, gaussian(random) * 0.42, gaussian(random) * 0.62).normalize()
      ways.set([place.x, place.y, place.z, random()], i * 4)
      kinds.set([random(), random()], i * 2)
    }
    quad.setAttribute("way", new THREE.InstancedBufferAttribute(ways, 4))
    quad.setAttribute("kind", new THREE.InstancedBufferAttribute(kinds, 2))
    const dust = new THREE.InstancedMesh(quad, new THREE.ShaderMaterial({ ...glow, uniforms: this.dust, vertexShader: DUST_VERTEX, fragmentShader: DUST_FRAGMENT }), grainCount)
    dust.frustumCulled = false
    dust.renderOrder = 10

    const strip = new THREE.PlaneGeometry(80, 0.5).rotateX(-Math.PI / 2).translate(40, 0, 0)
    const track = new THREE.Mesh(strip, new THREE.ShaderMaterial({ ...glow, uniforms: this.track, vertexShader: TRACK_VERTEX, fragmentShader: TRACK_FRAGMENT, side: THREE.DoubleSide }))
    track.position.x = -WAY
    track.renderOrder = 12
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2).rotateY(Math.PI / 2), new THREE.ShaderMaterial({ ...glow, uniforms: this.gate, vertexShader: "varying vec3 vAt; void main() { vAt = vec3(uv * 2.2 - 1.1, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: GATE_FRAGMENT, side: THREE.DoubleSide }))
    this.ring.renderOrder = 13
    this.group.add(dust, track, this.ring)
  }

  /** `zoom` is the logarithm of the distance, `units` the length of a metre, `smear` how far a grain goes while the eye is open. */
  update(mood: Mood, { time, drift, zoom, units, smear, presence, density, focus }: { time: number; drift: number; zoom: number; units: number; smear: number; presence: number; density: number; focus: number }): void {
    const { sky, stars, dust, track } = this
    for (const name of ["sky", "haze", "veil", "rim"] as const) sky[name].value.copy(mood[name])
    sky.drift.value = drift
    stars.density.value = density
    stars.time.value = dust.time.value = time
    stars.level.value = mood.stars
    dust.zoom.value = zoom
    dust.smear.value = smear
    dust.grain.value = mood.grain
    dust.blur.value = mood.blur
    dust.amount.value = mood.grains
    dust.focus.value = focus
    dust.tint.value.copy(mood.dust)
    const log = Math.log10(1 / units)
    track.decade.value = log - Math.floor(log)
    track.presence.value = presence
  }
}
