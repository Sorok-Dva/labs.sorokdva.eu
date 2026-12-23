import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { lerp, TAU } from "../../../shared/math.ts"
import { createRandom } from "../../../shared/random.ts"
import { NOISE } from "./glsl.ts"
import { type MapName, readMap } from "./maps.ts"

/** All of them are one unit in radius, and seen by an eye at the origin. */
const glow = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const

const VERTEX = /* glsl */ `
varying vec2 vUv; varying vec3 vOut; varying vec3 vToEye; varying vec3 vPlace; varying vec3 vSeen; varying mat3 vTurn;
void main() {
  vUv = uv; vPlace = position; vTurn = mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz));
  vOut = vTurn * normal;
  vec4 at = modelMatrix * vec4(position, 1.0); vSeen = at.xyz; vToEye = normalize(cameraPosition - at.xyz);
  gl_Position = projectionMatrix * viewMatrix * at;
}`

const PLANET = /* glsl */ `
uniform sampler2D ground; uniform sampler2D heights; uniform sampler2D ring; uniform vec3 sun; uniform vec3 tint; uniform vec4 air; uniform vec4 matter; uniform vec2 rings;
varying vec2 vUv; varying vec3 vOut; varying vec3 vToEye; varying vec3 vPlace; varying mat3 vTurn;
${NOISE}
void main() {
  vec3 local = normalize(vPlace); vec3 n = normalize(vOut); vec3 eye = normalize(vToEye);
  vec3 color = texture2D(ground, vUv).rgb * tint;
  // Relief, then grit too small for the pictures.
  if (matter.x > 0.0) {
    vec2 e = vec2(1.0 / 1024.0, 1.0 / 512.0);
    float dx = texture2D(heights, vUv + vec2(e.x, 0)).r - texture2D(heights, vUv - vec2(e.x, 0)).r;
    float dy = texture2D(heights, vUv + vec2(0, e.y)).r - texture2D(heights, vUv - vec2(0, e.y)).r;
    vec3 east = normalize(cross(vec3(0, 1, 0), local) + 1e-5); vec3 north = cross(local, east);
    float grit = fbm3(local * 210.0) - 0.45; float grain = fbm3(local * 90.0 + 5.0) - 0.45;
    n = normalize(n - vTurn * ((east * dx + north * dy) * matter.x + (east * grit + north * grain) * matter.y));
    color *= 1.0 + grit * matter.y * 1.6;
  }
  float day = dot(n, sun);
  float lit = mix(max(0.0, day), smoothstep(-0.12, 1.0, day), matter.z);
  // The rings throw their shadow on the clouds.
  if (rings.y > 0.0) {
    vec3 beam = transpose(vTurn) * sun; float t = -local.y / (abs(beam.y) < 1e-3 ? 1e-3 : beam.y);
    float r = length((local + beam * t).xz);
    if (t > 0.0 && r > rings.x && r < rings.y) lit *= 1.0 - texture2D(ring, vec2((r - rings.x) / (rings.y - rings.x), 0.5)).a * 0.85;
  }
  float facing = max(0.0, dot(normalize(vOut), eye));
  color *= lit * matter.w * mix(1.0, 0.5 + 0.5 * pow(facing, 0.5), matter.z) + 0.004;
  color += air.rgb * air.a * pow(1.0 - facing, 3.2) * smoothstep(-0.25, 0.5, dot(normalize(vOut), sun));
  gl_FragColor = vec4(color, 1.0);
}`

export interface Look {
  map?: MapName
  heights?: MapName
  tint?: string
  /** Colour of the edge, then how much of it there is. */
  air?: [color: string, level: number]
  relief?: number
  grit?: number
  /** 1 for clouds, that light goes into. */
  softness?: number
  level?: number
  rings?: [from: number, to: number]
}

const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
blank.needsUpdate = true

/** Light comes from the same place for all of them. */
export const sunlight = { value: new THREE.Vector3(1, 0, 0) }

function planetMaterial({ map, heights, tint = "#ffffff", air = ["#000000", 0], relief = 0, grit = 0, softness = 0, level = 2.4, rings = [0, 0] }: Look): THREE.ShaderMaterial {
  const [edge, much] = [new THREE.Color(air[0]), air[1]]
  return new THREE.ShaderMaterial({
    uniforms: {
      ground: { value: map ? readMap(map) : blank }, heights: { value: heights ? readMap(heights) : blank }, ring: { value: rings[1] ? readMap("saturnRing") : blank }, sun: sunlight, tint: { value: new THREE.Color(tint) },
      air: { value: new THREE.Vector4(edge.r, edge.g, edge.b, much) }, matter: { value: new THREE.Vector4(relief, grit, softness, level) }, rings: { value: new THREE.Vector2(...rings) },
    },
    vertexShader: VERTEX,
    fragmentShader: PLANET,
  })
}

export function createPlanet(look: Look, detail: number, tilt = 0, turn = 0): THREE.Group {
  const group = new THREE.Group()
  const columns = detail < 1 ? 96 : 192
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, columns, columns / 2), planetMaterial(look))
  ball.rotation.y = turn
  const axis = new THREE.Group()
  axis.rotation.set(tilt * 0.6, 0, -tilt)
  axis.add(ball)
  group.add(axis)
  group.userData = { ball, axis }
  return group
}

const RINGS = /* glsl */ `
uniform sampler2D ring; uniform vec3 sun; uniform vec2 rings; uniform vec3 middle; varying vec3 vPlace; varying vec3 vSeen; varying mat3 vTurn;
${NOISE}
void main() {
  float r = length(vPlace.xz); float at = (r - rings.x) / (rings.y - rings.x);
  if (at < 0.0 || at > 1.0) discard;
  vec4 ice = texture2D(ring, vec2(at, 0.5));
  float fine = 0.86 + 0.28 * noise(vec3(r * 260.0, 1.0, 1.0)) * (1.0 - smoothstep(0.001, 0.006, fwidth(r)));
  vec3 up = vTurn * vec3(0.0, 1.0, 0.0); vec3 eye = normalize(-vSeen);
  // Lit from one side and seen from the other, they only let some of the light through.
  float same = step(0.0, dot(up, sun) * dot(up, eye));
  vec3 beam = transpose(vTurn) * sun; float b = dot(vPlace, beam); float c = dot(vPlace, vPlace) - 1.0;
  float shadow = b < 0.0 ? smoothstep(-0.03, 0.03, c - b * b) : 1.0;
  gl_FragColor = vec4(ice.rgb * fine * mix(0.45, 1.5, same) * (0.25 + 1.1 * abs(dot(up, sun)) + 0.35) * mix(0.02, 1.0, shadow), ice.a);
}`

export function createSaturn(detail: number): THREE.Group {
  const rings: [number, number] = [1.239, 2.41]
  const group = createPlanet({ map: "saturn", air: ["#ffe2b0", 0.12], softness: 1, level: 1.9, rings }, detail, 0.44, 0)
  const { axis, ball } = group.userData as { axis: THREE.Group; ball: THREE.Mesh }
  ball.scale.y = 0.902
  const disc = new THREE.Mesh(
    new THREE.RingGeometry(rings[0], rings[1], 256, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ uniforms: { ring: { value: readMap("saturnRing") }, sun: sunlight, rings: { value: new THREE.Vector2(...rings) } }, vertexShader: VERTEX, fragmentShader: RINGS, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  )
  disc.renderOrder = 2
  axis.add(disc)
  return group
}

/** Uranus lies on its side, and so do its rings: thin and dark. */
export function createUranus(detail: number): THREE.Group {
  const group = createPlanet({ tint: "#93d3dc", air: ["#c4f4ff", 0.3], softness: 1, level: 1.5 }, detail, 1.32)
  const { axis } = group.userData as { axis: THREE.Group }
  const wires = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.04, 256, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      ...glow, side: THREE.DoubleSide, vertexShader: "varying vec3 vPlace; void main() { vPlace = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec3 vPlace; float wire(float r, float at) { float w = max(fwidth(r), 0.003); return smoothstep(w, 0.0, abs(r - at)) * 0.003 / w; } void main() { float r = length(vPlace.xz); float a = wire(r, 1.64) + wire(r, 1.75) + wire(r, 1.79) + wire(r, 1.87) + wire(r, 2.0) * 2.6; gl_FragColor = vec4(vec3(0.55, 0.62, 0.68) * a, 1.0); }",
    }),
  )
  axis.add(wires)
  return group
}

const ROCK = /* glsl */ `
uniform vec3 sun; uniform vec3 tint; uniform float seed; varying vec3 vOut; varying vec3 vToEye; varying vec3 vPlace; varying mat3 vTurn;
${NOISE}
float land(vec3 p) {
  float h = fbm(p * 3.1 + seed) * 0.5 + fbm3(p * 17.0 + seed) * 0.16;
  // Craters, large and small.
  for (int i = 0; i < 3; i++) { float s = 2.6 * pow(2.3, float(i)); float d = cells(p * s + seed * 3.0 + float(i) * 9.0).x; h += (smoothstep(0.16, 0.42, d) - smoothstep(0.62, 0.40, d) * 0.12) * 0.30 / s; }
  return h;
}
void main() {
  vec3 p = vPlace; float e = 0.004; float h = land(p);
  vec3 slope = vec3(land(p + vec3(e, 0, 0)) - h, land(p + vec3(0, e, 0)) - h, land(p + vec3(0, 0, e)) - h) / e;
  vec3 n = normalize(normalize(vOut) - vTurn * slope * 0.55);
  float tone = 0.55 + fbm3(p * 5.0 + seed + 20.0) * 0.8;
  vec3 color = tint * tone * (max(0.0, dot(n, sun)) * 2.3 + 0.006);
  gl_FragColor = vec4(color, 1.0);
}`

function rockGeometry(seed: number, detail: number, round: number): THREE.BufferGeometry {
  const random = createRandom(seed)
  const geometry = new THREE.IcosahedronGeometry(1, detail < 1 ? 10 : 20)
  const lumps = Array.from({ length: 9 }, () => ({ way: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), size: (random() - 0.35) * 0.55 * (1 - round), wide: 1.6 + random() * 5 }))
  const stretch = new THREE.Vector3(1, lerp(0.62 + random() * 0.3, 0.96, round), lerp(0.55 + random() * 0.35, 0.99, round))
  const at = geometry.getAttribute("position")
  const point = new THREE.Vector3()
  for (let i = 0; i < at.count; i++) {
    point.fromBufferAttribute(at, i)
    let far = 1
    for (const { way, size, wide } of lumps) far += size * Math.exp((point.dot(way) - 1) * wide)
    point.multiplyScalar(far).multiply(stretch)
    at.setXYZ(i, point.x, point.y, point.z)
  }
  // Corners are not shared: their normals come from the shape, not from the faces.
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute("normal")
  const sums = new Map<number, THREE.Vector3>()
  const key = (i: number) => (Math.round((at.getX(i) + 4) * 1e4) * 1e5 + Math.round((at.getY(i) + 4) * 1e4)) * 1e5 + Math.round((at.getZ(i) + 4) * 1e4)
  for (let i = 0; i < at.count; i++) {
    const name = key(i)
    const sum = sums.get(name) ?? new THREE.Vector3()
    sums.set(name, sum.add(point.fromBufferAttribute(normals, i)))
  }
  for (let i = 0; i < at.count; i++) {
    point.copy(sums.get(key(i))!).normalize()
    normals.setXYZ(i, point.x, point.y, point.z)
  }
  return geometry
}

const rockMaterial = (tint: string, seed: number): THREE.ShaderMaterial => new THREE.ShaderMaterial({ uniforms: { sun: sunlight, tint: { value: new THREE.Color(tint) }, seed: { value: seed } }, vertexShader: VERTEX, fragmentShader: ROCK })

/** The rocks of a belt, around the largest one. They are far closer together than in reality, where nobody would see two of them at once. */
export interface Swarm {
  group: THREE.Group
  /** Each one, with its place around the first, in closest distances: ahead, up, and to the left. */
  rocks: { mesh: THREE.Object3D; place: THREE.Vector3; size: number; spin: number }[]
}

export function createSwarm(kind: "asteroids" | "kuiper", detail: number): Swarm {
  const group = new THREE.Group()
  const random = createRandom(kind === "kuiper" ? 44 : 27)
  const isIcy = kind === "kuiper"
  const shapes = [3, 8, 14, 21].map((seed) => rockGeometry(seed, 0.5, 0.1))
  const skins = (isIcy ? ["#9a5a40", "#7c8794", "#a97a5c"] : ["#8a7f74", "#6f675f", "#9a8468"]).map((tint, i) => rockMaterial(tint, i * 3.7))
  const main = isIcy ? createArrokoth() : new THREE.Mesh(rockGeometry(5, detail, 0.94), rockMaterial("#7d7873", 1.3))
  const rocks: Swarm["rocks"] = [{ mesh: main, place: new THREE.Vector3(0, 0, 0), size: 1, spin: 0.02 }]
  const count = detail < 1 ? 26 : 54
  for (let i = 0; i < count; i++) {
    const [angle, far] = [random() * TAU, 0.75 + random() ** 1.6 * 7]
    // Around the way, never across it.
    const place = new THREE.Vector3(-3 + random() * 20, Math.sin(angle) * far * 0.6, Math.cos(angle) * far - 1)
    if (place.length() < 0.8) continue
    rocks.push({ mesh: new THREE.Mesh(shapes[i % 4], skins[i % 3]), place, size: 0.02 + random() ** 3 * 0.34, spin: (random() - 0.5) * 0.4 })
  }
  for (const { mesh } of rocks) {
    mesh.rotation.set(random() * 6, random() * 6, random() * 6)
    group.add(mesh)
  }
  return { group, rocks }
}

/** Two flat balls that touched each other very gently, long ago. */
function createArrokoth(): THREE.Object3D {
  const lobes = [
    { at: -0.42, wide: 0.6, thick: 0.36, seed: 31 },
    { at: 0.5, wide: 0.43, thick: 0.33, seed: 37 },
  ].map(({ at, wide, thick, seed }) => rockGeometry(seed, 1, 0.9).scale(wide, thick, wide * 0.92).translate(at, 0, 0))
  return new THREE.Mesh(mergeGeometries(lobes), rockMaterial("#a8583a", 6.1))
}

const SUN_FRAGMENT = /* glsl */ `
uniform float time; uniform vec3 tint; varying vec3 vOut; varying vec3 vToEye; varying vec3 vPlace;
${NOISE}
void main() {
  vec3 p = normalize(vPlace);
  float face = max(0.0, dot(normalize(vOut), normalize(vToEye)));
  vec3 flow = vec3(fbm3(p * 4.0 + time * 0.05), fbm3(p * 4.0 + 7.0 - time * 0.04), fbm3(p * 4.0 + 13.0));
  float cellsAt = cells(p * 26.0 + flow * 2.5 + time * 0.08).x;
  float grain = 1.0 - smoothstep(0.0, 0.85, cellsAt);
  float fire = fbm(p * 7.0 + flow * 3.2 + vec3(0.0, time * 0.07, 0.0));
  float lively = smoothstep(0.55, 0.85, fbm3(p * 3.2 + flow * 0.8 + 20.0));
  float spot = smoothstep(0.71, 0.80, fbm3(p * 4.4 + 31.0 + flow * 0.25)) * smoothstep(0.62, 0.3, abs(p.y));
  float heat = 0.30 + grain * 0.28 + fire * 0.75 + lively * 0.55 - spot * 1.2;
  heat *= mix(0.42, 1.0, pow(face, 0.55));
  vec3 color = mix(vec3(0.42, 0.035, 0.004), vec3(1.0, 0.26, 0.03), smoothstep(0.12, 0.55, heat));
  color = mix(color, vec3(1.0, 0.66, 0.20), smoothstep(0.62, 1.1, heat));
  color = mix(color, vec3(1.0, 0.93, 0.72), smoothstep(1.05, 1.5, heat));
  color *= 0.35 + heat * 1.35;
  color += vec3(1.0, 0.36, 0.07) * pow(1.0 - face, 2.6) * 1.9;
  gl_FragColor = vec4(color * tint, 1.0);
}`
const CORONA_FRAGMENT = /* glsl */ `
uniform float time; uniform float inner; uniform vec3 tint; varying vec2 vAt;
${NOISE}
void main() {
  float d = length(vAt); vec2 way = vAt / max(d, 1e-4);
  float out_ = (d - inner) / (1.0 - inner);
  float rays = fbm3(vec3(way * 3.2, time * 0.03)) * 0.6 + fbm3(vec3(way * 9.0, d * 1.5 - time * 0.06)) * 0.4;
  float streamers = pow(rays, 1.6) * 2.2;
  float level = exp(-max(0.0, out_) * mix(12.0, 4.2, clamp(streamers, 0.0, 1.0))) * smoothstep(1.0, 0.45, d);
  level *= smoothstep(inner * 0.94, inner * 1.01, d);
  vec3 color = mix(vec3(1.0, 0.30, 0.06), vec3(1.0, 0.72, 0.36), level) * level * (0.55 + streamers * 0.75);
  gl_FragColor = vec4(color * tint * 1.15, 1.0);
}`

/** A star, one unit in radius, its light all around it. A small red one is darker, and full of storms. */
export function createStar(tint: string, detail: number): { group: THREE.Group; update: (time: number) => void } {
  const group = new THREE.Group()
  const [radius, inner] = [1, 0.3]
  const uniforms = { time: { value: 0 }, inner: { value: inner }, tint: { value: new THREE.Color(tint) } }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: SUN_FRAGMENT }))
  const corona = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      ...glow,
      uniforms,
      vertexShader: `varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; vec4 at = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); at.xy += position.xy * length(modelViewMatrix[0].xyz) * ${(radius / inner).toFixed(4)}; gl_Position = projectionMatrix * at; }`,
      fragmentShader: CORONA_FRAGMENT,
    }),
  )
  corona.renderOrder = 5
  corona.frustumCulled = false
  group.add(ball, corona)
  // Loops of fire, held by magnetism.
  for (let i = 0; i < (detail < 1 ? 5 : 11); i++) {
    const [turn, tilt, size] = [i * 2.4, Math.sin(i * 5.1) * 0.7, 0.1 + ((i * 37) % 10) * 0.014]
    const loop = new THREE.Mesh(
      new THREE.TorusGeometry(size, 0.011, 8, 60, Math.PI * 1.05),
      new THREE.ShaderMaterial({
        ...glow, uniforms,
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform float time; uniform vec3 tint; varying vec2 vUv; ${NOISE} void main() { float a = 0.35 + 0.9 * noise(vec3(vUv.x * 14.0 - time * 1.4, vUv.y * 3.0, ${i.toFixed(1)})); gl_FragColor = vec4(vec3(1.0, 0.34, 0.08) * tint * a * 1.3, 1.0); }`,
      }),
    )
    loop.position.setFromSphericalCoords(0.985, Math.PI / 2 - tilt, turn)
    loop.lookAt(loop.position.clone().multiplyScalar(2))
    loop.rotateX(-Math.PI / 2)
    loop.rotateY(i * 1.3)
    loop.renderOrder = 6
    ball.add(loop)
  }
  return {
    group,
    update: (time) => {
      uniforms.time.value = time
      ball.rotation.y = time * 0.02
    },
  }
}

/** Voyager 1, in metres. Its record is on this side. */
export function createVoyager(): THREE.Group {
  const probe = new THREE.Group()
  const white = new THREE.MeshStandardMaterial({ color: "#e9e6df", roughness: 0.6, side: THREE.DoubleSide })
  const dark = new THREE.MeshStandardMaterial({ color: "#2b2a2c", roughness: 0.55, metalness: 0.3 })
  const steel = new THREE.MeshStandardMaterial({ color: "#a9adb3", roughness: 0.4, metalness: 0.45 })
  const gold = new THREE.MeshStandardMaterial({ color: "#e8b04a", roughness: 0.3, metalness: 0.55, emissive: "#7a4a0c", emissiveIntensity: 0.35 })
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const part = new THREE.Mesh(geometry, material)
    part.position.set(x, y, z)
    probe.add(part)
    return part
  }
  const bar = (from: THREE.Vector3, to: THREE.Vector3, wide: number, material: THREE.Material) => {
    const way = to.clone().sub(from)
    const part = add(new THREE.CylinderGeometry(wide, wide, way.length(), 6), material, ...from.clone().add(to).multiplyScalar(0.5).toArray())
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  // The dish, turned towards the Earth, then the body with its ten sides.
  add(new THREE.LatheGeometry(Array.from({ length: 24 }, (_, i) => new THREE.Vector2(0.18 + (i / 23) * 1.65, ((0.18 + (i / 23) * 1.65) ** 2) / 4.6)), 72), white, 0, 0.42)
  add(new THREE.CylinderGeometry(0.16, 0.3, 0.34, 24), white, 0, 1.36)
  for (let i = 0; i < 3; i++) bar(v(Math.cos(i * 2.094) * 1.1, 0.7, Math.sin(i * 2.094) * 1.1), v(Math.cos(i * 2.094) * 0.16, 1.4, Math.sin(i * 2.094) * 0.16), 0.018, white)
  add(new THREE.CylinderGeometry(0.92, 0.92, 0.47, 10), dark)
  for (let i = 0; i < 10; i++) {
    const angle = ((i + 0.5) / 10) * TAU
    add(new THREE.BoxGeometry(0.46, 0.36, 0.03), i % 3 ? steel : white, Math.sin(angle) * 0.885, 0, Math.cos(angle) * 0.885).rotation.y = angle
  }
  add(new THREE.SphereGeometry(0.36, 24, 16), steel, 0, -0.3)
  for (const radius of [0.152, 0.06]) add(new THREE.CylinderGeometry(radius, radius, 0.02 + (0.16 - radius) * 0.1, 48).rotateX(Math.PI / 2).rotateY(0.314), gold, Math.sin(0.314) * 0.92, 0, Math.cos(0.314) * 0.92)
  // Arms: cameras on one side, atomic batteries on the other, then thirteen metres of wire for the magnetometers.
  for (const y of [-0.12, 0.12]) for (const z of [-0.12, 0.12]) bar(v(0.8, y, z), v(2.9, y * 0.4, z * 0.4), 0.016, steel)
  add(new THREE.BoxGeometry(0.42, 0.5, 0.42), dark, 2.55, 0.2)
  add(new THREE.CylinderGeometry(0.13, 0.13, 0.95, 20).rotateZ(Math.PI / 2), white, 3.05, 0.36, 0.12)
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.6, 20).rotateZ(Math.PI / 2), white, 3.0, 0.02, -0.12)
  for (const z of [-0.1, 0.1]) bar(v(-0.8, 0, z), v(-3.4, -0.1, z), 0.018, steel)
  for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 12).rotateZ(Math.PI / 2), dark, -1.95 - i * 0.58, -0.05)
  const turns = 60
  for (let k = 0; k < 3; k++) {
    const path = new THREE.CatmullRomCurve3(Array.from({ length: turns }, (_, i) => v(-0.4 - (i / turns) * 4.2, -0.3 - (i / turns) * 2.4, 0.5 + (i / turns) * 11.8).add(v(Math.cos((k / 3) * TAU + i * 0.5) * 0.12, Math.sin((k / 3) * TAU + i * 0.5) * 0.12, 0))))
    add(new THREE.TubeGeometry(path, 400, 0.008, 4), steel)
  }
  bar(v(0.3, -0.25, -0.8), v(5.2, -2.6, -8.4), 0.012, steel)
  bar(v(-0.3, -0.25, -0.8), v(-6.6, -2.6, -7.2), 0.012, steel)
  probe.rotation.set(-0.9, 0.35, 0.5)
  const group = new THREE.Group()
  group.add(probe)
  return group
}
