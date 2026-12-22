import * as THREE from "three"
import { damping, TAU } from "../shared/math.ts"

const EYE_GEOMETRY = new THREE.SphereGeometry(0.1, 24, 18)

/** Two eyes that peek over the edge of a drawer and follow the pointer. */
export class ShyEyes {
  readonly group = new THREE.Group()
  private readonly pupils: THREE.Mesh[] = []
  private nextBlink = 1.5

  constructor() {
    const white = new THREE.MeshStandardMaterial({ color: "#f3f1e9", emissive: "#ffc978", emissiveIntensity: 0.35, roughness: 0.25 })
    const black = new THREE.MeshBasicMaterial({ color: "#04060d" })
    for (const x of [-0.13, 0.13]) {
      const eye = new THREE.Mesh(EYE_GEOMETRY, white)
      eye.position.x = x
      const pupil = new THREE.Mesh(EYE_GEOMETRY, black)
      pupil.scale.setScalar(0.52)
      eye.add(pupil)
      this.pupils.push(pupil)
      this.group.add(eye)
    }
  }

  update(time: number, dt: number, look: THREE.Vector2): void {
    const amount = damping(9, dt)
    for (const pupil of this.pupils) {
      pupil.position.x += (look.x * 0.042 - pupil.position.x) * amount
      pupil.position.y += (look.y * 0.042 - pupil.position.y) * amount
      pupil.position.z = 0.058
    }
    if (time > this.nextBlink + 0.13) this.nextBlink = time + 1.2 + Math.random() * 3.5
    this.group.scale.y = time > this.nextBlink ? 0.08 : 1
  }
}

/** Objects set loose in zero gravity. They never come back. */
export class Drifters {
  readonly group = new THREE.Group()
  private readonly items: { object: THREE.Object3D; velocity: THREE.Vector3; spin: THREE.Vector3 }[] = []

  release(object: THREE.Object3D, velocity: THREE.Vector3): void {
    this.group.attach(object)
    const spin = new THREE.Vector3().randomDirection().multiplyScalar(1.5 + Math.random() * 3)
    this.items.push({ object, velocity, spin })
  }

  burstMarbles(origin: THREE.Vector3, count: number): void {
    const colors = ["#ffc978", "#7cc4ff", "#ff6b5b", "#f3f1e9", "#e8973c", "#97a0b5"]
    const geometry = new THREE.SphereGeometry(1, 20, 14)
    for (let i = 0; i < count; i++) {
      const color = colors[i % colors.length]
      const marble = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ color, roughness: 0.12, clearcoat: 1, emissive: color, emissiveIntensity: 0.12 }))
      marble.scale.setScalar(0.028 + Math.random() * 0.03)
      marble.position.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, Math.random() * 0.15, (Math.random() - 0.5) * 0.5))
      this.group.add(marble)
      const angle = Math.random() * TAU
      const velocity = new THREE.Vector3(Math.cos(angle) * 0.55, 0.35 + Math.random() * 0.9, 0.5 + Math.random() * 1.1 + Math.sin(angle) * 0.3)
      this.items.push({ object: marble, velocity, spin: new THREE.Vector3() })
    }
  }

  update(dt: number): void {
    for (const item of this.items) {
      // Nothing slows down in space, but a hint of drag keeps the marbles around long enough to be seen.
      item.velocity.multiplyScalar(1 - 0.28 * dt)
      item.object.position.addScaledVector(item.velocity, dt)
      item.object.rotation.x += item.spin.x * dt
      item.object.rotation.y += item.spin.y * dt
      item.object.rotation.z += item.spin.z * dt
    }
  }
}

/** The brass knob, in as many sixths as the visitor has found. */
export class ShardSphere {
  readonly group = new THREE.Group()
  private readonly wedges: THREE.Mesh[] = []

  constructor() {
    const material = new THREE.MeshStandardMaterial({ color: "#e0ab5c", metalness: 1, roughness: 0.24, side: THREE.DoubleSide, emissive: "#8a5516", emissiveIntensity: 0.35 })
    for (let i = 0; i < 6; i++) {
      const wedge = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 20, (i * TAU) / 6, TAU / 6), material)
      this.wedges.push(wedge)
      this.group.add(wedge)
    }
  }

  update(time: number, count: number, isMended: boolean): void {
    this.group.visible = count > 0 && !isMended
    this.group.rotation.set(0.35, time * 0.5, 0)
    const gap = count === 6 ? 0.03 : 0.07 + Math.sin(time * 1.4) * 0.015
    this.wedges.forEach((wedge, i) => {
      const angle = ((i + 0.5) * TAU) / 6
      wedge.visible = i < count
      wedge.position.set(-Math.cos(angle) * gap, 0, Math.sin(angle) * gap)
    })
  }
}

/** The page the keeper tore out of the notebook, kept by the drawer that says no. */
export class TornPage {
  readonly group = new THREE.Group()

  constructor() {
    const surface = document.createElement("canvas")
    surface.width = 256
    surface.height = 320
    const context = surface.getContext("2d")!
    context.fillStyle = "#efe4c8"
    context.beginPath()
    context.moveTo(8, 6)
    context.lineTo(248, 6)
    context.lineTo(248, 300)
    // The bottom edge is where it was torn.
    for (let i = 0; i <= 16; i++) context.lineTo(248 - i * 15, 296 + ((i * 37) % 23) - 11)
    context.closePath()
    context.fill()
    context.strokeStyle = "#4a3416"
    context.lineWidth = 3.4
    context.lineCap = "round"
    for (let row = 0; row < 8; row++) {
      context.beginPath()
      const end = row === 7 ? 120 : 200 + ((row * 29) % 28)
      for (let x = 30; x < end; x += 3) context.lineTo(x, 48 + row * 30 + Math.sin(x * 0.42 + row * 2) * 5 * Math.sin(x * 0.09 + row))
      context.stroke()
    }
    const texture = new THREE.CanvasTexture(surface)
    texture.colorSpace = THREE.SRGBColorSpace
    const geometry = new THREE.PlaneGeometry(0.44, 0.55, 12, 1)
    const position = geometry.getAttribute("position")
    for (let i = 0; i < position.count; i++) position.setZ(i, Math.sin(position.getX(i) * 7) * 0.035)
    geometry.computeVertexNormals()
    this.group.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95, emissive: "#ffc978", emissiveIntensity: 0.1 })))
  }

  update(time: number): void {
    this.group.rotation.set(-0.12, Math.sin(time * 0.7) * 0.28, Math.sin(time * 0.9) * 0.05)
  }
}

/** The visitor, or rather the part of the visitor that the cabinet can hold: a pointer, pinned like a butterfly. */
export class PinnedPointer {
  readonly group = new THREE.Group()
  private readonly arrow: THREE.Mesh

  constructor() {
    const outline = new THREE.Shape()
    const points: [number, number][] = [[0, 0], [0, -1.62], [0.38, -1.27], [0.63, -1.86], [0.9, -1.74], [0.65, -1.17], [1.15, -1.13]]
    points.forEach(([x, y], i) => (i ? outline.lineTo(x, y) : outline.moveTo(x, y)))
    outline.closePath()
    const geometry = new THREE.ExtrudeGeometry(outline, { depth: 0.12, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 }).translate(-0.5, 0.95, -0.06)
    this.arrow = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ color: "#f3f1e9", roughness: 0.35, clearcoat: 0.6, emissive: "#ffc978", emissiveIntensity: 0.25 }))
    this.arrow.scale.setScalar(0.25)
    const brass = new THREE.MeshStandardMaterial({ color: "#e0ab5c", metalness: 1, roughness: 0.25 })
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.42, 10).rotateX(Math.PI / 2), brass)
    pin.position.z = 0.09
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 12), brass)
    head.position.z = 0.3
    this.group.add(this.arrow, pin, head)
  }

  /** It still follows the hand that used to hold it, as far as the pin allows. */
  update(time: number, look: THREE.Vector2): void {
    this.arrow.rotation.z = Math.sin(time * 7) * 0.02 - look.x * 0.45
    this.arrow.rotation.x = -look.y * 0.18
    this.group.rotation.y = 0.2 + look.x * 0.2
  }
}
