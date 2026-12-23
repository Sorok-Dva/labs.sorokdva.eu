import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { clamp, lerp, smoothstep, TAU } from "../../../shared/math.ts"
import { NOISE } from "../world/glsl.ts"
import { loft } from "../world/things/thing.ts"
import { vec } from "./optics.ts"

/** x, y, z, then half the width and half the height of what is there. */
export type Joint = readonly [x: number, y: number, z: number, wide: number, high?: number]

/** Flesh around a line of joints. */
export function limb(joints: readonly Joint[], along = 36, around = 14): THREE.BufferGeometry {
  const line = new THREE.CatmullRomCurve3(joints.map(([x, y, z]) => vec(x, y, z)), false, "centripetal")
  const last = joints.length - 1
  return loft((u) => line.getPoint(u), (u) => {
    const at = u * last
    const i = Math.min(last - 1, Math.floor(at))
    const share = smoothstep(0, 1, at - i)
    const [a, b] = [joints[i], joints[i + 1]]
    return [lerp(a[3], b[3], share), lerp(a[4] ?? a[3], b[4] ?? b[3], share)]
  }, along, around)
}

export const together = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  // Only what the figures use, so that all of them can be put together.
  const bare = parts.map((part) => {
    const plain = part.index ? part.toNonIndexed() : part
    for (const name of Object.keys(plain.attributes)) if (name !== "position" && name !== "normal") plain.deleteAttribute(name)
    return plain
  })
  return mergeGeometries(bare)!
}

const orb = (x: number, y: number, z: number, wide: number, high = wide, long = wide): THREE.BufferGeometry => new THREE.SphereGeometry(1, 18, 12).scale(wide, high, long).translate(x, y, z)

export interface Light {
  /** Where the light comes from. */
  star: THREE.IUniform<THREE.Vector3>
  time: THREE.IUniform<number>
  /** `vec3 haze(vec3 d)`: what there is to see in a direction when nothing is there. Things far away turn into it. */
  haze: string
  /** How fast they do. */
  thick: number
  /** Changes `c` after that, knowing `d`, the way it is seen, and `far`, from how far: for what comes in between. */
  between?: string
}

interface Skin {
  color: string
  edge: string
  /** Moves `p`, before anything else. */
  move?: string
  /** Moves `at`, the place in the scene, knowing `m`, where the thing stands. */
  after?: string
  /** What both need to know. */
  knows?: string
  /** Changes `c`, the colour, knowing `vL`, the place on the thing. */
  paint?: string
  uniforms?: Record<string, THREE.IUniform>
  /** Seen in still water, upside down. */
  isMirrored?: boolean
}

/** Figures stand against the light: dark, with a bright line where it goes round them. */
export function createSkin({ star, time, haze, thick, between = "" }: Light, { color, edge, move = "", after = "", knows = "", paint = "", uniforms = {}, isMirrored = false }: Skin): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { star, time, skin: { value: new THREE.Color(color) }, edge: { value: new THREE.Color(edge) }, thick: { value: thick }, ...uniforms },
    vertexShader: `uniform float time; ${knows} varying vec3 vN; varying vec3 vP; varying vec3 vL; varying float vOwn; ${NOISE}
      void main() {
        vec3 p = position; vec3 n = normal; float own = 0.0; mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix; own = float(gl_InstanceID);
        #endif
        vOwn = own; ${move}
        vec4 at = m * vec4(p, 1.0); vN = mat3(m) * n; vL = position; ${after}
        ${isMirrored ? "at.y = -at.y; vN.y = -vN.y; at.x += sin(at.y * 9.0 + time * 1.3 + at.z) * 0.05 * smoothstep(0.0, 2.0, -at.y) + sin(at.y * 23.0 - time * 2.1) * 0.014;" : ""}
        vP = at.xyz; gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `uniform vec3 star; uniform vec3 skin; uniform vec3 edge; uniform float thick; uniform float time; varying vec3 vN; varying vec3 vP; varying vec3 vL; varying float vOwn; ${NOISE}
      ${haze}
      void main() {
        vec3 way = vP - cameraPosition; float far = length(way); vec3 d = way / far; vec3 n = normalize(vN); if (dot(n, d) > 0.0) n = -n;
        float rim = pow(1.0 - max(0.0, dot(n, -d)), 2.6); float back = 0.5 + 0.5 * dot(n, star);
        vec3 c = skin * (0.16 + max(0.0, dot(n, star)) + 0.30 * max(0.0, n.y)) + edge * rim * back * back;
        ${paint}
        c = mix(haze(${isMirrored ? "vec3(d.x, abs(d.y), d.z)" : "d"}), c, exp(-far * thick)); ${between}
        ${isMirrored ? "c = mix(c * 0.5, c, 0.5) * 0.9 * (0.08 + 0.92 * pow(1.0 - min(1.0, abs(d.y)), 5.0)) + vec3(0.006, 0.012, 0.009);" : ""}
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
}

/** A swimmer of the Cambrian, one unit long, going towards -z, and the flaps it rows with. */
export function createAnomalocaris(): { body: THREE.BufferGeometry; flap: THREE.BufferGeometry; row: (time: number, place: (index: number, matrix: THREE.Matrix4) => void, base: THREE.Matrix4, from: number) => number } {
  const parts = [limb([[0, 0, -0.42, 0.012, 0.010], [0, 0.004, -0.38, 0.062, 0.040], [0, 0.006, -0.28, 0.085, 0.048], [0, 0.004, -0.12, 0.100, 0.050], [0, 0, 0.08, 0.078, 0.040], [0, 0, 0.26, 0.045, 0.026], [0, 0.004, 0.40, 0.014, 0.012]], 44, 18)]
  for (const side of [-1, 1]) {
    // The arms in front of the mouth, curled down, with a comb of spines.
    const joints: Joint[] = [[side * 0.035, -0.012, -0.37, 0.022], [side * 0.050, -0.022, -0.46, 0.021], [side * 0.054, -0.052, -0.545, 0.018], [side * 0.046, -0.105, -0.575, 0.014], [side * 0.036, -0.150, -0.545, 0.009], [side * 0.030, -0.166, -0.510, 0.003]]
    parts.push(limb(joints, 30, 10))
    for (let i = 1; i < 5; i++) for (const lean of [0.25, 0.75]) {
      const [a, b] = [vec(joints[i][0], joints[i][1], joints[i][2]), vec(joints[i + 1]?.[0] ?? 0, joints[i + 1]?.[1] ?? 0, joints[i + 1]?.[2] ?? 0)]
      const at = a.lerp(b, lean)
      const inward = vec(0, -0.085, -0.45).sub(at).setX(0).normalize().multiplyScalar(0.045)
      parts.push(limb([[at.x, at.y, at.z, 0.006], [at.x + inward.x, at.y + inward.y, at.z + inward.z, 0.001]], 3, 5))
    }
    // Eyes on stalks, made of thousands of facets.
    parts.push(limb([[side * 0.055, 0.022, -0.335, 0.014], [side * 0.092, 0.045, -0.350, 0.011]], 5, 8), orb(side * 0.106, 0.054, -0.356, 0.027, 0.025, 0.031))
    for (const [lean, long] of [[0.45, 0.17], [0.85, 0.15], [1.25, 0.12]]) {
      const at = 0.31 + (1.25 - lean) * 0.05
      parts.push(limb([[side * 0.012, 0.008, at, 0.020, 0.003], [side * (0.012 + Math.sin(lean) * long * 0.6), 0.035, at + Math.cos(lean) * long * 0.4, 0.028, 0.003], [side * (0.012 + Math.sin(lean) * long), 0.080, at + 0.05 + Math.cos(lean) * long, 0.004, 0.002]], 8, 8))
    }
  }
  const flap = limb([[0, 0, 0, 0.034, 0.005], [0.07, 0, 0.012, 0.040, 0.0045], [0.14, 0, 0.034, 0.028, 0.003], [0.19, 0, 0.060, 0.003, 0.001]], 10, 8)
  const [turn, move, size, part] = [new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Matrix4()]
  /** A wave goes from the front to the back, over and over. */
  const row = (time: number, place: (index: number, matrix: THREE.Matrix4) => void, base: THREE.Matrix4, from: number): number => {
    let index = from
    for (const side of [-1, 1]) for (let i = 0; i < 12; i++) {
      const u = i / 11
      const beat = Math.sin(time * 4.2 - u * 5.6)
      const wide = lerp(0.080, 0.030, u ** 1.4)
      turn.setFromEuler(new THREE.Euler(0.25 * Math.cos(time * 4.2 - u * 5.6), side > 0 ? 0 : Math.PI, side * beat * 0.52, "YZX"))
      part.compose(move.set(side * wide, -0.004, lerp(-0.27, 0.30, u)), turn, size.set(lerp(1.05, 0.55, u) * (0.85 + 0.3 * Math.sin(u * 3)), 1, side * lerp(1.05, 0.7, u)))
      place(index++, part.premultiply(base))
    }
    return index
  }
  return { body: together(parts), flap, row }
}

/** A trilobite: three lobes across, a dozen rings along, one unit long, going towards -z. */
export function createTrilobite(): THREE.BufferGeometry {
  const shell = new THREE.SphereGeometry(0.5, 40, 48, 0, TAU, 0, Math.PI / 2)
  const at = shell.getAttribute("position")
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)]
    const rings = z > -0.16 && z < 0.34 ? Math.abs(Math.sin((z + 0.16) * 62)) * 0.035 : 0
    const axis = 0.055 * Math.exp(-((x / 0.11) ** 2)) * smoothstep(0.5, 0.35, Math.abs(z))
    const taper = 1 - 0.32 * smoothstep(-0.1, 0.5, z)
    at.setXYZ(i, x * 0.72 * taper, y * 0.30 + axis - rings * (y > 0.02 ? 0.55 : 0), z)
  }
  shell.computeVertexNormals()
  const parts = [shell as THREE.BufferGeometry]
  for (const side of [-1, 1]) {
    parts.push(orb(side * 0.15, 0.125, -0.24, 0.050, 0.045, 0.062), limb([[side * 0.33, 0.02, -0.20, 0.022, 0.014], [side * 0.37, 0.015, 0.05, 0.012, 0.010], [side * 0.34, 0.01, 0.34, 0.002]], 12, 6))
    parts.push(limb([[side * 0.07, 0.04, -0.48, 0.007], [side * 0.18, 0.12, -0.70, 0.004], [side * 0.32, 0.10, -0.90, 0.001]], 12, 5))
  }
  return together(parts)
}

/** A bell of jelly, with what hangs from it. One unit high. */
export function createJelly(): THREE.BufferGeometry {
  const bell = new THREE.LatheGeometry([[0, 0.42], [0.10, 0.41], [0.20, 0.37], [0.28, 0.29], [0.33, 0.18], [0.34, 0.08], [0.31, 0.03], [0.29, 0.06], [0.28, 0.16], [0.20, 0.27], [0, 0.31]].map(([x, y]) => new THREE.Vector2(x, y)), 32)
  const parts: THREE.BufferGeometry[] = [bell]
  for (let i = 0; i < 12; i++) {
    const [c, s] = [Math.cos((i / 12) * TAU), Math.sin((i / 12) * TAU)]
    const long = 0.42 + ((i * 5) % 7) * 0.05
    parts.push(limb([[c * 0.31, 0.05, s * 0.31, 0.006], [c * 0.30, -long * 0.4, s * 0.30, 0.004], [c * 0.26 + 0.03, -long, s * 0.26, 0.001]], 10, 4))
  }
  for (let i = 0; i < 4; i++) {
    const [c, s] = [Math.cos((i / 4) * TAU + 0.4), Math.sin((i / 4) * TAU + 0.4)]
    parts.push(limb([[c * 0.03, 0.30, s * 0.03, 0.030, 0.020], [c * 0.07, 0.05, s * 0.07, 0.034, 0.014], [c * 0.05, -0.18, s * 0.05, 0.022, 0.010], [c * 0.09, -0.36, s * 0.09, 0.003]], 16, 6))
  }
  return together(parts)
}

/** One of the first with a back bone: a leaf that swims. One unit long, towards -z. */
export const createMinnow = (): THREE.BufferGeometry => limb([[0, 0, -0.5, 0.012, 0.016], [0, 0, -0.38, 0.042, 0.075], [0, 0, -0.1, 0.050, 0.110], [0, 0, 0.2, 0.030, 0.080], [0, 0, 0.38, 0.010, 0.040], [0, 0, 0.5, 0.002, 0.075]], 22, 8)

/** Sponges: goblets, and fingers. One unit high. */
export function createSponges(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const goblet = new THREE.LatheGeometry([[0.05, 0], [0.035, 0.06], [0.03, 0.16], [0.045, 0.26], [0.10, 0.36], [0.17, 0.50], [0.205, 0.68], [0.195, 0.86], [0.17, 0.97], [0.175, 1], [0.15, 0.99], [0.16, 0.86], [0.165, 0.68], [0.12, 0.50], [0.05, 0.42]].map(([x, y]) => new THREE.Vector2(x, y)), 48)
  const at = goblet.getAttribute("position")
  for (let i = 0; i < at.count; i++) {
    // Fluted, with a lip that is never quite level.
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)]
    const turn = Math.atan2(z, x)
    const ribs = 1 + 0.10 * Math.cos(turn * 12) * smoothstep(0.25, 0.5, y)
    at.setXYZ(i, x * ribs + 0.06 * y * y, y + Math.sin(turn * 2 + 1) * 0.045 * y ** 4, z * ribs)
  }
  goblet.computeVertexNormals()
  const fingers = [[0, 0, 1], [0.6, 0.16, 0.8], [2.2, 0.13, 0.66], [3.7, 0.18, 0.86], [5.1, 0.12, 0.52]].map(([turn, far, high]) => limb([[0, 0, 0, 0.055], [Math.cos(turn) * far * 0.7, high * 0.4, Math.sin(turn) * far * 0.7, 0.050], [Math.cos(turn) * far * 1.2, high * 0.8, Math.sin(turn) * far * 1.2, 0.056], [Math.cos(turn) * far * 1.25, high, Math.sin(turn) * far * 1.25, 0.020]], 18, 9))
  return [together([goblet]), together(fingers)]
}

/** Four legs that carry something: how they bend, from the hip, at a point of their step. */
export function stride(step: number): { hip: number; knee: number } {
  const u = ((step % 1) + 1) % 1
  // On the ground for two thirds of the time, going back; then lifted, bent, and thrown forward.
  const swing = clamp((u - 0.66) / 0.34, 0, 1)
  return { hip: u < 0.66 ? lerp(1, -1, u / 0.66) : lerp(-1, 1, smoothstep(0, 1, swing)), knee: Math.sin(swing * Math.PI) }
}

/** A frond, one unit long, that starts at the origin, goes up along y and bends towards x. */
export function createFrond(pairs: number, wide: number, droop: number): THREE.BufferGeometry {
  const at = (u: number) => vec(Math.sin(u * droop) / droop, (1 - Math.cos(u * droop)) / -droop, 0)
  const corners: number[] = []
  const put = (...places: THREE.Vector3[]) => places.forEach((place) => corners.push(...place.toArray()))
  for (let i = 0; i < pairs; i++) {
    const u = 0.10 + (i / pairs) * 0.9
    const [here, next] = [at(u), at(u + 0.62 / pairs)]
    const long = wide * Math.sin(Math.min(1, u * 1.15 + 0.12) * Math.PI * 0.94) ** 0.8
    const ahead = at(Math.min(1, u + 0.12))
    for (const side of [-1, 1]) {
      const tip = here.clone().lerp(ahead, 0.8).add(vec(0, -long * 0.28, side * long))
      put(here, next, tip)
    }
  }
  for (let i = 0; i < 8; i++) {
    const [a, b] = [at(i / 8), at((i + 1) / 8)]
    const thin = (u: number) => 0.012 * (1 - u) + 0.002
    put(a.clone().add(vec(0, 0, thin(i / 8))), b.clone().add(vec(0, 0, thin((i + 1) / 8))), b.clone().add(vec(0, 0, -thin((i + 1) / 8))))
    put(a.clone().add(vec(0, 0, thin(i / 8))), b.clone().add(vec(0, 0, -thin((i + 1) / 8))), a.clone().add(vec(0, 0, -thin(i / 8))))
  }
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(corners), 3))
  geometry.computeVertexNormals()
  return geometry
}

/** The first trees: a bare trunk with a crown of fronds. One unit high. */
export function createPalm(random: () => number, detail: number): THREE.BufferGeometry {
  const parts = [limb([[0, 0, 0, 0.040], [0.004, 0.05, 0, 0.024], [0.016, 0.4, 0, 0.017], [0.02, 0.8, 0.006, 0.015], [0.022, 0.84, 0.006, 0.020], [0.022, 0.87, 0.006, 0.004]], 14, 8)]
  const count = detail < 1 ? 12 : 19
  for (let i = 0; i < count; i++) {
    const long = 0.22 + random() * 0.12
    const lift = 0.95 - (i / count) * 1.5 + random() * 0.2
    parts.push(createFrond(detail < 1 ? 11 : 18, 0.16, 1.5 + random() * 0.5).scale(long, long, long).rotateZ(lift).rotateY(i * 2.4 + random() * 0.4).translate(0.022, 0.845, 0.006))
  }
  return together(parts)
}

/** Taller ones, with branches from top to bottom, like the firs that did not exist yet. One unit high. */
export function createSpire(random: () => number, detail: number): THREE.BufferGeometry {
  const parts = [limb([[0, 0, 0, 0.030], [0, 0.06, 0, 0.016], [0.004, 0.5, 0, 0.011], [0, 1, 0, 0.002]], 12, 7)]
  const count = detail < 1 ? 34 : 62
  for (let i = 0; i < count; i++) {
    const high = 0.26 + (i / count) * 0.72
    const long = (0.20 * (1 - (high - 0.26) / 0.80) + 0.035) * (0.75 + random() * 0.5)
    parts.push(createFrond(detail < 1 ? 7 : 11, 0.24, 0.9 + random() * 0.6).scale(long, long, long).rotateZ(0.30 - (1 - high) * 0.75).rotateY(i * 2.4 + random() * 0.5).translate(0.002, high, 0))
  }
  return together(parts)
}

/** A tuft at the foot of everything else. One unit wide. */
export function createFern(random: () => number, detail: number): THREE.BufferGeometry {
  return together(Array.from({ length: detail < 1 ? 8 : 13 }, (_, i) => {
    const long = 0.45 + random() * 0.35
    return createFrond(detail < 1 ? 12 : 20, 0.17, 1.3 + random() * 0.7).scale(long, long, long).rotateZ(0.7 + random() * 0.6).rotateY(i * 2.4 + random() * 0.6)
  }))
}

/** Somebody who has fins that bend like legs. About one unit long, towards -z, with the belly at y = 0. */
export function createWader(): { body: THREE.BufferGeometry; leg: THREE.BufferGeometry } {
  const parts = [
    limb([[0, 0.05, -0.50, 0.020, 0.012], [0, 0.062, -0.47, 0.062, 0.028], [0, 0.075, -0.38, 0.088, 0.045], [0, 0.082, -0.28, 0.082, 0.050], [0, 0.085, -0.16, 0.095, 0.070], [0, 0.090, 0.02, 0.105, 0.080], [0, 0.082, 0.20, 0.075, 0.066], [0, 0.072, 0.36, 0.038, 0.046], [0, 0.066, 0.54, 0.014, 0.030], [0, 0.064, 0.72, 0.003, 0.006]], 56, 18),
    // The fin of its tail, from the time when it only swam.
    limb([[0, 0.090, 0.24, 0.004, 0.030], [0, 0.100, 0.40, 0.005, 0.066], [0, 0.095, 0.56, 0.004, 0.072], [0, 0.080, 0.72, 0.003, 0.040], [0, 0.074, 0.78, 0.001, 0.004]], 18, 8),
  ]
  for (const side of [-1, 1]) parts.push(orb(side * 0.040, 0.122, -0.375, 0.021, 0.019, 0.024))
  const leg = [limb([[0, 0, 0, 0.034], [0.075, -0.004, 0.012, 0.030], [0.110, -0.040, 0.004, 0.022], [0.128, -0.080, -0.014, 0.018]], 14, 9)]
  for (let i = 0; i < 6; i++) leg.push(limb([[0.128, -0.080, -0.014, 0.012, 0.008], [0.140 + Math.cos(i * 0.42 - 1.1) * 0.022, -0.090, -0.022 + Math.sin(i * 0.42 - 1.1) * 0.040, 0.008, 0.005], [0.146 + Math.cos(i * 0.42 - 1.1) * 0.045, -0.094, -0.026 + Math.sin(i * 0.42 - 1.1) * 0.066, 0.003, 0.002]], 5, 5))
  return { body: together(parts), leg: together(leg) }
}

/** One of the last long necks. Its back is about one unit high, and it goes towards -z. */
export function createLongNeck(): { body: THREE.BufferGeometry; leg: THREE.BufferGeometry } {
  const body = limb([
    [0, 0.60, 2.75, 0.004], [0, 0.66, 2.1, 0.022], [0, 0.78, 1.45, 0.060, 0.070], [0, 0.98, 0.88, 0.150, 0.180], [0, 1.06, 0.46, 0.255, 0.300], [0, 1.05, 0.05, 0.300, 0.350], [0, 1.08, -0.36, 0.255, 0.310],
    [0, 1.24, -0.72, 0.150, 0.200], [0, 1.52, -1.06, 0.098, 0.130], [0, 1.86, -1.40, 0.074, 0.095], [0, 2.14, -1.72, 0.060, 0.074], [0, 2.30, -1.98, 0.052, 0.060], [0, 2.335, -2.10, 0.066, 0.072], [0, 2.300, -2.24, 0.052, 0.050], [0, 2.262, -2.35, 0.040, 0.030], [0, 2.255, -2.385, 0.010, 0.010],
  ], 120, 20)
  const leg = limb([[0, 0.12, 0, 0.115, 0.150], [0, -0.14, 0, 0.115, 0.140], [0, -0.46, 0.012, 0.074, 0.082], [0, -0.78, 0, 0.068, 0.070], [0, -0.90, -0.012, 0.086, 0.092], [0, -0.955, -0.014, 0.088, 0.096], [0, -0.96, -0.014, 0.010]], 26, 12)
  return { body, leg }
}

/** Somebody far away, with its wings open, going towards -z. One unit across. */
export function createBird(): THREE.BufferGeometry {
  const corners = [[0, 0, -0.16], [0.03, 0, 0.10], [-0.03, 0, 0.10]]
  for (const side of [-1, 1]) corners.push([0, 0, -0.08], [side * 0.24, 0, -0.10], [0, 0, 0.05], [side * 0.24, 0, -0.10], [side * 0.5, 0, 0.06], [0, 0, 0.05])
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(corners.flat()), 3))
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(corners.flatMap(() => [0, 1, 0])), 3))
  return geometry
}

/** Small enough to have hidden from everything. One unit long without its tail, going towards -z. */
export function createSurvivor(): { body: THREE.BufferGeometry; head: THREE.BufferGeometry; eye: THREE.BufferGeometry } {
  const body = [limb([[0, -0.10, 1.62, 0.006], [0, -0.19, 1.34, 0.034], [0, -0.14, 1.02, 0.048], [0, 0.02, 0.74, 0.046], [0, 0.17, 0.52, 0.062, 0.070], [0, 0.255, 0.34, 0.135, 0.165], [0, 0.285, 0.10, 0.160, 0.195], [0, 0.285, -0.12, 0.130, 0.160], [0, 0.330, -0.29, 0.092, 0.105], [0, 0.375, -0.40, 0.070, 0.070]], 72, 16)]
  for (const side of [-1, 1]) {
    body.push(limb([[side * 0.075, 0.23, 0.30, 0.080, 0.100], [side * 0.105, 0.10, 0.17, 0.048, 0.055], [side * 0.100, 0.035, 0.33, 0.026], [side * 0.098, 0.012, 0.20, 0.022, 0.014], [side * 0.098, 0.008, 0.13, 0.006]], 18, 9))
    body.push(limb([[side * 0.070, 0.24, -0.16, 0.050, 0.066], [side * 0.088, 0.12, -0.10, 0.028], [side * 0.082, 0.030, -0.20, 0.018], [side * 0.080, 0.010, -0.28, 0.018, 0.010], [side * 0.080, 0.006, -0.32, 0.004]], 16, 8))
  }
  // The head, around where the neck ends.
  const head = [limb([[0, -0.02, 0.10, 0.050], [0, 0.018, 0.00, 0.094, 0.090], [0, 0.030, -0.09, 0.092, 0.088], [0, 0.004, -0.20, 0.052, 0.054], [0, -0.022, -0.30, 0.025, 0.027], [0, -0.030, -0.345, 0.015, 0.015], [0, -0.030, -0.360, 0.004]], 30, 14)]
  const eye: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    head.push(orb(0, 0, 0, 0.018, 0.060, 0.046).rotateZ(side * -0.45).rotateY(side * 0.35).translate(side * 0.082, 0.110, 0.020))
    for (let i = 0; i < 4; i++) head.push(limb([[side * 0.018, -0.030, -0.30, 0.0018], [side * (0.10 + i * 0.012), -0.050 + i * 0.022, -0.30 + i * 0.022, 0.0004]], 3, 4))
    eye.push(orb(side * 0.066, 0.042, -0.142, 0.020, 0.021, 0.021))
  }
  return { body: together(body), head: together(head), eye: together(eye) }
}
