import { Quaternion, Vector3 } from "three"

/**
 * The cat, in decimetres, facing +Z: rounded bones, melted into one another. The same bones make its skin once,
 * then carry it, so that every pose has real volumes.
 */
export const TAIL = 7

export interface Joints {
  pelvis: Vector3
  loin: Vector3
  chest: Vector3
  nape: Vector3
  head: Vector3
  /** Where the head points, tilt included. */
  gaze: Quaternion
  /** Left then right. */
  shoulder: [Vector3, Vector3]
  elbow: [Vector3, Vector3]
  wrist: [Vector3, Vector3]
  hand: [Vector3, Vector3]
  hip: [Vector3, Vector3]
  knee: [Vector3, Vector3]
  hock: [Vector3, Vector3]
  heel: [Vector3, Vector3]
  foot: [Vector3, Vector3]
  tail: Vector3[]
  /** Right-hand side of the hips and of the chest. */
  hipSide: Vector3
  chestSide: Vector3
  /** How full the lungs are, around 0. */
  breath: number
}

export interface Bone {
  a: Vector3
  b: Vector3
  ra: number
  rb: number
  /** Length of the hair. */
  fur: number
}

const pair = (): [Vector3, Vector3] => [new Vector3(), new Vector3()]

export function createJoints(): Joints {
  return {
    pelvis: new Vector3(), loin: new Vector3(), chest: new Vector3(), nape: new Vector3(), head: new Vector3(), gaze: new Quaternion(),
    shoulder: pair(), elbow: pair(), wrist: pair(), hand: pair(), hip: pair(), knee: pair(), hock: pair(), heel: pair(), foot: pair(),
    tail: Array.from({ length: TAIL + 1 }, () => new Vector3()),
    hipSide: new Vector3(1, 0, 0), chestSide: new Vector3(1, 0, 0), breath: 0,
  }
}

/** Standing square, every joint a little open: the pose in which the skin is made. */
export function standingJoints(): Joints {
  const joints = createJoints()
  joints.pelvis.set(0, 2.12, -1.3)
  joints.loin.set(0, 2.2, -0.4)
  joints.chest.set(0, 2.02, 0.62)
  joints.nape.set(0, 2.5, 1.12)
  joints.head.set(0, 2.98, 1.58)
  for (const [i, side] of [-1, 1].entries()) {
    joints.shoulder[i].set(side * 0.27, 2, 0.72)
    joints.elbow[i].set(side * 0.36, 1.2, 0.5)
    joints.wrist[i].set(side * 0.36, 0.32, 0.66)
    joints.hand[i].set(side * 0.36, 0.13, 0.92)
    joints.hip[i].set(side * 0.26, 2.02, -1.34)
    joints.knee[i].set(side * 0.4, 1.25, -0.86)
    joints.hock[i].set(side * 0.36, 0.72, -1.72)
    joints.heel[i].set(side * 0.36, 0.17, -1.56)
    joints.foot[i].set(side * 0.36, 0.13, -1.26)
  }
  for (let i = 0; i <= TAIL; i++) joints.tail[i].set(0, 2.2 - i * 0.05, -1.72 - i * 0.42)
  return joints
}

export const BONES = 9 + 14 + TAIL

export function createBones(): Bone[] {
  return Array.from({ length: BONES }, () => ({ a: new Vector3(), b: new Vector3(), ra: 0.1, rb: 0.1, fur: 0.1 }))
}

const local = new Vector3()

/** Dresses the joints with flesh. Every bone goes the way the hair grows. */
export function placeBones(joints: Joints, bones: Bone[]): void {
  let i = 0
  const set = (a: Vector3, ra: number, b: Vector3, rb: number, fur: number): void => {
    const bone = bones[i++]
    bone.a.copy(a)
    bone.b.copy(b)
    bone.ra = ra
    bone.rb = rb
    bone.fur = fur
  }
  const inHead = (x: number, y: number, z: number): Vector3 => local.set(x, y, z).applyQuaternion(joints.gaze).add(joints.head)
  const swell = joints.breath * 0.022
  set(joints.chest, 0.49 + swell, joints.loin, 0.475 + swell * 1.4, 0.095)
  set(joints.loin, 0.475 + swell, joints.pelvis, 0.46, 0.095)
  set(joints.nape, 0.33, joints.chest, 0.46 + swell, 0.105)
  set(joints.head, 0.3, joints.nape, 0.34, 0.09)
  // Skull, bridge of the nose, whisker pads and chin.
  const [skull, brow, nose, pads, chin] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  skull.copy(inHead(0, 0.04, -0.12))
  brow.copy(inHead(0, 0.015, 0.05))
  set(brow, 0.345, skull, 0.385, 0.045)
  nose.copy(inHead(0, -0.07, 0.49))
  set(nose, 0.07, brow, 0.2, 0.014)
  for (const side of [-1, 1]) {
    pads.copy(inHead(side * 0.09, -0.165, 0.42))
    set(pads, 0.1, inHead(side * 0.23, -0.12, 0.04), 0.255, 0.025)
  }
  chin.copy(inHead(0, -0.25, 0.36))
  set(chin, 0.075, inHead(0, -0.2, 0), 0.24, 0.03)
  for (const s of [0, 1]) {
    set(joints.shoulder[s], 0.31, joints.elbow[s], 0.175, 0.07)
    set(joints.elbow[s], 0.17, joints.wrist[s], 0.115, 0.045)
    set(joints.wrist[s], 0.115, joints.hand[s], 0.135, 0.025)
    set(joints.hip[s], 0.45, joints.knee[s], 0.25, 0.08)
    set(joints.knee[s], 0.215, joints.hock[s], 0.105, 0.05)
    set(joints.hock[s], 0.105, joints.heel[s], 0.1, 0.03)
    set(joints.heel[s], 0.1, joints.foot[s], 0.135, 0.025)
  }
  for (let t = 0; t < TAIL; t++) set(joints.tail[t], 0.15 - t * 0.011, joints.tail[t + 1], 0.139 - t * 0.011, 0.085)
}

/** How softly bones melt into each other. */
export const MELT = 0.065

const [toPoint, axis] = [new Vector3(), new Vector3()]

export function distanceToBone(bone: Bone, point: Vector3): number {
  axis.copy(bone.b).sub(bone.a)
  toPoint.copy(point).sub(bone.a)
  const along = Math.min(1, Math.max(0, toPoint.dot(axis) / Math.max(1e-6, axis.lengthSq())))
  return toPoint.addScaledVector(axis, -along).length() - (bone.ra + (bone.rb - bone.ra) * along)
}

export function distanceToCat(bones: readonly Bone[], point: Vector3): number {
  let sum = 0
  let nearest = Infinity
  for (const bone of bones) {
    const distance = distanceToBone(bone, point)
    if (distance < nearest) nearest = distance
    sum += Math.exp(-distance / MELT)
  }
  return sum > 0 ? -MELT * Math.log(sum) : nearest
}
