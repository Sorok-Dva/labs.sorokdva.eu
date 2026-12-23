import * as THREE from "three"
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js"
import { createRandom } from "../../shared/random.ts"
import type { PlaceId } from "./places.ts"

/**
 * A world is black. A thing is either not there at all, or lit: its real matter, revealed from its middle.
 * What surrounds things only shows near the ones that are lit. Where something is still hidden, dust.ts lets it be felt.
 */

export type Vec = [number, number, number]

const MOST_POOLS = 32
/** Things live on layer 0. Their twins, which only write outlines, live on this one. */
export const INK_LAYER = 1

export interface Matter {
  color?: THREE.ColorRepresentation
  map?: THREE.Texture
  bump?: THREE.Texture
  bumpScale?: number
  roughness?: number
  metalness?: number
  emissive?: THREE.ColorRepresentation
  emissiveMap?: THREE.Texture
  glow?: number
  opacity?: number
  isDoubleSided?: boolean
  isAlphaTested?: boolean
  /** Leaves it out of the outlines. */
  isInkless?: boolean
}

interface Reveal {
  uLit: { value: number }
  uOrigin: { value: THREE.Vector3 }
  uReach: { value: number }
  uTint: { value: THREE.Color }
}

const HEAD = `
varying vec3 vPlace;
uniform vec4 uPools[${MOST_POOLS}];
uniform float uEverywhere;
uniform vec3 uDark;
#ifdef IS_THING
uniform float uLit; uniform vec3 uOrigin; uniform float uReach; uniform vec3 uTint;
#endif
float poolAt(vec3 p) {
  float sum = uEverywhere;
  for (int i = 0; i < ${MOST_POOLS}; i++) {
    if (uPools[i].w <= 0.0) continue;
    float d = distance(p, uPools[i].xyz) / uPools[i].w;
    float near = max(0.0, 1.0 - d * d);
    sum += near * near;
  }
  return 1.0 - exp(-sum * 1.7);
}
`
const REVEAL = `
#ifdef IS_THING
  float front = uLit * uReach * 1.25;
  float away = distance(vPlace, uOrigin);
  float shown = 1.0 - smoothstep(front - 0.22 * uReach, front, away);
  float rim = exp(-pow((away - front + 0.1 * uReach) * 9.0 / uReach, 2.0)) * smoothstep(1.0, 0.75, uLit) * step(0.001, uLit);
  outgoingLight = mix(uDark, outgoingLight, shown) + (uDark.r > 0.0 ? -uDark * rim * 0.35 : uTint * rim * 0.9);
#else
  outgoingLight = mix(uDark, outgoingLight, poolAt(vPlace));
#endif
#include <opaque_fragment>
`

let lastId = 1

/** Something that can be named. */
export class Thing {
  readonly key: string
  readonly id: number
  readonly group = new THREE.Group()
  isMemory = false
  /** Where its name is written, in its own space. */
  readonly anchor: THREE.Vector3
  /** Where its light spreads from, in its own space. */
  readonly heart: THREE.Vector3
  readonly pool: number
  /** From 0 to 1. */
  lit = 0
  /** For a door: how close somebody is to going through, from 0 to 1. */
  opening = 0
  update: (dt: number, time: number, lit: number) => void = () => {}
  /** How close one has to be to see it, in the places where one can come closer. */
  seenFrom: number | null = null
  /** When its name is clicked once it is lit: a note, a push, anything short. */
  touch: (() => void) | null = null
  /** When a precise point of it is pressed. Returns whether something was there. `isSliding`: without having let go. */
  press: ((hit: THREE.Intersection, isSliding: boolean) => boolean) | null = null
  readonly reveal: Reveal
  private readonly world: World

  constructor(world: World, key: string, { at = [0, 0, 0], turn = 0, pool = 1.6, reach = 1.6, anchor = [0, 0, 0], heart = [0, 0, 0] }: { at?: Vec; turn?: number; pool?: number; reach?: number; anchor?: Vec; heart?: Vec }) {
    this.world = world
    this.key = key
    this.id = ++lastId
    this.pool = pool
    this.anchor = new THREE.Vector3(...anchor)
    this.heart = new THREE.Vector3(...heart)
    this.group.position.set(...at)
    this.group.rotation.y = turn
    this.group.visible = false
    this.group.userData.key = key
    this.reveal = { uLit: { value: 0 }, uOrigin: { value: new THREE.Vector3() }, uReach: { value: reach }, uTint: { value: new THREE.Color(0xffcf4a) } }
    world.scene.add(this.group)
  }

  /** What the author left there shines like Vega. */
  mark(isMemory: boolean): void {
    this.isMemory = isMemory
    this.reveal.uTint.value.set(isMemory ? 0x9db9ff : 0xffcf4a)
  }

  matter(options: Matter): THREE.MeshStandardMaterial {
    return this.world.matter(options, this.reveal)
  }

  dress<T extends THREE.Material>(material: T): T {
    return this.world.dress(material, this.reveal)
  }

  add(geometry: THREE.BufferGeometry, look: Matter | THREE.Material, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0], parent: THREE.Object3D = this.group): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, look instanceof THREE.Material ? look : this.matter(look))
    mesh.position.set(...at)
    mesh.rotation.set(...turn)
    parent.add(mesh)
    if (!(look instanceof THREE.Material && look.transparent) && !(!(look instanceof THREE.Material) && (look.isInkless || (look.opacity ?? 1) < 1))) this.world.ink(mesh, this.id)
    return mesh
  }

  many(geometry: THREE.BufferGeometry, look: Matter, places: THREE.Matrix4[]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, this.matter(look), places.length)
    places.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    this.group.add(mesh)
    if (!look.isInkless) this.world.ink(mesh, this.id)
    return mesh
  }
}

/** Something that can be asked for. */
export interface Action {
  /** What it brings, which is not there the rest of the time. */
  brings?: string
  /** Only offered to whoever stands in one of these spots. */
  near?: readonly string[]
  isOn: () => boolean
  /** What the button says. Without a word, there is no button. */
  text: () => string
  /** Does it, or undoes it. Returns what there is to say. */
  act: (prepare: () => Promise<void>) => Promise<string>
}

export interface Spot {
  position: THREE.Vector3
  target: THREE.Vector3
  fov: number
  /** Proportions it is composed for. */
  wide?: number
  /** How much closer the wheel can go: 0.5 is half the distance. */
  closest?: number
  /** What one looks at from there. */
  detail?: THREE.Vector3
}

export interface View {
  position: THREE.Vector3
  target: THREE.Vector3
  fov: number
  /** How much it moves with the pointer. */
  sway: number
  /** Proportions of the window it is composed for. A narrower one stands further back. */
  wide: number
  tall: number
  near: number
  far: number
  /** Dragging looks around from the middle instead of moving sideways. */
  isInside: boolean
  /** Where one stands just after going through. By default, a little behind. */
  entry?: { position: THREE.Vector3; target: THREE.Vector3 }
  /** Where the wheel goes on from there: closer and closer. Dragging then turns all around. */
  closer?: { position: THREE.Vector3; target: THREE.Vector3; fov: number; /** From 0, far away, to 1. */ reached: number }[]
  /** Where to stand to see one thing from close up. They may move. */
  spots: Map<string, Spot>
  /** Height of the ground, which nobody goes under. */
  floor?: (x: number, z: number) => number
}

/** A place, and everything that can be named in it. */
export class World {
  readonly scene = new THREE.Scene()
  readonly things = new Map<string, Thing>()
  readonly common = { uPools: { value: Array.from({ length: MOST_POOLS }, () => new THREE.Vector4(0, 0, 0, 0)) }, uEverywhere: { value: 0 }, uDark: { value: new THREE.Color(0) } }
  /** Where to look at it from. */
  readonly view: View = { position: new THREE.Vector3(0, 0, 10), target: new THREE.Vector3(), fov: 40, sway: 1, wide: 1.2, tall: 0.62, near: 0.05, far: 1200, isInside: false, spots: new Map() }
  /** Everything is too bright instead of too dark: outlines are grey on white, and naming things brings their colours. */
  isWhite = false
  /** Brush strokes instead of a smooth picture. */
  isPainted = false
  bloom = 0.3
  /** A black that falls over everything, from 0 to 1. */
  veil = 0
  /** What is lent light for a while, without having been named. */
  lends: ((key: string) => boolean | null) | null = null
  /** Something is being played: whatever is still hidden can wait. */
  isShowing = false
  /** Everybody has left: whatever was being played stops. */
  rest: () => void = () => {}
  /** What is heard in there, for whoever has turned the sound on. */
  music: string | null = null
  /** What can be asked for here, with a button or by naming what comes with it. */
  actions: Action[] = []
  /** Something that happens by itself, sooner or later: the key of what it brings. */
  wish: string | null = null
  update: (dt: number, time: number) => void = () => {}
  /** Where there is nothing, any word will do: makes something out of it, and returns what there is to say. */
  sow: ((word: string) => string) | null = null
  /** Live views of another place, for windows and eyes. */
  readonly feeds: { of: PlaceId; camera: THREE.PerspectiveCamera; target: THREE.WebGLRenderTarget }[] = []

  thing(key: string, options: ConstructorParameters<typeof Thing>[2] = {}): Thing {
    const thing = new Thing(this, key, options)
    this.things.set(key, thing)
    return thing
  }

  matter({ color = 0xffffff, map, bump, bumpScale = 1, roughness = 0.8, metalness = 0, emissive = 0, emissiveMap, glow = 1, opacity = 1, isDoubleSided, isAlphaTested }: Matter, reveal?: Reveal): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ color, map: map ?? null, bumpMap: bump ?? null, bumpScale, roughness, metalness, emissive, emissiveMap: emissiveMap ?? null, emissiveIntensity: glow, side: isDoubleSided ? THREE.DoubleSide : THREE.FrontSide })
    if (opacity < 1) Object.assign(material, { transparent: true, opacity, depthWrite: false })
    if (isAlphaTested) material.alphaTest = 0.5
    return this.dress(material, reveal)
  }

  /** Makes any material obey the dark. */
  dress<T extends THREE.Material>(material: T, reveal?: Reveal): T {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.common, reveal)
      const head = `${reveal ? "#define IS_THING\n" : ""}${HEAD}`
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vPlace;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n#ifdef USE_INSTANCING\nvPlace = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif")
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${head}`).replace("#include <opaque_fragment>", REVEAL)
    }
    material.customProgramCacheKey = () => (reveal ? "thing" : "set")
    return material
  }

  /** Something that has no name: walls, ground, sky. */
  set(geometry: THREE.BufferGeometry, look: Matter | THREE.Material, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0]): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, look instanceof THREE.Material ? look : this.matter(look))
    mesh.position.set(...at)
    mesh.rotation.set(...turn)
    mesh.receiveShadow = true
    this.scene.add(mesh)
    if (!(look instanceof THREE.Material) && !look.isInkless) this.ink(mesh, 1)
    return mesh
  }

  /** Gives a mesh the twin that writes its outline. */
  ink(mesh: THREE.Mesh, id: number): void {
    const material = createInk(id)
    const twin = mesh instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(mesh.geometry, material, mesh.count) : new THREE.Mesh(mesh.geometry, material)
    if (mesh instanceof THREE.InstancedMesh && twin instanceof THREE.InstancedMesh) twin.instanceMatrix = mesh.instanceMatrix
    twin.layers.set(INK_LAYER)
    twin.onBeforeRender = () => {}
    mesh.add(twin)
  }

  /** Moves the light of everything towards what it should be. */
  advance(dt: number, time: number, isLit: (key: string) => boolean): void {
    let i = 0
    for (const thing of this.things.values()) {
      const goal = (this.lends?.(thing.key) ?? isLit(thing.key)) ? 1 : 0
      thing.lit = goal ? Math.min(1, thing.lit + dt / 1.5) : Math.max(0, thing.lit - dt / 0.6)
      thing.group.visible = thing.lit > 0
      const eased = thing.lit * thing.lit * (3 - 2 * thing.lit)
      thing.reveal.uLit.value = eased
      thing.group.updateWorldMatrix(true, false)
      thing.reveal.uOrigin.value.copy(thing.heart).applyMatrix4(thing.group.matrixWorld)
      if (i < MOST_POOLS) this.common.uPools.value[i++].set(...thing.reveal.uOrigin.value.toArray(), thing.pool * eased)
      thing.update(dt, time, eased)
      const casts = thing.lit > 0.5
      if (thing.group.userData.casts !== casts) {
        thing.group.userData.casts = casts
        thing.group.traverse((object) => {
          if (!(object instanceof THREE.Mesh) || object.layers.mask !== 1) return
          object.castShadow = casts && !object.userData.isShadeless && !(object.material as THREE.Material).transparent
          object.receiveShadow = true
        })
      }
    }
    this.update(dt, time)
  }
}

const inks = new Map<number, THREE.ShaderMaterial>()
/** Writes the direction of a surface, whose it is, and how far it is. */
function createInk(id: number): THREE.ShaderMaterial {
  let material = inks.get(id)
  if (!material) {
    material = new THREE.ShaderMaterial({
      uniforms: { uId: { value: id } },
      vertexShader: `varying vec3 vNormalView; varying float vDepth;
void main() {
  vec4 place = vec4(position, 1.0); vec3 direction = normal;
  #ifdef USE_INSTANCING
  place = instanceMatrix * place; direction = mat3(instanceMatrix) * direction;
  #endif
  vec4 view = modelViewMatrix * place; vNormalView = normalMatrix * direction; vDepth = -view.z; gl_Position = projectionMatrix * view;
}`,
      fragmentShader: `uniform float uId; varying vec3 vNormalView; varying float vDepth;
void main() { vec3 n = normalize(vNormalView); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(n.xy, uId, vDepth); }`,
      side: THREE.DoubleSide,
    })
    inks.set(id, material)
  }
  return material
}

// Shapes

export const box = (width: number, height: number, depth: number, radius = 0.015): THREE.BufferGeometry => new RoundedBoxGeometry(width, height, depth, 3, Math.min(radius, width / 2.01, height / 2.01, depth / 2.01))
export const rod = (top: number, bottom: number, height: number, sides = 24): THREE.BufferGeometry => new THREE.CylinderGeometry(top, bottom, height, sides)
export const ball = (radius: number, sides = 32): THREE.BufferGeometry => new THREE.SphereGeometry(radius, sides, Math.ceil(sides * 0.7))
export const turned = (profile: [number, number][], sides = 48): THREE.BufferGeometry => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), sides)
export const tube = (points: Vec[], radius: number, sides = 10, steps = points.length * 10): THREE.BufferGeometry => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point))), steps, radius, sides)
export function slab(outline: [number, number][], depth: number, bevel = 0.01, holes: [number, number][][] = []): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))))
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 20 })
}

/** Moves every point of a shape. */
export function mould(geometry: THREE.BufferGeometry, move: (point: THREE.Vector3, i: number) => void): THREE.BufferGeometry {
  const { position } = geometry.attributes
  const point = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    move(point.fromBufferAttribute(position, i), i)
    position.setXYZ(i, point.x, point.y, point.z)
  }
  geometry.computeVertexNormals()
  return geometry
}

export function placeAt(at: Vec, turn: Vec = [0, 0, 0], scale: number | Vec = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale))
}

// Surfaces

export function paint(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void, isColor = true): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext("2d")!)
  const texture = new THREE.CanvasTexture(canvas)
  if (isColor) texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

/** Fine irregularities, for plaster, paper and cloth. */
export function grain(seed: number, scale: number, repeat: number, isWoven = false): THREE.CanvasTexture {
  const random = createRandom(seed)
  const texture = paint(256, 256, (context) => {
    const image = context.createImageData(256, 256)
    for (let i = 0; i < 256 * 256; i++) {
      const [x, y] = [i % 256, Math.floor(i / 256)]
      const weave = isWoven ? (Math.sin((x / 256) * Math.PI * 2 * 48) * Math.sin((y / 256) * Math.PI * 2 * 48) + 1) * 60 : 60
      image.data.set([0, 1, 2].map(() => 90 + weave + random() * scale).concat(255), i * 4)
    }
    context.putImageData(image, 0, 0)
  }, false)
  texture.repeat.set(repeat, repeat)
  return texture
}
