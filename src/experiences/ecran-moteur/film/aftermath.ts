import * as THREE from "three"
import { t } from "../../../shared/i18n.ts"
import { smoothstep, TAU } from "../../../shared/math.ts"
import { createRandom } from "../../../shared/random.ts"
import { NOISE } from "../world/glsl.ts"
import { readMap } from "../world/maps.ts"
import type { Quality } from "../world/things/thing.ts"
import { Canvas, cover, type Cue, path, shining, vec } from "./optics.ts"
import { SPHERE } from "./worlds.ts"

/** A place on a ball, from its latitude and its longitude in degrees. */
function placeAt(latitude: number, longitude: number): THREE.Vector3 {
  const [up, round] = [THREE.MathUtils.degToRad(latitude), THREE.MathUtils.degToRad(longitude)]
  return vec(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up))
}

/** Where it fell, on the map of 66 million years ago. */
const FALLEN = placeAt(21.9, -74.6)

/** The whole Earth, with the lands where they were. `reach` is how far the debris has got, as an angle around the globe. */
const SHROUD = /* glsl */ `
uniform sampler2D lands; uniform vec3 hit; uniform vec3 sun; uniform float reach; uniform float gone;
${SPHERE}
float landAt(vec3 p) { return texture2D(lands, vec2(atan(p.x, p.z) / 6.2831853 + 0.5, asin(clamp(p.y, -1.0, 1.0)) / 3.14159265 + 0.5)).r; }
void main() {
  vec3 d = ray(); vec3 color = vec3(0.8, 0.88, 1.0) * starry(d) * 0.9; float b = dot(eye, d); float over = length(eye - d * b); float t = meet(eye, d, vec3(0.0), 1.0);
  if (t > 0.0) {
    vec3 n = eye + d * t; float away = acos(clamp(dot(n, hit), -1.0, 1.0)); vec3 side = normalize(cross(hit, vec3(0.0, 1.0, 0.0))); vec3 up = cross(side, hit); float round = atan(dot(n, up), dot(n, side));
    float rough = fbm(n * 7.0); float l = landAt(n) + (rough - 0.48) * 0.20; float land = smoothstep(0.52, 0.60, l); float day = dot(n, sun); vec3 warmth = mix(vec3(1.0, 0.46, 0.20), vec3(1.0, 0.97, 0.92), smoothstep(-0.02, 0.34, day));
    // Forests nearly everywhere, and no ice.
    float dry = smoothstep(0.42, 0.66, fbm3(n * 4.2 + 3.0)); vec3 soil = mix(vec3(0.050, 0.092, 0.036), vec3(0.205, 0.150, 0.085), dry) * (0.6 + rough * 0.9); vec3 sea = mix(vec3(0.008, 0.030, 0.078), vec3(0.022, 0.100, 0.130), smoothstep(0.20, 0.54, l));
    vec3 ground = mix(sea, soil, land) * (warmth * max(0.0, day) * 2.4 + vec3(0.012, 0.018, 0.035)); ground += vec3(1.0, 0.86, 0.66) * pow(max(0.0, dot(reflect(d, n), sun)), 60.0) * (1.0 - land) * 0.9;
    float cloudy = smoothstep(0.52, 0.80, fbm(n * vec3(2.6, 4.6, 2.6) + noise(n * 3.0) * 0.8 + vec3(0.0, 0.0, time * 0.01))); cloudy *= smoothstep(reach - 0.15, reach + 0.10, away); ground = mix(ground, vec3(0.90, 0.94, 1.0) * warmth * max(0.0, day + 0.03) * 1.9, cloudy * 0.9);
    // What goes up comes down everywhere, in rays, and shuts the sky behind it.
    float ray_ = noise(vec3(cos(round) * 5.0, sin(round) * 5.0, away * 1.3)) * 0.65 + noise(vec3(cos(round) * 15.0, sin(round) * 15.0, away * 2.5)) * 0.35; float swirl = fbm(n * 5.5 + vec3(0.0, time * 0.05, 0.0) + ray_ * 0.4); float edge = reach * (0.80 + ray_ * 0.42) + (swirl - 0.48) * 0.35;
    float veil = smoothstep(edge, edge - 0.34 - reach * 0.10, away); float thick = veil * mix(0.80, 1.0, smoothstep(0.30, 0.62, swirl + gone * 0.5));
    // Fires under it, where there are forests.
    float hotspots = smoothstep(0.50, 0.72, fbm(n * 44.0 + 5.0)) * smoothstep(0.40, 0.62, fbm3(n * 9.0 + 2.0)) * land * smoothstep(0.02, 0.22, reach * 0.92 - away) * smoothstep(1.9, 0.5, away); float flicker = 0.75 + 0.25 * noise(vec3(n * 60.0 + time * 0.6));
    vec3 ash = mix(vec3(0.105, 0.066, 0.046), vec3(0.255, 0.180, 0.130), swirl * swirl * 1.7 + ray_ * 0.25) * (0.45 + 0.8 * swirl); vec3 shut = ash * warmth * max(0.0, day + 0.05) * mix(1.9, 0.20, gone) + ash * 0.012;
    color = mix(ground * (1.0 - veil * 0.4), shut, thick);
    color += vec3(1.0, 0.42, 0.11) * hotspots * flicker * (0.55 + 1.5 * gone) * (1.0 - thick * 0.45);
    // It burns as it comes back down.
    float rim = (away - edge) / (0.05 + reach * 0.05); color += vec3(1.0, 0.50, 0.17) * exp(-rim * rim) * (0.35 + ray_ * 1.5) * 1.15 * smoothstep(0.10, 0.35, reach) * exp(-reach * 0.55);
    color += vec3(1.0, 0.40, 0.12) * veil * pow(swirl, 3.0) * exp(-max(0.0, edge - away) * 1.7) * 1.1 * (1.0 - gone * 0.75);
    // The place itself, still open.
    color += (vec3(1.0, 0.72, 0.42) * 0.010 / (0.0018 + away * away) * (0.6 + 0.6 * noise(vec3(round * 3.0, away * 30.0, time * 0.4))) + vec3(1.0, 0.45, 0.14) * exp(-away * 6.0) * 0.6) * mix(1.0, 0.16, gone);
    float facing = max(0.0, dot(-d, n)); color = mix(color, mix(vec3(0.20, 0.44, 0.95), vec3(0.30, 0.16, 0.09), smoothstep(0.0, 1.0, veil)) * smoothstep(-0.30, 0.35, day) * mix(0.95, 0.22, gone * veil), (1.0 - exp(-0.12 / (facing + 0.10))) * 0.75);
  } else if (b < 0.0) { vec3 near = normalize(eye - d * b); float day = dot(near, sun); float shut = smoothstep(reach + 0.2, reach - 0.4, acos(clamp(dot(near, hit), -1.0, 1.0))); color += mix(mix(vec3(1.0, 0.36, 0.10), vec3(0.28, 0.58, 1.0), smoothstep(-0.05, 0.35, day)), vec3(0.62, 0.28, 0.12), shut) * exp(-(over - 1.0) / mix(0.011, 0.020, shut)) * (0.02 + smoothstep(-0.26, 0.32, day)) * mix(1.15, 0.45, shut * gone); }
  gl_FragColor = vec4(color, 1.0);
}`

/** From above: what it threw up falls back on the whole planet, and closes over it. */
export class Shroud extends Canvas {
  private readonly own: { reach: { value: number }; gone: { value: number } }
  private readonly debris = { spent: { value: 0 }, density: { value: 1 } }

  constructor({ detail }: Quality) {
    const own = { reach: { value: 0 }, gone: { value: 0 } }
    super(SHROUD, { ...own, lands: { value: readMap("lateCretaceousLands") }, hit: { value: FALLEN }, sun: { value: placeAt(34, -40) } })
    this.own = own
    const random = createRandom(660)
    const count = detail < 1 ? 5000 : 13_000
    const [ways, kinds] = [new Float32Array(count * 3), new Float32Array(count * 3)]
    const side = new THREE.Vector3().crossVectors(FALLEN, vec(0, 1, 0)).normalize()
    const up = new THREE.Vector3().crossVectors(side, FALLEN)
    // In sprays rather than evenly: each one has its own way.
    const sprays = Array.from({ length: 34 }, () => random() * TAU)
    for (let i = 0; i < count; i++) {
      const round = sprays[i % sprays.length] + (random() + random() - 1) * 0.22
      side.clone().multiplyScalar(Math.cos(round)).addScaledVector(up, Math.sin(round)).toArray(ways, i * 3)
      kinds.set([0.12 + random() ** 1.5 * 2.3, random(), random()], i * 3)
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(ways, 3)).setAttribute("kind", new THREE.BufferAttribute(kinds, 3))
    const sparks = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...shining, depthTest: false, uniforms: { ...this.debris, hit: { value: FALLEN } },
      vertexShader: /* glsl */ `
        uniform float spent; uniform float density; uniform vec3 hit; attribute vec3 kind; varying vec3 vTint;
        void main() {
          // Thrown above the air, it goes round the Earth without touching it, then falls.
          float far = kind.x; float lasts = 0.10 + far * 0.26; float s = clamp((spent - kind.y * 0.07) / lasts, 0.0, 1.0); float a = far * s;
          vec3 p = (hit * cos(a) + position * sin(a)) * (1.0 + sin(s * 3.14159) * (0.05 + far * 0.17) * (0.7 + kind.z * 0.6));
          vec4 at = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * at;
          vec3 eye = cameraPosition; vec3 d = p - eye; float away = length(d); d /= away; float b = dot(eye, d); float h = b * b - dot(eye, eye) + 0.998; float hidden = h > 0.0 && -b - sqrt(h) < away - 0.02 ? 0.0 : 1.0;
          float falling = smoothstep(0.82, 0.99, s); gl_PointSize = clamp((1.1 + kind.z * kind.z * 2.6) * (1.0 + falling * 1.2) * 2.2 / max(0.3, -at.z), 1.3, 7.0) * density;
          vTint = mix(vec3(1.0, 0.62, 0.30) * (1.6 - s * 1.0), vec3(1.0, 0.66, 0.34) * 2.2, falling) * smoothstep(0.0, 0.04, s) * (1.0 - smoothstep(0.985, 1.0, s)) * hidden * 0.75;
        }`,
      fragmentShader: "varying vec3 vTint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = max(0.0, 1.0 - d); gl_FragColor = vec4(vTint * a * a * 1.5, 1.0); }",
    }))
    sparks.frustumCulled = false
    this.scene.add(sparks)
  }

  override update(cue: Cue): void {
    const { u, way, aspect, pixels } = cue
    const isTall = aspect < 1
    const seen = placeAt(14, -60)
    const [side, up] = [new THREE.Vector3().crossVectors(vec(0, 1, 0), seen).normalize(), vec(0, 1, 0)]
    const shift = side.multiplyScalar(isTall ? 0 : -0.26).addScaledVector(up, isTall ? -0.14 : 0.03)
    this.look(cue, path(placeAt(27, -72).multiplyScalar(2.05), placeAt(12, -48).multiplyScalar(2.95), smoothstep(-0.2, 1, way)), shift, 46, 66)
    // Hours, in a few seconds.
    this.own.reach.value = 0.06 + 3.6 * smoothstep(-0.25, 1.02, u) ** 2.2
    this.own.gone.value = smoothstep(0.42, 0.98, u)
    this.debris.spent.value = u * 1.05
    this.debris.density.value = pixels / 900
  }
}

/** Half the width of the crater, in hundreds of kilometres. */
const RIM = 0.92
/** Height of the eye when it ends up right above it: the same ring is then seen as it is today. */
const ABOVE = 4.1

/** The ground, a few times higher than it is. The sea comes back through a gap in the rim, on the north east. */
const GROUND = /* glsl */ `
const vec2 GAP = vec2(0.70, -0.714);
float bump(float r, float at, float wide) { float x = (r - at) / wide; return exp(-x * x); }
float groundAt(vec2 p) {
  float torn = fbm3(vec3(p * 3.1, 2.0)) - 0.45; float r = length(p) * (1.0 + torn * 0.13); float rough = fbm(vec3(p * 9.0, 7.0)) - 0.48; float gap = smoothstep(0.86, 0.97, dot(p / max(0.01, length(p)), GAP));
  float bowl = -0.125 * smoothstep(${RIM}, 0.70, r); float steps = 0.016 * (smoothstep(0.88, 0.86, r) - smoothstep(0.80, 0.78, r) * 0.6) + 0.030 * bump(r, 0.79, 0.030) * smoothstep(-0.2, 0.2, torn + 0.1);
  float ring = 0.096 * bump(r, 0.43, 0.062) * (0.72 + rough * 2.2 + torn * 1.1); float middle = 0.036 * smoothstep(0.40, 0.20, r);
  float lip = 0.070 * bump(r, ${RIM}, 0.05) * (0.8 + torn * 1.4) + 0.040 * smoothstep(1.6, 0.94, r) * smoothstep(0.86, 0.96, r); lip *= 1.0 - gap * 0.95; float thrown = smoothstep(0.95, 1.05, r) * smoothstep(2.0, 1.0, r) * (noise(vec3(p / max(0.01, r) * 5.0 + torn * 2.5, 3.0 + r)) * 0.034 + pow(noise(vec3(p / max(0.01, r) * 17.0 + torn * 5.0, r * 3.0)), 2.0) * 0.022);
  return -0.024 + bowl + steps + ring + middle + lip + thrown + rough * (0.010 + 0.024 * smoothstep(0.30, 0.45, r) * smoothstep(1.3, 0.95, r)) - gap * 0.030 * smoothstep(0.70, 0.82, r) * smoothstep(1.3, 1.0, r);
}
/** How far the water has to run to get there, once it is through the gap. */
float runTo(vec2 p) { float r = length(p); vec2 at = p - GAP * 0.80; float turn = acos(clamp(dot(p / max(0.01, r), GAP), -1.0, 1.0)); return turn * 0.62 + max(0.0, 0.58 - r) * 1.7 + (fbm3(vec3(p * 5.0, 1.0)) - 0.45) * 0.35 + min(0.0, length(at) - 0.2) * 0.2; }
`
/** Half the width of what is surveyed. Further away, everything is under water. */
const REACH = 1.9
/** None of this moves: it is worked out once, then read. First height, broken rock, how far the water runs, and torn edges. Then slopes, and grit. */
const SURVEY = /* glsl */ `
uniform float isSlope; varying vec2 vAt; ${NOISE}${GROUND}
void main() {
  vec2 p = vAt * ${REACH.toFixed(2)}; vec2 e = vec2(0.003, 0.0);
  gl_FragColor = isSlope < 0.5 ? vec4(groundAt(p), fbm(vec3(p * 6.0, 9.0)), runTo(p), fbm3(vec3(p * 3.1, 2.0)) - 0.45) : vec4((groundAt(p + e) - groundAt(p - e)) / 0.006, (groundAt(p + e.yx) - groundAt(p - e.yx)) / 0.006, fbm(vec3(p * 24.0, 4.0)), 1.0);
}`
const WATER = /* glsl */ `
uniform float flood; uniform float time; uniform sampler2D survey; const vec2 GAP = vec2(0.70, -0.714);
vec4 readAt(vec2 p) { vec4 known = textureLod(survey, p / ${(REACH * 2).toFixed(2)} + 0.5, 0.0); known.x = mix(known.x, -0.06, smoothstep(1.55, 1.85, length(p))); return known; }
/** Level of the water, then how white it is. */
vec2 waterAt(vec2 p, vec4 known) {
  float r = length(p); float outside = smoothstep(0.90, 0.99, r * (1.0 + known.w * 0.13)); float gap = smoothstep(0.88, 0.965, dot(p / max(0.01, r), GAP));
  float come = smoothstep(flood, flood - 0.22, known.z); float inside = mix(-0.24, mix(-0.120, -0.052, smoothstep(0.6, 2.8, flood)), come);
  float pour = gap * smoothstep(0.62, 0.98, r) * smoothstep(0.0, 0.15, flood); float level = mix(inside, 0.0, max(outside, pour));
  float white = (come * (1.0 - come) * 3.4 + pour * 1.3) * (1.0 - outside); return vec2(level, white);
}`
const CRATER_VERTEX = /* glsl */ `
varying vec3 vP; varying vec2 vAt;
void main() { vAt = position.xz; vec4 known = readAt(vAt); float h = max(known.x, waterAt(vAt, known).x); float r = length(vAt); vP = vec3(vAt.x, h - r * r / 127.0, vAt.y); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`
const CRATER_FRAGMENT = /* glsl */ `
uniform vec3 sun; uniform sampler2D slopes; varying vec3 vP; varying vec2 vAt;
void main() {
  vec3 way = vP - cameraPosition; float far = length(way); vec3 d = way / far; vec2 p = vAt; float r = length(p); vec4 known = readAt(p); vec4 slope = texture2D(slopes, p / ${(REACH * 2).toFixed(2)} + 0.5);
  float h = known.x; vec2 w = waterAt(p, known); float wet = smoothstep(-0.0015, 0.0025, w.x - h); vec3 n = normalize(vec3(-slope.x, 0.55, -slope.y));
  float light = max(0.0, dot(n, sun)); float grit = slope.z; vec3 rock = mix(vec3(0.115, 0.090, 0.075), vec3(0.300, 0.235, 0.185), grit) * (0.75 + 0.4 * smoothstep(-0.10, 0.06, h)); vec3 warm = vec3(1.0, 0.70, 0.46);
  // Rock that melted, in the middle, under a crust that keeps breaking. It lights the ring around it.
  float torn = known.y; float melt = smoothstep(0.37, 0.27, r + (torn - 0.48) * 0.20) + smoothstep(0.66, 0.72, torn) * smoothstep(0.62, 0.50, r) * 0.7; vec2 plates = melt > 0.0 ? cells(vec3(p * 17.0 + torn * 6.0, time * 0.03)) : vec2(0.0, 1.0); float seams = pow(smoothstep(0.20, 0.0, plates.y - plates.x), 1.5) * (0.35 + torn) + smoothstep(0.52, 0.72, torn) * 0.55;
  vec3 c = rock * (warm * light * 1.9 + vec3(0.060, 0.050, 0.060)); c += rock * vec3(1.0, 0.38, 0.12) * max(0.0, dot(n, normalize(vec3(-p.x, 0.10, -p.y)))) * 0.55 / (0.12 + r * r * 2.6) * smoothstep(0.75, 0.4, r); c = mix(c, vec3(0.030, 0.020, 0.018) * (0.5 + light) + vec3(1.0, 0.44, 0.12) * seams * 1.75, clamp(melt, 0.0, 1.0));
  // The sea, thick with mud, white where it falls and where it runs.
  vec2 flow = p * 30.0 + (vec2(noise(vec3(p * 12.0, time * 0.6)), noise(vec3(p * 12.0, time * 0.6 + 9.0))) - 0.5) * 3.0; vec2 ways = normalize(vec2(0.70, -0.714)); float along = dot(p, ways); float across = dot(p, vec2(-ways.y, ways.x)); float streams = pow(noise(vec3(across * 70.0, along * 9.0 + time * 1.1, 3.0)), 1.5);
  float ripple = noise(vec3(flow, time * 0.8)); vec3 wn = normalize(vec3(ripple - 0.5, 5.0, noise(vec3(flow + 7.0, time * 0.8)) - 0.5)); float fresnel = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(wn, -d)), 5.0);
  // Rings go away from it, over the whole sea.
  float swell = (fbm3(vec3(p * 6.0, 9.0)) - 0.44) * 0.13; float rings = 0.0; for (int i = 0; i < 4; i++) { float at = 1.15 + float(i) * 0.55 + flood * 0.42; rings += exp(-pow((r + swell - at) / 0.035, 2.0)) * exp(-(r - 1.0) * 0.45); }
  vec3 sea = mix(vec3(0.050, 0.058, 0.062), vec3(0.020, 0.034, 0.046), smoothstep(1.0, 2.6, r)) * (0.7 + light * 0.4) + vec3(0.62, 0.36, 0.22) * fresnel * 0.5 + warm * pow(max(0.0, dot(reflect(d, wn), sun)), 26.0) * 0.55; float shore = smoothstep(0.018, 0.0, w.x - h) * wet;
  float foam = clamp(w.y * (0.35 + streams * 1.1) + shore * (0.35 + ripple * 0.5) + rings * (0.30 + ripple * 0.55), 0.0, 1.0); sea = mix(sea, vec3(0.62, 0.56, 0.50) * (0.55 + light * 0.5), foam); sea += vec3(1.0, 0.38, 0.12) * exp(-r * 5.5) * 0.30;
  c = mix(c, sea, wet);
  // Then the air, still full of dust.
  float mist = 1.0 - exp(-max(0.0, far - 1.6) * 0.085); c = mix(c, vec3(0.150, 0.078, 0.048), mist * 0.9); gl_FragColor = vec4(c, 1.0);
}`
const DUSK = /* glsl */ `
void main() { vec3 d = ray(); float up = d.y + 0.16; float n = fbm(vec3(d.xz / max(0.08, up) * 0.35, 3.0 + time * 0.02)); vec3 c = mix(vec3(0.20, 0.095, 0.052), vec3(0.018, 0.012, 0.014), smoothstep(0.0, 0.55, up)) * (0.6 + n * 0.8); gl_FragColor = vec4(c, 1.0); }`

/** Rounds of points, closer to one another where there is more to see. */
function createDisc(rounds: number, around: number, wide: number): THREE.BufferGeometry {
  const [places, index]: [number[], number[]] = [[], []]
  for (let i = 0; i <= rounds; i++) {
    const u = i / rounds
    const r = u < 0.72 ? (u / 0.72) * 1.35 : 1.35 + ((u - 0.72) / 0.28) ** 2 * (wide - 1.35)
    for (let k = 0; k < around; k++) places.push(Math.cos((k / around) * TAU) * r, 0, Math.sin((k / around) * TAU) * r)
  }
  for (let i = 0; i < rounds; i++) for (let k = 0; k < around; k++) {
    const [a, b] = [i * around + k, i * around + ((k + 1) % around)]
    index.push(a, b, a + around, b, b + around, a + around)
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(places), 3)).setIndex(index)
}

/** How wide it is, drawn on the ground as on a plan. */
function createRuler(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const image = document.createElement("canvas")
  image.width = 2048
  image.height = 256
  const surface = image.getContext("2d")!
  surface.strokeStyle = surface.fillStyle = "#ffffff"
  surface.font = "500 104px 'Space Grotesk Variable', sans-serif"
  surface.textAlign = "center"
  surface.textBaseline = "middle"
  const text = t("180 à 200 km", "180 to 200 km")
  const half = surface.measureText(text).width / 2 + 44
  surface.shadowColor = "rgba(8, 4, 2, 0.85)"
  surface.shadowBlur = 26
  surface.fillText(text, 1024, 128)
  surface.lineWidth = 7
  for (const side of [-1, 1]) {
    surface.moveTo(1024 + side * half, 128)
    surface.lineTo(1024 + side * 1018, 128)
    surface.moveTo(1024 + side * 1018, 72)
    surface.lineTo(1024 + side * 1018, 184)
  }
  surface.stroke()
  const map = new THREE.CanvasTexture(image)
  map.anisotropy = 8
  const ruler = new THREE.Mesh(new THREE.PlaneGeometry(RIM * 2, RIM / 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false }))
  ruler.position.set(0, 0.03, 0)
  ruler.renderOrder = 40
  return ruler
}

/** The hole it left, and the sea that comes back. */
export class Crater extends Canvas {
  private readonly flood = { value: 0 }
  private readonly ruler = createRuler()
  private readonly charts: readonly [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]
  private isSurveyed = false
  private readonly steam: { level: { value: number }; time: { value: number }; density: { value: number } }

  constructor({ detail }: Quality) {
    super(DUSK)
    const size = detail < 1 ? 1024 : 2048
    const sheet = { type: THREE.HalfFloatType, depthBuffer: false } as const
    this.charts = [new THREE.WebGLRenderTarget(size, size, sheet), new THREE.WebGLRenderTarget(size, size, { ...sheet, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 })]
    const [survey, slopes] = this.charts.map(({ texture }) => ({ value: texture }))
    const uniforms = { survey, slopes, flood: this.flood, time: this.sight.time, sun: { value: vec(-0.80, 0.34, -0.42).normalize() } }
    const isLight = detail < 1
    const ground = new THREE.Mesh(createDisc(isLight ? 130 : 240, isLight ? 220 : 420, 26), new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide, vertexShader: `${WATER}${CRATER_VERTEX}`, fragmentShader: `${NOISE}${WATER}${CRATER_FRAGMENT}` }))
    ground.frustumCulled = false
    this.scene.add(ground, this.ruler)
    const random = createRandom(200)
    const count = isLight ? 40 : 90
    const places = new Float32Array(Array.from({ length: count }, (_, i) => {
      const turn = i % 3 ? random() * TAU : -0.79 + (random() - 0.5) * 0.4
      const r = i % 3 ? 0.24 + random() * 0.18 : 0.70 + random() * 0.24
      return [Math.cos(turn) * r, -0.06, Math.sin(turn) * r]
    }).flat())
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(places, 3)).setAttribute("own", new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, random)), 1))
    this.steam = { level: { value: 0 }, time: this.sight.time, density: { value: 1 } }
    const steam = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: this.steam, transparent: true, depthWrite: false, depthTest: false,
      vertexShader: "uniform float time; uniform float density; uniform float level; attribute float own; varying float vLevel; varying float vOwn; void main() { float age = fract(time * (0.10 + own * 0.08) + own * 7.0); vec3 p = position + vec3(age * 0.10, age * 0.20, age * 0.04); vec4 at = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * at; gl_PointSize = clamp((0.06 + age * 0.22) * 1100.0 / max(0.3, -at.z), 2.0, 260.0) * density; vLevel = level * sin(age * 3.14159) * (0.4 + own * 0.6); vOwn = own; }",
      fragmentShader: `${NOISE} uniform float time; varying float vLevel; varying float vOwn; void main() { vec2 p = (gl_PointCoord - 0.5) * 2.0; float d = length(p); float n = fbm3(vec3(p * 1.6 + vOwn * 20.0, time * 0.25)); float a = smoothstep(1.0, 0.1, d + (n - 0.45) * 0.9); gl_FragColor = vec4(mix(vec3(0.24, 0.14, 0.095), vec3(0.58, 0.48, 0.41), n + 0.2), a * vLevel * 0.42); }`,
    }))
    steam.frustumCulled = false
    steam.renderOrder = 30
    this.scene.add(steam)
  }

  override prepare(renderer: THREE.WebGLRenderer): void {
    if (this.isSurveyed) return
    this.isSurveyed = true
    const isSlope = { value: 0 }
    const sheet = cover(SURVEY, { isSlope })
    const [easel, flat] = [new THREE.Scene().add(sheet), new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)]
    this.charts.forEach((chart, i) => {
      isSlope.value = i
      renderer.setRenderTarget(chart)
      renderer.render(easel, flat)
    })
    renderer.setRenderTarget(null)
    sheet.geometry.dispose()
    ;(sheet.material as THREE.Material).dispose()
  }

  override update(cue: Cue): void {
    const { u, way, aspect, pixels } = cue
    const isTall = aspect < 1
    // From the side, where its walls are seen, to right above it, where its shape is.
    const rise = smoothstep(0.30, 0.98, way)
    const angle = 0.30 + rise * (Math.PI / 2 - 0.312)
    const far = (isTall ? 1.42 : 1) * (2.45 + rise * (ABOVE - 2.45))
    const round = -0.62 * (1 - smoothstep(0, 0.95, way)) + 0.02 * (1 - rise)
    const to = vec(isTall ? 0 : -0.34, 0, (isTall ? 0.18 : 0.10) * rise)
    this.look(cue, vec(Math.sin(round) * Math.cos(angle), Math.sin(angle), Math.cos(round) * Math.cos(angle)).multiplyScalar(far).add(to), to, 42, 60)
    this.flood.value = smoothstep(0.10, 1.15, u) * 3.4
    this.steam.level.value = smoothstep(0.02, 0.2, u)
    this.steam.density.value = pixels / 900
    this.ruler.material.opacity = smoothstep(0.42, 0.56, u) * smoothstep(1.0, 0.90, u) * 0.95
  }
}

/** The same place today, seen from right above. North is up. One unit is a hundred kilometres. */
const SCAR = /* glsl */ `
uniform sampler2D ground; uniform float drawn;
void main() {
  vec3 d = ray(); vec3 p = eye - d * (eye.y / d.y); vec2 at = vec2(p.x, -p.z); vec2 place = vec2(-89.5 + at.x / 1.036, 21.3 + at.y / 1.112); vec2 uv = (place - vec2(-95.5, 16.5)) / vec2(12.0, 9.0);
  vec3 c = texture2D(ground, clamp(uv, 0.002, 0.998)).rgb; float land = smoothstep(0.0, 0.05, c.g - c.b); c = mix(c * vec3(1.3, 1.5, 1.35), c * vec3(3.0, 2.5, 2.6), land); c = mix(vec3(dot(c, vec3(0.30, 0.55, 0.15))), c, mix(0.60, 0.66, land)) * mix(vec3(0.80, 1.0, 1.0), vec3(1.0), land); c += (fbm(vec3(at * 34.0, 3.0)) - 0.47) * 0.030 * land;
  float cloudy = smoothstep(0.62, 0.86, fbm(vec3(at * 1.15 + vec2(time * 0.012, 4.0), 8.0) + 0.25 * noise(vec3(at * 5.0, 2.0)))); c = mix(c, vec3(0.86, 0.90, 0.95), cloudy * 0.55 * smoothstep(0.95, 1.7, length(at)));
  // The rim cannot be seen from the ground: it is drawn here, all around. On land, wells follow it.
  float r = length(at); float turn = atan(at.x, at.y); float shown = smoothstep(0.0, 0.10, drawn * 3.3 - (3.14159 - abs(turn))); float w = pixel * eye.y; float line = smoothstep(0.0055 + w, 0.0055 - w * 0.2, abs(r - ${RIM})); float dash = smoothstep(0.42, 0.48, abs(fract(turn * 18.0 / 3.14159) - 0.5) * 2.0);
  c = mix(c, c * 0.72, smoothstep(${RIM}, ${RIM - 0.06}, r) * smoothstep(0.2, 1.0, drawn) * 0.45); c += vec3(1.0, 0.76, 0.42) * line * mix(dash, 1.0, land) * shown * 1.5 + vec3(1.0, 0.62, 0.28) * exp(-pow((r - ${RIM}) / 0.05, 2.0)) * shown * 0.13;
  gl_FragColor = vec4(c, 1.0);
}`

export class Scar extends Canvas {
  private readonly drawn = { value: 0 }
  private readonly wells = { level: { value: 0 }, time: this.sight.time, density: { value: 1 } }

  constructor() {
    const drawn = { value: 0 }
    super(SCAR, { ground: { value: readMap("yucatanGround") }, drawn })
    this.drawn = drawn
    const random = createRandom(2000)
    const count = 130
    // The southern half: the rest is under the sea.
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => {
      const turn = (random() - 0.5) * 2.75
      const r = 0.875 + (random() + random() - 1) * 0.045
      return [Math.sin(turn) * r, 0, Math.cos(turn) * r]
    }).flat()), 3)).setAttribute("own", new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, random)), 1))
    const wells = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...shining, depthTest: false, uniforms: this.wells,
      vertexShader: "uniform float level; uniform float time; uniform float density; attribute float own; varying float vLevel; void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * at; gl_PointSize = (3.0 + own * own * 7.0) * density; float turn = abs(atan(position.x, position.z)); vLevel = smoothstep(0.0, 0.2, level * 1.9 - turn) * (0.45 + 0.55 * sin(time * (0.7 + own) + own * 40.0) * 0.5 + 0.25); }",
      fragmentShader: "varying float vLevel; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.55, 0.92, 1.0) * (exp(-d * d * 9.0) * 1.5 + max(0.0, 1.0 - d) * 0.12) * vLevel, 1.0); }",
    }))
    wells.frustumCulled = false
    this.scene.add(wells)
  }

  override update(cue: Cue): void {
    const { u, way, aspect, pixels } = cue
    const isTall = aspect < 1
    // It starts right where the eye was, above the hole.
    const high = ABOVE * (isTall ? 1.42 : 1) * (1 + 0.20 * smoothstep(0.05, 1.2, way))
    const to = vec(isTall ? 0 : -0.34, 0, isTall ? 0.18 : 0.10)
    this.look(cue, to.clone().add(vec(0, high, high * 0.012)), to, 42, 60)
    this.drawn.value = smoothstep(0.16, 0.62, u)
    this.wells.level.value = smoothstep(0.42, 0.85, u)
    this.wells.density.value = pixels / 900
  }
}
