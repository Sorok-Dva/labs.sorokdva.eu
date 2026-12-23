import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { createRandom } from "../../../shared/random.ts"
import { ball, placeAt, rod, type Spot, tube, turned, type Vec } from "../kit.ts"
import { createBoombox, createParachute, createWings } from "./apparitions.ts"
import { LIMBO } from "./limbo.ts"
import { follow } from "./songs.ts"
import { visionAt, Visions } from "./visions.ts"

/**
 * What "В унисон" tells, line after line. A voice speaks: it was in your headphones, went from friend to friend, became
 * an imaginary one, burned from the inside, built its own world, came closer in the dark, wore your shoes, turned into
 * a radio, a drill, a child, an old man, and ends up breathing at the same pace as you.
 */
export const LENGTH = 137
/** 130 beats a minute, and the first one falls here. */
const [BEAT, FIRST] = [60 / 130, 0.26]
type Steps = [at: number, value: number][]
const STEPS = {
  /** Circles of sound around the head: nothing else gets in. */
  bubble: [[5.5, 0], [8, 0.3], [15.6, 0.3], [16.6, 1], [21.4, 1], [23.2, 0]],
  /** From friend to friend: how far it has gone. Later on, again and again. */
  spread: [[22.7, 0], [29.6, 22], [90, 22], [92, 0], [96.6, 0], [98.4, 22], [98.6, 0], [99.8, 22], [102, 0], [103.4, 22]],
  friends: [[21.4, 0], [23.2, 1], [29.2, 1], [31, 0], [94.6, 0], [96.4, 1], [103.2, 1], [105.4, 0]],
  /** Something that burns without a flame, under the ribs. */
  ember: [[34.8, 0], [36.2, 1], [37.4, 1], [38, 0]],
  /** Money going up in smoke. */
  notes: [[36.6, 0], [37.6, 1], [40.6, 1], [43, 0]],
  /** Its own world. */
  rise: [[40.6, 0], [45, 1]],
  sky: [[40.2, 0], [44, 1], [128, 1], [134, 0.12]],
  open: [[42.3, 0], [44.2, 1], [127, 1], [130.5, 0]],
  windows: [[42, 0], [46, 0.34], [51.4, 0.3], [53, 0.1], [57, 0.12], [62, 0.5], [77.2, 0.42], [78.6, 0.05], [79.4, 0.05], [80, 0.5], [88.8, 0.45], [90, 0.8], [92.4, 0.16], [96, 0.3], [103, 0.5], [127, 0.5], [133, 0]],
  /** In the temples, then in the heart. */
  pulse: [[44, 0], [44.9, 1], [47.5, 1], [48.4, 0], [94.2, 0], [94.8, 0.5], [95.8, 0.5], [96, 0]],
  /** Nothing stands straight any more. */
  sway: [[47.8, 0], [49, 1], [51, 1], [53, 0]],
  dark: [[51.3, 0], [52.3, 1], [55.6, 0.9], [59, 0]],
  /** The same shoes as yours. */
  shoes: [[56.6, 0], [57.4, 1], [58.8, 1], [60, 0]],
  /** The one who listens. They are not always there. */
  self: [[37, 1], [37.4, 0], [38, 0], [38.9, 1], [81, 1], [81.4, 0], [84.8, 0], [85.1, 1]],
  /** The other one, from nobody to a double: at the ear, in a pill, in a bottle, face to face, at one’s side. */
  double: [[29.4, 0], [30.4, 0.7], [32.6, 0.7], [33, 0], [33.4, 1], [34.9, 1], [35.4, 0], [48, 0], [48.5, 1], [49.5, 1], [50, 0], [55, 0], [57, 1], [74, 1], [75.4, 0], [84.7, 0], [85.1, 1], [88, 1], [88.8, 0], [102.8, 0], [104, 1], [128, 1], [133, 0]],
  unison: [[58.8, 0], [60.2, 1], [73, 1], [75, 0.2], [103, 0.2], [104.4, 1], [130, 1], [135, 0.4]],
  wing: [[64.3, 0], [65.3, 1], [66.6, 1], [68, 0], [108.6, 0], [109.6, 1], [111, 1], [112.4, 0]],
  /** The radio one dreams of, how hungry it is, and how loud. */
  boombox: [[73.4, 0], [75.2, 1], [80.9, 1], [81.7, 0], [91.8, 0], [93.1, 1], [103, 1], [105.5, 0]],
  power: [[74, 0.2], [75.4, 1], [77.4, 1], [78.7, 0.06], [79.3, 0.06], [79.6, 1], [102, 1], [104, 0.4]],
  blast: [[79.3, 0], [79.7, 1], [81, 1], [82, 0], [92.4, 0], [93, 0.8], [94.2, 0.6], [95.4, 0]],
  /** The neighbour, in the morning. */
  drill: [[81.5, 0], [81.7, 1], [84.8, 1], [85, 0]],
  dawn: [[80.8, 0], [81.8, 1], [84.8, 1], [87, 0]],
  roof: [[86.4, 0], [92.6, 1]],
  /** It never opened. Except once nobody speaks any more. */
  chute: [[130.4, 0], [132.6, 1]],
} satisfies Record<string, Steps>

/** Where one stands to see it, and what one looks at. */
const PATH: [at: number, from: Vec, to: Vec, fov: number][] = [
  [5, [0.62, 1.86, 1.25], [0, 1.66, -0.3], 40],
  [11, [-0.5, 1.84, 1.6], [0, 1.66, -0.3], 42],
  [16.3, [0.45, 1.8, 1.2], [0, 1.66, -0.3], 40],
  [21.4, [0.5, 1.9, 2.4], [0, 1.6, -1], 43],
  [24, [0.5, 2.3, 4.6], [0, 1.5, -3], 46],
  [29, [0.9, 3.3, 7.2], [0, 1, -4], 48],
  [31, [-1.05, 1.72, 2.2], [0.06, 1.6, -0.45], 42],
  [32.7, [-0.95, 1.7, 1.9], [0, 1.6, -0.5], 42],
  [33.6, [-0.9, 1.6, 3.2], [0.45, 1.5, -1.6], 47],
  [34.9, [-0.6, 1.55, 2.9], [0.4, 1.45, -1.5], 46],
  [35.8, [-0.5, 1.5, 2], [0.08, 1.3, -0.1], 42],
  [37.2, [-0.2, 1.45, 2.7], [0.25, 1.4, -0.2], 44],
  [38.3, [0.1, 1.45, 5.1], [0.1, 2.35, -3], 52],
  [40.6, [0, 1.3, 5.5], [0, 2.8, -4], 52],
  [43.8, [0, 1.15, 5.6], [0, 4.7, -7], 58],
  [45, [0.5, 1.5, 5.4], [0, 3.1, -6], 56],
  [47.4, [-0.4, 1.4, 4.6], [0, 2.9, -6], 56],
  [48.5, [1.7, 1.7, 3.4], [0.1, 2.3, -5], 56],
  [49.4, [1.4, 1.65, 3.2], [0.1, 2.2, -5], 56],
  [50.4, [-0.7, 1.7, 4.4], [-0.1, 3, -6], 58],
  [51.2, [-0.5, 1.7, 4.6], [0.2, 3.6, -6], 58],
  [52.4, [0.45, 1.75, 2.9], [0, 1.8, -7], 44],
  [55.4, [0.4, 1.7, 2.3], [0, 1.9, -7], 42],
  [57, [1.35, 0.9, 1.5], [0, 0.35, -0.9], 42],
  [58.6, [1.5, 0.55, 1.1], [0, 0.16, -0.9], 42],
  [60.4, [1.9, 1.7, 1.4], [0, 1.62, -0.9], 46],
  [63.6, [1.1, 1.65, 2.7], [0, 1.9, -2.4], 50],
  [66, [0.55, 1.45, 3.7], [0, 2.4, -2.6], 56],
  [69, [-2.9, 1.6, 2.6], [0.1, 2.3, -1.6], 54],
  [71.6, [-1.5, 1.4, 4.6], [0.2, 4.4, -6], 58],
  [73.8, [-0.4, 1.4, 5.4], [0, 4.6, -7], 57],
  [76, [0, 1.5, 6], [0, 3.5, -8], 52],
  [79.3, [0.7, 1.6, 4.4], [0, 3.1, -8], 48],
  [81, [0.2, 1.5, 5], [0, 3.2, -8], 52],
  [82, [0.35, 1.6, 2.7], [0, 1.25, -1.4], 46],
  [84.7, [-1.1, 1.35, 1.75], [-0.12, 1.05, -1.4], 44],
  [86, [-1.6, 1.75, 2.4], [0.4, 1.6, -0.6], 44],
  [88, [-0.6, 1.2, 5.4], [0, 5.6, -6], 60],
  [89.2, [-0.35, 1.4, 3.2], [1.05, 1.2, -1.1], 48],
  [92.2, [-0.05, 1.25, 2.7], [1.15, 0.95, -1.1], 45],
  [93.4, [0, 1.5, 5], [0, 3.2, -8], 52],
  [96.2, [0, 1.5, 5.6], [0, 3.2, -7], 54],
  [99.6, [0.9, 3.3, 7.2], [0, 1.6, -4], 50],
  [102.6, [2.4, 3.9, 8], [0, 2, -4], 50],
  [105, [1.9, 1.7, 1.5], [0, 1.62, -0.9], 46],
  [107.8, [1.1, 1.65, 2.7], [0, 1.9, -2.4], 50],
  [110.4, [0.4, 1.4, 3.8], [0, 2.4, -2.6], 56],
  [113.4, [-2.6, 1.65, 1.7], [0, 1.62, -0.9], 46],
  [116.4, [-1.5, 1.4, 4.6], [0.2, 4.4, -6], 58],
  [122, [-1.7, 1.5, 4.6], [0.2, 3.2, -5], 56],
  [128, [-1.1, 1.6, 6.6], [0.1, 3.8, -6], 57],
  [136, [0, 1.6, 6.2], [0, 3.9, -6], 56],
]

export interface Moment extends Record<keyof typeof STEPS, number> {
  /** One breath for everything, from -1 to 1. */
  breath: number
  beat: number
}

export function momentAt(time: number): Moment {
  const values = Object.fromEntries(Object.entries(STEPS).map(([key, steps]) => [key, follow(time, steps)])) as unknown as Moment
  // One breath lasts as long as one line of the chorus: eight beats.
  values.breath = Math.sin(((time - 59.1) / (BEAT * 8)) * Math.PI * 2)
  // Two knocks, then a silence.
  const knock = (((time - FIRST) / (BEAT * 2)) % 1 + 1) % 1
  values.beat = values.pulse * Math.max(Math.exp(-knock * 11), 0.7 * Math.exp(-Math.abs(knock - 0.28) * 16))
  return values
}

/** Moves a spot along the path. The target is brought closer, so that narrow windows only step back a little. */
export function walk(spot: Spot, time: number): void {
  const at = (pick: (stop: (typeof PATH)[number]) => number): number => follow(time, PATH.map((stop) => [stop[0], pick(stop)]))
  spot.position.set(at(([, [x]]) => x), at(([, [, y]]) => y), at(([, [, , z]]) => z))
  spot.target.set(at(([, , [x]]) => x), at(([, , [, y]]) => y), at(([, , [, , z]]) => z))
  const way = spot.target.clone().sub(spot.position)
  spot.target.copy(spot.position).addScaledVector(way, Math.min(1, 5 / way.length()))
  spot.fov = at(([, , , fov]) => fov)
}

/** Somebody standing still, in a hood, with headphones on. */
function createListener(): { body: THREE.BufferGeometry; cups: THREE.BufferGeometry } {
  const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)))!
  const at = (geometry: THREE.BufferGeometry, place: Vec, turn: Vec = [0, 0, 0], scale: number | Vec = 1) => geometry.applyMatrix4(placeAt(place, turn, scale))
  const body = merge([
    // Hood, shoulders and coat in one go
    at(turned([[0, 0.76], [0.2, 0.75], [0.215, 0.8], [0.2, 1], [0.225, 1.24], [0.215, 1.36], [0.15, 1.44], [0.1, 1.48], [0.095, 1.53]], 30), [0, 0, 0], [0, 0, 0], [1, 1, 0.68]),
    at(new THREE.TorusGeometry(0.105, 0.045, 12, 30), [0, 1.47, 0.03], [1.25, 0, 0], [1.05, 0.9, 1]),
    at(ball(0.112, 28), [0, 1.665, 0], [0, 0, 0], [0.92, 1.16, 1.02]),
    at(ball(0.115, 24), [0, 1.7, 0.012], [0, 0, 0], [0.95, 1, 1.02]),
    ...[-1, 1].flatMap((side) => [
      at(ball(0.072, 18), [side * 0.195, 1.335, 0]),
      at(ball(0.058, 14), [side * 0.19, 0.83, -0.13]),
      tube([[side * 0.2, 1.33, 0], [side * 0.275, 1.12, 0.01], [side * 0.27, 0.92, -0.05], [side * 0.19, 0.83, -0.13]], 0.062, 12, 18),
      tube([[side * 0.09, 0.8, 0], [side * 0.105, 0.45, 0.012], [side * 0.11, 0.09, 0.02]], 0.078, 12, 12),
      at(ball(0.075, 18), [side * 0.115, 0.05, -0.045], [0, side * -0.12, 0], [0.86, 0.66, 1.85]),
    ]),
  ])
  const cups = merge([
    at(new THREE.TorusGeometry(0.135, 0.013, 10, 40, Math.PI), [0, 1.695, 0.005]),
    ...[-1, 1].map((side) => at(rod(0.062, 0.07, 0.045, 26), [side * 0.122, 1.665, 0], [0, 0, (side * Math.PI) / 2])),
  ])
  return { body, cups }
}

const NOISE = "float hash31(vec3 p) { p = fract(p * vec3(127.1, 311.7, 74.7)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }\nfloat soft31(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 o = vec2(0.0, 1.0); return mix(mix(mix(hash31(i), hash31(i + o.yxx), f.x), mix(hash31(i + o.xyx), hash31(i + o.yyx), f.x), f.y), mix(mix(hash31(i + o.xxy), hash31(i + o.yxy), f.x), mix(hash31(i + o.xyy), hash31(i + o.yyy), f.x), f.y), f.z); }"

export class Unison {
  readonly group = new THREE.Group()
  private readonly uniforms = {
    uTime: { value: 0 }, uSky: { value: 0 }, uOpen: { value: 0 }, uBreath: { value: 0 }, uRise: { value: 0 }, uWindows: { value: 0 }, uUnison: { value: 0 },
    uSway: { value: 0 }, uDark: { value: 0 }, uSpread: { value: 0 }, uBeat: { value: 0 }, uShow: { value: 0 }, uLast: { value: 0 },
    uBass: { value: 0 }, uPower: { value: 0 }, uBlast: { value: 0 }, uDrill: { value: 0 }, uRoof: { value: 0 }, uShoes: { value: 0 }, uDawn: { value: 0 }, uAsh: { value: 0 }, uWing: { value: 0 }, uChute: { value: 0 },
  }
  private readonly listener: THREE.Group
  private readonly double: THREE.Group
  private readonly thereOf = { listener: { value: 1 }, double: { value: 0 }, shadow: { value: 0 }, friends: { value: 0 } }
  private readonly shadow: THREE.Mesh
  private readonly friends: THREE.Group
  private readonly bubble: THREE.Mesh
  private readonly notes: THREE.InstancedMesh
  private readonly rings = { uAmount: { value: 0 }, uPair: { value: 0 } }
  private readonly burn = { value: 0 }
  private readonly ember = { value: 0 }
  private readonly visions: Visions
  private readonly boombox: ReturnType<typeof createBoombox>
  private readonly wings: THREE.Group
  private readonly parachute: THREE.Group
  private readonly roofs: THREE.InstancedMesh

  constructor() {
    const { uniforms } = this
    // Everything stands on wet ground: what is above is also below.
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(190, 130), new THREE.ShaderMaterial({
      uniforms, depthWrite: false,
      vertexShader: "varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 vP; uniform float uTime, uSky, uOpen, uBreath, uBeat, uDark, uShow, uDawn;
${LIMBO}
void main() { vec2 p = vec2(vP.x, abs(vP.y)); vec2 q = (p - vec2(0.0, 25.0)) / 13.5; q /= 1.0 + uBeat * 0.07;
  vec3 color = limbo(q, uTime, uOpen, uBreath, 0.02 + uSky * 7.0) * uSky;
  vec3 mist = vec3(0.075, 0.026, 0.12) * exp(-p.y * 0.075) * (0.35 + uSky);
  color = color * smoothstep(0.0, 15.0, p.y) + mist; color *= 1.0 - uDark * 0.86; color += vec3(0.5, 0.02, 0.09) * uBeat * 0.13;
  // Mornings are worse.
  color = mix(color, color * 0.35 + mix(vec3(0.34, 0.24, 0.27), vec3(0.09, 0.11, 0.2), smoothstep(0.0, 42.0, p.y)), uDawn * 0.8);
  gl_FragColor = vec4(color * uShow, 1.0); }`,
    }))
    sky.position.z = -62
    sky.renderOrder = -10

    const random = createRandom(404)
    const plots: { at: Vec; size: Vec; seed: number }[] = [{ at: [0, 0, -40], size: [46, 9.5, 5], seed: 0.13 }]
    for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
      const size: Vec = [4.5 + random() * 2.5, 6.5 + random() * 9 + i * 0.5, 3.4 + random() * 2]
      plots.push({ at: [side * (8.6 + random() * 2.2 + i * 0.75), 0, 1.5 - i * 5.6 - random()], size, seed: random() })
      if (i > 1) plots.push({ at: [side * (17 + random() * 6), 0, -i * 6], size: [7, 12 + random() * 12, 4], seed: random() })
    }
    for (const floor of [1, -1]) {
      const shape = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
      shape.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(plots.map(({ seed }) => seed)), 1))
      const flats = new THREE.InstancedMesh(shape, new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uFlip: { value: floor } }, side: floor > 0 ? THREE.FrontSide : THREE.BackSide,
        vertexShader: `attribute float aSeed; uniform float uRise, uSway, uTime, uFlip, uUnison, uBreath, uBeat, uDrill; varying vec3 vFlat, vN, vWorld; varying float vSeed;
void main() { vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vFlat = position * size; vN = normal; vSeed = aSeed;
  vec4 p = instanceMatrix * vec4(position, 1.0); float up = clamp(uRise * 1.9 - aSeed * 0.9, 0.0, 1.0); up = 1.0 - pow(1.0 - up, 3.0);
  p.y -= (1.0 - up) * (size.y + 0.6); p.y = max(p.y, -0.02); p.y *= 1.0 + uUnison * uBreath * 0.022 + uBeat * 0.02;
  float h = p.y * p.y * 0.011; p.x += (sin(uTime * 0.9 + p.z * 0.12) * h * 1.3 + sin(uTime * 1.7 + aSeed * 9.0) * h * 0.5) * uSway;
  p.xy += vec2(sin(uTime * 97.0 + aSeed * 40.0), sin(uTime * 113.0 + aSeed * 70.0)) * 0.045 * uDrill * step(0.01, position.y);
  vWorld = p.xyz; p.y *= uFlip; gl_Position = projectionMatrix * modelViewMatrix * p; }`,
        fragmentShader: `uniform float uTime, uWindows, uUnison, uBreath, uDark, uShow, uBeat, uSky, uLast, uRoof, uDawn; varying vec3 vFlat, vN, vWorld; varying float vSeed;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() { float along = abs(vN.x) > 0.5 ? vFlat.z : vFlat.x; vec2 cell = vec2(along / 0.78 + 50.0, vFlat.y / 0.86); vec2 id = floor(cell), f = fract(cell);
  vec3 wall = mix(vec3(0.013, 0.01, 0.022), vec3(0.026, 0.014, 0.036), vSeed) * (abs(vN.x) > 0.5 ? 0.7 : 1.0);
  wall *= 0.78 + 0.22 * step(0.05, f.y) * step(0.035, f.x); wall += vec3(0.034, 0.008, 0.04) * uSky * smoothstep(1.0, 16.0, vWorld.y) * (0.6 + 0.4 * uBreath * uUnison);
  float pane = step(0.2, f.x) * step(f.x, 0.8) * step(0.26, f.y) * step(f.y, 0.82); float bars = 1.0 - step(abs(f.x - 0.5), 0.025) * 0.8;
  float own = hash21(id + vSeed * 91.0); float mood = 0.72 + 0.28 * sin(uTime * (0.3 + own) + own * 40.0);
  float isOn = smoothstep(own - 0.015, own + 0.015, uWindows * 1.02 - 0.012);
  float together = 0.35 + 0.65 * smoothstep(-0.7, 0.9, uBreath); mood = mix(mood, together, uUnison);
  vec3 tint = hash21(id + 5.0) > 0.82 ? vec3(0.35, 0.62, 1.0) : hash21(id + 8.0) > 0.86 ? vec3(1.0, 0.3, 0.55) : vec3(1.0, 0.66, 0.27); tint = mix(tint, vec3(0.55, 1.0, 0.6), uUnison * 0.4);
  // Somebody, somewhere, keeps a light on until morning.
  float last = step(abs(id.x - 53.0), 0.4) * step(abs(id.y - 6.0), 0.4) * step(abs(vSeed - 0.13), 0.001) * step(0.5, vN.z); isOn = max(isOn, last * uLast); mood = mix(mood, 1.0, last * uLast);
  vec3 color = wall + tint * pane * bars * isOn * mood * (0.95 + uBeat * 0.7 + last * uLast * 1.4) + vec3(0.007, 0.009, 0.017) * pane;
  color += vec3(1.0, 0.62, 0.26) * step(0.5, vN.y) * smoothstep(0.0, 0.08, uRoof) * 0.8;
  color = mix(color, vec3(0.03, 0.011, 0.052) * (0.3 + uSky), 1.0 - exp(-max(0.0, -vWorld.z) * 0.014)); color *= 1.0 - uDark * 0.8 * (1.0 - last * uLast);
  color = mix(color, vec3(0.27, 0.19, 0.23), uDawn * (0.1 + 0.62 * (1.0 - exp(-max(0.0, 3.0 - vWorld.z) * 0.035))));
  gl_FragColor = vec4(color * uShow, 1.0); }`,
      }), plots.length)
      plots.forEach(({ at, size }, i) => flats.setMatrixAt(i, placeAt(at, [0, 0, 0], size)))
      flats.frustumCulled = false
      flats.renderOrder = floor < 0 ? -9 : 0
      this.group.add(flats)
    }
    // They only come off once, when the head does.
    this.roofs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({
      uniforms, side: THREE.DoubleSide,
      vertexShader: `uniform float uRoof, uTime; varying vec3 vN; varying float vAway; float hash(float n) { return fract(sin(n * 91.7) * 43758.5453); }
void main() { float i = float(gl_InstanceID); vN = normal; float away = max(0.0, uRoof * 1.5 - hash(i) * 0.35); vAway = away; vec3 centre = instanceMatrix[3].xyz; vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz - centre;
  float a = away * (hash(i + 2.0) - 0.5) * 1.5, b = away * (hash(i + 5.0) - 0.5) * 1.1; p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy; p.yz = mat2(cos(b), sin(b), -sin(b), cos(b)) * p.yz;
  p += centre + vec3((hash(i + 8.0) - 0.4) * 9.0 * away * away, away * away * (9.0 + hash(i + 3.0) * 9.0) + sin(uTime * 1.3 + i) * 0.12 * away, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: "uniform float uShow; varying vec3 vN; varying float vAway; void main() { vec3 color = vN.y < -0.5 ? vec3(1.0, 0.58, 0.24) * 0.75 : vec3(0.05, 0.02, 0.06) + vec3(0.9, 0.2, 0.5) * 0.14 * max(0.0, vN.y + 0.4); gl_FragColor = vec4(color * uShow, 1.0); }",
    }), plots.length)
    plots.forEach(({ at, size }, i) => this.roofs.setMatrixAt(i, placeAt([at[0], size[1], at[2]], [0, 0, 0], [size[0] + 0.3, 0.34, size[2] + 0.3])))
    this.roofs.frustumCulled = false
    this.group.add(this.roofs)

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(190, 120).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: "varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `varying vec3 vW; uniform float uTime, uSky, uUnison, uBreath, uShow, uBeat, uDawn;
${LIMBO}
void main() { float wet = smoothstep(0.36, 0.62, fbm(vW.xz * 0.34)); float far = length(vW.xz);
  float ripple = sin(far * 5.0 - uTime * 2.5) * exp(-far * 0.22) * uUnison; float grit = noise2(vW.xz * 34.0);
  float cover = mix(0.975, 0.5, wet) - ripple * 0.12 * wet; vec3 color = vec3(0.012, 0.009, 0.02) * (0.6 + grit * 0.8) + vec3(0.02, 0.06, 0.05) * ripple + vec3(0.12, 0.01, 0.03) * uBeat * exp(-far * 0.4);
  color = mix(color, vec3(0.1, 0.07, 0.09) + vec3(0.12, 0.085, 0.1) * smoothstep(2.0, 40.0, far), uDawn * 0.85); cover = mix(cover, 0.9, uDawn);
  gl_FragColor = vec4(color * uShow, mix(1.0, cover, smoothstep(75.0, 30.0, far))); }`,
    }))
    ground.position.y = 0.004
    ground.renderOrder = -8
    this.group.add(sky, ground)

    // The listener, the other one, and those it went through

    const { body, cups } = createListener()
    const none = { value: 0 }
    const flesh = (there: { value: number }, isGhost: boolean, isMany = false, ember = none): THREE.ShaderMaterial => new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uThere: there, uEmber: ember }, transparent: isGhost, side: isGhost ? THREE.DoubleSide : THREE.FrontSide,
      defines: isMany ? { IS_MANY: 1 } : {},
      vertexShader: `uniform float uTime, uBreath, uUnison, uSpread; varying vec3 vN, vV, vP; varying float vAway;
void main() { vec3 p = position; float chest = exp(-pow((p.y - 1.22) * 4.0, 2.0)); p.xz *= 1.0 + chest * uBreath * 0.045; p.y += chest * uBreath * 0.012;
  #ifdef IS_MANY
  mat4 place = modelMatrix * instanceMatrix;
  #else
  mat4 place = modelMatrix;
  #endif
  vec4 w = place * vec4(p, 1.0); vAway = length(place[3].xz); vP = position; vec4 v = viewMatrix * w; vV = -v.xyz; vN = mat3(viewMatrix) * normalize(mat3(place) * normal); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform float uTime, uThere, uSky, uShow, uBreath, uUnison, uBeat, uDark, uSpread, uEmber, uShoes, uAsh; varying vec3 vN, vV, vP; varying float vAway;
${NOISE}
void main() { float grain = hash31(floor(vP * vec3(60.0, 90.0, 60.0)) + floor(uTime * 8.0) * ${isGhost ? "1.0" : "0.0"}); if (grain > uThere * 1.25 - 0.02 + step(0.999, uThere)) discard;
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; float rim = pow(1.0 - max(0.0, dot(n, normalize(vV))), 2.4); float top = 0.45 + 0.55 * max(0.0, n.y + 0.35);
  vec3 cold = mix(vec3(0.3, 0.42, 0.8), vec3(0.85, 0.22, 0.62), clamp(uSky, 0.0, 1.0)); cold = mix(cold, vec3(0.25, 0.95, 0.55), uUnison * (0.35 + 0.3 * uBreath));
  vec3 color = vec3(0.02, 0.018, 0.028) + cold * rim * top * 0.95 + vec3(0.95, 0.06, 0.16) * rim * uBeat * 0.8;
  #ifdef IS_MANY
  float caught = smoothstep(uSpread, uSpread - 1.6, vAway); color += vec3(0.95, 0.16, 0.42) * (rim * 0.9 + 0.05) * caught;
  #endif
  ${isGhost ? "color += cold * (1.0 - uThere) * 0.35;" : ""}
  color *= 1.0 - uDark * 0.62;
  // Under the ribs, then everywhere: paper that glows without a flame.
  if (uEmber > 0.001) { float burnt = soft31(vP * 9.0 + 3.0) * 0.55 + soft31(vP * 27.0) * 0.27 + soft31(vP * 70.0) * 0.12 + distance(vP, vec3(0.0, 1.24, 0.0)) * 0.8; float edge = uEmber * 1.25 - burnt;
    // What has burnt long enough is not there any more.
    if (uAsh * 1.3 > burnt + 0.12) discard;
    float alive = 0.6 + 0.4 * soft31(vec3(vP.xy * 14.0, uTime * 1.6)); color += (vec3(1.7, 0.36, 0.05) * smoothstep(0.0, 0.035, edge) * smoothstep(0.13, 0.03, edge) + vec3(0.55, 0.06, 0.012) * smoothstep(0.02, 0.2, edge) * alive * alive) * min(1.0, uEmber * 3.0); }
  color += mix(vec3(1.0, 0.25, 0.5), vec3(0.4, 1.0, 0.6), step(0.045, vP.y)) * uShoes * smoothstep(0.115, 0.09, vP.y) * (0.35 + 0.9 * step(vP.y, 0.022) + rim);
  gl_FragColor = vec4(color * uShow, 1.0); }`,
    })
    const light = (there: { value: number }, isMany = false): THREE.ShaderMaterial => new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uThere: there }, defines: isMany ? { IS_MANY: 1 } : {},
      vertexShader: `varying vec3 vN, vV; varying float vAway; void main() {
  #ifdef IS_MANY
  mat4 place = modelMatrix * instanceMatrix;
  #else
  mat4 place = modelMatrix;
  #endif
  vec4 v = viewMatrix * place * vec4(position, 1.0); vV = -v.xyz; vN = mat3(viewMatrix) * mat3(place) * normal; vAway = length(place[3].xz); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform float uTime, uThere, uShow, uBreath, uUnison, uBeat, uSpread; varying vec3 vN, vV; varying float vAway;
void main() { if (uThere < 0.3) discard; float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
  #ifdef IS_MANY
  float caught = smoothstep(uSpread, uSpread - 1.6, vAway);
  #else
  float caught = 1.0;
  #endif
  float pace = mix(0.8 + 0.2 * sin(uTime * 3.0), 0.55 + 0.45 * uBreath, uUnison); vec3 tint = mix(vec3(1.0, 0.2, 0.46), vec3(0.3, 1.0, 0.55), uUnison);
  gl_FragColor = vec4((vec3(0.02) + tint * caught * pace * (0.35 + rim * 1.5 + uBeat)) * uThere * uShow, 1.0); }`,
    })
    const person = (there: { value: number }, isGhost: boolean, ember = none): THREE.Group => {
      const group = new THREE.Group()
      group.add(new THREE.Mesh(body, flesh(there, isGhost, false, ember)), new THREE.Mesh(cups, light(there)))
      return group
    }
    this.listener = person(this.thereOf.listener, false, this.ember)
    this.double = person(this.thereOf.double, true)
    this.shadow = new THREE.Mesh(body, flesh(this.thereOf.shadow, true))
    const places: THREE.Matrix4[] = []
    for (let i = 0; places.length < 46 && i < 900; i++) {
      const [angle, away] = [random() * Math.PI * 2, 1.7 + Math.sqrt(random()) * 8.5]
      const [x, z] = [Math.cos(angle) * away, Math.sin(angle) * away * 0.85 - 2.2]
      if (z > 1.2 || Math.hypot(x, z) < 1.5 || Math.hypot(x, z + 1.8) < 1 || places.some(({ elements }) => Math.hypot(elements[12] - x, elements[14] - z) < 1.05)) continue
      // They look towards the one who listens.
      places.push(placeAt([x, 0, z], [0, Math.atan2(x, z) + (random() - 0.5) * 0.7, 0], 0.94 + random() * 0.12))
    }
    this.friends = new THREE.Group()
    for (const [shape, material] of [[body, flesh(this.thereOf.friends, true, true)], [cups, light(this.thereOf.friends, true)]] as const) {
      const many = new THREE.InstancedMesh(shape, material, places.length)
      places.forEach((place, i) => many.setMatrixAt(i, place))
      many.frustumCulled = false
      this.friends.add(many)
    }

    // Circles around one head, then around two

    this.bubble = new THREE.Mesh(new THREE.PlaneGeometry(13, 8), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, ...this.rings }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: "varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 vP; uniform float uTime, uAmount, uPair, uShow;
float rings(float d) { return pow(0.5 + 0.5 * cos(d * 21.0 - uTime * 2.5), 14.0) * exp(-d * 0.95) * smoothstep(0.17, 0.3, d); }
void main() { float gap = 0.9; float one = rings(length(vP + vec2(gap * uPair, 0.0))), other = rings(length(vP - vec2(gap, 0.0))) * uPair;
  vec3 color = mix(vec3(0.95, 0.24, 0.55), vec3(0.3, 1.0, 0.6), uPair) * (one + other + one * other * 3.0);
  gl_FragColor = vec4(color * uAmount * uShow * 0.62, 1.0); }`,
    }))

    // Banknotes that burn on their way up

    this.notes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.16, 8, 1), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uBurn: this.burn }, side: THREE.DoubleSide,
      vertexShader: `uniform float uTime; varying vec2 vUv; varying float vSeed, vUp; float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() { float i = float(gl_InstanceID); vUv = uv; vSeed = hash(i + 3.0); float pace = 0.5 + hash(i) * 0.55; float up = fract(uTime * 0.075 * pace + hash(i + 7.0)); vUp = up;
  vec3 p = position; p.z += sin(uv.x * 5.0 + uTime * 2.0 + i) * 0.03; float a = uTime * (0.6 + hash(i + 1.0)) + i, b = uTime * 0.7 * hash(i + 2.0) + i * 2.0;
  p.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xy; p.yz = mat2(cos(b), -sin(b), sin(b), cos(b)) * p.yz;
  float turn = hash(i + 11.0) * 6.283 + uTime * 0.12; float away = 0.75 + hash(i + 5.0) * 4.4; p += vec3(cos(turn) * away, up * 7.0 - 0.3, sin(turn) * away - 1.2);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uTime, uShow, uBurn; varying vec2 vUv; varying float vSeed, vUp; float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
void main() { float left = noise2(vUv * vec2(7.0, 4.0) + vSeed * 50.0) * 0.6 + noise2(vUv * vec2(19.0, 9.0) + vSeed * 9.0) * 0.25 + vUv.x * 0.3; float gone = vUp * 1.55 - 0.12; if (left < gone || uBurn < 0.02 + vSeed * 0.9) discard;
  float border = step(0.05, vUv.x) * step(vUv.x, 0.95) * step(0.09, vUv.y) * step(vUv.y, 0.91); float oval = smoothstep(0.02, 0.0, abs(length((vUv - vec2(0.5)) * vec2(1.6, 1.0)) - 0.27));
  vec3 paper = mix(vec3(0.16, 0.3, 0.2), vec3(0.34, 0.45, 0.3), border * (0.55 + 0.45 * step(0.5, fract(vUv.y * 9.0))) - oval * 0.5) * 0.75; float ember = smoothstep(0.13, 0.0, left - gone);
  gl_FragColor = vec4((paper * (1.0 - ember) + vec3(2.4, 0.62, 0.1) * ember) * uShow, 1.0); }`,
    }), 110)
    this.notes.frustumCulled = false

    this.boombox = createBoombox(uniforms)
    this.wings = createWings(uniforms)
    this.parachute = createParachute(uniforms)
    this.group.add(this.listener, this.double, this.shadow, this.friends, this.bubble, this.notes, this.boombox.group, this.wings, this.parachute)
    this.visions = new Visions(uniforms, { body, flesh: (there) => flesh(there, true), light: (there) => light(there) })
    this.group.add(this.visions.group)
    this.group.traverse((object) => (object.userData.isShadeless = true))
    this.group.visible = false
  }

  /** Everything that shows up at some point, one by one. */
  get cast(): THREE.Object3D[] {
    return [...this.group.children.filter((child) => child !== this.visions.group), ...this.visions.cast]
  }

  /** `time` is that of the song, `clock` never stops, `amount` is how much of all this there is, and `bass` what is heard right now. */
  update(time: number, clock: number, amount: number, bass: number, isCalm: boolean): void {
    this.group.visible = amount > 0.001
    if (!this.group.visible) return
    const now = momentAt(time)
    const { uniforms, thereOf } = this
    uniforms.uTime.value = clock
    uniforms.uShow.value = amount
    uniforms.uSky.value = now.sky
    uniforms.uOpen.value = now.open * (Math.abs((clock % 7.3) - 0.12) < 0.12 ? Math.abs((clock % 7.3) - 0.12) / 0.12 : 1)
    uniforms.uBreath.value = now.breath
    uniforms.uRise.value = now.rise
    uniforms.uWindows.value = now.windows
    uniforms.uUnison.value = now.unison
    uniforms.uSway.value = isCalm ? 0 : now.sway
    uniforms.uDark.value = now.dark
    uniforms.uSpread.value = now.spread
    uniforms.uBeat.value = now.beat * (isCalm ? 0.4 : 1)
    uniforms.uLast.value = follow(time, [[126, 0], [131, 1]])
    uniforms.uBass.value = bass * (isCalm ? 0.35 : 1)
    uniforms.uPower.value = now.power
    uniforms.uBlast.value = now.blast
    uniforms.uDrill.value = isCalm ? 0 : now.drill
    uniforms.uRoof.value = now.roof
    uniforms.uShoes.value = now.shoes
    uniforms.uWing.value = now.wing
    uniforms.uChute.value = now.chute
    this.ember.value = now.ember
    uniforms.uAsh.value = visionAt("ash", time) * Number(time < 38)
    uniforms.uDawn.value = now.dawn
    this.visions.update(time, clock)
    // Even once they are ashes, the headphones go on.
    thereOf.listener.value = now.self
    this.listener.children[1].visible = now.self > 0.3 || time < 40
    this.roofs.visible = now.roof > 0.001 && now.roof < 0.999
    thereOf.double.value = now.double
    thereOf.friends.value = now.friends
    this.friends.visible = now.friends > 0.01
    this.double.visible = now.double > 0.01
    const isAside = time > 80 && time < 98
    if (time < 33) this.double.position.set(0.62, 0, -0.1)
    else if (time < 40) this.double.position.set(1, 0.42, -2.3)
    else if (time < 52) this.double.position.set(0, 0.35 + Math.sin(clock * 1.3) * 0.06, -4.4)
    else if (isAside) this.double.position.set(0.82, 0, -0.05)
    else this.double.position.set(0, 0, -1.8)
    this.double.rotation.y = time < 33 ? 1.35 : isAside ? 0.12 : time < 52 ? Math.PI - 0.35 : Math.PI
    this.double.scale.setScalar(time > 40 && time < 52 ? 1.12 : 1)
    // Something at the end of the street, closer each time one looks again.
    const since = (time - 51.85) / 0.95
    const step = Math.floor(since)
    this.shadow.visible = step >= 0 && step < 4
    if (this.shadow.visible) {
      const seen = since - step
      thereOf.shadow.value = THREE.MathUtils.smoothstep(seen, 0, 0.18) * (1 - THREE.MathUtils.smoothstep(seen, 0.82, 1)) * 0.98
      this.shadow.position.set([0.8, -0.9, 0.35, 0][step], 0, [-19, -12, -6.5, -3][step])
      this.shadow.scale.setScalar([3.4, 2.7, 1.9, 1.2][step])
      this.shadow.rotation.y = Math.PI
    }
    this.bubble.visible = now.bubble > 0.01 || now.unison > 0.4
    const isPair = time > 45
    this.rings.uPair.value = isPair ? 1 : 0
    this.rings.uAmount.value = isPair ? now.unison * (0.55 + now.breath * 0.35) : now.bubble * (0.7 + uniforms.uBass.value * 0.6)
    // Both heads are in it, whichever side one looks from.
    this.bubble.position.set(0, 1.66, isPair ? -0.9 : -0.02)
    this.bubble.rotation.y = isPair ? Math.PI / 2 : 0
    this.notes.visible = now.notes > 0.01
    this.burn.value = now.notes
    this.boombox.group.visible = now.boombox > 0.001
    this.boombox.group.position.set(0, 0, -23)
    this.boombox.sink.value = 14 * (1 - now.boombox)
    this.boombox.waves.visible = now.blast > 0.01
    // They open behind the one who stands in front.
    this.wings.visible = now.wing > 0.01
    this.wings.position.set(0, 1.3, -1.98)
    this.wings.scale.setScalar(1.15)
    // It falls twice without opening.
    const fall = time < 100 ? (time - 71.6) / 2.6 : time < 125 ? (time - 115.9) / 2.6 : 0
    this.parachute.visible = (fall > 0 && fall < 1) || time > 130.2
    if (time > 125) this.parachute.position.set(0.9 - (time - 130) * 0.13, 9.6 - (time - 130.2) * 0.42, -13)
    else this.parachute.position.set(time < 100 ? 2.6 : -2.2, 17 - fall * 21, -15)
    this.parachute.rotation.z = time > 125 ? Math.sin(clock * 0.8) * 0.07 : 0.05
  }
}
