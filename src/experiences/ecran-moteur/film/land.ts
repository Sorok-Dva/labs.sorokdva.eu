import * as THREE from "three"
import { lerp, smoothstep, TAU } from "../../../shared/math.ts"
import { createRandom } from "../../../shared/random.ts"
import type { Quality } from "../world/things/thing.ts"
import { createFern, createLongNeck, createPalm, createSkin, createSpire, createSurvivor, createWader, type Light, limb, stride } from "./figures.ts"
import { Canvas, type Cue, path, vec } from "./optics.ts"

const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0)

/** Things that stand there, and what the water shows of them. */
class Grove extends Canvas {
  protected plant(geometry: THREE.BufferGeometry, skin: THREE.Material, places: THREE.Matrix4[], mirror?: THREE.Material): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, skin, places.length)
    places.forEach((place, i) => mesh.setMatrixAt(i, place))
    mesh.frustumCulled = false
    this.scene.add(mesh)
    if (mirror) {
      const below = new THREE.InstancedMesh(geometry, mirror, places.length)
      below.instanceMatrix = mesh.instanceMatrix
      below.frustumCulled = false
      this.scene.add(below)
    }
    return mesh
  }
}

const stand = (x: number, y: number, z: number, size: number, turn = 0, lean = 0): THREE.Matrix4 => new THREE.Matrix4().compose(vec(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, turn, lean * 0.7)), vec(size, size, size))

/** Height of the ground, at a distance from the edge of the water. */
const bankAt = (shore: number): number => (shore < 0 ? shore * 0.16 : smoothstep(-1.2, 2.6, shore) * 0.42 - smoothstep(-1.2, 2.6, 0) * 0.42)

/** Early morning, in the first forests: mist, still water, and the Sun behind the trunks. */
const MORNING = /* glsl */ `
vec3 haze(vec3 d) {
  vec3 s = normalize(vec3(-0.16, 0.115, -1.0)); float near = max(0.0, dot(d, s)); float up = max(0.0, d.y);
  vec3 c = mix(vec3(0.200, 0.255, 0.185), vec3(0.030, 0.075, 0.085), 1.0 - exp(-up * 3.4)); return c + vec3(1.0, 0.66, 0.30) * (pow(near, 6.0) * 0.40 + pow(near, 40.0) * 0.55) * exp(-up * 1.1);
}`
const POOL = /* glsl */ `
uniform vec3 star;
${MORNING}
void main() {
  vec3 d = ray(); vec3 color;
  if (d.y >= 0.0) { color = haze(d) * (0.92 + 0.16 * fbm3(vec3(d.xy * vec2(3.0, 9.0), time * 0.03))); float a = acos(clamp(dot(d, star), -1.0, 1.0)); color += vec3(1.0, 0.82, 0.52) * (smoothstep(0.050, 0.040, a) * 2.4 + 0.012 / (0.02 + a * a * 4.0) * 0.35); }
  else {
    float t = -eye.y / d.y; vec3 p = eye + d * t; float e = 0.03 + t * 0.004; float a = noise(vec3(p.xz * vec2(1.4, 3.4), time * 0.30)); float b = noise(vec3((p.xz + vec2(e, 0.0)) * vec2(1.4, 3.4), time * 0.30)); float c = noise(vec3((p.xz + vec2(0.0, e)) * vec2(1.4, 3.4), time * 0.30));
    vec3 n = normalize(vec3(a - b, e * 13.0, a - c)); vec3 r = reflect(d, n); r.y = abs(r.y); float fresnel = 0.08 + 0.92 * pow(1.0 - max(0.0, dot(-d, n)), 5.0);
    color = mix(vec3(0.010, 0.022, 0.016), haze(r) * 0.92, fresnel); color += vec3(1.0, 0.70, 0.36) * pow(max(0.0, dot(r, star)), 160.0) * 1.3;
  }
  gl_FragColor = vec4(color, 1.0);
}`
/** Laid over everything: light coming between the trunks, and mist on the water. */
const SHAFTS = /* glsl */ `
uniform vec2 lens; uniform mat3 turn; uniform vec3 star; uniform float time; uniform vec3 tint; varying vec2 vAt;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float wave(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
void main() {
  vec3 d = normalize(turn * vec3(vAt * lens, -1.0)); vec3 side = normalize(cross(star, vec3(0, 1, 0))); vec3 top = cross(side, star); vec2 q = vec2(dot(d, side), dot(d, top)); float a = atan(q.y, q.x) * 3.0; float far = length(q);
  float light = pow(wave(a * 3.1 + time * 0.05 + 40.0), 2.0) * 0.7 + pow(wave(a * 8.7 - time * 0.08 + 90.0), 3.0) * 0.6; float mist = exp(-pow((d.y + 0.005) * 15.0, 2.0)) * (0.35 + 0.35 * wave(d.x * 5.0 + time * 0.06 + 20.0));
  gl_FragColor = vec4(tint * (light * exp(-far * 2.9) * 0.24 + mist * 0.13), 1.0);
}`

export class Forest extends Grove {
  private readonly wader: THREE.InstancedMesh
  private readonly legs: THREE.InstancedMesh

  constructor({ detail }: Quality) {
    const star = { value: vec(-0.16, 0.115, -1).normalize() }
    super(POOL, { star })
    const light: Light = { star, time: this.sight.time, haze: MORNING, thick: 0.036 }
    const random = createRandom(385)
    const swaying = "p.x += sin(time * 0.5 + own * 2.1) * 0.012 * p.y * p.y; p.z += cos(time * 0.4 + own * 1.3) * 0.008 * p.y * p.y;"
    const leaves = (isMirrored: boolean) => createSkin(light, { color: "#1b2a12", edge: "#8a7a34", move: swaying, paint: "c += haze(star) * 0.05 * smoothstep(0.75, 0.9, vL.y);", isMirrored })
    const groups = [[createPalm(random, detail), detail < 1 ? 15 : 26, 3.9, 2.4], [createSpire(random, detail), detail < 1 ? 12 : 20, 6.4, 3.4]] as const
    for (const [geometry, count, size, more] of groups) {
      const places = Array.from({ length: count }, (_, i) => {
        // A way is left open in the middle, for the light and for whoever comes.
        const side = i % 2 ? 1 : -1
        const z = -3.6 - (i / count) * 21 - random() * 1.6
        const x = side * (1.5 + random() ** 1.3 * (2.6 - z * 0.55)) - 0.16 * -z * 0.35
        return stand(x, -0.02, z, size + random() * more, random() * TAU, (random() - 0.5) * 0.06)
      })
      this.plant(geometry, leaves(false), places, leaves(true))
    }
    const low = Array.from({ length: detail < 1 ? 20 : 40 }, (_, i) => {
      const side = i % 2 ? 1 : -1
      const z = -1.6 - random() * 13
      return stand(side * (1.55 + random() * (1.2 - z * 0.5)), 0.02, z, 0.6 + random() * 0.8, random() * TAU)
    })
    const fern = createFern(random, detail)
    this.plant(fern, createSkin(light, { color: "#22361a", edge: "#a89a48", move: swaying }), low, createSkin(light, { color: "#22361a", edge: "#a89a48", move: swaying, isMirrored: true }))
    // The bank it comes out on.
    const mud = new THREE.PlaneGeometry(5.2, 5.2, 90, 80).rotateX(-Math.PI / 2)
    const at = mud.getAttribute("position")
    for (let i = 0; i < at.count; i++) {
      const [x, z] = [at.getX(i), at.getZ(i)]
      // Gentle, under the water as well as above.
      const shore = x + 1.35 + Math.sin(z * 1.7) * 0.16 + Math.sin(z * 4.1 + 1) * 0.04
      const high = bankAt(shore) + (Math.sin(x * 9 + z * 5) * Math.sin(z * 11 - x * 4) * 0.007 + Math.sin(x * 23 + z * 17) * 0.003) * smoothstep(0.1, 0.8, shore)
      at.setY(i, high)
    }
    mud.computeVertexNormals()
    const bank = new THREE.Mesh(mud, createSkin(light, { color: "#1c160d", edge: "#a87c40", paint: "float grit = fbm(vL * 34.0); if (vP.y < (grit - 0.5) * 0.02) discard; float wet = smoothstep(0.13, 0.0, vL.y); c *= (0.55 + grit * 0.9) * (1.0 - wet * 0.55); vec3 r = reflect(d, normalize(n + (grit - 0.5) * 0.25)); c += haze(vec3(r.x, abs(r.y), r.z)) * (0.10 + wet * 0.34) * pow(1.0 - max(0.0, dot(n, -d)), 2.0);" }))
    bank.position.set(1.95, 0, -0.95)
    bank.frustumCulled = false
    this.scene.add(bank)
    const { body, leg } = createWader()
    const moving = "float bend = sin(p.z * 5.0 - time * 3.4) * 0.045 * smoothstep(-0.55, 0.6, p.z); p.x += bend;"
    const scales = "if (vP.y < -0.005) discard; c *= 0.72 + 0.55 * noise(vL * vec3(60.0, 60.0, 44.0)); c += haze(star) * pow(max(0.0, dot(reflect(d, n), star)), 14.0) * 0.38;"
    this.wader = this.plant(body, createSkin(light, { color: "#1b1a10", edge: "#ffd08a", move: moving, paint: scales }), [NOTHING], createSkin(light, { color: "#1b1a10", edge: "#ffd08a", move: moving, isMirrored: true }))
    this.legs = this.plant(leg, createSkin(light, { color: "#17160d", edge: "#ffd08a", paint: scales }), [NOTHING, NOTHING, NOTHING, NOTHING])
    this.cover(star, "#ffd9a0")
  }

  private cover(star: THREE.IUniform<THREE.Vector3>, tint: string): void {
    const { lens, turn, time } = this.sight
    const sheet = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({ uniforms: { lens, turn, time, star, tint: { value: new THREE.Color(tint) } }, vertexShader: "varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: SHAFTS, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }))
    sheet.frustumCulled = false
    sheet.renderOrder = 20
    this.scene.add(sheet)
  }

  override update(cue: Cue): void {
    const { u, way, aspect } = cue
    const isTall = aspect < 1
    this.look(cue, path(vec(-0.55, 0.78, 2.0), vec(0.10, 0.46, 1.35), smoothstep(0, 1, way)), vec(isTall ? 0.35 : 0.05, isTall ? 0.95 : 0.78, -3.2), 46, 62)
    // Out of the water, one step after the other.
    const gone = smoothstep(0.02, 1.05, u)
    const x = lerp(isTall ? 0.02 : -0.30, isTall ? 0.72 : 0.98, gone)
    // It swims as long as it can.
    const ground = (at: number): number => Math.max(-0.082, bankAt(at - 0.62) + 0.036)
    const slope = (ground(x + 0.28) - ground(x - 0.28)) / 0.56
    const base = new THREE.Matrix4().compose(vec(x, ground(x), -0.80), new THREE.Quaternion().setFromEuler(new THREE.Euler(slope * 0.9 + 0.03, -Math.PI / 2 - 0.35, 0, "YXZ")), vec(0.98, 0.98, 0.98))
    this.wader.setMatrixAt(0, base)
    const steps = gone * 3.4
    ;([[1, -0.17, 0], [-1, -0.17, 0.5], [1, 0.17, 0.5], [-1, 0.17, 0]] as const).forEach(([side, z, late], i) => {
      const { hip, knee } = stride(steps + late)
      const place = new THREE.Matrix4().compose(vec(side * 0.066, 0.062 + knee * 0.020, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (side > 0 ? 0 : Math.PI) + side * hip * 0.55, side * knee * 0.30, "YXZ")), vec(1, 1, side))
      this.legs.setMatrixAt(i, place.premultiply(base))
    })
    this.wader.instanceMatrix.needsUpdate = this.legs.instanceMatrix.needsUpdate = true
  }
}

/** The last evening. `fall` is the way of what comes from the sky, `dust` what it leaves in the air. */
const EVENING = /* glsl */ `
uniform float dust; uniform float glow; uniform vec3 fallen;
vec3 haze(vec3 d) {
  vec3 s = normalize(vec3(0.20, 0.070, -1.0)); float near = max(0.0, dot(d, s)); float up = max(0.0, d.y);
  vec3 c = mix(vec3(0.86, 0.34, 0.12), vec3(0.20, 0.085, 0.15), smoothstep(0.0, 0.30, up)); c = mix(c, vec3(0.028, 0.030, 0.085), smoothstep(0.22, 0.85, up)); c = mix(c * 0.62, c, 0.25 + 0.75 * pow(near, 3.0)); c += vec3(1.0, 0.50, 0.16) * pow(near, 16.0) * 0.55;
  // Behind the horizon, slowly: nobody there has the time to hear it.
  float away = length((d - fallen) * vec3(1.0, 1.5, 1.0)); c += vec3(1.0, 0.60, 0.26) * glow * (0.10 / (0.03 + away * away * 1.6)) * 0.42;
  vec3 veil = mix(vec3(0.17, 0.052, 0.022), vec3(0.020, 0.012, 0.012), smoothstep(0.0, 0.5, up)); float front = smoothstep(dust * 1.7, dust * 1.7 - 0.55, up + 0.30 * length(d.xz - fallen.xz)); return mix(c, veil, front * dust * 0.96);
}`
const PLAIN = /* glsl */ `
uniform vec3 star; uniform float fall; uniform vec3 fromSky;
${EVENING}
float ridge(float a, float k, float high) { return high * (0.45 + 0.75 * fbm3(vec3(a * k, k, 1.0))) + 0.006 * noise(vec3(a * 90.0, k, 2.0)) + 0.010 * pow(noise(vec3(a * 210.0, k, 4.0)), 3.0); }
void main() {
  vec3 d = ray(); vec3 color = haze(d); float turn = atan(d.x, -d.z); float a = acos(clamp(dot(d, star), -1.0, 1.0));
  if (d.y > -0.02) {
    vec2 q = d.xz / (d.y + 0.16) * vec2(0.8, 2.6); float n = fbm(vec3(q * 0.8 + vec2(time * 0.01, 0.0), 2.0)); float band = smoothstep(0.46, 0.78, n) * smoothstep(0.02, 0.12, d.y) * smoothstep(0.75, 0.25, d.y); color = mix(color, color * 0.55 + vec3(1.0, 0.36, 0.12) * (0.10 + 0.55 * pow(max(0.0, dot(d, star)), 5.0)) * (1.0 - dust), band * 0.75);
    color += vec3(1.0, 0.62, 0.24) * smoothstep(0.086, 0.083, a) * 1.35 * (1.0 - dust); color += vec3(0.8, 0.86, 1.0) * step(0.993, hash3(floor(d * 170.0))) * smoothstep(0.35, 0.8, d.y) * 0.35 * (1.0 - dust);
    // It crosses the whole sky in a breath, and leaves a line of fire.
    if (fall > 0.0) {
      vec3 head = normalize(mix(fromSky, fallen, fall)); vec3 axis = normalize(cross(fromSky, fallen)); vec3 way = cross(axis, head); vec3 to = d - head; float along = atan(dot(d, way), dot(d, head)); float side = abs(dot(d, axis));
      float tail = smoothstep(0.0, -0.012, along) * smoothstep(-0.95, -0.02, along); float isUp = 1.0 - smoothstep(0.96, 1.0, fall);
      color += vec3(1.0, 0.80, 0.52) * (exp(-pow(side / (0.0032 + 0.012 * -min(0.0, along)), 2.0)) * tail * tail * 1.6 * (1.0 - glow * 0.75) + isUp * (exp(-dot(to, to) * 9000.0) * 9.0 + 0.0016 / (0.0012 + dot(to, to)) * 0.55));
    }
    for (int i = 0; i < 3; i++) { float k = 3.0 + float(i) * 2.3; float top = ridge(turn + float(i) * 3.0, k, 0.075 - float(i) * 0.021); float land = smoothstep(top + pixel, top - pixel, d.y); vec3 far = haze(vec3(d.x, 0.015, d.z)); color = mix(color, mix(vec3(0.030, 0.012, 0.016), far, 0.52 - float(i) * 0.20), land); }
  }
  if (d.y < 0.0) {
    float t = -eye.y / d.y; vec3 p = eye + d * t; vec3 low = haze(normalize(vec3(d.x, 0.01, d.z))); float grass = fbm(vec3(p.xz * vec2(2.6, 1.2), 1.0));
    // A river, that keeps the last of the light.
    float river = smoothstep(0.55, 0.30, abs(p.z + 11.5 + sin(p.x * 0.35) * 1.5) / 2.1 + (grass - 0.5) * 0.4); vec3 soil = vec3(0.034, 0.017, 0.013) * (0.4 + grass * 1.2) + low * 0.035;
    vec3 r = vec3(d.x, -d.y + (noise(vec3(p.xz * vec2(2.0, 14.0), time * 0.4)) - 0.5) * 0.03, d.z); vec3 water = haze(normalize(r)) * 0.80 + vec3(1.0, 0.55, 0.20) * smoothstep(0.15, 0.02, abs(turn - atan(star.x, -star.z))) * 0.5 * (1.0 - dust);
    color = mix(mix(soil, water, river), low * 0.75, 1.0 - exp(-t * 0.018));
  }
  gl_FragColor = vec4(color, 1.0);
}`

/** Where they are, how large, where they are in their step, and how far they turn their necks. */
const HERD = [[-1.9, -9.6, 1.18, 0, 1], [1.55, -8.0, 1.0, 0.37, 0.8], [4.4, -12.6, 1.22, 0.7, 0.9], [0.15, -8.9, 0.50, 0.15, 1.2]] as const

export class LastEvening extends Grove {
  private readonly own: { fall: { value: number }; dust: { value: number }; glow: { value: number } }
  private readonly alert = { value: 0 }
  private readonly fallen: THREE.Vector3
  private readonly bodies: THREE.InstancedMesh
  private readonly legs: THREE.InstancedMesh

  constructor({ detail }: Quality) {
    const star = { value: vec(0.20, 0.070, -1).normalize() }
    const own = { fall: { value: 0 }, dust: { value: 0 }, glow: { value: 0 } }
    const fallen = { value: vec(-0.34, 0.0, -1).normalize() }
    super(PLAIN, { star, ...own, fallen, fromSky: { value: vec(0.62, 0.80, -0.75).normalize() } })
    this.own = own
    this.fallen = fallen.value
    const light: Light = { star, time: this.sight.time, haze: EVENING, thick: 0.0095 }
    const uniforms = { dust: own.dust, glow: own.glow, fallen, alert: this.alert }
    const random = createRandom(66)
    const swaying = "p.x += sin(time * 0.6 + own * 2.1) * 0.014 * p.y * p.y;"
    const leaves = createSkin(light, { color: "#170d0c", edge: "#8a3a1a", move: swaying, uniforms })
    const spires = Array.from({ length: detail < 1 ? 12 : 22 }, (_, i) => {
      const near = i < 3
      return near ? stand([-6.4, 6.2, 7.6][i], -0.05, [-7.5, -6.6, -9.4][i], 5 + random() * 2, random() * TAU) : stand((random() - 0.5) * 38 + 2, -0.05, -15 - random() * 14, 3.6 + random() * 3, random() * TAU)
    })
    this.plant(createSpire(random, detail), leaves, spires)
    this.plant(createPalm(random, detail), leaves, Array.from({ length: detail < 1 ? 6 : 12 }, (_, i) => stand(i < 2 ? [-7.6, 5.0][i] : (random() - 0.5) * 34, -0.05, i < 2 ? -9 : -13.8 - random() * 12, 2.2 + random() * 1.5, random() * TAU)))
    this.plant(createFern(random, detail), leaves, Array.from({ length: detail < 1 ? 16 : 34 }, (_, i) => stand((i % 2 ? 1 : -1) * (0.9 + random() * 4.4), -0.05, -2.4 - random() * 4.2, 0.7 + random() * 0.7, random() * TAU)))
    const { body, leg } = createLongNeck()
    const hide = "c *= 0.8 + 0.35 * noise(vL * vec3(18.0, 18.0, 12.0));"
    // The neck goes up, and turns towards the light.
    const move = "float nape = smoothstep(-0.55, -2.2, p.z); float tail = smoothstep(0.7, 2.7, p.z); p.x += sin(time * 0.55 + own * 1.7) * 0.10 * nape * (1.0 - alert) - alert * nape * nape * 0.55; p.y += (sin(time * 0.8 + own * 2.0) * 0.035 + alert * 0.16) * nape; p.x += sin(time * 0.9 + own - p.z) * 0.20 * tail; p.y += sin(time * 1.1 + own) * 0.05 * tail;"
    this.bodies = this.plant(body, createSkin(light, { color: "#1d1210", edge: "#ff8a3c", move, knows: "uniform float alert;", paint: hide, uniforms }), HERD.map(() => NOTHING))
    this.legs = this.plant(leg, createSkin(light, { color: "#1a100e", edge: "#ff8a3c", paint: hide, uniforms }), Array.from({ length: HERD.length * 4 }, () => NOTHING))
  }

  override update(cue: Cue): void {
    const { u, way, aspect } = cue
    const isTall = aspect < 1
    this.look(cue, path(vec(-0.5, 1.15, 0.6), vec(0.2, 1.25, -0.2), way), vec(isTall ? 1.0 : 0.7, isTall ? 2.35 : 2.15, -10), 42, 58)
    const { fall, dust, glow } = this.own
    this.fallen.set(isTall ? -0.10 : -0.34, 0, -1).normalize()
    fall.value = smoothstep(0.36, 0.60, u) ** 1.25
    glow.value = smoothstep(0.585, 0.76, u) * (1 - smoothstep(0.80, 1, u) * 0.55)
    dust.value = smoothstep(0.70, 1.02, u)
    this.alert.value = smoothstep(0.42, 0.56, u)
    // They walk, then stop to look.
    const gone = u < 0.44 ? u : 0.44 + (1 - Math.exp(-(u - 0.44) * 14)) / 14
    HERD.forEach(([x, z, size, late], i) => {
      const at = x * (isTall ? 0.55 : 1) + gone * 2.7 * (0.8 + size * 0.2) - 0.6
      const step = (gone * 2.7) / (size * 0.62) + late
      const base = new THREE.Matrix4().compose(vec(at, Math.abs(Math.sin(step * TAU)) * 0.012 * size - 0.02, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2 - 0.18 + i * 0.09, Math.sin(step * Math.PI * 2) * 0.012)), vec(size, size, size))
      this.bodies.setMatrixAt(i, base)
      ;([[1, -0.36, 0], [-1, -0.36, 0.5], [1, 0.48, 0.72], [-1, 0.48, 0.22]] as const).forEach(([side, back, lag], k) => {
        const { hip, knee } = stride(step + lag)
        const place = new THREE.Matrix4().compose(vec(side * 0.17, 0.965 + knee * 0.045, back), new THREE.Quaternion().setFromEuler(new THREE.Euler(-hip * 0.27, 0, 0)), vec(1, 1, 1))
        this.legs.setMatrixAt(i * 4 + k, place.premultiply(base))
      })
    })
    this.bodies.instanceMatrix.needsUpdate = this.legs.instanceMatrix.needsUpdate = true
  }
}

/** Afterwards: a pale Sun behind the ashes, and somebody on a branch. */
const AFTER = /* glsl */ `
vec3 haze(vec3 d) { vec3 s = normalize(vec3(0.16, 0.13, -1.0)); float near = max(0.0, dot(d, s)); vec3 c = mix(vec3(0.115, 0.125, 0.140), vec3(0.030, 0.038, 0.056), smoothstep(-0.25, 0.65, abs(d.y - 0.05))); return c + vec3(0.86, 0.74, 0.58) * (pow(near, 9.0) * 0.22 + pow(near, 60.0) * 0.30); }`
const ASHES = /* glsl */ `
uniform vec3 star; uniform vec3 motes;
${AFTER}
void main() {
  vec3 d = ray(); vec3 color = haze(d); float a = acos(clamp(dot(d, star), -1.0, 1.0)); float veil = fbm(vec3(d.xy * vec2(3.0, 7.0) + vec2(time * 0.03, 0.0), 4.0));
  color *= 0.72 + veil * 0.62; color += vec3(1.0, 0.88, 0.70) * smoothstep(0.158, 0.146, a) * (0.62 - veil * 0.42) * 1.35;
  // Dead trunks, out of focus.
  float x = d.x / max(0.1, -d.z); for (int i = 0; i < 6; i++) { float own = hash1(float(i) + 3.0); float at = -1.25 + float(i) * 0.47 + own * 0.2 + d.y * (own - 0.5) * 0.35; float wide = 0.022 + own * 0.035; color = mix(color, haze(vec3(d.x, 0.0, d.z)) * 0.55, smoothstep(wide * 1.7, wide * 0.6, abs(x - at)) * 0.62); }
  for (int i = 0; i < 3; i++) { float k = 9.0 + float(i) * 8.0; vec2 q = vAt * lens / lens.y * k * 0.5 + vec2(time * 0.12 * (1.0 + float(i)) + sin(time * 0.5 + float(i)) * 0.2, time * (0.55 + float(i) * 0.25)); vec3 own = hash33(vec3(floor(q), float(i) + 2.0)); color = mix(color, vec3(0.34, 0.34, 0.35), smoothstep(0.10 + own.z * 0.05, 0.02, length(fract(q) - 0.25 - own.xy * 0.5)) * step(0.66, own.z) * 0.42); }
  gl_FragColor = vec4(color, 1.0);
}`

export class Survivor extends Grove {
  private readonly parts: THREE.InstancedMesh[]

  constructor({ detail }: Quality) {
    const star = { value: vec(0.16, 0.13, -1).normalize() }
    super(ASHES, { star })
    const light: Light = { star, time: this.sight.time, haze: AFTER, thick: 0.030 }
    const random = createRandom(65)
    const bark = createSkin(light, { color: "#1a1714", edge: "#8f8068", paint: "float lines = fbm(vec3(vL.x * 5.0, vL.y * 34.0, vL.z * 34.0)); c *= 0.5 + lines * 1.1;" })
    const branch = limb([[-4.4, -0.42, 0.1, 0.24], [-2.6, -0.16, 0, 0.190], [-1.2, -0.10, 0.03, 0.150], [0.2, -0.135, 0, 0.140], [1.5, -0.02, -0.04, 0.115], [2.8, 0.20, 0, 0.080], [4.2, 0.62, 0.1, 0.045]], 90, 16)
    const twigs = [limb([[1.7, 0.02, 0, 0.05], [2.15, 0.45, -0.15, 0.032], [2.4, 1.0, -0.3, 0.018], [2.9, 1.5, -0.35, 0.006]], 24, 8), limb([[-2.5, -0.18, 0, 0.055], [-2.9, 0.35, 0.05, 0.034], [-2.85, 0.95, 0.1, 0.020], [-3.2, 1.6, 0.1, 0.006]], 24, 8), limb([[2.35, 0.9, -0.28, 0.014], [2.1, 1.25, -0.3, 0.009], [2.0, 1.6, -0.3, 0.003]], 12, 6)]
    for (const geometry of [branch, ...twigs]) this.plant(geometry, bark, [new THREE.Matrix4()])
    // Ferns came back first.
    const sway = "p.x += sin(time * 0.8 + own * 2.3) * 0.03 * p.y;"
    this.plant(createFern(random, detail), createSkin(light, { color: "#141d13", edge: "#7d8a62", move: sway }), [stand(-2.7, -1.75, 0.5, 2.1, 0.4), stand(2.9, -1.9, 0.3, 2.4, 1.9), stand(0.9, -2.2, -1.2, 2.2, 3), stand(-1.0, -2.3, -2, 2.4, 4.4), stand(4.2, -1.6, -2.2, 2.6, 5)])
    const { body, head, eye } = createSurvivor()
    const fur = "float hair = noise(vec3(vL.x * 60.0, vL.y * 60.0, vL.z * 16.0)); c *= 0.72 + hair * 0.55; c += edge * pow(rim, 0.7) * hair * 0.45 * back;"
    const coat = createSkin(light, { color: "#3a2c20", edge: "#ffdcae", move: "p.y += sin(time * 7.0) * 0.004 * smoothstep(0.2, 0.4, p.y); p.x += sin(time * 1.4 + p.z * 2.0) * 0.05 * smoothstep(0.7, 1.6, p.z);", paint: fur })
    this.parts = [this.plant(body, coat, [NOTHING]), this.plant(head, createSkin(light, { color: "#3a2c20", edge: "#ffdcae", paint: fur }), [NOTHING]), this.plant(eye, createSkin(light, { color: "#030303", edge: "#caa77a", paint: "c += vec3(1.0, 0.93, 0.80) * pow(max(0.0, dot(n, normalize(vec3(0.35, 0.65, 0.65)))), 60.0) * 2.4;" }), [NOTHING])]
  }

  override update(cue: Cue): void {
    const { u, way, time, aspect } = cue
    const isTall = aspect < 1
    this.look(cue, path(vec(-0.25, 0.40, 3.9), vec(0.12, 0.46, 3.3), way), vec(isTall ? 0.12 : -0.12, isTall ? 0.10 : 0.26, 0), 42, 56)
    // Two quick runs, and in between it listens.
    const run = smoothstep(0.02, 0.16, u) * 0.5 + smoothstep(0.42, 0.54, u) * 0.5
    const isRunning = (u > 0.02 && u < 0.16) || (u > 0.42 && u < 0.54)
    const x = lerp(-1.25, 0.42, run) * (isTall ? 0.62 : 1)
    const top = (at: number): number => lerp(-0.10, -0.135, smoothstep(-1.2, 0.2, at)) + smoothstep(0.2, 1.5, at) * 0.115 + 0.135
    const base = new THREE.Matrix4().compose(vec(x, top(x) + (isRunning ? Math.abs(Math.sin(time * 26)) * 0.035 : 0), 0.02), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, -Math.PI / 2 - 0.22, 0, "YXZ")), vec(0.86, 0.86, 0.86))
    const look = smoothstep(0.22, 0.30, u) * (1 - smoothstep(0.38, 0.42, u)) * 0.55 + smoothstep(0.62, 0.74, u) * 0.75
    const nose = new THREE.Matrix4().compose(vec(0, 0.392, -0.43), new THREE.Quaternion().setFromEuler(new THREE.Euler(look * 0.42 + Math.sin(time * 11) * 0.012, look * 0.75, 0, "YXZ")), vec(1, 1, 1)).premultiply(base)
    this.parts.forEach((part, i) => {
      part.setMatrixAt(0, i ? nose : base)
      part.instanceMatrix.needsUpdate = true
    })
  }
}
