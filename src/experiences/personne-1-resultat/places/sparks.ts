import * as THREE from "three"
import { unpack } from "./packs.ts"

/** Pictures per second in the effects of the game. */
const PACE = 30
/** What a grain is made of, in order: position, size, turn, colour, picture. Each one: how many numbers, on how many bytes. */
const TRACKS = [[3, 2], [2, 2], [1, 2], [4, 1], [1, 1]] as const

/** From this size on, in metres, a grain is a fog. */
const VAST = 0.9

interface Emitter {
  isAdded: boolean
  isFlat: boolean
  isLooping: boolean
  isMirrored: boolean
  tint: [number, number, number]
  pivot: [number, number]
  flip: [boolean, boolean]
  lift: number
}

interface System {
  name: string
  speed: number
  /** The picture it ends on, and the one it goes back to. */
  end: number
  back: number
  isLoop: boolean
  size: number
  /** Where each of its pictures is in the sheet. */
  rects: [number, number, number, number][]
  emitters: Emitter[]
}

interface Track {
  grid: Uint16Array
  values: Float32Array
  width: number
}

interface Grain {
  birth: number
  span: number
  tracks: Track[]
}

interface Source {
  low: number[]
  step: number[]
  grains: Grain[]
}

/** Where a system hangs on a model. */
interface Spot {
  system: number
  joint: string | null
  matrix: number[]
}

/** Every grain of an effect was worked out in advance by the game: this only reads where they are. */
function read(view: DataView): Source[] {
  return Array.from({ length: view.getUint32(8, true) }, (_, i) => {
    const start = 12 + 48 * i
    const numbers = Array.from({ length: 10 }, (_, k) => view.getFloat32(start + 4 * k, true))
    const table = start + 40 + view.getUint32(start + 40, true)
    const grains = Array.from({ length: view.getUint32(start + 44, true) }, (_, j) => {
      const entry = table + 12 * j
      const [birth, span] = [view.getUint16(entry, true), view.getUint16(entry + 2, true)]
      let at = entry + 4 + view.getUint32(entry + 4, true)
      const isLong = span > 254
      const count = (): number => {
        const value = isLong ? view.getUint16(at, true) : view.getUint8(at)
        at += isLong ? 2 : 1
        return value
      }
      const tracks = TRACKS.map(([width, bytes]): Track => {
        const keys = count()
        const grid = new Uint16Array(Math.max(keys, 1))
        if (keys >= 2) {
          grid[keys - 1] = span
          for (let k = 1; k < keys - 1; k++) grid[k] = count()
        }
        const values = Float32Array.from({ length: keys * width }, (_, k) => (bytes === 2 ? view.getUint16(at + k * 2, true) : view.getUint8(at + k)))
        at += values.length * bytes
        return { grid, values, width }
      })
      return { birth, span, tracks }
    })
    return { low: [...numbers.slice(0, 3), ...numbers.slice(6, 8)], step: [...numbers.slice(3, 6), ...numbers.slice(8, 10)], grains }
  })
}

function sample({ grid, values, width }: Track, x: number, out: number[], isStepped = false): number[] {
  const last = values.length / width - 1
  let k = 0
  while (k < last - 1 && grid[k + 1] <= x) k++
  const share = last < 1 || isStepped ? 0 : THREE.MathUtils.clamp((x - grid[k]) / Math.max(1, grid[k + 1] - grid[k]), 0, 1)
  for (let i = 0; i < width; i++) {
    const from = values[k * width + i] ?? 0
    out[i] = share ? from + (values[(k + 1) * width + i] - from) * share : from
  }
  return out
}

/** The most grains there can be at the same time. */
function crowd(grains: Grain[]): number {
  const moves = grains.flatMap(({ birth, span }) => [[birth, 1], [birth + span + 1, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let [now, most] = [0, 0]
  for (const [, change] of moves) most = Math.max(most, (now += change))
  return most
}

const VERTEX = `attribute vec3 spot; attribute vec3 shape; attribute vec4 tint, rect; uniform vec2 uPivot; uniform float uLift, uFlat; varying vec2 vLocal; varying vec4 vRect, vTint;
void main() {
  vec2 corner = position.xy - uPivot; float c = cos(shape.z), s = sin(shape.z); vec2 turned = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y) * shape.xy;
  float size = length(modelMatrix[0].xyz); vec4 view = modelViewMatrix * vec4(spot + vec3(turned, 0.04) * uFlat, 1.0); view.xy += turned * size * (1.0 - uFlat);
  view.xyz += normalize(-view.xyz) * uLift * size; gl_Position = projectionMatrix * view; vLocal = position.xy + 0.5; vRect = rect; vTint = tint;
  // On uneven ground, what lies flat has to win over what it lies on.
  if (uFlat > 0.5) { vec4 closer = projectionMatrix * vec4(view.xyz * (1.0 - 0.22 / length(view.xyz)), 1.0); gl_Position.z = closer.z / closer.w * gl_Position.w; }
}`
const FRAGMENT = `uniform sampler2D uSheet; uniform float uLit, uMirror; varying vec2 vLocal; varying vec4 vRect, vTint;
void main() {
  vec2 at = mix(vLocal, vec2(abs(vLocal.x * 2.0 - 1.0), 1.0 - abs(vLocal.y * 2.0 - 1.0)), uMirror); vec4 matter = texture2D(uSheet, vRect.xy + at * vRect.zw);
  gl_FragColor = vec4(pow(max(matter.rgb * vTint.rgb, vec3(0.0)), vec3(2.0)) * 1.25, matter.a * vTint.a * uLit);
}`

/** One effect, hanging somewhere. */
class Cloud {
  readonly group = new THREE.Group()
  private readonly system: System
  private readonly parts: { emitter: Emitter; source: Source; geometry: THREE.InstancedBufferGeometry; material: THREE.ShaderMaterial; isOnce: boolean; isVast: boolean }[]

  constructor(system: System, sources: Source[], sheet: THREE.Texture) {
    this.system = system
    const card = new THREE.PlaneGeometry(1, 1)
    this.parts = sources.filter(({ grains }) => grains.length).map((source, i) => {
      const emitter = system.emitters[i] ?? system.emitters.at(-1)!
      const geometry = new THREE.InstancedBufferGeometry()
      geometry.index = card.index
      geometry.setAttribute("position", card.getAttribute("position"))
      const room = Math.max(1, crowd(source.grains)) * 2
      for (const [key, width] of [["spot", 3], ["shape", 3], ["tint", 4], ["rect", 4]] as const) geometry.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(room * width), width).setUsage(THREE.DynamicDrawUsage))
      geometry.instanceCount = 0
      const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: emitter.isAdded ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: { uSheet: { value: sheet }, uLit: { value: 0 }, uMirror: { value: Number(emitter.isMirrored) }, uPivot: { value: new THREE.Vector2(...emitter.pivot) }, uLift: { value: emitter.lift }, uFlat: { value: Number(emitter.isFlat) } },
      })
      const mesh = new THREE.Mesh(geometry, material)
      mesh.frustumCulled = false
      mesh.userData.isShadeless = true
      // Nobody points at a spark.
      mesh.raycast = () => {}
      mesh.renderOrder = 2
      this.group.add(mesh)
      // Whatever is born before the picture it goes back to would never be born again: it is played all over again instead.
      const isVast = !emitter.isFlat && source.grains.some(({ tracks }) => tracks[1].values.some((value, k) => k % 2 === 0 && source.low[3] + value * source.step[3] > VAST))
      return { emitter, source, geometry, material, isVast, isOnce: !emitter.isLooping || (this.back > 0 && source.grains.every(({ birth }) => birth < this.back)) }
    })
  }

  private get back(): number {
    return this.system.back > 0 && this.system.back < this.system.end ? this.system.back : 0
  }

  /** `veil`: how much is left of the fogs, which would hide everything from close up. */
  update(time: number, lit: number, veil: number): void {
    const { system, back } = this
    this.group.visible = lit > 0.004
    if (!this.group.visible) return
    const picture = time * PACE * system.speed
    const lap = system.end - back
    const hasLooped = system.isLoop && picture >= system.end
    const now = hasLooped ? back + ((picture - back) % lap) : picture
    for (const { emitter, source, geometry, material, isOnce, isVast } of this.parts) {
      material.uniforms.uLit.value = lit * (isVast ? 0.6 * veil : emitter.isFlat ? 0.12 + 0.3 * veil : 1)
      const [spot, shape, tint, rect] = ["spot", "shape", "tint", "rect"].map((key) => geometry.getAttribute(key) as THREE.InstancedBufferAttribute)
      const out: number[] = []
      let n = 0
      // What was born during the previous lap ends its life during this one.
      const passes = isOnce && system.isLoop ? [picture % (back || system.end)] : hasLooped ? [now, now + lap] : [now]
      for (const [pass, moment] of passes.entries()) for (const { birth, span, tracks } of source.grains) {
        const age = moment - birth
        if (age < 0 || age > span || n >= spot.count) continue
        if (passes.length > 1 && (pass ? birth + span <= system.end : birth < back)) continue
        const { low, step } = source
        sample(tracks[0], age, out)
        spot.setXYZ(n, low[0] + out[0] * step[0], low[1] + out[1] * step[1], low[2] + out[2] * step[2])
        sample(tracks[1], age, out)
        const [wide, tall] = [(low[3] + out[0] * step[3]) * (emitter.flip[0] ? -1 : 1), (low[4] + out[1] * step[4]) * (emitter.flip[1] ? -1 : 1)]
        shape.setXYZ(n, wide, tall, (sample(tracks[2], age, out)[0] / 65536) * Math.PI * 2)
        sample(tracks[3], age, out)
        tint.setXYZW(n, (out[0] / 255) * emitter.tint[0], (out[1] / 255) * emitter.tint[1], (out[2] / 255) * emitter.tint[2], out[3] / 255)
        rect.setXYZW(n, ...(system.rects[Math.round(sample(tracks[4], age, out, true)[0])] ?? [0, 0, 0, 0]))
        n++
      }
      geometry.instanceCount = n
      for (const attribute of [spot, shape, tint, rect]) attribute.needsUpdate = true
    }
  }
}

export type Moment = "worn" | "seat"
/** Hangs the effects of a moment on a model. Those of the feet go on the ground. Returns what makes them live. */
export type Hang = (moment: Moment, model: THREE.Object3D, ground: THREE.Object3D) => (time: number, lit: number, veil?: number) => void

export async function loadSparks(url: string, picture: string): Promise<Hang> {
  const [bytes, sheet] = await Promise.all([unpack(url, "deflate"), new THREE.TextureLoader().loadAsync(picture)])
  Object.assign(sheet, { flipY: false, needsUpdate: true })
  const size = new DataView(bytes).getUint32(0, true)
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size))) as { systems: System[] } & Record<Moment, Spot[]>
  let at = 4 + size
  const sources = index.systems.map((system) => {
    const source = read(new DataView(bytes, at, system.size))
    at += Math.ceil(system.size / 4) * 4
    return source
  })
  return (moment, model, ground) => {
    const clouds = index[moment].map(({ system, joint, matrix }) => {
      const cloud = new Cloud(index.systems[system], sources[system], sheet)
      cloud.group.applyMatrix4(new THREE.Matrix4().fromArray(matrix))
      const place = !joint || /Global$/.test(joint) ? ground : model.getObjectByName(joint)
      if (import.meta.env.DEV && !place) console.warn("No such joint", joint)
      ;(place ?? ground).add(cloud.group)
      return cloud
    })
    return (time, lit, veil = 1) => clouds.forEach((cloud) => cloud.update(time, lit, veil))
  }
}
