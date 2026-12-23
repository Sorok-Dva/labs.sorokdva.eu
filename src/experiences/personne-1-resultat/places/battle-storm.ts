import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { createRandom } from "../../../shared/random.ts"
import { LAMPS } from "./battle-looks.ts"
import { stormAt } from "./round.ts"

/** When lightning strikes: each time he says "thunder", then on a beat now and then. Never close enough to flicker. */
const STRIKES = [17.18, 20.44, 23.31, 27.42, 30.71, 34.0, 37.29, 40.9, 165.14, 168.5, 171.79, 175.08, 178.37, 181.66, 185.65, 189.47, 193.17]
/** How long a strike can be seen, in seconds. */
const LASTING = 0.9
/** Where it falls, across and along the room, and which shape it takes. */
const PLACES: [x: number, z: number, shape: number][] = [[-2.6, -9.6, 0], [3.4, -9.9, 1], [-5.2, -8.8, 2], [1.2, -10, 0], [5.4, -8.6, 2], [-1.1, -9.8, 1]]
const [ROOF, BOLTS] = [5.95, 3]

/** The last strike before a moment, and how bright it still is. */
export function strikeAt(time: number): { index: number; light: number } {
  const index = STRIKES.findLastIndex((at) => at <= time)
  const since = time - (STRIKES[index] ?? -Infinity)
  if (index < 0 || since > LASTING) return { index: -1, light: 0 }
  // It comes back once, weaker, as lightning does.
  return { index, light: Math.min(1, Math.exp(-since * 9) + (since > 0.13 ? 0.5 * Math.exp(-(since - 0.13) * 6) : 0)) }
}

const vec = (values: readonly number[]): string => `vec3(${values.map((value) => value.toFixed(3)).join(", ")})`
/** The colour that a drop takes from the lamps, from the boxes above the ring, and from the lightning. */
const TINT = `
vec3 tinted(vec3 at, vec3 eye) {
  vec3 color = vec3(0.10, 0.135, 0.2);
  vec3 way = normalize(at - eye);
  vec3 toAmber = ${vec(LAMPS.amber)} - at, toGreen = ${vec(LAMPS.green)} - at;
  // Drops shine most when the lamp is behind them.
  color += vec3(1.0, 0.42, 0.1) * (0.5 / (1.0 + dot(toAmber, toAmber) * 0.09) + 0.9 * pow(max(0.0, dot(way, normalize(toAmber))), 14.0));
  color += vec3(0.05, 0.75, 0.58) * (0.4 / (1.0 + dot(toGreen, toGreen) * 0.09) + 0.8 * pow(max(0.0, dot(way, normalize(toGreen))), 14.0));
  color += vec3(0.85, 0.9, 1.0) * 0.5 * smoothstep(2.4, 0.2, length(at.xz - vec2(0.0, -0.9))) * smoothstep(3.6, 1.2, at.y);
  return color + vec3(0.75, 0.88, 1.25) * uBolt * 2.6;
}`

const BOX = [10, 7, 10] as const

/** A path that breaks again and again, from the clouds to the ground, with a few arms that lead nowhere. */
function createBolt(seed: number): THREE.BufferGeometry {
  const random = createRandom(seed)
  const parts: THREE.BufferGeometry[] = []
  const grow = (from: THREE.Vector3, to: THREE.Vector3, width: number, depth: number): void => {
    let path = [from, to]
    for (let step = 0, swing = from.distanceTo(to) * 0.16; step < 5; step++, swing *= 0.56)
      path = path.flatMap((point, i) => (i ? [path[i - 1].clone().lerp(point, 0.35 + random() * 0.3).add(new THREE.Vector3((random() - 0.5) * 2 * swing, (random() - 0.5) * swing * 0.5, (random() - 0.5) * swing)), point] : [point]))
    path.slice(1).forEach((point, i) => {
      const way = point.clone().sub(path[i])
      const thick = width * (1 - (i / path.length) * 0.55)
      const piece = new THREE.CylinderGeometry(thick * 0.96, thick, way.length() * 1.04, 5, 1, true)
      piece.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())).translate(...path[i].clone().lerp(point, 0.5).toArray())
      // How far down the bolt this is: it lights up from the top.
      piece.setAttribute("aAlong", new THREE.BufferAttribute(new Float32Array(piece.getAttribute("position").count).fill(1 - point.y / ROOF), 1))
      parts.push(piece)
    })
    if (depth > 1) return
    for (let arm = 0; arm < (depth ? 1 : 5); arm++) {
      const start = path[Math.floor((0.12 + random() * 0.6) * path.length)]
      const reach = (depth ? 0.7 : 1.7) * (0.6 + random() * 0.8)
      grow(start, start.clone().add(new THREE.Vector3((random() < 0.5 ? -1 : 1) * reach * (0.5 + random() * 0.5), -reach * (0.5 + random() * 0.7), (random() - 0.5) * reach * 0.6)), width * 0.42, depth + 1)
    }
  }
  grow(new THREE.Vector3((random() - 0.5) * 1.5, ROOF + 0.3, 0), new THREE.Vector3((random() - 0.5) * 1.2, 0.6, 0), 0.03, 0)
  return mergeGeometries(parts)!
}

/**
 * The storm that he says he has inside. It rains in the hall, clouds gather under the roof, and lightning falls behind
 * the stage. Everything depends on the time of the song, so that the same words always bring the same strike.
 */
export class Squall {
  readonly group = new THREE.Group()
  private readonly uniforms = { uTime: { value: 0 }, uShow: { value: 0 }, uStorm: { value: 0 }, uBolt: { value: 0 }, uWind: { value: new THREE.Vector3(0, -9, 0) }, uStrike: { value: new THREE.Vector3() }, uSince: { value: 0 } }
  private readonly bolts: THREE.Mesh[]
  private readonly clouds: THREE.Mesh
  private readonly isCalm: boolean

  constructor(drops: number, isCalm: boolean) {
    this.isCalm = isCalm
    const material = (vertexShader: string, fragmentShader: string, options: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader, fragmentShader, ...options })
    const random = createRandom(146)

    // Rain: a box full of drops goes wherever the camera goes. Those that leave on one side come back on the other.
    const strip = new THREE.InstancedBufferGeometry()
    strip.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3))
    strip.setIndex([0, 1, 2, 0, 2, 3])
    strip.setAttribute("aSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: drops * 4 }, random), 4))
    strip.instanceCount = drops
    const rain = new THREE.Mesh(strip, material(`
attribute vec4 aSeed; uniform float uTime, uStorm, uBolt; uniform vec3 uWind; varying vec2 vAcross; varying vec3 vColor;
${TINT}
void main() {
  vec3 box = ${vec(BOX)}, fall = uWind * (0.8 + aSeed.w * 0.45);
  vec3 at = mod(aSeed.xyz * box + fall * uTime - cameraPosition + box * 0.5, box) - box * 0.5 + cameraPosition;
  vec3 view = at - cameraPosition; float far = length(view);
  vec3 along = normalize(fall), across = normalize(cross(along, view));
  float size = 0.0009 + 0.0013 * far;
  vec3 p = at + across * position.x * size - along * position.y * (0.14 + aSeed.w * 0.26);
  vAcross = position.xy;
  float shown = step(fract(aSeed.w * 7.3), uStorm) * smoothstep(0.35, 1.1, far) * smoothstep(5.0, 3.2, far) * step(0.0, p.y) * smoothstep(${ROOF.toFixed(2)}, 4.6, p.y);
  vColor = tinted(at, cameraPosition) * shown * (0.35 + 0.65 * fract(aSeed.w * 3.1));
  gl_Position = shown > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `
uniform float uShow; varying vec2 vAcross; varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor * (1.0 - vAcross.x * vAcross.x) * smoothstep(0.0, 0.25, vAcross.y) * smoothstep(1.0, 0.3, vAcross.y) * 0.62 * uShow, 1.0); }`))
    rain.renderOrder = 20

    // Splashes: rings that open on the floor of the ring, and vanish.
    const count = 220
    const puddles = new THREE.InstancedBufferGeometry()
    puddles.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3))
    puddles.setIndex([0, 2, 1, 0, 3, 2])
    puddles.setAttribute("aSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, random), 4))
    puddles.instanceCount = count
    const splashes = new THREE.Mesh(puddles, material(`
attribute vec4 aSeed; uniform float uTime, uStorm, uBolt; varying vec2 vAt; varying vec3 vColor; varying float vAge;
${TINT}
void main() {
  float turn = uTime * (1.5 + aSeed.w) + aSeed.z * 9.0, lap = floor(turn); vAge = fract(turn); vAt = position.xz;
  vec2 shift = fract(aSeed.xy + vec2(0.618, 0.414) * lap); float angle = shift.x * 6.2832;
  vec3 at = vec3(0.1, 0.012, -0.5) + vec3(cos(angle), 0.0, sin(angle)) * sqrt(shift.y) * 3.4;
  vColor = tinted(at, cameraPosition) * step(aSeed.w, uStorm);
  gl_Position = projectionMatrix * viewMatrix * vec4(at + position * (0.02 + vAge * 0.13), 1.0);
}`, `
uniform float uShow; varying vec2 vAt; varying vec3 vColor; varying float vAge;
void main() { float d = length(vAt); gl_FragColor = vec4(vColor * smoothstep(0.62, 0.86, d) * smoothstep(1.0, 0.9, d) * (1.0 - vAge) * (1.0 - vAge) * 0.9 * uShow, 1.0); }`))
    splashes.renderOrder = 19

    // Clouds: there is a roof, and it can no longer be seen. They come down along the walls, where the room would show.
    const sky = new THREE.PlaneGeometry(23.6, 29.6, 24, 30).rotateX(Math.PI / 2)
    const points = sky.getAttribute("position")
    for (let i = 0; i < points.count; i++) {
      const edge = Math.max(Math.abs(points.getX(i)) / 11.8, Math.abs(points.getZ(i)) / 14.8)
      points.setY(i, ROOF - 3.4 * THREE.MathUtils.smoothstep(edge, 0.62, 1) ** 1.6)
    }
    this.clouds = new THREE.Mesh(sky.translate(0, 0, -1.5), material(`
varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, `
uniform float uTime, uShow, uStorm, uBolt; uniform vec3 uStrike; varying vec3 vW;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft21(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y); }
float heap(vec2 p) { float sum = 0.0, part = 0.5; for (int i = 0; i < 5; i++) { sum += part * abs(soft21(p) * 2.0 - 1.0); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; part *= 0.52; } return sum; }
void main() {
  vec2 p = (vW.xz + vec2(0.0, vW.y * 0.7)) * 0.27 + vec2(uTime * 0.05, uTime * 0.021); p += 0.55 * vec2(soft21(p * 1.7 + uTime * 0.05), soft21(p * 1.7 + 9.0 - uTime * 0.04));
  float thick = heap(p), above = heap(p + vec2(0.05, 0.08));
  float relief = clamp(0.5 + (above - thick) * 3.2, 0.0, 1.0);
  vec3 color = mix(vec3(0.012, 0.016, 0.026), vec3(0.075, 0.09, 0.125), relief * smoothstep(0.1, 0.62, thick));
  float amber = length(vW.xz - vec2(${LAMPS.amber[0].toFixed(2)}, ${LAMPS.amber[2].toFixed(2)})), green = length(vW.xz - vec2(${LAMPS.green[0].toFixed(2)}, ${LAMPS.green[2].toFixed(2)}));
  color += (vec3(1.0, 0.36, 0.06) * exp(-amber * 0.42) * 0.3 + vec3(0.02, 0.6, 0.45) * exp(-green * 0.42) * 0.22) * (0.25 + relief);
  // Lightning lights them from the inside, around the place where it leaves them.
  float near = length(vW.xz - uStrike.xz); color += vec3(0.55, 0.68, 1.0) * uBolt * (2.4 * exp(-near * 0.55) + 0.16) * (0.2 + thick * 1.5);
  // Ragged at the bottom, where they hang along the walls
  float hem = smoothstep(2.6, 4.4, vW.y + (thick - 0.4) * 2.6);
  gl_FragColor = vec4(color * uShow, uStorm * smoothstep(0.0, 0.32, uStorm * 1.3 - 0.35 + thick * 0.5) * hem * 0.97);
}`, { blending: THREE.NormalBlending }))
    this.clouds.renderOrder = -3

    // Three bolts are enough: they never fall twice in the same place in a row.
    const hot = material(`
attribute float aAlong; uniform float uSince; varying float vShown; void main() { vShown = step(aAlong, uSince * 26.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * 0.004 * -(modelViewMatrix * vec4(position, 1.0)).z * 0.2, 1.0); }`, `
uniform float uBolt, uShow; varying float vShown; void main() { gl_FragColor = vec4(vec3(3.4, 4.2, 6.4) * pow(uBolt, 0.55) * vShown * uShow, 1.0); }`)
    this.bolts = Array.from({ length: BOLTS }, (_, i) => new THREE.Mesh(createBolt(17 + i * 24), hot))
    // The air around it burns too.
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(7, 9), material("varying vec2 vAt; void main() { vAt = position.xy / vec2(3.5, 4.5); vec4 centre = viewMatrix * vec4(uStrikeAt(), 1.0); gl_Position = projectionMatrix * (centre + vec4(position.xy, 0.0, 0.0)); }".replace("void main", "uniform vec3 uStrike; vec3 uStrikeAt() { return vec3(uStrike.x, 3.6, uStrike.z); } void main"), `
uniform float uBolt, uShow; varying vec2 vAt; void main() { float d = 1.0 - min(1.0, length(vAt)); gl_FragColor = vec4(vec3(0.3, 0.42, 0.8) * d * d * uBolt * 0.75 * uShow, 1.0); }`))
    halo.renderOrder = 1
    this.bolts.push(halo)

    this.group.add(this.clouds, splashes, rain, ...this.bolts)
    this.group.traverse((object) => {
      object.userData.isShadeless = true
      object.frustumCulled = false
    })
    this.group.visible = false
  }

  /** Returns how much of a storm there is, and how bright the lightning is. `isTight` when only a face can be seen. */
  update(time: number, clock: number, show: number, isTight: boolean): { storm: number; bolt: number } {
    const { uniforms } = this
    const storm = stormAt(time)
    this.group.visible = storm > 0.004 && show > 0.001
    const { index, light } = strikeAt(time)
    const bolt = this.isCalm ? 0 : light * storm
    if (!this.group.visible) return { storm, bolt }
    const [x, z, shape] = PLACES[Math.max(0, index) % PLACES.length]
    uniforms.uTime.value = clock % 3600
    uniforms.uShow.value = show
    uniforms.uStorm.value = storm
    uniforms.uBolt.value = bolt
    uniforms.uStrike.value.set(x, ROOF, z)
    uniforms.uSince.value = index < 0 ? 0 : time - STRIKES[index]
    // The direction of the rain must not depend on the clock, or every drop would jump.
    uniforms.uWind.value.set(-1.5, -9.2, 0.7)
    // Behind a face, the hall is only a blur: nothing sharp can be there.
    this.clouds.visible = !isTight
    this.bolts.forEach((mesh, i) => {
      mesh.visible = bolt > 0.02 && !isTight && (i === BOLTS || i === shape)
      if (i < BOLTS) mesh.position.set(x, 0, z)
    })
    return { storm, bolt }
  }
}
