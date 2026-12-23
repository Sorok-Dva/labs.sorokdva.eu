import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { createRandom } from "../../../shared/random.ts"
import { ball, placeAt, rod, tube as pipe, turned, type Vec } from "../kit.ts"
import { LIMBO } from "./limbo.ts"
import { follow } from "./songs.ts"

/**
 * What the darkest lines of "В унисон" say, each with its own picture. They are as dark as the song is: that is the point.
 * One thing is left out on purpose, though. The rope is the cable of the headphones, it stays empty, and it comes undone.
 */
type Uniforms = Record<string, THREE.IUniform>
type There = { value: number }
type Steps = [at: number, value: number][]

const STEPS = {
  cord: [[30.5, 0], [31.1, 1], [33.2, 1], [34, 0]],
  knot: [[31, 0], [32.1, 1], [32.8, 1], [33.6, 0]],
  pills: [[33, 0], [33.5, 1], [34.9, 1], [35.6, 0]],
  ash: [[36, 0], [37.1, 1], [37.7, 1], [38.7, 0]],
  wallet: [[36.9, 0], [37.5, 1], [40.4, 1], [41.3, 0]],
  doll: [[43.9, 0], [44.6, 1], [47.6, 1], [48.2, 0]],
  bottle: [[47.8, 0], [48.4, 1], [49.5, 1], [50.1, 0]],
  joint: [[49.5, 0], [50.1, 1], [51.3, 1], [52, 0]],
  nerves: [[69.6, 0], [70.6, 1], [71.7, 1], [72.6, 0], [114, 0], [114.9, 1], [115.9, 1], [116.8, 0]],
  corpse: [[81.2, 0], [81.6, 1], [84.7, 1], [85.1, 0]],
  crack: [[82.4, 0], [84.8, 1]],
  youth: [[88.4, 0], [89, 1], [90.4, 1], [91, 0]],
  age: [[90.5, 0], [91.1, 1], [92.3, 1], [92.9, 0]],
  heart: [[93.9, 0], [94.5, 1], [95.86, 1], [95.9, 0]],
  trace: [[94, 0], [94.5, 1], [98, 1], [99, 0]],
} satisfies Record<string, Steps>
export type Vision = keyof typeof STEPS
export const visionAt = (vision: Vision, time: number): number => follow(time, STEPS[vision])

const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts.map((part) => {
  const plain = part.index ? part.toNonIndexed() : part
  for (const name of Object.keys(plain.attributes)) if (!["position", "normal", "uv"].includes(name)) plain.deleteAttribute(name)
  return plain
}))!
const at = (geometry: THREE.BufferGeometry, place: Vec, turn: Vec = [0, 0, 0], scale: number | Vec = 1) => geometry.applyMatrix4(placeAt(place, turn, scale))
const tube = (points: Vec[], radius: number, steps: number, sides: number): THREE.BufferGeometry => pipe(points, radius, sides, steps)
const box = (width: number, height: number, depth: number): THREE.BufferGeometry => new THREE.BoxGeometry(width, height, depth)

const GRAIN = `float hash31(vec3 p) { p = fract(p * vec3(127.1, 311.7, 74.7)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float soft31(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 o = vec2(0.0, 1.0); return mix(mix(mix(hash31(i), hash31(i + o.yxx), f.x), mix(hash31(i + o.xyx), hash31(i + o.yyx), f.x), f.y), mix(mix(hash31(i + o.xxy), hash31(i + o.yxy), f.x), mix(hash31(i + o.xyy), hash31(i + o.yyy), f.x), f.y), f.z); }`

/** A dark body with a lit edge, like everything in this city. `paint` can change `color` and `alpha`, knowing `vP`. */
function neon(uniforms: Uniforms, there: There, look: { base: number; rim: number; paint?: string; extra?: Uniforms; isClear?: boolean; head?: string }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, ...look.extra, uThere: there, uBase: { value: new THREE.Color(look.base) }, uRim: { value: new THREE.Color(look.rim) } },
    side: THREE.DoubleSide, transparent: look.isClear ?? false, depthWrite: !look.isClear,
    vertexShader: "varying vec3 vP, vN, vV; varying vec2 vUv; void main() { vP = position; vUv = uv; vec4 p = vec4(position, 1.0); vec3 n = normal;\n#ifdef USE_INSTANCING\np = instanceMatrix * p; n = mat3(instanceMatrix) * n;\n#endif\nvN = normalMatrix * n; vec4 v = modelViewMatrix * p; vV = -v.xyz; gl_Position = projectionMatrix * v; }",
    fragmentShader: `varying vec3 vP, vN, vV; varying vec2 vUv; uniform float uTime, uThere, uShow, uBass, uBeat; uniform vec3 uBase, uRim;
${GRAIN}
${look.head ?? ""}
void main() { if (hash31(floor(vP * 70.0) + floor(uTime * 8.0)) > uThere * 1.25 - 0.02 + step(0.999, uThere)) discard;
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; float rim = pow(1.0 - max(0.0, dot(n, normalize(vV))), 2.2); float top = 0.5 + 0.5 * n.y; float alpha = 1.0;
  vec3 color = uBase * (0.3 + 0.7 * top) + uRim * rim * (0.45 + 0.55 * top); ${look.paint ?? ""}
  gl_FragColor = vec4(color * uShow, alpha); }`,
  })
}
const glow = (uniforms: Uniforms, there: There, extra: Uniforms, vertexShader: string, fragmentShader: string): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...extra, uThere: there }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader, fragmentShader })
const FLAT = "varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"
const HASH = "float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }"

/** What the city lends: the shape of a person, and what they are made of. */
export interface Loan {
  body: THREE.BufferGeometry
  flesh(there: There): THREE.Material
  light(there: There): THREE.Material
}

/** Somebody sitting, with headphones on. Their weight is at the origin, and they look the same way as the others. */
function createSeated(hands: Vec, lean: number): { body: THREE.BufferGeometry; cups: THREE.BufferGeometry } {
  const head: Vec = [0, 0.885, 0]
  const tilt = (part: THREE.BufferGeometry): THREE.BufferGeometry => at(part, [0, 0, 0], [-lean, 0, 0])
  const nod = (part: THREE.BufferGeometry): THREE.BufferGeometry => tilt(at(part, [0, 0.7, 0], [-lean * 1.2, 0, 0]))
  const body = merge([
    tilt(at(turned([[0, -0.03], [0.2, -0.02], [0.215, 0.05], [0.2, 0.22], [0.225, 0.46], [0.215, 0.58], [0.15, 0.66], [0.1, 0.7], [0.095, 0.75]], 28), [0, 0, 0], [0, 0, 0], [1, 1, 0.7])),
    nod(at(new THREE.TorusGeometry(0.105, 0.045, 12, 28), [0, -0.01, 0.03], [1.25, 0, 0], [1.05, 0.9, 1])),
    nod(at(ball(0.115, 26), [head[0], head[1] - 0.7, head[2]], [0, 0, 0], [0.94, 1.14, 1.02])),
    ...[-1, 1].flatMap((side) => {
      const shoulder = new THREE.Vector3(side * 0.2, 0.555, 0).applyEuler(new THREE.Euler(-lean, 0, 0)).toArray() as Vec
      const hand: Vec = [side * hands[0], hands[1], hands[2]]
      return [
        at(ball(0.072, 16), shoulder),
        tube([shoulder, [side * 0.34, (shoulder[1] + hand[1]) / 2 - 0.12, (shoulder[2] + hand[2]) / 2 + 0.05], hand], 0.056, 18, 12),
        at(ball(0.056, 14), hand),
        tube([[side * 0.1, 0.05, -0.02], [side * 0.115, 0.075, -0.24], [side * 0.115, 0.03, -0.43], [side * 0.115, -0.16, -0.46], [side * 0.115, -0.38, -0.45]], 0.074, 26, 12),
        at(ball(0.072, 16), [side * 0.118, -0.425, -0.5], [0, side * -0.1, 0], [0.86, 0.66, 1.8]),
      ]
    }),
  ])
  const cups = merge([at(new THREE.TorusGeometry(0.135, 0.013, 8, 32, Math.PI), [0, 0.215, 0.005]), ...[-1, 1].map((side) => at(rod(0.062, 0.07, 0.045, 24), [side * 0.122, 0.185, 0], [0, 0, (side * Math.PI) / 2]))].map(nod))
  return { body, cups }
}

export class Visions {
  readonly group = new THREE.Group()
  private readonly there = Object.fromEntries(Object.keys(STEPS).map((key) => [key, { value: 0 }])) as Record<Vision, There>
  private readonly parts: { vision: Vision; object: THREE.Object3D }[] = []
  private readonly moves: ((time: number, clock: number) => void)[] = []

  constructor(uniforms: Uniforms, { body, flesh, light }: Loan) {
    const { there } = this
    const own = (vision: Vision, ...objects: THREE.Object3D[]): THREE.Group => {
      const group = new THREE.Group()
      group.add(...objects)
      this.parts.push({ vision, object: group })
      this.group.add(group)
      return group
    }
    const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => new THREE.Mesh(geometry, material)

    // The rope: the cable of the headphones draws a loop in the air, then goes back to being a sound.
    const loop: Vec[] = [[-0.122, 1.66, 0], [-0.17, 1.3, -0.05], [-0.36, 1.04, -0.26], [-0.68, 1, -0.52], [-0.87, 1.13, -0.68], [-0.74, 1.29, -0.74]]
    for (let i = 0; i <= 14; i++) {
      const turn = (i / 14) * Math.PI * 2 - Math.PI / 2
      loop.push([-0.44 + Math.cos(turn) * 0.2, 1.62 + Math.sin(turn) * 0.27, -0.73 - i * 0.004])
    }
    // The other end is not tied to anything above: it goes to the headphones of the other one, who holds the loop out.
    loop.push([-0.16, 1.27, -0.82], [0.14, 1.2, -0.76], [0.42, 1.32, -0.55], [0.56, 1.54, -0.32], [0.6, 1.66, -0.22])
    const wave: Vec[] = loop.map((_, i) => {
      const u = i / (loop.length - 1)
      return [-0.122 - u * 3.4, 1.66 - Math.sin(Math.min(1, u * 4) * Math.PI * 0.5) * 0.45 + Math.sin(u * 40) * 0.26 * Math.sin(u * Math.PI), -u * 1.1]
    })
    const cable = tube(loop, 0.0135, 420, 8)
    cable.setAttribute("aFree", tube(wave, 0.0135, 420, 8).getAttribute("position"))
    const cord = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uThere: there.cord, uKnot: there.knot },
      vertexShader: "attribute vec3 aFree; uniform float uKnot, uTime; varying vec3 vN, vV; varying vec2 vUv; void main() { vUv = uv; vec3 p = mix(aFree, position, smoothstep(0.0, 1.0, uKnot)); p.x += sin(uTime * 1.3 + p.y) * 0.012; vN = normalMatrix * normal; vec4 v = modelViewMatrix * vec4(p, 1.0); vV = -v.xyz; gl_Position = projectionMatrix * v; }",
      fragmentShader: "uniform float uThere, uShow, uTime, uKnot; varying vec3 vN, vV; varying vec2 vUv; void main() { if (vUv.x > uThere * 1.02) discard; float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.4); float pulse = smoothstep(0.93, 1.0, sin(vUv.x * 60.0 - uTime * 9.0)); vec3 color = vec3(0.045, 0.02, 0.034) + vec3(1.0, 0.22, 0.46) * (0.16 + rim * 0.75 + pulse * 1.3); gl_FragColor = vec4(color * uShow, 1.0); }",
    })
    own("cord", mesh(cable, cord))

    // The pills: the voice stands in the biggest one.
    const shellOf = (radius: number, height: number, half: number): THREE.BufferGeometry => new THREE.LatheGeometry(Array.from({ length: 14 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 0.5
      return i < 13 ? new THREE.Vector2(Math.sin(angle) * radius, half * (height / 2 - radius + Math.cos(angle) * radius)) : new THREE.Vector2(radius, 0)
    }), 36)
    const full = neon(uniforms, there.pills, { base: 0x5a0f22, rim: 0xff5a86, paint: "float shine = pow(max(0.0, dot(n, normalize(vec3(-0.5, 0.7, 0.6)))), 26.0); color += vec3(1.0, 0.75, 0.8) * shine * 0.7;" })
    const clear = neon(uniforms, there.pills, { base: 0x2a1220, rim: 0xffb0c6, isClear: true, paint: "float shine = pow(max(0.0, dot(n, normalize(vec3(-0.5, 0.7, 0.6)))), 26.0); color = uRim * (rim * 0.9 + 0.06) + vec3(1.0) * shine * 0.8; alpha = clamp(0.1 + rim * 0.75 + shine, 0.0, 1.0);" })
    const giant = new THREE.Group()
    giant.add(mesh(shellOf(0.56, 2.7, -1), full), mesh(shellOf(0.545, 2.7, 1), clear))
    giant.position.set(1, 1.36, -2.3)
    const rain = [-1, 1].map((half) => {
      const many = new THREE.InstancedMesh(shellOf(0.075, 0.27, half), half < 0 ? full : clear, 46)
      many.frustumCulled = false
      return many
    })
    own("pills", giant, ...rain)
    const random = createRandom(311)
    const drops = Array.from({ length: 46 }, () => ({ x: (random() - 0.5) * 7, z: -3.6 + random() * 4.6, from: random() * 5, pace: 0.9 + random() * 0.7, turn: random() * 6, spin: 0.5 + random() * 2 }))
    this.moves.push((time, clock) => {
      giant.rotation.z = Math.sin(clock * 0.7) * 0.06 - 0.09
      if (!there.pills.value) return
      drops.forEach(({ x, z, from, pace, turn, spin }, i) => {
        const y = 5 - ((from + time * pace * 1.7) % 5.2)
        for (const many of rain) many.setMatrixAt(i, placeAt([Math.abs(x) < 0.5 && z > -0.6 ? x + 1.2 : x, y, z], [turn + clock * spin, turn, clock * spin * 0.6]))
      })
      for (const many of rain) many.instanceMatrix.needsUpdate = true
    })

    // The ashes: what the wind takes. The headphones stay where they were.
    const skin = body.getAttribute("position")
    const flakes = 1500
    const starts = new Float32Array(flakes * 3)
    for (let i = 0; i < flakes; i++) {
      const from = Math.floor(random() * skin.count)
      starts.set([skin.getX(from), skin.getY(from), skin.getZ(from)], i * 3)
    }
    const dust = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(starts, 3))
    const since = { value: 0 }
    const ash = new THREE.Points(dust, new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uSince: since }, transparent: true, depthWrite: false,
      vertexShader: `uniform float uSince, uTime; varying float vAge, vSeed; ${HASH}
void main() { float i = float(gl_VertexID); vSeed = hash(i); float late = distance(position, vec3(0.0, 1.24, 0.0)) * 0.75 + vSeed * 0.3; float t = max(0.0, uSince - late); vAge = t; vec3 p = position;
  p += vec3(1.1 + hash(i + 3.0) * 0.9, 0.35 + hash(i + 5.0) * 0.8, (hash(i + 7.0) - 0.5) * 0.8) * t * (0.5 + t * 0.5); p += vec3(sin(t * 3.0 + i), cos(t * 2.3 + i * 1.7), sin(t * 2.0 + i * 0.7)) * 0.07 * t;
  vec4 v = modelViewMatrix * vec4(p, 1.0); gl_PointSize = (t > 0.0 ? 1.0 : 0.0) * (5.0 + 15.0 * hash(i + 9.0)) / -v.z * 1.6; gl_Position = projectionMatrix * v; }`,
      fragmentShader: "uniform float uShow; varying float vAge, vSeed; void main() { vec2 q = gl_PointCoord - 0.5; if (length(q * vec2(1.0, 1.0 + vSeed)) > 0.5) discard; vec3 color = mix(vec3(2.0, 0.55, 0.1), vec3(0.3, 0.27, 0.3), smoothstep(0.0, 0.35 + vSeed * 0.5, vAge)); gl_FragColor = vec4(color * uShow, 0.9 * (1.0 - smoothstep(1.2, 2.2, vAge))); }",
    }))
    ash.frustumCulled = false
    this.group.add(ash)
    this.moves.push((time) => {
      since.value = time - 36.1
      ash.visible = time > 36.1 && time < 39.4
    })

    // The money: an open wallet, and signs that die one after the other.
    const leather = neon(uniforms, there.wallet, { base: 0x2c1410, rim: 0xff8a5a, paint: "vec2 e = abs(vP.xy) - vec2(0.68, 0.45); float stitch = smoothstep(0.012, 0.0, abs(max(e.x, e.y))) * step(0.5, fract((vP.x + vP.y) * 16.0)); color += vec3(1.0, 0.66, 0.36) * stitch * 0.55 + (soft31(vP * 38.0) - 0.5) * 0.02;" })
    const wallet = new THREE.Group()
    const halves = [-1, 1].map((side) => {
      const hinge = new THREE.Group()
      const half = mesh(box(1.46, 1, 0.05), leather)
      half.position.set(0, side * 0.52, 0)
      hinge.add(half)
      if (side < 0) for (const [i, tint] of [0x2f6bff, 0xffc05a, 0x37d18a].entries()) hinge.add(at2(mesh(box(1.1, 0.5, 0.012), neon(uniforms, there.wallet, { base: tint, rim: 0xffffff, paint: "color = color * 0.05 + uBase * 0.012;" })), [0.06 * i, -0.2 - i * 0.14, 0.05 + i * 0.016]))
      wallet.add(hinge)
      return hinge
    })
    halves[0].rotation.x = -0.25
    halves[1].rotation.x = 0.85
    wallet.position.set(-1.75, 0.95, -0.7)
    wallet.rotation.set(0.15, 0.55, -0.1)
    const heartAt = (turn: number, size: number): Vec => [16 * Math.sin(turn) ** 3 * size, (13 * Math.cos(turn) - 5 * Math.cos(2 * turn) - 2 * Math.cos(3 * turn) - Math.cos(4 * turn)) * size, 0]
    const heartLine = (size: number): Vec[] => Array.from({ length: 41 }, (_, i) => heartAt(0.02 + (i / 40) * (Math.PI * 2 - 0.04), size))
    const digits: Vec[][] = [[[-1.25, 0.32, 0], [-1.02, 0.5, 0], [-0.8, 0.3, 0], [-1.25, -0.5, 0], [-0.76, -0.5, 0]], [[-0.12, -0.5, 0], [-0.12, 0.5, 0], [-0.58, -0.18, 0], [0.04, -0.18, 0]], [[0.18, -0.55, 0], [0.5, 0.55, 0]], [[0.66, 0.5, 0], [1.16, 0.5, 0], [0.84, -0.5, 0]]]
    const straight = (points: Vec[]): THREE.BufferGeometry => merge(points.slice(1).map((to, i) => tube([points[i], [(points[i][0] + to[0]) / 2, (points[i][1] + to[1]) / 2, 0], to], 0.035, 6, 8)))
    const signs: [geometry: THREE.BufferGeometry, place: Vec, size: number, tint: number, dies: number][] = [
      [tube(heartLine(0.062), 0.045, 120, 8), [-3.7, 3.5, -4.6], 1, 0xff2f5e, 39.1],
      [merge(digits.map(straight)), [0.1, 4.5, -6.5], 1.25, 0x59ffb0, 40.5],
      [tube(heartLine(0.05), 0.045, 120, 8), [3.5, 3.7, -5.2], 1, 0xff4fa0, 39.8],
      [tube(heartLine(0.036), 0.04, 120, 8), [-1.9, 2.3, -6.4], 1, 0xff2f5e, 38.7],
    ]
    const lamps = signs.map(([geometry, place, size, tint, dies], i) => {
      const lit = { value: 0 }
      const sign = mesh(geometry, new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uLit: lit, uTint: { value: new THREE.Color(tint) } },
        vertexShader: "varying vec3 vN, vV; void main() { vN = normalMatrix * normal; vec4 v = modelViewMatrix * vec4(position, 1.0); vV = -v.xyz; gl_Position = projectionMatrix * v; }",
        fragmentShader: "uniform float uLit, uShow; uniform vec3 uTint; varying vec3 vN, vV; void main() { float core = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4((vec3(0.035, 0.03, 0.04) + (uTint * 1.15 + vec3(0.9) * core) * uLit) * uShow, 1.0); }",
      }))
      sign.position.set(...place)
      sign.scale.setScalar(size)
      this.moves.push((time) => {
        // They stutter before they give up.
        const left = dies - time
        const stutter = left < 0.5 && left > 0 ? Number(Math.sin(left * 31 + i) > -0.1) * 0.7 : 1
        lit.value = time < 37.3 + i * 0.16 || left < 0 ? 0 : stutter * there.wallet.value
      })
      return sign
    })
    own("wallet", wallet, ...lamps)
    this.moves.push((_, clock) => (wallet.position.y = 1 + Math.sin(clock * 1.4) * 0.04))

    // The voodoo doll: it has the same headphones. A pin goes in with every other beat.
    const cloth = neon(uniforms, there.doll, { base: 0x4a2e1c, rim: 0xff9a6a, paint: "float weave = sin(vP.x * 210.0) * sin(vP.y * 210.0); color *= 0.72 + 0.28 * weave; color *= 0.7 + 0.5 * soft31(vP * 9.0); color += vec3(0.9, 0.05, 0.14) * uBeat * (0.12 + rim * 0.5);" })
    const thread = neon(uniforms, there.doll, { base: 0x080506, rim: 0x3a1820 })
    const pink = neon(uniforms, there.doll, { base: 0xc22a55, rim: 0xffa0bd, paint: "color += uBase * 0.5;" })
    const sack = merge([
      at(ball(0.42, 34), [0, 1.42, 0], [0, 0, 0], [1, 0.94, 0.86]),
      at(turned([[0, 0.28], [0.27, 0.3], [0.37, 0.48], [0.34, 0.78], [0.22, 1.02], [0.14, 1.12]], 30), [0, 0, 0], [0, 0, 0], [1, 1, 0.8]),
      ...[-1, 1].flatMap((side) => [tube([[side * 0.2, 0.94, 0], [side * 0.5, 0.98, 0.02], [side * 0.82, 1.1, 0.04]], 0.115, 18, 14), at(ball(0.13, 16), [side * 0.86, 1.115, 0.04]), tube([[side * 0.15, 0.36, 0], [side * 0.2, 0.18, 0.03], [side * 0.24, 0.02, 0.1]], 0.125, 16, 14), at(ball(0.14, 16), [side * 0.245, 0.02, 0.12])]),
    ])
    const stitch = (from: Vec, to: Vec): THREE.BufferGeometry => tube([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, Math.max(from[2], to[2]) + 0.015], to], 0.014, 6, 6)
    const seams = merge([
      ...[-1, 1].flatMap((side) => [stitch([side * 0.15 - 0.075, 1.42, 0.345], [side * 0.15 + 0.075, 1.57, 0.335]), stitch([side * 0.15 - 0.075, 1.57, 0.335], [side * 0.15 + 0.075, 1.42, 0.345])]),
      stitch([-0.17, 1.235, 0.32], [0.17, 1.235, 0.32]),
      ...[-0.12, -0.04, 0.04, 0.12].map((x) => stitch([x, 1.2, 0.315], [x, 1.27, 0.33])),
      ...[0.42, 0.52, 0.62, 0.72, 0.82, 0.92].map((y) => stitch([-0.05, y, 0.3 - Math.abs(y - 0.6) * 0.16], [0.05, y + 0.02, 0.3 - Math.abs(y - 0.6) * 0.16])),
    ])
    const doll = new THREE.Group()
    const helmet = merge([at(new THREE.TorusGeometry(0.46, 0.035, 10, 40, Math.PI), [0, 1.46, 0]), ...[-1, 1].map((side) => at(rod(0.15, 0.17, 0.12, 26), [side * 0.45, 1.42, 0], [0, 0, (side * Math.PI) / 2]))])
    doll.add(mesh(sack, cloth), mesh(seams, thread), mesh(helmet, pink))
    const needle = merge([rod(0.011, 0.004, 0.72, 8)])
    const steel = neon(uniforms, there.doll, { base: 0x8890a0, rim: 0xffffff })
    const PINS: [to: Vec, from: Vec, at: number][] = [[[-0.3, 1.62, 0.2], [-0.8, 0.55, 0.45], 44.9], [[0.3, 1.62, 0.2], [0.8, 0.55, 0.45], 45.35], [[0.08, 0.78, 0.28], [0.35, 0.3, 1], 46.1], [[-0.12, 1.78, 0.12], [-0.3, 1, 0.3], 46.55], [[0.34, 1.36, 0.16], [1, -0.15, 0.5], 47]]
    for (const [to, from, moment] of PINS) {
      const pin = new THREE.Group()
      const way = new THREE.Vector3(...from).normalize()
      const pearl = { value: 0 }
      pin.add(at2(mesh(needle, steel), [0, 0.3, 0]), at2(mesh(ball(0.055, 16), neon(uniforms, there.doll, { base: 0xb0102c, rim: 0xff90a0, extra: { uPearl: pearl }, head: "uniform float uPearl;", paint: "color += vec3(1.0, 0.1, 0.22) * uPearl;" })), [0, 0.68, 0]))
      pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way)
      doll.add(pin)
      this.moves.push((time) => {
        const inside = THREE.MathUtils.smoothstep(time, moment - 0.16, moment)
        pin.position.set(...to).addScaledVector(way, (1 - inside) * 0.9)
        pearl.value = inside * (0.35 + 0.9 * Math.exp(-Math.max(0, time - moment) * 3))
      })
    }
    doll.position.set(0, 0, -5.4)
    own("doll", doll)
    this.moves.push((time) => {
      // It grows stronger with time.
      doll.scale.setScalar(follow(time, [[44, 1.7], [48, 2.75]]))
      const hurt = PINS.reduce((sum, [, , moment]) => sum + (time > moment ? Math.exp(-(time - moment) * 7) : 0), 0)
      doll.rotation.set(0, 0, Math.sin(time * 55) * 0.025 * hurt)
    })

    // The whisky: and in there, the other one breathes.
    const amber = neon(uniforms, there.bottle, { base: 0x40200a, rim: 0xffa040, isClear: true, extra: {}, paint: "float shine = pow(max(0.0, dot(n, normalize(vec3(-0.6, 0.25, 0.75)))), 60.0) + 0.5 * smoothstep(0.05, 0.0, abs(n.x + 0.62)) * step(vP.y, 2.9) * step(0.2, vP.y); color = uRim * (rim * 0.9 + 0.03) + vec3(1.0, 0.9, 0.75) * shine * 0.75; alpha = clamp(0.05 + rim * 0.75 + shine * 0.7, 0.0, 1.0);" })
    const drink = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uThere: there.bottle }, transparent: true, depthWrite: false, side: THREE.FrontSide,
      vertexShader: "uniform float uTime; varying vec3 vP, vN, vV; void main() { vec3 p = position; float top = step(2.0, p.y); p.y += top * (sin(uTime * 2.6) * 0.17 * p.x + sin(uTime * 3.7 + p.x * 4.0) * 0.035); vP = p; vN = normalMatrix * normal; vec4 v = modelViewMatrix * vec4(p, 1.0); vV = -v.xyz; gl_Position = projectionMatrix * v; }",
      fragmentShader: `uniform float uTime, uThere, uShow; varying vec3 vP, vN, vV; ${GRAIN}
void main() { float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5); float swirl = soft31(vec3(vP.xy * vec2(2.4, 1.1) + vec2(0.0, -uTime * 0.25), uTime * 0.3)); float line = smoothstep(0.1, 0.0, abs(vP.y - 2.72)); float bubble = step(0.985, hash31(floor(vec3(vP.x * 16.0, vP.y * 16.0 - uTime * 9.0, 1.0))));
  vec3 color = mix(vec3(0.42, 0.13, 0.015), vec3(1.0, 0.5, 0.08), swirl * 0.7 + 0.25 * vP.y / 2.7) * (0.55 + rim * 0.5) + vec3(1.0, 0.75, 0.3) * (line * 0.4 + bubble * 0.35); gl_FragColor = vec4(color * uShow, uThere * (0.5 + 0.32 * rim)); }`,
    })
    const glass = turned([[0, 0], [0.94, 0], [1.02, 0.09], [1.02, 2.95], [0.93, 3.3], [0.42, 3.86], [0.35, 4.1], [0.33, 4.75], [0.4, 4.78], [0.4, 4.98], [0.33, 5]], 48)
    const sheet = document.createElement("canvas")
    Object.assign(sheet, { width: 512, height: 320 })
    const ink = sheet.getContext("2d")!
    ink.fillStyle = "#e8d6b0"
    ink.fillRect(0, 0, 512, 320)
    ink.strokeStyle = "#5a2414"
    ink.lineWidth = 7
    ink.strokeRect(18, 18, 476, 284)
    ink.fillStyle = "#3a140c"
    ink.textAlign = "center"
    ink.font = "700 150px Georgia, serif"
    ink.fillText("42", 256, 178)
    ink.font = "400 46px Georgia, serif"
    ink.fillText("% vol.", 256, 246)
    const print = new THREE.CanvasTexture(sheet)
    print.colorSpace = THREE.SRGBColorSpace
    const label = mesh(new THREE.CylinderGeometry(1.035, 1.035, 0.95, 40, 1, true, -0.62, 1.24), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uThere: there.bottle, uPrint: { value: print } }, transparent: true, side: THREE.FrontSide,
      vertexShader: FLAT, fragmentShader: "uniform sampler2D uPrint; uniform float uThere, uShow; varying vec2 vUv; varying vec3 vP; void main() { gl_FragColor = vec4(texture2D(uPrint, vUv).rgb * (0.3 + 0.24 * vP.z) * uShow, uThere * 0.96); }",
    }))
    label.position.y = 0.86
    const inside = mesh(turned([[0, 0.06], [0.95, 0.07], [0.96, 2.7], [0, 2.7]], 40), drink)
    const bottle = mesh(glass, amber)
    inside.renderOrder = 3
    label.renderOrder = 4
    bottle.renderOrder = 5
    own("bottle", inside, label, bottle).position.set(0, 0, -4.4)

    // The joint: as long as a street, and the smoke does the rest.
    const tip = { value: 0 }
    const LONG = 6.2
    const roll = new THREE.Group()
    roll.add(mesh(turned([[0, 0], [0.13, 0], [0.135, 0.02], [0.15, 1.2], [0.27, LONG - 0.25], [0.25, LONG - 0.06], [0.12, LONG]], 40), neon(uniforms, there.joint, {
      base: 0x8d8478, rim: 0xffffff, extra: { uTip: tip }, head: "uniform float uTip;",
      paint: `float turnOf = atan(vP.z, vP.x); float seam = smoothstep(0.05, 0.0, abs(fract(turnOf / 6.283 + vP.y * 0.21) - 0.5) - 0.46); color = uBase * (0.2 + 0.5 * top) * (0.86 + 0.14 * soft31(vP * vec3(30.0, 7.0, 30.0))) + uRim * rim * 0.16; color *= 1.0 - seam * 0.25;
  if (vP.y < 1.05) color = mix(vec3(0.3, 0.2, 0.1), vec3(0.16, 0.1, 0.05), step(0.5, fract(vP.y * 9.0))) * (0.4 + 0.5 * top) + uRim * rim * 0.12;
  float edge = vP.y - ${(LONG - 0.55).toFixed(2)} + (soft31(vec3(turnOf * 2.0, vP.y * 5.0, 1.0)) - 0.5) * 0.3; color = mix(color, vec3(0.03, 0.022, 0.02), smoothstep(-0.18, 0.0, edge)); float hot = smoothstep(0.02, 0.2, edge); float coal = soft31(vP * 14.0 + vec3(0.0, uTime * 0.5, 0.0)); color += vec3(2.3, 0.55, 0.08) * hot * smoothstep(0.35, 0.75, coal) * uTip + vec3(0.6, 0.08, 0.01) * hot * uTip;`,
    })))
    roll.position.set(-3.3, 0.55, -6.2)
    roll.rotation.z = -0.98
    const plume = mesh(new THREE.PlaneGeometry(7, 7.4, 1, 1).translate(0, 3.5, 0), glow(uniforms, there.joint, {}, FLAT, `uniform float uTime, uThere, uShow; varying vec2 vUv; varying vec3 vP;
${LIMBO}
void main() { float up = vP.y; float wind = sin(up * 0.9 - uTime * 1.1) * 0.22 * up + sin(up * 2.3 - uTime * 1.9) * 0.07 * up; float wide = 0.07 + up * 0.3; float d = (vP.x - wind) / wide; float n = fbm(vec2(d * 1.4 + fbm(vec2(up * 0.8 - uTime * 0.6, d)) * 1.6, up * 0.85 - uTime * 0.75));
  float lines = smoothstep(0.1, 0.0, abs(fract(n * 5.0 + up * 0.3) - 0.5) - 0.06); float body = exp(-d * d * 1.3) * smoothstep(0.0, 0.35, up) * smoothstep(7.2, 3.0, up); vec3 tint = mix(vec3(0.75, 0.68, 0.85), mix(vec3(0.3, 1.0, 0.55), vec3(0.95, 0.3, 0.75), n), smoothstep(0.6, 3.6, up));
  gl_FragColor = vec4(tint * body * (0.26 + n * 0.42 + lines * 0.5) * uThere * uShow, 1.0); }`))
    plume.position.set(-3.3 + Math.sin(0.98) * LONG, 0.55 + Math.cos(0.98) * LONG, -6.2)
    own("joint", roll, plume)
    // One long breath.
    this.moves.push((time) => (tip.value = 0.45 + 0.9 * Math.sin(THREE.MathUtils.clamp((time - 49.9) / 1.5, 0, 1) * Math.PI)))

    // The nerves, and what runs along them.
    const branches: THREE.BufferGeometry[] = []
    const grow = (from: THREE.Vector3, way: THREE.Vector3, long: number, thick: number, start: number, depth: number): void => {
      const points = [from.clone()]
      const [here, going] = [from.clone(), way.clone()]
      for (let i = 0; i < 5; i++) points.push(here.addScaledVector(going.add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.75)).normalize(), long / 5).clone())
      const branch = tube(points.map((point) => point.toArray() as Vec), thick, 18, 5)
      const along = new Float32Array(branch.getAttribute("position").count)
      const { array } = branch.getAttribute("uv")
      for (let i = 0; i < along.length; i++) along[i] = start + array[i * 2] * long
      branch.setAttribute("aAlong", new THREE.BufferAttribute(along, 1))
      branches.push(branch.toNonIndexed())
      if (depth) for (let i = 0; i < 3; i++) grow(points[3 + (i % 3)], going.clone().add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.5)).normalize(), long * 0.62, thick * 0.6, start + long * (0.6 + (i % 3) * 0.2), depth - 1)
    }
    for (let i = 0; i < 12; i++) {
      const way = new THREE.Vector3().setFromSphericalCoords(1, 0.35 + (i % 4) * 0.42, i * 2.4)
      grow(new THREE.Vector3(0, 1.67, 0).addScaledVector(way, 0.12), way, 0.8 + random() * 0.4, 0.0085, 0, 2)
    }
    own("nerves", mesh(mergeGeometries(branches)!, glow(uniforms, there.nerves, {},
      "attribute float aAlong; varying float vAlong; void main() { vAlong = aAlong; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      "uniform float uTime, uThere, uShow, uBass; varying float vAlong; void main() { if (vAlong > uThere * 2.4) discard; float spark = pow(0.5 + 0.5 * cos(vAlong * 9.0 - uTime * 11.0), 12.0); vec3 color = mix(vec3(1.0, 0.24, 0.52), vec3(0.45, 0.9, 1.0), smoothstep(0.2, 1.8, vAlong)); gl_FragColor = vec4(color * (0.32 + spark * 1.5 + uBass * 0.3) * smoothstep(0.0, 0.25, uThere) * smoothstep(2.4, 1.2, vAlong) * uShow, 1.0); }")))

    // The morning, and the drill of the neighbour. It goes through the ceiling. Nothing
    // bleeds: it is a shell that cracks, and what was inside gets out.
    const bed = merge([at(box(2.5, 0.26, 1.15), [0, 0.2, 0]), at(box(2.42, 0.14, 1.08), [0, 0.38, 0]), at(box(0.5, 0.12, 0.72), [-0.94, 0.49, 0], [0, 0, 0.08]), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => at(box(0.07, 0.12, 0.07), [x * 1.17, 0.05, z * 0.5])))])
    const linen = neon(uniforms, there.corpse, { base: 0x3a3a4e, rim: 0xb8c4ff, paint: "color *= 0.6 + 0.6 * soft31(vP * vec3(5.0, 9.0, 14.0));" })
    const lying = body.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))).translate(0.92, 0.6, 0)
    const pale = neon(uniforms, there.corpse, {
      base: 0x5b6078, rim: 0xc4ccff, extra: { uCrack: there.crack }, head: "uniform float uCrack;",
      paint: "float away = distance(vP, vec3(-0.33, 0.72, 0.0)); float web = min(abs(soft31(vP * 9.0) - 0.5), abs(soft31(vP * 17.0 + 7.0) - 0.5) * 1.3); float open = smoothstep(uCrack * 1.15, uCrack * 0.75, away) * step(0.001, uCrack); color += vec3(1.7, 0.35, 0.7) * smoothstep(0.045, 0.0, web) * open; color += vec3(1.2, 0.3, 0.5) * exp(-away * 13.0) * smoothstep(0.0, 0.2, uCrack);",
    })
    const hole = new THREE.Shape([[-2.1, -1.15], [2.1, -1.2], [2.2, 1.1], [-2, 1.2]].map(([x, y]) => new THREE.Vector2(x, y)))
    hole.holes.push(new THREE.Path(Array.from({ length: 15 }, (_, i) => new THREE.Vector2(Math.cos((i / 15) * Math.PI * 2) * (0.42 + random() * 0.2) - 0.33, Math.sin((i / 15) * Math.PI * 2) * (0.36 + random() * 0.2)))))
    const ceiling = at(new THREE.ExtrudeGeometry(hole, { depth: 0.16, bevelEnabled: false }), [0, 2.36, 0], [-Math.PI / 2, 0, 0])
    const spin = { value: 0 }
    const metal = neon(uniforms, there.corpse, { base: 0x6d7484, rim: 0xffffff, extra: { uSpin: spin }, head: "uniform float uSpin;", paint: "float groove = sin(atan(vP.z, vP.x) + vP.y * 46.0 - uSpin); color *= vP.y < 0.72 ? 0.35 + 0.95 * smoothstep(-0.2, 0.7, groove) : 1.0;" })
    const plastic = neon(uniforms, there.corpse, { base: 0xb84a08, rim: 0xffb45a, paint: "color *= 0.75 + 0.35 * step(0.5, fract(vP.y * 11.0)) * step(1.36, vP.y);" })
    const rubber = neon(uniforms, there.corpse, { base: 0x14141a, rim: 0x8a90a8 })
    const drill = new THREE.Group()
    drill.add(
      mesh(turned([[0, 0], [0.042, 0.07], [0.042, 0.72], [0.1, 0.74], [0.125, 0.8], [0.125, 0.94], [0.095, 0.99], [0, 1]], 24), metal),
      mesh(merge([at(rod(0.15, 0.165, 0.62, 28), [0, 1.3, 0]), at(ball(0.15, 22), [0, 1.6, 0], [0, 0, 0], [1, 0.6, 1])]), plastic),
      mesh(merge([at(box(0.62, 0.17, 0.15), [0.36, 1.42, 0], [0, 0, 0.16]), at(box(0.17, 0.44, 0.24), [0.7, 1.46, 0], [0, 0, 0.16]), at(box(0.08, 0.05, 0.07), [0.24, 1.3, 0])]), rubber),
    )
    drill.scale.setScalar(1.18)
    const crumbs = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.035), neon(uniforms, there.corpse, { base: 0x9a94a4, rim: 0xffffff }), 90)
    crumbs.frustumCulled = false
    const bits = Array.from({ length: 90 }, () => ({ x: -0.33 + (random() - 0.5) * 1.3, z: (random() - 0.5) * 1, from: random() * 0.9, size: 0.5 + random() * 1.6, turn: random() * 6 }))
    own("corpse", mesh(bed, linen), mesh(lying, pale), mesh(ceiling, neon(uniforms, there.corpse, { base: 0x24222e, rim: 0x8c88b0, paint: "color *= 0.7 + 0.5 * soft31(vP * 6.0);" })), drill, crumbs).position.set(0, 0, -1.4)
    this.moves.push((time) => {
      if (!there.corpse.value) return
      const down = follow(time, [[81.5, 1.75], [82.5, 0.76], [84.8, 0.56]])
      const shake = time > 82 ? 0.012 : 0.004
      drill.position.set(-0.33 + Math.sin(time * 173) * shake, down + Math.sin(time * 137) * shake * 0.6, Math.cos(time * 151) * shake)
      spin.value = time * 70
      bits.forEach(({ x, z, from, size, turn }, i) => {
        const age = (time * 0.95 + from) % 0.9
        crumbs.setMatrixAt(i, placeAt([x * (1 + age * 0.35), Math.max(0.02, 2.3 - age * age * 4.9), z * (1 + age * 0.4)], [turn + age * 7, turn, age * 5], size))
      })
      crumbs.instanceMatrix.needsUpdate = true
    })

    // Youth, then old age: the same movement, the same place, a whole life apart.
    const child = createSeated([0.3, 0.62, -0.03], 0.02)
    const old = createSeated([0.29, 0.235, -0.27], 0.34)
    const wood = (vision: "youth" | "age", rim: number): THREE.ShaderMaterial => neon(uniforms, there[vision], { base: 0x2a1a14, rim })
    const [frame, sway] = [new THREE.Group(), new THREE.Group()]
    const HIGH = 2.35
    frame.add(mesh(merge([
      ...[-1, 1].flatMap((x) => [-1, 1].map((z) => tube([[x * 0.85, HIGH, 0], [x * 0.92, HIGH / 2, z * 0.42], [x * 1, 0, z * 0.84]], 0.038, 8, 10))),
      tube([[-0.98, HIGH, 0], [0, HIGH + 0.005, 0], [0.98, HIGH, 0]], 0.045, 8, 12),
    ]), wood("youth", 0xffc46a)))
    const seat = HIGH - 0.52
    sway.position.y = HIGH
    sway.add(mesh(merge([at(box(0.56, 0.035, 0.24), [0, -seat, -0.05]), ...[-1, 1].map((side) => tube([[side * 0.3, 0, 0], [side * 0.3, -seat / 2, -0.01], [side * 0.27, -seat, -0.05]], 0.011, 10, 6))]), wood("youth", 0xffe0a0)))
    const kid = new THREE.Group()
    kid.add(mesh(child.body, flesh(there.youth)), mesh(child.cups, light(there.youth)))
    kid.scale.setScalar(0.74)
    kid.position.set(0, -seat + 0.04, 0)
    sway.add(kid)
    const chair = new THREE.Group()
    const arc = (side: number): Vec[] => Array.from({ length: 9 }, (_, i) => {
      const angle = -0.62 + (i / 8) * 1.3
      return [side * 0.29, 1.15 - Math.cos(angle) * 1.12, Math.sin(angle) * 1.12]
    })
    chair.add(mesh(merge([
      at(box(0.6, 0.05, 0.56), [0, 0.44, -0.06]),
      ...[-1, 1].flatMap((side) => [
        tube(arc(side), 0.026, 30, 8),
        tube([[side * 0.29, 0.44, -0.3], [side * 0.29, 0.24, -0.31], [side * 0.29, 0.06, -0.3]], 0.022, 6, 8),
        tube([[side * 0.29, 0.05, 0.24], [side * 0.29, 0.62, 0.25], [side * 0.27, 1.38, 0.46]], 0.024, 14, 8),
        tube([[side * 0.31, 0.68, 0.26], [side * 0.33, 0.7, -0.05], [side * 0.32, 0.68, -0.36]], 0.024, 12, 8),
        tube([[side * 0.31, 0.68, -0.32], [side * 0.3, 0.55, -0.31], [side * 0.29, 0.44, -0.3]], 0.02, 6, 8),
      ]),
      ...[-0.18, -0.09, 0, 0.09, 0.18].map((x) => tube([[x, 0.46, 0.24], [x, 0.9, 0.33], [x, 1.32, 0.45]], 0.013, 10, 6)),
      tube([[-0.28, 1.36, 0.46], [0, 1.42, 0.48], [0.28, 1.36, 0.46]], 0.034, 12, 8),
    ]), wood("age", 0x8fa6ff)))
    const elder = new THREE.Group()
    elder.add(mesh(old.body, flesh(there.age)), mesh(old.cups, light(there.age)))
    elder.position.set(0, 0.5, 0.06)
    chair.add(elder, mesh(tube([[0.42, 0.02, -0.52], [0.42, 0.5, -0.45], [0.42, 0.83, -0.4], [0.42, 0.89, -0.33], [0.42, 0.85, -0.27]], 0.016, 24, 8), wood("age", 0xbfc8ff)))
    // The same paper plane: thrown, then kept.
    const wing = new THREE.BufferGeometry()
    wing.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.26, -0.17, 0.03, 0.16, -0.02, 0, 0.16, 0, 0, -0.26, 0.02, 0, 0.16, 0.17, 0.03, 0.16, 0, 0, -0.26, -0.02, 0, 0.16, 0, -0.07, 0.16, 0, 0, -0.26, 0, -0.07, 0.16, 0.02, 0, 0.16], 3))
    wing.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(24).fill(0), 2))
    wing.computeVertexNormals()
    const plane = mesh(wing, neon(uniforms, there.youth, { base: 0xd8d0e8, rim: 0xffffff }))
    const kept = mesh(wing, neon(uniforms, there.age, { base: 0x8c7a58, rim: 0xffe0a8 }))
    kept.position.set(0, 0.62, -0.2)
    kept.rotation.set(0.1, 0.7, 0)
    chair.add(kept)
    for (const [vision, ...objects] of [["youth", frame, sway, plane], ["age", chair]] as const) {
      const group = own(vision, ...objects)
      group.position.set(1.85, 0, -1.05)
      // Seen from the side, looking at the one who listens.
      group.rotation.y = 1.25
    }
    this.moves.push((time) => {
      const rock = Math.sin((time - 88.6) * 2.72)
      sway.rotation.x = rock * 0.62
      chair.rotation.x = rock * 0.13
      const lap = (time - 88.4) * 1.5
      plane.position.set(Math.sin(lap) * 1.5, 1.7 + Math.sin(lap * 1.7) * 0.35, Math.cos(lap) * 1.3)
      plane.rotation.set(Math.cos(lap * 1.7) * -0.3, lap + Math.PI / 2 + Math.PI, 0.5)
    })

    // The heart attack, out of joy.
    const shape = new THREE.Shape(Array.from({ length: 60 }, (_, i) => new THREE.Vector2(...(heartAt((i / 60) * Math.PI * 2, 0.062).slice(0, 2) as [number, number]))))
    const flesh3d = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.34, bevelSize: 0.2, bevelOffset: -0.2, bevelSegments: 12, curveSegments: 40 }).translate(0, 0.1, -0.11)
    const strain = { value: 0 }
    const heart = mesh(flesh3d, neon(uniforms, there.heart, {
      base: 0x7a0c26, rim: 0xff6f96, extra: { uStrain: strain }, head: "uniform float uStrain;",
      paint: "float vein = smoothstep(0.05, 0.0, abs(soft31(vP * 3.4) - 0.5)); color += vec3(0.75, 0.05, 0.16) * vein * 0.4 + vec3(1.0, 0.12, 0.3) * uStrain * 0.5; float split = smoothstep(0.03, 0.0, abs(soft31(vP * 5.0 + 3.0) - 0.5)); color += vec3(2.2, 1.6, 0.9) * split * smoothstep(0.55, 1.0, uStrain);",
    }))
    heart.position.set(0, 3.7, -6.4)
    own("heart", heart)
    const BEATS = [94.35, 94.72, 95.02, 95.26, 95.45, 95.6, 95.72, 95.81]
    this.moves.push((time) => {
      const beat = BEATS.reduce((sum, moment) => sum + (time > moment ? Math.exp(-(time - moment) * 9) : 0), 0)
      strain.value = Math.min(1, THREE.MathUtils.smoothstep(time, 94.4, 95.86))
      heart.scale.setScalar(1.25 + beat * 0.2 + strain.value * 0.4)
      heart.rotation.y = Math.sin(time * 1.4) * 0.25
    })
    const line = mesh(new THREE.PlaneGeometry(26, 5), glow(uniforms, there.trace, { uSong: this.song }, FLAT, `uniform float uTime, uThere, uShow, uSong; varying vec2 vUv; varying vec3 vP;
float spike(float t) { return exp(-pow((t - 0.05) * 42.0, 2.0)) * 1.9 - exp(-pow((t - 0.1) * 34.0, 2.0)) * 0.9 + exp(-pow((t - 0.26) * 13.0, 2.0)) * 0.34; }
float trace(float t) { float y = 0.0; ${BEATS.map((moment) => `y += spike(t - ${moment.toFixed(2)}) * step(${moment.toFixed(2)}, t);`).join(" ")} y += spike(t - 97.3) * step(97.3, t) * 0.8; return y; }
void main() { float t = uSong - (13.0 - vP.x) * 0.115 + 0.0; float y = trace(t); float slope = (trace(t + 0.004) - y) / 0.035; float d = abs(vP.y - y) / sqrt(1.0 + slope * slope); float head = exp(-(13.0 - vP.x) * 0.1);
  gl_FragColor = vec4(vec3(0.3, 1.0, 0.55) * (smoothstep(0.05, 0.015, d) * 1.2 + exp(-d * 9.0) * 0.3) * uThere * head * uShow, 1.0); }`))
    line.position.set(0, 3.55, -7.4)
    own("trace", line)
    const shower = { value: 0 }
    const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.075), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uSince: shower }, side: THREE.DoubleSide,
      vertexShader: `uniform float uSince; varying vec3 vTint; varying float vShade; ${HASH}
void main() { float i = float(gl_InstanceID); float t = uSince; vec3 way = normalize(vec3(hash(i) - 0.5, hash(i + 1.0) - 0.28, hash(i + 2.0) - 0.32)); float force = 3.5 + hash(i + 3.0) * 8.0; vec3 p = position;
  float a = t * (3.0 + hash(i + 4.0) * 6.0) + i, b = t * (2.0 + hash(i + 5.0) * 7.0) + i * 2.0; p.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xy; p.yz = mat2(cos(b), -sin(b), sin(b), cos(b)) * p.yz; vShade = 0.45 + 0.55 * abs(cos(b));
  vec3 c = vec3(0.0, 3.7, -6.4) + way * force * (1.0 - exp(-t * 1.5)) / 1.5 * 1.7; c.y -= t * t * 0.42 + t * 0.15; c.x += sin(t * 2.0 + i) * 0.16; vTint = hash(i + 6.0) < 0.34 ? vec3(1.0, 0.25, 0.5) : hash(i + 7.0) < 0.4 ? vec3(0.35, 1.0, 0.6) : hash(i + 8.0) < 0.5 ? vec3(1.0, 0.75, 0.25) : vec3(0.4, 0.6, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(c + p * smoothstep(0.0, 0.1, t), 1.0); }`,
      fragmentShader: "uniform float uShow; varying vec3 vTint; varying float vShade; void main() { gl_FragColor = vec4(vTint * vShade * uShow, 1.0); }",
    }), 420)
    confetti.frustumCulled = false
    this.group.add(confetti)
    this.moves.push((time) => {
      shower.value = Math.max(0, time - 95.86)
      confetti.visible = time > 95.86 && time < 102
    })
  }

  private readonly song = { value: 0 }

  /** Everything that shows up at some point. */
  get cast(): readonly THREE.Object3D[] {
    return this.group.children
  }

  update(time: number, clock: number): void {
    this.song.value = time
    for (const [vision, there] of Object.entries(this.there)) there.value = visionAt(vision as Vision, time)
    for (const { vision, object } of this.parts) object.visible = this.there[vision].value > 0.002
    for (const move of this.moves) move(time, clock)
  }
}

function at2<T extends THREE.Object3D>(object: T, place: Vec): T {
  object.position.set(...place)
  return object
}
