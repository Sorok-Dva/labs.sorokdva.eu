import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { createRandom } from "../../../shared/random.ts"
import { type DeviceId, DEVICES } from "../thrust.ts"

/** Height of a device in the picture, in units of the world. */
export const DEVICE_HEIGHT = 1.75

/** The slab that holds the screen. The tallest side of a device is about one unit. */
const SLABS: Record<DeviceId, { width: number; height: number; depth: number; rim: number; corner: number }> = {
  phone: { width: 0.49, height: 1, depth: 0.055, rim: 0.018, corner: 0.085 },
  tablet: { width: 0.77, height: 1, depth: 0.04, rim: 0.045, corner: 0.055 },
  laptop: { width: 1.2, height: 0.77, depth: 0.024, rim: 0.03, corner: 0.035 },
  monitor: { width: 1.55, height: 0.89, depth: 0.045, rim: 0.022, corner: 0.018 },
}

/** Every device is about the same size in the picture: this one is wide, or has legs. */
const FITS: Record<DeviceId, { scale: number; lift: number }> = { phone: { scale: 1.12, lift: 0 }, tablet: { scale: 1, lift: 0 }, laptop: { scale: 0.94, lift: 0.06 }, monitor: { scale: 0.86, lift: 0.12 } }

/** Metres in a unit of the world, when a device is there at its own size. */
export function metresPerUnit(id: DeviceId): number {
  const { diagonal, ratio } = DEVICES[id]
  const { width, height, rim } = SLABS[id]
  return (diagonal * 0.0254 * (ratio / Math.hypot(1, ratio))) / ((Math.max(width, height) - rim * 2) * FITS[id].scale * DEVICE_HEIGHT)
}

/** Under each device: the ground it stands on, then where an ant can walk in front of its page, in units of the world. */
export function standOf(id: DeviceId): { ground: number; ant: { x: number; y: number } } {
  const { scale, lift } = FITS[id]
  const at = (y: number) => (y * scale + lift) * DEVICE_HEIGHT
  if (id === "laptop") return { ground: at(-SLABS.laptop.height / 2 + 0.005 - 0.034), ant: { x: -0.725 * scale * DEVICE_HEIGHT, y: at(-SLABS.laptop.height / 2 + 0.0064) } }
  const ground = at(id === "monitor" ? -0.6925 : -SLABS[id].height / 2)
  return { ground, ant: { x: id === "monitor" ? -0.36 : -0.2, y: ground } }
}

function roundedShape(width: number, height: number, corner: number): THREE.Shape {
  const [x, y] = [width / 2, height / 2]
  const shape = new THREE.Shape()
  shape.moveTo(-x + corner, -y)
  shape.lineTo(x - corner, -y)
  shape.absarc(x - corner, -y + corner, corner, -Math.PI / 2, 0)
  shape.lineTo(x, y - corner)
  shape.absarc(x - corner, y - corner, corner, 0, Math.PI / 2)
  shape.lineTo(-x + corner, y)
  shape.absarc(-x + corner, y - corner, corner, Math.PI / 2, Math.PI)
  shape.lineTo(-x, -y + corner)
  shape.absarc(-x + corner, -y + corner, corner, Math.PI, Math.PI * 1.5)
  return shape
}

/** A slab with softened edges, its front at z = 0. */
function slab(width: number, height: number, depth: number, corner: number, bevel: number): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(roundedShape(width - bevel * 2, height - bevel * 2, Math.max(0.004, corner - bevel)), {
    depth: depth - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 14,
  })
  return geometry.translate(0, 0, -depth + bevel)
}

const PHOTON_VERTEX = /* glsl */ `
uniform float time; uniform vec2 page; uniform float reach; uniform float width; uniform float pixel;
attribute vec4 seed; attribute float tone;
varying vec2 vUv; varying float vAlpha; varying float vTone;
void main() {
  float turn = seed.x * 6.2831853; float lean = sqrt(seed.y) * 0.82;
  vec3 way = vec3(cos(turn) * lean, sin(turn) * lean, sqrt(1.0 - lean * lean));
  float travel = fract(time * (0.16 + 0.12 * tone) + seed.z * 7.31 + seed.w * 3.7);
  vec3 from = vec3((seed.z - 0.5) * page.x, (seed.w - 0.5) * page.y, 0.02);
  float run = travel * reach;
  float size = 0.10 + 0.24 * tone;
  vec4 a = modelViewMatrix * vec4(from + way * run, 1.0);
  vec4 b = modelViewMatrix * vec4(from + way * (run + size * smoothstep(0.0, 0.08, travel)), 1.0);
  vec2 along = normalize((b.xy / -b.z - a.xy / -a.z) + 1e-6);
  vec4 at = mix(a, b, position.y + 0.5);
  float wanted = width * (0.6 + tone * 0.8) * length(modelViewMatrix[0].xyz);
  float half_ = max(wanted, pixel * -at.z * 1.1);
  at.xy += vec2(along.y, -along.x) * position.x * half_ * 2.0;
  gl_Position = projectionMatrix * at;
  vUv = uv; vTone = tone;
  vAlpha = smoothstep(0.0, 0.05, travel) * pow(1.0 - travel, 1.8) * way.z * min(1.0, wanted / half_ + 0.25);
  // They die out before the text, which is on the left of a wide window and at the top of a tall one: a streak across a word strikes it out.
  vec2 seen = gl_Position.xy / gl_Position.w; bool isWide = projectionMatrix[1][1] > projectionMatrix[0][0];
  vAlpha *= isWide ? smoothstep(-0.42, -0.12, seen.x) * smoothstep(0.96, 0.84, seen.y) : smoothstep(0.44, 0.24, seen.y);
}`
const PHOTON_FRAGMENT = /* glsl */ `
uniform float light; uniform float sparks; varying vec2 vUv; varying float vAlpha; varying float vTone;
void main() {
  float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
  float alpha = vAlpha * light * sparks * across * across * smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
  gl_FragColor = vec4(mix(vec3(0.72, 0.85, 1.0), vec3(1.0, 0.93, 0.82), fract(vTone * 7.0)) * alpha * 3.2, alpha);
}`

const BEAM_VERTEX = /* glsl */ `
uniform vec2 page; uniform float reach; varying vec2 vAt; varying float vDepth;
void main() {
  float layer = (float(gl_InstanceID) + 0.5) / 26.0; vDepth = layer;
  float far = layer * layer * reach;
  vAt = position.xy * 2.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * (page + far * 1.5), 0.012 + far, 1.0);
}`
const BEAM_FRAGMENT = /* glsl */ `
uniform float light; uniform float veil; uniform vec2 page; uniform float reach; varying vec2 vAt; varying float vDepth;
void main() {
  float far = vDepth * vDepth * reach;
  vec2 soft = vec2(far * 1.5) / (page + far * 1.5);
  vec2 edge = smoothstep(vec2(1.0), 1.0 - max(soft, 0.06), abs(vAt));
  float alpha = edge.x * edge.y * pow(1.0 - vDepth, 2.2) * 0.095 * vDepth * light * veil;
  gl_FragColor = vec4(vec3(0.86, 0.93, 1.0) * alpha, alpha);
}`

const PAGE_FRAGMENT = /* glsl */ `
uniform float light; uniform float isLab; uniform sampler2D lab; uniform vec4 place; varying vec2 vUv;
void main() {
  vec2 edge = smoothstep(vec2(0.5), vec2(0.0), abs(vUv - 0.5));
  // A lit page, a little dimmer near its rim, as on any screen seen from the side.
  vec3 page = vec3(2.3, 2.45, 2.6) * (0.86 + 0.14 * sqrt(edge.x * edge.y));
  // Only the glow of this one is seen: the page itself is laid over it once the picture is developed.
  if (isLab > 0.0) { vec2 at = (vUv - place.xy) / place.zw; vec3 c = at.y > 0.0 && at.y < 1.0 ? texture2D(lab, at).rgb : vec3(0.0); page = c * c * 2.2 + vec3(0.05, 0.07, 0.12); }
  gl_FragColor = vec4(mix(vec3(0.012, 0.014, 0.018), page, light), 1.0);
}`

/** A device with its page lit, its light and the photons that leave it. The screen faces +z. */
export class Craft {
  readonly group = new THREE.Group()
  readonly body = new THREE.Group()
  /** What the page sheds on the things around. */
  readonly lamp = new THREE.SpotLight("#e9f1ff", 0, 0, Math.PI * 0.47, 1, 1.35)
  private readonly shared = { light: { value: 1 }, time: { value: 0 }, page: { value: new THREE.Vector2() }, reach: { value: 5.2 }, width: { value: 0.0042 }, pixel: { value: 0.001 }, veil: { value: 1 }, sparks: { value: 1 }, isLab: { value: 0 }, lab: { value: null as THREE.Texture | null }, place: { value: new THREE.Vector4(0, 0, 1, 1) } }
  private id: DeviceId | null = null
  /** The page itself. Its corners are rounded: by how much, in shares of its width. */
  page: THREE.Object3D | null = null
  round = 0
  private readonly photons: THREE.InstancedMesh
  private readonly beam: THREE.InstancedMesh

  constructor(count: number) {
    const random = createRandom(7)
    const additive = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: this.shared } as const
    const streak = new THREE.PlaneGeometry(1, 1)
    streak.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, random), 4))
    streak.setAttribute("tone", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count }, random), 1))
    this.photons = new THREE.InstancedMesh(streak, new THREE.ShaderMaterial({ ...additive, vertexShader: PHOTON_VERTEX, fragmentShader: PHOTON_FRAGMENT }), count)
    this.beam = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...additive, vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT, side: THREE.DoubleSide }), 26)
    for (const mesh of [this.photons, this.beam]) {
      mesh.frustumCulled = false
      mesh.renderOrder = 20
    }
    this.lamp.position.set(0, 0, 0.05)
    this.lamp.target.position.set(0, -0.35, 1)
    this.group.add(this.body)
  }

  dress(id: DeviceId): void {
    if (id === this.id) return
    this.id = id
    this.body.traverse((part) => {
      if (part instanceof THREE.Mesh && part !== this.photons && part !== this.beam) {
        part.geometry.dispose()
        part.material.dispose()
      }
    })
    this.body.clear()
    const { width, height, depth, rim, corner } = SLABS[id]
    const metal = () => new THREE.MeshStandardMaterial({ color: id === "monitor" ? "#26282c" : "#8b9098", metalness: 1, roughness: 0.34 })
    const glass = () => new THREE.MeshPhysicalMaterial({ color: "#050506", roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04 })
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, z)
      this.body.add(mesh)
      return mesh
    }
    const lid = new THREE.Group()
    add(slab(width, height, depth, corner, Math.min(0.012, depth * 0.3)), metal())
    add(new THREE.ShapeGeometry(roundedShape(width - 0.014, height - 0.014, corner - 0.006), 14), glass(), 0, 0, 0.0012)
    const page = new THREE.Vector2(width - rim * 2, height - rim * 2)
    this.shared.page.value.copy(page)
    const sheet = new THREE.ShapeGeometry(roundedShape(page.x, page.y, Math.max(0.004, corner - rim)), 14)
    // Shapes measure their texture in units: here from one edge to the other.
    const [at, uv] = [sheet.getAttribute("position"), sheet.getAttribute("uv")]
    for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / page.x + 0.5, at.getY(i) / page.y + 0.5)
    this.round = Math.max(0.004, corner - rim) / page.x
    this.page = add(sheet, new THREE.ShaderMaterial({ uniforms: this.shared, vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: PAGE_FRAGMENT }), 0, 0, 0.0028)
    if (id === "phone") {
      add(new THREE.ShapeGeometry(roundedShape(0.115, 0.032, 0.0159), 8), glass(), 0, height / 2 - 0.052, 0.0045)
      for (const [y, length, side] of [[0.2, 0.1, 1], [0.24, 0.055, -1], [0.13, 0.085, -1], [0.03, 0.085, -1]]) add(new RoundedBoxGeometry(0.012, length, 0.02, 3, 0.005), metal(), side * (width / 2 + 0.002), y, -depth / 2)
      // Cameras, for whoever looks at it from the other side.
      add(new RoundedBoxGeometry(0.21, 0.22, 0.02, 4, 0.0095), metal(), 0.11, 0.35, -depth - 0.006)
      for (const [x, y] of [[0.065, 0.4], [0.155, 0.4], [0.065, 0.31]]) add(new THREE.CylinderGeometry(0.035, 0.038, 0.02, 28).rotateX(Math.PI / 2), glass(), x, y, -depth - 0.02)
    } else if (id === "tablet") add(new THREE.CircleGeometry(0.007, 16), new THREE.MeshStandardMaterial({ color: "#1b2433", roughness: 0.2 }), 0, height / 2 - 0.022, 0.003)
    if (id === "monitor") {
      add(new RoundedBoxGeometry(0.1, 0.5, 0.03, 3, 0.012), metal(), 0, -0.42, -0.1).rotation.x = 0.06
      add(new RoundedBoxGeometry(0.62, 0.025, 0.36, 3, 0.012), metal(), 0, -0.68, -0.05)
      add(new RoundedBoxGeometry(1.1, 0.5, 0.07, 3, 0.03), metal(), 0, 0, -0.06)
    }
    if (id === "laptop") {
      lid.add(...this.body.children)
      lid.rotation.x = -0.2
      lid.position.y = 0.02
      this.body.add(lid)
      const base = new THREE.Group()
      base.position.set(0, -height / 2 + 0.005, 0.07)
      const hull = new THREE.Mesh(slab(width, 0.82, 0.034, 0.04, 0.009).rotateX(-Math.PI / 2).translate(0, 0, 0.41), metal())
      const keys: [x: number, z: number, width: number][] = []
      for (let row = 0; row < 6; row++) {
        const across = row === 5 ? [1, 1, 1.2, 5.4, 1.2, 1, 1, 1] : row === 0 ? new Array<number>(14).fill(0.857) : [1 + row * 0.22, ...new Array<number>(10).fill(1), 1.98 - row * 0.22 + (row > 3 ? 0.0 : 0)]
        const unit = 0.98 / across.reduce((sum, value) => sum + value, 0)
        let x = -0.49
        for (const value of across) {
          keys.push([x + (value * unit) / 2, 0.09 + row * 0.071, value * unit - 0.012])
          x += value * unit
        }
      }
      const caps = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 0.012, 0.059, 2, 0.005), new THREE.MeshStandardMaterial({ color: "#0c0d10", roughness: 0.55 }), keys.length)
      const matrix = new THREE.Matrix4()
      keys.forEach(([x, z, wide], i) => caps.setMatrixAt(i, matrix.makeScale(wide, 1, 1).setPosition(x, 0.004, z)))
      const well = new THREE.Mesh(new THREE.ShapeGeometry(roundedShape(1.02, 0.45, 0.02), 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#08090b", roughness: 0.7, metalness: 0.4 }))
      well.position.set(0, 0.0008, 0.27)
      const pad = new THREE.Mesh(new THREE.ShapeGeometry(roundedShape(0.44, 0.25, 0.02), 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#6d727a", metalness: 0.9, roughness: 0.5 }))
      pad.position.set(0, 0.0012, 0.655)
      base.add(hull, caps, well, pad)
      this.body.add(base)
    }
    const holder = id === "laptop" ? lid : this.body
    holder.add(this.photons, this.beam, this.lamp, this.lamp.target)
    this.body.scale.setScalar(FITS[id].scale)
    this.body.position.y = FITS[id].lift
  }

  /** Width and height of the page, in its own units. */
  get format(): THREE.Vector2 {
    return this.shared.page.value
  }

  /** What is on the page: nothing but light, or the front page of the Labs. */
  show(lab: { map: THREE.Texture; place: THREE.Vector4 } | null): void {
    const { isLab, lab: map, place } = this.shared
    isLab.value = lab ? 1 : 0
    map.value = lab?.map ?? null
    if (lab) place.value.copy(lab.place)
  }

  /** `veil` is how much the beam itself is seen, `sparks` how much its grains are, and `pixel` the size of a pixel one unit away from the eye. */
  update(light: number, veil: number, sparks: number, time: number, pixel: number): void {
    this.shared.sparks.value = sparks
    this.shared.pixel.value = pixel
    this.shared.veil.value = veil
    this.shared.light.value = light
    this.shared.time.value = time
    this.photons.visible = this.beam.visible = light > 0.004
    // A dark page sheds less light than a white one, and a warmer one.
    this.lamp.intensity = light * (this.shared.isLab.value ? 11 : 26)
    this.lamp.color.set(this.shared.isLab.value ? "#ffdcb8" : "#e9f1ff")
  }
}
