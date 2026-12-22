import * as THREE from "three"
import { TAU } from "../shared/math.ts"
import { createRandom } from "../shared/random.ts"
import { createGlowTexture } from "./textures.ts"

const NOISE_GLSL = /* glsl */ `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
`

export interface SpaceBackdrop {
  group: THREE.Group
  update(time: number): void
}

/** The sun, stars and orbits of the portfolio, seen from where the cabinet drifts. */
export function createSpace(): SpaceBackdrop {
  const group = new THREE.Group()
  const random = createRandom(4242)

  const starPositions = new Float32Array(1100 * 3)
  const starColors = new Float32Array(1100 * 3)
  const palette = [new THREE.Color("#f3f1e9"), new THREE.Color("#ffc978"), new THREE.Color("#7cc4ff")]
  for (let i = 0; i < 1100; i++) {
    const direction = new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, -random() * 0.9 - 0.1).normalize()
    direction.multiplyScalar(45 + random() * 30).toArray(starPositions, i * 3)
    const color = palette[random() < 0.7 ? 0 : random() < 0.6 ? 1 : 2]
    color.clone().multiplyScalar(0.25 + random() ** 3 * 0.9).toArray(starColors, i * 3)
  }
  const starGeometry = new THREE.BufferGeometry()
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3))
  starGeometry.setAttribute("color", new THREE.BufferAttribute(starColors, 3))
  group.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true })))

  const system = new THREE.Group()
  system.position.set(2.6, 1.15, -13)
  group.add(system)

  const sunMaterial = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vNormalView; varying vec3 vLocal; void main() { vLocal = position; vNormalView = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float time; varying vec3 vNormalView; varying vec3 vLocal;
      ${NOISE_GLSL}
      void main() {
        vec3 p = normalize(vLocal) * 2.6;
        float flow = fbm(p + vec3(0.0, time * 0.03, time * 0.02));
        float heat = fbm(p * 1.7 + flow * 2.2 - time * 0.03);
        vec3 color = mix(vec3(0.75, 0.16, 0.04), vec3(1.0, 0.52, 0.16), smoothstep(0.25, 0.55, heat));
        color = mix(color, vec3(1.0, 0.84, 0.52), smoothstep(0.5, 0.78, heat));
        float rim = pow(1.0 - max(vNormalView.z, 0.0), 2.4);
        color += vec3(1.0, 0.62, 0.26) * rim * 0.9;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  })
  const sun = new THREE.Mesh(new THREE.SphereGeometry(3.1, 64, 48), sunMaterial)
  system.add(sun)

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture([
        [0, "rgba(255,190,110,0.75)"],
        [0.2, "rgba(255,160,80,0.42)"],
        [0.45, "rgba(232,120,50,0.13)"],
        [1, "rgba(200,90,30,0)"],
      ]),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  glow.scale.setScalar(23)
  system.add(glow)

  const plane = new THREE.Group()
  plane.rotation.set(1.24, 0.22, 0)
  system.add(plane)
  const orbitMaterial = new THREE.LineBasicMaterial({ color: "#5a6a92", transparent: true, opacity: 0.3 })
  const bodies: { mesh: THREE.Mesh; radius: number; speed: number; phase: number }[] = []
  const sunlight = new THREE.PointLight("#ffcf90", 420, 12.8, 1.8)
  system.add(sunlight)
  const planets: [number, number, string][] = [
    [6.2, 0.34, "#7cc4ff"],
    [8.6, 0.55, "#e8973c"],
    [11.4, 0.26, "#97a0b5"],
    [13.4, 0.42, "#ff6b5b"],
  ]
  planets.forEach(([radius, size, color], index) => {
    const points = Array.from({ length: 160 }, (_, i) => {
      const angle = (i / 160) * TAU
      return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
    })
    plane.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), orbitMaterial))
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 32, 24), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }))
    plane.add(mesh)
    bodies.push({ mesh, radius, speed: 0.09 / (index + 1.5), phase: 2.1 + index * 1.35 })
  })

  const belt = new Float32Array(800 * 3)
  for (let i = 0; i < 800; i++) {
    const angle = random() * TAU
    const radius = 9.8 + (random() + random() - 1) * 0.9
    belt.set([Math.cos(angle) * radius, Math.sin(angle) * radius, (random() - 0.5) * 0.4], i * 3)
  }
  const beltGeometry = new THREE.BufferGeometry()
  beltGeometry.setAttribute("position", new THREE.BufferAttribute(belt, 3))
  const beltPoints = new THREE.Points(beltGeometry, new THREE.PointsMaterial({ color: "#c79a62", size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.55 }))
  plane.add(beltPoints)

  return {
    group,
    update(time) {
      sunMaterial.uniforms.time.value = time
      sun.rotation.y = time * 0.02
      beltPoints.rotation.z = time * 0.012
      for (const body of bodies) {
        const angle = body.phase + time * body.speed
        body.mesh.position.set(Math.cos(angle) * body.radius, Math.sin(angle) * body.radius, 0)
      }
    },
  }
}
