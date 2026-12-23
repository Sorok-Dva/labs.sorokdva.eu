import * as THREE from "three"
import type { Spot } from "../kit.ts"

type Range = [start: number, count: number]

/** A header that says where everything is, then nothing but numbers. */
export class Pack<Header> {
  readonly header: Header
  private readonly buffer: ArrayBuffer
  private readonly start: number

  constructor(buffer: ArrayBuffer) {
    const length = new DataView(buffer).getUint32(0, true)
    this.buffer = buffer
    this.start = 4 + length
    this.header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as Header
  }

  bytes = ([from, count]: Range): Uint8Array => new Uint8Array(this.buffer, this.start + from, count)
  signed = ([from, count]: Range): Int8Array => new Int8Array(this.buffer, this.start + from, count)
  shorts = ([from, count]: Range): Int16Array => new Int16Array(this.buffer, this.start + from, count)
  indices = ([from, count]: Range): Uint16Array => new Uint16Array(this.buffer, this.start + from, count)
}

/** From above, in front, tight on the face, from the crane, going away on it, from the ground, from behind, the whole hall, the end. */
export type ShotKind = "T" | "F" | "P" | "H" | "C" | "L" | "B" | "W" | "E"
export interface Shot {
  from: number
  to: number
  kind: ShotKind
}
interface TapeHeader {
  keys: number
  bones: string[]
  mouths: number
  shots: [frame: number, kind: ShotKind][]
  turns: Range
  root: Range
  feet: Range
  eye: Range
  hand: Range
  mouth: Range
}

/** Pictures in a second of the video, and keys in a second of the movement. */
export const [FRAMES, KEYS] = [30, 15]
/** Pixels of the picture whose width the lenses were measured with. */
const PICTURE = 1920
/** The columns of what is written for each foot: across, along, above the ground, and which way it points. */
const FOOT = 4

/** Each column only holds what changes from one line to the next. */
export function unroll(steps: Int16Array, lines: number): Int16Array {
  const values = new Int16Array(steps.length)
  for (let i = 0; i < steps.length; i++) values[i] = i % lines ? values[i - 1] + steps[i] : steps[i]
  return values
}

const shortest = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle))

/** Where the keys around a moment are. They never belong to two different shots: a cut is a cut. */
export interface Place {
  shot: number
  before: number
  after: number
  amount: number
}

/** Everything that was read from the video: who moves how, and from where it was filmed. */
export class Tape {
  readonly shots: Shot[]
  readonly bones: string[]
  private readonly lines: number
  private readonly mouths: number
  private readonly turns: Int16Array
  private readonly root: Int16Array
  private readonly feet: Int16Array
  private readonly eye: Int16Array
  private readonly hand: Uint8Array
  private readonly mouth: Uint8Array

  constructor(buffer: ArrayBuffer) {
    const pack = new Pack<TapeHeader>(buffer)
    const { header } = pack
    this.lines = header.keys
    this.mouths = header.mouths
    this.bones = header.bones
    const read = (range: Range): Int16Array => unroll(pack.shorts(range), header.keys)
    this.turns = read(header.turns)
    this.root = read(header.root)
    this.feet = read(header.feet)
    this.eye = read(header.eye)
    this.hand = pack.bytes(header.hand)
    this.mouth = pack.bytes(header.mouth)
    const last = header.keys * (FRAMES / KEYS)
    this.shots = header.shots.filter(([frame]) => frame < last).map(([from, kind], i, all) => ({ from, to: all[i + 1]?.[0] ?? Infinity, kind }))
  }

  locate(time: number): Place {
    const frame = Math.max(0, time * FRAMES)
    const shot = Math.max(0, this.shots.findLastIndex(({ from }) => from <= frame + 1e-3))
    const { from, to } = this.shots[shot]
    const step = FRAMES / KEYS
    const [first, last] = [Math.ceil(from / step), Math.min(this.lines - 1, Math.ceil(to / step) - 1)]
    const key = Math.min(last, Math.max(first, frame / step))
    const before = Math.floor(key)
    return { shot, before, after: Math.min(last, before + 1), amount: key - before }
  }

  /** Goes through the keys without a jolt. */
  private smooth(values: Int16Array, column: number, { shot, before, after, amount: u }: Place, isAngle = false): number {
    const at = (key: number): number => values[column * this.lines + key]
    const { from, to } = this.shots[shot]
    const step = FRAMES / KEYS
    const [b, c] = [at(before), at(after)]
    let [a, d] = [at(Math.max(Math.ceil(from / step), before - 1)), at(Math.min(this.lines - 1, Math.ceil(to / step) - 1, after + 1))]
    if (isAngle) {
      const near = (value: number): number => b + shortest((value - b) / 1e4) * 1e4
      const next = near(c)
      ;[a, d] = [near(a), next + shortest((d - c) / 1e4) * 1e4]
      return b + 0.5 * u * (next - a + u * (2 * a - 5 * b + 4 * next - d + u * (3 * (b - next) + d - a)))
    }
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
  }

  /** How a bone is turned, compared with the one that carries it. */
  turn(bone: number, place: Place, out: THREE.Quaternion): THREE.Quaternion {
    const { lines, turns } = this
    const at = (key: number, axis: number): number => turns[(bone * 3 + axis) * lines + key] / 32767
    const read = (key: number): [number, number, number, number] => {
      const [x, y, z] = [at(key, 0), at(key, 1), at(key, 2)]
      return [x, y, z, Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z))]
    }
    const [a, b] = [read(place.before), read(place.after)]
    const side = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1
    const mix = (i: number): number => a[i] + (b[i] * side - a[i]) * place.amount
    return out.set(mix(0), mix(1), mix(2), mix(3)).normalize()
  }

  hips = (place: Place, out: THREE.Vector3): THREE.Vector3 => out.set(this.smooth(this.root, 0, place), this.smooth(this.root, 1, place), this.smooth(this.root, 2, place)).multiplyScalar(1 / 4000)

  /** The left foot is 0, the right one 1. Gives back which way it points. */
  foot(side: number, place: Place, out: THREE.Vector3): number {
    const of = (column: number): number => this.smooth(this.feet, side * FOOT + column, place, column === 3)
    out.set(of(0) / 4000, Math.max(0, of(2) / 4000), of(1) / 4000)
    return of(3) / 1e4
  }

  /** How closed the free hand is: the finger that points, then the others. */
  grip(place: Place): [index: number, others: number] {
    const of = (column: number): number => {
      const at = (key: number): number => this.hand[column * this.lines + key] / 255
      return at(place.before) + (at(place.after) - at(place.before)) * place.amount
    }
    return [of(0), of(1)]
  }

  /** What the mouth does, from the words and from the voice. */
  speech(time: number): { open: number; wide: number; round: number; voice: number } {
    const frame = Math.min(this.mouths - 2, Math.max(0, time * FRAMES))
    const [before, u] = [Math.floor(frame), frame % 1]
    const of = (column: number): number => {
      const at = (i: number): number => this.mouth[column * this.mouths + i] / 255
      return at(before) + (at(before + 1) - at(before)) * u
    }
    return { open: of(0), wide: of(1), round: of(2), voice: of(3) }
  }

  /** Where the camera stood, low enough to bump into somebody. */
  grounds(): [x: number, z: number][] {
    const at = (column: number, key: number): number => this.eye[column * this.lines + key] / 4000
    const spots = new Map<string, [number, number]>()
    for (let key = 0; key < this.lines; key += 5) if (at(1, key) < 2.6) spots.set(`${Math.round(at(0, key) * 5)},${Math.round(at(2, key) * 5)}`, [at(0, key), at(2, key)])
    return [...spots.values()]
  }

  /** Puts the camera where it was. Gives back half the width of what it saw, as a slope. */
  film(spot: Spot, place: Place): number {
    const { eye } = this
    const [x, y, z] = [0, 1, 2].map((column) => this.smooth(eye, column, place) / 4000)
    const [yaw, pitch] = [3, 4].map((column) => this.smooth(eye, column, place, true) / 1e4)
    spot.position.set(x, y, z)
    spot.target.set(x + Math.sin(yaw) * Math.cos(pitch), y + Math.sin(pitch), z - Math.cos(yaw) * Math.cos(pitch))
    return PICTURE / 2 / (this.smooth(eye, 5, place) / 4)
  }
}
