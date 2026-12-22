import * as THREE from "three"
import { childCount, childFrame, createFlower } from "../experiences/fractales-vivantes/flower.ts"
import { compose, type Similarity, similarity } from "../experiences/fractales-vivantes/similarity.ts"
import { TAU } from "../shared/math.ts"
import { createRandom } from "../shared/random.ts"
import type { SpecimenKind } from "./catalog.ts"
import { createGlyphTexture } from "./textures.ts"

export interface Specimen {
  group: THREE.Group
  update(time: number): void
}

const dummy = new THREE.Object3D()

function createDrop(): Specimen {
  const group = new THREE.Group()
  const random = createRandom(7)
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 48, 32),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec3 vN; void main() { vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `varying vec3 vN; void main() {
        float rim = pow(1.0 - max(vN.z, 0.0), 2.2);
        float spot = pow(max(dot(vN, normalize(vec3(-0.5, 0.7, 0.6))), 0.0), 60.0);
        gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.95, 0.82), rim), 0.12 + rim * 0.75 + spot);
      }`,
    }),
  )
  shell.renderOrder = 2
  group.add(shell)
  const colors = ["#ffc978", "#ff6b5b", "#7cc4ff", "#f3f1e9"]
  const cells = Array.from({ length: 16 }, (_, i) => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.018 + random() * 0.035, 16, 12),
      new THREE.MeshStandardMaterial({ color: colors[i % 4], emissive: colors[i % 4], emissiveIntensity: 0.5, roughness: 0.4 }),
    )
    mesh.scale.set(1, 0.7, 1.7)
    group.add(mesh)
    return { mesh, radius: 0.08 + random() * 0.19, speed: 0.3 + random() * 0.8, phase: random() * TAU, tilt: random() * TAU }
  })
  return {
    group,
    update(time) {
      for (const cell of cells) {
        const angle = cell.phase + time * cell.speed
        cell.mesh.position.set(
          Math.cos(angle) * cell.radius,
          Math.sin(angle * 1.3 + cell.tilt) * cell.radius,
          Math.sin(angle) * cell.radius * Math.cos(cell.tilt),
        )
        cell.mesh.rotation.y = -angle
      }
    },
  }
}

function createSchool(): Specimen {
  const group = new THREE.Group()
  const count = 150
  const random = createRandom(11)
  const geometry = new THREE.ConeGeometry(0.011, 0.062, 5).rotateX(Math.PI / 2)
  const fish = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#7cc4ff", emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.5 }), count)
  const seeds = Array.from({ length: count }, () => ({ offset: random() * 1.5, lane: random() * 2 - 1, height: random() * 2 - 1 }))
  const leader = new THREE.Color("#ffc978")
  const follower = new THREE.Color("#cfe9ff")
  for (let i = 0; i < count; i++) fish.setColorAt(i, i === 0 ? leader : follower)
  fish.frustumCulled = false
  group.add(fish)
  const path = (s: number, target: THREE.Vector3) => target.set(Math.sin(s) * 0.62, Math.sin(s * 2) * 0.13 + 0.02, Math.cos(s) * 0.24)
  const here = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  return {
    group,
    update(time) {
      seeds.forEach((seed, i) => {
        const s = time * 0.9 - (i === 0 ? -0.12 : seed.offset)
        const spread = i === 0 ? 0 : 0.035 + seed.offset * 0.05
        path(s, here)
        path(s + 0.06, ahead)
        const wobble = Math.sin(time * 3 + i) * 0.01
        dummy.position.set(here.x + seed.lane * spread, here.y + seed.height * spread + wobble, here.z + seed.lane * spread)
        dummy.lookAt(ahead.x + seed.lane * spread, ahead.y + seed.height * spread + wobble, ahead.z + seed.lane * spread)
        dummy.updateMatrix()
        fish.setMatrixAt(i, dummy.matrix)
      })
      fish.instanceMatrix.needsUpdate = true
    },
  }
}

/** A planet small enough to be entirely covered by its own forest. */
function createForestPlanet(): Specimen {
  const group = new THREE.Group()
  const random = createRandom(23)
  const planet = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 3), new THREE.MeshStandardMaterial({ color: "#3a2a1e", roughness: 1, flatShading: true }))
  group.add(planet)
  const count = 130
  const trunk = new THREE.CylinderGeometry(0.004, 0.008, 0.08, 5).translate(0, 0.04, 0)
  const crown = new THREE.ConeGeometry(0.036, 0.13, 6).translate(0, 0.13, 0)
  const trunks = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: "#6b4326", roughness: 1 }), count)
  const crowns = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, flatShading: true }), count)
  const up = new THREE.Vector3(0, 1, 0)
  const tones = ["#e8973c", "#c9742c", "#ffc978", "#8c5a2b", "#5e6b4a"].map((tone) => new THREE.Color(tone))
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count
    const angle = i * 2.399963
    const ring = Math.sqrt(1 - y * y)
    const normal = new THREE.Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring)
    dummy.position.copy(normal).multiplyScalar(0.29)
    dummy.quaternion.setFromUnitVectors(up, normal)
    dummy.scale.setScalar(0.7 + random() * 0.8)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)
    crowns.setMatrixAt(i, dummy.matrix)
    crowns.setColorAt(i, tones[Math.floor(random() * tones.length)])
  }
  dummy.scale.setScalar(1)
  dummy.quaternion.identity()
  group.add(trunks, crowns)
  return {
    group,
    update(time) {
      group.rotation.set(0.25, time * 0.25, 0.1)
    },
  }
}

function createOpSphere(): Specimen {
  const group = new THREE.Group()
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vP; varying vec3 vN; void main() { vP = position; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform float time; varying vec3 vP; varying vec3 vN;
      void main() {
        vec3 p = normalize(vP);
        float longitude = atan(p.z, p.x) / 6.2831853;
        float latitude = asin(p.y) / 3.1415927 + 0.5;
        float wave = sin(latitude * 15.0 + time * 0.8) * 0.035;
        float bands = floor(latitude * 14.0);
        float cells = sin((longitude + wave) * 6.2831853 * 14.0 + bands * 3.1415927);
        float edge = fwidth(cells) * 1.2;
        float ink = smoothstep(-edge, edge, cells);
        vec3 color = mix(vec3(0.016, 0.024, 0.05), vec3(0.95, 0.945, 0.91), ink);
        color *= 0.45 + 0.65 * max(dot(vN, normalize(vec3(-0.5, 0.55, 0.75))), 0.0);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  })
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.34, 64, 48), material)
  group.add(sphere)
  return {
    group,
    update(time) {
      material.uniforms.time.value = time
      sphere.rotation.set(0.35, time * 0.22, 0.15)
    },
  }
}

/** The flower a visitor would get from a gentle curve, three generations deep, cut out of thin petals. */
function createBloom(): Specimen {
  const group = new THREE.Group()
  const curve = Array.from({ length: 24 }, (_, i) => ({ x: i / 23, y: 0.3 * Math.sin((Math.PI * i) / 23) ** 0.8 }))
  const flower = createFlower(curve)
  const outline = new THREE.Shape([...flower.outline, ...flower.outline.slice(1, -1).reverse().map(({ x, y }) => ({ x, y: -y }))].map(({ x, y }) => new THREE.Vector2(x, y)))
  const petal = new THREE.ExtrudeGeometry(outline, { depth: 0.03, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 1, curveSegments: 1 })
  const colors = ["#d63a2c", "#dc8a2c", "#3a7fcc"].map((color) => new THREE.Color(color))
  const petals: { matrix: THREE.Matrix4; color: THREE.Color }[] = []
  const grow = (frame: Similarity, depth: number) => {
    const scale = Math.hypot(frame.a, frame.b)
    const turn = Math.atan2(frame.b, frame.a)
    for (let i = 0; i < flower.petals; i++) {
      dummy.position.set(frame.tx, frame.ty, depth * 0.09)
      // Petals lean a little towards the viewer, like a cup.
      dummy.rotation.set(0, -0.16, turn + (i * TAU) / flower.petals, "ZYX")
      dummy.scale.setScalar(scale * 0.98)
      dummy.updateMatrix()
      petals.push({ matrix: dummy.matrix.clone(), color: colors[depth].clone().multiplyScalar(i % 2 ? 0.86 : 1) })
    }
    if (depth === 2) return
    for (let child = 0; child < childCount(flower); child++) grow(compose(frame, childFrame(flower, child)), depth + 1)
  }
  grow(similarity(1, 0, 0, 0), 0)
  dummy.rotation.set(0, 0, 0, "XYZ")
  const mesh = new THREE.InstancedMesh(petal, new THREE.MeshStandardMaterial({ roughness: 0.62 }), petals.length)
  petals.forEach(({ matrix, color }, i) => {
    mesh.setMatrixAt(i, matrix)
    mesh.setColorAt(i, color)
  })
  mesh.scale.setScalar(0.4 / flower.radius)
  group.add(mesh)
  return {
    group,
    update(time) {
      group.rotation.set(-0.1 + Math.sin(time * 0.6) * 0.12, Math.sin(time * 0.45) * 0.4, 0)
      mesh.rotation.z = time * 0.18
    },
  }
}

function createLetters(): Specimen {
  const group = new THREE.Group()
  const random = createRandom(5)
  const sprites = [..."stehentxpdshe"].map((glyph, i, all) => {
    const material = new THREE.MeshBasicMaterial({ map: createGlyphTexture(glyph, i % 3 ? "#f3f1e9" : "#ffc978"), transparent: true, side: THREE.DoubleSide, depthWrite: false })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), material)
    group.add(mesh)
    return { mesh, x: ((i + 0.5) / all.length - 0.5) * 1.35, phase: random() * TAU, spin: random() - 0.5, lift: random() * 0.26 }
  })
  return {
    group,
    update(time) {
      for (const sprite of sprites) {
        sprite.mesh.position.set(sprite.x, sprite.lift - 0.08 + Math.sin(time * 0.8 + sprite.phase) * 0.06, Math.cos(time * 0.5 + sprite.phase) * 0.1)
        sprite.mesh.rotation.set(0, Math.sin(time * 0.4 + sprite.phase) * 0.7, time * sprite.spin * 0.5 + sprite.phase)
      }
    },
  }
}

const FACTORIES: Record<SpecimenKind, () => Specimen> = {
  microcosm: createDrop,
  swarm: createSchool,
  forest: createForestPlanet,
  illusions: createOpSphere,
  fractals: createBloom,
  letters: createLetters,
}

export function createSpecimen(kind: SpecimenKind): Specimen {
  return FACTORIES[kind]()
}
