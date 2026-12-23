import * as THREE from "three"
import { clamp, damping, lerp, smoothstep } from "../../shared/math.ts"
import { createRandom } from "../../shared/random.ts"
import { ink, press } from "./ink.ts"
import type { Place } from "./stage.ts"

const WALL = "#686db0"
const AWAY = new THREE.Vector3(0, 0, -34)
/** Where the asker stands after each step. */
const STEPS = [-30, -16, -5.5]

/**
 * The room of the first questions: somebody round, a lamp, a door left ajar.
 * Everything is there from the start. Each permission only lets it be seen, coloured, or move.
 */
export class Room implements Place {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400)
  readonly asker: THREE.Mesh
  /** Steps taken towards the visitor. */
  steps = 0
  isStill = true
  /** -1 the ceiling opens on the night, 1 papers start to fall. */
  lean = 0
  leanGoal = 0
  /** The asker jumps out of the picture, when the counter calls. */
  isCalled = false
  pointerX = 0
  private z = STEPS[0]
  private called = 0
  private time = 0
  private stir = 0
  private portrait = 0
  private readonly lamp = new THREE.Group()
  private readonly light = new THREE.SpotLight(0xffffff, 5200, 0, 0.36, 0.3, 2)
  private readonly papers: { mesh: THREE.Mesh; delay: number; x: number; z: number; spin: number }[] = []
  private readonly stars: THREE.Points
  private readonly starLight = { value: 0 }
  private paperTime = 0

  constructor() {
    const { scene } = this
    const random = createRandom(11)
    // Floor and wall in one sheet, without a corner between them.
    const shape = new THREE.PlaneGeometry(320, 1, 1, 90)
    const points = shape.getAttribute("position")
    const [floor, bend] = [92, 26]
    for (let row = 0; row <= 90; row++) {
      const along = (row / 90) * 230
      let [y, z] = [0, 34 - along]
      if (along > floor) {
        const angle = Math.min(1, (along - floor) / (bend * Math.PI * 0.5)) * (Math.PI / 2)
        y = bend * (1 - Math.cos(angle)) + Math.max(0, along - floor - bend * Math.PI * 0.5)
        z = 34 - floor - bend * Math.sin(angle)
      }
      for (let side = 0; side < 2; side++) points.setXYZ(row * 2 + side, (side - 0.5) * 320, y, z)
    }
    shape.computeVertexNormals()
    const sheet = new THREE.Mesh(shape, ink({ color: WALL, own: 0.42, side: THREE.DoubleSide }))
    sheet.receiveShadow = true
    scene.add(sheet)

    const askerInk = ink({ color: "#f2703f" })
    askerInk.shadowSide = THREE.FrontSide
    this.asker = new THREE.Mesh(new THREE.SphereGeometry(2.6, 64, 48), askerInk)
    this.asker.castShadow = true
    scene.add(this.asker)

    const shade = new THREE.Mesh(new THREE.LatheGeometry([[0.4, 1.7], [0.7, 1.6], [2.5, 0], [2.4, 0], [0.6, 1.5]].map(([x, y]) => new THREE.Vector2(x, y)), 40), ink({ color: "#f6d96b", own: 0.35, side: THREE.DoubleSide }))
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.72, 20, 14).translate(0, 0.25, 0), ink({ color: "#fff6d8", own: 2 }))
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 60, 6).translate(0, 31.5, 0), ink({ color: "#3c2350" }))
    this.lamp.add(shade, bulb, cord)
    this.lamp.position.set(0, 21, -14)
    scene.add(this.lamp)

    // The way out has been open since the beginning.
    const frame = new THREE.Mesh(new THREE.BoxGeometry(11, 21, 0.6), ink({ color: "#3c2350" }))
    const outside = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 19.6), ink({ color: "#ffe9a8", own: 0.95 }))
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(9.2, 19.4, 0.5).translate(4.6, 0, 0), ink({ color: "#e98aa0" }))
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), ink({ color: "#f6d96b" }))
    const door = new THREE.Group()
    outside.position.z = 0.34
    leaf.position.set(-4.7, 0, 0.5)
    leaf.rotation.y = -0.95
    knob.position.set(8.2, -0.6, 0.7)
    leaf.add(knob)
    leaf.castShadow = true
    door.add(frame, outside, leaf)
    door.position.set(-34, 10.4, -56)
    door.rotation.y = 0.32
    scene.add(door)

    scene.add(new THREE.AmbientLight(0xffffff, 0.75))
    const { light } = this
    light.castShadow = true
    light.shadow.mapSize.set(2048, 2048)
    light.shadow.bias = -0.002
    light.shadow.normalBias = 0.1
    light.shadow.camera.near = 4
    light.shadow.camera.far = 90
    scene.add(light, light.target)

    for (let i = 0; i < 9; i++) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.97), ink({ color: ["#f4a9b8", "#f6d96b", "#9cc8e8"][i % 3], side: THREE.DoubleSide, own: 0.15 }))
      mesh.castShadow = true
      mesh.visible = false
      scene.add(mesh)
      this.papers.push({ mesh, delay: i ? 5 + i * 2.6 : 0.2, x: i ? (random() - 0.5) * 44 : 9, z: i ? -8 - random() * 34 : -6, spin: random() * 6 })
    }

    const sky = new THREE.BufferGeometry()
    sky.setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: 240 }, () => [(random() - 0.5) * 150, 24 + random() ** 0.8 * 46, -70 + random() * 6]).flat(), 3))
    this.stars = new THREE.Points(sky, new THREE.ShaderMaterial({
      uniforms: { ...press, uAmount: this.starLight },
      vertexShader: "uniform float uGrain, uAmount; varying float vOn; void main() { float who = fract(position.x * 7.31 + position.y * 3.7); vOn = step(who, uAmount); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); gl_PointSize = uGrain * (1.6 + 3.4 * who * who * who); }",
      fragmentShader: "uniform vec3 uGlow; varying float vOn; void main() { if (vOn < 0.5 || distance(gl_PointCoord, vec2(0.5)) > 0.5) discard; gl_FragColor = vec4(uGlow, 1.0); }",
    }))
    this.stars.frustumCulled = false
    scene.add(this.stars)
    this.update(0)
  }

  /** Somebody comes back for another visit. */
  reset(): void {
    this.steps = this.lean = this.leanGoal = this.called = this.paperTime = 0
    this.isCalled = false
    this.z = STEPS[0]
    for (const { mesh } of this.papers) mesh.visible = false
  }

  frame(aspect: number): void {
    this.portrait = smoothstep(1.2, 0.5, aspect)
    this.camera.fov = lerp(32, 47, this.portrait)
  }

  update(dt: number): void {
    const { isStill } = this
    const ease = (rate: number): number => (isStill ? 1 : damping(rate, dt))
    this.time += dt
    this.stir += ((isStill ? 0 : 1) - this.stir) * damping(1.2, dt)
    this.lean += (this.leanGoal - this.lean) * ease(0.5)
    press.uShade.value.set("#3c2350").lerp(new THREE.Color("#141a3c"), Math.max(0, -this.lean))
    press.uGlow.value.set("#ffe9a8").lerp(new THREE.Color("#dfe6ff"), Math.max(0, -this.lean))
    // Without colour this blue is exactly the grey that is as far from black as from white.
    press.uHaze.value.set(WALL)
    press.uHazeRange.value.set(1e4, 1e5)
    press.uEdges.value.set(0.16, 0.62, 1.05, 1.9)
    press.uBlank.value = 1

    const { asker, lamp, light } = this
    const from = this.z
    this.z += (STEPS[this.steps] - this.z) * ease(1.5)
    if (this.isCalled) this.called += isStill ? 1 : dt
    // It breathes, and rolls when it walks.
    const breath = Math.sin(this.time * 1.7) * 0.035 * this.stir
    const jump = this.called > 0 ? this.called - 0.35 : 0
    const crouch = this.called > 0 ? Math.sin(Math.min(1, this.called / 0.35) * Math.PI) * 0.22 : 0
    asker.rotation.x += (this.z - from) / 2.6
    asker.position.set(Math.sin(this.time * 0.6) * 0.5 * this.stir, 2.6 - crouch * 2.6 + Math.max(0, jump) * 62, this.z)
    asker.scale.set(1 - breath * 0.5 + crouch, 1 + breath - crouch + Math.max(0, jump) * 0.5, 1 - breath * 0.5 + crouch)

    const swing = Math.sin(this.time * 0.9) * 0.045 * this.stir
    lamp.rotation.z = swing
    lamp.position.set(Math.sin(swing) * 60, 25, this.z + 5)
    light.position.copy(lamp.position)
    // On a narrow page the words are where the lamp would hang: it goes up, its light stays.
    lamp.position.y += this.portrait * 11
    light.target.position.set(lamp.position.x * 1.6, 0, this.z + 0.5)
    light.angle = lerp(0.36, 0.25, clamp((this.z - STEPS[0]) / (STEPS[2] - STEPS[0]), 0, 1))
    light.intensity = 7400 * lerp(1, 0.55, Math.max(0, -this.lean))

    this.starLight.value = smoothstep(0.02, 1, -this.lean) * 0.9 * press.uLamp.value + (this.lean < -0.02 ? 0.01 : 0)
    if (this.lean > 0.05) this.paperTime += dt
    for (const { mesh, delay, x, z, spin } of this.papers) {
      const age = this.paperTime - delay
      mesh.visible = age > 0
      if (age <= 0) continue
      const height = isStill ? 0.06 : Math.max(0.06, 30 - age * 7.5)
      const air = Math.min(1, (height - 0.06) / 3)
      mesh.position.set(x + Math.sin(age * 2.2 + spin) * 2.4 * air, height, z)
      mesh.rotation.set(-Math.PI / 2 + Math.sin(age * 2.2 + spin + 1) * 0.6 * air, Math.cos(age * 1.9) * 0.4 * air, spin)
    }

    const { camera } = this
    camera.position.set(this.pointerX * 0.8 * this.stir, 9.5, 30 + this.portrait * 8)
    camera.lookAt(0, 7.2 + this.portrait * 0.6, AWAY.z)
    camera.updateMatrixWorld()
  }
}
