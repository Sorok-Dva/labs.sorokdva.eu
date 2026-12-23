import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { TAU } from "../shared/math.ts"
import type { Thing } from "./things.ts"

type Add = (geometry: THREE.BufferGeometry, x?: number, y?: number, z?: number, material?: THREE.Material) => THREE.Mesh

/** The things of the keeper, hanging from a nail at the origin. */
export function createThing(thing: Exclude<Thing, "lamp">, brass: THREE.Material, dark: THREE.Material): THREE.Group {
  const group = new THREE.Group()
  const add: Add = (geometry, x = 0, y = 0, z = 0, material = brass) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    group.add(mesh)
    return mesh
  }
  if (thing === "glasses") {
    for (const side of [-1, 1]) {
      add(new THREE.TorusGeometry(0.075, 0.009, 10, 40), side * 0.1, -0.045, 0.03)
      add(new THREE.CylinderGeometry(0.005, 0.005, 0.2, 8).rotateX(Math.PI / 2), side * 0.17, -0.02, -0.05)
    }
    add(new THREE.TorusGeometry(0.028, 0.008, 8, 20, Math.PI), 0, -0.03, 0.03)
  } else if (thing === "whistle") {
    add(new THREE.TorusGeometry(0.03, 0.007, 8, 24), 0, -0.03)
    add(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), 0, -0.12)
    add(new THREE.CylinderGeometry(0.062, 0.062, 0.062, 28).rotateX(Math.PI / 2), 0, -0.25, 0.03)
    add(new RoundedBoxGeometry(0.15, 0.045, 0.058, 2, 0.008), 0.075, -0.212, 0.03)
    add(new THREE.BoxGeometry(0.03, 0.012, 0.045), 0.03, -0.187, 0.03, dark)
  } else if (thing === "bell") {
    const profile = [[0.001, 0], [0.03, -0.004], [0.045, -0.03], [0.055, -0.09], [0.075, -0.14], [0.105, -0.175], [0.1, -0.178], [0.07, -0.15]].map(([x, y]) => new THREE.Vector2(x, y))
    add(new THREE.LatheGeometry(profile, 32), 0, -0.09, 0.06)
    add(new THREE.CylinderGeometry(0.014, 0.018, 0.1, 14), 0, -0.045, 0.06)
    add(new THREE.SphereGeometry(0.022, 14, 10), 0, -0.275, 0.06)
  } else {
    add(new THREE.TorusGeometry(0.028, 0.006, 8, 24), 0, -0.03, 0.02)
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 12), 0, -0.068, 0.02)
    add(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 40).rotateX(Math.PI / 2), 0, -0.17, 0.02)
    add(new THREE.CircleGeometry(0.08, 36), 0, -0.17, 0.0365, new THREE.MeshStandardMaterial({ color: "#f3ead2", roughness: 0.5 }))
    for (const [angle, length] of [[2.4, 0.04], [0.7, 0.062]] as const) {
      const hand = add(new THREE.BoxGeometry(0.006, length, 0.003).translate(0, length / 2, 0), 0, -0.17, 0.039, dark)
      hand.rotation.z = angle
    }
  }
  return group
}

/** The lamp, hanging from its ring at the origin. Its light is somebody else's business. */
export class Lantern {
  readonly group = new THREE.Group()
  /** 0 when it is out. */
  power = 0
  private readonly flame: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly halo: THREE.Sprite
  private readonly glass: THREE.MeshPhysicalMaterial

  constructor(brass: THREE.Material, glow: THREE.Texture) {
    const add = (geometry: THREE.BufferGeometry, y: number, material: THREE.Material = brass, x = 0, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.castShadow = material === brass
      this.group.add(mesh)
      return mesh
    }
    add(new THREE.TorusGeometry(0.075, 0.007, 8, 32), -0.075)
    add(new THREE.ConeGeometry(0.115, 0.085, 6, 1), -0.175)
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), -0.135)
    add(new THREE.CylinderGeometry(0.105, 0.105, 0.014, 6), -0.222)
    add(new THREE.CylinderGeometry(0.105, 0.12, 0.035, 6), -0.445)
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * TAU
      add(new THREE.CylinderGeometry(0.006, 0.006, 0.21, 6), -0.33, brass, Math.sin(angle) * 0.097, Math.cos(angle) * 0.097)
    }
    this.glass = new THREE.MeshPhysicalMaterial({ color: "#fff1d8", transparent: true, opacity: 0.13, roughness: 0.08, emissive: "#ff9a3c", emissiveIntensity: 0, depthWrite: false, side: THREE.DoubleSide })
    add(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 6, 1, true), -0.33, this.glass)
    const drop = [[0.001, -0.05], [0.02, -0.035], [0.025, -0.012], [0.016, 0.02], [0.006, 0.05], [0.0005, 0.068]].map(([x, y]) => new THREE.Vector2(x, y))
    this.flame = new THREE.Mesh(new THREE.LatheGeometry(drop, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 2.1, 0.62), toneMapped: true }))
    this.flame.position.y = -0.36
    this.group.add(this.flame)
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: "#ffb45e", blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }))
    this.halo.position.y = -0.34
    this.group.add(this.halo)
  }

  update(time: number, isQuiet: boolean): number {
    const breath = isQuiet ? 1 : 0.93 + 0.05 * Math.sin(time * 7.3) * Math.sin(time * 3.1) + 0.03 * Math.sin(time * 13.7)
    const light = this.power * breath
    this.flame.visible = this.halo.visible = this.power > 0.01
    this.flame.scale.set(0.85 + light * 0.2, Math.max(0.01, light * (isQuiet ? 1 : 1 + 0.08 * Math.sin(time * 9.1))), 0.85 + light * 0.2)
    this.halo.scale.setScalar(2.5 * light + 0.01)
    this.halo.material.opacity = 0.95 * light
    this.glass.emissiveIntensity = 0.75 * light
    this.glass.opacity = 0.13 + 0.22 * light
    return light
  }
}
