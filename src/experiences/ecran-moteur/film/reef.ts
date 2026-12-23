import * as THREE from "three"
import { lerp, TAU } from "../../../shared/math.ts"
import { createRandom } from "../../../shared/random.ts"
import type { Quality } from "../world/things/thing.ts"
import { createAnomalocaris, createJelly, createMinnow, createSkin, createSponges, createTrilobite, type Light } from "./figures.ts"
import { Canvas, type Cue, path, shining, vec } from "./optics.ts"

/** The sea, from underneath: all the light comes from above, and gets lost on the way. */
const HAZE = /* glsl */ `
vec3 haze(vec3 d) {
  float up = d.y * 0.5 + 0.5; vec3 c = mix(vec3(0.004, 0.030, 0.052), vec3(0.018, 0.185, 0.235), smoothstep(0.30, 0.66, up)); c = mix(c, vec3(0.16, 0.62, 0.62), smoothstep(0.60, 0.98, up));
  vec3 s = normalize(vec3(0.30, 0.80, -0.62)); return c + vec3(0.42, 0.78, 0.70) * pow(max(0.0, dot(d, s)), 7.0) * 0.62;
}`
const WATER = /* glsl */ `
uniform vec3 star;
${HAZE}
float net(vec2 p) { vec2 c = cells(vec3(p, time * 0.28)); vec2 f = cells(vec3(p * 1.9 + 3.0, time * 0.40)); return pow(smoothstep(0.42, 0.0, c.y - c.x), 3.0) + pow(smoothstep(0.42, 0.0, f.y - f.x), 3.0) * 0.5; }
void main() {
  vec3 d = ray(); vec3 color = haze(d);
  // The surface seen from below, broken by the waves.
  if (d.y > 0.10) { vec2 at = eye.xz + d.xz * (6.0 - eye.y) / d.y; color += vec3(0.45, 0.86, 0.80) * net(at * 0.32) * smoothstep(0.10, 0.75, d.y) * 0.50; }
  if (d.y < 0.0) {
    float t = -eye.y / d.y; vec3 p = eye + d * t; float ripples = fbm(vec3(p.xz * vec2(1.1, 3.6), 2.0)); float grit = noise(vec3(p.xz * 42.0, 1.0));
    vec3 sand = vec3(0.105, 0.185, 0.165) * (0.35 + ripples * 0.95) * (0.82 + grit * 0.36) + vec3(0.30, 0.62, 0.52) * net(p.xz * 0.62) * 0.62 * exp(-t * 0.07);
    color = mix(haze(normalize(vec3(d.x, 0.02, d.z))), sand, exp(-t * 0.115));
  }
  // Shafts of light, all from the same place.
  vec3 side = normalize(cross(star, vec3(0, 1, 0))); vec3 top = cross(side, star); vec2 q = vec2(dot(d, side), dot(d, top)) / max(0.08, dot(d, star) + 0.55); float turn = atan(q.y, q.x);
  float shafts = pow(noise(vec3(turn * 9.0, time * 0.11, 1.0)), 2.4) * 0.9 + pow(noise(vec3(turn * 23.0, time * 0.17, 5.0)), 3.0) * 0.7; color += vec3(0.32, 0.70, 0.62) * shafts * exp(-length(q) * 1.15) * 0.72;
  gl_FragColor = vec4(color, 1.0);
}`

const JELLIES = [[-3.1, 2.7, -4.6, 0.95], [2.9, 3.5, -7.2, 1.25], [-1.3, 3.9, -9.5, 1.15], [4.9, 2.4, -9.0, 0.95], [-5.4, 3.6, -10.5, 1.3]] as const

/** A morning in the Cambrian sea. */
export class Reef extends Canvas {
  private readonly hunter = createAnomalocaris()
  private readonly bodies: THREE.InstancedMesh
  private readonly flaps: THREE.InstancedMesh
  private readonly crawlers: THREE.InstancedMesh
  private readonly jellies: THREE.InstancedMesh
  private readonly shoal: THREE.InstancedMesh
  private readonly paths: { x: number; z: number; turn: number; size: number; speed: number }[]
  private readonly swimmers: { at: THREE.Vector3; size: number; late: number }[]
  private readonly motes: { shift: { value: number }; density: { value: number } }

  constructor({ detail }: Quality) {
    const star = { value: vec(0.30, 0.80, -0.62).normalize() }
    super(WATER, { star })
    const light: Light = { star, time: this.sight.time, haze: HAZE, thick: 0.115 }
    const random = createRandom(508)
    const matrix = new THREE.Matrix4()
    const many = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geometry, material, count)
      mesh.frustumCulled = false
      this.scene.add(mesh)
      return mesh
    }
    const nets = "float net_ = pow(max(0.0, noise(vec3(vP.xz * 2.4, time * 0.5)) - 0.30) * 1.5, 2.0); c += edge * net_ * max(0.0, n.y) * 0.9;"
    const armour = createSkin(light, { color: "#4a2f2a", edge: "#9ff0dc", paint: `float rings = smoothstep(0.35, 0.5, abs(fract(vL.z * 17.0) - 0.5)); c *= 1.0 - rings * 0.45 * step(0.03, abs(vL.x) + vL.y); ${nets}` })
    this.bodies = many(this.hunter.body, armour, 3)
    this.flaps = many(this.hunter.flap, createSkin(light, { color: "#5b3a30", edge: "#8fe6d0", paint: `c += haze(star) * 0.10 * smoothstep(0.02, 0.19, vL.x); c *= 0.8 + 0.4 * smoothstep(0.3, 0.7, noise(vec3(vL.x * 90.0, vL.z * 20.0, 1.0))); ${nets}` }), 72)
    this.crawlers = many(createTrilobite(), createSkin(light, { color: "#6a5236", edge: "#a8f0dc", paint: nets }), 9)
    this.paths = Array.from({ length: 9 }, (_, i) => ({ x: lerp(-2.6, 3.4, (i * 0.37) % 1), z: -1.4 - i * 0.85, turn: 0.8 + random() * 1.8, size: 0.34 + random() * 0.24, speed: 0.05 + random() * 0.05 }))
    this.jellies = many(createJelly(), createSkin(light, { color: "#1d5a60", edge: "#d6fff2", move: "float beat = sin(time * 1.5 + own * 1.9); float low = smoothstep(0.4, 0.0, p.y); p.xz *= 1.0 + beat * 0.13 * low; p.y += beat * 0.03; p.x += sin(p.y * 5.0 + time * 1.2 + own) * 0.06 * smoothstep(0.05, -0.5, p.y);", paint: "c = mix(haze(d) * 1.25, c, 0.42 + rim * 0.5) + edge * rim * 0.20;" }), JELLIES.length)
    const minnows = detail < 1 ? 28 : 64
    this.swimmers = Array.from({ length: minnows }, () => ({ at: vec((random() - 0.5) * 3.4, (random() - 0.5) * 1.1, (random() - 0.5) * 2.2), size: 0.13 + random() * 0.08, late: random() * TAU }))
    this.shoal = many(createMinnow(), createSkin(light, { color: "#2c6a6e", edge: "#d8fff4", move: "p.x += sin(p.z * 6.0 - time * 9.0 + own * 2.0) * 0.07 * smoothstep(-0.4, 0.5, p.z);" }), minnows)
    const [goblet, fingers] = createSponges()
    const swaying = "p.x += sin(time * 0.7 + own * 1.3 + m[3].x) * 0.045 * p.y * p.y; p.z += cos(time * 0.6 + own) * 0.03 * p.y * p.y;"
    for (const [geometry, count, color, seed] of [[goblet, 22, "#7a4252", 3], [fingers, 34, "#6b4a24", 8]] as const) {
      const draw = createRandom(seed)
      const mesh = many(geometry, createSkin(light, { color, edge: "#9ae8d2", move: swaying, paint: `c *= 0.65 + 0.7 * noise(vec3(vL * 30.0)); ${nets}` }), count)
      for (let i = 0; i < count; i++) {
        const near = i < 6 && geometry === fingers
        const [x, z] = near ? [(i % 2 ? 1 : -1) * (1.7 + draw() * 1.6), -0.7 - draw() * 1.6] : [(draw() - 0.5) * 17, -2.5 - draw() * 12]
        const size = near ? 0.5 + draw() * 0.6 : 0.45 + draw() * 0.75
        mesh.setMatrixAt(i, matrix.compose(vec(x, -0.03, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((draw() - 0.5) * 0.3, draw() * TAU, (draw() - 0.5) * 0.3)), vec(size, size, size)))
      }
    }
    // What always falls slowly, in any sea.
    const count = detail < 1 ? 160 : 420
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, random), 3))
    this.motes = { shift: { value: 0 }, density: { value: 1 } }
    const motes = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...shining, uniforms: this.motes,
      vertexShader: "uniform float shift; uniform float density; varying float vLevel; void main() { vec3 p = fract(position + vec3(shift * 0.013, -shift * 0.021, shift * 0.009) * (0.5 + position.zxy)); vec4 at = modelViewMatrix * vec4((p - vec3(0.5, 0.0, 1.0)) * vec3(9.0, 4.5, 8.0) + vec3(0.0, 0.0, 1.0), 1.0); gl_Position = projectionMatrix * at; float far = -at.z; gl_PointSize = clamp(9.0 / max(0.4, far), 1.5, 11.0) * density; vLevel = smoothstep(0.3, 0.9, far) * smoothstep(8.0, 2.0, far) * (0.3 + position.x * 0.7); }",
      fragmentShader: "varying float vLevel; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.42, 0.78, 0.70) * max(0.0, 1.0 - d) * vLevel * 0.42, 1.0); }",
    }))
    motes.frustumCulled = false
    this.scene.add(motes)
  }

  override update(cue: Cue): void {
    const { u, way, time, aspect, pixels } = cue
    const isTall = aspect < 1
    this.look(cue, path(vec(-0.35, 0.72, 1.7), vec(0.25, 0.95, 1.1), way), vec(isTall ? 0 : 0.1, isTall ? 1.75 : 1.62, -4), 52, 72)
    this.motes.shift.value = time
    this.motes.density.value = pixels / 900
    const [matrix, turn] = [new THREE.Matrix4(), new THREE.Quaternion()]
    // One of them goes right over us, the others keep to themselves.
    const spread = isTall ? 0.62 : 1
    const hunters = [
      { from: vec(3.7 * spread, 1.55, -4.6), to: vec(-1.9 * spread, 1.95, -0.9), size: 1.5, lean: 0.10 },
      { from: vec(-4.4, 2.5, -7.4), to: vec(-0.4, 2.9, -8.6), size: 1.3, lean: 0 },
      { from: vec(1.2, 2.3, -11), to: vec(4.6, 2.0, -9.5), size: 1.3, lean: 0 },
    ]
    let flap = 0
    hunters.forEach(({ from, to, size, lean }, i) => {
      const at = path(from, to, u * 1.02)
      at.y += Math.sin(u * 5 + i) * 0.07
      const ahead = to.clone().sub(from).normalize()
      turn.setFromUnitVectors(vec(0, 0, -1), ahead).multiply(new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), 0.34 - i * 0.2 + Math.sin(time * 0.9 + i) * 0.06)).multiply(new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), lean))
      matrix.compose(at, turn, vec(size, size, size))
      this.bodies.setMatrixAt(i, matrix)
      flap = this.hunter.row(time + i * 0.8, (index, place) => this.flaps.setMatrixAt(index, place), matrix, flap)
    })
    this.paths.forEach(({ x, z, turn: heading, size, speed }, i) => {
      const far = time * speed
      matrix.compose(vec(x * (isTall ? 0.55 : 1) - Math.sin(heading) * far, 0, z - Math.cos(heading) * far), turn.setFromEuler(new THREE.Euler(0, heading + Math.sin(time * 0.5 + i) * 0.12, 0)), vec(size, size, size))
      this.crawlers.setMatrixAt(i, matrix)
    })
    JELLIES.forEach(([x, y, z, size], i) => this.jellies.setMatrixAt(i, matrix.compose(vec(x * (isTall ? 0.5 : 1), y + time * 0.03 + Math.sin(time * 1.5 + i * 1.9 - 0.9) * 0.05, z), turn.setFromEuler(new THREE.Euler(0.12 * Math.sin(i), i, 0.16 * Math.cos(i * 2))), vec(size, size, size))))
    // The small ones move all together, and turn as one.
    const lead = vec(lerp(-3.6, 2.6, u) * spread, 1.5 + Math.sin(u * 4) * 0.25, -3.9 + Math.cos(u * 3) * 0.7)
    this.swimmers.forEach(({ at, size, late }, i) => {
      const place = lead.clone().add(at).add(vec(Math.sin(time * 0.9 + late) * 0.10, Math.cos(time * 1.1 + late) * 0.07, 0))
      this.shoal.setMatrixAt(i, matrix.compose(place, turn.setFromEuler(new THREE.Euler(Math.sin(u * 4 + 1.6) * 0.15, -Math.PI / 2 - 0.25 + Math.sin(u * 3 + late * 0.05) * 0.3, 0)), vec(size, size, size * 1.7)))
    })
    for (const mesh of [this.bodies, this.flaps, this.crawlers, this.jellies, this.shoal]) mesh.instanceMatrix.needsUpdate = true
  }
}
