import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { createRandom } from "../../../shared/random.ts"
import { box, rod, turned, tube, type Vec } from "../kit.ts"
import { breathAt, ease, glanceAt, luck, RAISES, reactionOf, swingAt, type Target, wander } from "./battle-acting.ts"
import { AXES, BONE_TEXELS, fingerAxis, Rig, type Side, SIDES, twistOf } from "./battle-bones.ts"
import { beatAt, type Extra, FROM_ABOVE, FROM_BEHIND, gather, GUESTS, type Look, type Mood, moodAt, type Stance } from "./battle-crowd.ts"
import { AIR, LIGHT, type Uniforms } from "./battle-light.ts"
import { createPrintSheet, FACE_TEXELS, peopleMaterial, type Print, PRINTS } from "./battle-looks.ts"
import { Pack, type Place, type ShotKind, type Tape } from "./battle-tape.ts"
import { voiceAt } from "./round.ts"

type Range = [start: number, count: number]
interface ModelHeader {
  name: string
  count: number
  mid: Vec
  half: Vec
  pos: Range
  nrm: Range
  paint: Range
  bone: Range
  weight: Range
  index: Range
  pivots: Vec[]
  eye: Vec
  chin: number
  top: number
  openBy?: number
  open?: Range
  morph?: { scale: number[]; of: Range; by: Range; count: number }
}
interface CastHeader {
  bones: string[]
  parents: number[]
  models: ModelHeader[]
}
interface Standing extends Look {
  slot: number
  at: readonly [x: number, z: number]
  yaw: number
  scale: number
  seed: number
  isHero?: boolean
  name?: string
}

/** Lines of the texture where the poses are written. */
const SLOTS = 128
/** Different ways of standing, for each of the models of the crowd. */
const WAYS = 9
/** What is painted as hair, in the last channel of the paint. */
const HAIR = 3
const { X, Y, Z } = AXES
/** Where the microphone is at rest, and where it points. It was fitted together with the movement. */
const [GRIP, POINTS] = [new THREE.Vector3(-0.5078, 1.0276, 0.2883), new THREE.Vector3(0.3238, 0.511, 0.7963).normalize()]

const turn = (axis: THREE.Vector3, angle: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(axis, angle)
const bend = (pitch: number, yaw: number, roll: number): THREE.Quaternion => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, "YXZ"))
/** People turn to the ring, though not completely. */
const facing = ([x, z]: readonly [number, number]): number => Math.atan2(0.05 - x, -0.35 - z) * 0.86

type Reach = [goal: Vec, pole: Vec]
/** Where hands go, for somebody of 1.75 m seen at rest: across towards that hand, up, forward. Then where the elbow goes. */
const STANCES: Record<Stance, Record<Side, Reach>> = {
  down: { L: [[0.275, 0.83, 0.07], [0.6, 0, -1]], R: [[0.275, 0.83, 0.07], [0.6, 0, -1]] },
  pocket: { L: [[0.235, 0.9, 0.09], [0.9, 0, -0.8]], R: [[0.235, 0.9, 0.09], [0.9, 0, -0.8]] },
  front: { L: [[0.045, 0.93, 0.215], [1, -0.1, -0.25]], R: [[0.02, 0.965, 0.2], [1, -0.1, -0.25]] },
  crossed: { L: [[-0.16, 1.2, 0.225], [0.9, -1, 0.25]], R: [[-0.13, 1.135, 0.2], [0.9, -1, 0.25]] },
  chin: { L: [[-0.11, 1.15, 0.2], [0.8, -1, 0.2]], R: [[-0.02, 1.455, 0.205], [0.55, -1, 0.35]] },
  cheek: { L: [[-0.11, 1.15, 0.2], [0.8, -1, 0.2]], R: [[0.1, 1.5, 0.13], [0.7, -1, 0.3]] },
  heart: { L: [[-0.11, 1.15, 0.19], [0.8, -1, 0.1]], R: [[-0.06, 1.3, 0.185], [0.8, -1, 0]] },
  phone: { L: [[0.02, 1.5, 0.4], [0.6, -1, 0]], R: [[0.06, 1.53, 0.42], [0.6, -1, 0]] },
}
const MOUTH: Reach = [[0.0, 1.5, 0.215], [0.6, -1, 0.3]]
const HEAD: Reach = [[0.13, 1.73, 0.06], [1, 0.25, 0.1]]
const CLAP: Reach = [[0.05, 1.26, 0.34], [1, -0.7, -0.1]]

/** The points he moves when he makes a face: how far they go, and how the light turns on them. */
function createMorphs(header: NonNullable<ModelHeader["morph"]>, pack: Pack<CastHeader>, positions: Float32Array, indices: Uint16Array): { texture: THREE.DataTexture; lines: Float32Array } {
  const [of, by] = [pack.indices(header.of), pack.signed(header.by)]
  const { count, scale } = header
  const lines = new Float32Array(positions.length / 3).fill(-1)
  of.forEach((vertex, i) => (lines[vertex] = i))
  const [across, down] = [64 * scale.length, Math.ceil(count / 64) * 2]
  const data = new Float32Array(across * down * 4)
  const touched: number[] = []
  for (let i = 0; i < indices.length; i += 3) if (lines[indices[i]] >= 0 || lines[indices[i + 1]] >= 0 || lines[indices[i + 2]] >= 0) touched.push(i)
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const normalsOf = (points: Float32Array): Float32Array => {
    const normals = new Float32Array(count * 3)
    for (const i of touched) {
      a.fromArray(points, indices[i] * 3)
      b.fromArray(points, indices[i + 1] * 3).sub(a)
      c.fromArray(points, indices[i + 2] * 3).sub(a)
      b.cross(c)
      for (let k = 0; k < 3; k++) {
        const line = lines[indices[i + k]]
        if (line >= 0) for (let axis = 0; axis < 3; axis++) normals[line * 3 + axis] += b.getComponent(axis)
      }
    }
    for (let line = 0; line < count; line++) a.fromArray(normals, line * 3).normalize().toArray(normals, line * 3)
    return normals
  }
  const still = normalsOf(positions)
  scale.forEach((reach, morph) => {
    const moved = positions.slice()
    const delta = (line: number, axis: number): number => (by[(morph * count + line) * 3 + axis] / 127) * reach
    of.forEach((vertex, line) => { for (let axis = 0; axis < 3; axis++) moved[vertex * 3 + axis] += delta(line, axis) })
    const normals = normalsOf(moved)
    for (let line = 0; line < count; line++) {
      const at = (Math.floor(line / 64) * 2 * across + (line % 64) * scale.length + morph) * 4
      for (let axis = 0; axis < 3; axis++) {
        data[at + axis] = delta(line, axis)
        data[at + across * 4 + axis] = normals[line * 3 + axis] - still[line * 3 + axis]
      }
    }
  })
  const texture = new THREE.DataTexture(data, across, down, THREE.RGBAFormat, THREE.FloatType)
  texture.needsUpdate = true
  return { texture, lines }
}

/** Everybody: the one who speaks, those of the first rows, and the crowd, that shares a few ways of standing. */
export class People {
  readonly group = new THREE.Group()
  /** Those who are not in the way of the lens, for the shots where they are only a blur. */
  readonly others: THREE.Object3D[] = []
  /** What the lamp above him sees of them. */
  readonly shades: THREE.Object3D[] = []
  readonly head = new THREE.Vector3(0, 1.6, -0.6)
  /** Where the lens was a moment ago: he looks into it now and then. */
  readonly lens = new THREE.Vector3(0, 1.6, 1.5)
  /** The camera on somebody's shoulder, in front of the ring. */
  private readonly filming = new THREE.Group()
  private readonly header: CastHeader
  private readonly data: Float32Array
  private readonly poses: THREE.DataTexture
  private readonly hero: Rig
  private readonly props: { bone: number; object: THREE.Object3D }[] = []
  private readonly rigs: { slot: number; rig: Rig; top: number; eye: Vec; stance: Stance; seed: number; warmth: number; isStill: boolean; at: readonly [number, number]; yaw: number; scale: number; name: string; isAlone: boolean }[] = []
  /** Where the first rows are written, to move them from one shot to the next. */
  private readonly marks = new Map<string, { places: THREE.InstancedBufferAttribute; index: number }>()
  private take = -2
  private readonly limbs = { uVoice: { value: 0 }, uBreath: { value: 0 }, uLimbs: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uTrunk: { value: Array.from({ length: 3 }, () => new THREE.Vector3()) } }
  private readonly fingers = new Map<Rig, Record<Side, ReturnType<typeof fingerAxis>>>()

  constructor(buffer: ArrayBuffer, uniforms: Uniforms, count: number, eyes: readonly [x: number, z: number][]) {
    const pack = new Pack<CastHeader>(buffer)
    this.header = pack.header
    const { bones, parents, models } = pack.header
    const width = bones.length * BONE_TEXELS + FACE_TEXELS
    this.data = new Float32Array(width * SLOTS * 4)
    this.poses = new THREE.DataTexture(this.data, width, SLOTS, THREE.RGBAFormat, THREE.FloatType)
    const prints = createPrintSheet()

    const crowds = new Map<string, Standing[]>()
    const place = (model: string, standing: Standing): void => void crowds.set(model, [...(crowds.get(model) ?? []), standing])
    const modelOf = (name: string): ModelHeader => models.find((model) => model.name === name)!
    let slot = 0
    const rigFor = (name: string): Rig => new Rig(bones, parents, modelOf(name).pivots)

    this.hero = rigFor("hero")
    this.fingers.set(this.hero, { L: fingerAxis(this.hero, "L"), R: fingerAxis(this.hero, "R") })
    place("hero", { slot: slot++, at: [0, 0], yaw: 0, scale: 1, seed: 0.3, isHero: true, skin: "#e2ab93", hair: "#5a4230", top: "#c4bfb8", legs: "#15161a", print: "scrawl" })

    const random = createRandom(33)
    const sit = (name: string, seed: number, stance: Stance, more: Partial<(typeof this.rigs)[number]> = {}): number => {
      const { top, eye } = modelOf(name)
      const rig = rigFor(name)
      this.fingers.set(rig, { L: fingerAxis(rig, "L"), R: fingerAxis(rig, "R") })
      this.rigs.push({ slot, rig, top, eye, stance, seed, warmth: 0.4 + seed * 0.6, isStill: false, at: [0, -1.6], yaw: 0, scale: 1, name: "", isAlone: false, ...more })
      return slot++
    }
    for (const guest of GUESTS) {
      const { at, eyes: height, model, stance, warmth, isStill = false, name } = guest
      const [yaw, scale, seed] = [facing(at), height / modelOf(model).eye[1], random()]
      place(model, { ...guest, slot: sit(model, seed, stance, { warmth, isStill, at, yaw, scale, name, isAlone: true }), yaw, scale, seed })
    }
    const ways = new Map<string, number[]>()
    const manners: Stance[] = ["down", "crossed", "front", "down", "heart", "pocket", "crossed", "down", "chin", "front"]
    const extras: Extra[] = gather(count, eyes)
    for (const extra of extras) {
      const isSimple = /^[mw]\d$/.test(extra.model)
      if (!ways.has(extra.model)) ways.set(extra.model, Array.from({ length: isSimple ? WAYS : 1 }, () => sit(extra.model, random(), manners[slot % manners.length])))
      const choices = ways.get(extra.model)!
      place(extra.model, { ...extra, slot: choices[Math.floor(extra.seed * choices.length)] })
    }
    if (slot > SLOTS) throw new Error(`Trop de poses : ${slot}`)

    for (const [name, standing] of crowds) {
      const meshes = this.createMeshes(pack, modelOf(name), standing, uniforms, prints)
      if (name === "hero") this.group.add(...meshes)
      else this.others.push(...meshes)
    }
    this.equip(uniforms)
    this.group.add(...this.others)
  }

  private createMeshes(pack: Pack<CastHeader>, model: ModelHeader, standing: Standing[], uniforms: Uniforms, prints: THREE.Texture): THREE.Mesh[] {
    const shape = new THREE.InstancedBufferGeometry()
    const { mid, half, count } = model
    const positions = Float32Array.from(pack.shorts(model.pos), (value, i) => mid[i % 3] + (value / 32767) * half[i % 3])
    const indices = pack.indices(model.index)
    shape.setIndex(new THREE.BufferAttribute(indices, 1))
    shape.setAttribute("position", new THREE.BufferAttribute(positions, 3))
    shape.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(pack.signed(model.nrm), (value) => value / 127), 3))
    shape.setAttribute("aPaint", new THREE.BufferAttribute(pack.bytes(model.paint), 4, true))
    shape.setAttribute("aBone", new THREE.BufferAttribute(pack.bytes(model.bone), 4))
    shape.setAttribute("aWeight", new THREE.BufferAttribute(pack.bytes(model.weight), 4, true))
    let morphs: { texture: THREE.DataTexture; count: number } | undefined
    const isHero = model.name === "hero"
    if (isHero) this.sew(shape)
    if (model.morph) {
      const { texture, lines } = createMorphs(model.morph, pack, positions, indices)
      morphs = { texture, count: model.morph.scale.length }
      shape.setAttribute("aMorph", new THREE.BufferAttribute(lines, 1))
    } else {
      const open = model.open && pack.signed(model.open)
      shape.setAttribute("aOpen", new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => (open ? (open[i] / 127) * (model.openBy ?? 0) : 0)), 3))
    }
    const many = (size: number, read: (one: Standing) => number[]): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(standing.flatMap(read)), size)
    const tint = (color: string): number[] => new THREE.Color(color).toArray()
    const places = many(4, ({ at, yaw, scale }) => [...at, yaw, scale])
    shape.setAttribute("aPlace", places)
    standing.forEach(({ name }, index) => name && this.marks.set(name, { places, index }))
    shape.setAttribute("aWho", many(4, ({ slot, seed, print = "plain", isHero }) => [slot, seed, PRINTS.indexOf(print as Print), isHero ? 1 : 0]))
    shape.setAttribute("aSkin", many(3, ({ skin }) => tint(skin)))
    shape.setAttribute("aHair", many(3, ({ hair }) => tint(hair)))
    shape.setAttribute("aTop", many(3, ({ top }) => tint(top)))
    shape.setAttribute("aLegs", many(3, ({ legs }) => tint(legs)))
    shape.instanceCount = standing.length
    // Where the lips are, for those who smile
    const paint = shape.getAttribute("aPaint").array
    let [wide, sum, lips] = [0, 0, 0]
    for (let i = 0; i < count; i++) {
      if (paint[i * 4] < 128 || paint[i * 4 + 3] !== 0) continue
      wide = Math.max(wide, Math.abs(positions[i * 3]))
      sum += positions[i * 3 + 1]
      lips++
    }
    const mouth: [number, number] = [wide, sum / Math.max(1, lips)]
    // Those of the back rows are never seen from close by.
    const isFar = /^[mw]\d$/.test(model.name) && !standing.some(({ name }) => name)
    const options = { uniforms, mouth, poses: this.poses, prints, eye: model.eye, top: model.top, morphs, limbs: isHero ? this.limbs : undefined }
    const mesh = new THREE.Mesh(shape, peopleMaterial(options, this.header.bones.length, "all", isFar))
    if (isHero) this.shades.push(new THREE.Mesh(shape, peopleMaterial(options, this.header.bones.length, "shade")))
    mesh.name = model.name
    const paints = shape.getAttribute("aPaint").array
    const hair = [...shape.index!.array].filter((_, i, all) => paints[all[i - (i % 3)] * 4 + 3] === HAIR)
    if (!hair.length) return [mesh]
    const skull = new THREE.InstancedBufferGeometry()
    for (const [name, attribute] of Object.entries(shape.attributes)) skull.setAttribute(name, attribute)
    skull.instanceCount = standing.length
    skull.setIndex(new THREE.BufferAttribute(new Uint16Array(hair), 1))
    shape.setIndex(new THREE.BufferAttribute(new Uint16Array([...shape.index!.array].filter((_, i, all) => paints[all[i - (i % 3)] * 4 + 3] !== HAIR)), 1))
    const locks = new THREE.Mesh(skull, peopleMaterial(options, this.header.bones.length, "hair", isFar))
    locks.renderOrder = 1
    return [mesh, locks]
  }

  /** His sleeves only follow the upper arm; how the elbow bends them is worked out by the shader. */
  private sew(shape: THREE.BufferGeometry): void {
    const [paint, bones, weights] = ["aPaint", "aBone", "aWeight"].map((name) => shape.getAttribute(name).array as Uint8Array)
    const names = this.header.bones
    const held = new Float32Array(paint.length / 4)
    const own = bones.slice()
    for (let i = 0; i < own.length; i++) {
      const vertex = i >> 2
      if (paint[vertex * 4 + 3] !== 1) continue
      const [, part, side] = /^(arm|fore)B?([LR])$/.exec(names[own[i]]) ?? []
      if (!part) continue
      if (part === "fore") own[i] = names.indexOf(`armB${side}`)
      held[vertex] += weights[i] / 255
    }
    // Up there, where only the shirt is seen, the arm takes less room, then none at all.
    const points = shape.getAttribute("position").array as Float32Array
    const isHidden = new Uint8Array(held.length)
    const [point, foot] = [new THREE.Vector3(), new THREE.Vector3()]
    for (const side of SIDES) {
      const [shoulder, elbow] = [`arm${side}`, `fore${side}`].map((name) => this.hero.pivots[this.hero.bone(name)])
      const [size, along] = [elbow.distanceTo(shoulder), elbow.clone().sub(shoulder).normalize()]
      const isUpper = (vertex: number): boolean => [0, 1, 2, 3].some((k) => weights[vertex * 4 + k] > 100 && names[bones[vertex * 4 + k]].startsWith("arm") && names[bones[vertex * 4 + k]].endsWith(side))
      for (let vertex = 0; vertex < held.length; vertex++) {
        if (paint[vertex * 4 + 3] !== 0 || !isUpper(vertex)) continue
        const at = point.fromArray(points, vertex * 3).sub(shoulder).dot(along)
        if (at < size * 0.52) isHidden[vertex] = 1
        foot.copy(shoulder).addScaledVector(along, at)
        const room = 0.014 + 0.04 * ease(0.3, 0.7, at / size)
        point.fromArray(points, vertex * 3).sub(foot)
        if (point.length() > room) point.setLength(room).add(foot).toArray(points, vertex * 3)
      }
    }
    const index = shape.index!.array
    const shown: number[] = []
    for (let i = 0; i < index.length; i += 3) if (!(isHidden[index[i]] && isHidden[index[i + 1]] && isHidden[index[i + 2]])) shown.push(index[i], index[i + 1], index[i + 2])
    shape.setIndex(new THREE.BufferAttribute(new Uint16Array(shown), 1))
    shape.setAttribute("aBone", new THREE.BufferAttribute(own, 4))
    shape.setAttribute("aHeld", new THREE.BufferAttribute(held, 1))
  }

  /** What he wears and what he holds. Each thing is hung on a bone, where it is at rest. */
  private equip(uniforms: Uniforms): void {
    const material = (color: string, gloss: number): THREE.ShaderMaterial => new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uColor: { value: new THREE.Color(color) }, uGloss: { value: gloss } },
      vertexShader: "varying vec3 vN, vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `uniform vec3 uColor; uniform float uGloss; varying vec3 vN, vW;
${AIR}
${LIGHT}
void main() { vec3 n = normalize(vN), view = normalize(cameraPosition - vW); Light l = lightAt(n, view, vW, 0.0, 1.0, 1.0); vec3 color = paintedWith(l, uColor, uColor * 0.4);
  float shine = pow(max(0.0, dot(n, normalize(view + normalize(uKey - vW)))), 30.0); color += vec3(1.0, 0.9, 0.75) * smoothstep(0.4, 0.5, shine) * uGloss * l.pool;
  leave(l.line * 0.25 + 0.02, vW); gl_FragColor = vec4(through(color, cameraPosition, vW) * uShow, 1.0); }`,
    })
    const hang = (bone: string, geometry: THREE.BufferGeometry, look: THREE.ShaderMaterial): void => {
      const object = new THREE.Mesh(geometry, look)
      object.matrixAutoUpdate = false
      this.props.push({ bone: this.hero.bone(bone), object })
      this.group.add(object)
    }
    const along = (geometry: THREE.BufferGeometry, at: THREE.Vector3, way: THREE.Vector3): THREE.BufferGeometry => geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, way)).translate(at.x, at.y, at.z)
    const rubber = material("#0a0a0c", 0.35)
    hang("handR", along(turned([[0, -0.15], [0.0135, -0.148], [0.0145, -0.1], [0.0162, 0], [0.0175, 0.035], [0.0225, 0.066]], 22), GRIP, POINTS), rubber)
    hang("handR", along(turned([[0.0225, 0.065], [0.0245, 0.071], [0.0252, 0.088], [0.0245, 0.104], [0.0196, 0.118], [0.0104, 0.1255], [0, 0.127]], 24), GRIP, POINTS), material("#141417", 0.8))
    for (const [side, color, size] of [["R", "#d9d7d2", 0.031], ["L", "#101014", 0.0315]] as const) {
      const [elbow, wrist] = [`fore${side}`, `hand${side}`].map((name) => this.hero.pivots[this.hero.bone(name)])
      const way = wrist.clone().sub(elbow).normalize()
      const at = wrist.clone().addScaledVector(way, side === "R" ? -0.052 : -0.03)
      hang(`foreB${side}`, along(turned([[size, -0.009], [size + 0.0035, -0.007], [size + 0.0035, 0.007], [size, 0.009]], 26), at, way), material(color, side === "R" ? 0.05 : 0.7))
    }
    const shell = [box(0.13, 0.15, 0.3).translate(0, 0.02, 0.36), box(0.045, 0.03, 0.26).translate(0, 0.14, 0.36), box(0.02, 0.09, 0.12).translate(-0.12, 0.06, 0.34), box(0.1, 0.12, 0.13).translate(0, 0.02, 0.15), rod(0.052, 0.058, 0.17, 20).rotateX(Math.PI / 2).translate(0, 0.02, 0.59), box(0.17, 0.12, 0.02).translate(0, 0.02, 0.69)]
    this.filming.add(new THREE.Mesh(mergeGeometries(shell.map((part) => (part.index ? part.toNonIndexed() : part)))!, material("#070708", 0.05)))
    this.group.add(this.filming)
    const ear: Vec = [0.0885, 1.602, 0.032]
    /** His head is larger than the one of the model, and what hangs on it with it. */
    const grown = (part: THREE.BufferGeometry): THREE.BufferGeometry => part.translate(0, -1.545, -0.02).scale(1.09, 1.09, 1.09).translate(0, 1.545, 0.02)
    for (const side of [-1, 1]) {
      hang("head", grown(new THREE.TorusGeometry(0.0085, 0.0014, 8, 24).rotateY(Math.PI / 2).translate(side * ear[0], ear[1] - 0.007, ear[2])), material("#c9ccd4", 1.2))
      hang("head", grown(tube([[side * 0.083, 1.634, 0.046], [side * 0.092, 1.626, 0.036], [side * 0.093, 1.602, 0.02], [side * 0.082, 1.566, 0.004], [side * 0.066, 1.53, -0.012]], 0.0013, 6)), rubber)
    }
  }

  /** The first rows take their places. They are not quite the same for the camera of the front, for the one behind him, and for each flight of the crane. */
  private settle(kind: ShotKind, time: number): void {
    const flight = kind === "H" || kind === "C" ? (time < 80 ? 0 : time < 135 ? 1 : 2) : -1
    const take = kind === "B" ? 3 : flight
    if (take === this.take) return
    this.take = take
    for (const one of this.rigs) {
      const mark = this.marks.get(one.name)
      const guest = GUESTS.find(({ name }) => name === one.name)
      if (!mark || !guest) continue
      one.at = (flight >= 0 ? FROM_ABOVE[one.name]?.[flight] : kind === "B" ? FROM_BEHIND[one.name] : undefined) ?? guest.at
      one.yaw = facing(one.at)
      mark.places.setXYZ(mark.index, ...one.at, one.yaw)
      mark.places.needsUpdate = true
    }
    this.filming.visible = flight >= 0
    if (flight < 0) return
    const [x, z] = FROM_ABOVE.operator[flight]
    this.filming.position.set(x, 1.6, z)
  }

  /** Moves everybody. The time is the one of the round; the clock never stops. */
  update(tape: Tape, place: Place, time: number, clock: number): void {
    this.settle(tape.shots[place.shot].kind, time)
    this.speak(tape, place, time, clock)
    if (this.filming.visible) this.filming.lookAt(this.head)
    for (const one of this.rigs) this.listen(one, time, clock)
    this.poses.needsUpdate = true
  }

  private face(slot: number, values: number[]): void {
    this.data.set(values, ((slot + 1) * (this.header.bones.length * BONE_TEXELS + FACE_TEXELS) - FACE_TEXELS) * 4)
  }
  private write(rig: Rig, slot: number): void {
    rig.write(this.data, slot * (this.header.bones.length * BONE_TEXELS + FACE_TEXELS) * 4)
  }

  /** Closes the fingers: the first joints, then the others. */
  private close(rig: Rig, side: Side, near: number, far: number, thumb: number): void {
    const { across, along } = this.fingers.get(rig)![side]
    rig.set(rig.bone(`fingA${side}`), turn(across, near))
    rig.set(rig.bone(`fingB${side}`), turn(across, far))
    rig.set(rig.bone(`thumb${side}`), turn(along, thumb * (side === "L" ? 1 : -1)))
  }

  /** The hand that holds the microphone: the fingers go round it, the thumb lies on it. Worked out on the hand itself. */
  private grasp(): void {
    const { hero: rig } = this
    const { across, along, palm } = this.fingers.get(rig)!.R
    const round = across.clone().addScaledVector(palm, 0.2).normalize()
    rig.set(rig.bone("fingAR"), turn(round, 1))
    rig.set(rig.bone("fingBR"), turn(round, 1.3))
    const thumb = along.clone().add(round).multiplyScalar(-0.3)
    rig.set(rig.bone("thumbR"), turn(thumb.clone().normalize(), thumb.length()))
  }

  private speak(tape: Tape, place: Place, time: number, clock: number): void {
    const { hero: rig } = this
    const [local, spot] = [new THREE.Quaternion(), new THREE.Vector3()]
    tape.bones.forEach((name, i) => {
      const bone = rig.bone(name)
      tape.turn(i, place, local)
      if (name === "hips") {
        tape.hips(place, rig.places[bone])
        rig.hold(bone, local)
        return
      }
      const side = name.at(-1) as Side
      if (name.startsWith("arm")) {
        // The shoulder only takes half of the twist, the rest is for the elbow.
        const axis = rig.pivots[rig.bone(`fore${side}`)].clone().sub(rig.pivots[bone]).normalize()
        const twist = twistOf(local, axis)
        rig.set(bone, local)
        rig.set(rig.bone(`armB${side}`), new THREE.Quaternion())
        const half = new THREE.Quaternion().slerpQuaternions(new THREE.Quaternion(), twist.invert(), 0.5)
        rig.turns[bone].multiply(half)
      } else if (name.startsWith("hand")) {
        const fore = rig.bone(`fore${side}`)
        const axis = rig.pivots[bone].clone().sub(rig.pivots[fore]).normalize()
        rig.set(rig.bone(`foreB${side}`), new THREE.Quaternion().slerpQuaternions(new THREE.Quaternion(), twistOf(local, axis), 0.6))
        rig.set(bone, local)
      } else {
        rig.set(bone, local)
      }
    })
    // Legs
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.turns[rig.bone("hips")])
    SIDES.forEach((side, i) => {
      const yaw = tape.foot(i, place, spot)
      const foot = rig.bone(`foot${side}`)
      const lift = spot.y
      spot.y += rig.pivots[foot].y
      rig.reach(`leg${side}`, spot, facing.clone().addScaledVector(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), 1))
      rig.hold(foot, turn(Y, yaw).multiply(turn(X, lift * 4)))
    })
    this.grasp()
    const [index, others] = tape.grip(place)
    this.close(rig, "L", 0.12 + (index * 0.35 + others * 0.65) * 1.05, 0.16 + others * 1.15, others * 0.4)

    // What the shirt has to know
    SIDES.forEach((side, i) => ["arm", "fore", "hand"].forEach((name, k) => this.limbs.uLimbs.value[i * 3 + k].copy(rig.places[rig.bone(name + side)])))
    const [middle, left, ahead] = this.limbs.uTrunk.value
    const chest = rig.bone("chest")
    rig.at(chest, spot.copy(rig.pivots[chest]).setX(0).setZ(0.01), middle)
    left.copy(X).applyQuaternion(rig.turns[chest])
    ahead.copy(Z).applyQuaternion(rig.turns[chest])

    const { open, wide, round, voice } = tape.speech(time)
    // On the words he shouts, everything opens.
    const loud = ease(0.45, 0.95, voiceAt(time))
    const mouth = Math.min(1.25, open * (0.72 + 0.75 * loud))
    this.limbs.uVoice.value = loud
    this.limbs.uBreath.value = breathAt(time)
    rig.set(rig.bone("jaw"), turn(X, mouth * 0.13))
    this.write(rig, 0)
    const head = rig.bone("head")
    this.head.copy(rig.at(head, spot.set(0, 1.67, 0.042), new THREE.Vector3()))
    const [gazeX, gazeY, jump] = this.gaze(rig.turns[head], time, clock, tape.shots[place.shot].kind === "P")
    // Eyes blink, more often when they change their mind, and close for a moment on the words he pushes.
    const lap = (clock * 0.31) % 1
    const blink = Math.max(ease(0.93, 0.96, lap) * ease(1, 0.965, lap), jump * 0.9, ease(0.75, 1, voice) * 0.35)
    const push = ease(0.35, 0.85, voice)
    const mind = wander(time * 1.7, 0.4)
    const raise = Math.max(0.12, ease(0.05, 0.55, mind)) * (0.45 + 0.85 * push)
    const anger = ease(0.1, -0.45, mind) * (0.5 + 0.75 * push) + 0.12
    this.face(0, [gazeX, gazeY, mouth * 0.92, blink * 0.85, Math.min(1.1, wide * 0.8 + mouth * 0.2 + loud * 0.15), wide * 0.4, blink, Math.min(1.2, anger), Math.min(1.25, raise), 0.15 + loud * 0.75, round * (1 - loud * 0.5), 0])
    const matrix = new THREE.Matrix4()
    for (const { bone, object } of this.props) {
      const pivot = rig.pivots[bone]
      matrix.makeTranslation(-pivot.x, -pivot.y, -pivot.z)
      object.matrix.makeRotationFromQuaternion(rig.turns[bone]).setPosition(rig.places[bone]).multiply(matrix)
    }
  }

  /** Where his eyes go, seen from his head, and whether they are jumping. */
  private gaze(head: THREE.Quaternion, time: number, clock: number, isClose: boolean): [x: number, y: number, jump: number] {
    const { from, to, amount, index } = glanceAt(time, isClose)
    const back = head.clone().invert()
    const seen = (who: Target): [number, number] => {
      const iren = this.rigs.find(({ name }) => name === "iren")!
      const guest = this.rigs[Math.floor(luck(0.83, index) * 12)]
      const [{ at, eye, scale }, goal] = [who === "iren" ? iren : guest, new THREE.Vector3()]
      if (who === "lens") goal.copy(this.lens)
      else goal.set(at[0], eye[1] * scale, at[1])
      goal.sub(this.head).applyQuaternion(back).normalize()
      // What is behind him is only looked for with the corner of the eye.
      const ahead = Math.max(0.55, goal.z)
      return [Math.max(-0.52, Math.min(0.52, goal.x / ahead)), Math.max(-0.3, Math.min(0.26, goal.y / ahead))]
    }
    const [a, b] = [seen(from), seen(to)]
    const mix = (i: 0 | 1): number => a[i] + (b[i] - a[i]) * amount + wander(clock * 3, 0.7 + i * 0.4) * 0.018
    return [mix(0), mix(1), from === to ? 0 : 1 - Math.abs(amount * 2 - 1)]
  }

  /** Somebody who listens, and cannot always keep still. */
  private listen({ slot, rig, top, eye, stance, seed, warmth, isStill, at, yaw, scale, name, isAlone }: (typeof this.rigs)[number], time: number, clock: number): void {
    const own = (n: number): number => luck(seed, n)
    const mood: Mood = moodAt(time - seed * 0.45)
    const unit = top / 1.75
    const beat = beatAt(time)
    const nod = mood.nod * (isStill ? 0.15 : 0.35 + warmth * 0.65) * Math.pow(0.5 + 0.5 * Math.cos((beat / 2 + seed * 0.12) * Math.PI * 2), 2)
    const thrill = isStill ? 0 : ease(own(1) * 0.9, own(1) * 0.9 + 0.2, mood.up * (0.3 + warmth * 0.6))
    const gasp = ease(own(2), own(2) + 0.15, mood.shock * (name === "host" ? 1.1 : 0.4 + warmth * 0.5))
    const reaction = reactionOf(seed, time - own(18) * 0.5, mood.shock, isStill)
    const applause = isStill ? 0 : ease(own(3) * 0.8, own(3) * 0.8 + 0.2, mood.clap) * (1 - thrill)
    const jump = thrill * 0.018 * Math.abs(Math.sin(beat * Math.PI * 0.5 + seed * 2))

    // The hips go from one foot to the other.
    const shift = wander(clock * 0.5, seed)
    const hips = rig.bone("hips")
    rig.places[hips].copy(rig.pivots[hips]).add(new THREE.Vector3(shift * 0.028, -0.006 - Math.abs(shift) * 0.006 + jump, 0.008 * wander(clock * 0.7, seed + 0.3))).multiplyScalar(1)
    rig.hold(hips, bend(0, shift * 0.04, shift * -0.022))
    const laugh = reaction.shake * Math.sin(clock * 21 + seed * 9)
    const lean = gasp * (own(4) > 0.5 ? 0.1 : -0.07) + nod * 0.025
    rig.set(rig.bone("spine"), bend(lean * 0.5, wander(clock * 0.4, seed + 0.6) * 0.05, shift * 0.02))
    rig.set(rig.bone("chest"), bend(lean * 0.5 + 0.012 * Math.sin(clock * 1.5 + seed * 20) + reaction.shake * 0.05 + laugh * 0.012, wander(clock * 0.33, seed + 0.8) * 0.05, shift * 0.018 - thrill * 0.03 * Math.sin(beat * Math.PI * 0.5)))

    // Everybody looks at the one who speaks.
    let [side, height] = [wander(clock * 0.35, seed + 0.1) * 0.08, 0]
    if (isAlone) {
      const [dx, dz] = [this.head.x - at[0], this.head.z - at[1]]
      const toward = Math.atan2(dx, dz) - yaw
      side += Math.max(-1.15, Math.min(1.15, Math.atan2(Math.sin(toward), Math.cos(toward))))
      height = Math.atan2(this.head.y - eye[1] * scale, Math.max(0.45, Math.hypot(dx, dz)))
    }
    // The eyes finish what the neck has begun.
    const eyes = isAlone ? side * 0.22 : 0
    side += reaction.turn
    const pitch = -height * 0.75 + nod * 0.15 - thrill * 0.12 + wander(clock * 0.5, seed + 0.45) * 0.035
    rig.set(rig.bone("neck"), bend(pitch * 0.4, side * 0.4, 0))
    rig.set(rig.bone("head"), bend(pitch * 0.6 - laugh * 0.02, side * 0.55, wander(clock * 0.31, seed + 0.9) * 0.07 + reaction.tilt))
    rig.follow(rig.bone("jaw"))

    const chest = rig.bone("chest")
    const manner = RAISES[Math.floor(own(7) * RAISES.length)]
    const [goal, pole, point] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    SIDES.forEach((hand, i) => {
      const sign = i ? -1 : 1
      const isMain = own(6) > 0.5 === !i
      let reach = STANCES[stance][hand]
      if (name === "iren") reach = mixReach(reach, STANCES.cheek[hand], ease(9.6, 10.6, time) * ease(15.6, 14.2, time) + ease(105.4, 106.2, time) * ease(109.6, 108.6, time))
      if (name === "word") reach = mixReach(reach, STANCES.down[hand], ease(14, 16, time) * ease(187, 185, time))
      const raised = thrill * (isMain || manner.isBoth ? 1 : 0)
      const swing = swingAt(manner, beat, own(9) + (isMain ? 0 : 0.5 * own(8)))
      const tall = 0.93 + 0.1 * own(10)
      const high: Reach = [[manner.goal[0] + manner.swing[0] * swing + 0.07 * (own(11) - 0.5), manner.goal[1] * tall + manner.swing[1] * swing, manner.goal[2] + manner.swing[2] * swing + 0.12 * (own(19) - 0.5)], manner.pole]
      const mouthful = gasp * (own(12) < 0.34 ? 1 : 0) * (own(13) < 0.35 || isMain ? 1 : 0)
      const upset = gasp * (own(12) > 0.95 ? 1 : 0)
      const beatHands = 0.5 + 0.5 * Math.sin(clock * (15 + own(14) * 4) + seed * 9)
      reach = mixReach(reach, MOUTH, mouthful)
      reach = mixReach(reach, HEAD, upset)
      reach = mixReach(reach, [[CLAP[0][0] + 0.07 * beatHands, CLAP[0][1] + (hand === "L" ? 0 : 0.025), CLAP[0][2]], CLAP[1]], applause)
      reach = mixReach(reach, high, raised)
      const [to, elbow] = reach
      const drift = wander(clock * 0.55, seed + i * 0.37) * 0.012
      const shoulder = rig.bone(`clav${hand}`)
      rig.set(shoulder, turn(Z, sign * (raised * 0.42 * ease(1.5, 1.85, manner.goal[1]) + upset * 0.2)))
      point.set(to[0] * sign * unit + drift, (to[1] + drift) * unit, to[2] * unit + (top > 1.8 ? 0.006 : 0))
      rig.at(chest, point, goal)
      pole.set(elbow[0] * sign, elbow[1], elbow[2]).applyQuaternion(rig.turns[chest])
      rig.reach(`arm${hand}`, goal, pole)
      rig.follow(rig.bone(`armB${hand}`))
      const wrist = rig.bone(`hand${hand}`)
      rig.follow(rig.bone(`foreB${hand}`))
      rig.follow(wrist)
      const curl = raised > 0.4 ? manner.curl : applause ? 0.08 : stance === "crossed" || stance === "front" ? 0.95 : 0.5
      this.close(rig, hand, curl, curl * 1.2, 0.1)
    })
    const forward = new THREE.Vector3(0.12, 0, 1)
    for (const hand of SIDES) {
      const foot = rig.bone(`foot${hand}`)
      const out = hand === "L" ? 0.16 : -0.16
      point.copy(rig.pivots[foot])
      point.y += jump * 0.8
      rig.reach(`leg${hand}`, point, forward.set(out, 0, 1))
      rig.hold(foot, turn(Y, out))
    }
    this.write(rig, slot)
    const isTalking = Math.max(mood.shout * ease(own(16) * 0.8, own(16) * 0.8 + 0.2, mood.shout) * (0.5 + 0.5 * Math.sin(clock * 5 + seed * 30)), gasp * 0.3)
    const blink = ease(0.955, 0.975, (clock * (0.2 + own(17) * 0.12) + seed) % 1) * ease(1, 0.98, (clock * (0.2 + own(17) * 0.12) + seed) % 1)
    this.face(slot, [eyes + reaction.turn * 0.3 + wander(clock * 1.9, seed + 0.2) * 0.04, height * 0.25, isStill ? 0.02 : Math.max(isTalking * 0.8, reaction.open), Math.max(blink, reaction.squint), reaction.smile, Math.max(0, reaction.brow), Math.max(0, -reaction.brow), 0])
  }
}

function mixReach(from: Reach, to: Reach, amount: number): Reach {
  if (amount <= 0) return from
  if (amount >= 1) return to
  const mix = (a: Vec, b: Vec): Vec => [a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount + Math.sin(amount * Math.PI) * 0.05]
  return [mix(from[0], to[0]), mix(from[1], to[1])]
}
