import * as THREE from "three"

export interface Moment {
  time: number
  /** Units the thing measures right now. */
  units: number
  /** Light of the page, from 0 to 1. */
  light: number
  /** Metres covered, over the size of the thing. */
  progress: number
}

/**
 * Something to cross, one unit long. The small ones go from x = 0 to x = 1, under the way, that runs along y = 0 and z = 0.
 * The others stand on the ground, at y = 0.
 */
export interface Thing {
  group: THREE.Group
  /** A light it carries, where it is in the thing. There is only one for the whole world: adding some would rebuild every material. */
  lamp?: { at: THREE.Vector3; color: string; power: number }
  update?: (moment: Moment) => void
  /** For what has legs: how many steps it has taken. */
  walk?: (steps: number) => void
}

export interface Quality {
  /** 1 on a computer, less on a phone: share of the details that can be afforded. */
  detail: number
}

/** A texture made for one thing only goes away with it. */
export function keep<T extends THREE.Texture>(group: THREE.Object3D, texture: T): T {
  ;(group.userData.textures ??= []).push(texture)
  return texture
}

/** Frees what a thing holds in the graphics card. */
export function discard(group: THREE.Object3D): void {
  for (const texture of (group.userData.textures ?? []) as THREE.Texture[]) texture.dispose()
  group.traverse((part) => {
    if (part instanceof THREE.InstancedMesh) part.dispose()
    if (part instanceof THREE.Mesh || part instanceof THREE.Points || part instanceof THREE.LineSegments) {
      part.geometry.dispose()
      for (const material of [part.material].flat() as THREE.Material[]) material.dispose()
    }
  })
}

const [xAxis, yAxis, zAxis] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
const UP = new THREE.Vector3(0, 1, 0)
const SIDE = new THREE.Vector3(1, 0, 0)

/** Places a unit long part, standing along y and centred, from one point to another. */
export function between(matrix: THREE.Matrix4, from: THREE.Vector3, to: THREE.Vector3, wide: number, deep = wide): THREE.Matrix4 {
  yAxis.subVectors(to, from)
  const length = yAxis.length()
  yAxis.normalize()
  xAxis.crossVectors(yAxis, Math.abs(yAxis.y) > 0.97 ? SIDE : UP).normalize()
  zAxis.crossVectors(xAxis, yAxis)
  matrix.makeBasis(xAxis.multiplyScalar(wide), yAxis.multiplyScalar(length), zAxis.multiplyScalar(deep))
  return matrix.setPosition((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
}

/** A skin around a curve, whose cross-section changes along the way: [half width, half height, lift] from 0 to 1. */
export function loft(path: (u: number) => THREE.Vector3, section: (u: number) => [number, number, number?], along: number, around: number): THREE.BufferGeometry {
  const positions = new Float32Array((along + 1) * (around + 1) * 3)
  const uvs = new Float32Array((along + 1) * (around + 1) * 2)
  const index: number[] = []
  const [ahead, side, up, point] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i <= along; i++) {
    const u = i / along
    const center = path(u)
    ahead.subVectors(path(Math.min(1, u + 0.004)), path(Math.max(0, u - 0.004))).normalize()
    side.crossVectors(ahead, Math.abs(ahead.y) > 0.98 ? SIDE : UP).normalize()
    up.crossVectors(side, ahead)
    const [wide, high, lift = 0] = section(u)
    for (let k = 0; k <= around; k++) {
      const angle = (k / around) * Math.PI * 2
      point.copy(center).addScaledVector(side, Math.cos(angle) * wide).addScaledVector(up, Math.sin(angle) * high + lift)
      const at = i * (around + 1) + k
      point.toArray(positions, at * 3)
      uvs.set([u, k / around], at * 2)
      if (i < along && k < around) index.push(at, at + around + 1, at + 1, at + 1, at + around + 1, at + around + 2)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2))
  geometry.setIndex(index)
  return smooth(geometry, around)
}

/** Normals of a grid whose left and right edges meet. */
export function smooth(geometry: THREE.BufferGeometry, columns = Math.round(geometry.userData.columns as number)): THREE.BufferGeometry {
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute("normal")
  for (let a = 0; a < normals.count; a += columns + 1) {
    const b = a + columns
    point.fromBufferAttribute(normals, a).add(other.fromBufferAttribute(normals, b)).normalize()
    normals.setXYZ(a, point.x, point.y, point.z)
    normals.setXYZ(b, point.x, point.y, point.z)
  }
  return geometry
}
const [point, other] = [new THREE.Vector3(), new THREE.Vector3()]

/** A sphere to be sculpted, with corners shared by its faces. */
export function ball(radius: number, columns: number): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(radius, columns, Math.round(columns * 0.6))
  geometry.userData.columns = columns
  return geometry
}

/** Round at both ends, for the sections of a loft. */
export const bulge = (u: number, sharpness = 0.5): number => Math.max(0, 1 - Math.abs(u * 2 - 1) ** (1 / sharpness)) ** sharpness
