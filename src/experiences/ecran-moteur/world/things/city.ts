import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { clamp, lerp, TAU } from "../../../../shared/math.ts"
import { createRandom } from "../../../../shared/random.ts"
import { enrich } from "../glsl.ts"
import { sticks } from "./living.ts"
import { keep, type Quality, type Thing } from "./thing.ts"

/** Half width of the tower at a height, both over its whole height: hardly more than an exponential. */
const PROFILE = [[0, 0.189], [0.05, 0.162], [0.1, 0.139], [0.173, 0.108], [0.26, 0.08], [0.348, 0.0585], [0.45, 0.0425], [0.55, 0.0322], [0.7, 0.0218], [0.836, 0.0142], [0.91, 0.0105]] as const
/** Width of one leg. They meet above the second floor. */
const LEG = [[0, 0.078], [0.1, 0.062], [0.173, 0.05], [0.26, 0.043], [0.348, 0.036], [0.45, 0.0335], [0.55, 0.0322], [1, 0.0322]] as const

function read(table: readonly (readonly [number, number])[], at: number): number {
  const next = table.findIndex(([x]) => x >= at)
  if (next <= 0) return table[next < 0 ? table.length - 1 : 0][1]
  const [[x0, y0], [x1, y1]] = [table[next - 1], table[next]]
  return lerp(y0, y1, (at - x0) / (x1 - x0))
}

type Beam = [THREE.Vector3, THREE.Vector3, number]

/** The Eiffel tower lying on its side, feet at the start: three hundred and thirty metres of lattice. */
export function createTower({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const tower = new THREE.Group()
  tower.position.set(0, -0.265, -0.1)
  tower.rotation.x = 0.34
  group.add(tower)
  const beams: Beam[] = []
  const at = (height: number, y: number, z: number) => new THREE.Vector3(height, y, z)
  const levels: number[] = [0]
  while (levels.at(-1)! < 0.905) {
    const height = levels.at(-1)!
    const legs = Math.min(read(LEG, height), read(PROFILE, height) * (height > 0.55 ? 2 : 1))
    levels.push(Math.min(0.91, height + Math.max(0.0105, legs * (detail < 1 ? 0.46 : 0.34))))
  }
  /** A square mast between two heights: four edges, and crosses on its four sides. */
  const mast = (low: [number, number][], high: [number, number][], from: number, to: number, bar: number) => {
    for (let i = 0; i < 4; i++) {
      const k = (i + 1) % 4
      const [a, b, c, d] = [at(from, ...low[i]), at(from, ...low[k]), at(to, ...high[i]), at(to, ...high[k])]
      beams.push([a, c, bar], [a, d, bar * 0.52], [b, c, bar * 0.52], [a, b, bar * 0.6])
      if (detail === 1) {
        // Lattice inside the lattice.
        const [ab, cd, ac, bd] = [a.clone().lerp(b, 0.5), c.clone().lerp(d, 0.5), a.clone().lerp(c, 0.5), b.clone().lerp(d, 0.5)]
        beams.push([ab, ac, bar * 0.3], [ab, bd, bar * 0.3], [cd, ac, bar * 0.3], [cd, bd, bar * 0.3], [ac, bd, bar * 0.34])
      }
    }
  }
  for (let i = 0; i < levels.length - 1; i++) {
    const [from, to] = [levels[i], levels[i + 1]]
    const [w0, w1, g0, g1] = [read(PROFILE, from), read(PROFILE, to), read(LEG, from), read(LEG, to)]
    const bar = clamp(w0 * 0.032, 0.0011, 0.0042)
    if (from < 0.55) {
      for (const y of [1, -1]) {
        for (const z of [1, -1]) {
          const square = (w: number, g: number): [number, number][] => [[y * w, z * w], [y * w, z * (w - g)], [y * (w - g), z * (w - g)], [y * (w - g), z * w]]
          mast(square(w0, g0), square(w1, g1), from, to, bar)
        }
      }
    } else {
      const square = (w: number): [number, number][] => [[w, w], [w, -w], [-w, -w], [-w, w]]
      mast(square(w0), square(w1), from, to, bar)
    }
  }
  // Four arches between the feet.
  for (let face = 0; face < 4; face++) {
    const turn = (face * Math.PI) / 2
    const spot = (angle: number, reach: number) => {
      const across = Math.cos(angle) * reach
      const height = 0.012 + Math.sin(angle) * reach * 0.98
      const out = read(PROFILE, height) - 0.004
      return at(height, Math.cos(turn) * out - Math.sin(turn) * across, Math.sin(turn) * out + Math.cos(turn) * across)
    }
    const steps = 34
    for (let k = 0; k < steps; k++) {
      const [a, b] = [(k / steps) * Math.PI, ((k + 1) / steps) * Math.PI]
      beams.push([spot(a, 0.112), spot(b, 0.112), 0.0036], [spot(a, 0.128), spot(b, 0.128), 0.003], [spot(a, 0.112), spot(b, 0.128), 0.0014], [spot(a, 0.128), spot(b, 0.112), 0.0014])
    }
  }
  const iron = enrich(new THREE.MeshStandardMaterial({ color: "#8a6242", metalness: 0.45, roughness: 0.52 }), {
    common: "varying vec3 vInTower;",
    vertex: "vInTower = (instanceMatrix * vec4(position, 1.0)).xyz;",
    fragment: /* glsl */ `
      float worn = fbm3(vInTower * 60.0); diffuseColor.rgb *= 0.7 + worn * 0.6;
      // Lamps hidden inside, one above the other.
      float core = length(vInTower.yz);
      float lamps = pow(0.5 + 0.5 * sin(vInTower.x * 95.0), 3.0);
      totalEmissiveRadiance += vec3(1.0, 0.52, 0.17) * (0.05 + lamps * 0.11) * smoothstep(0.24, 0.0, core) * diffuseColor.rgb * 5.0;`,
  })
  tower.add(sticks(beams, new THREE.BoxGeometry(1, 1, 1), iron))
  const plain = enrich(new THREE.MeshStandardMaterial({ color: "#8a6242", metalness: 0.45, roughness: 0.5 }), { fragment: "float w = fbm3(vPlace * 60.0); diffuseColor.rgb *= 0.65 + w * 0.6;" })
  const lamps = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffbf73").multiplyScalar(2.6) })
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, height: number) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.x = height
    mesh.castShadow = mesh.receiveShadow = true
    tower.add(mesh)
  }
  /** A gallery around the tower, open in the middle. */
  const floor = (half: number, inner: number, thick: number) => {
    const shape = new THREE.Shape([new THREE.Vector2(-half, -half), new THREE.Vector2(half, -half), new THREE.Vector2(half, half), new THREE.Vector2(-half, half)])
    if (inner) shape.holes.push(new THREE.Path([new THREE.Vector2(-inner, -inner), new THREE.Vector2(-inner, inner), new THREE.Vector2(inner, inner), new THREE.Vector2(inner, -inner)]))
    return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).rotateY(Math.PI / 2)
  }
  add(floor(0.1165, 0.05, 0.012), plain, 0.167)
  add(floor(0.1185, 0.112, 0.0018), lamps, 0.1795)
  add(floor(0.1105, 0.054, 0.007), plain, 0.181)
  add(floor(0.0655, 0.022, 0.009), plain, 0.343)
  add(floor(0.067, 0.063, 0.0015), lamps, 0.3525)
  add(floor(0.06, 0.024, 0.006), plain, 0.354)
  add(floor(0.0215, 0, 0.012), plain, 0.832)
  add(floor(0.0222, 0.019, 0.0014), lamps, 0.8445)
  add(new THREE.CylinderGeometry(0.0105, 0.0125, 0.02, 20).rotateZ(-Math.PI / 2), plain, 0.912)
  add(new THREE.SphereGeometry(0.0095, 20, 12).scale(1.3, 1, 1), plain, 0.925)
  add(new THREE.CylinderGeometry(0.0012, 0.0034, 0.066, 8).rotateZ(-Math.PI / 2), plain, 0.966)
  add(new THREE.SphereGeometry(0.0026, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff2a18").multiplyScalar(7) }), 0.999)
  // Stone under each foot.
  for (const y of [1, -1]) for (const z of [1, -1]) {
    const stone = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.095, 0.095), enrich(new THREE.MeshStandardMaterial({ color: "#8d8577", roughness: 0.9 }), { fragment: "diffuseColor.rgb *= 0.55 + fbm3(vPlace * 90.0) * 0.8;" }))
    stone.position.set(-0.006, y * 0.151, z * 0.151)
    stone.receiveShadow = true
    tower.add(stone)
  }
  return { group }
}

// Paris, from the west to the east

type Spot = [x: number, z: number]
/** From a longitude and a latitude to the space of the city, one unit wide, north away from us. */
const place = (longitude: number, latitude: number): Spot => [((longitude - 2.2525) * 73.2) / 12, (-(latitude - 48.8575) * 111.2) / 12]
const line = (...numbers: number[]): Spot[] => Array.from({ length: numbers.length / 2 }, (_, i) => place(2 + numbers[i * 2] / 10000, 48 + numbers[i * 2 + 1] / 10000))

const LIMITS = line(2570, 8380, 2545, 8440, 2560, 8520, 2650, 8640, 2720, 8715, 2822, 8780, 2920, 8857, 3130, 8945, 3290, 8985, 3590, 9005, 3700, 9010, 3860, 8985, 3950, 8890, 4070, 8770, 4130, 8640, 4150, 8470, 4070, 8350, 4000, 8290, 3900, 8260, 3690, 8210, 3600, 8165, 3440, 8160, 3250, 8205, 3050, 8265, 2880, 8320, 2790, 8325, 2680, 8345)
const SEINE = line(4000, 8255, 3900, 8300, 3790, 8362, 3670, 8430, 3570, 8497, 3490, 8540, 3400, 8578, 3300, 8603, 3180, 8635, 3050, 8640, 2960, 8620, 2890, 8570, 2830, 8510, 2760, 8450, 2700, 8390, 2650, 8362)
const STAR = [2950, 8738]
const AVENUES = [
  line(...STAR, 3212, 8656, 3420, 8600, 3610, 8553, 3695, 8532, 3960, 8484, 4130, 8472),
  line(3475, 8575, 3580, 8765, 3590, 8905), line(3440, 8530, 3360, 8400, 3325, 8230), line(3190, 8610, 3340, 8535, 3560, 8490),
  line(3275, 8700, 3400, 8715, 3560, 8690, 3640, 8670, 3695, 8532), line(3640, 8670, 3800, 8570, 3960, 8484), line(3640, 8670, 3900, 8650, 4080, 8650),
  line(...STAR, 3090, 8805, 3275, 8838, 3500, 8840, 3690, 8838, 3800, 8720, 3900, 8600, 3960, 8484, 3870, 8390, 3560, 8310, 3325, 8335, 3130, 8420, 2950, 8480, 2870, 8560, 2870, 8630, ...STAR),
  line(...STAR, 2822, 8780), line(...STAR, 2720, 8715), line(...STAR, 2850, 8800), line(...STAR, 3000, 8640), line(...STAR, 3050, 8810),
  line(3325, 8335, 3200, 8425, 3130, 8475, 3060, 8470), line(3360, 8400, 3560, 8310, 3600, 8165), line(3130, 8420, 2990, 8390, 2880, 8320), line(3560, 8490, 3560, 8310),
  line(3275, 8700, 3270, 8838, 3290, 8985), line(3690, 8838, 3860, 8985), line(3690, 8838, 3950, 8890), line(3240, 8705, 3130, 8800, 3130, 8945), line(2890, 8570, 2720, 8560, 2560, 8480), line(3130, 8610, 3130, 8560, 3150, 8480),
]
/** Middle, then half length and half width: what stays dark at night. */
const PARKS: [Spot, number, number][] = [
  [place(2.327, 48.8635), 0.04, 0.013], [place(2.337, 48.8462), 0.02, 0.02], [place(2.3828, 48.88), 0.024, 0.017], [place(2.298, 48.8556), 0.026, 0.017], [place(2.3935, 48.861), 0.026, 0.026],
  [place(2.3385, 48.8222), 0.015, 0.012], [place(2.359, 48.844), 0.022, 0.011], [place(2.313, 48.8605), 0.012, 0.018], [place(2.389, 48.894), 0.022, 0.017], [place(2.3, 48.884), 0.011, 0.02], [place(2.309, 48.8795), 0.012, 0.009], [place(2.3245, 48.8385), 0.012, 0.009],
]
const TOWERS: [longitude: number, latitude: number, height: number, wide: number][] = [
  [2.322, 48.842, 0.0175, 0.0042], [2.3835, 48.8475, 0.011, 0.0042], [2.3758, 48.8345, 0.0068, 0.0028], [2.374, 48.8328, 0.0068, 0.0028], [2.3775, 48.8328, 0.0068, 0.0028], [2.3757, 48.8313, 0.0068, 0.0028],
  ...Array.from({ length: 15 }, (_, i): [number, number, number, number] => [2.3585 + (i % 5) * 0.0024, 48.8205 + Math.floor(i / 5) * 0.0021, 0.0072 + (i % 3) * 0.0012, 0.0021]),
  ...Array.from({ length: 12 }, (_, i): [number, number, number, number] => [2.2815 + (i % 3) * 0.0017 + Math.floor(i / 3) * 0.0011, 48.8465 + Math.floor(i / 3) * 0.0018, 0.0078, 0.0022]),
  ...Array.from({ length: 9 }, (_, i): [number, number, number, number] => [2.386 + (i % 3) * 0.004, 48.8715 + Math.floor(i / 3) * 0.003, 0.0062, 0.002]),
]

function gapTo([x, z]: Spot, path: Spot[]): number {
  let nearest = Infinity
  for (let i = 0; i < path.length - 1; i++) {
    const [[ax, az], [bx, bz]] = [path[i], path[i + 1]]
    const [dx, dz] = [bx - ax, bz - az]
    const share = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
    nearest = Math.min(nearest, (x - ax - dx * share) ** 2 + (z - az - dz * share) ** 2)
  }
  return Math.sqrt(nearest)
}
function isWithin([x, z]: Spot, path: Spot[]): boolean {
  let isInside = false
  for (let i = 0, k = path.length - 1; i < path.length; k = i++) {
    const [[ax, az], [bx, bz]] = [path[i], path[k]]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) isInside = !isInside
  }
  return isInside
}

/** Paris cut out of the ground, at night: its real limits, its river, its avenues, and blocks by the thousand. */
export function createParis({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const city = new THREE.Group()
  city.position.set(0, -0.15, -0.03)
  city.rotation.x = 0.13
  group.add(city)
  const random = createRandom(75)
  // Scattered, but evenly enough to leave no hole between two of them.
  const districts = Array.from({ length: 13 * 12 }, (_, i) => ({ x: ((i % 13) + 0.05 + random() * 0.9) / 13, z: (Math.floor(i / 13) + 0.05 + random() * 0.9) / 12 - 0.5, turn: random() * Math.PI }))
  // Only the closest ones can share a border.
  const around = districts.map(({ x, z }) => districts.map((other, i) => ({ ...other, i, gap: (other.x - x) ** 2 + (other.z - z) ** 2 })).sort((a, b) => a.gap - b.gap).slice(0, 22))
  const districtOf = ([x, z]: Spot, from: number) => {
    let [best, nearest, second] = [0, Infinity, Infinity]
    around[from].forEach((district) => {
      const { i } = district
      const gap = (district.x - x) ** 2 + (district.z - z) ** 2
      if (gap < nearest) [second, nearest, best] = [nearest, gap, i]
      else if (gap < second) second = gap
    })
    return { best, border: Math.sqrt(second) - Math.sqrt(nearest) }
  }
  // Every street, drawn once from above.
  const resolution = detail < 1 ? 1024 : 2048
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = resolution
  const pen = canvas.getContext("2d")!
  const toMap = ([x, z]: Spot): Spot => [x * resolution, (z + 0.5) * resolution]
  const trace = (path: Spot[]) => {
    pen.beginPath()
    path.forEach((spot, i) => pen[i ? "lineTo" : "moveTo"](...toMap(spot)))
  }
  pen.fillStyle = "#0b0704"
  pen.fillRect(0, 0, resolution, resolution)
  pen.lineCap = pen.lineJoin = "round"

  interface Block { x: number; z: number; turn: number; wide: number; deep: number; high: number }
  const blocks: Block[] = []
  const trees: Spot[] = []
  const [stepX, stepZ] = detail < 1 ? [0.0125, 0.0098] : [0.0084, 0.0066]
  pen.strokeStyle = "rgba(255,150,62,0.34)"
  pen.lineWidth = resolution * 0.0011
  districts.forEach(({ x: cx, z: cz, turn }, which) => {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const [across, down] = [Math.ceil(0.15 / stepX), Math.ceil(0.15 / stepZ)]
    for (let i = -across; i <= across; i++) {
      for (let k = -down; k <= down; k++) {
        const [u, v] = [i * stepX, k * stepZ]
        const spot: Spot = [cx + u * cos - v * sin, cz + u * sin + v * cos]
        if (spot[0] < 0 || spot[0] > 1.01 || Math.abs(spot[1]) > 0.5) continue
        const { best, border } = districtOf(spot, which)
        if (best !== which || border < 0.0036 || !isWithin(spot, LIMITS)) continue
        // Streets around the block.
        pen.save()
        pen.translate(...toMap(spot))
        pen.rotate(turn)
        pen.strokeRect((-stepX / 2) * resolution, (-stepZ / 2) * resolution, stepX * resolution, stepZ * resolution)
        pen.restore()
        if (gapTo(spot, SEINE) < 0.0135 || gapTo(spot, LIMITS) < 0.006 || AVENUES.some((path) => gapTo(spot, path) < 0.0062)) continue
        if (PARKS.some(([[px, pz], a, b]) => ((spot[0] - px) / a) ** 2 + ((spot[1] - pz) / b) ** 2 < 1)) continue
        // Two or three buildings to a block, never quite as high.
        const cut = 0.35 + random() * 0.3
        const [wide, deep] = [stepX * 0.8, stepZ * 0.76]
        for (const [from, to] of [[0, cut], [cut, 1]]) {
          const middle = ((from + to) / 2 - 0.5) * wide
          blocks.push({ x: spot[0] + middle * cos, z: spot[1] + middle * sin, turn, wide: wide * (to - from) * 0.97, deep: deep * (0.86 + random() * 0.14), high: 0.0036 + random() * 0.0014 + random() ** 9 * 0.004 })
        }
      }
    }
  })
  for (const [longitude, latitude, high, wide] of TOWERS) {
    const [x, z] = place(longitude, latitude)
    blocks.push({ x, z, turn: 0.4, wide, deep: wide * 0.8, high: high * 1.35 })
  }
  for (const [[x, z], a, b] of PARKS) {
    pen.fillStyle = "#0f1a0d"
    pen.beginPath()
    pen.ellipse(...toMap([x, z]), a * resolution, b * resolution, 0, 0, TAU)
    pen.fill()
    // Paths, and trees everywhere else.
    pen.strokeStyle = "rgba(255,190,120,0.4)"
    pen.lineWidth = resolution * 0.0009
    for (let i = 0; i < 5; i++) {
      const angle = i * 1.26 + x * 40
      trace([[x + Math.cos(angle) * a * 0.95, z + Math.sin(angle) * b * 0.95], [x, z]])
      pen.stroke()
    }
    pen.beginPath()
    pen.ellipse(...toMap([x, z]), a * 0.55 * resolution, b * 0.55 * resolution, 0, 0, TAU)
    pen.stroke()
    for (let i = 0; i < a * b * 900000 * detail; i++) {
      const [angle, reach] = [random() * TAU, Math.sqrt(random())]
      trees.push([x + Math.cos(angle) * reach * a, z + Math.sin(angle) * reach * b])
    }
    pen.fillStyle = "rgba(255,190,110,0.8)"
    for (let i = 0; i < 26; i++) pen.fillRect(...toMap([x + (random() - 0.5) * 1.6 * a, z + (random() - 0.5) * 1.6 * b]), resolution / 1024, resolution / 1024)
  }
  pen.globalCompositeOperation = "lighter"
  for (const [wide, tone] of [[0.011, "rgba(255,120,36,0.12)"], [0.0042, "rgba(255,150,62,0.5)"], [0.0014, "rgba(255,226,170,0.95)"]] as const) {
    pen.strokeStyle = tone
    pen.lineWidth = wide * resolution
    for (const avenue of AVENUES) {
      trace(avenue)
      pen.stroke()
    }
  }
  // The ring road: white one way, red the other.
  for (const [wide, tone] of [[0.012, "rgba(255,140,60,0.16)"], [0.0042, "rgba(255,64,30,0.8)"], [0.0015, "rgba(255,240,214,1)"]] as const) {
    pen.strokeStyle = tone
    pen.lineWidth = wide * resolution
    trace([...LIMITS, LIMITS[0]].map(([x, z]): Spot => [0.5 + (x - 0.5) * 0.986, z * 0.984]))
    pen.stroke()
  }
  pen.fillStyle = "#fff3d6"
  const speck = resolution / 1100
  for (const avenue of AVENUES) {
    const path = new THREE.CurvePath<THREE.Vector2>()
    for (let i = 1; i < avenue.length; i++) path.add(new THREE.LineCurve(new THREE.Vector2(...avenue[i - 1]), new THREE.Vector2(...avenue[i])))
    const count = Math.round(path.getLength() / 0.0034)
    for (let i = 0; i < count; i++) {
      const { x, y } = path.getPoint(i / count)
      for (const side of [-0.0016, 0.0016]) pen.fillRect(...toMap([x + side * 0.7, y + side]), speck, speck)
    }
  }
  pen.globalCompositeOperation = "source-over"
  for (const [wide, tone] of [[0.0215, "rgba(255,170,90,0.55)"], [0.0185, "#020509"]] as const) {
    pen.strokeStyle = tone
    pen.lineWidth = wide * resolution
    trace(SEINE)
    pen.stroke()
  }
  const streets = keep(group, new THREE.CanvasTexture(canvas))
  streets.colorSpace = THREE.SRGBColorSpace
  streets.anisotropy = 8

  // The ground, cut along the ring road, with what is under it.
  const slab = new THREE.ExtrudeGeometry(new THREE.Shape(LIMITS.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: 0.045, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.045, 0)
  const ground = new THREE.Mesh(
    slab,
    enrich(new THREE.MeshStandardMaterial({ color: "#191512", roughness: 0.85 }), {
      uniforms: { streets: { value: streets } },
      common: "uniform sampler2D streets;",
      fragment: /* glsl */ `
        if (vPlace.y > -0.0004) {
          vec3 glow = texture2D(streets, vec2(vPlace.x, 0.5 - vPlace.z)).rgb;
          diffuseColor.rgb = vec3(0.02, 0.018, 0.016);
          totalEmissiveRadiance += glow * glow * 2.6 + glow * 0.4;
        } else {
          float depth = -vPlace.y / 0.045;
          float layers = fbm3(vec3(vPlace.xz * 6.0, vPlace.y * 90.0));
          diffuseColor.rgb = mix(vec3(0.30, 0.23, 0.16), vec3(0.07, 0.055, 0.05), depth) * (0.4 + step(0.5, fract(vPlace.y * 160.0 + layers * 1.3)) * 0.35 + layers * 0.6);
          // Tunnels, with somebody still awake in them.
          float tunnel = step(0.965, hash3(floor(vec3(vPlace.x * 130.0, vPlace.y * 240.0, vPlace.z * 130.0)))) * step(0.12, depth) * step(depth, 0.6);
          totalEmissiveRadiance += vec3(1.0, 0.72, 0.34) * tunnel * 0.9 + vec3(1.0, 0.45, 0.15) * smoothstep(0.08, 0.0, depth) * 0.7;
        }`,
    }),
  )
  ground.receiveShadow = true
  city.add(ground)

  // The river: a dark mirror.
  const banks: number[] = []
  const bed: number[] = []
  const flow = new THREE.CatmullRomCurve3(SEINE.map(([x, z]) => new THREE.Vector3(x, 0.0003, z)))
  for (let i = 0; i <= 160; i++) {
    const [point, ahead] = [flow.getPoint(i / 160), flow.getTangent(i / 160)]
    banks.push(point.x - ahead.z * 0.0086, point.y, point.z + ahead.x * 0.0086, point.x + ahead.z * 0.0086, point.y, point.z - ahead.x * 0.0086)
    if (i) bed.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2)
  }
  const water = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(banks, 3))
  water.setIndex(bed)
  water.computeVertexNormals()
  const river = { time: { value: 0 } }
  city.add(
    new THREE.Mesh(
      water,
      enrich(new THREE.MeshPhysicalMaterial({ color: "#04080e", roughness: 0.12, metalness: 0.2, side: THREE.DoubleSide }), {
        uniforms: river,
        common: "uniform float time;",
        fragment: /* glsl */ `
          float a = noise(vec3(vPlace.xz * 420.0, time * 0.7)) - 0.5; float b = noise(vec3(vPlace.zx * 390.0 + 9.0, time * 0.6)) - 0.5;
          normal = lean(normal, vec3(a, 0.0, b) * 0.14);
          float lamps = pow(noise(vec3(vPlace.xz * vec2(90.0, 420.0), time * 0.2)), 7.0);
          totalEmissiveRadiance += vec3(1.0, 0.55, 0.2) * lamps * 0.35 + vec3(0.006, 0.010, 0.02);`,
      }),
    ),
  )
  // Bridges, all lit.
  const bridges = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.0012, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb263").multiplyScalar(0.9) }), 30)
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < 30; i++) {
    const u = 0.03 + (i / 30) * 0.95
    const ahead = flow.getTangent(u)
    bridges.setMatrixAt(i, matrix.compose(flow.getPoint(u).setY(0.0014), turn.setFromAxisAngle(up, Math.atan2(-ahead.z, ahead.x)), new THREE.Vector3(0.0011, 0.6, 0.0195)))
  }
  city.add(bridges)

  // Roofs of zinc and lit windows.
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const sizes = new Float32Array(blocks.length * 3)
  blocks.forEach(({ wide, high, deep }, i) => sizes.set([wide, high, deep], i * 3))
  box.setAttribute("size", new THREE.InstancedBufferAttribute(sizes, 3))
  const houses = new THREE.InstancedMesh(
    box,
    enrich(new THREE.MeshStandardMaterial({ color: "#7d776c", roughness: 0.72 }), {
      common: "varying vec3 vSize; varying vec3 vFace;\n#ifdef IS_VERTEX\nattribute vec3 size;\n#endif",
      vertex: "vSize = size; vFace = objectNormal; if (position.y > 0.5) transformed.xz *= 0.9;",
      fragment: /* glsl */ `
        vec3 p = vPlace * vSize;
        float own = hash1(vWhich * 0.37);
        if (vFace.y > 0.5) {
          // Zinc roofs around a courtyard, their two slopes, and dormer windows still lit.
          vec2 out_ = (0.5 - abs(vPlace.xz)) * vSize.xz * 0.9;
          float rim = min(out_.x, out_.y); float yard = step(0.00125, rim) * step(0.3, own);
          float ridge = smoothstep(0.00068, 0.00058, rim) * 0.5 + 0.5;
          float close = 1.0 - smoothstep(0.0002, 0.0008, fwidth(p.x) + fwidth(p.z));
          diffuseColor.rgb = mix(vec3(0.060, 0.075, 0.105), vec3(0.13, 0.08, 0.06), step(0.82, own)) * (0.6 + own * 0.5) * mix(0.8, ridge * 1.25, close);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), yard * 0.9);
          float dormer = step(0.86, hash3(vec3(floor(p.xz * 2600.0), vWhich))) * (1.0 - yard);
          totalEmissiveRadiance += vec3(1.0, 0.62, 0.28) * mix(0.045, dormer * 1.5, close) + vec3(1.0, 0.45, 0.15) * yard * 0.07 * step(0.6, fract(own * 9.0));
        } else {
          float along = abs(vFace.x) > 0.5 ? p.z : p.x;
          vec2 grid = vec2(along * 1500.0, p.y * 1550.0);
          float close = 1.0 - smoothstep(0.35, 1.1, max(fwidth(grid.x), fwidth(grid.y)));
          vec2 cell = floor(grid); vec2 inside = fract(grid);
          float pane = step(0.25, inside.x) * step(inside.x, 0.72) * step(0.22, inside.y) * step(inside.y, 0.8);
          float awake = step(0.66, hash3(vec3(cell, vWhich)));
          float glow = mix(0.13, pane * awake, close);
          diffuseColor.rgb = mix(vec3(0.42, 0.36, 0.28), vec3(0.52, 0.49, 0.44), own) * (0.55 + 0.3 * vPlace.y);
          vec3 lamp = mix(vec3(1.0, 0.56, 0.2), vec3(1.0, 0.82, 0.56), hash3(vec3(cell.yx, vWhich + 3.0)));
          totalEmissiveRadiance += lamp * glow * 1.5 + vec3(1.0, 0.42, 0.12) * pow(1.0 - vPlace.y, 2.0) * 0.55;
        }`,
    }),
    blocks.length,
  )
  const builder = houses.material.onBeforeCompile
  houses.material.onBeforeCompile = (shader, renderer) => {
    builder.call(houses.material, shader, renderer)
    shader.vertexShader = `#define IS_VERTEX\n${shader.vertexShader}`
  }
  blocks.forEach(({ x, z, turn: angle, wide, deep, high }, i) => houses.setMatrixAt(i, matrix.compose(new THREE.Vector3(x, 0, z), turn.setFromAxisAngle(up, -angle), new THREE.Vector3(wide, high, deep))))
  houses.castShadow = houses.receiveShadow = true
  houses.frustumCulled = false
  city.add(houses)

  const leaves = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    enrich(new THREE.MeshStandardMaterial({ color: "#20301a", roughness: 0.9 }), { fragment: "diffuseColor.rgb *= 0.5 + hash1(vWhich) * 0.9; totalEmissiveRadiance += vec3(1.0, 0.55, 0.2) * smoothstep(0.2, -0.9, vPlace.y) * 0.05;" }),
    trees.length,
  )
  trees.forEach(([x, z], i) => {
    const size = 0.0007 + (i % 7) * 0.00009
    leaves.setMatrixAt(i, matrix.makeScale(size, size * 1.15, size).setPosition(x, size, z))
  })
  leaves.castShadow = leaves.receiveShadow = true
  leaves.frustumCulled = false
  city.add(leaves)

  // The few things that stand out: the tower, the white domes on their hill, the star.
  const stone = enrich(new THREE.MeshStandardMaterial({ color: "#efe6d2", roughness: 0.7, emissive: "#ffcf90", emissiveIntensity: 0.4 }), {})
  const dome = (x: number, z: number, size: number, lift = 0) => {
    const parts = [new THREE.CylinderGeometry(size * 0.8, size * 0.9, size * 1.5, 20).translate(0, size * 0.75, 0), new THREE.SphereGeometry(size * 0.86, 20, 14).scale(1, 1.35, 1).translate(0, size * 1.6, 0), new THREE.CylinderGeometry(size * 0.1, size * 0.18, size * 0.8, 8).translate(0, size * 3, 0)]
    const mesh = new THREE.Mesh(mergeGeometries(parts), stone)
    mesh.position.set(x, lift, z)
    city.add(mesh)
  }
  const hill = place(2.3431, 48.8867)
  dome(...hill, 0.0038, 0.0045)
  for (const [x, z] of [[-0.0045, 0.002], [0.0045, 0.002], [-0.0045, -0.004], [0.0045, -0.004]]) dome(hill[0] + x, hill[1] + z, 0.0016, 0.0052)
  dome(...place(2.3462, 48.8462), 0.0032, 0.002)
  dome(...place(2.3125, 48.855), 0.0034)
  const arch = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.0055, 0.0026), stone)
  arch.position.set(...([place(2.295, 48.8738)[0], 0.0027, place(2.295, 48.8738)[1]] as const))
  city.add(arch)
  const [tx, tz] = place(2.2945, 48.8583)
  const small: Beam[] = []
  for (let i = 0; i < 9; i++) {
    const [low, high] = [i / 9, (i + 1) / 9].map((height): [number, number] => [height * 0.0345, read(PROFILE, height) * (1 - height * 0.9) * 0.034 + 0.0001])
    for (const [y, z] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) small.push([new THREE.Vector3(tx + y * low[1], low[0], tz + z * low[1]), new THREE.Vector3(tx + y * high[1], high[0], tz + z * high[1]), 0.0009 * (1 - i / 14)])
  }
  for (const [height, half] of [[0.0058, 0.0042], [0.0117, 0.0024], [0.0285, 0.0006]]) small.push([new THREE.Vector3(tx, height, tz), new THREE.Vector3(tx, height + 0.0006, tz), half * 2])
  city.add(sticks(small, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: "#8a6242", roughness: 0.6, emissive: "#ff9a48", emissiveIntensity: 0.5 })))
  // Its lighthouse sweeps the sky.
  const sweep = new THREE.Group()
  sweep.position.set(tx, 0.0325, tz)
  for (const way of [0, Math.PI]) {
    const ray = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0006, 0.018, 0.42, 20, 1, true).translate(0, -0.21, 0).rotateZ(Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        vertexShader: "varying float vFar; varying float vEdge; void main() { vFar = position.x / 0.42; vec4 at = modelViewMatrix * vec4(position, 1.0); vEdge = abs(dot(normalize(normalMatrix * normal), normalize(at.xyz))); gl_Position = projectionMatrix * at; }",
        fragmentShader: "varying float vFar; varying float vEdge; void main() { float a = pow(max(0.0, 1.0 - vFar), 1.7) * vEdge * 0.10; gl_FragColor = vec4(vec3(0.8, 0.88, 1.0) * a, a); }",
      }),
    )
    ray.rotation.y = way
    ray.renderOrder = 8
    sweep.add(ray)
  }
  city.add(sweep)
  return {
    group,
    update: ({ time, units }) => {
      river.time.value = time
      sweep.visible = units < 60
      sweep.rotation.y = time * 0.5
    },
  }
}
