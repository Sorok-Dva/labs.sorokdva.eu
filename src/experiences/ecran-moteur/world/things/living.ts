import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { createRandom, gaussian } from "../../../../shared/random.ts"
import { enrich, hazy, NOISE } from "../glsl.ts"
import { ball, between, loft, type Quality, type Thing } from "./thing.ts"

/** Points spread evenly over a sphere. */
export function scatter(count: number): THREE.Vector3[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - ((i + 0.5) / count) * 2
    const angle = i * 2.399963
    return new THREE.Vector3(Math.cos(angle) * Math.sqrt(1 - y * y), y, Math.sin(angle) * Math.sqrt(1 - y * y))
  })
}

/** Light that goes in on one side and comes out red on the other. */
const FLESH = /* glsl */ `
vec3 flesh(vec3 n, vec3 eye, vec3 tint, float thin) {
  float edge = 1.0 - max(0.0, dot(n, eye));
  return tint * (pow(edge, 2.2) * 0.9 + thin * 0.25);
}`

/** A coronavirus: a soft envelope, and spikes that sway a little. */
export function createVirus({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const body = new THREE.Group()
  body.position.set(0.5, -0.545, -0.2)
  group.add(body)
  const random = createRandom(19)
  const radius = 0.385
  const lump = /* glsl */ `
    float lump(vec3 p) {
      vec2 c = cells(p * 34.0);
      return fbm3(p * 5.0) * 0.55 + (1.0 - smoothstep(0.0, 0.75, c.x)) * 0.2;
    }`
  const skin = enrich(new THREE.MeshPhysicalMaterial({ color: "#8f3a4e", roughness: 0.52, clearcoat: 0.35, clearcoatRoughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color("#ff9d8a"), sheenRoughness: 0.5 }), {
    common: FLESH + lump,
    vertex: "transformed += objectNormal * (fbm3(position * 9.0) - 0.45) * 0.035;",
    fragment: /* glsl */ `
      float e = 0.0035; float h = lump(vPlace);
      vec3 slope = vec3(lump(vPlace + vec3(e, 0, 0)) - h, lump(vPlace + vec3(0, e, 0)) - h, lump(vPlace + vec3(0, 0, e)) - h) / e;
      normal = lean(normal, slope * 0.055);
      vec2 c = cells(vPlace * 34.0);
      diffuseColor.rgb = mix(diffuseColor.rgb * 0.45, vec3(0.86, 0.36, 0.34), smoothstep(0.2, 0.8, h));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.62, 0.42), smoothstep(0.35, 0.0, c.x) * 0.5);
      totalEmissiveRadiance += flesh(normal, normalize(vViewPosition), vec3(0.85, 0.12, 0.16), 0.12);`,
  })
  const envelope = new THREE.Mesh(ball(radius, detail < 1 ? 120 : 260), skin)
  envelope.castShadow = envelope.receiveShadow = true
  body.add(envelope)

  // One spike: a thin twisted stalk, then three lobes leaning on each other.
  const parts: THREE.BufferGeometry[] = [loft((u) => new THREE.Vector3(Math.sin(u * 5) * 0.004, u * 0.075, 0), (u) => [0.0085 + 0.006 * (1 - u) ** 3 + 0.006 * u ** 4, 0.0085 + 0.006 * (1 - u) ** 3 + 0.006 * u ** 4], 10, 9)]
  const petal = new THREE.IcosahedronGeometry(1, detail < 1 ? 3 : 5)
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2
    parts.push(petal.clone().scale(0.0175, 0.021, 0.0165).rotateZ(-0.5).translate(0.0145, 0.092, 0).rotateY(angle))
    parts.push(petal.clone().scale(0.0115, 0.0135, 0.011).translate(0.011, 0.111, 0).rotateY(angle + 0.7))
  }
  for (const part of parts) part.deleteAttribute("uv")
  const spike = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)))
  const sway = { time: { value: 0 } }
  const flesh = enrich(new THREE.MeshPhysicalMaterial({ color: "#ff6a4c", roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.4 }), {
    uniforms: sway,
    common: `uniform float time;\n${FLESH}`,
    vertex: "float beat = time * 1.7 + float(gl_InstanceID) * 2.1; transformed.xz += vec2(sin(beat), cos(beat * 0.8)) * position.y * position.y * 0.9;",
    fragment: /* glsl */ `
      float tip = smoothstep(0.03, 0.115, vPlace.y);
      float grit = noise(vPlace * 260.0 + vWhich);
      diffuseColor.rgb = mix(vec3(0.42, 0.09, 0.16), mix(vec3(0.95, 0.20, 0.16), vec3(1.0, 0.47, 0.16), tip * tip), tip) * (0.72 + grit * 0.5);
      totalEmissiveRadiance += flesh(normal, normalize(vViewPosition), vec3(1.0, 0.3, 0.2), 0.1) * (0.3 + tip);`,
  })
  const spots = scatter(detail < 1 ? 74 : 104)
  const spikes = new THREE.InstancedMesh(spike, flesh, spots.length)
  const [turn, up, twist] = [new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Quaternion()]
  spots.forEach((spot, i) => {
    spot.add(new THREE.Vector3(gaussian(random), gaussian(random), gaussian(random)).multiplyScalar(0.035)).normalize()
    turn.setFromUnitVectors(up, spot).multiply(twist.setFromAxisAngle(up, random() * 6))
    const size = 0.88 + random() * 0.2
    spikes.setMatrixAt(i, new THREE.Matrix4().compose(spot.clone().multiplyScalar(radius - 0.008), turn, new THREE.Vector3(size, size, size)))
  })
  spikes.castShadow = spikes.receiveShadow = true
  spikes.frustumCulled = false
  body.add(spikes)
  return {
    group,
    update: ({ time }) => {
      sway.time.value = time
      body.rotation.set(time * 0.05, time * 0.07, 0.3)
    },
  }
}

/** Halves of a capsule lying along x, from -length / 2 to length / 2. */
const capsule = (length: number, radius: number, along: number, around: number): THREE.BufferGeometry =>
  loft(
    (u) => new THREE.Vector3((u - 0.5) * length, 0, 0),
    (u) => {
      const x = Math.abs(u - 0.5) * length
      const flat = length / 2 - radius
      const wide = x < flat ? radius : Math.sqrt(Math.max(0, radius * radius - (x - flat) ** 2))
      return [wide, wide]
    },
    along,
    around,
  )

const MEMBRANE_VERTEX = /* glsl */ `
#include <fog_pars_vertex>
varying vec3 vNormalSeen; varying vec3 vToEye; varying vec3 vPlace;
void main() {
  vPlace = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vNormalSeen = normalize(normalMatrix * normal); vToEye = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`
const MEMBRANE_FRAGMENT = /* glsl */ `
#include <fog_pars_fragment>
uniform float time; uniform float inside; varying vec3 vNormalSeen; varying vec3 vToEye; varying vec3 vPlace;
${NOISE}
void main() {
  vec3 n = normalize(vNormalSeen) * (gl_FrontFacing ? 1.0 : -1.0);
  float edge = 1.0 - abs(dot(n, normalize(vToEye)));
  float skin = cells(vPlace * 46.0).x;
  float glint = pow(max(0.0, dot(reflect(-normalize(vToEye), n), normalize(vec3(-0.35, 0.85, 0.35)))), 42.0);
  float glint2 = pow(max(0.0, dot(reflect(-normalize(vToEye), n), normalize(vec3(0.75, 0.35, -0.2)))), 14.0);
  float alpha = 0.02 + pow(edge, 2.8) * 0.8;
  vec3 color = mix(vec3(0.03, 0.26, 0.13), vec3(0.62, 1.0, 0.42), pow(edge, 3.0)) * (0.75 + skin * 0.4) * (0.10 + 1.15 * alpha);
  color += vec3(0.9, 1.0, 0.85) * (glint * 0.55 + glint2 * 0.12);
  color *= mix(0.55, 1.0, inside);
  float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  gl_FragColor = vec4(color * (1.0 - fogFactor), (alpha * 0.55 + glint * 0.3) * (1.0 - fogFactor));
}`

/** A bacterium seen through: its skin, its knot of DNA, its grains, its hairs, and the flagella that push it. */
export function createBacterium({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const body = new THREE.Group()
  body.position.set(0.5, -0.33, -0.1)
  body.rotation.set(0, 0.1, -0.05)
  group.add(body)
  const random = createRandom(4)
  const [length, radius] = [0.98, 0.2]
  const uniforms = { ...hazy({ time: { value: 0 }, inside: { value: 1 } }) }
  const membrane = (side: THREE.Side, order: number, size: number) => {
    const material = new THREE.ShaderMaterial({ uniforms, fog: true, transparent: true, depthWrite: false, side, vertexShader: MEMBRANE_VERTEX, fragmentShader: MEMBRANE_FRAGMENT, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
    const mesh = new THREE.Mesh(capsule(length * size, radius * size, 90, 56), material)
    mesh.renderOrder = order
    body.add(mesh)
  }
  membrane(THREE.BackSide, 1, 1)
  membrane(THREE.FrontSide, 6, 1)
  membrane(THREE.FrontSide, 5, 0.93)

  // The chromosome: one very long loop, crumpled.
  const knots = Array.from({ length: 46 }, (_, i) => {
    const u = i / 46
    const angle = i * 2.4 + random()
    const reach = 0.05 + random() * 0.065
    return new THREE.Vector3(Math.cos(u * Math.PI * 2) * 0.27 + gaussian(random) * 0.03, Math.sin(angle) * reach, Math.cos(angle) * reach)
  })
  const chromosome = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(knots, true), detail < 1 ? 420 : 900, 0.0062, 7, true),
    enrich(new THREE.MeshStandardMaterial({ color: "#ffd27a", roughness: 0.5 }), { fragment: "float edge = 1.0 - max(0.0, dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += vec3(1.0, 0.62, 0.2) * (0.22 + pow(edge, 2.0) * 0.5);" }),
  )
  body.add(chromosome)

  // Ribosomes, by the thousand.
  const count = Math.round(1500 * detail)
  const grains = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.0062, 2),
    enrich(new THREE.MeshStandardMaterial({ roughness: 0.6 }), { fragment: "float edge = 1.0 - max(0.0, dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += diffuseColor.rgb * (0.04 + pow(edge, 2.0) * 0.8);" }),
    count,
  )
  const [matrix, color] = [new THREE.Matrix4(), new THREE.Color()]
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2
    const reach = Math.sqrt(random()) * radius * 0.86
    const x = (random() * 2 - 1) * (length / 2 - radius + Math.sqrt(Math.max(0, (radius * 0.86) ** 2 - reach * reach)))
    const size = 0.5 + random() ** 2 * 1.1
    grains.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(x, Math.sin(angle) * reach, Math.cos(angle) * reach))
    grains.setColorAt(i, color.setHSL(random() < 0.75 ? 0.33 + random() * 0.08 : 0.13, 0.75, 0.22 + random() * 0.16))
  }
  grains.frustumCulled = false
  body.add(grains)

  // Short straight hairs all around, that sway in the fluid.
  const wave = { time: { value: 0 } }
  const hairCount = Math.round(420 * detail)
  const hair = new THREE.CylinderGeometry(0.0009, 0.0021, 1, 5, 6).translate(0, 0.5, 0)
  const pili = new THREE.InstancedMesh(
    hair,
    enrich(new THREE.MeshStandardMaterial({ color: "#c8ffb0", roughness: 0.6, transparent: true, opacity: 0.6, depthWrite: false }), {
      uniforms: wave,
      common: "uniform float time;",
      vertex: "transformed.x += sin(time * 2.2 + float(gl_InstanceID) * 1.7 + position.y * 3.0) * position.y * position.y * 0.012;",
      fragment: "totalEmissiveRadiance += vec3(0.35, 0.8, 0.35) * 0.35;",
    }),
    hairCount,
  )
  const [turn, up, away] = [new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Vector3()]
  for (let i = 0; i < hairCount; i++) {
    const x = (random() - 0.5) * length * 0.98
    const angle = random() * Math.PI * 2
    const bend = Math.max(0, Math.abs(x) - (length / 2 - radius)) / radius
    const wide = radius * Math.sqrt(Math.max(0.02, 1 - bend * bend))
    away.set(Math.sign(x) * bend, Math.sin(angle) * Math.sqrt(1 - bend * bend), Math.cos(angle) * Math.sqrt(1 - bend * bend)).normalize()
    turn.setFromUnitVectors(up, away)
    pili.setMatrixAt(i, matrix.compose(new THREE.Vector3(x, Math.sin(angle) * wide, Math.cos(angle) * wide), turn, new THREE.Vector3(1, 0.05 + random() * 0.07, 1)))
  }
  pili.frustumCulled = false
  body.add(pili)

  // Flagella: long corkscrews that turn behind it.
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.4
    const [y, z] = [Math.sin(angle) * 0.09, Math.cos(angle) * 0.09]
    const long = 1.1 + random() * 0.7
    const tail = new THREE.Mesh(
      loft((u) => new THREE.Vector3(-0.43 - u * long, y * (1 + u * 1.6), z * (1 + u * 1.6)), (u) => [0.0062 * (1 - u * 0.45), 0.0062 * (1 - u * 0.45)], detail < 1 ? 90 : 170, 8),
      enrich(new THREE.MeshPhysicalMaterial({ color: "#a9e88a", roughness: 0.4, clearcoat: 0.6 }), {
        uniforms: wave,
        common: "uniform float time;",
        vertex: `float back = max(0.0, -position.x - 0.43); float grow = smoothstep(0.0, 0.25, back) * 0.052; float roll = back * 23.0 - time * 7.0 + ${(i * 1.1).toFixed(2)}; transformed.yz += vec2(sin(roll), cos(roll)) * grow;`,
        fragment: "float edge = 1.0 - max(0.0, dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += vec3(0.45, 1.0, 0.4) * (0.10 + pow(edge, 2.0) * 0.6);",
      }),
    )
    tail.frustumCulled = false
    body.add(tail)
  }
  return {
    group,
    update: ({ time }) => {
      uniforms.time.value = wave.time.value = time
      body.rotation.x = time * 0.12
      body.position.y = -0.33 + Math.sin(time * 0.9) * 0.008
    },
  }
}

const matrixOf = new THREE.Matrix4()
/** Straight parts of many sizes in a single mesh. */
export function sticks(list: readonly (readonly [THREE.Vector3, THREE.Vector3, number, number?])[], geometry: THREE.BufferGeometry, material: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, list.length)
  list.forEach(([from, to, wide, deep], i) => mesh.setMatrixAt(i, between(matrixOf, from, to, wide, deep)))
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  return mesh
}
