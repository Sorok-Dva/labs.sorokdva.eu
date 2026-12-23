import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { lerp, smoothstep, TAU } from "../../../../shared/math.ts"
import { createRandom } from "../../../../shared/random.ts"
import { enrich } from "../glsl.ts"
import { bulge, keep, loft, type Quality, type Thing } from "./thing.ts"

type Place = [x: number, y: number, z: number]
const curve = (...places: Place[]) => {
  const spline = new THREE.CatmullRomCurve3(places.map((place) => new THREE.Vector3(...place)), false, "centripetal")
  return (u: number) => spline.getPoint(u)
}
/** Straight pieces one after the other, as in a leg. */
const limb = (path: (u: number) => THREE.Vector3, thick: number, thin: number, swell = 0, along = 26) =>
  loft(path, (u) => {
    const wide = (lerp(thick, thin, u) + Math.sin(u * Math.PI) * swell) * smoothstep(0, 0.04, u) * smoothstep(1, 0.95, u)
    return [wide, wide]
  }, along, 12)

const CHITIN = /* glsl */ `
float shell(vec3 p) { vec2 c = cells(p * 130.0); return smoothstep(0.0, 0.35, c.y - c.x) * 0.6 + noise(p * 60.0) * 0.5; }`

function chitin(dark: string, light: string, scale: number): THREE.MeshPhysicalMaterial {
  return enrich(new THREE.MeshPhysicalMaterial({ color: dark, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.22 }), {
    uniforms: { light: { value: new THREE.Color(light) } },
    common: `uniform vec3 light;\n${CHITIN}`,
    fragment: /* glsl */ `
      float fine = 1.0 - smoothstep(0.002, 0.008, length(fwidth(vPlace)));
      float e = 0.0009; float h = shell(vPlace);
      vec3 slope = vec3(shell(vPlace + vec3(e, 0, 0)) - h, shell(vPlace + vec3(0, e, 0)) - h, shell(vPlace + vec3(0, 0, e)) - h) / e;
      normal = lean(normal, slope * 0.0016 * ${scale.toFixed(2)} * fine);
      float edge = 1.0 - max(0.0, dot(normal, normalize(vViewPosition)));
      float mottle = fbm3(vPlace * 9.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, light * 0.5, smoothstep(0.35, 0.75, mottle) * 0.35);
      roughnessFactor = 0.24 + (1.0 - h) * 0.18 * fine;
      // Thin parts glow against the light.
      totalEmissiveRadiance += light * (pow(edge, 3.2) * 0.5 + 0.012);`,
  })
}

/** An ant on its way, looking towards x. */
export function createAnt({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const ant = new THREE.Group()
  ant.position.set(-0.55, 0.257, 0)
  group.add(ant)
  const random = createRandom(6)
  const shell = chitin("#1c0a05", "#c4501a", 1)
  const amber = chitin("#3a1407", "#ff8a35", 0.6)
  const fineness = detail < 1 ? 0.6 : 1
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = ant) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const around = Math.round(56 * fineness)

  // Abdomen: rings sliding one under the other.
  const gasterPath = curve([0.0, -0.03, 0], [0.1, 0.012, 0], [0.22, 0.03, 0], [0.33, 0.012, 0], [0.405, -0.02, 0])
  const gaster = (u: number): [number, number] => {
    const share = 1 - u
    const wide = 0.128 * Math.sin(Math.PI * share ** 0.74) ** 0.66
    const ring = [0, 0.3, 0.53, 0.71, 0.85, 1].findLastIndex((from) => share >= from)
    const [from, to] = [[0, 0.3], [0.3, 0.53], [0.53, 0.71], [0.71, 0.85], [0.85, 1.01], [1, 1.01]][ring]
    const inside = (share - from) / (to - from)
    const step = 1 + 0.02 * inside - 0.045 * smoothstep(0.93, 1, inside)
    return [wide * step, wide * step * 0.94]
  }
  add(loft(gasterPath, gaster, Math.round(190 * fineness), around), shell)
  // Waist, with its scale standing up.
  add(loft(curve([0.395, -0.018, 0], [0.43, 0.0, 0], [0.475, -0.012, 0]), (u) => [0.017 + bulge(u, 0.6) * 0.014, 0.016 + Math.exp(-(((u - 0.5) / 0.16) ** 2)) * 0.034, Math.exp(-(((u - 0.5) / 0.16) ** 2)) * 0.018], 40, 24), shell)
  // Thorax: a low back, then the hump of the shoulders.
  add(
    loft(curve([0.462, -0.012, 0], [0.54, 0.008, 0], [0.62, 0.02, 0], [0.7, 0.03, 0], [0.752, 0.03, 0]), (u) => {
      const wide = 0.058 * Math.sin(Math.PI * Math.min(1, u * 0.96 + 0.02)) ** 0.5
      const waist = 1 - 0.2 * Math.exp(-(((u - 0.42) / 0.09) ** 2))
      return [wide * waist * lerp(0.74, 1.05, u), wide * waist * lerp(0.95, 1.12, u), 0]
    }, Math.round(110 * fineness), around),
    shell,
  )
  add(loft(curve([0.735, 0.03, 0], [0.775, 0.028, 0]), () => [0.019, 0.019], 6, 18), shell)
  // Head: broad at the back, with two lobes, narrower in front.
  const head = new THREE.Group()
  head.position.set(0.755, 0.026, 0)
  head.rotation.z = -0.32
  ant.add(head)
  const skull = loft(curve([0, 0, 0], [0.09, 0.004, 0], [0.192, -0.004, 0]), (u) => {
    const wide = 0.094 * Math.sin(Math.PI * u ** 0.62) ** 0.52
    return [wide * lerp(1.04, 0.86, u), wide * lerp(0.74, 0.62, u)]
  }, Math.round(90 * fineness), around)
  const at = skull.getAttribute("position")
  for (let i = 0; i < at.count; i++) {
    const [x, z] = [at.getX(i), at.getZ(i)]
    at.setX(i, x - 0.02 * smoothstep(0.07, 0, x) * Math.min(1, Math.abs(z) / 0.05) + 0.012 * smoothstep(0.05, 0, x) * (1 - Math.min(1, Math.abs(z) / 0.03)))
  }
  skull.computeVertexNormals()
  add(skull, shell, head)
  const eye = enrich(new THREE.MeshPhysicalMaterial({ color: "#050403", roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.08 }), {
    fragment: "float e = 0.02; vec3 p = vPlace * 11.0; float h = cells(p).x; vec3 slope = vec3(cells(p + vec3(e, 0, 0)).x - h, cells(p + vec3(0, e, 0)).x - h, cells(p + vec3(0, 0, e)).x - h) / e; normal = lean(normal, -slope * 0.32);",
  })
  const antennae: THREE.Group[] = []
  for (const side of [1, -1]) {
    const ball = add(new THREE.SphereGeometry(1, 32, 24), eye, head)
    ball.scale.set(0.023, 0.018, 0.0125)
    ball.position.set(0.098, 0.028, side * 0.079)
    // Jaws, toothed on the inner side.
    const jaw = loft(curve([0.178, -0.012, side * 0.05], [0.222, -0.016, side * 0.052], [0.252, -0.02, side * 0.03], [0.262, -0.022, side * 0.004]), (u) => [lerp(0.021, 0.005, u) * (1 + 0.16 * Math.sin(u * 42)), lerp(0.011, 0.004, u)], 60, 14)
    add(jaw, amber, head)
    const antenna = new THREE.Group()
    antenna.position.set(0.165, 0.022, side * 0.03)
    const elbow: Place = [0.09, 0.085, side * 0.105]
    add(limb(curve([0, 0, 0], [0.05, 0.05, side * 0.05], elbow), 0.0068, 0.0082, 0, 20), amber, antenna)
    add(
      loft(curve(elbow, [0.15, 0.088, side * 0.135], [0.215, 0.055, side * 0.14], [0.265, 0.01, side * 0.128]), (u) => {
        // Eleven beads, the last ones thicker.
        const bead = 0.78 + 0.32 * Math.abs(Math.sin(u * Math.PI * 11)) ** 0.5
        const wide = lerp(0.0062, 0.0098, u) * bead * smoothstep(1, 0.96, u)
        return [wide, wide]
      }, 120, 12),
      amber,
      antenna,
    )
    head.add(antenna)
    antennae.push(antenna)
  }
  // Legs: hip, thigh going up, shin going down, then a foot in small pieces.
  const legs: [hip: Place, knee: Place, ankle: Place, toe: Place][] = [
    [[0.695, -0.022, 0.03], [0.765, 0.098, 0.165], [0.845, -0.16, 0.26], [0.925, -0.245, 0.3]],
    [[0.615, -0.03, 0.034], [0.6, 0.105, 0.2], [0.565, -0.165, 0.32], [0.535, -0.245, 0.4]],
    [[0.54, -0.034, 0.03], [0.44, 0.115, 0.165], [0.285, -0.15, 0.275], [0.185, -0.245, 0.33]],
  ]
  const limbs: { leg: THREE.Group; side: number; turn: number }[] = []
  for (const side of [1, -1]) {
    legs.forEach((joints, i) => {
      // Each leg turns around its hip.
      const [leg, inner] = [new THREE.Group(), new THREE.Group()]
      leg.position.set(joints[0][0], joints[0][1], joints[0][2] * side)
      inner.position.copy(leg.position).negate()
      leg.add(inner)
      ant.add(leg)
      // Three legs down, three legs up: the front and the back of a side go with the middle of the other.
      limbs.push({ leg, side, turn: (i % 2 ? 1 : 0) + (side > 0 ? 0 : 1) })
      const [hip, knee, ankle, toe] = joints.map(([x, y, z], k) => new THREE.Vector3(x + (k ? (side < 0 ? 0.055 * (i - 1) + 0.03 : 0) : 0), y, z * side))
      const straight = (a: THREE.Vector3, b: THREE.Vector3, bow: number) => (u: number) => a.clone().lerp(b, u).add(new THREE.Vector3(0, Math.sin(u * Math.PI) * bow, 0))
      add(limb(straight(new THREE.Vector3(hip.x, hip.y + 0.012, hip.z * 0.6), hip.clone().add(new THREE.Vector3(0, -0.008, side * 0.02)), 0), 0.02, 0.016, 0.004, 14), shell, inner)
      add(limb(straight(hip.clone().add(new THREE.Vector3(0, -0.008, side * 0.014)), knee, 0.008), 0.0085, 0.0088, 0.0085), amber, inner)
      add(limb(straight(knee, ankle, 0.012), 0.0088, 0.0062, 0.0036), amber, inner)
      add(
        loft(straight(ankle, toe, -0.012), (u) => {
          const wide = lerp(0.0052, 0.0036, u) * (0.7 + 0.42 * Math.abs(Math.sin(u * Math.PI * 5)) ** 0.4)
          return [wide, wide]
        }, 50, 9),
        amber,
        inner,
      )
      for (const way of [1, -1]) add(limb(curve([toe.x, toe.y, toe.z], [toe.x + 0.012, toe.y - 0.002, toe.z + way * 0.007], [toe.x + 0.018, toe.y - 0.012, toe.z + way * 0.009]), 0.0026, 0.0006, 0, 8), shell, inner)
      const spur = ankle.clone().lerp(knee, 0.04)
      add(limb((u) => spur.clone().add(new THREE.Vector3(u * 0.02, -u * 0.026, 0)), 0.0022, 0.0005, 0, 6), amber, inner)
    })
  }
  // Bristles, lying backwards.
  const count = Math.round(900 * detail)
  const bristles = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.0011, 1, 5, 3).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({ color: "#6e4526", roughness: 0.75 }),
    count,
  )
  const [turn, up, normal, matrix] = [new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Matrix4()]
  for (let i = 0; i < count; i++) {
    const angle = random() * TAU
    let place: THREE.Vector3
    let wide: number
    if (random() < 0.62) {
      const u = 0.04 + random() * 0.88
      const [w, h] = gaster(u)
      place = gasterPath(u).add(new THREE.Vector3(0, Math.sin(angle) * h, Math.cos(angle) * w))
      wide = 0.03
    } else if (random() < 0.5) {
      const u = random()
      place = new THREE.Vector3(lerp(0.5, 0.74, u), lerp(0.0, 0.03, u) + Math.abs(Math.sin(angle)) * 0.052, Math.cos(angle) * 0.045)
      wide = 0.024
    } else {
      const u = 0.15 + random() * 0.7
      place = new THREE.Vector3(0.755 + u * 0.182, 0.026 - u * 0.06 + Math.abs(Math.sin(angle)) * 0.056, Math.cos(angle) * 0.076)
      wide = 0.022
    }
    normal.set(-0.75 - random() * 0.4, Math.sin(angle), Math.cos(angle)).normalize()
    turn.setFromUnitVectors(up, normal)
    bristles.setMatrixAt(i, matrix.compose(place, turn, new THREE.Vector3(1, wide * (0.5 + random() * 0.8), 1)))
  }
  bristles.frustumCulled = false
  ant.add(bristles)
  return {
    group,
    update: ({ time }) => {
      antennae.forEach((antenna, i) => antenna.rotation.set(Math.sin(time * 2.1 + i * 1.8) * 0.16, Math.sin(time * 1.4 + i * 2.6) * 0.22, Math.sin(time * 2.7 + i) * 0.13))
      head.rotation.y = Math.sin(time * 0.8) * 0.09
    },
    walk: (steps) => {
      for (const { leg, side, turn } of limbs) {
        const phase = (steps + turn) * Math.PI
        leg.rotation.y = Math.cos(phase) * 0.2 * side
        leg.rotation.x = -Math.max(0, Math.sin(phase)) * 0.16 * side
      }
      ant.position.y = 0.257 + Math.abs(Math.sin(steps * Math.PI)) * 0.006
    },
  }
}

const RELIEF = 1024
/** What is struck on the coin, the higher the lighter. */
function strike(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = RELIEF
  const context = canvas.getContext("2d")!
  const middle = RELIEF / 2
  const inner = RELIEF * 0.35
  context.fillStyle = "#4a4a4a"
  context.fillRect(0, 0, RELIEF, RELIEF)
  const ring = (radius: number, wide: number, tone: string) => {
    context.strokeStyle = tone
    context.lineWidth = wide
    context.beginPath()
    context.arc(middle, middle, radius, 0, TAU)
    context.stroke()
  }
  // Rays behind the figure, only on its right.
  context.save()
  context.beginPath()
  context.arc(middle, middle, inner - 12, 0, TAU)
  context.clip()
  context.strokeStyle = "#6a6a6a"
  context.lineWidth = 5
  for (let x = middle + 26; x < middle + inner; x += 21) {
    context.beginPath()
    context.moveTo(x, middle - inner)
    context.lineTo(x, middle + inner)
    context.stroke()
  }
  context.restore()
  ring(middle - 13, 26, "#e6e6e6")
  ring(inner, 9, "#262626")
  // Twelve stars.
  context.fillStyle = "#d4d4d4"
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * TAU
    const [x, y] = [middle + Math.cos(angle) * RELIEF * 0.414, middle + Math.sin(angle) * RELIEF * 0.414]
    context.beginPath()
    for (let k = 0; k < 10; k++) {
      const reach = k % 2 ? 11 : 27
      const turn = (k / 10) * TAU - Math.PI / 2
      context.lineTo(x + Math.cos(turn) * reach, y + Math.sin(turn) * reach)
    }
    context.fill()
  }
  context.textBaseline = "alphabetic"
  context.textAlign = "center"
  const cut = (text: string, font: string, x: number, y: number, tone: string) => {
    context.font = font
    // A sunken edge around the letters makes them stand out.
    context.strokeStyle = "#3a3a3a"
    context.lineWidth = 16
    context.lineJoin = "round"
    context.strokeText(text, x, y)
    context.fillStyle = tone
    context.fillText(text, x, y)
  }
  cut("1", "700 500px Georgia, serif", middle - 118, middle + 178, "#f2f2f2")
  cut("EURO", "700 138px 'Trebuchet MS', 'Segoe UI', sans-serif", middle + 82, middle + 46, "#ffffff")
  cut("2042", "600 44px Georgia, serif", middle + 150, middle + 128, "#c9c9c9")
  // Struck metal has no sharp edges.
  const soft = document.createElement("canvas")
  soft.width = soft.height = RELIEF
  const brush = soft.getContext("2d")!
  brush.filter = "blur(2.4px)"
  brush.drawImage(canvas, 0, 0)
  brush.globalAlpha = 0.45
  brush.filter = "blur(7px)"
  brush.drawImage(canvas, 0, 0)
  const texture = new THREE.CanvasTexture(soft)
  texture.anisotropy = 8
  return texture
}

/** One euro, two metals, lying flat. */
export function createCoin({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const coin = new THREE.Group()
  group.add(coin)
  const [radius, thick] = [0.5, 0.1]
  const relief = keep(group, strike())
  const metal = () =>
    enrich(new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.27, color: "#ffffff" }), {
      uniforms: { relief: { value: relief } },
      common: "uniform sampler2D relief;\nfloat stamp(vec2 p) { return texture2D(relief, p + 0.5).r; }",
      fragment: /* glsl */ `
        float r = length(vPlace.xz); float top = step(0.0497, abs(vPlace.y));
        vec2 p = vec2(vPlace.x, -vPlace.z); float e = 1.4 / ${RELIEF.toFixed(1)}; float h = stamp(p);
        vec2 slope = vec2(stamp(p + vec2(e, 0)) - stamp(p - vec2(e, 0)), stamp(p + vec2(0, e)) - stamp(p - vec2(0, e))) / (2.0 * e) * top;
        // Tiny scratches of a life in pockets.
        float line = noise(vec3(p.x * 260.0 + p.y * 40.0, p.y * 9.0, 1.0)) + noise(vec3(p.y * 240.0 - p.x * 90.0, p.x * 7.0, 5.0));
        float wear = fbm3(vec3(p * 9.0, 2.0));
        normal = lean(normal, vec3(slope.x, 0.0, -slope.y) * 0.021 + vec3(line - 1.0, 0.0, wear - 0.5) * 0.02 * top);
        // Notches of the edge: three smooth parts, three grooved ones.
        float angle = atan(vPlace.z, vPlace.x);
        float notch = (1.0 - top) * step(0.0, sin(angle * 3.0));
        normal = lean(normal, vec3(-sin(angle), 0.0, cos(angle)) * sin(angle * 150.0) * 0.55 * notch);
        vec3 brass = vec3(0.86, 0.60, 0.25); vec3 nickel = vec3(0.70, 0.70, 0.68);
        diffuseColor.rgb = mix(nickel, brass, smoothstep(0.349, 0.351, r));
        float dirt = smoothstep(0.34, 0.22, h) * top;
        diffuseColor.rgb *= mix(1.0, 0.32, dirt) * (0.78 + wear * 0.4);
        roughnessFactor = clamp(0.20 + wear * 0.2 + dirt * 0.35 + (line - 1.0) * 0.10, 0.08, 1.0);`,
    })
  const rim = 0.008
  const profile = [[0, -thick / 2], [radius - rim, -thick / 2], [radius - rim * 0.3, -thick / 2 + rim * 0.3], [radius, -thick / 2 + rim], [radius, thick / 2 - rim], [radius - rim * 0.3, thick / 2 - rim * 0.3], [radius - rim, thick / 2], [0, thick / 2]]
  const side = new THREE.LatheGeometry(profile.slice(1, -1).map(([x, y]) => new THREE.Vector2(x, y)), detail < 1 ? 128 : 256)
  const faces = [1, -1].map((way) => new THREE.CircleGeometry(radius - rim, 128).rotateX((-way * Math.PI) / 2).translate(0, (way * thick) / 2, 0))
  const mesh = new THREE.Mesh(mergeGeometries([side, ...faces].map((part) => part.toNonIndexed())), metal())
  mesh.castShadow = mesh.receiveShadow = true
  coin.add(mesh)
  return { group }
}
