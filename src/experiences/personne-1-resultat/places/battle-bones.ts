import * as THREE from "three"
import type { Vec } from "../kit.ts"

export type Side = "L" | "R"
export const SIDES: readonly Side[] = ["L", "R"]
const [X, Y, Z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)]
/** Texels a bone takes: the three lines of its matrix. */
export const BONE_TEXELS = 3

const basis = (along: THREE.Vector3, across: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion => {
  const third = new THREE.Vector3().crossVectors(along, across)
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, across, third))
}

/** The part of a turn that goes round an axis. */
export function twistOf(turn: THREE.Quaternion, axis: THREE.Vector3, out = new THREE.Quaternion()): THREE.Quaternion {
  const along = turn.x * axis.x + turn.y * axis.y + turn.z * axis.z
  out.set(axis.x * along, axis.y * along, axis.z * along, turn.w)
  return out.lengthSq() < 1e-9 ? out.identity() : out.normalize()
}

/** Two bones and the joint in the middle. */
interface Limb {
  bones: [upper: number, lower: number, end: number]
  lengths: [number, number]
  /** How each bone is turned at rest, seen from its own direction and from the hinge. */
  rest: [THREE.Quaternion, THREE.Quaternion]
}

/** A skeleton: every bone is turned from the hips to the tips, then written down for the shaders. */
export class Rig {
  readonly turns: THREE.Quaternion[]
  readonly places: THREE.Vector3[]
  readonly pivots: THREE.Vector3[]
  readonly names: ReadonlyMap<string, number>
  private readonly parents: readonly number[]
  private readonly limbs = new Map<string, Limb>()
  private readonly offset = new THREE.Vector3()

  constructor(names: readonly string[], parents: readonly number[], pivots: readonly Vec[]) {
    this.names = new Map(names.map((name, i) => [name, i]))
    this.parents = parents
    this.pivots = pivots.map((pivot) => new THREE.Vector3(...pivot))
    this.turns = names.map(() => new THREE.Quaternion())
    this.places = this.pivots.map((pivot) => pivot.clone())
    for (const side of SIDES) {
      this.limbs.set(`arm${side}`, this.limb([`arm${side}`, `fore${side}`, `hand${side}`]))
      this.limbs.set(`leg${side}`, this.limb([`thigh${side}`, `shin${side}`, `foot${side}`], X))
    }
  }

  bone(name: string): number {
    const index = this.names.get(name)
    if (index === undefined) throw new Error(`Os inconnu : ${name}`)
    return index
  }

  private limb(names: [string, string, string], hinge?: THREE.Vector3): Limb {
    const bones = names.map((name) => this.bone(name)) as Limb["bones"]
    const [upper, lower] = [0, 1].map((i) => this.pivots[bones[i + 1]].clone().sub(this.pivots[bones[i]]))
    const lengths: Limb["lengths"] = [upper.length(), lower.length()]
    upper.normalize()
    lower.normalize()
    const across = hinge?.clone() ?? new THREE.Vector3().crossVectors(upper, lower).normalize()
    const rest = [upper, lower].map((way) => {
      const flat = across.clone().addScaledVector(way, -across.dot(way)).normalize()
      return basis(way, flat, new THREE.Quaternion()).invert()
    }) as Limb["rest"]
    return { bones, lengths, rest }
  }

  /** Turns a bone compared with the one that carries it, which has to be in place already. */
  set(bone: number, turn: THREE.Quaternion): void {
    this.turns[bone].multiplyQuaternions(this.turns[this.parents[bone]], turn)
    this.carry(bone)
  }

  /** Turns a bone whatever the one that carries it does. */
  hold(bone: number, turn: THREE.Quaternion): void {
    this.turns[bone].copy(turn)
    this.carry(bone)
  }

  /** Follows without moving by itself. */
  follow(bone: number): void {
    this.turns[bone].copy(this.turns[this.parents[bone]])
    this.carry(bone)
  }

  private carry(bone: number): void {
    const parent = this.parents[bone]
    if (parent >= 0) this.at(parent, this.pivots[bone], this.places[bone])
  }

  /** Where a point of the body at rest is now. */
  at(bone: number, point: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(point).sub(this.pivots[bone]).applyQuaternion(this.turns[bone]).add(this.places[bone])
  }

  /** Takes a hand or a foot somewhere. The elbow or the knee goes towards the pole. */
  reach(name: "armL" | "armR" | "legL" | "legR", goal: THREE.Vector3, pole: THREE.Vector3): void {
    const { bones: [upper, lower, end], lengths: [a, b], rest } = this.limbs.get(name)!
    this.carry(upper)
    const from = this.places[upper]
    const way = goal.clone().sub(from)
    const distance = Math.min((a + b) * 0.9985, Math.max(Math.abs(a - b) * 1.05, way.length()))
    way.normalize()
    const side = pole.clone().addScaledVector(way, -pole.dot(way))
    if (side.lengthSq() < 1e-8) side.copy(Y).addScaledVector(way, -way.y)
    side.normalize()
    const hinge = new THREE.Vector3().crossVectors(side, way)
    const cos = Math.min(1, Math.max(-1, (a * a + distance * distance - b * b) / (2 * a * distance)))
    const first = way.clone().multiplyScalar(cos).addScaledVector(side, Math.sqrt(1 - cos * cos))
    const second = way.clone().multiplyScalar(distance).addScaledVector(first, -a).normalize()
    basis(first, hinge, this.turns[upper]).multiply(rest[0])
    this.carry(lower)
    basis(second, hinge, this.turns[lower]).multiply(rest[1])
    this.carry(end)
  }

  /** Writes the matrices, three texels a bone, ready to be multiplied by the points at rest. */
  write(data: Float32Array, start: number): void {
    for (let bone = 0; bone < this.turns.length; bone++) {
      const { x, y, z, w } = this.turns[bone]
      const o = start + bone * BONE_TEXELS * 4
      data[o] = 1 - 2 * (y * y + z * z)
      data[o + 1] = 2 * (x * y - z * w)
      data[o + 2] = 2 * (x * z + y * w)
      data[o + 4] = 2 * (x * y + z * w)
      data[o + 5] = 1 - 2 * (x * x + z * z)
      data[o + 6] = 2 * (y * z - x * w)
      data[o + 8] = 2 * (x * z - y * w)
      data[o + 9] = 2 * (y * z + x * w)
      data[o + 10] = 1 - 2 * (x * x + y * y)
      const [place, pivot] = [this.places[bone], this.pivots[bone]]
      this.offset.copy(pivot).applyQuaternion(this.turns[bone])
      data[o + 3] = place.x - this.offset.x
      data[o + 7] = place.y - this.offset.y
      data[o + 11] = place.z - this.offset.z
    }
  }
}

/** How the fingers of a hand close: round the side of the palm. */
export function fingerAxis(rig: Rig, side: Side): { across: THREE.Vector3; palm: THREE.Vector3; along: THREE.Vector3 } {
  const [hand, thumb, near, far] = [`hand${side}`, `thumb${side}`, `fingA${side}`, `fingB${side}`].map((name) => rig.pivots[rig.bone(name)])
  const along = far.clone().sub(near).normalize()
  const towards = thumb.clone().sub(hand)
  towards.addScaledVector(along, -towards.dot(along)).normalize()
  const palm = new THREE.Vector3().crossVectors(along, towards)
  // At rest, palms look at the thighs.
  if (palm.x * (side === "L" ? -1 : 1) < 0) palm.negate()
  return { along, palm, across: new THREE.Vector3().crossVectors(along, palm).normalize() }
}

export const AXES = { X, Y, Z }
