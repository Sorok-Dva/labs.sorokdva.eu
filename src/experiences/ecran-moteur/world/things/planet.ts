import * as THREE from "three"
import { TAU } from "../../../../shared/math.ts"
import { FRANCE } from "../france.ts"
import { enrich, NOISE } from "../glsl.ts"
import { readMap } from "../maps.ts"
import { keep, type Quality, type Thing } from "./thing.ts"

/** Where the light of the Sun comes from, for whatever is in space. */
const SUNLIGHT = new THREE.Vector3(0.62, 0.36, -0.7).normalize()
const glow = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const

/** The maps cover 15 degrees of longitude and 10 of latitude: this is how wide the country is on them. */
const [WEST, SPAN] = [0.034, 0.866]
const HIGH = 0.978 / SPAN

/** France in relief, cut out of the ground, with the lights of its towns. */
export function createFrance({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const country = new THREE.Group()
  country.position.set(0, -0.16, 0.02)
  country.rotation.x = 0.17
  group.add(country)
  const toPlace = (x: number, y: number): [number, number] => [(x - WEST) / SPAN, (0.56 - y) * HIGH]
  // The shape of the country, for the surface: everything around it is cut away.
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = detail < 1 ? 1024 : 2048
  const pen = canvas.getContext("2d")!
  pen.fillStyle = "#fff"
  const rings = FRANCE.map((ring) => Array.from({ length: ring.length / 2 }, (_, i): [number, number] => [ring[i * 2] / 10000, ring[i * 2 + 1] / 10000]))
  for (const ring of rings) {
    pen.beginPath()
    for (const [x, y] of ring) pen.lineTo(x * canvas.width, (1 - y) * canvas.height)
    pen.fill()
  }
  const mask = keep(group, new THREE.CanvasTexture(canvas))
  const uniforms = { mask: { value: mask }, heights: { value: readMap("franceHeights") }, lights: { value: readMap("franceLights") }, soil: { value: readMap("franceGround") } }
  const common = /* glsl */ `
    uniform sampler2D heights;
    vec2 onMap(vec3 p) { return vec2(p.x * ${SPAN.toFixed(4)} + ${WEST.toFixed(4)}, 0.56 - p.z / ${HIGH.toFixed(4)}); }
    float rise(vec2 at) { float h = texture2D(heights, at).r; return h * h * 0.045; }`
  const columns = detail < 1 ? 260 : 460
  const sheet = new THREE.PlaneGeometry(1 / SPAN, HIGH, columns, columns).rotateX(-Math.PI / 2).translate((0.5 - WEST) / SPAN, 0, 0.06 * HIGH)
  const surface = new THREE.Mesh(
    sheet,
    enrich(new THREE.MeshStandardMaterial({ roughness: 0.82 }), {
      uniforms,
      common: `uniform sampler2D mask; uniform sampler2D lights; uniform sampler2D soil;\n${common}`,
      vertex: "transformed.y += rise(onMap(position));",
      fragment: /* glsl */ `
        vec2 at = onMap(vPlace);
        if (texture2D(mask, at).r < 0.5) discard;
        vec2 e = vec2(1.0 / 768.0, 1.0 / 744.0);
        vec2 slope = vec2(rise(at + vec2(e.x, 0)) - rise(at - vec2(e.x, 0)), rise(at + vec2(0, e.y)) - rise(at - vec2(0, e.y))) / (2.0 * e);
        float grit = fbm3(vPlace * 160.0) - 0.45;
        normal = lean(normal, vec3(slope.x * ${SPAN.toFixed(4)}, 0.0, -slope.y / ${HIGH.toFixed(4)}) * 1.5 + vec3(grit, 0.0, grit) * 0.12);
        float height = texture2D(heights, at).r;
        vec3 soilColor = texture2D(soil, at).rgb;
        diffuseColor.rgb = mix(vec3(dot(soilColor, vec3(0.3, 0.6, 0.1))), soilColor, 0.55) * vec3(0.50, 0.66, 0.92) * 1.05;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.72, 0.9), smoothstep(0.60, 0.82, height + grit * 0.16));
        float town = texture2D(lights, at).r;
        // The map is not sharp enough for lamps: big towns are broken into grains.
        float lamps = pow(noise(vec3(vPlace.xz * 1500.0, 1.0)), 3.0) * 2.6 + 0.35;
        float fine = 1.0 - smoothstep(0.0004, 0.0016, fwidth(vPlace.x));
        float lit = town * town * mix(1.0, lamps, fine);
        totalEmissiveRadiance += mix(vec3(1.0, 0.44, 0.13), vec3(1.0, 0.82, 0.55), smoothstep(0.35, 0.95, town)) * (lit * 3.4 + town * 0.10);`,
    }),
  )
  surface.receiveShadow = surface.castShadow = true
  surface.frustumCulled = false
  country.add(surface)

  // The edge, from the coast down to the rock.
  const depth = 0.05
  const [positions, index]: [number[], number[]] = [[], []]
  for (const ring of rings) {
    const first = positions.length / 3
    ring.forEach(([x, y], i) => {
      const [px, pz] = toPlace(x, y)
      positions.push(px, 0, pz, px, -depth, pz)
      const [a, b] = [first + i * 2, first + ((i + 1) % ring.length) * 2]
      index.push(a, a + 1, b, b, a + 1, b + 1)
    })
  }
  const cliff = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  cliff.setIndex(index)
  const rock = new THREE.Mesh(
    cliff,
    enrich(new THREE.MeshStandardMaterial({ color: "#4b3a2c", roughness: 0.95, side: THREE.DoubleSide }), {
      uniforms,
      common,
      vertex: "if (position.y > -0.001) transformed.y += rise(onMap(position));",
      fragment: /* glsl */ `
        float deep = clamp(-vPlace.y / ${depth.toFixed(3)}, 0.0, 1.0);
        float folds = fbm3(vec3(vPlace.xz * 14.0, vPlace.y * 60.0)); float layer = fract(vPlace.y * 190.0 + folds * 2.4);
        diffuseColor.rgb = mix(vec3(0.42, 0.30, 0.19), vec3(0.08, 0.06, 0.055), deep) * (0.45 + layer * 0.4 + folds * 0.6);
        totalEmissiveRadiance += vec3(0.25, 0.5, 1.0) * smoothstep(0.07, 0.0, deep) * 0.35;`,
    }),
  )
  rock.geometry.computeVertexNormals()
  rock.receiveShadow = true
  country.add(rock)
  return { group }
}

const GLOBE_VERTEX = /* glsl */ `
varying vec2 vUv; varying vec3 vOut; varying vec3 vToEye; varying vec3 vPlace;
void main() {
  vUv = uv; vPlace = normalize(position); vOut = normalize(mat3(modelMatrix) * normal);
  vec4 at = modelMatrix * vec4(position, 1.0); vToEye = normalize(cameraPosition - at.xyz);
  gl_Position = projectionMatrix * viewMatrix * at;
}`
const EARTH_FRAGMENT = /* glsl */ `
uniform sampler2D ground; uniform sampler2D lights; uniform vec3 sun; uniform float time; uniform float near;
varying vec2 vUv; varying vec3 vOut; varying vec3 vToEye; varying vec3 vPlace;
${NOISE}
float sky(vec3 p) {
  // Clouds rolled by the winds, faster near the equator.
  float lat = p.y; p.xz = mat2(cos(time * 0.006), -sin(time * 0.006), sin(time * 0.006), cos(time * 0.006)) * p.xz;
  vec3 q = p * vec3(2.6, 5.2, 2.6);
  vec3 swirl = vec3(fbm3(q + 1.7), fbm3(q + 9.2), fbm3(q + 4.4));
  float c = fbm(p * vec3(3.4, 6.6, 3.4) + swirl * 2.6);
  float belts = 0.10 * cos(lat * 11.0) + 0.05;
  return smoothstep(0.52, 0.78, c + belts);
}
void main() {
  vec3 n = normalize(vOut); vec3 eye = normalize(vToEye);
  float day = dot(n, sun); float lit = smoothstep(-0.06, 0.28, day);
  vec3 soil = texture2D(ground, vUv).rgb;
  float sea = smoothstep(0.02, 0.10, soil.b - max(soil.r, soil.g) * 0.86);
  float cover = sky(vPlace);
  vec3 color = soil * lit * 2.6 * max(0.0, day + 0.1);
  float glint = pow(max(0.0, dot(reflect(-sun, n), eye)), 60.0) * sea;
  color += vec3(1.0, 0.86, 0.66) * glint * 5.0 * (1.0 - cover);
  // Oceans keep a hint of blue in the dark, as from any station.
  color += mix(vec3(0.0035, 0.0055, 0.011), vec3(0.0025, 0.008, 0.022), sea) * (1.0 - lit) * 1.6;
  // Deserts under the Moon are not towns.
  float town = max(0.0, texture2D(lights, vUv).r - 0.17) / 0.83;
  vec3 warm = mix(vec3(1.0, 0.43, 0.12), vec3(1.0, 0.80, 0.52), smoothstep(0.3, 0.9, town));
  float grain = mix(1.0, 0.35 + 2.2 * pow(noise(vPlace * 900.0), 2.0), near);
  color += warm * (town * town * 4.6 + town * 0.5) * grain * (1.0 - smoothstep(-0.12, 0.10, day)) * (1.0 - cover * 0.82);
  color = mix(color, vec3(0.9, 0.94, 1.0) * (max(0.0, day) * 2.2 + 0.0) + vec3(1.0, 0.42, 0.16) * smoothstep(0.16, 0.0, abs(day - 0.02)) * 0.35 + vec3(0.007, 0.010, 0.018), cover * 0.88);
  float edge = 1.0 - max(0.0, dot(n, eye));
  vec3 air = mix(vec3(0.05, 0.16, 0.5), vec3(0.32, 0.62, 1.0), smoothstep(-0.1, 0.6, day));
  color += air * pow(edge, 3.4) * (0.10 + 1.7 * smoothstep(-0.32, 0.5, day));
  color += vec3(1.0, 0.36, 0.12) * pow(edge, 3.0) * smoothstep(0.24, 0.0, abs(day)) * 0.45;
  gl_FragColor = vec4(color, 1.0);
}`
const HALO_FRAGMENT = /* glsl */ `
uniform vec3 sun; varying vec3 vOut; varying vec3 vToEye;
void main() {
  // Air seen from the side: the longest way through it is along the edge.
  float rim = max(0.0, dot(-normalize(vOut), normalize(vToEye)));
  float day = dot(normalize(vOut), sun);
  float thick = pow(rim * 2.6, 3.0) * smoothstep(0.0, 0.12, rim);
  vec3 tint = mix(vec3(0.10, 0.24, 0.75), vec3(0.40, 0.70, 1.0), smoothstep(-0.2, 0.7, day)) + vec3(1.0, 0.32, 0.08) * smoothstep(0.35, 0.0, abs(day + 0.05)) * 0.5;
  gl_FragColor = vec4(tint * min(thick, 1.6) * (0.07 + 1.25 * smoothstep(-0.38, 0.45, day)), 1.0);
}`

/** The Earth from the side of the night, with Europe in front. */
function createGlobe(radius: number, fineness: number): { globe: THREE.Group; uniforms: Record<string, THREE.IUniform> } {
  const uniforms = { ground: { value: readMap("earthGround") }, lights: { value: readMap("earthLights") }, sun: { value: SUNLIGHT }, time: { value: 0 }, near: { value: 0 } }
  const globe = new THREE.Group()
  const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, fineness, fineness / 2), new THREE.ShaderMaterial({ uniforms, vertexShader: GLOBE_VERTEX, fragmentShader: EARTH_FRAGMENT }))
  ball.rotation.set(0.24, -2.36, 0.0, "XYZ")
  const air = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.055, fineness, fineness / 2), new THREE.ShaderMaterial({ ...glow, uniforms, side: THREE.BackSide, vertexShader: GLOBE_VERTEX, fragmentShader: HALO_FRAGMENT }))
  globe.add(ball, air)
  globe.userData.ball = ball
  return { globe, uniforms }
}

const GLOBE_PLACE = new THREE.Vector3(0.5, -0.545, -0.14)

export function createEarth({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const { globe, uniforms } = createGlobe(0.5, detail < 1 ? 96 : 192)
  globe.position.copy(GLOBE_PLACE)
  group.add(globe)
  const ball = globe.userData.ball as THREE.Mesh
  return {
    group,
    update: ({ time, units }) => {
      uniforms.time.value = time
      uniforms.near.value = Math.min(1, Math.max(0, (units - 9) / 14))
      ball.rotation.y = -2.36 + time * 0.006
    },
  }
}

/** A circle seen as a thin line, whatever the distance. */
function orbit(radius: number, color: string, level: number, x = 0, y = 0): THREE.Mesh {
  const geometry = new THREE.RingGeometry(radius * 0.94, radius * 1.06, 360, 1).rotateX(-Math.PI / 2)
  const material = new THREE.ShaderMaterial({
    ...glow,
    side: THREE.DoubleSide,
    uniforms: { tint: { value: new THREE.Color(color).multiplyScalar(level) }, radius: { value: radius } },
    vertexShader: "varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 tint; uniform float radius; varying vec3 vAt; void main() { float d = length(vAt.xz); float w = fwidth(d); float a = smoothstep(w * 1.5, 0.0, abs(d - radius)); gl_FragColor = vec4(tint * a, 1.0); }",
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, 0)
  mesh.renderOrder = 4
  mesh.frustumCulled = false
  return mesh
}

/** How many times larger than in reality, for want of being seen at all. */
const MOON_RADIUS = 0.2

/** From the Earth to the Moon, which is not to scale. */
export function createMoon({ detail }: Quality): Thing {
  const group = new THREE.Group()
  // The Earth is still there, where it was crossed: everything turns around it.
  const middle = GLOBE_PLACE.clone().multiplyScalar(12742 / 384400)
  // The ring of the satellites that never leave their place, 42,164 kilometres from the middle of the Earth.
  const far = 42164 / 384400
  const count = 520
  const places = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU + Math.sin(i * 91.7) * 0.012
    places.set([Math.cos(angle) * far, Math.sin(i * 37.3) * 0.0006, Math.sin(angle) * far], i * 3)
  }
  const belt = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(places, 3)), new THREE.PointsMaterial({ color: "#bcd6ff", size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.75, depthWrite: false }))
  belt.position.copy(middle)
  belt.rotation.x = 0.2
  group.add(belt, orbit(1, "#8fa8e8", 0.32, middle.x, middle.y))

  const relief = { heights: { value: readMap("moonHeights") }, ground: { value: readMap("moonGround") } }
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(MOON_RADIUS, detail < 1 ? 96 : 192, detail < 1 ? 48 : 96),
    enrich(new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0 }), {
      uniforms: relief,
      common: "uniform sampler2D heights; uniform sampler2D ground; varying vec2 vAcross;",
      vertex: "vAcross = uv;",
      fragment: /* glsl */ `
        float level = texture2D(ground, vAcross).r;
        vec2 e = vec2(1.0 / 1024.0, 1.0 / 512.0);
        float dx = texture2D(heights, vAcross + vec2(e.x, 0)).r - texture2D(heights, vAcross - vec2(e.x, 0)).r + (texture2D(ground, vAcross + vec2(e.x, 0)).r - texture2D(ground, vAcross - vec2(e.x, 0)).r) * 0.6;
        float dy = texture2D(heights, vAcross + vec2(0, e.y)).r - texture2D(heights, vAcross - vec2(0, e.y)).r + (texture2D(ground, vAcross + vec2(0, e.y)).r - texture2D(ground, vAcross - vec2(0, e.y)).r) * 0.6;
        vec3 out_ = normalize(vPlace); vec3 east = normalize(cross(vec3(0, 1, 0), out_)); vec3 north = cross(out_, east);
        float grit = fbm3(vPlace * 420.0) - 0.45;
        normal = lean(normal, (east * dx + north * dy) * 5.5 + (east + north) * grit * 0.22);
        diffuseColor.rgb = vec3(0.98, 0.95, 0.90) * pow(level, 1.35) * (0.92 + grit * 0.3) * 1.25;`,
    }),
  )
  moon.position.set(1.04, -0.05, -0.33)
  moon.rotation.set(0.1, -2.45, 0)
  group.add(moon)
  return {
    group,
    update: ({ time }) => {
      belt.rotation.y = time * 0.05
    },
  }
}

const SUN_FRAGMENT = /* glsl */ `
uniform float time; varying vec3 vOut; varying vec3 vToEye; varying vec3 vPlace;
${NOISE}
void main() {
  vec3 p = normalize(vPlace);
  float face = max(0.0, dot(normalize(vOut), normalize(vToEye)));
  vec3 flow = vec3(fbm3(p * 4.0 + time * 0.05), fbm3(p * 4.0 + 7.0 - time * 0.04), fbm3(p * 4.0 + 13.0));
  float cellsAt = cells(p * 26.0 + flow * 2.5 + time * 0.08).x;
  float grain = 1.0 - smoothstep(0.0, 0.85, cellsAt);
  float fire = fbm(p * 7.0 + flow * 3.2 + vec3(0.0, time * 0.07, 0.0));
  float lively = smoothstep(0.55, 0.85, fbm3(p * 3.2 + flow * 0.8 + 20.0));
  float spot = smoothstep(0.71, 0.80, fbm3(p * 4.4 + 31.0 + flow * 0.25)) * smoothstep(0.62, 0.3, abs(p.y));
  float heat = 0.30 + grain * 0.28 + fire * 0.75 + lively * 0.55 - spot * 1.2;
  heat *= mix(0.42, 1.0, pow(face, 0.55));
  vec3 color = mix(vec3(0.42, 0.035, 0.004), vec3(1.0, 0.26, 0.03), smoothstep(0.12, 0.55, heat));
  color = mix(color, vec3(1.0, 0.66, 0.20), smoothstep(0.62, 1.1, heat));
  color = mix(color, vec3(1.0, 0.93, 0.72), smoothstep(1.05, 1.5, heat));
  color *= 0.35 + heat * 1.35;
  color += vec3(1.0, 0.36, 0.07) * pow(1.0 - face, 2.6) * 1.9;
  gl_FragColor = vec4(color, 1.0);
}`
const CORONA_FRAGMENT = /* glsl */ `
uniform float time; uniform float inner; varying vec2 vAt;
${NOISE}
void main() {
  float d = length(vAt); vec2 way = vAt / max(d, 1e-4);
  float out_ = (d - inner) / (1.0 - inner);
  float rays = fbm3(vec3(way * 3.2, time * 0.03)) * 0.6 + fbm3(vec3(way * 9.0, d * 1.5 - time * 0.06)) * 0.4;
  float streamers = pow(rays, 1.6) * 2.2;
  float level = exp(-max(0.0, out_) * mix(12.0, 4.2, clamp(streamers, 0.0, 1.0))) * smoothstep(1.0, 0.45, d);
  level *= smoothstep(inner * 0.94, inner * 1.01, d);
  vec3 color = mix(vec3(1.0, 0.30, 0.06), vec3(1.0, 0.72, 0.36), level) * level * (0.55 + streamers * 0.75);
  gl_FragColor = vec4(color * 1.15, 1.0);
}`

/** From the orbit of the Earth to the Sun, past the ways of Venus and Mercury. The balls are far too large. */
export function createSun({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const system = new THREE.Group()
  system.position.set(1.0, -0.1, -0.4)
  group.add(system)
  const uniforms = { time: { value: 0 }, inner: { value: 0.3 } }
  const radius = 0.24
  const sun = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), new THREE.ShaderMaterial({ uniforms, vertexShader: GLOBE_VERTEX, fragmentShader: SUN_FRAGMENT }))
  const corona = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      ...glow,
      uniforms,
      depthTest: true,
      vertexShader: `varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; vec4 at = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); at.xy += position.xy * length(modelViewMatrix[0].xyz) * ${(radius / 0.3).toFixed(4)}; gl_Position = projectionMatrix * at; }`,
      fragmentShader: CORONA_FRAGMENT,
    }),
  )
  corona.renderOrder = 5
  corona.frustumCulled = false
  system.add(sun, corona)
  // Loops of fire, held by magnetism.
  for (let i = 0; i < (detail < 1 ? 5 : 10); i++) {
    const [turn, tilt, size] = [i * 2.4, Math.sin(i * 5.1) * 0.7, 0.05 + ((i * 37) % 10) * 0.0042]
    const loop = new THREE.Mesh(
      new THREE.TorusGeometry(size, 0.0042, 8, 60, Math.PI * 1.05),
      new THREE.ShaderMaterial({
        ...glow, uniforms,
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform float time; varying vec2 vUv; ${NOISE} void main() { float a = 0.35 + 0.9 * noise(vec3(vUv.x * 14.0 - time * 1.4, vUv.y * 3.0, ${i.toFixed(1)})); gl_FragColor = vec4(vec3(1.0, 0.34, 0.08) * a * 1.5, 1.0); }`,
      }),
    )
    loop.position.setFromSphericalCoords(radius * 0.985, Math.PI / 2 - tilt, turn)
    loop.lookAt(loop.position.clone().multiplyScalar(2))
    loop.rotateX(-Math.PI / 2)
    loop.rotateY(i * 1.3)
    loop.renderOrder = 6
    sun.add(loop)
  }
  // The planets on the way, on orbits at their real distance.
  const planets: [far: number, size: number, turn: number, color: string, tint: string][] = [
    [0.387, 0.0075, 2.5, "#9c8878", "#c8a68a"],
    [0.723, 0.014, 3.75, "#e8c98c", "#e8c58a"],
    [1, 0, 0, "#6fa8ff", "#7fb0ff"],
    [1.524, 0.01, 4.3, "#c8562c", "#d87a50"],
    [5.2, 0.075, 1.2, "#cfa77a", "#b9936a"],
  ]
  const spinning: { ball: THREE.Mesh; far: number; turn: number }[] = []
  for (const [far, size, turn, color, tint] of planets) {
    system.add(orbit(far, tint, 0.42))
    if (!size) continue
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(size, 48, 24),
      enrich(new THREE.MeshStandardMaterial({ color, roughness: 0.9, envMapIntensity: 0.1 }), { fragment: `float b = fbm(vPlace * vec3(1.0, 5.0, 1.0) / ${size.toFixed(4)}); diffuseColor.rgb *= 0.55 + b;` }),
    )
    system.add(ball)
    spinning.push({ ball, far, turn })
  }
  return {
    group,
    lamp: { at: new THREE.Vector3(1, -0.1, -0.4), color: "#ffd9a8", power: 60 },
    update: ({ time }) => {
      uniforms.time.value = time
      sun.rotation.y = time * 0.02
      for (const { ball, far, turn } of spinning) ball.position.set(Math.cos(turn + (time * 0.004) / far) * far, 0, Math.sin(turn + (time * 0.004) / far) * far)
    },
  }
}
