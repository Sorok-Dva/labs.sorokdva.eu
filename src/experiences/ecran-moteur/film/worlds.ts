import * as THREE from "three"
import { clamp, lerp, smoothstep, TAU } from "../../../shared/math.ts"
import { createRandom, gaussian } from "../../../shared/random.ts"
import { createClouds } from "../world/deep.ts"
import { keep, type Quality } from "../world/things/thing.ts"
import { Canvas, type Cue, path, shining, vec } from "./optics.ts"

/**
 * A cloud that falls on itself, spins faster and faster, and ends up as a star with a disc around it.
 * `fall` goes from one to the other, `fire` is the star.
 */
const NURSERY = /* glsl */ `
precision highp sampler3D;
uniform sampler3D clouds; uniform float fall; uniform float fire; uniform float spin; uniform float gaps; uniform float steps;
float ring(float r, float at, float wide) { return 1.0 - exp(-pow((r - at) / wide, 2.0)) * gaps; }
vec2 matter(vec3 p) {
  float r = length(p.xz); float all = length(p);
  // Turns faster in the middle, like everything that falls.
  float a = spin / (0.14 + r * sqrt(r)); float c = cos(a); float s = sin(a); vec3 q = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
  float size = mix(1.5, 0.75, fall); vec3 k = p / size; float turn = fall * 2.5 / (0.3 + r); float c2 = cos(turn); float s2 = sin(turn); k.xz = mat2(c2, s2, -s2, c2) * k.xz;
  vec3 bent = k + (texture(clouds, k * 0.31 + 0.2).r - 0.5) * 0.9;
  float n = texture(clouds, bent * 0.42).r * 0.55 + texture(clouds, bent * 1.15 + 0.3).r * 0.28 + texture(clouds, bent * 2.9).r * 0.17;
  float cloud = max(0.0, n - 0.40 - length(k * vec3(1.0, 1.15, 1.0)) * 0.16) * 9.0 * smoothstep(1.25, 0.6, length(k)) * (1.0 - smoothstep(0.35, 0.85, fall));
  float high = 0.010 + r * r * 0.040 + r * 0.016; float flat_ = exp(-p.y * p.y / (high * high));
  float swirl = texture(clouds, vec3(q.xz * 1.9, 0.3)).r * 0.42 + texture(clouds, vec3(q.xz * 5.6, 0.7)).r * 0.33 + texture(clouds, vec3(q.xz * 9.5, 0.1)).r * 0.25; swirl = smoothstep(0.30, 0.72, swirl);
  float disc = flat_ * smoothstep(1.32, 0.86, r) * smoothstep(0.05, 0.13, r) * (0.05 + swirl * swirl * 1.25) * ring(r, 0.30, 0.020) * ring(r, 0.47, 0.030) * ring(r, 0.72, 0.045) * ring(r, 0.99, 0.035) * mix(3.2, 1.1, r);
  return vec2(cloud, disc * smoothstep(0.35, 0.95, fall));
}
void main() {
  vec3 d = ray(); vec3 sum = vec3(0.0); float clear = 1.0; float closest = -dot(eye, d); bool isPast = false;
  float b = dot(eye, d); float h = b * b - dot(eye, eye) + 2.6;
  vec3 core = mix(vec3(1.0, 0.45, 0.18), vec3(1.0, 0.86, 0.66), fire); float off = length(eye + d * closest); float glare = 0.0;
  float sun = exp(-off * off * mix(420.0, 900.0, fire)) * (0.6 + fire * 24.0) + 0.0035 * (0.12 + fire) / (off * off + 0.006) + 0.020 * (0.08 + fire) / (off + 0.06);
  if (h > 0.0) {
    h = sqrt(h); float from = max(0.02, -b - h); float to = -b + h; float step_ = (to - from) / steps;
    float t = from + step_ * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (float i = 0.0; i < 64.0; i++) {
      if (i >= steps || clear < 0.02) break;
      if (!isPast && t > closest) { sum += core * sun * clear; isPast = true; }
      vec3 p = eye + d * t; vec2 m = matter(p); float all = m.x + m.y;
      if (all > 0.002) {
        float r = length(p) + 0.02; float lit = (0.05 + fire * 0.95) * 0.17 / (r * r + 0.030);
        // Dust in the way of its own light: only the top of the disc gets it.
        float side = 0.30 + 1.6 * smoothstep(-0.7, 1.1, p.x * 0.7 + p.y * 0.8 + (texture(clouds, p * 0.9 + 0.5).r - 0.5) * 1.6);
        vec3 cold = mix(vec3(0.115, 0.092, 0.150) * side + vec3(0.09, 0.03, 0.02) * (2.0 - side) * 0.6, vec3(0.10, 0.046, 0.034), smoothstep(0.2, 0.9, fall));
        vec3 tint = cold + mix(vec3(0.95, 0.30, 0.13), vec3(1.0, 0.68, 0.40), smoothstep(0.75, 0.12, r)) * lit;
        float took = 1.0 - exp(-all * step_ * mix(5.0, 13.0, fall)); sum += tint * took * clear; clear *= 1.0 - took;
      }
      t += step_;
    }
  }
  if (!isPast) sum += core * sun * clear;
  // The sky it was born under.
  vec3 at = d * 190.0; vec3 cell = floor(at); vec3 spot = hash33(cell); float star = smoothstep(0.34, 0.0, length(fract(at) - 0.25 - spot * 0.5)) * step(0.988, hash3(cell + 3.0));
  sum += (vec3(0.8, 0.88, 1.0) * star * (0.4 + spot.x) + vec3(0.010, 0.008, 0.016) * fbm3(d * 3.0)) * clear;
  gl_FragColor = vec4(sum, 1.0);
}`

/** Worlds that clear their own way in the disc: how far from the star, in the units of the picture, then how fast. */
const YOUNG = [[0.30, 1.9], [0.47, 1.2], [0.72, 0.75], [0.99, 0.5]] as const

export class Nursery extends Canvas {
  private readonly own: Record<"fall" | "fire" | "spin" | "gaps", { value: number }>
  private readonly worlds: THREE.Points
  private readonly level = { value: 0 }

  constructor({ detail }: Quality) {
    const own = { fall: { value: 0 }, fire: { value: 0 }, spin: { value: 0 }, gaps: { value: 0 } }
    const clouds = createClouds(48)
    super(NURSERY, { ...own, clouds: { value: clouds }, steps: { value: detail < 1 ? 26 : 44 } }, detail < 1 ? 0.36 : 0.48)
    keep(this.scene, clouds)
    this.own = own
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(YOUNG.length * 3), 3))
    this.worlds = new THREE.Points(geometry, new THREE.ShaderMaterial({ ...shining, depthTest: false, uniforms: { level: this.level }, vertexShader: "void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * at; gl_PointSize = clamp(26.0 / -at.z, 8.0, 40.0); }", fragmentShader: "uniform float level; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.78, 0.55) * (exp(-d * d * 26.0) * 2.4 + max(0.0, 1.0 - d) * 0.10) * level, 1.0); }" }))
    this.worlds.frustumCulled = false
    this.scene.add(this.worlds)
  }

  override update(cue: Cue): void {
    const { u, way, aspect } = cue
    const { fall, fire, spin, gaps } = this.own
    const near = smoothstep(0.1, 1, way)
    this.look(cue, path(vec(0.35, 1.05, 2.9), vec(-0.28, 0.78, 2.02), near), vec(aspect < 1 ? 0 : -0.20, aspect < 1 ? -0.16 : -0.08, 0), 44, 66)
    fall.value = smoothstep(0.02, 0.60, u)
    fire.value = smoothstep(0.46, 0.80, u)
    spin.value = u * 1.6
    gaps.value = smoothstep(0.62, 0.95, u) * 0.93
    this.level.value = smoothstep(0.7, 0.95, u)
    const places = this.worlds.geometry.getAttribute("position") as THREE.BufferAttribute
    YOUNG.forEach(([far, speed], i) => {
      const angle = i * 2.1 + 0.6 - u * speed
      places.setXYZ(i, Math.cos(angle) * far, 0, Math.sin(angle) * far)
    })
    places.needsUpdate = true
  }
}

export const SPHERE = /* glsl */ `
/** How far a ray goes before it meets a ball, or -1. */
float meet(vec3 o, vec3 d, vec3 c, float r) { vec3 k = o - c; float b = dot(k, d); float h = b * b - dot(k, k) + r * r; return h < 0.0 ? -1.0 : -b - sqrt(h); }
float starry(vec3 d) { vec3 at = d * 190.0; vec3 cell = floor(at); vec3 spot = hash33(cell); return smoothstep(0.34, 0.0, length(fract(at) - 0.25 - spot * 0.5)) * step(0.988, hash3(cell + 3.0)) * (0.4 + spot.x); }`

/** The young Earth, still half molten, and what fell on it one day. */
const CRUCIBLE = /* glsl */ `
uniform vec4 other; uniform vec4 moon; uniform vec3 hit; uniform float blow; uniform float cool; uniform vec3 sun;
${SPHERE}
vec3 embers(float heat) { return vec3(1.0, 0.24, 0.035) * heat + vec3(1.0, 0.50, 0.13) * heat * heat * 0.75 + vec3(1.0, 0.80, 0.50) * pow(heat, 4.0) * 0.45; }
/** A crust that floats on fire. The heat is how much of the fire is seen. */
vec3 crust(vec3 n, vec3 at, float heat, float scale) {
  vec3 torn = vec3(fbm3(at * scale * 1.7), fbm3(at * scale * 1.7 + 9.0), fbm3(at * scale * 1.7 + 19.0)) - 0.45;
  vec2 c = cells(at * scale + torn * 1.5); vec2 f = cells(at * scale * 3.3 + torn * 3.0); float rough = fbm(at * scale * 5.0); float broad = fbm3(at * scale * 0.55 + 6.0);
  // Where the fire comes near the surface, the crust is in pieces. Elsewhere it holds.
  float open = smoothstep(0.62 - heat * 0.34, 0.80 - heat * 0.22, broad + (rough - 0.5) * 0.25);
  float seams = pow(smoothstep(0.15, 0.0, c.y - c.x), 1.6) * (0.25 + open) + pow(smoothstep(0.16, 0.0, f.y - f.x), 2.0) * open * 0.8;
  float day = max(0.0, dot(normalize(n - torn * 0.30 + (fbm3(at * scale * 9.0 + 5.0) - 0.45) * 0.8), sun)); float grit = fbm(at * scale * 11.0 + 3.0); vec3 rock = mix(vec3(0.040, 0.032, 0.031), vec3(0.150, 0.112, 0.094), smoothstep(0.25, 0.75, grit * 0.65 + broad * 0.45)) * (day * 2.4 + 0.012);
  float glow = heat * (seams * (0.35 + rough) + open * open * (0.18 + rough * 0.42)) + max(0.0, heat - 0.85) * (0.35 + rough * 0.8);
  return rock * (1.0 - min(1.0, glow)) + embers(min(1.05, glow));
}
void main() {
  vec3 d = ray(); vec3 color = vec3(0.8, 0.88, 1.0) * starry(d) + vec3(0.010, 0.007, 0.010) * fbm3(d * 3.0);
  float a = meet(eye, d, vec3(0.0), 1.0); float b = other.w > 0.0 ? meet(eye, d, other.xyz, other.w) : -1.0; float m = moon.w > 0.0 ? meet(eye, d, moon.xyz, moon.w) : -1.0;
  float near = 1e5; int what = 0;
  if (a > 0.0) { near = a; what = 1; } if (b > 0.0 && b < near) { near = b; what = 2; } if (m > 0.0 && m < near) { near = m; what = 3; }
  if (what > 0) {
    vec3 p = eye + d * near;
    if (what == 1) {
      vec3 n = p; float away = acos(clamp(dot(n, hit), -1.0, 1.0));
      // The blow goes all the way round, and leaves nothing solid behind it.
      float wave = smoothstep(blow * 3.6, blow * 3.6 - 0.9, away) * step(0.001, blow); float heat = mix(0.86, 1.26 - away * 0.12, wave) * mix(1.0, 0.56, cool);
      if (other.w > 0.0) heat += exp(-max(0.0, length(p - other.xyz) - other.w) * 9.0) * 1.3 * smoothstep(1.62, 1.35, length(other.xyz));
      color = crust(n, n, heat, 2.6); float rim = pow(1.0 - max(0.0, dot(-d, n)), 3.0); color += vec3(1.0, 0.32, 0.10) * rim * (0.10 + heat * 0.35);
    } else if (what == 2) {
      vec3 n = (p - other.xyz) / other.w; float heat = 0.16 + exp(-max(0.0, length(p) - 1.0) * 9.0) * 1.5 * smoothstep(1.62, 1.35, length(other.xyz));
      color = crust(n, n + 5.0, heat, 3.4);
    } else {
      vec3 n = (p - moon.xyz) / moon.w; color = crust(n, n + 11.0, mix(1.25, 0.34, cool), 3.0);
    }
  }
  // What went up in vapour, around everything.
  float off = length(eye - d * dot(eye, d)); float veil = blow * (1.0 - cool * 0.8);
  color += vec3(1.0, 0.36, 0.12) * veil * 0.22 / (0.35 + max(0.0, off - 0.98) * 5.0) * (what == 1 ? 0.35 : 1.0);
  vec3 to = hit * 1.02; float spark = length(cross(d, to - eye)); color += vec3(1.0, 0.72, 0.42) * smoothstep(0.0, 0.10, blow) * smoothstep(0.75, 0.10, blow) * 0.085 / (0.02 + spark * spark * 2.2) * (what == 1 ? 0.8 : 1.0);
  gl_FragColor = vec4(color, 1.0);
}`

/** Where the other world comes from, and where it hits. */
const HIT = vec(-0.62, 0.42, 0.66).normalize()
const MOON = vec(1.42, 0.46, 0.75)
/** Where it still shows on a page that is higher than wide. */
const HIGH_MOON = vec(0.60, 1.62, -0.3)

export class Crucible extends Canvas {
  private readonly own: { other: { value: THREE.Vector4 }; moon: { value: THREE.Vector4 }; blow: { value: number }; cool: { value: number } }
  private readonly debris = { t: { value: 0 }, gather: { value: 0 }, density: { value: 1 }, moon: { value: MOON.clone() } }

  constructor({ detail }: Quality) {
    const own = { other: { value: new THREE.Vector4() }, moon: { value: new THREE.Vector4() }, blow: { value: 0 }, cool: { value: 0 } }
    super(CRUCIBLE, { ...own, hit: { value: HIT }, sun: { value: vec(0.72, 0.5, 0.42).normalize() } })
    this.own = own
    const random = createRandom(45)
    const count = detail < 1 ? 4000 : 11_000
    const [ways, kinds] = [new Float32Array(count * 3), new Float32Array(count * 3)]
    const side = new THREE.Vector3().crossVectors(HIT, vec(0, 1, 0)).normalize()
    for (let i = 0; i < count; i++) {
      // Thrown up and aside, mostly in the direction the other one was going.
      const push = 0.35 + random() ** 1.6 * 1.25
      HIT.clone().multiplyScalar(0.55 + random() * 0.9).addScaledVector(side, 0.35 + gaussian(random) * 0.75).addScaledVector(vec(0, 1, 0), gaussian(random) * 0.5).normalize().multiplyScalar(push).toArray(ways, i * 3)
      kinds.set([random() * TAU, 1.35 + random() ** 1.4 * 0.85, random()], i * 3)
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(ways, 3)).setAttribute("kind", new THREE.BufferAttribute(kinds, 3))
    const sparks = new THREE.Points(geometry, new THREE.ShaderMaterial({
      ...shining, depthTest: false, uniforms: { ...this.debris, hit: { value: HIT } },
      vertexShader: /* glsl */ `
        uniform float t; uniform float gather; uniform float density; uniform vec3 hit; uniform vec3 moon; attribute vec3 kind; varying vec3 vTint;
        void main() {
          // Up, then back towards the Earth, then around it: a ring, that ends up as a moon.
          vec3 up = hit * 1.01 + position * (1.0 - exp(-t * 2.4)) * 1.15; float a = kind.x + t * 1.5 / pow(kind.y, 1.5); vec3 round = vec3(cos(a) * kind.y, sin(a) * 0.12 * kind.y + (kind.z - 0.5) * 0.10, sin(a) * kind.y);
          float settle = smoothstep(0.25, 1.15, t + kind.z * 0.25 - 0.12); vec3 p = mix(up, round, settle); float late = smoothstep(kind.z * 0.5, kind.z * 0.5 + 0.5, gather);
          p = mix(p, moon, late);
          vec4 at = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * at;
          // Hidden behind the Earth.
          vec3 eye = cameraPosition; vec3 d = p - eye; float far = length(d); d /= far; float b = dot(eye, d); float h = b * b - dot(eye, eye) + 1.0; float hidden = h > 0.0 && -b - sqrt(h) < far - 0.02 ? 0.0 : 1.0;
          gl_PointSize = clamp((1.4 + kind.z * kind.z * 4.2) * 2.8 / max(0.3, -at.z), 1.4, 7.0) * density;
          vTint = mix(vec3(1.0, 0.70, 0.38) * 2.4, vec3(1.0, 0.40, 0.14) * 1.5, smoothstep(0.1, 1.1, t)) * smoothstep(0.0, 0.05, t) * hidden * (1.0 - smoothstep(0.6, 1.0, late));
        }`,
      fragmentShader: "varying vec3 vTint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = max(0.0, 1.0 - d); gl_FragColor = vec4(vTint * a * a * 1.5, 1.0); }",
    }))
    sparks.frustumCulled = false
    this.scene.add(sparks)
  }

  override update(cue: Cue): void {
    const { u, way, aspect, pixels } = cue
    const isTall = aspect < 1
    this.look(cue, path(vec(-0.9, 0.5, 3.6), vec(0.5, 0.75, isTall ? 4.3 : 3.75), smoothstep(0, 1, way)), vec(isTall ? 0.1 : -0.18, isTall ? -0.18 : 0.02, 0), 46, 60)
    const { other, moon, blow, cool } = this.own
    const contact = 0.36
    // Slow as seen from afar, faster and faster, then slowed down by what it sinks into.
    const before = clamp(u / contact, 0, 1)
    const far = u < contact ? lerp(4.6, 1.44, before ** 1.35) : 1.44 - smoothstep(0, 0.16, u - contact) * 1.1
    const from = HIT.clone().addScaledVector(vec(-0.4, 0.5, 0.25), Math.max(0, far - 1.44) * 0.16).normalize().multiplyScalar(far)
    other.value.set(from.x, from.y, from.z, u < contact + 0.16 ? 0.46 : 0)
    blow.value = smoothstep(contact - 0.005, contact + 0.30, u)
    cool.value = smoothstep(contact + 0.24, 1.0, u)
    const t = Math.max(0, u - contact) / (1 - contact)
    this.debris.t.value = t * 1.75
    this.debris.gather.value = smoothstep(0.52, 1.0, t) * 1.05
    this.debris.density.value = pixels / 900
    const place = isTall ? HIGH_MOON : MOON
    this.debris.moon.value.copy(place)
    moon.value.set(place.x, place.y, place.z, smoothstep(0.55, 0.96, t) * 0.27)
  }
}

/** The whole Earth, with lands that are nobody's: today's map would be wrong by hundreds of millions of years. */
const FROST = /* glsl */ `
uniform float ice; uniform vec3 sun; uniform float spin;
${SPHERE}
float ground(vec3 p) { vec3 q = p + (vec3(noise(p * 1.7), noise(p * 1.7 + 9.0), noise(p * 1.7 + 19.0)) - 0.5) * 0.9; return fbm(q * 1.45 + 6.0) + (fbm3(q * 7.0) - 0.45) * 0.15 + (fbm3(q * 26.0) - 0.45) * 0.055; }
void main() {
  vec3 d = ray(); vec3 color = vec3(0.8, 0.88, 1.0) * starry(d) * 0.9; float b = dot(eye, d); float over = length(eye - d * b); float t = meet(eye, d, vec3(0.0), 1.0);
  if (t > 0.0) {
    vec3 n = eye + d * t; float c = cos(spin); float s = sin(spin); vec3 p = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x);
    float e = 0.004; float h = ground(p); float land = smoothstep(0.468, 0.484, h); vec3 east = normalize(vec3(p.z, 0.0, -p.x)); vec3 north = cross(p, east); vec2 slope = vec2(ground(p + east * e) - h, ground(p + north * e) - h) / e;
    // The front is not a line: it goes further over the lands, and leaves in tongues.
    float lat = abs(asin(clamp(p.y, -1.0, 1.0))) / 1.5707963; float rough = fbm(p * 6.0); float front = 1.02 - ice * 1.16; float white = smoothstep(-0.045, 0.045, lat - front + (rough - 0.48) * 0.34 + land * 0.07 * step(0.02, ice));
    vec3 soil = mix(vec3(0.34, 0.20, 0.115), vec3(0.20, 0.155, 0.120), smoothstep(0.48, 0.66, h)); soil *= 0.65 + fbm3(p * 22.0) * 0.8; vec3 sea = mix(vec3(0.010, 0.050, 0.105), vec3(0.020, 0.16, 0.19), smoothstep(0.39, 0.47, h));
    // Sea ice breaks into plates, with darker water in the seams.
    vec2 plates = cells(p * 15.0 + rough * 1.5); vec2 wide = cells(p * 5.0 + rough * 2.0); float seams = smoothstep(0.055, 0.0, plates.y - plates.x) * 0.45 + smoothstep(0.035, 0.0, wide.y - wide.x) * 0.8; vec3 frost = mix(vec3(0.50, 0.68, 0.84), vec3(0.93, 0.96, 1.0), smoothstep(0.30, 0.62, rough + (fbm3(p * 19.0) - 0.45) * 0.4)) * mix(1.0 - seams * 0.42 * (1.0 - land), 1.0, land * 0.8);
    vec3 up = normalize(n - (vec3(c * east.x - s * east.z, east.y, c * east.z + s * east.x) * slope.x + vec3(c * north.x - s * north.z, north.y, c * north.z + s * north.x) * slope.y) * 0.085 * (land + white * 0.3)); float day = dot(n, sun); float light = max(0.0, dot(up, sun));
    vec3 warmth = mix(vec3(1.0, 0.46, 0.20), vec3(1.0, 0.97, 0.92), smoothstep(-0.02, 0.34, day)); vec3 matter = mix(mix(sea, soil, land), frost, white);
    color = matter * (warmth * light * mix(2.5, 1.35, white) + vec3(0.10, 0.17, 0.32) * smoothstep(-0.2, 0.2, day) * 0.45 + 0.004);
    color += vec3(1.0, 0.86, 0.66) * pow(max(0.0, dot(reflect(d, n), sun)), mix(70.0, 14.0, white)) * mix(1.3 * (1.0 - land), 0.22, white);
    float cloudy = smoothstep(0.50, 0.80, fbm(p * vec3(2.4, 4.4, 2.4) + vec3(time * 0.012, 3.0, 0.0) + noise(p * 3.0) * 0.8)) * mix(0.9, 0.35, ice); color = mix(color, vec3(0.92, 0.95, 1.0) * (warmth * max(0.0, day + 0.04) * 2.0 + 0.006), cloudy);
    float facing = max(0.0, dot(-d, n)); color = mix(color, mix(vec3(0.20, 0.44, 0.95), vec3(0.45, 0.68, 1.0), ice) * smoothstep(-0.30, 0.35, day) * 0.95, (1.0 - exp(-0.12 / (facing + 0.10))) * 0.75);
  } else if (b < 0.0) { vec3 near = normalize(eye - d * b); float day = dot(near, sun); color += mix(vec3(1.0, 0.36, 0.10), vec3(0.28, 0.58, 1.0), smoothstep(-0.05, 0.35, day)) * exp(-(over - 1.0) / 0.011) * (0.02 + smoothstep(-0.26, 0.32, day)) * 1.15; }
  gl_FragColor = vec4(color, 1.0);
}`

/** Ice from both poles, down to the last seas or nearly. */
export class Frost extends Canvas {
  private readonly own: { ice: { value: number }; spin: { value: number } }

  constructor() {
    const own = { ice: { value: 0 }, spin: { value: 0 } }
    super(FROST, { ...own, sun: { value: vec(0.66, 0.42, 0.62).normalize() } })
    this.own = own
  }

  override update(cue: Cue): void {
    const { u, way, aspect } = cue
    const isTall = aspect < 1
    this.look(cue, path(vec(-0.5, 0.75, 3.1), vec(0.35, 0.35, 2.55), way), vec(isTall ? 0 : -0.24, isTall ? -0.12 : 0.02, 0), 46, 66)
    this.own.ice.value = smoothstep(0.10, 0.80, u) * 0.965
    this.own.spin.value = 0.6 + way * 0.55
  }
}
