import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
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

/** Asleep on purpose, with a pointer that goes around it. */
function createCat(): Specimen {
  const group = new THREE.Group()
  const fur = new THREE.MeshStandardMaterial({ color: "#e08a3c", emissive: "#7a3a08", emissiveIntensity: 0.35, roughness: 0.9 })
  const dark = new THREE.MeshStandardMaterial({ color: "#a9581a", roughness: 0.9 })
  const body = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.135, 20, 48).rotateX(Math.PI / 2), fur)
  body.scale.y = 0.95
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), fur)
  belly.scale.y = 0.62
  const head = new THREE.Group()
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.128, 28, 20), fur)
  skull.scale.set(1.08, 0.9, 1)
  head.add(skull)
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.1, 4), dark)
    ear.position.set(side * 0.075, 0.12, 0)
    ear.rotation.z = -side * 0.25
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 6, 16, Math.PI), new THREE.MeshBasicMaterial({ color: "#3a1c06" }))
    eye.position.set(side * 0.05, 0.012, 0.12)
    eye.rotation.z = Math.PI
    head.add(ear, eye)
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshBasicMaterial({ color: "#7c2f2a" }))
  nose.position.set(0, -0.03, 0.13)
  head.add(nose)
  head.position.set(0.1, 0.11, 0.2)
  head.rotation.set(0.25, 0.2, -0.3)
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.042, 12, 40, 2.4).rotateX(Math.PI / 2), dark)
  tail.position.y = -0.08
  tail.rotation.y = 0.5
  const outline = [[0, 0], [0, -16.6], [3.8, -13], [6.6, -19.2], [9.4, -18], [6.7, -12], [12, -11.8]]
  const arrow = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x * 0.0125, y * 0.0125)))
  const pointer = new THREE.Mesh(new THREE.ExtrudeGeometry(arrow, { depth: 0.02, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: "#f3f1e9", emissive: "#f3f1e9", emissiveIntensity: 0.45, roughness: 0.5 }))
  const cat = new THREE.Group()
  cat.add(body, belly, head, tail)
  cat.rotation.x = 0.35
  group.add(cat, pointer)
  return {
    group,
    update(time) {
      const breath = 1 + Math.sin(time * 1.6) * 0.025
      body.scale.set(breath, 0.95 * breath, breath)
      cat.rotation.y = Math.sin(time * 0.3) * 0.25
      const u = (time * 0.22) % 1
      pointer.position.set(-0.66 + u * 1.32, 0.02 + Math.sin(u * Math.PI) ** 1.4 * 0.46, 0.24)
      pointer.scale.setScalar(Math.min(1, u * 9, (1 - u) * 9) || 0.001)
    },
  }
}

/** The only lamp of the dark room. */
function createMagnifier(): Specimen {
  const group = new THREE.Group()
  const brass = new THREE.MeshStandardMaterial({ color: "#e0ab5c", metalness: 1, roughness: 0.25 })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.026, 16, 64), brass)
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.036, 0.34, 18), new THREE.MeshStandardMaterial({ color: "#14100a", roughness: 0.4 }))
  handle.position.set(0.32, -0.32, 0)
  handle.rotation.z = Math.PI / 4
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.245, 48),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy / 0.245; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `uniform float time; varying vec2 vP; void main() {
        float glow = smoothstep(1.15, 0.0, length(vP)) * (0.85 + 0.15 * sin(time * 2.0));
        float shine = smoothstep(0.16, 0.0, abs(length(vP - vec2(0.35, -0.35)) - 1.12)) * step(vP.x, 0.1) * step(0.0, vP.y);
        gl_FragColor = vec4(mix(vec3(1.0, 0.82, 0.2), vec3(1.0, 0.98, 0.85), glow), 0.25 + glow * 0.6 + shine * 0.4);
      }`,
    }),
  )
  // What it finds: a chair, alone.
  const wood = new THREE.MeshBasicMaterial({ color: "#1a1000" })
  const chair = new THREE.Group()
  for (const [w, h, x, y] of [[0.16, 0.022, 0, 0], [0.018, 0.13, -0.066, -0.07], [0.018, 0.13, 0.066, -0.07], [0.018, 0.17, -0.066, 0.09], [0.018, 0.17, 0.066, 0.09], [0.13, 0.02, 0, 0.15], [0.13, 0.02, 0, 0.09]]) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), wood)
    part.position.set(x, y, 0.012)
    chair.add(part)
  }
  group.add(ring, handle, lens, chair)
  const uniforms = (lens.material as THREE.ShaderMaterial).uniforms
  return {
    group,
    update(time) {
      uniforms.time.value = time
      group.rotation.set(-0.08, Math.sin(time * 0.6) * 0.45, Math.sin(time * 0.4) * 0.08)
    },
  }
}

/** A phone on its way, very slowly. Here its light can be seen leaving. */
function createPhone(): Specimen {
  const group = new THREE.Group()
  const phone = new THREE.Group()
  const shell = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.6, 0.04, 4, 0.02), new THREE.MeshStandardMaterial({ color: "#1b2236", metalness: 0.7, roughness: 0.3 }))
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.265, 0.56), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffffff").multiplyScalar(1.6) }))
  screen.position.z = 0.0215
  phone.add(shell, screen)
  const count = 90
  const random = createRandom(42)
  const photons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.004, 0.075), new THREE.MeshBasicMaterial({ color: "#d6fff8", transparent: true, opacity: 0.85 }), count)
  photons.frustumCulled = false
  const seeds = Array.from({ length: count }, () => ({ x: (random() - 0.5) * 0.24, y: (random() - 0.5) * 0.52, turn: random() * TAU, lean: Math.asin(Math.sqrt(random())) * 0.8, start: random() }))
  phone.add(photons)
  phone.rotation.set(-0.12, 0.75, 0.1)
  group.add(phone)
  const direction = new THREE.Vector3()
  return {
    group,
    update(time) {
      seeds.forEach(({ x, y, turn, lean, start }, i) => {
        const travel = (start + time * 0.6) % 1
        direction.set(Math.sin(lean) * Math.cos(turn), Math.sin(lean) * Math.sin(turn), Math.cos(lean))
        dummy.position.set(x, y, 0.03).addScaledVector(direction, travel * 0.7)
        dummy.lookAt(x + direction.x * 9, y + direction.y * 9, 0.03 + direction.z * 9)
        dummy.scale.setScalar(1 - travel)
        dummy.updateMatrix()
        photons.setMatrixAt(i, dummy.matrix)
      })
      dummy.scale.setScalar(1)
      dummy.rotation.set(0, 0, 0)
      photons.instanceMatrix.needsUpdate = true
      phone.position.z = -0.06 + Math.sin(time * 0.5) * 0.04
    },
  }
}

function createStiltedAnt(): Specimen {
  const group = new THREE.Group()
  const shell = new THREE.MeshStandardMaterial({ color: "#3a1a0a", roughness: 0.3, metalness: 0.15 })
  const thorax = new THREE.MeshStandardMaterial({ color: "#9a3d17", roughness: 0.4 })
  const bristle = new THREE.MeshStandardMaterial({ color: "#fff1cf", emissive: "#fff1cf", emissiveIntensity: 0.25, roughness: 0.8 })
  const ant = new THREE.Group()
  const ball = (material: THREE.Material, x: number, y: number, rx: number, ry: number) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), material)
    mesh.scale.set(rx, ry, ry)
    mesh.position.set(x, y, 0)
    ant.add(mesh)
  }
  ball(shell, -0.2, 0.02, 0.14, 0.095)
  ball(thorax, 0.02, 0, 0.1, 0.045)
  ball(shell, 0.18, 0.02, 0.075, 0.066)
  const up = new THREE.Vector3(0, 1, 0)
  const [from, to, along] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const segment = (radius: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 8), material)
    ant.add(mesh)
    return mesh
  }
  const stretch = (mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    along.subVectors(b, a)
    const length = along.length()
    mesh.position.copy(a).addScaledVector(along, 0.5)
    mesh.quaternion.setFromUnitVectors(up, along.divideScalar(length))
    mesh.scale.set(1, length, 1)
  }
  const legs = [-1, 1].flatMap((side) => [0.07, 0.02, -0.04].map((hip, i) => ({ side, hip, reach: [0.2, 0, -0.22][i], group: (i + (side > 0 ? 1 : 0)) % 2, thigh: segment(0.0085, shell), shin: segment(0.0065, shell), stilt: segment(0.006, bristle) })))
  for (const side of [-1, 1]) {
    const feeler = segment(0.005, shell)
    stretch(feeler, new THREE.Vector3(0.22, 0.05, side * 0.03), new THREE.Vector3(0.34, 0.12, side * 0.1))
  }
  ant.position.y = 0.12
  group.add(ant)
  const [knee, ankle] = [new THREE.Vector3(), new THREE.Vector3()]
  return {
    group,
    update(time) {
      const walk = time * 1.5
      for (const leg of legs) {
        const phase = (walk + leg.group) % 2
        const swing = phase < 1 ? phase : 2 - phase
        const lift = phase < 1 ? Math.sin(phase * Math.PI) * 0.06 : 0
        from.set(leg.hip, 0, leg.side * 0.03)
        to.set(leg.hip + leg.reach + (swing - 0.5) * 0.13, -0.42 + lift, leg.side * 0.27)
        knee.set((from.x + to.x) / 2, 0.13 + lift, leg.side * 0.15)
        ankle.lerpVectors(knee, to, 0.45)
        stretch(leg.thigh, from, knee)
        stretch(leg.shin, knee, ankle)
        stretch(leg.stilt, ankle, to)
      }
      ant.position.y = 0.12 + Math.sin(walk * TAU) * 0.008
      group.rotation.set(0.16, 0.55 + Math.sin(time * 0.35) * 0.35, 0)
    },
  }
}

/** Twenty-two cars on a round track, really driven: the jam that goes around backwards is nobody's idea. */
function createRingRoad(): Specimen {
  const group = new THREE.Group()
  const count = 22
  const length = 230
  const [rx, rz] = [0.74, 0.3]
  const track = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 4, 96).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#241a45", roughness: 0.95 }))
  track.scale.set(rx, 0.12, rz)
  group.add(track)
  const cars = new THREE.InstancedMesh(new RoundedBoxGeometry(0.085, 0.042, 0.046, 2, 0.012), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.4, emissive: "#ffffff", emissiveIntensity: 0.12 }), count)
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffffff" }), count)
  cars.frustumCulled = lights.frustumCulled = false
  group.add(cars, lights)
  const random = createRandom(22)
  const position = Array.from({ length: count }, (_, i) => (i * length) / count + random() * 0.5)
  const speed = Array.from({ length: count }, () => 7)
  const [pale, hot, color] = [new THREE.Color("#b9a0ff"), new THREE.Color("#ff3b30"), new THREE.Color()]
  const drive = (dt: number) => {
    const wanted = position.map((x, i) => {
      const gap = (((position[(i + 1) % count] - x) % length) + length) % length
      return 6.75 * (Math.tanh(0.336 * (gap - 10.45)) + 0.913)
    })
    for (let i = 0; i < count; i++) {
      speed[i] = Math.max(0, speed[i] + (wanted[i] - speed[i]) * 1.6 * dt)
      position[i] += speed[i] * dt
    }
  }
  // Long enough for the jam to be there when the drawer opens.
  for (let i = 0; i < 6000; i++) drive(0.04)
  let previous = 0
  return {
    group,
    update(time) {
      const elapsed = Math.min(0.1, Math.max(0, time - previous))
      previous = time
      for (let i = 0; i < 4; i++) drive(elapsed / 1.6)
      for (let i = 0; i < count; i++) {
        const angle = (position[i] / length) * TAU
        dummy.position.set(Math.cos(angle) * rx, 0.03, -Math.sin(angle) * rz)
        dummy.rotation.set(0, Math.atan2(Math.cos(angle) * rz, -Math.sin(angle) * rx), 0)
        dummy.updateMatrix()
        cars.setMatrixAt(i, dummy.matrix)
        const slow = 1 - Math.min(1, speed[i] / 7)
        cars.setColorAt(i, color.copy(pale).lerp(hot, slow * 0.75))
        dummy.translateX(-0.046)
        dummy.scale.setScalar(0.6 + slow * 1.1)
        dummy.updateMatrix()
        dummy.scale.setScalar(1)
        lights.setMatrixAt(i, dummy.matrix)
        lights.setColorAt(i, color.copy(hot).multiplyScalar(0.7 + slow * 1.6))
      }
      dummy.rotation.set(0, 0, 0)
      for (const mesh of [cars, lights]) {
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
      group.rotation.set(0.5, Math.sin(time * 0.25) * 0.15, 0)
    },
  }
}

/** Two lives wound around each other, seen from outside of time. One stops before the other. */
function createBraid(): Specimen {
  const group = new THREE.Group()
  const [length, end] = [0.86, 0.68]
  const thread = (color: string, radius: number, reach: number, at: (along: number) => [number, number]): THREE.Mesh => {
    const points = Array.from({ length: 90 }, (_, i) => {
      const along = (i / 89) * reach
      const [y, z] = at(along)
      return new THREE.Vector3((along - 0.5) * length, y, z)
    })
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 220, radius, 14)
    return new THREE.Mesh(tube, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.32, roughness: 0.34 }))
  }
  const way = (along: number): [number, number] => [Math.sin(along * 5.2) * 0.06, Math.cos(along * 3.7) * 0.05]
  const you = thread("#e23f1c", 0.036, 1, way)
  const blue = thread("#2a50e0", 0.02, end, (along) => {
    const [y, z] = way(along)
    const near = 0.07 + Math.max(0, 0.3 - along) * 0.28
    return [y + Math.sin(along * 34) * near, z + Math.cos(along * 34) * near]
  })
  const glass = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(length, 0.36, 0.36)), new THREE.LineBasicMaterial({ color: "#f7d9cd", transparent: true, opacity: 0.6 }))
  const now = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({ color: "#fff1ea", transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }))
  now.rotation.y = Math.PI / 2
  group.add(you, blue, glass, now)
  return {
    group,
    update(time) {
      now.position.x = Math.sin(time * 0.5) * length * 0.48
      group.rotation.set(0.3 + Math.sin(time * 0.37) * 0.1, Math.sin(time * 0.22) * 0.5, 0)
    },
  }
}

/** A house and its tree, inked on one side of a board. The other side is only what holds it up. */
function drawBoard(isFront: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = 576
  canvas.height = 512
  const context = canvas.getContext("2d")!
  const random = createRandom(9)
  // Cut out of paper, a little outside of the lines.
  const outline = new Path2D("M60 500V190L38 178L196 44L236 74V40H282V112L352 172L336 188V262A104 104 0 1 1 470 404V500Z")
  if (!isFront) {
    context.translate(canvas.width, 0)
    context.scale(-1, 1)
  }
  context.fillStyle = "#fdfcf7"
  context.fill(outline)
  context.clip(outline)
  const wash = (color: string, alpha: number, shape: string): void => {
    context.globalAlpha = alpha
    context.fillStyle = color
    context.fill(new Path2D(shape))
    context.globalAlpha = 1
  }
  /** One line of ink, by a hand that is not a machine. */
  const ink = (width: number, ...points: number[]): void => {
    context.lineWidth = width
    context.beginPath()
    for (let i = 0; i + 3 < points.length; i += 2) {
      const [x, y, toX, toY] = points.slice(i, i + 4).map((at) => at + (random() - 0.5) * 5)
      context.moveTo(x, y)
      context.quadraticCurveTo((x + toX) / 2 + (random() - 0.5) * 7, (y + toY) / 2 + (random() - 0.5) * 7, toX, toY)
    }
    context.stroke()
  }
  context.lineCap = "round"
  if (isFront) {
    context.strokeStyle = "#23262e"
    wash("#f2b3b0", 0.85, "M78 188H318V492H78Z")
    wash("#d9694c", 0.85, "M52 184L196 62L342 180L326 190H70Z")
    wash("#8fbf7a", 0.8, "M352 200C420 150 530 220 510 310C500 390 400 400 360 350Z")
    wash("#5f9a58", 0.55, "M400 250C470 240 520 300 480 350C440 390 380 350 400 250Z")
    ink(5, 78, 190, 78, 492, 318, 492, 318, 190)
    ink(6, 50, 186, 196, 60, 344, 182, 50, 186)
    ink(5, 242, 98, 242, 48, 276, 48, 276, 122)
    ink(5, 430, 340, 428, 492)
    ink(4, 430, 380, 460, 344)
    for (let i = 0; i < 9; i++) {
      const [from, to] = [(i / 9) * TAU, ((i + 1.12) / 9) * TAU]
      ink(4, 432 + Math.cos(from) * 88, 282 + Math.sin(from) * 88, 432 + Math.cos(to) * 88, 282 + Math.sin(to) * 88)
    }
    for (const [x, y] of [[104, 226], [226, 226], [226, 360]]) {
      wash("#3f7f96", 0.75, `M${x} ${y}h16v70h-16zM${x + 52} ${y}h16v70h-16z`)
      wash("#cfe3ec", 0.9, `M${x + 16} ${y}h36v70h-36z`)
      ink(4, x + 16, y, x + 52, y, x + 52, y + 70, x + 16, y + 70, x + 16, y)
      ink(3, x + 34, y, x + 34, y + 70)
    }
    wash("#2f5d7c", 0.85, "M112 370h56v122h-56z")
    ink(4, 112, 492, 112, 370, 168, 370, 168, 492)
  } else {
    context.strokeStyle = "#b98d5a"
    ink(20, 92, 200, 92, 500)
    ink(20, 304, 200, 304, 500)
    ink(20, 84, 250, 312, 250)
    ink(16, 96, 480, 300, 262)
    ink(16, 432, 220, 432, 500)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** A piece of scenery. It turns around, stops, and waits to be believed. */
function createFacade(): Specimen {
  const group = new THREE.Group()
  const board = new THREE.PlaneGeometry(0.9, 0.8)
  const face = (isFront: boolean): THREE.Mesh => {
    const mesh = new THREE.Mesh(board, new THREE.MeshBasicMaterial({ map: drawBoard(isFront), color: isFront ? "#f4f0ea" : "#cfc6ba", alphaTest: 0.5 }))
    mesh.position.z = isFront ? 0.006 : -0.006
    if (!isFront) mesh.rotation.y = Math.PI
    return mesh
  }
  const wood = new THREE.MeshStandardMaterial({ color: "#b98d5a", emissive: "#5e3f1f", emissiveIntensity: 0.4, roughness: 0.8 })
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.6, 0.03), wood)
  strut.position.set(-0.12, -0.12, -0.14)
  strut.rotation.x = 0.48
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.29), wood)
  foot.position.set(-0.12, -0.375, -0.145)
  group.add(face(true), face(false), strut, foot)
  return {
    group,
    update(time) {
      // Seven seconds: mostly the good side, then a glance at the other one.
      const now = time % 7
      const ease = (from: number): number => THREE.MathUtils.smoothstep(now, from, from + 1.1)
      group.rotation.set(0.06, (ease(3.9) + ease(5.7)) * Math.PI + Math.sin(time * 0.6) * 0.22 - 0.1, 0)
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
  cat: createCat,
  magnifier: createMagnifier,
  phone: createPhone,
  ant: createStiltedAnt,
  ring: createRingRoad,
  braid: createBraid,
  facade: createFacade,
}

export function createSpecimen(kind: SpecimenKind): Specimen {
  return FACTORIES[kind]()
}
