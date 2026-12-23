import * as THREE from "three"
import { lerp, smoothstep, TAU } from "../../../shared/math.ts"
import { createRandom } from "../../../shared/random.ts"
import type { Quality } from "../world/things/thing.ts"
import { createBird, createFern, createLongNeck, createPalm, createSkin, createSpire, type Light, stride } from "./figures.ts"
import { Grove, NOTHING, stand } from "./land.ts"
import { type Cue, path, vec } from "./optics.ts"
import { type Chapter, startOf } from "./reel.ts"

const since = (id: Chapter): number => startOf(id) - startOf("dinosaurs")
/** Seconds of the last evening: when the light comes, when the air follows, when the fire does. */
const [FLASH, BLAST, FIRE] = [since("flash"), since("blast"), since("fire")]
/** The wind takes this long to cross the plain, once it can be seen. */
export const HIT = BLAST + 2.9
/** Further than anything that can be seen. */
const NOWHERE = 1e4

/**
 * The sky of the last evening, and what crosses the plain afterwards: a wall of dust, `front` metres away, then a wall of fire,
 * `blaze` metres away. Things that stand behind them are hidden by them.
 */
const EVENING = /* glsl */ `
uniform float dust; uniform float glow; uniform float flash; uniform float front; uniform float blaze; uniform float burn; uniform float gale; uniform vec3 fallen;
vec3 haze(vec3 d) {
  vec3 s = normalize(vec3(0.20, 0.070, -1.0)); float near = max(0.0, dot(d, s)); float up = max(0.0, d.y);
  vec3 c = mix(vec3(0.86, 0.34, 0.12), vec3(0.20, 0.085, 0.15), smoothstep(0.0, 0.30, up)); c = mix(c, vec3(0.028, 0.030, 0.085), smoothstep(0.22, 0.85, up)); c = mix(c * 0.62, c, 0.25 + 0.75 * pow(near, 3.0)); c += vec3(1.0, 0.50, 0.16) * pow(near, 16.0) * 0.55;
  float away = length((d - fallen) * vec3(1.0, 1.35, 1.0)); c = mix(c, c * vec3(0.42, 0.30, 0.38), glow * 0.85); c += vec3(1.0, 0.60, 0.27) * glow * (0.10 / (0.030 + away * away * 1.5)) * 0.62;
  // For a moment there is only that light, and it comes from there.
  c = mix(c, vec3(2.5, 2.62, 2.75) * (0.72 + 0.9 * exp(-away * away * 1.6)), flash);
  if (dust < 0.01) return c;
  // In the dust, the wind is all there is to see: it comes from there, and goes past on every side.
  vec2 q = d.xy / max(0.2, -d.z) - vec2(-0.12, 0.10); float off = length(q); vec2 way = q / max(0.02, off); float past = log(off + 0.22); float wind = fbm3(vec3(way * 3.4, past * 1.5 - time * 3.1)) * 0.62 + fbm3(vec3(way * 9.0, past * 2.2 - time * 4.6 + 7.0)) * 0.38;
  // Where it comes from there is nothing to see but dust. Nor anywhere else for those who asked for less motion: the gale is then under zero.
  wind = mix(0.30, smoothstep(0.24, 0.72, wind), smoothstep(0.10, 0.75, off) * step(0.0, gale));
  vec3 veil = mix(vec3(0.105, 0.048, 0.027), vec3(0.030, 0.018, 0.015), smoothstep(-0.1, 0.6, d.y)); veil = mix(veil, mix(vec3(0.055, 0.026, 0.018), vec3(0.52, 0.27, 0.145), wind), abs(gale)) + vec3(1.0, 0.44, 0.13) * exp(-max(0.0, d.y + 0.02) * 4.5) * burn * 0.75;
  return mix(c, veil, dust);
}
/** What the wind carries, with the light behind it. */
vec4 storm(vec3 from, vec3 d, float far) {
  float t = (from.z + front) / max(1e-3, -d.z); if (front > 900.0 || front < 0.05 || d.z > -0.04 || t > far) return vec4(0.0);
  vec3 p = from + d * t; float near = smoothstep(120.0, 10.0, front); vec2 q = p.xy * mix(0.10, 0.24, near);
  vec3 bent = vec3(q.x, q.y - time * 0.55, time * 0.4); float a = noise(bent * 0.9 + 5.0); float n = fbm(bent + a * 1.1); float lumps = 1.0 - abs(noise(bent * 2.3 + a * 2.0) * 2.0 - 1.0);
  float high = 11.0 * (0.62 + 0.75 * fbm3(vec3(p.x * 0.05, time * 0.3, 3.0))) * smoothstep(135.0, 90.0, front); float fine = noise(bent * 9.0 + n * 3.0); float body = smoothstep(high * 1.05, high * 0.90, p.y - (n - 0.5) * 7.5 - lumps * 1.8 - (fine - 0.5) * 1.5);
  float low = exp(-max(0.0, p.y) * 0.20); vec3 c = mix(vec3(0.026, 0.014, 0.012), vec3(0.20, 0.095, 0.050), n * n * 1.7) * (0.5 + lumps * 0.7 + fine * 0.4) + vec3(0.42, 0.20, 0.10) * low * n * 0.55;
  c += vec3(1.0, 0.52, 0.22) * body * (1.0 - body) * 4.0 * 0.38 * (0.3 + glow);
  // What it reaches goes into it little by little.
  return vec4(c, body * smoothstep(0.0, 3.0, far - t));
}
/** Flames as high as hills, in three rows. */
vec4 wildfire(vec3 from, vec3 d, float far) {
  if (blaze > 900.0 || d.z > -0.04) return vec4(0.0);
  vec3 sum = vec3(0.0); float cover = 0.0;
  for (float i = 0.0; i < 3.0; i++) {
    float t = (from.z + blaze + i * (2.0 + blaze * 0.10)) / max(1e-3, -d.z); if (t > far || t < 0.0 || cover > 0.98) continue;
    vec3 p = from + d * t; float scale = mix(0.62, 0.15, smoothstep(4.0, 55.0, blaze)); vec3 q = vec3(p.x * scale + i * 7.0, p.y * scale * 0.50 - time * (1.05 - i * 0.2), time * 0.28 + i * 3.0);
    q.x += (noise(q * vec3(1.6, 1.0, 1.0) + 4.0) - 0.5) * 0.9 + (noise(q * vec3(4.5, 2.4, 1.0) + 14.0) - 0.5) * 0.30; float n = fbm(q * vec3(1.35, 0.72, 1.0)); float lick = 1.0 - abs(noise(q * vec3(4.2, 1.15, 1.0) + n * 1.2) * 2.0 - 1.0); lick = lick * 0.62 + (1.0 - abs(noise(q * vec3(10.5, 2.6, 1.6) + 5.0) * 2.0 - 1.0)) * 0.38;
    float h = p.y / (12.5 * (0.40 + 1.0 * noise(vec3(p.x * 0.09 + i * 5.0, time * 0.5, 8.0)))); float heat = n * 1.05 + lick * lick * 0.58 - h * 0.66 - 0.02; float body = smoothstep(0.30, 0.44, heat);
    vec3 c = mix(vec3(0.13, 0.036, 0.012), vec3(0.80, 0.27, 0.050), smoothstep(0.30, 0.56, heat)); c = mix(c, vec3(1.35, 0.58, 0.105), smoothstep(0.54, 0.84, heat)); c = mix(c, vec3(2.0, 1.30, 0.52), smoothstep(0.90, 1.20, heat)); c *= 1.0 - i * 0.18;
    // The smoke above, lit from below.
    float smoke = smoothstep(2.3, 0.6, h + (n - 0.5) * 1.4) * 0.90; vec3 grey = mix(vec3(0.022, 0.014, 0.012), vec3(0.42, 0.170, 0.066), smoothstep(1.7, 0.35, h) * n * 1.5);
    float all = max(body, smoke); sum += mix(grey, c, body) * all * (1.0 - cover); cover += all * (1.0 - cover);
  }
  return vec4(sum, cover);
}`
/** Whatever is nearer than the thing hides it. */
const BETWEEN = "vec4 wall = storm(cameraPosition, d, far); c = mix(c, wall.rgb, wall.a); vec4 fire = wildfire(cameraPosition, d, far); c = c * (1.0 - fire.a) + fire.rgb; c = mix(c, vec3(2.0, 1.10, 0.36), smoothstep(0.55, 1.0, burn));"
const PLAIN = /* glsl */ `
uniform vec3 star; uniform float fall; uniform vec3 fromSky; uniform float dome; uniform float crown; uniform float quake; uniform vec3 shades[9];
${EVENING}
float ridge(float a, float k, float high) { return high * (0.45 + 0.75 * fbm3(vec3(a * k, k, 1.0))) + 0.006 * noise(vec3(a * 90.0, k, 2.0)) + 0.010 * pow(noise(vec3(a * 210.0, k, 4.0)), 3.0); }
void main() {
  vec3 d = ray(); vec3 color = haze(d); float turn = atan(d.x, -d.z); float a = acos(clamp(dot(d, star), -1.0, 1.0)); float seen = (1.0 - dust) * (1.0 - flash); float reach = d.y < 0.0 ? -eye.y / d.y : 1e6;
  if (d.y > -0.02) {
    vec2 q = d.xz / (d.y + 0.16) * vec2(0.8, 2.6); float n = fbm(vec3(q * 0.8 + vec2(time * 0.01, 0.0), 2.0)); float band = smoothstep(0.46, 0.78, n) * smoothstep(0.02, 0.12, d.y) * smoothstep(0.75, 0.25, d.y); vec2 off = vec2(turn - atan(fallen.x, -fallen.z), d.y); float far = length(off * vec2(1.0, 1.12));
    color = mix(color, color * 0.55 + vec3(1.0, 0.36, 0.12) * (0.10 + 0.55 * pow(max(0.0, dot(d, star)), 5.0)) * (1.0 - dust) + vec3(1.0, 0.56, 0.24) * glow * 0.20 / (0.12 + far * far * 2.2) * (1.0 - dust), band * 0.75);
    color += vec3(1.0, 0.62, 0.24) * smoothstep(0.086, 0.083, a) * 1.35 * seen * (1.0 - glow * 0.5); color += vec3(0.8, 0.86, 1.0) * step(0.993, hash3(floor(d * 170.0))) * smoothstep(0.35, 0.8, d.y) * 0.35 * seen;
    // It crosses the whole sky in a breath, and leaves a line of fire.
    if (fall > 0.0) {
      vec3 head = normalize(mix(fromSky, fallen, fall)); vec3 axis = normalize(cross(fromSky, fallen)); vec3 way = cross(axis, head); vec3 to = d - head; float along = atan(dot(d, way), dot(d, head)); float side = abs(dot(d, axis));
      float tail = smoothstep(0.0, -0.012, along) * smoothstep(-0.95, -0.02, along); float isUp = 1.0 - smoothstep(0.985, 1.0, fall);
      color += vec3(1.0, 0.80, 0.52) * (exp(-pow(side / (0.0032 + 0.012 * -min(0.0, along)), 2.0)) * tail * tail * 1.6 * seen * (1.0 - smoothstep(0.1, 0.55, crown)) + isUp * (exp(-dot(to, to) * 9000.0) * 9.0 + 0.0016 / (0.0012 + dot(to, to)) * (0.55 + fall * 0.8)));
    }
    // What the ground has become, over there, and what it throws above the sky.
    if (dome > 0.0) {
      float rough = fbm(vec3(off * 9.0, time * 0.22)); float edge = far / dome + (rough - 0.48) * 0.55; float ball = smoothstep(1.03, 0.86, edge); vec3 fire = mix(vec3(0.85, 0.27, 0.06), vec3(1.0, 0.74, 0.40), smoothstep(1.0, 0.45, edge)) * (0.55 + 2.4 * smoothstep(0.95, 0.15, edge)) * (0.45 + rough * 1.15);
      // Sprays, that bend as they fall back.
      float lean = atan(off.x, max(0.001, off.y)) * (1.0 - 0.30 * smoothstep(0.0, 0.9, far)); float thread = pow(noise(vec3(lean * 11.0, far * 1.7 - time * 0.22, 6.0)), 3.4) * 2.2 + pow(noise(vec3(lean * 37.0, far * 4.0 - time * 0.45, 9.0)), 5.0) * 1.9; float up = smoothstep(crown * (0.72 + 0.5 * noise(vec3(lean * 5.0, 2.0, 1.0))), dome * 0.9, far) * smoothstep(dome * 0.7, dome * 1.1, far) * smoothstep(1.15, 0.35, abs(lean));
      color += vec3(1.0, 0.50, 0.20) * thread * up * up * (0.10 + 0.06 / (0.06 + far)) * (1.0 - dust); color = mix(color, fire, ball * (1.0 - dust) * (1.0 - flash * 0.4));
    }
    for (int i = 0; i < 3; i++) { float k = 3.0 + float(i) * 2.3; float top = ridge(turn + float(i) * 3.0, k, 0.075 - float(i) * 0.021); float land = smoothstep(top + pixel, top - pixel, d.y); vec3 back = haze(vec3(d.x, 0.015, d.z)); color = mix(color, mix(vec3(0.030, 0.012, 0.016), back, (0.52 - float(i) * 0.20) * (1.0 - flash * 0.62)), land * (1.0 - dust)); }
  }
  if (d.y < 0.0) {
    float t = reach; vec3 p = eye + d * t; vec3 low = haze(normalize(vec3(d.x, 0.01, d.z))); float grass = fbm(vec3(p.xz * vec2(2.6, 1.2), 1.0));
    // A river, that keeps the last of the light, and shivers before anything else does.
    float river = smoothstep(0.55, 0.30, abs(p.z + 11.5 + sin(p.x * 0.35) * 1.5) / 2.1 + (grass - 0.5) * 0.4) * (1.0 - dust); vec3 soil = vec3(0.034, 0.017, 0.013) * (0.4 + grass * 1.2) + low * mix(0.035, 0.20 * (0.55 + grass), flash) + vec3(0.30, 0.13, 0.045) * glow * grass * grass * 0.42;
    float shiver = (noise(vec3(p.xz * vec2(9.0, 26.0), time * 6.0)) - 0.5) * quake * 0.22; vec3 r = vec3(d.x, -d.y + (noise(vec3(p.xz * vec2(2.0, 14.0), time * 0.4)) - 0.5) * 0.03 + shiver, d.z); vec3 water = haze(normalize(r)) * 0.80 + vec3(1.0, 0.55, 0.20) * smoothstep(0.15, 0.02, abs(turn - atan(star.x, -star.z))) * 0.5 * (1.0 - dust) * (1.0 - flash);
    vec3 land = mix(soil, water, river);
    // Shadows as long as the plain, all pointing away from it.
    float lit = max(flash, glow * 0.55); if (lit > 0.01) { vec2 way = -normalize(fallen.xz); float dark = 0.0; for (int i = 0; i < 9; i++) { vec2 q = p.xz - shades[i].xy; float along = dot(q, way); dark = max(dark, smoothstep(shades[i].z * (1.0 + along * 0.05), shades[i].z * 0.55, abs(q.x * way.y - q.y * way.x)) * smoothstep(-0.2, 0.3, along)); } land = mix(land, vec3(0.012, 0.010, 0.012), dark * lit * 0.92); }
    color = mix(land, dust > 0.01 ? mix(low * 0.75, haze(d) * 0.85, dust) : low * 0.75, 1.0 - exp(-t * (0.018 + dust * 0.16) * (1.0 - flash * 0.5)));
    if (blaze < 900.0) color += vec3(1.0, 0.40, 0.10) * (0.12 + grass * grass * 0.9) * smoothstep(0.0, 0.7, burn) * exp(-abs(blaze + p.z) * 0.055) * 0.85;
    // Dust jumps off the ground.
    color += low * quake * 0.55 * pow(noise(vec3(p.xz * vec2(5.0, 2.2), time * 4.0)), 3.0) * exp(-t * 0.06);
  }
  float far = reach; vec3 c = color; ${BETWEEN}
  gl_FragColor = vec4(c, 1.0);
}`

/** Bits of everything, carried by the wind: `run` is how far it has blown. Dark ones first, then sparks. */
const FLYING_VERTEX = /* glsl */ `
uniform float run; uniform float level; uniform float density; uniform float time; attribute vec3 kind; varying float vLevel; varying float vTurn; varying float vWide; varying float vTone;
void main() {
  float z = mod(position.z + run * (0.75 + kind.y * 0.5), 30.0) - 28.0; float loose = 1.0 + (z + 28.0) * 0.012;
  vec3 p = vec3(position.x * loose + sin(time * 1.7 + kind.z) * 0.3, position.y * loose + sin(time * 2.3 + kind.z * 3.0) * 0.25, z); vec4 at = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * at;
  vWide = (0.018 + kind.x * kind.x * 0.10) * 1150.0 / max(0.3, -at.z); gl_PointSize = clamp(vWide, 1.4, 90.0) * density; vTurn = kind.z + time * (kind.y - 0.5) * 16.0; vTone = kind.y; vLevel = level * smoothstep(-28.0, -20.0, z) * smoothstep(0.2, 0.9, -at.z) * min(1.0, vWide * 0.6);
}`
const SCRAP = "varying float vLevel; varying float vTurn; varying float vTone; void main() { vec2 p = (gl_PointCoord - 0.5) * 2.0; float c = cos(vTurn); float s = sin(vTurn); p = mat2(c, s, -s, c) * p; p.y += p.x * p.x * 0.3; float a = smoothstep(1.0, 0.7, length(p * vec2(1.05, 3.2 + vTone * 6.0))); gl_FragColor = vec4(vec3(0.020, 0.012, 0.010), a * vLevel); }"
const EMBER = "varying float vLevel; varying float vTone; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = max(0.0, 1.0 - d); gl_FragColor = vec4(mix(vec3(1.0, 0.46, 0.12), vec3(1.0, 0.76, 0.38), vTone) * a * a * vLevel * 2.6, 1.0); }"

class Flying extends THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  constructor(count: number, seed: number, fragmentShader: string, blending: Partial<THREE.ShaderMaterialParameters>) {
    const random = createRandom(seed)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => [(random() - 0.5) * 22, 0.1 + random() ** 1.3 * 8, random() * 30]).flat()), 3))
    geometry.setAttribute("kind", new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => [random() ** 1.6, random(), random() * TAU]).flat()), 3))
    super(geometry, new THREE.ShaderMaterial({ uniforms: { run: { value: 0 }, level: { value: 0 }, density: { value: 1 }, time: { value: 0 } }, vertexShader: FLYING_VERTEX, fragmentShader, transparent: true, depthWrite: false, depthTest: false, ...blending }))
    this.frustumCulled = false
    this.renderOrder = 30
  }

  blow(run: number, level: number, density: number, time: number): void {
    const { uniforms } = this.material
    Object.entries({ run, level, density, time }).forEach(([name, value]) => (uniforms[name].value = value))
    this.visible = level > 0.001
  }
}

/** Where they are, how large, where they are in their step, and how far they turn their necks. */
const HERD = [[-1.9, -9.6, 1.18, 0, 1], [1.55, -8.0, 1.0, 0.37, 0.8], [4.4, -12.6, 1.22, 0.7, 0.9], [0.15, -8.9, 0.50, 0.15, 1.2]] as const
const NEAR_TREES = [[-6.4, -7.5], [6.2, -6.6], [7.6, -9.4]] as const
const BIRDS = 22

/** Nothing has happened yet. */
const still = () => ({ fall: { value: 0 }, dust: { value: 0 }, glow: { value: 0 }, flash: { value: 0 }, front: { value: NOWHERE }, blaze: { value: NOWHERE }, burn: { value: 0 }, gale: { value: 0 }, dome: { value: 0 }, crown: { value: 0 }, quake: { value: 0 } })

/** One evening, from the herd that walks to the fire that takes everything. Here the share of the way is in seconds. */
export class LastEvening extends Grove {
  private readonly own: ReturnType<typeof still>
  private readonly alert = { value: 0 }
  private readonly thick = { value: 0.0095 }
  private readonly fallen: THREE.Vector3
  /** Where the light that draws the figures comes from. */
  private readonly key: THREE.Vector3
  private readonly star = vec(0.20, 0.070, -1).normalize()
  private readonly shades: THREE.Vector3[]
  private readonly bodies: THREE.InstancedMesh
  private readonly legs: THREE.InstancedMesh
  private readonly birds: THREE.InstancedMesh
  private readonly flights: readonly (readonly [x: number, y: number, z: number, lean: number, pace: number])[]
  private readonly scraps: Flying
  private readonly embers: Flying

  constructor({ detail }: Quality) {
    const own = still()
    const fallen = { value: vec(-0.34, 0.0, -1).normalize() }
    const shades = Array.from({ length: 9 }, () => vec(0, 0, 1))
    super(PLAIN, { star: { value: vec(0.20, 0.070, -1).normalize() }, ...own, fallen, fromSky: { value: vec(0.62, 0.80, -0.75).normalize() }, shades: { value: shades } })
    this.own = own
    this.fallen = fallen.value
    this.shades = shades
    const key = { value: this.star.clone() }
    this.key = key.value
    const light: Light = { star: key, time: this.sight.time, haze: EVENING, thick: 0, between: BETWEEN }
    const { dust, glow, flash, front, blaze, burn, gale, quake } = own
    const uniforms = { dust, glow, flash, front, blaze, burn, gale, quake, fallen, alert: this.alert, thick: this.thick }
    const random = createRandom(66)
    const swaying = "p.x += sin(time * 0.6 + own * 2.1) * 0.014 * p.y * p.y;"
    // They shiver, then they go down, the furthest first, all the same way: the air is there a moment before the dust.
    const falling = "vec3 foot = m[3].xyz; vec3 r = at.xyz - foot; r.x += sin(time * 34.0 + foot.x * 9.0 + r.y) * quake * 0.030 * r.y; float down = clamp((9.0 - foot.z - front) / 8.0, 0.0, 1.0); down = down * down * (1.36 + 0.14 * sin(foot.x * 5.0)); float cd = cos(down); float sd = sin(down); vec3 turned = vec3(r.x + sin(foot.x * 3.0) * r.y * sd * 0.35, r.y * cd - r.z * sd * 0.4, r.z * cd + r.y * sd); at.xyz = foot + vec3(turned.x, max(turned.y, 0.02), turned.z); vN = mix(vN, vec3(vN.x, vN.y * cd - vN.z * sd, vN.z * cd + vN.y * sd), step(0.001, down));"
    const leaves = createSkin(light, { color: "#170d0c", edge: "#8a3a1a", move: swaying, after: falling, knows: "uniform float front; uniform float quake;", uniforms })
    const isLight = detail < 1
    const spires = Array.from({ length: isLight ? 24 : 58 }, (_, i) => {
      if (i < 3) return stand(NEAR_TREES[i][0], -0.05, NEAR_TREES[i][1], 5 + random() * 2, random() * TAU)
      // Some of them stand far away, to show how it comes.
      const isFar = i > (isLight ? 12 : 22)
      const z = isFar ? -30 - random() * 46 : -15 - random() * 14
      return stand((random() - 0.5) * (isFar ? 38 - z * 1.1 : 38) + 2, -0.05, z, 3.6 + random() * 3, random() * TAU)
    })
    this.plant(createSpire(random, detail), leaves, spires)
    this.plant(createPalm(random, detail), leaves, Array.from({ length: isLight ? 6 : 12 }, (_, i) => stand(i < 2 ? [-7.6, 5.0][i] : (random() - 0.5) * 34, -0.05, i < 2 ? -9 : -13.8 - random() * 12, 2.2 + random() * 1.5, random() * TAU)))
    this.plant(createFern(random, detail), leaves, Array.from({ length: isLight ? 16 : 34 }, (_, i) => stand((i % 2 ? 1 : -1) * (0.9 + random() * 4.4), -0.05, -2.4 - random() * 4.2, 0.7 + random() * 0.7, random() * TAU)))
    const { body, leg } = createLongNeck()
    const hide = "c *= 0.8 + 0.35 * noise(vL * vec3(18.0, 18.0, 12.0));"
    // The neck goes up, and turns towards the light.
    const move = "float nape = smoothstep(-0.55, -2.2, p.z); float tail = smoothstep(0.7, 2.7, p.z); p.x += sin(time * 0.55 + own * 1.7) * 0.10 * nape * (1.0 - alert) - alert * nape * nape * 0.55; p.y += (sin(time * 0.8 + own * 2.0) * 0.035 + alert * 0.16) * nape; p.x += sin(time * 0.9 + own - p.z) * 0.20 * tail; p.y += sin(time * 1.1 + own) * 0.05 * tail; p.x += sin(time * 37.0 + own * 4.0) * quake * 0.012;"
    this.bodies = this.plant(body, createSkin(light, { color: "#1d1210", edge: "#ff8a3c", move, knows: "uniform float alert; uniform float quake;", paint: hide, uniforms }), HERD.map(() => NOTHING))
    this.legs = this.plant(leg, createSkin(light, { color: "#1a100e", edge: "#ff8a3c", paint: hide, uniforms }), Array.from({ length: HERD.length * 4 }, () => NOTHING))
    this.birds = this.plant(createBird(), createSkin(light, { color: "#120a0a", edge: "#5a2a18", move: "p.y += abs(p.x) * sin(time * (13.0 + mod(own, 5.0)) + own * 2.4) * 0.95;", uniforms }), Array.from({ length: BIRDS }, () => NOTHING))
    this.flights = Array.from({ length: BIRDS }, () => [(random() - 0.5) * 17, 2.6 + random() * 2, -15 - random() * 8, (random() - 0.5) * 1.6, 0.8 + random() * 0.6] as const)
    this.scraps = new Flying(isLight ? 260 : 620, 67, SCRAP, {})
    this.embers = new Flying(isLight ? 300 : 700, 68, EMBER, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })
    this.scene.add(this.scraps, this.embers)
  }

  override update(cue: Cue): void {
    const { u: at, time, aspect, pixels, isQuiet } = cue
    const isTall = aspect < 1
    const [flashed, hit, burning] = [at - FLASH, at - HIT, at - FIRE]
    this.set(at, isQuiet)
    const { own, fallen, key } = this
    // Knocked back, then up again.
    const blow = isQuiet || hit < 0 ? 0 : Math.exp(-hit * 1.7) * smoothstep(0, 0.07, hit)
    const tremble = isQuiet ? 0 : own.quake.value * 0.016 + blow * 0.075 + smoothstep(0.5, 4, burning) * 0.007
    const [shakeX, shakeY] = [Math.sin(time * 41) + Math.sin(time * 67 + 1) * 0.6, Math.sin(time * 53 + 2) + Math.sin(time * 83) * 0.6].map((value) => value * tremble)
    const walked = isQuiet ? 0.5 : Math.min(1, at / FLASH)
    const from = path(vec(-0.5, 1.15, 0.6), vec(0.2, 1.25, -0.2), walked).add(vec(0, -blow * 0.45, blow * 1.1))
    const to = vec((isTall ? 1.0 : 0.7) + shakeX * 6, (isTall ? 2.35 : 2.15) + shakeY * 6 + blow * 2.6 + (isQuiet ? 0 : smoothstep(0.4, 4.6, burning) * 0.9), -10)
    this.look(cue, from, to, 42, 58, isQuiet ? 0 : blow * -0.16 + shakeX * 0.12)
    fallen.set(isTall ? -0.10 : -0.34, 0, -1).normalize()
    key.copy(this.star).lerp(fallen, Math.max(own.glow.value, own.flash.value)).normalize()
    this.alert.value = smoothstep(4.4, 5.6, at)
    // They walk, then stop to look.
    const share = at / FLASH
    const gone = share < 0.60 ? share : 0.60 + (1 - Math.exp(-(share - 0.60) * 14)) / 14
    const isGone = hit > -0.08
    HERD.forEach(([x, z, size, late], i) => {
      const along = x * (isTall ? 0.55 : 1) + gone * 2.4 * (0.8 + size * 0.2) - 0.6
      const step = (gone * 2.4) / (size * 0.62) + late
      const base = isGone ? NOTHING : new THREE.Matrix4().compose(vec(along, Math.abs(Math.sin(step * TAU)) * 0.012 * size - 0.02, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2 - 0.18 + i * 0.09, Math.sin(step * Math.PI * 2) * 0.012)), vec(size, size, size))
      this.bodies.setMatrixAt(i, base)
      this.shades[i].set(along, z, isGone ? 0 : size * 0.95)
      ;([[1, -0.36, 0], [-1, -0.36, 0.5], [1, 0.48, 0.72], [-1, 0.48, 0.22]] as const).forEach(([side, back, lag], k) => {
        const { hip, knee } = stride(step + lag)
        const place = new THREE.Matrix4().compose(vec(side * 0.17, 0.965 + knee * 0.045, back), new THREE.Quaternion().setFromEuler(new THREE.Euler(-hip * 0.27, 0, 0)), vec(1, 1, 1))
        this.legs.setMatrixAt(i * 4 + k, place.premultiply(base))
      })
    })
    NEAR_TREES.forEach(([x, z], i) => this.shades[4 + i].set(x, z, 0.16))
    this.shades[7].set(-7.6, -9, 0.1)
    this.shades[8].set(5, -9, 0.1)
    this.bodies.instanceMatrix.needsUpdate = this.legs.instanceMatrix.needsUpdate = true
    // The birds do not wait to be told twice.
    const flown = flashed - 3.7
    this.birds.visible = flown > 0 && hit < 0
    if (this.birds.visible) {
      this.flights.forEach(([x, y, z, lean, pace], i) => {
        const run = Math.max(0, flown - (i % 7) * 0.09) * pace
        this.birds.setMatrixAt(i, new THREE.Matrix4().compose(vec(x * (isTall ? 0.6 : 1) + lean * run * 1.5, y + run * 1.5, z + run * 2.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, Math.PI - lean * 0.6, lean * 0.4, "YXZ")), run ? vec(0.62, 0.62, 0.62) : vec(0, 0, 0)))
      })
      this.birds.instanceMatrix.needsUpdate = true
    }
    const density = pixels / 900
    this.scraps.blow(Math.max(0, hit + 0.4) * (isQuiet ? 1.5 : 26) * Math.exp(-Math.max(0, hit) * 0.18), smoothstep(-0.25, 0.1, hit) * smoothstep(3.6, 1.6, hit), density, time)
    this.embers.blow(Math.max(0, burning) * (isQuiet ? 1.2 : 7), smoothstep(0.2, 1.6, burning), density, time)
  }

  /** The order of things, as it would be about a thousand kilometres away. */
  private set(at: number, isQuiet: boolean): void {
    const { fall, dust, glow, flash, front, blaze, burn, gale, dome, crown, quake } = this.own
    const [flashed, coming, hit, burning] = [at - FLASH, at - BLAST, at - HIT, at - FIRE]
    fall.value = smoothstep(3.8, FLASH - 0.08, at) ** 1.25
    // One flash, and only one: slow to come for those who asked for less.
    flash.value = isQuiet ? smoothstep(0, 1.4, flashed) * smoothstep(4.2, 1.6, flashed) * 0.62 : smoothstep(0, 0.13, flashed) * (flashed < 1 ? 1 : Math.exp(-((flashed - 1) ** 1.3) * 1.25))
    glow.value = smoothstep(0.1, 1.6, flashed) * lerp(1, 0.62, smoothstep(3, 6.4, flashed))
    dome.value = flashed > 0 ? 0.06 + 0.25 * (1 - Math.exp(-flashed * 0.42)) : 0
    crown.value = 0.1 + 0.85 * smoothstep(0.8, 6.4, flashed) + 0.2 * smoothstep(0, 3, coming)
    quake.value = isQuiet ? 0 : smoothstep(3.8, 4.5, flashed) * lerp(1, 0.35, smoothstep(5.4, 7.4, flashed)) * (hit > 0 ? 0 : 1)
    front.value = coming < 0 ? NOWHERE : hit > 0 ? 0 : 128 * (1 - coming / (HIT - BLAST)) ** 1.15 + 0.06
    // By then the wall is all that can be seen: what it leaves in the air takes its place.
    dust.value = smoothstep(isQuiet ? -1.3 : -0.14, isQuiet ? -0.1 : -0.03, hit) * lerp(1, 0.80, smoothstep(0, 1.6, burning))
    gale.value = isQuiet ? -smoothstep(2.4, 0, hit) : smoothstep(1.9, 0.1, hit) * 0.75 + smoothstep(2.6, 0.6, hit) * 0.25
    blaze.value = burning < 0 ? NOWHERE : Math.max(0.3, 78 * (1 - smoothstep(-0.8, 5.0, burning)) ** 1.3)
    burn.value = smoothstep(-1.4, 1.6, burning) * 0.5 + smoothstep(4.0, 5.1, burning) * 0.5
    this.thick.value = 0.0095 * (1 - flash.value * 0.8) + dust.value * 0.10
  }
}
