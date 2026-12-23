import * as THREE from "three"
import { createRandom } from "../../../shared/random.ts"
import { Fire, tongue } from "./fire.ts"

/** Seconds from one burst to the next. */
const EVERY = 6.4
/** When the wings open. */
const WINGS = [[38, 66], [104, 132], [172, 206]] as const

/** What a stage of that kind has always been for: jets, sparks, and a pair of wings on fire. */
export class Pyre {
  readonly group = new THREE.Group()
  private readonly fire = new Fire()
  private readonly jets: THREE.Group[] = []
  private readonly wings: { pivot: THREE.Group; side: number; rank: number }[] = []
  private readonly sparks: THREE.Points
  private readonly uniforms = { uTime: { value: 0 }, uAmount: { value: 0 } }
  /** How much light it gives. */
  heat = 0
  private spread = 0

  constructor() {
    const random = createRandom(2011)
    for (const [i, x] of [-1.85, -0.62, 0.62, 1.85].entries()) {
      const jet = new THREE.Group()
      jet.position.set(x, 0.05, 0.62)
      for (const [tall, wide, seed] of [[4.6, 0.36, 0.2], [3.5, 0.22, 0.7]]) jet.add(new THREE.Mesh(tongue(tall, wide, i * 1.7 + seed), this.fire.matter(i + seed + 5, tall)))
      this.jets.push(jet)
    }
    for (const side of [-1, 1]) for (let rank = 0; rank < 9; rank++) {
      const pivot = new THREE.Group()
      const u = rank / 8
      const tall = 1.5 + Math.sin((0.25 + u * 0.62) * Math.PI) * 1.9
      pivot.position.set(side * (0.12 + u * 0.1), 2.35 - u * 0.75, -0.42)
      pivot.add(new THREE.Mesh(tongue(tall, 0.2, rank + side), this.fire.matter(rank * 0.37 + side + 9, tall)))
      this.wings.push({ pivot, side, rank: u })
    }
    const count = 420
    const [starts, seeds] = [new Float32Array(count * 3), new Float32Array(count)]
    for (let i = 0; i < count; i++) {
      starts.set([[-1.85, -0.62, 0.62, 1.85][i % 4], random() * 6.283, random()], i * 3)
      seeds[i] = random()
    }
    const shape = new THREE.BufferGeometry()
    shape.setAttribute("position", new THREE.BufferAttribute(starts, 3))
    shape.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1))
    this.sparks = new THREE.Points(shape, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aSeed; uniform float uTime, uAmount; varying float vHot;
void main() { float t = fract(uTime * 0.42 + aSeed) * 2.4; float power = 4.4 + position.z * 3.2; float lean = position.y;
  vec3 p = vec3(position.x + cos(lean) * t * (0.35 + position.z * 0.6), 0.2 + power * t - 2.6 * t * t, 0.62 + sin(lean) * t * 0.5); vHot = (1.0 - t / 2.4) * uAmount * step(0.0, p.y);
  vec4 v = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = clamp(46.0 / -v.z, 1.5, 12.0); }`,
      fragmentShader: "varying float vHot; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(vec3(1.0, 0.24, 0.03), vec3(2.2, 1.3, 0.5), vHot) * vHot * smoothstep(1.0, 0.1, d), 1.0); }",
    }))
    this.sparks.frustumCulled = false
    this.group.add(...this.jets, ...this.wings.map(({ pivot }) => pivot), this.sparks)
    this.group.traverse((object) => (object.userData.isShadeless = true))
    this.group.visible = false
  }

  /** `time` is that of the song, `clock` never stops, and `amount` is how much of a show it is. */
  update(time: number, clock: number, dt: number, amount: number): void {
    this.group.visible = amount > 0.01
    this.heat = 0
    if (!this.group.visible) return
    this.fire.common.uTime.value = clock
    this.fire.common.uLit.value = amount
    let sum = 0
    this.jets.forEach((jet, i) => {
      // The inner ones answer the outer ones.
      const since = (time + (i === 0 || i === 3 ? 0 : EVERY / 2)) % EVERY
      const power = THREE.MathUtils.smoothstep(since, 0.1, 0.45) * (1 - THREE.MathUtils.smoothstep(since, 1.5, 2.3))
      sum += power
      jet.visible = power > 0.01
      jet.scale.set(0.5 + power * 0.5, Math.max(0.001, power), 0.5 + power * 0.5)
    })
    const goal = WINGS.some(([from, to]) => time > from && time < to) ? 1 : 0
    this.spread += (goal - this.spread) * (1 - Math.exp(-dt * 0.9))
    const beat = Math.sin(clock * 1.15) * 0.09
    for (const { pivot, side, rank } of this.wings) {
      pivot.visible = this.spread > 0.02
      pivot.rotation.z = -side * (0.12 + this.spread * (0.42 + rank * 1.55 + beat * (0.4 + rank)))
      pivot.scale.setScalar(Math.max(0.001, this.spread))
    }
    this.uniforms.uTime.value = clock
    this.uniforms.uAmount.value = amount * THREE.MathUtils.smoothstep(sum, 0, 1)
    this.fire.common.uPuff.value = Math.min(1, sum * 0.4)
    this.heat = amount * (sum * 0.9 + this.spread * 0.7)
  }
}
