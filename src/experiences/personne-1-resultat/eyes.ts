import * as THREE from "three"
import type { World } from "./kit.ts"

/** Two dots that belonged to a signature. They watch from behind something. */
export class Eyes {
  private readonly pair = new THREE.Group()
  private readonly lids: THREE.Mesh[]
  private readonly anchor = new THREE.Vector3()
  private host: World | null = null
  private key: string | null = null
  private openness = 0

  constructor() {
    const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 1.1, 1.7), depthTest: false, transparent: true })
    this.lids = [-1, 1].map((side) => {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), light)
      dot.position.x = side * 0.75
      dot.renderOrder = 20
      this.pair.add(dot)
      return dot
    })
  }

  /** Behind which thing they are, or nowhere. */
  hide(world: World | null, key: string | null): void {
    if (world === this.host && key === this.key) return
    this.pair.removeFromParent()
    this.host = world
    this.key = key
    this.openness = 0
    if (world && key) world.scene.add(this.pair)
  }

  update(camera: THREE.PerspectiveCamera, dt: number, time: number): void {
    const thing = this.key ? this.host?.things.get(this.key) : null
    if (!thing) return
    thing.group.updateWorldMatrix(true, false)
    this.anchor.copy(thing.heart).applyMatrix4(thing.group.matrixWorld)
    const distance = camera.position.distanceTo(this.anchor)
    const isOpen = time % 4.3 > 0.16 && time % 6.1 > 0.12
    this.openness += ((isOpen ? 1 : 0.02) - this.openness) * (1 - Math.exp(-dt * 26))
    this.pair.position.copy(this.anchor)
    this.pair.quaternion.copy(camera.quaternion)
    // The same size everywhere: they are always at the same distance, in a way.
    this.pair.scale.setScalar(distance * 0.0125)
    for (const lid of this.lids) lid.scale.y = this.openness
  }
}
