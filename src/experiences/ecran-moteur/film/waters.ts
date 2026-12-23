import * as THREE from "three"
import { lerp, smoothstep } from "../../../shared/math.ts"
import type { Quality } from "../world/things/thing.ts"
import { Canvas, type Cue, path, vec } from "./optics.ts"

/**
 * The same shore, three times: `era` is 0 under the rain of the first ocean, 1 under a sky of haze, over a sea full of iron,
 * and 2 once there is oxygen in the air.
 */
const SHORE = /* glsl */ `
uniform float era; uniform float rain; uniform float detail; uniform vec3 star; uniform vec4 domes[7];
float mixed(float a, float b, float c) { return era < 1.0 ? mix(a, b, era) : mix(b, c, era - 1.0); }
vec3 mixed(vec3 a, vec3 b, vec3 c) { return era < 1.0 ? mix(a, b, era) : mix(b, c, era - 1.0); }
/** Islands on the horizon, volcanoes most of them. */
float islands(float a) { float s = 0.0; s = max(s, 0.115 - abs(a + 0.50) * 0.42); s = max(s, 0.060 - abs(a + 0.20) * 0.30); s = max(s, 0.050 - abs(a - 0.72) * 0.20); s = max(s, 0.082 - abs(a - 0.98) * 0.34); float top = min(s, 0.104); return top + (noise(vec3(a * 30.0, 1.0, 2.0)) - 0.5) * 0.012 + (noise(vec3(a * 90.0, 1.0, 5.0)) - 0.5) * 0.004; }
vec3 air(vec3 d, float fine) {
  float up = max(0.0, d.y); float side = max(0.0, dot(d, star));
  vec3 low = mixed(vec3(0.150, 0.165, 0.205), vec3(0.98, 0.50, 0.19), vec3(0.72, 0.82, 0.90)); vec3 high = mixed(vec3(0.016, 0.022, 0.040), vec3(0.42, 0.165, 0.060), vec3(0.060, 0.200, 0.560));
  vec3 color = mix(low, high, 1.0 - exp(-up * mixed(5.5, 2.6, 4.2)));
  vec3 tint = mixed(vec3(0.70, 0.80, 1.0), vec3(1.0, 0.62, 0.26), vec3(1.0, 0.93, 0.80));
  color += tint * (pow(side, 9.0) * mixed(0.10, 0.42, 0.26) + pow(side, 90.0) * mixed(0.28, 0.55, 0.45));
  // Clouds, on a ceiling far above.
  if (d.y > 0.005) {
    vec2 at = d.xz / (d.y + 0.10) * 0.85 + vec2(time * 0.016, 0.0); float n = fine > 0.5 ? fbm(vec3(at, 3.0 + time * 0.012)) : fbm3(vec3(at, 3.0 + time * 0.012)) * 1.1;
    float cover = smoothstep(mixed(0.36, 0.44, 0.52), mixed(0.70, 0.86, 0.76), n); float thick = smoothstep(0.45, 0.9, n);
    // A hole in them for the light to come through.
    cover *= 1.0 - mixed(0.93 * (1.0 - rain), 0.30, 0.55) * smoothstep(0.955 - rain * 0.03, 0.998, side); if (era < 0.5) cover = max(cover, rain * 0.88 * smoothstep(0.0, 0.10, d.y)); cover *= smoothstep(0.0, 0.10, d.y);
    vec3 cloud = mixed(mix(vec3(0.115, 0.13, 0.165), vec3(0.030, 0.035, 0.050), thick), mix(vec3(1.0, 0.56, 0.25), vec3(0.50, 0.22, 0.10), thick), mix(vec3(1.0, 0.99, 0.97), vec3(0.62, 0.68, 0.76), thick));
    cloud += tint * pow(side, 14.0) * mixed(0.55, 0.30, 0.35) * (1.0 - thick * 0.6); color = mix(color, cloud, cover * mixed(0.95, 0.5, 0.92));
  }
  return color;
}
vec3 sky(vec3 d) {
  vec3 color = air(d, 1.0) * (1.0 - rain * 0.35); float a = acos(clamp(dot(d, star), -1.0, 1.0));
  if (era < 0.5) {
    // The Moon, much closer than ours: it has just been made.
    float wide = 0.060; float in_ = smoothstep(wide, wide - pixel * 2.5, a);
    if (in_ > 0.0) { vec3 right = normalize(cross(star, vec3(0, 1, 0))); vec3 top = cross(right, star); vec2 q = vec2(dot(d, right), dot(d, top)) / wide; float z = sqrt(max(0.0, 1.0 - dot(q, q))); vec3 n = vec3(q, z); float seas = smoothstep(0.42, 0.62, fbm(n * 2.4 + 2.0)); float light = smoothstep(-0.1, 0.9, dot(n, normalize(vec3(0.55, 0.35, 0.75)))); vec3 face = mix(vec3(1.0, 0.95, 0.86), vec3(0.60, 0.56, 0.52), seas) * light * (0.8 + fbm3(n * 9.0) * 0.5) * 1.9; color = mix(color, face, in_ * smoothstep(0.5, 0.2, era) * (1.0 - smoothstep(0.15, 0.95, rain + fbm3(vec3(q * 1.6, time * 0.2)) * rain * 0.8))); }
  } else color += mixed(vec3(0.0), vec3(3.0, 1.7, 0.70), vec3(9.0, 8.0, 6.4)) * smoothstep(0.026, 0.020, a) * smoothstep(0.5, 0.9, era);
  float turn = atan(d.x, -d.z); float top = islands(turn);
  float land = smoothstep(top + pixel, top - pixel, d.y) * step(-0.02, d.y);
  if (land > 0.0) { vec3 rock = mixed(vec3(0.026, 0.028, 0.036), vec3(0.42, 0.185, 0.075), vec3(0.24, 0.32, 0.42)) * (0.85 + 0.3 * noise(vec3(turn * 60.0, d.y * 90.0, 1.0))); color = mix(color, mix(rock, air(vec3(d.x, 0.02, d.z), 0.0), mixed(0.10, 0.42, 0.40)), land); }
  // Its fires, still.
  vec2 vent = vec2(turn + 0.50, d.y - 0.104); float smoke = fbm3(vec3(vent * 14.0 - vec2(0.0, time * 0.35), 2.0)); float fire = exp(-dot(vent, vent) * 2600.0) * 1.5 + exp(-length(vent * vec2(1.5, 0.7)) * 20.0) * (1.0 - land) * (0.10 + smoke * 0.75) + exp(-pow((vent.x + (noise(vec3(d.y * 70.0, 1.0, 1.0)) - 0.5) * 0.02) * 210.0, 2.0)) * land * smoothstep(0.045, 0.11, d.y) * 0.8;
  return color + vec3(1.0, 0.30, 0.07) * fire * mixed(0.85, 0.30, 0.0);
}
float swell(vec2 p, float far) {
  float t = time * 0.55; float h = noise(vec3(p * 0.22 + vec2(t * 0.16, t * 0.05), t * 0.12)) * 1.15 + noise(vec3(p * 0.55 + vec2(-t * 0.18, t * 0.22), t * 0.25)) * 0.42;
  float rest = 1.0 - smoothstep(6.0, 60.0, far); if (rest > 0.0) h += rest * (noise(vec3(p * 1.7 + vec2(t * 0.6, -t * 0.2), t * 0.6)) * 0.12 + noise(vec3(p * 4.3 - vec2(t * 0.5, t * 0.9), t)) * 0.036 * detail);
  return h;
}
/** Mats of microbes, one over the other, for ages: they end up as cushions of stone. */
float dome(vec3 o, vec3 d, out vec3 n, out float layer) {
  float near = 1e5;
  for (int i = 0; i < 7; i++) {
    vec4 k = domes[i]; if (k.w <= 0.0) continue; vec3 q = vec3(1.0, 1.9, 1.0) / k.w; vec3 oo = (o - k.xyz) * q; vec3 dd = d * q; float a = dot(dd, dd); float b = dot(oo, dd); float h = b * b - a * (dot(oo, oo) - 1.0);
    if (h > 0.0) { float t = (-b - sqrt(h)) / a; if (t > 0.0 && t < near) { near = t; vec3 p = oo + dd * t; n = normalize(p * q); layer = p.y * 0.5 + float(i); } }
  }
  return near;
}
vec3 stone(vec3 p, vec3 n, float layer) { float bands = noise(vec3(layer * 26.0, p.xz * 2.0)); float grit = fbm(p * 19.0); n = normalize(n + (vec3(noise(p * 11.0), noise(p * 11.0 + 5.0), noise(p * 11.0 + 9.0)) - 0.5) * 0.7 + (vec3(noise(p * 37.0), noise(p * 37.0 + 5.0), noise(p * 37.0 + 9.0)) - 0.5) * 1.1); float light = max(0.0, dot(n, star)); vec3 base = mixed(vec3(0.0), vec3(0.26, 0.125, 0.060), vec3(0.23, 0.18, 0.12)) * (0.55 + bands * 0.6) * (0.5 + grit); return base * (light * 1.9 + 0.28 + 0.35 * max(0.0, n.y)) + mixed(vec3(0.0), vec3(0.9, 0.45, 0.16), vec3(0.8, 0.85, 0.9)) * pow(1.0 - abs(n.z), 5.0) * 0.12; }
void main() {
  vec3 d = ray(); vec3 color; float t = -eye.y / min(-1e-4, d.y); vec3 n; float layer; float rock = era > 0.5 ? dome(eye, d, n, layer) : 1e5;
  if (d.y > -0.0012) color = sky(d);
  else {
    vec3 p = eye + d * t; float e = max(0.012, t * pixel * 1.5); float h = swell(p.xz, t); vec3 up = normalize(vec3(h - swell(p.xz + vec2(e, 0.0), t), e / mixed(0.34, 0.13, 0.20), h - swell(p.xz + vec2(0.0, e), t)));
    up = normalize(mix(up, vec3(0, 1, 0), smoothstep(30.0, 400.0, t) * 0.72)); vec3 r = reflect(d, up); r.y = abs(r.y) + 0.004;
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(-d, up)), 5.0); vec3 deep = mixed(vec3(0.010, 0.016, 0.024), vec3(0.085, 0.145, 0.040), vec3(0.008, 0.075, 0.115)) * (0.8 + h * 0.35);
    vec3 over = air(normalize(r), 0.0); vec3 n2; float l2; if (era > 0.5 && t < 30.0 && dome(p, normalize(vec3(r.x, r.y, r.z)), n2, l2) < 40.0) over *= 0.35;
    color = mix(deep, over, fresnel);
    float glint = max(0.0, dot(normalize(r), star)); color += mixed(vec3(0.85, 0.92, 1.0), vec3(1.0, 0.60, 0.25), vec3(1.0, 0.95, 0.84)) * (pow(glint, 420.0) * mixed(3.2, 4.0, 7.0) * (1.0 - rain * 0.9) + pow(glint, 36.0) * mixed(0.12, 0.20, 0.16));
    color = mix(color, air(normalize(vec3(d.x, 0.012, d.z)), 0.0), smoothstep(25.0, 480.0, t) * 0.85);
  }
  if (rock < t || (d.y >= -0.0012 && rock < 1e4)) { vec3 p = eye + d * rock; if (p.y > -0.01) { vec3 s = stone(p, n, layer) * (0.45 + 0.55 * smoothstep(0.0, 0.10, p.y + (noise(p * 5.0) - 0.5) * 0.06)); color = mix(s, air(normalize(vec3(d.x, 0.012, d.z)), 0.0), smoothstep(8.0, 90.0, rock) * 0.6); } }
  if (rain > 0.0) {
    for (int i = 0; i < 3; i++) { float k = 1.0 + float(i) * 0.8; vec2 q = vec2(vAt.x * lens.x / lens.y * 26.0 * k + vAt.y * 2.2 * k, vAt.y * 3.2 * k + time * (7.4 - float(i))); vec2 cell = floor(q); float own = hash3(vec3(cell, float(i) + 1.0)); vec2 f = fract(q); color += vec3(0.42, 0.50, 0.62) * step(0.72, own) * smoothstep(0.10, 0.0, abs(f.x - 0.2 - own * 0.6)) * smoothstep(0.0, 0.5, f.y) * smoothstep(1.0, 0.6, f.y) * rain * 0.13 / k; }
  }
  gl_FragColor = vec4(color, 1.0);
}`

export class Shore extends Canvas {
  private readonly own: { era: { value: number }; rain: { value: number } }
  private readonly star = vec(0.2, 0.2, -1)

  constructor({ detail }: Quality) {
    const own = { era: { value: 0 }, rain: { value: 0 } }
    const star = vec(0.2, 0.2, -1)
    const domes = [[-2.4, 0, -4.4, 0.95], [-1.05, -0.05, -5.6, 0.62], [-3.7, -0.05, -7.4, 1.2], [1.75, -0.04, -4.9, 0.7], [2.9, 0, -6.6, 1.15], [0.35, -0.06, -8.2, 0.55], [4.6, -0.05, -10.5, 1.4]].map((dome) => new THREE.Vector4(...dome))
    super(SHORE, { ...own, star: { value: star }, domes: { value: domes }, detail: { value: detail < 1 ? 0 : 1 } }, detail < 1 ? 0.7 : 0.8)
    this.own = own
    this.star = star
  }

  /** `u` goes from 0 to 1 for the first ocean, and a little further while the next picture covers it. From 2 to 3, it is the oxygen. */
  override update(cue: Cue): void {
    const { u, way, aspect } = cue
    const isTall = aspect < 1
    if (u >= 2) {
      const [v, w] = [u - 2, way - 2]
      this.own.era.value = 1 + smoothstep(0.24, 0.86, v)
      this.own.rain.value = 0
      this.star.set(isTall ? 0.10 : 0.34, 0.20 + v * 0.05, -1).normalize()
      this.look(cue, vec(lerp(-0.25, 0.25, w), 0.95, lerp(0.6, -0.1, w)), vec(isTall ? 0 : 0.1, 1.05, -8), 46, 64)
    } else {
      this.own.era.value = 0
      this.own.rain.value = 1 - smoothstep(0.35, 0.85, u)
      this.star.set(isTall ? 0.06 : 0.30, 0.30, -1).normalize()
      this.look(cue, path(vec(0, 1.1, 0.4), vec(0, 1.7, -0.6), way), vec(0, isTall ? 1.9 : 2.0, -8), 46, 64)
    }
  }
}

const CELLS = 16
/** Seen from very near, in a drop of the sea. Nothing in there but a skin, and what it takes to make another one. */
const DROP = /* glsl */ `
uniform vec4 cells_[${CELLS}]; uniform float narrow; uniform float detail;
vec3 water(vec2 p) {
  float light = exp(-dot(p - vec2(0.75, 0.95), p - vec2(0.75, 0.95)) * 0.42); vec3 color = mix(vec3(0.004, 0.024, 0.040), vec3(0.030, 0.150, 0.165), light);
  return color * (0.75 + 0.5 * fbm3(vec3(p * 1.1 + time * 0.02, time * 0.03)));
}
/** Others, too far from the plane of sharpness to be more than a glow. */
vec3 crowd(vec2 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) { float k = 1.1 + float(i) * 0.9; vec2 q = p * k + vec2(time * 0.03, -time * 0.018) * (1.0 + float(i)) + float(i) * 7.3; vec2 cell = floor(q); vec3 own = hash33(vec3(cell, float(i))); vec2 to = fract(q) - 0.3 - own.xy * 0.4; float d = length(to); float wide = 0.10 + own.z * 0.12; sum += vec3(0.10, 0.36, 0.34) * (smoothstep(wide * 1.5, wide * 0.5, d) * 0.35 + smoothstep(wide * 0.55, 0.0, abs(d - wide)) * 0.45) * step(0.45, own.y) * 0.34 / k; }
  vec2 q = (p + (vec2(noise(vec3(p * 2.0, 1.0)), noise(vec3(p * 2.0, 5.0))) - 0.5) * 0.5) * 11.0 + vec2(time * 0.10, time * 0.05); vec3 own = hash33(vec3(floor(q), 9.0)); sum += vec3(0.45, 0.75, 0.68) * smoothstep(0.16, 0.0, length(fract(q) - 0.25 - own.xy * 0.5)) * step(0.70, own.z) * (0.05 + own.x * own.x * 0.26);
  return sum;
}
void main() {
  vec2 p = vAt * vec2(lens.x / lens.y, 1.0) * mix(1.0, 1.55, narrow); float sum = 1e-9; vec2 slope = vec2(0.0); float core = 0.0; vec2 middle = vec2(0.0); float size = 0.0;
  for (int i = 0; i < ${CELLS}; i++) {
    vec4 k = cells_[i]; vec2 to = p - k.xy; float q = dot(to, to) / (k.z * k.z); float f = k.w * exp(3.4 * (1.0 - q));
    sum += f; slope += f * to / (k.z * k.z); middle += f * to; size += f * k.z;
    core += k.w * exp(-dot(to, to) / (k.z * k.z * 0.13));
  }
  // 1 on the skin, 0 in the middle.
  float q = 1.0 - log(sum) / 3.4; slope = slope / sum; middle /= sum; size /= sum; vec2 to = middle / size;
  float wobble = (noise(vec3(p * 2.6, time * 0.35)) - 0.5) * 0.30 + (noise(vec3(p * 6.0, time * 0.5)) - 0.5) * 0.09; q += wobble;
  float edge = fwidth(q) * 1.5; float in_ = smoothstep(1.0 + edge, 1.0 - edge, q); float h = sqrt(max(0.0, 1.0 - q)); vec2 lean = slope * size;
  vec3 back = water(p) + crowd(p); vec3 color = back;
  if (in_ > 0.0) {
    // The water behind, bent like in a drop.
    vec2 bent = p - lean * (1.0 - h) * 0.55; vec3 inside = water(bent) * 1.25 + crowd(bent) * 0.8;
    float grit = fbm(vec3(to * 4.2 + p * 2.0, time * 0.10)); vec3 own = hash33(vec3(floor(to * 21.0), 3.0)); float seeds = smoothstep(0.30, 0.05, length(fract(to * 21.0) - 0.3 - own.xy * 0.4)) * step(0.72, own.z) * detail;
    vec3 body = inside + vec3(0.050, 0.200, 0.165) * (0.35 + grit * 0.95) * (0.35 + h * 0.65) + vec3(0.16, 0.38, 0.30) * seeds * h * (0.25 + own.x * 0.5);
    // A tangle of threads: what is copied each time.
    vec2 k = to * 3.6 + (vec2(noise(vec3(to * 3.0 + 4.0, time * 0.14)), noise(vec3(to * 3.0 + 14.0, time * 0.14))) - 0.5) * 3.2; float threads = pow(1.0 - abs(noise(vec3(k * 1.5, time * 0.10)) * 2.0 - 1.0), 5.0) + pow(1.0 - abs(noise(vec3(k * 2.9 + 7.0, 2.0)) * 2.0 - 1.0), 7.0) * 0.7;
    float held = smoothstep(0.10, 0.75, min(1.4, core)); body += vec3(1.0, 0.60, 0.24) * threads * held * 0.95 + vec3(0.42, 0.20, 0.07) * held * 0.35;
    float skin = smoothstep(0.55, 1.0, q); float lit = 0.5 + 0.5 * dot(normalize(lean + 1e-4), normalize(vec2(0.62, 0.78)));
    body += vec3(0.36, 0.95, 0.80) * pow(skin, 3.0) * (0.12 + 0.72 * lit * lit); body += vec3(0.8, 1.0, 0.95) * exp(-pow((q - 0.93) / 0.045, 2.0)) * (0.10 + 0.85 * pow(lit, 3.0));
    vec2 spot = lean - vec2(0.42, 0.50); body += vec3(0.85, 1.0, 0.96) * exp(-dot(spot, spot) * 26.0) * 0.55; color = mix(back, body, in_);
  }
  color += vec3(0.08, 0.34, 0.29) * exp(-max(0.0, q - 1.0) * 5.5) * (1.0 - in_) * 0.40;
  gl_FragColor = vec4(color, 1.0);
}`

/** When each division starts and ends, as shares of the chapter, and the way it goes. */
const SPLITS = [[0.22, 0.46, 0.35], [0.46, 0.64, 1.75], [0.63, 0.78, 0.9], [0.76, 0.90, 2.3]] as const

export class FirstCells extends Canvas {
  private readonly own: { cells: THREE.Vector4[]; narrow: { value: number } }

  constructor({ detail }: Quality) {
    const cells = Array.from({ length: CELLS }, () => new THREE.Vector4())
    const narrow = { value: 0 }
    super(DROP, { cells_: { value: cells }, narrow, detail: { value: detail < 1 ? 0 : 1 } }, 1)
    this.own = { cells, narrow }
  }

  override update(cue: Cue): void {
    const { u, way, time, aspect, isQuiet } = cue
    const isTall = aspect < 1
    this.look(cue, vec(0, 0, 0), vec(0, 0, -1), 42)
    this.own.narrow.value = Number(isTall)
    const zoom = lerp(1.12, 0.80, smoothstep(0.1, 1, way))
    this.own.cells.forEach((cell, i) => {
      let [x, y, weight, wide] = [isTall ? 0 : 0.16, isTall ? 0.18 : 0.06, 1, 0.50]
      SPLITS.forEach(([from, to, angle], level) => {
        const apart = smoothstep(from, to, u)
        const side = (i >> level) & 1 ? 1 : -1
        // Each pair goes its own way: nothing alive is that tidy.
        const turn = angle + (i % 2 ** level) * 1.31
        const far = wide * 0.98 * apart
        x += Math.cos(turn) * side * far
        y += Math.sin(turn) * side * far
        weight *= lerp(0.5, 1, smoothstep(0.15, 0.8, apart))
        wide *= lerp(1, 0.76, smoothstep(0, 0.7, apart))
      })
      const sway = isQuiet ? 0 : 0.012
      cell.set((x + Math.sin(time * 0.6 + i * 1.7) * sway) * zoom, (y + Math.cos(time * 0.5 + i * 2.3) * sway) * zoom, wide * zoom, weight)
    })
  }
}
