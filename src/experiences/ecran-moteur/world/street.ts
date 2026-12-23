import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { lerp, smoothstep } from "../../../shared/math.ts"
import type { DeviceId } from "../thrust.ts"
import { metresPerUnit, standOf } from "./craft.ts"
import { enrich } from "./glsl.ts"
import { createBus, createGuitar } from "./things/human.ts"
import { createAnt, createCoin } from "./things/pocket.ts"
import type { Quality, Thing } from "./things/thing.ts"

const ANT = 5e-3
const COIN = 2.325e-2
/** Where the coin rolls, in metres from the start: closer to a small device, seen from closer. */
const COIN_PATHS: Record<DeviceId, [x: number, from: number, to: number]> = { phone: [-0.124, 0, 0.06], tablet: [-0.19, -0.124, 0.149], laptop: [-0.31, -0.2, 0.24], monitor: [-0.31, -0.2, 0.24] }
/** Street lamps: where they stand, in metres from the start. */
const LAMPS = [[-3.6, -5.6], [13.5, -5.6], [30, -5.6], [5.5, 5.4], [22, 5.4]] as const

/** A tiling of crystals: two numbers that belong to the one that is there, then how far its edge is. */
const CRYSTAL = /* glsl */ `
vec3 crystal(vec2 x) {
  vec2 i = floor(x); vec2 f = fract(x); float a = 8.0; float b = 8.0; vec2 own = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int w = -1; w <= 1; w++) {
    vec2 g = vec2(float(w), float(y)); vec3 h = hash33(vec3(i + g, 7.0)); vec2 r = g + h.xy - f; float d = dot(r, r);
    if (d < a) { b = a; a = d; own = vec2(h.z, fract(h.x * 13.0 + h.y * 7.0)); } else if (d < b) b = d;
  }
  return vec3(own, sqrt(b) - sqrt(a));
}`

const PAVING = /* glsl */ `
  vec2 p = vPlace.xz;
  float road = smoothstep(-1.62, -1.66, p.y) * smoothstep(-8.8, -8.76, p.y);
  float near = 1.0 - smoothstep(0.0002, 0.0012, fwidth(p.x) + fwidth(p.y));
  float middle = 1.0 - smoothstep(0.004, 0.03, fwidth(p.x) + fwidth(p.y));
  // Slabs of granite, one row shifted from the next. The start is in the middle of one.
  vec2 q = p + vec2(4.42, 8.61);
  float row = floor(q.y / 0.42); vec2 slab = vec2(q.x / 0.68 + fract(row * 0.5), q.y / 0.42);
  vec2 edge = (0.5 - abs(fract(slab) - 0.5)) * vec2(0.68, 0.42);
  float gap = min(edge.x, edge.y) + (noise(vec3(q * 320.0, 6.0)) - 0.5) * 0.0016;
  float own = hash3(vec3(floor(slab), 3.0));
  float joint = smoothstep(0.0046, 0.0032, gap) * (1.0 - road);
  float large = fbm3(vec3(q * 1.7, 1.0)); float small = fbm3(vec3(q * 38.0, 4.0));
  vec3 stone = mix(vec3(0.20, 0.19, 0.18), vec3(0.31, 0.295, 0.275), own) * (0.55 + large * 0.55 + small * 0.35) * mix(0.72, 1.0, smoothstep(0.004, 0.011, gap));
  if (near > 0.0) {
    // From very near: quartz, feldspar and flakes of black mica, all of them grown into each other.
    vec2 bent = q * 520.0 + (vec2(noise(vec3(q * 1900.0, own)), noise(vec3(q * 1900.0, own + 5.0))) - 0.5) * 0.7;
    vec3 grain = crystal(bent); float dust = fbm3(vec3(q * 5200.0, 3.0));
    vec3 mineral = grain.x < 0.16 ? vec3(0.16, 0.15, 0.15) : grain.x < 0.52 ? vec3(1.12, 1.06, 1.02) : grain.x < 0.8 ? vec3(0.78, 0.80, 0.84) : vec3(1.22, 1.02, 0.92);
    mineral *= (0.72 + 0.5 * dust) * (0.86 + 0.28 * grain.y) * mix(0.62, 1.0, smoothstep(0.0, 0.10, grain.z));
    stone *= mix(vec3(1.0), mineral, near);
  }
  stone = mix(stone, vec3(0.03, 0.028, 0.025) * (0.7 + small), joint);
  vec3 tar = vec3(0.045, 0.047, 0.052) * (0.6 + small * 0.6 + large * 0.4);
  float kerb = smoothstep(0.09, 0.07, abs(p.y + 1.56));
  float line_ = smoothstep(0.07, 0.05, abs(p.y + 5.2)) * step(0.45, fract(p.x / 6.0));
  vec3 color = mix(mix(stone, vec3(0.36, 0.35, 0.33) * (0.6 + small * 0.5), kerb), mix(tar, vec3(0.5), line_ * 0.8), road);
  diffuseColor.rgb = color;
  float e = 0.0004; float bump = noise(vec3(q * 240.0, 2.0));
  vec3 slope = vec3(noise(vec3((q + vec2(e, 0.0)) * 240.0, 2.0)) - bump, 0.0, noise(vec3((q + vec2(0.0, e)) * 240.0, 2.0)) - bump);
  normal = lean(normal, slope * 2.2 * middle + vec3(large - 0.5, 0.0, small - 0.5) * 0.05);
  // It has rained a little while ago.
  float wet = smoothstep(0.52, 0.72, fbm3(vec3(q * 0.9, 8.0))) * (1.0 - kerb);
  roughnessFactor = mix(0.82, 0.16, wet * 0.85); diffuseColor.rgb *= mix(1.0, 0.55, wet);
  vec3 pools = vec3(0.0);
  for (int i = 0; i < ${LAMPS.length}; i++) { float d = length(p - lamps[i]); pools += vec3(1.0, 0.63, 0.30) * (1.0 / (1.0 + d * d * 0.16)); }
  totalEmissiveRadiance += diffuseColor.rgb * pools * 1.25;
  float far = length(p - vec2(6.0, 0.0));
  diffuseColor.a = smoothstep(46.0, 26.0, far);`

/** The street the device is let go from, at night. Everything there is at its own size, in metres, the start being at the origin. */
export class Street {
  /** In units of the world: moved and scaled around the device. */
  readonly group = new THREE.Group()
  private readonly ground = new THREE.Group()
  private readonly ant: Thing
  private readonly coin: Thing
  private readonly others: Thing[]
  private readonly shade: THREE.Mesh
  /** Lights of the street, in metres. */
  readonly lamp = new THREE.Vector3(5.5, 3.4, 5.4)

  constructor(quality: Quality) {
    const { ground } = this
    this.group.add(ground)
    const stone = enrich(new THREE.MeshStandardMaterial({ transparent: true }), {
      uniforms: { lamps: { value: LAMPS.map(([x, z]) => new THREE.Vector2(x, z)) } },
      common: `uniform vec2 lamps[${LAMPS.length}];${CRYSTAL}`,
      fragment: PAVING,
    })
    const floor = new THREE.Mesh(new THREE.CircleGeometry(47, 64).rotateX(-Math.PI / 2).translate(6, 0, 0), stone)
    floor.receiveShadow = true
    floor.renderOrder = -5
    ground.add(floor)
    this.ant = createAnt(quality)
    this.coin = createCoin(quality)
    const guitar = createGuitar(quality)
    // Leaning against a bench, one metre long, from the start on.
    guitar.group.rotation.x = 1.12
    guitar.group.position.set(0, 0.235, -0.6)
    const bus = createBus(quality)
    bus.group.scale.setScalar(12)
    bus.group.position.z = -3.35
    this.others = [guitar, bus]
    const bench = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.44, 0.46, 3, 0.012), enrich(new THREE.MeshStandardMaterial({ color: "#6f6a62", roughness: 0.8 }), { fragment: "float a = fbm(vPlace * 60.0); float b = fbm3(vPlace * 7.0); diffuseColor.rgb *= 0.45 + a * 0.6 + b * 0.4;" }))
    bench.position.set(0.62, 0.22, -0.98)
    bench.castShadow = bench.receiveShadow = true
    ground.add(guitar.group, bus.group, bench, this.coin.group)
    const pole = new THREE.MeshStandardMaterial({ color: "#14191a", metalness: 0.6, roughness: 0.45 })
    const bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc680").multiplyScalar(7) })
    for (const [x, z] of LAMPS) {
      const post = new THREE.Group()
      const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
        const part = new THREE.Mesh(geometry, material)
        part.position.y = y
        post.add(part)
      }
      add(new THREE.CylinderGeometry(0.045, 0.07, 3.5, 16), pole, 1.75)
      add(new THREE.CylinderGeometry(0.13, 0.17, 0.5, 16), pole, 0.25)
      add(new THREE.CylinderGeometry(0.2, 0.12, 0.42, 6, 1, true), new THREE.MeshPhysicalMaterial({ color: "#ffe0b0", emissive: "#ffb566", emissiveIntensity: 1.6, transparent: true, opacity: 0.5, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false }), 3.7)
      add(new THREE.SphereGeometry(0.075, 16, 12), bulb, 3.68)
      add(new THREE.ConeGeometry(0.25, 0.2, 6), pole, 4.0)
      post.position.set(x, 0, z)
      ground.add(post)
    }
    // What hides the light of the page falls behind the ant, towards us.
    this.shade = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        vertexShader: "varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "varying vec2 vUv; void main() { float d = length(vec2(vUv.x * mix(1.0, 0.72, vUv.x * 0.5 + 0.5), vUv.y)); gl_FragColor = vec4(0.0, 0.0, 0.0, smoothstep(1.0, 0.1, d) * 0.62); }",
      }),
    )
    this.group.add(this.ant.group, this.shade)
  }

  /** Where the name of something small can be written. */
  markOf(id: "ant" | "coin"): THREE.Vector3 {
    if (id === "ant") return this.ant.group.position.clone().add(new THREE.Vector3(0, -0.12 * this.ant.group.scale.x, 0))
    return this.coin.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -0.6 * COIN * this.ground.scale.x, 0))
  }

  /** `x` and `y` are where the device is, in metres. The ant and the coin follow the order of magnitude: they are there when they have to be crossed. */
  update(device: DeviceId, x: number, y: number, exponent: number, time: number, light: number): void {
    const unit = metresPerUnit(device)
    const { ground, ant } = standOf(device)
    this.ground.scale.setScalar(1 / unit)
    this.ground.position.set(-x / unit, ground - y / unit, 0)
    this.ground.visible = exponent < 2.4
    const [body, shade] = [this.ant.group, this.shade]
    body.visible = shade.visible = exponent < 0
    if (body.visible) {
      // Nineteen of its own lengths, from one side to the other.
      const walked = (exponent + 2.36) * 11.5
      const size = ANT / unit
      body.scale.setScalar(size)
      body.rotation.y = Math.PI / 2 + Math.sin(walked * 0.7) * 0.12
      body.position.set(ant.x + Math.sin(walked * 0.7) * 0.12 * size, ant.y, -walked * size)
      this.ant.walk?.(walked * 3.2)
      this.ant.update?.({ time, units: size, light, progress: 1 })
      shade.scale.set(size * 1.5, 1, size * 1.15)
      shade.position.set(body.position.x - size * 0.62, ant.y + size * 0.012, body.position.z)
    }
    // A coin rolling along, that somebody must be looking for.
    const [side, from, to] = COIN_PATHS[device]
    const rolled = lerp(from, to, smoothstep(-2.4, -0.7, exponent))
    const coin = this.coin.group
    coin.scale.setScalar(COIN)
    coin.position.set(side, COIN / 2, rolled)
    coin.rotation.set(-rolled / (COIN / 2), 0.3, Math.PI / 2 - 0.09, "XYZ")
    for (const thing of this.others) thing.update?.({ time, units: 1 / unit, light, progress: 1 })
  }
}
