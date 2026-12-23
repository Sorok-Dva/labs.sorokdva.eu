import * as THREE from "three"
import { lerp, smoothstep, TAU } from "../../../shared/math.ts"
import { createRandom, gaussian } from "../../../shared/random.ts"
import { Galaxy } from "../world/deep.ts"
import type { Quality } from "../world/things/thing.ts"
import { Bang } from "./bang.ts"
import { Canvas, type Cue, ENLARGE, path, shining, vec } from "./optics.ts"
import { CHAPTERS } from "./reel.ts"

/**
 * From the first instant to the first light, without a cut: `stage` goes from 0 to 3.
 * It goes off everywhere at once. There is no middle to it, and nothing outside it.
 */
const FIRST = /* glsl */ `
uniform float stage; uniform float isCalm; uniform sampler2D burst; uniform vec2 texel;
${ENLARGE}
float folds(vec3 p) { vec3 q = p + vec3(fbm3(p * 1.3), fbm3(p * 1.3 + 5.0), fbm3(p * 1.3 + 9.0)) * 1.5; return 1.0 - abs(fbm(q) * 2.2 - 1.0); }
void main() {
  vec3 way = ray(); float s = stage; vec3 color = vec3(0.0);
  // What is left of the blow gives way to a fog. Without the blow, it comes up slowly, from everywhere.
  float filled = isCalm > 0.5 ? smoothstep(0.0, 0.55, s) : smoothstep(0.22, 0.66, s);
  if (filled < 1.0 && isCalm < 0.5) color = enlarge(burst, texel, vAt * 0.5 + 0.5);
  float hot = smoothstep(0.75, 1.5, s); float warm = smoothstep(1.6, 2.15, s);
  // Everything goes away from everything: the folds get wider and wider.
  float grow = exp(-s * 0.42); vec3 flow = way * (6.2 * grow) + vec3(0.0, time * 0.035, s * 1.5);
  float churn = folds(flow); float threads = pow(max(0.0, churn), 5.0); float slow = fbm3(way * 2.2 + 3.0 + s * 0.3);
  vec3 deep = mix(vec3(0.30, 0.16, 0.62), vec3(0.10, 0.22, 0.60), hot); deep = mix(deep, vec3(0.52, 0.15, 0.03), warm);
  vec3 high = mix(vec3(1.0, 0.86, 1.0), vec3(0.80, 0.92, 1.0), hot); high = mix(high, vec3(1.0, 0.66, 0.28), warm);
  float dense = smoothstep(0.25, 0.75, slow);
  vec3 fog = deep * (0.10 + churn * churn * 0.95) * (0.30 + dense * 1.1) + high * threads * (0.22 + dense * 0.62) + high * 0.10 * dense * churn;
  fog *= mix(1.25, 0.90, smoothstep(0.6, 1.4, s));
  color = mix(color, fog, filled);
  // It lifts at last: holes open, and through them there is nothing but the dark.
  float lifted = smoothstep(2.20, 2.86, s);
  if (lifted > 0.0) {
    float veil = fbm(way * vec3(2.1, 2.7, 2.1) + vec3(time * 0.03, 0.0, 5.0)) + churn * 0.16; float clear = smoothstep(veil - 0.10, veil + 0.13, lifted * 1.12);
    float rim = clear * (1.0 - clear) * 4.0;
    vec3 night = vec3(0.075, 0.016, 0.008) * (0.3 + fbm3(way * 4.0 + 2.0)) * (1.0 - smoothstep(2.7, 3.05, s) * 0.85);
    color = mix(color * (1.0 - lifted * 0.55), night, clear) + vec3(1.0, 0.46, 0.14) * rim * 0.30 * (1.0 - lifted);
  }
  gl_FragColor = vec4(color, 1.0);
}`

/** Seen from near enough, a grain is four of them, that end up holding together. */
const GRAIN = /* glsl */ `
uniform float join; varying vec3 vTint; varying float vWide; varying float vTurn;
float ball(vec2 p, vec2 at) { float d = length(p - at) / 0.30; return exp(-d * d * 2.2) + smoothstep(1.0, 0.8, d) * 0.35; }
void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0; float d = length(p);
  float a = max(0.0, 1.0 - d); float dot_ = a * a * 1.6;
  if (vWide > 9.0) {
    float c = cos(vTurn); float s = sin(vTurn); p = mat2(c, s, -s, c) * p; float gap = mix(0.72, 0.17, join);
    float four = ball(p, vec2(gap, gap * 0.4)) + ball(p, vec2(-gap, gap * 0.5)) * 0.8 + ball(p, vec2(gap * 0.3, -gap)) * 0.9 + ball(p, vec2(-gap * 0.35, gap * -0.65)) * 0.7;
    dot_ = mix(dot_, four * 0.8 * smoothstep(1.0, 0.75, d) + a * a * 0.35 * join, smoothstep(9.0, 16.0, vWide));
  }
  gl_FragColor = vec4(vTint * dot_, 1.0);
}`
const GRAINS = 1500
/** The chapter of the birth is a little more than the first of the three stages. */
export const BIRTH_STAGE = 1.05
const SECONDS_PER_STAGE = CHAPTERS.find(({ id }) => id === "birth")!.seconds / BIRTH_STAGE

export class FirstLight extends Canvas {
  private readonly stage: { value: number }
  private readonly dust = { zoom: { value: 0 }, level: { value: 0 }, density: { value: 1 }, join: { value: 0 }, tint: { value: new THREE.Color() }, time: { value: 0 } }

  private readonly isCalm: { value: number }
  private readonly bang: Bang

  constructor() {
    const stage = { value: 0 }
    const isCalm = { value: 0 }
    const [burst, texel]: THREE.IUniform[] = [{ value: null }, { value: null }]
    super(FIRST, { stage, isCalm, burst, texel })
    this.stage = stage
    this.isCalm = isCalm
    this.bang = new Bang(this.sight)
    burst.value = this.bang.texture
    texel.value = this.bang.texel.value
    this.scene.add(this.bang.streaks)
    const random = createRandom(138)
    const [places, kinds] = [new Float32Array(GRAINS * 3), new Float32Array(GRAINS * 3)]
    for (let i = 0; i < GRAINS; i++) {
      places.set([gaussian(random) * 1.5, gaussian(random), 0.35 - random() ** 0.8 * 3.4], i * 3)
      kinds.set([random(), random() ** 1.6, random() * TAU], i * 3)
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(places, 3)).setAttribute("kind", new THREE.BufferAttribute(kinds, 3))
    // Each one keeps going away from all the others.
    const grains = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...shining, uniforms: this.dust, depthTest: false,
      vertexShader: "uniform float zoom; uniform float level; uniform float density; uniform float time; uniform vec3 tint; attribute vec3 kind; varying vec3 vTint; varying float vWide; varying float vTurn; void main() { float phase = fract(kind.x + zoom); vec3 p = position * (0.35 + phase * 3.2) + vec3(sin(time + kind.z), cos(time * 0.8 + kind.z), 0.0) * 0.03; p.z += phase * 1.6 - 0.6; vec4 at = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * at; float wide = (0.35 + kind.y * kind.y * 1.5) * 40.0 / max(0.16, -at.z); vWide = min(wide, 88.0); gl_PointSize = max(1.5, vWide) * density; vTurn = kind.z + time * (kind.y - 0.5); float near = smoothstep(9.0, 40.0, wide); vTint = tint * (0.35 + kind.y) * level * smoothstep(0.0, 0.15, phase) * smoothstep(1.0, 0.8, phase) * smoothstep(0.1, 0.4, -at.z) * mix(1.0, 0.55, near); }",
      fragmentShader: GRAIN,
    }))
    grains.frustumCulled = false
    this.scene.add(grains)
  }

  override setSize(width: number, height: number): void {
    this.bang.setSize(width, height)
  }

  override prepare(renderer: THREE.WebGLRenderer): void {
    this.bang.draw(renderer)
  }

  /** Here the share of the way is the stage itself, from 0 to 3. */
  override update(cue: Cue): void {
    const { u, time, aspect, pixels, isQuiet } = cue
    const since = u * SECONDS_PER_STAGE
    // The blow opens the eye wide, and shakes it.
    const blow = isQuiet ? 0 : Math.exp(-since * 1.5) * smoothstep(0, 0.12, since)
    const shake = isQuiet ? 0 : Math.exp(-since * 1.9) * smoothstep(0, 0.1, since) * 0.045
    const to = vec(0.12 + Math.sin(since * 47) * shake, 0.05 + Math.sin(since * 39 + 1) * shake, -1)
    this.look(cue, vec(0, 0, 0), to, 52 + blow * 48, 70 + blow * 34, blow * 0.32)
    this.stage.value = u
    this.isCalm.value = Number(isQuiet)
    this.bang.update(since, aspect, pixels, !isQuiet && u > 0 && u < 0.8)
    this.dust.zoom.value = (isQuiet ? 0.2 : 1) * u * 0.62
    this.dust.time.value = time * 0.7
    this.dust.density.value = pixels / 900
    this.dust.level.value = smoothstep(0.62, 0.95, u) * smoothstep(2.62, 2.25, u) * 0.85
    this.dust.join.value = smoothstep(1.25, 1.72, u)
    this.dust.tint.value.set("#fff2ff").lerp(new THREE.Color("#ffe2b0"), smoothstep(1.3, 2, u))
  }
}

const STARS = 15
/** Gas nobody has ever lit, then a few huge stars, one after the other. */
const NIGHT = /* glsl */ `
uniform float steps; uniform vec4 stars[${STARS}];
/** Threads of gas, thicker where they meet. */
float threads(vec3 p) { vec3 q = p + (vec3(noise(p * 1.7), noise(p * 1.7 + 8.0), noise(p * 1.7 + 17.0)) - 0.5) * 0.9; float a = 1.0 - abs(noise(q * 2.0) * 2.0 - 1.0); float b = 1.0 - abs(noise(q * 4.7 + 5.0) * 2.0 - 1.0); float c = noise(q * 13.0); return max(0.0, pow(a, 9.0) * 1.0 + pow(a * b, 7.0) * 3.4 + c * 0.20 * a * a - 0.15); }
void main() {
  vec3 way = ray(); vec3 color = vec3(0.0);
  float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (float i = 0.0; i < 26.0; i++) {
    if (i >= steps) break;
    float far = 1.0 + (i + shift) * 4.8 / steps; vec3 p = eye + way * far; float gas = threads(p * 0.62);
    if (gas <= 0.0) continue;
    vec3 lit = vec3(0.022, 0.012, 0.020);
    for (int k = 0; k < ${STARS}; k++) { vec3 to = p - stars[k].xyz; float d = dot(to, to); lit += mix(vec3(0.34, 0.58, 1.0), vec3(0.40, 0.10, 0.17), smoothstep(0.03, 0.6, d)) * stars[k].w * 0.085 / (0.035 + d * 3.4) * exp(-d * 0.55); }
    color += lit * gas * 9.6 / steps * smoothstep(7.0, 3.0, far);
  }
  gl_FragColor = vec4(color, 1.0);
}`

export class FirstStars extends Canvas {
  private readonly places: THREE.Vector4[]
  private readonly lights: THREE.Points
  private readonly dots = { density: { value: 1 }, time: { value: 0 } }

  constructor({ detail }: Quality) {
    const random = createRandom(31)
    // The first one is the one the camera goes to.
    const places = Array.from({ length: STARS }, (_, i) => (i ? new THREE.Vector4((random() - 0.5) * 5.2, (random() - 0.5) * 3.2, -1.7 - random() * 3.6, 0) : new THREE.Vector4(0.42, 0.16, -2.5, 0)))
    super(NIGHT, { stars: { value: places }, steps: { value: detail < 1 ? 14 : 24 } }, detail < 1 ? 0.35 : 0.45)
    this.places = places
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(places.flatMap(({ x, y, z }) => [x, y, z])), 3))
    geometry.setAttribute("level", new THREE.BufferAttribute(new Float32Array(STARS), 1))
    this.lights = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...shining, depthTest: false, uniforms: this.dots,
      vertexShader: "uniform float density; attribute float level; varying float vLevel; void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * at; vLevel = level; gl_PointSize = clamp(320.0 / max(0.3, -at.z), 40.0, 420.0) * density; }",
      fragmentShader: "uniform float time; varying float vLevel; void main() { vec2 p = (gl_PointCoord - 0.5) * 2.0; float d = length(p); if (d > 1.0) discard; float core = exp(-d * d * 420.0) * 30.0; float halo = 0.030 / (0.012 + d * d * 9.0) * smoothstep(1.0, 0.2, d); gl_FragColor = vec4((vec3(0.82, 0.91, 1.0) * core + vec3(0.42, 0.62, 1.0) * halo) * vLevel, 1.0); }",
    }))
    this.lights.frustumCulled = false
    this.scene.add(this.lights)
  }

  override update(cue: Cue): void {
    const { u, way, time, aspect } = cue
    this.look(cue, vec(lerp(-0.25, 0.1, way), lerp(-0.12, 0.05, way), lerp(0.55, -0.35, way)), vec(aspect < 1 ? 0.42 : 0.05, 0.1, -2.6), 46, 62)
    this.dots.density.value = cue.pixels / 900
    this.dots.time.value = time
    const levels = this.lights.geometry.getAttribute("level") as THREE.BufferAttribute
    this.places.forEach((place, i) => {
      // One, alone. Then the others, faster and faster.
      const from = i ? 0.60 + (1 - (1 - i / STARS) ** 1.7) * 0.32 : 0.40
      place.w = smoothstep(from, from + (i ? 0.09 : 0.16), u) * (i ? 0.45 + ((i * 7) % 5) * 0.13 : 1.15)
      levels.setX(i, place.w)
    })
    levels.needsUpdate = true
  }
}

const VOID = /* glsl */ `
void main() {
  vec3 way = ray(); vec3 color = vec3(0.0025, 0.0030, 0.0065) * (0.5 + fbm3(way * 3.0));
  // Other galaxies, too far to be more than a smudge.
  for (int i = 0; i < 2; i++) {
    float k = i == 0 ? 34.0 : 90.0; vec3 at = way * k; vec3 cell = floor(at); vec3 own = hash33(cell * 1.37 + float(i) * 7.0 + 0.5);
    vec3 to = fract(at) - 0.3 - own.yzx * 0.4; float d = length(vec3(to.x * (1.0 + own.x * 2.0), to.y * (1.0 + own.z * 2.0), to.z));
    color += mix(vec3(1.0, 0.72, 0.46), vec3(0.55, 0.70, 1.0), own.z) * exp(-d * 24.0) * step(0.955, hash3(cell + 5.0 + float(i))) * (i == 0 ? 0.42 : 0.30);
  }
  gl_FragColor = vec4(color, 1.0);
}`

/** How wound up our galaxy is, as in the sky of the journey. */
const OURS = 7.2
const CLUMPS = 9

/** Small galaxies falling on each other, until there is only a large one: ours. */
export class Gathering extends Canvas {
  private readonly dust = { fall: { value: 0 }, turn: { value: 0 }, density: { value: 1 }, level: { value: 1 } }
  private readonly disc: Galaxy
  private readonly whole = new THREE.Group()

  constructor({ detail }: Quality) {
    super(VOID)
    const random = createRandom(4)
    const count = detail < 1 ? 16_000 : 42_000
    const clumps = Array.from({ length: CLUMPS }, (_, i) => ({
      at: vec(gaussian(random), gaussian(random) * 0.55, gaussian(random)).normalize().multiplyScalar(0.75 + random() * 1.15),
      axis: vec(gaussian(random), gaussian(random), gaussian(random)).normalize(),
      wide: 0.1 + random() * 0.16, late: (i / CLUMPS) * 0.34, warm: random(),
    }))
    const [from, to, tints, kinds] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3)]
    const color = new THREE.Color()
    for (let i = 0; i < count; i++) {
      const clump = clumps[Math.floor(random() ** 1.3 * CLUMPS)]
      const turn = new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), clump.axis)
      const far = clump.wide * -Math.log(1 - random() * 0.985) * 0.42
      const side = random() * TAU
      vec(Math.cos(side) * far, gaussian(random) * clump.wide * 0.05, Math.sin(side) * far).applyQuaternion(turn).add(clump.at).toArray(from, i * 3)
      const isCore = random() < 0.24
      const r = isCore ? Math.abs(gaussian(random)) * 0.09 : 0.06 - Math.log(1 - random() * 0.972) * 0.27
      const angle = isCore || random() > 0.72 ? random() * TAU : (Math.log(r + 0.03) * OURS) / 2 + (random() < 0.5 ? 0 : Math.PI) + gaussian(random) * (0.22 + r * 0.14)
      to.set([Math.cos(angle) * r, gaussian(random) * (isCore ? 0.04 : 0.012), -Math.sin(angle) * r], i * 3)
      if (random() < 0.45 + clump.warm * 0.2) color.setHSL(0.08, 0.6, 0.66)
      else color.setHSL(0.6, 0.62, 0.72)
      color.multiplyScalar(0.12 + random() ** 7 * 1.8).toArray(tints, i * 3)
      kinds.set([clump.late + random() * 0.10, random() * TAU, 0.6 + random()], i * 3)
    }
    const geometry = new THREE.BufferGeometry()
    for (const [name, data] of [["position", from], ["goal", to], ["tint", tints], ["kind", kinds]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(data, 3))
    const stars = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...shining, depthTest: false, uniforms: this.dust,
      vertexShader: /* glsl */ `
        uniform float fall; uniform float turn; uniform float density; uniform float level; attribute vec3 goal; attribute vec3 tint; attribute vec3 kind; varying vec3 vTint;
        vec3 spun(vec3 p, float a) { float c = cos(a); float s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
        void main() {
          float u = clamp((fall - kind.x) / 0.56, 0.0, 1.0); float in_ = u * u * (3.0 - 2.0 * u);
          // They fall while turning, go past each other, come back, and settle.
          vec3 falling = spun(position * mix(1.0, 0.16, in_), in_ * 2.6); float swing = sin(u * 9.0) * (1.0 - u) * u;
          falling += vec3(cos(kind.y), sin(kind.y * 1.7) * 0.5, sin(kind.y)) * swing * 0.42 * kind.z;
          float settled = smoothstep(0.45, 1.0, u); vec3 there = spun(goal, turn * 0.6 / (0.25 + length(goal)) - (1.0 - settled) * 1.6);
          vec4 at = modelViewMatrix * vec4(mix(falling, there, settled), 1.0); gl_Position = projectionMatrix * at;
          gl_PointSize = clamp(1.4 + 0.9 / max(0.2, -at.z) + (1.0 - settled) * 0.7, 1.6, 4.0) * density;
          float born = exp(-pow((u - 0.52) * 4.0, 2.0));
          vTint = (tint + vec3(0.14, 0.24, 0.50) * born * tint.b * 1.6) * level * smoothstep(0.02, 0.2, -at.z);
        }`,
      fragmentShader: "varying vec3 vTint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = max(0.0, 1.0 - d); gl_FragColor = vec4(vTint * a * a * 1.7, 1.0); }",
    }))
    stars.frustumCulled = false
    this.disc = new Galaxy(detail < 1 ? 3000 : 8000, [OURS, 0.7, 0.8, 3])
    this.whole.rotation.set(0.30, 0, 0.16)
    this.whole.add(stars, this.disc.group)
    this.scene.add(this.whole)
  }

  override update(cue: Cue): void {
    const { u, way, aspect, pixels } = cue
    const from = path(vec(0.4, 0.75, 3.4), vec(-0.35, 1.05, 2.05), smoothstep(0, 1.1, way))
    this.look(cue, from, vec(aspect < 1 ? 0 : -0.18, aspect < 1 ? -0.18 : -0.06, 0), 42, 62)
    this.dust.fall.value = u * 1.06
    this.dust.turn.value = (u - 1) * 0.9
    this.dust.density.value = pixels / 900
    this.dust.level.value = lerp(2.3, 0.75, smoothstep(0.35, 0.95, u))
    const settled = smoothstep(0.62, 1, u)
    this.disc.group.rotation.y = (u - 1) * 0.5
    this.disc.update(settled * 0.85, 0.5, pixels / 900)
  }
}
