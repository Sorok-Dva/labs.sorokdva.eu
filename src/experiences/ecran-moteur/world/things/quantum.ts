import * as THREE from "three"
import { createRandom } from "../../../../shared/random.ts"
import { enrich } from "../glsl.ts"
import type { Quality, Thing } from "./thing.ts"

const CLOUD_VERTEX = /* glsl */ `
uniform float time; uniform float density; uniform float units;
attribute vec4 seed; attribute vec3 other;
varying float vAlpha; varying float vHeat;
void main() {
  // An electron is never followed: it is seen here, then there.
  float turn = time * (0.5 + seed.x * 0.9) + seed.y * 9.0;
  float beat = fract(turn);
  vec3 place = mix(position, other, step(0.5, fract(turn * 0.5)));
  place += (vec3(sin(time * 31.0 + seed.x * 90.0), cos(time * 37.0 + seed.y * 90.0), sin(time * 29.0 + seed.z * 90.0))) * 0.0022;
  vec4 at = modelViewMatrix * vec4(place, 1.0);
  gl_Position = projectionMatrix * at;
  float far = length(place) * 2.0;
  float size = (0.0032 + 0.0085 * pow(seed.z, 7.0)) * units;
  gl_PointSize = clamp(size * projectionMatrix[1][1] * density / -at.z, 1.0, 90.0);
  vAlpha = sin(beat * 3.14159) * (0.35 + 0.65 * seed.w) * smoothstep(0.5, 3.0, -at.z);
  vHeat = 1.0 - smoothstep(0.05, 0.75, far);
}`
const CLOUD_FRAGMENT = /* glsl */ `
varying float vAlpha; varying float vHeat;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 1.6) * vAlpha;
  vec3 color = mix(vec3(0.16, 0.30, 1.0), vec3(0.78, 0.35, 1.0), vHeat);
  color = mix(color, vec3(1.0, 0.86, 0.95), vHeat * vHeat * vHeat);
  gl_FragColor = vec4(color * a * 0.95, 1.0);
}`

const HAZE_FRAGMENT = /* glsl */ `
uniform float time; varying vec2 vAt;
void main() {
  float d = length(vAt);
  float shell = exp(-pow((d - 0.62) * 5.0, 2.0)) * 0.20 + exp(-d * d * 9.0) * 0.55 + exp(-d * d * 2.8) * 0.16;
  float beat = 0.92 + 0.08 * sin(time * 11.0) * sin(time * 7.3);
  vec3 color = mix(vec3(0.62, 0.32, 1.0), vec3(0.12, 0.26, 1.0), smoothstep(0.05, 0.8, d));
  gl_FragColor = vec4(color * shell * beat * smoothstep(1.0, 0.82, d) * 0.8, 1.0);
}`

const glow = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const

/** A carbon atom: no ball and no orbits, only the places where its electrons may be. */
export function createAtom({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const cloud = new THREE.Group()
  cloud.position.set(0.5, -0.36, -0.16)
  group.add(cloud)
  const random = createRandom(6)
  const count = Math.round(26000 * detail)
  const lobes = [new THREE.Vector3(0.86, 0.38, 0.34), new THREE.Vector3(-0.36, 0.9, -0.24), new THREE.Vector3(-0.4, 0.08, 0.91)].map((axis) => axis.normalize())
  const sample = (target: Float32Array, at: number) => {
    const way = new THREE.Vector3()
    let radius: number
    if (random() < 0.3) {
      // Inner shell, round.
      way.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize()
      radius = 0.022 - Math.log(1 - random() * 0.99) * 0.034
    } else {
      // Outer ones, in lobes on both sides of the nucleus.
      const lobe = lobes[Math.floor(random() * 3)]
      let share: number
      do {
        way.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize()
        share = way.dot(lobe) ** 2
      } while (random() > share * share)
      radius = 0.075 - (Math.log(1 - random() * 0.985) + Math.log(1 - random() * 0.985)) * 0.047
    }
    way.multiplyScalar(Math.min(0.5, radius)).toArray(target, at * 3)
  }
  const [places, others, seeds] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 4)]
  for (let i = 0; i < count; i++) {
    sample(places, i)
    sample(others, i)
    seeds.set([random(), random(), random(), random()], i * 4)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.BufferAttribute(places, 3))
  geometry.setAttribute("other", new THREE.BufferAttribute(others, 3))
  geometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 4))
  const uniforms = { time: { value: 0 }, density: { value: 1 }, units: { value: 1 } }
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ ...glow, uniforms, vertexShader: CLOUD_VERTEX, fragmentShader: CLOUD_FRAGMENT }))
  points.frustumCulled = false
  const haze = new THREE.Mesh(
    new THREE.PlaneGeometry(1.24, 1.24),
    new THREE.ShaderMaterial({
      ...glow,
      uniforms,
      depthTest: false,
      vertexShader: "varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; vec4 at = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); at.xy += position.xy * length(modelViewMatrix[0].xyz); gl_Position = projectionMatrix * at; }",
      fragmentShader: HAZE_FRAGMENT,
    }),
  )
  haze.frustumCulled = false
  cloud.add(haze, points)
  const viewport = new THREE.Vector2()
  points.onBeforeRender = (renderer) => {
    uniforms.density.value = (renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(viewport).y) / 2
  }
  return {
    group,
    update: ({ time, units }) => {
      uniforms.time.value = time
      uniforms.units.value = units
      cloud.rotation.set(time * 0.11, time * 0.17, 0)
    },
  }
}

interface Atom {
  at: THREE.Vector3
  radius: number
  color: string
  shade: number
}

const ELEMENTS = { P: [0.092, "#f0a63c"], O: [0.074, "#e2455a"], C: [0.08, "#27406b"], N: [0.076, "#1ba6cf"], D: [0.08, "#6d8cb8"] } as const

/** Two strands of atoms, that the way crosses from one edge to the other. */
export function createDna({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const helix = new THREE.Group()
  helix.position.set(0.5, -0.62, -0.05)
  helix.rotation.set(0.2, 0.42, 0, "YXZ")
  group.add(helix)
  const atoms: Atom[] = []
  const color = new THREE.Color()
  const random = createRandom(20)
  const pairs = detail < 1 ? 34 : 54
  const put = (kind: keyof typeof ELEMENTS, angle: number, radius: number, along: number) => {
    const [size, color] = ELEMENTS[kind]
    // Darker in the grooves, where less light goes.
    atoms.push({ at: new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, along), radius: size, color, shade: 0.28 + 0.72 * Math.min(1, (radius / 0.4) ** 1.6) })
  }
  for (let i = 0; i < pairs; i++) {
    const angle = (i / 10.5) * Math.PI * 2
    const along = (i - pairs * 0.42) * 0.17
    for (const strand of [0, 1]) {
      // The grooves are not equal: the second strand is not quite opposite.
      const base = angle + strand * 2.45
      const way = strand ? -1 : 1
      put("P", base, 0.44, along)
      put("O", base + 0.17 * way, 0.485, along + 0.03 * way)
      put("O", base - 0.14 * way, 0.49, along + 0.055 * way)
      put("O", base + 0.13 * way, 0.4, along - 0.075 * way)
      put("C", base + 0.27 * way, 0.385, along + 0.075 * way)
      put("C", base + 0.31 * way, 0.31, along + 0.02 * way)
      put("O", base + 0.42 * way, 0.345, along - 0.03 * way)
      put("C", base + 0.2 * way, 0.285, along - 0.07 * way)
      // Bases, flat, up to the middle.
      const kinds = random() < 0.5 ? (["N", "D", "N", "D", "O"] as const) : (["D", "N", "D", "N", "N"] as const)
      kinds.forEach((kind, k) => {
        const radius = 0.232 - k * 0.046
        const spread = (k % 2 ? 0.055 : -0.05) / Math.max(0.09, radius)
        put(kind, base + 0.22 * way + spread + (0.5 - radius) * strand * 0.4, radius, along)
      })
    }
  }
  const material = enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.36, clearcoat: 0.5, clearcoatRoughness: 0.35 }), {
    fragment: /* glsl */ `
      float edge = 1.0 - max(0.0, dot(normal, normalize(vViewPosition)));
      totalEmissiveRadiance += diffuseColor.rgb * pow(edge, 2.0) * 0.22 + vec3(0.10, 0.50, 0.95) * pow(edge, 3.4) * 0.55;
      diffuseColor.rgb *= mix(1.0, 0.55, pow(edge, 1.5));
      roughnessFactor += noise(vPlace * 7.0 + vWhich) * 0.12;`,
  })
  // The closest ones are finer than the others.
  const isNear = ({ at }: Atom) => Math.abs(at.z) < 1.3
  const near = atoms.filter(isNear)
  const rest = atoms.filter((atom) => !isNear(atom))
  const crowds = [near, rest].map((list, i) => {
    const spheres = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, (i ? 3 : 8) - (detail < 1 ? 1 : 0)), material, list.length)
    spheres.castShadow = spheres.receiveShadow = true
    spheres.frustumCulled = false
    list.forEach(({ color: hex, shade }, k) => spheres.setColorAt(k, color.set(hex).multiplyScalar(shade)))
    helix.add(spheres)
    return { spheres, list }
  })
  const matrix = new THREE.Matrix4()
  const write = (time: number) => {
    for (const { spheres, list } of crowds) {
      list.forEach(({ at, radius }, i) => {
        // Heat: at this size nothing ever holds still.
        const beat = time * 9 + i * 2.4
        matrix.makeScale(radius, radius, radius).setPosition(at.x + Math.sin(beat) * 0.004, at.y + Math.sin(beat * 1.3) * 0.004, at.z + Math.cos(beat * 0.9) * 0.004)
        spheres.setMatrixAt(i, matrix)
      })
      spheres.instanceMatrix.needsUpdate = true
    }
  }
  write(0)
  return {
    group,
    update: ({ time }) => {
      write(time)
      helix.rotation.z = time * 0.12
    },
  }
}
