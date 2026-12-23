import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { ink } from "../ink.ts"

/** One cushion and four toes, as large as a stamp. */
const CUSHIONS: [x: number, z: number, width: number, length: number, turn: number][] = [
  [0, -0.05, 0.115, 0.09, 0],
  [-0.125, 0.075, 0.04, 0.055, 0.45],
  [-0.045, 0.135, 0.042, 0.06, 0.12],
  [0.045, 0.135, 0.042, 0.06, -0.12],
  [0.125, 0.075, 0.04, 0.055, -0.45],
]

export function tracePaw(context: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number): void {
  context.save()
  context.translate(x, y)
  context.rotate(angle)
  context.scale(size, -size)
  for (const [px, pz, width, length, turn] of CUSHIONS) {
    context.beginPath()
    context.ellipse(px, pz, width, length, -turn, 0, Math.PI * 2)
    context.fill()
  }
  context.restore()
}

/** What it leaves behind: the last steps, in the snow or in ink. */
export class Prints {
  readonly mesh: THREE.InstancedMesh
  private next = 0
  private readonly most: number
  private readonly size: number
  private readonly matrix = new THREE.Matrix4()
  private readonly turn = new THREE.Quaternion()
  private readonly scale = new THREE.Vector3()
  private readonly spot = new THREE.Vector3()

  constructor(color: string, size: number, most = 400) {
    const pads = CUSHIONS.map(([x, z, width, length, turn]) => new THREE.CircleGeometry(1, 14).scale(width, length, 1).rotateZ(-turn).translate(x, z, 0))
    const shape = mergeGeometries(pads).rotateX(-Math.PI / 2).rotateY(Math.PI)
    this.mesh = new THREE.InstancedMesh(shape, ink({ color, own: 0.35, side: THREE.DoubleSide }), most)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.most = most
    this.size = size
  }

  add(at: THREE.Vector3, heading: number, ground: number): void {
    this.turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, heading)
    this.matrix.compose(this.spot.set(at.x, ground + 0.03 + (this.next % 7) * 0.002, at.z), this.turn, this.scale.setScalar(this.size))
    this.mesh.setMatrixAt(this.next % this.most, this.matrix)
    this.mesh.instanceMatrix.needsUpdate = true
    this.next++
    this.mesh.count = Math.min(this.next, this.most)
  }
}
