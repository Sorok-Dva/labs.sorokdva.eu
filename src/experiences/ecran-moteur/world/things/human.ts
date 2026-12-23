import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { t } from "../../../../shared/i18n.ts"
import { createRandom } from "../../../../shared/random.ts"
import { enrich } from "../glsl.ts"
import { keep, type Quality, type Thing } from "./thing.ts"

/** Half width of the body of a guitar, from its bottom to the neck, in metres. */
const OUTLINE = [[0, 0], [0.002, 0.05], [0.016, 0.105], [0.055, 0.158], [0.11, 0.186], [0.17, 0.184], [0.225, 0.158], [0.27, 0.13], [0.305, 0.121], [0.345, 0.126], [0.39, 0.139], [0.435, 0.137], [0.468, 0.11], [0.484, 0.065], [0.488, 0.03], [0.488, 0]] as const
const BRIDGE = 0.158
const NUT = 0.806
const HOLE = { x: 0.334, radius: 0.0475 }

const VARNISH = { clearcoat: 1, clearcoatRoughness: 0.07, roughness: 0.42 } as const

/** A folk guitar on its back, one metre from the strap button to the end of the head. */
export function createGuitar({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const guitar = new THREE.Group()
  guitar.position.set(0, -0.17, -0.04)
  guitar.rotation.x = 0.34
  group.add(guitar)
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    guitar.add(mesh)
    return mesh
  }
  const half = new THREE.SplineCurve(OUTLINE.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(90)
  const loop = [...half, ...half.slice(1, -1).reverse().map(({ x, y }) => new THREE.Vector2(x, -y))]
  const depth = 0.1

  const spruce = enrich(new THREE.MeshPhysicalMaterial({ color: "#d99a52", ...VARNISH }), {
    fragment: /* glsl */ `
      // Seen from above: x along the grain, z across it.
      float bend = fbm3(vec3(vPlace.x * 2.0, vPlace.z * 6.0, 1.0)) * 0.012;
      float side = abs(vPlace.z) + bend;
      float years = side * 620.0 * (1.0 - side * 1.2) + noise(vec3(vPlace.x * 3.0, side * 40.0, 0.0)) * 2.2;
      float near = 1.0 - smoothstep(0.7, 2.4, fwidth(years));
      float ring = mix(0.3, pow(0.5 + 0.5 * sin(years), 3.0), near);
      float fibre = noise(vec3(vPlace.x * 26.0, vPlace.z * 1500.0, 2.0));
      float silk = noise(vec3(vPlace.x * 160.0, vPlace.z * 22.0, 7.0));
      vec3 wood = mix(vec3(0.60, 0.27, 0.075), vec3(0.34, 0.12, 0.026), ring * 0.66);
      wood *= 0.90 + (fibre - 0.5) * 0.2 * near + smoothstep(0.6, 0.9, silk) * 0.12 * near;
      wood *= mix(0.62, 1.06, smoothstep(0.26, 0.02, length(vec2((vPlace.x - 0.2) * 0.75, vPlace.z))));
      // Rosette: thin rings, then a mosaic.
      float r = length(vec2(vPlace.x - ${HOLE.x}, vPlace.z)) - ${HOLE.radius};
      float angle = atan(vPlace.z, vPlace.x - ${HOLE.x});
      float band = step(0.0075, r) * step(r, 0.0165);
      float tile = step(0.5, fract(angle * 11.4592)) ; float row = step(0.5, fract((r - 0.0075) / 0.006));
      vec3 mosaic = mix(vec3(0.03, 0.02, 0.015), mix(vec3(0.08, 0.36, 0.34), vec3(0.75, 0.62, 0.40), row), abs(tile - row));
      wood = mix(wood, mosaic, band);
      float lines = step(0.0045, r) * step(r, 0.0058) + step(0.0182, r) * step(r, 0.0195);
      wood = mix(wood, vec3(0.045, 0.022, 0.012), clamp(lines, 0.0, 1.0));
      diffuseColor.rgb = wood;`,
  })
  const rosewood = (scale: number, varnish = true) =>
    enrich(new THREE.MeshPhysicalMaterial({ color: "#3b160a", ...(varnish ? VARNISH : { roughness: 0.55 }), side: THREE.DoubleSide }), {
      fragment: /* glsl */ `
        vec3 p = vPlace * vec3(3.0, 30.0, 30.0) * ${scale.toFixed(2)};
        float flow = fbm(p + fbm3(p * 0.7) * 1.6); float pores = noise(vPlace * vec3(90.0, 1100.0, 1100.0));
        diffuseColor.rgb = mix(vec3(0.045, 0.014, 0.008), vec3(0.34, 0.115, 0.045), smoothstep(0.3, 0.72, flow)) * (0.8 + pores * 0.3);`,
    })
  const ebony = () => enrich(new THREE.MeshPhysicalMaterial({ color: "#0d0908", roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.4 }), { fragment: "float g = noise(vPlace * vec3(40.0, 900.0, 900.0)); diffuseColor.rgb *= 0.7 + g * 0.8; roughnessFactor = 0.32 + g * 0.2;" })
  const bone = new THREE.MeshPhysicalMaterial({ color: "#efe3c6", roughness: 0.35, clearcoat: 0.5 })
  const steel = new THREE.MeshStandardMaterial({ color: "#d9dce0", metalness: 1, roughness: 0.2 })

  // Soundboard, with a real hole.
  const board = new THREE.Shape(loop)
  const hole = new THREE.Path()
  hole.absarc(HOLE.x, 0, HOLE.radius, 0, Math.PI * 2, true)
  board.holes.push(hole)
  add(new THREE.ExtrudeGeometry(board, { depth: 0.004, bevelEnabled: false, curveSegments: 72 }).rotateX(-Math.PI / 2), spruce)
  add(new THREE.ShapeGeometry(new THREE.Shape(loop)).rotateX(-Math.PI / 2).translate(0, -depth, 0), rosewood(1))
  // Nobody has ever seen the inside of a guitar in full light.
  add(new THREE.ShapeGeometry(new THREE.Shape(loop)).rotateX(-Math.PI / 2).translate(0, -0.034, 0), new THREE.MeshBasicMaterial({ color: "#070302" })).scale.set(0.98, 1, 0.97)
  const wall = { positions: [] as number[], index: [] as number[] }
  loop.forEach(({ x, y }, i) => {
    wall.positions.push(x, 0, y, x, -depth, y)
    const [a, b] = [i * 2, ((i + 1) % loop.length) * 2]
    wall.index.push(a, a + 1, b, b, a + 1, b + 1)
  })
  const sides = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(wall.positions, 3))
  sides.setIndex(wall.index)
  sides.computeVertexNormals()
  add(sides, rosewood(1))
  for (const [y, wide, material] of [[0.0035, 0.0032, bone], [-depth, 0.0028, bone]] as const) {
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop.map(({ x, y: z }) => new THREE.Vector3(x, y, z)), true), 240, wide, 8, true), material)
  }
  // Teardrop that protects the wood from the pick.
  const guard = new THREE.Shape()
  guard.moveTo(0.372, 0.036)
  guard.bezierCurveTo(0.385, 0.07, 0.37, 0.096, 0.33, 0.112)
  guard.bezierCurveTo(0.27, 0.13, 0.225, 0.112, 0.238, 0.085)
  guard.bezierCurveTo(0.248, 0.066, 0.275, 0.062, 0.285, 0.03)
  guard.absarc(HOLE.x, 0, 0.058, 2.6, 0.75, true)
  add(new THREE.ExtrudeGeometry(guard, { depth: 0.0008, bevelThickness: 0.0004, bevelSize: 0.0004, bevelSegments: 2, curveSegments: 24 }).rotateX(Math.PI / 2).translate(0, 0.0058, 0), enrich(new THREE.MeshPhysicalMaterial({ color: "#140605", roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3 }), { fragment: "float m = fbm(vPlace * 55.0); diffuseColor.rgb = mix(vec3(0.02, 0.006, 0.004), vec3(0.30, 0.075, 0.02), smoothstep(0.45, 0.62, m));" }))

  // Bridge, saddle and pins.
  add(new RoundedBoxGeometry(0.036, 0.009, 0.155, 4, 0.0035), ebony(), BRIDGE - 0.004, 0.0085)
  add(new RoundedBoxGeometry(0.0032, 0.009, 0.078, 2, 0.001), bone, BRIDGE + 0.004, 0.0145).rotation.y = 0.04
  // Neck, fingerboard and head.
  const taper = (x: number) => 0.0275 - ((x - 0.4) / (NUT - 0.4)) * 0.0055
  const plank = (from: number, to: number, wide: (x: number) => number, thick: number) => {
    const shape = new THREE.Shape([new THREE.Vector2(from, wide(from)), new THREE.Vector2(to, wide(to)), new THREE.Vector2(to, -wide(to)), new THREE.Vector2(from, -wide(from))])
    return new THREE.ExtrudeGeometry(shape, { depth: thick - 0.001, bevelThickness: 0.0005, bevelSize: 0.0005, bevelSegments: 2 }).rotateX(-Math.PI / 2)
  }
  add(plank(0.39, NUT, taper, 0.006), ebony(), 0, 0.0048)
  const neck = new THREE.CylinderGeometry(0.0235, 0.0275, NUT - 0.47, 32, 1, false, Math.PI, Math.PI).rotateZ(-Math.PI / 2).scale(1, 0.86, 1)
  add(neck, rosewood(1.4), (NUT + 0.47) / 2, 0.0052)
  const crown = new THREE.Shape()
  crown.moveTo(NUT - 0.004, 0.0225)
  crown.bezierCurveTo(NUT + 0.02, 0.024, NUT + 0.025, 0.037, NUT + 0.045, 0.0365)
  crown.lineTo(0.985, 0.033)
  crown.quadraticCurveTo(0.999, 0.018, 0.996, 0)
  crown.quadraticCurveTo(0.999, -0.018, 0.985, -0.033)
  crown.lineTo(NUT + 0.045, -0.0365)
  crown.bezierCurveTo(NUT + 0.025, -0.037, NUT + 0.02, -0.024, NUT - 0.004, -0.0225)
  const head = new THREE.Group()
  const face = new THREE.Mesh(new THREE.ExtrudeGeometry(crown, { depth: 0.013, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 3, curveSegments: 20 }).rotateX(-Math.PI / 2).translate(0, -0.0105, 0), rosewood(1.4))
  face.castShadow = face.receiveShadow = true
  head.add(face)
  guitar.add(head)
  add(new RoundedBoxGeometry(0.005, 0.011, 0.0445, 2, 0.0012), bone, NUT + 0.001, 0.0075)
  const frets = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0011, 0.0011, 1, 8).rotateX(Math.PI / 2), steel, 20)
  const matrix = new THREE.Matrix4()
  const fret = (n: number) => NUT - (NUT - BRIDGE) * (1 - 2 ** (-n / 12))
  for (let n = 1; n <= 20; n++) frets.setMatrixAt(n - 1, matrix.makeScale(1, 1, taper(fret(n)) * 2 - 0.001).setPosition(Math.max(0.392, fret(n)), 0.0112, 0))
  frets.castShadow = true
  frets.frustumCulled = false
  guitar.add(frets)
  const pearl = new THREE.MeshPhysicalMaterial({ color: "#e9f3ee", roughness: 0.2, iridescence: 1, iridescenceIOR: 1.6, clearcoat: 1 })
  for (const n of [3, 5, 7, 9, 12, 15]) for (const z of n === 12 ? [-0.011, 0.011] : [0]) add(new THREE.CylinderGeometry(0.0031, 0.0031, 0.0006, 20), pearl, (fret(n) + fret(n - 1)) / 2, 0.0111, z)

  // Six strings, that nobody has stopped yet.
  const pulse = { time: { value: 0 }, stir: { value: 0 } }
  for (let i = 0; i < 6; i++) {
    const [low, high] = [(i - 2.5) * 0.0108, (i - 2.5) * 0.0073]
    const wide = [0.00078, 0.00066, 0.00056, 0.00048, 0.00038, 0.00032][5 - i]
    const isWound = i >= 2
    const length = NUT - BRIDGE
    const string = enrich(new THREE.MeshStandardMaterial({ color: isWound ? "#c98a4a" : "#e6e9ee", metalness: 1, roughness: 0.28 }), {
      uniforms: pulse,
      common: "uniform float time; uniform float stir;",
      vertex: `transformed.z += sin(uv.y * 3.14159) * sin(time * ${(61 + i * 9).toFixed(1)}) * stir * 0.0016;`,
      fragment: isWound ? "normal = lean(normal, vec3(sin(vPlace.x * 5200.0) * 0.6 * (1.0 - smoothstep(0.0002, 0.0009, fwidth(vPlace.x))), 0.0, 0.0));" : "",
    })
    const geometry = new THREE.CylinderGeometry(wide, wide, 1, 8, detail < 1 ? 24 : 60, true)
    const [from, to] = [new THREE.Vector3(BRIDGE, 0.0178, low), new THREE.Vector3(NUT, 0.0132, high)]
    geometry.scale(1, length, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
    const mesh = add(geometry, string)
    mesh.frustumCulled = false
    // To the pins on one side, to the pegs on the other.
    add(new THREE.SphereGeometry(0.0032, 16, 12), bone, BRIDGE - 0.012, 0.0135, low)
    const isLeft = i < 3
    const [px, pz] = [NUT + 0.052 + (isLeft ? i : 5 - i) * 0.052, isLeft ? -0.021 : 0.021]
    const ends = [[new THREE.Vector3(BRIDGE - 0.012, 0.0135, low), from], [to, new THREE.Vector3(px, 0.0115, pz)]]
    for (const [a, b] of ends) {
      const way = b.clone().sub(a)
      add(new THREE.CylinderGeometry(wide, wide, way.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())), string, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    }
    add(new THREE.CylinderGeometry(0.0032, 0.0036, 0.014, 18), steel, px, 0.0095, pz)
    add(new THREE.CylinderGeometry(0.0062, 0.0062, 0.0016, 24), steel, px, 0.0048, pz)
    add(new THREE.CylinderGeometry(0.0016, 0.0016, 0.022, 10).rotateX(Math.PI / 2), steel, px, -0.004, pz * 2.1)
    add(new RoundedBoxGeometry(0.0135, 0.0075, 0.01, 3, 0.003), steel, px, -0.004, pz * 2.7)
  }
  return {
    group,
    update: ({ time, light }) => {
      pulse.time.value = time
      pulse.stir.value = light
    },
  }
}

/** Letters of light above the windscreen. */
function createSign(text: string, wide: number, high: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = wide * 8
  canvas.height = high * 8
  const small = document.createElement("canvas")
  small.width = wide
  small.height = high
  const pen = small.getContext("2d", { willReadFrequently: true })!
  pen.fillStyle = "#fff"
  pen.font = `700 ${high - 3}px Arial, sans-serif`
  pen.textAlign = "center"
  pen.textBaseline = "middle"
  pen.fillText(text, wide / 2, high / 2 + 1)
  const { data } = pen.getImageData(0, 0, wide, high)
  const context = canvas.getContext("2d")!
  context.fillStyle = "#050302"
  context.fillRect(0, 0, canvas.width, canvas.height)
  for (let y = 0; y < high; y++) {
    for (let x = 0; x < wide; x++) {
      const level = data[(y * wide + x) * 4 + 3] / 255
      context.fillStyle = level > 0.45 ? "#ffb02e" : "#1a0f05"
      context.beginPath()
      context.arc(x * 8 + 4, y * 8 + 4, 3.1, 0, 7)
      context.fill()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** A city bus at night, lights on, hardly anybody inside. Twelve metres. */
export function createBus(_quality: Quality): Thing {
  const group = new THREE.Group()
  const bus = new THREE.Group()
  // From here on, in metres: the front is at x = 12, the wheels at y = 0.
  bus.scale.setScalar(1 / 12)
  bus.position.set(0, -0.415, -0.06)
  group.add(bus)
  const random = createRandom(42)
  const [long, wide, floor, belt, eaves, roof] = [12, 2.55, 0.32, 1.32, 2.62, 3.0]
  const side = wide / 2
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const part = new THREE.Mesh(geometry, material)
    part.position.set(x, y, z)
    part.castShadow = part.receiveShadow = true
    bus.add(part)
    return part
  }
  const paint = enrich(new THREE.MeshPhysicalMaterial({ color: "#0f6f66", roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06 }), {
    fragment: /* glsl */ `
      float sweep = vPlace.x * 0.42 + 0.1 - vPlace.y * 0.9;
      vec3 cream = vec3(0.80, 0.77, 0.68); vec3 jade = vec3(0.012, 0.20, 0.175); vec3 mint = vec3(0.10, 0.55, 0.44);
      diffuseColor.rgb = vPlace.y > 1.25 ? cream : mix(jade, cream, smoothstep(0.0, 0.03, sin(sweep * 0.9) - 0.93));
      diffuseColor.rgb = mix(diffuseColor.rgb, mint, step(abs(vPlace.y - 1.16), 0.035));
      float dirt = smoothstep(0.95, 0.3, vPlace.y) * fbm3(vPlace * 2.2);
      diffuseColor.rgb *= 1.0 - dirt * 0.65; roughnessFactor += dirt * 0.4;
      float seam = min(abs(fract(vPlace.x / 1.5) - 0.5) * 1.5, abs(vPlace.y - 0.62));
      diffuseColor.rgb *= mix(0.35, 1.0, smoothstep(0.004, 0.012, seam));`,
  })
  const black = new THREE.MeshStandardMaterial({ color: "#08090b", roughness: 0.5 })
  const rubber = new THREE.MeshStandardMaterial({ color: "#0b0b0c", roughness: 0.85 })
  const steel = new THREE.MeshStandardMaterial({ color: "#aeb4ba", metalness: 1, roughness: 0.3 })
  const glass = new THREE.MeshPhysicalMaterial({ color: "#0a1418", roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 2.4 })
  const lit = (color: string, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) })

  // Lower panels, cut around the wheels.
  const wheels = [2.75, 9.25]
  const skirt = new THREE.Shape()
  skirt.moveTo(0.12, floor)
  for (const x of wheels) {
    skirt.lineTo(x - 0.62, floor)
    skirt.absarc(x, 0.48, 0.62, Math.PI + 0.26, -0.26, true)
  }
  skirt.lineTo(long - 0.1, floor)
  skirt.quadraticCurveTo(long, floor, long, floor + 0.2)
  skirt.lineTo(long - 0.03, belt)
  skirt.lineTo(0.03, belt)
  skirt.lineTo(0, floor + 0.16)
  skirt.quadraticCurveTo(0, floor, 0.12, floor)
  for (const way of [1, -1]) mesh(new THREE.ExtrudeGeometry(skirt, { depth: 0.05, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 3, curveSegments: 26 }), paint, 0, 0, way * (side - 0.05) - 0.025)
  mesh(new THREE.BoxGeometry(long - 0.2, 0.1, wide - 0.14), black, long / 2, floor + 0.05)
  mesh(new RoundedBoxGeometry(0.12, belt - floor, wide - 0.06, 4, 0.05), paint, 0.05, (floor + belt) / 2)
  mesh(new RoundedBoxGeometry(0.12, belt - floor - 0.05, wide - 0.06, 4, 0.05), paint, long - 0.055, (floor + belt) / 2)
  // Roof, and what is on it.
  mesh(new RoundedBoxGeometry(long - 0.06, roof - eaves + 0.06, wide, 6, 0.16), paint, long / 2, (roof + eaves) / 2)
  for (const [x, l] of [[2.2, 2.3], [6.4, 2.7]]) {
    mesh(new RoundedBoxGeometry(l, 0.26, 1.7, 4, 0.1), new THREE.MeshPhysicalMaterial({ color: "#c9c7bd", roughness: 0.45, clearcoat: 0.4 }), x, roof + 0.12)
    for (let k = 0; k < 9; k++) mesh(new THREE.BoxGeometry(0.03, 0.02, 1.2), black, x - l * 0.36 + k * l * 0.09, roof + 0.25)
  }
  mesh(new RoundedBoxGeometry(1.1, 0.08, 0.7, 3, 0.03), black, 9.8, roof + 0.03)
  // Pillars between the windows, and the doors on this side.
  const posts = [0.06, 1.55, 3.05, 4.5, 5.0, 6.35, 7.85, 9.3, 10.55, 11.9]
  for (const way of [1, -1]) for (const x of posts) mesh(new THREE.BoxGeometry(x > 11 || x < 0.1 ? 0.12 : 0.09, eaves - belt + 0.06, 0.05), black, x, (belt + eaves) / 2, way * (side - 0.035))
  for (const way of [1, -1]) mesh(new THREE.BoxGeometry(long - 0.1, eaves - belt, 0.012), glass, long / 2, (belt + eaves) / 2, way * (side - 0.008)).castShadow = false
  for (const [x, l] of [[5.0, 1.35], [10.6, 1.2]]) {
    for (const k of [0.02, 0.5, 0.98]) mesh(new RoundedBoxGeometry(0.07, eaves - floor - 0.03, 0.05, 2, 0.015), black, x + l * k, (floor + eaves) / 2, side + 0.012)
    for (const y of [floor + 0.05, eaves - 0.05]) mesh(new RoundedBoxGeometry(l, 0.1, 0.05, 2, 0.015), black, x + l / 2, y, side + 0.012)
    for (const k of [0.27, 0.73]) mesh(new RoundedBoxGeometry(l * 0.4, eaves - floor - 0.26, 0.03, 2, 0.012), glass, x + l * k, (floor + eaves) / 2, side + 0.022)
  }
  // Windscreen and back window.
  mesh(new RoundedBoxGeometry(0.03, eaves - belt + 0.2, wide - 0.16, 3, 0.014), glass, long - 0.02, (belt + eaves) / 2 - 0.08).castShadow = false
  mesh(new RoundedBoxGeometry(0.04, 0.86, wide - 0.5, 3, 0.018), glass, 0.0, 1.98)
  const sign = keep(group, createSign(t("42 Soleil", "42 Sun"), 74, 15))
  const letters = () => new THREE.MeshBasicMaterial({ map: sign, color: new THREE.Color(1.9, 1.9, 1.9) })
  mesh(new THREE.PlaneGeometry(1.6, 0.32).rotateY(Math.PI / 2), letters(), long + 0.012, eaves - 0.05)
  mesh(new THREE.PlaneGeometry(1.3, 0.27), letters(), 9.95, eaves - 0.15, side + 0.03)
  mesh(new THREE.PlaneGeometry(0.85, 0.24).rotateY(-Math.PI / 2), letters(), -0.024, 2.66, 0)

  // Inside: floor, seats, bars, tubes of light, and a few people.
  mesh(new THREE.BoxGeometry(long - 0.3, 0.05, wide - 0.2), new THREE.MeshStandardMaterial({ color: "#5a5048", roughness: 0.7, emissive: "#ffb76b", emissiveIntensity: 0.12 }), long / 2, 0.62)
  mesh(new THREE.BoxGeometry(long - 0.3, 0.02, wide - 0.16), new THREE.MeshStandardMaterial({ color: "#e8dfcc", emissive: "#ffd9a0", emissiveIntensity: 1.1 }), long / 2, eaves - 0.03)
  for (const z of [-0.55, 0.55]) mesh(new THREE.BoxGeometry(long - 0.9, 0.035, 0.1), lit("#ffe2b4", 3.4), long / 2 - 0.1, eaves - 0.05, z).castShadow = false
  const cloth = enrich(new THREE.MeshStandardMaterial({ color: "#1c6f8c", roughness: 0.9, emissive: "#1c6f8c", emissiveIntensity: 0.4 }), { fragment: "diffuseColor.rgb *= 0.7 + 0.6 * step(0.5, noise(vPlace * 40.0));" })
  const skin = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: color, emissiveIntensity: 0.18 })
  for (const z of [-0.95, -0.52, 0.52, 0.95]) {
    for (let x = 0.8; x < 10.2; x += 0.86) {
      if (z > 0 && ((x > 4.6 && x < 6.6) || x > 9.6)) continue
      mesh(new RoundedBoxGeometry(0.42, 0.09, 0.4, 2, 0.035), cloth, x, 1.06, z)
      mesh(new RoundedBoxGeometry(0.09, 0.66, 0.4, 2, 0.035), cloth, x - 0.2, 1.4, z).rotation.z = 0.1
      if (random() > 0.18) continue
      const coat = skin(["#8f2f22", "#a9772a", "#22365a", "#4c5f35", "#5c4a6a"][Math.floor(random() * 5)])
      mesh(new RoundedBoxGeometry(0.24, 0.56, 0.4, 4, 0.1), coat, x + 0.02, 1.4, z)
      mesh(new THREE.SphereGeometry(0.12, 20, 16), skin(["#8a5a3c", "#d9a47c", "#4a2e20", "#e3b894"][Math.floor(random() * 4)]), x + 0.05, 1.82, z)
      mesh(new THREE.SphereGeometry(0.128, 20, 12, 0, 7, 0, 1.5), skin(["#1a1210", "#3b2416", "#6a4a2a", "#120d0b"][Math.floor(random() * 4)]), x + 0.03, 1.84, z)
    }
  }
  for (let x = 1.6; x < 11; x += 1.45) mesh(new THREE.CylinderGeometry(0.018, 0.018, eaves - 0.66, 10), new THREE.MeshStandardMaterial({ color: "#ffc23d", roughness: 0.4, emissive: "#a86a10", emissiveIntensity: 0.3 }), x, (eaves + 0.62) / 2, x % 2 > 1 ? 0.33 : -0.33)

  for (const x of wheels) {
    for (const way of [1, -1]) {
      mesh(new THREE.TorusGeometry(0.36, 0.13, 18, 48).scale(1, 1, 1.15), rubber, x, 0.48, way * (side - 0.17))
      mesh(new THREE.CylinderGeometry(0.29, 0.25, 0.14, 40).rotateX((Math.PI / 2) * way), steel, x, 0.48, way * (side - 0.12))
      for (let k = 0; k < 10; k++) mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 8).rotateX(Math.PI / 2), black, x + Math.cos((k / 10) * 6.283) * 0.18, 0.48 + Math.sin((k / 10) * 6.283) * 0.18, way * (side - 0.04))
    }
  }
  // Lights: white in front, red behind.
  for (const z of [-0.95, 0.95]) {
    mesh(new RoundedBoxGeometry(0.05, 0.17, 0.42, 4, 0.02), lit("#fff2d8", 7), long + 0.005, 0.78, z)
    mesh(new RoundedBoxGeometry(0.05, 0.42, 0.13, 4, 0.02), lit("#ff1c10", 3.6), -0.02, 0.98, z * 1.17)
    mesh(new RoundedBoxGeometry(0.05, 0.1, 0.13, 4, 0.02), lit("#ff8a10", 2), -0.02, 1.27, z * 1.17)
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 1.7, 9, 40, 1, true).translate(0, -4.5, 0).rotateZ(Math.PI / 2 - 0.05),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        vertexShader: "varying float vFar; varying float vEdge; void main() { vFar = position.x / 9.0; vec4 at = modelViewMatrix * vec4(position, 1.0); vEdge = abs(dot(normalize(normalMatrix * normal), normalize(at.xyz))); gl_Position = projectionMatrix * at; }",
        fragmentShader: "varying float vFar; varying float vEdge; void main() { float a = pow(max(0.0, 1.0 - vFar), 2.2) * vEdge * vEdge * 0.16; gl_FragColor = vec4(vec3(1.0, 0.88, 0.68) * a, a); }",
      }),
    )
    beam.position.set(long + 0.03, 0.78, z)
    beam.renderOrder = 8
    bus.add(beam)
  }
  mesh(new RoundedBoxGeometry(0.03, 0.12, 0.5, 2, 0.012), new THREE.MeshStandardMaterial({ color: "#e8e8e2", roughness: 0.5 }), -0.03, 0.6, 0)
  // Mirrors, like the ears of a hare.
  for (const way of [1, -1]) {
    const arm = mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.45, 0.06, way * 0.1), new THREE.Vector3(0.48, -0.3, way * 0.2)), 20, 0.028, 8), black, long - 0.12, 2.72, way * (side - 0.12))
    arm.castShadow = false
    mesh(new RoundedBoxGeometry(0.12, 0.46, 0.24, 4, 0.05), black, long + 0.38, 2.22, way * (side + 0.1))
  }
  return { group, lamp: { at: new THREE.Vector3(0.52, -0.415 + 2.2 / 12, -0.06), color: "#ffcf92", power: 5 } }
}
