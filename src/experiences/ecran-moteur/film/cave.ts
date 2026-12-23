import * as THREE from "three"
import { lerp, smoothstep } from "../../../shared/math.ts"
import type { Quality } from "../world/things/thing.ts"
import { Canvas, type Cue, path, vec } from "./optics.ts"

/** Hands left there before this one: where, which way up, how large (negative for a left hand), and how red they still are. */
const OTHERS = [[-1.08, 0.34, 0.30, 0.52, 0.9], [-0.60, 0.66, -0.22, -0.48, 0.7], [-1.38, -0.16, 0.55, -0.46, 0.7], [0.62, 0.70, 0.10, 0.46, 0.6], [1.08, 0.46, -0.42, -0.50, 0.85], [1.02, -0.24, -0.10, 0.52, 0.65], [1.46, -0.02, 0.35, -0.45, 0.6], [-1.66, 0.52, -0.25, 0.46, 0.55]] as const

/** A cave, a fire, and a hand on the wall. The colour is blown around it: what stays is the place where it was. */
const WALL = /* glsl */ `
uniform float fire; uniform float blown; uniform float held; uniform vec2 mine; uniform float detail; uniform vec2 heart;
#define MINE 0.86
float rod(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 pa = p - a; vec2 ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - mix(ra, rb, h); }
float melt(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
/** A right hand seen from the back, one unit long. */
float hand(vec2 p, float arm) {
  vec2 q = abs(p - vec2(0.0, -0.03)) - vec2(0.095, 0.120); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.085;
  d = melt(d, rod(p, vec2(-0.120, 0.10), vec2(-0.232, 0.43), 0.058, 0.042), 0.030); d = melt(d, rod(p, vec2(-0.044, 0.13), vec2(-0.075, 0.515), 0.060, 0.043), 0.020); d = melt(d, rod(p, vec2(0.042, 0.12), vec2(0.080, 0.475), 0.058, 0.041), 0.020); d = melt(d, rod(p, vec2(0.122, 0.08), vec2(0.218, 0.345), 0.052, 0.036), 0.024);
  float thumb = melt(rod(p, vec2(-0.090, -0.12), vec2(-0.235, 0.000), 0.066, 0.050), rod(p, vec2(-0.235, 0.000), vec2(-0.330, 0.145), 0.049, 0.036), 0.020); d = melt(d, thumb, 0.060);
  if (arm > 0.5) d = melt(d, rod(p, vec2(0.010, -0.18), vec2(0.060, -0.52), 0.096, 0.100), 0.050);
  if (arm > 1.5) d = min(d, rod(p, vec2(0.060, -0.52), vec2(0.42, -2.2), 0.108, 0.200));
  return d;
}
vec2 spin(vec2 p, float a) { float c = cos(a); float s = sin(a); return vec2(c * p.x + s * p.y, c * p.y - s * p.x); }
float rock(vec2 p) { float wide = (noise(vec3(p * 0.9, 3.0)) * 0.55 + noise(vec3(p * vec2(1.6, 2.6), 7.0)) * 0.26) * mix(0.42, 1.0, smoothstep(0.35, 1.25, length(p - mine))); float fine = fbm(vec3(p * 4.6, 1.0)) * 0.105 + (detail > 0.5 ? noise(vec3(p * 38.0, 2.0)) * 0.0075 : 0.0); return wide + fine; }
/** Where the rock has split, once. */
float crack(vec2 p) { return smoothstep(0.013, 0.002, abs(noise(vec3(p * vec2(1.3, 2.0) + fbm3(vec3(p * 3.0, 4.0)) * 0.6, 23.0)) - 0.5)) * smoothstep(0.35, 0.70, noise(vec3(p * 1.9, 31.0))); }
/** Colour blown from the mouth: dense around the hand, in droplets further away. */
float spray(vec2 p, float d, float wide, float seed) { float mist = exp(-max(0.0, d) / wide); float drops = noise(vec3(p * 70.0, seed)) * 0.6 + noise(vec3(p * 150.0, seed)) * 0.4; float cloud = fbm3(vec3(p * 5.0, seed)) * 1.5; return smoothstep(0.28, 0.75, mist * (0.55 + cloud * 0.6) + (drops - 0.5) * 0.62 * smoothstep(0.02, 0.6, mist)) * smoothstep(-0.006, 0.010, d + (drops - 0.5) * 0.014); }
void main() {
  vec3 d = ray(); float t = -eye.z / d.z; vec2 p = eye.xy + d.xy * t; float e = 0.006;
  float h = rock(p); vec3 n = normalize(vec3((h - rock(p + vec2(e, 0.0))) / e, (h - rock(p + vec2(0.0, e))) / e, 1.35));
  vec3 base = mix(vec3(0.42, 0.29, 0.185), vec3(0.60, 0.47, 0.33), smoothstep(0.25, 0.75, fbm(vec3(p * 1.7, 5.0)))); base *= 0.72 + 0.5 * noise(vec3(p * 13.0, 8.0)); base = mix(base, vec3(0.80, 0.74, 0.62), smoothstep(0.60, 0.80, fbm3(vec3(p * vec2(4.0, 1.3), 9.0))) * 0.45);
  base *= 1.0 - crack(p) * 0.72;
  // Those who came before.
  float old = 0.0; ${OTHERS.map(([x, y, turn, size, red], i) => `{ vec2 q = spin(p - vec2(${x.toFixed(3)}, ${y.toFixed(3)}), ${turn.toFixed(3)}) / ${Math.abs(size).toFixed(3)}; ${size < 0 ? "q.x = -q.x; " : ""}if (dot(q, q) < 1.5) old = max(old, spray(p, hand(q, 2.0) * ${Math.abs(size).toFixed(3)}, 0.13, ${i + 2}.0) * smoothstep(-0.72, -0.30, q.y) * ${red.toFixed(2)}); }`).join(" ")}
  float worn = 0.55 + 0.45 * smoothstep(0.30, 0.62, fbm3(vec3(p * 6.0, 12.0))); base = mix(base, vec3(0.27, 0.080, 0.034), min(1.0, old * worn * 1.25));
  vec2 q = spin(p - mine, -0.13) / MINE; float my = hand(q, 2.0) * MINE; base = mix(base, vec3(0.31, 0.066, 0.022), spray(p, my, 0.24, 1.0) * smoothstep(-0.80, -0.28, q.y + (noise(vec3(p * 9.0, 2.0)) - 0.5) * 0.2) * smoothstep(0.0, 0.25, blown - length(p - mine - vec2(0.05, 0.05)) * 0.42) * 0.97);
  // The fire is low, on the left. It breathes, it does not blink.
  float breath = 0.90 + 0.20 * (noise(vec3(time * 1.7, 1.0, 1.0)) - 0.5) + 0.10 * (noise(vec3(time * 4.1, 5.0, 1.0)) - 0.5); vec3 lamp = vec3(heart + vec2(noise(vec3(time * 1.3, 2.0, 1.0)) - 0.5, 0.16) * 0.14, 0.78); vec3 to = lamp - vec3(p, h * 0.25); float far = length(to); to /= far;
  float light = max(0.0, dot(n, to)) / (0.62 + far * far * 0.95) * 1.45; vec3 warm = mix(vec3(1.0, 0.34, 0.085), vec3(1.0, 0.60, 0.27), smoothstep(0.05, 0.8, light));
  // The arm between the fire and the wall takes some of it away.
  vec2 shade = spin(p - mine + vec2(-0.055, -0.045) * held, -0.13) / MINE; float kept = smoothstep(-0.05, 0.10, hand(shade, 2.0)) * 0.88 + 0.12; kept = mix(1.0, kept, smoothstep(0.0, 0.5, held));
  vec3 color = base * warm * light * fire * breath * kept * 1.55 + base * vec3(0.012, 0.016, 0.028) * (0.25 + fire * 0.75);
  // The hand itself, lit from the side.
  if (held > 0.0) {
    vec2 at = spin(p - mine - vec2(0.75, -1.25) * (1.0 - held), -0.13) / MINE; float s = hand(at, 2.0); float in_ = smoothstep(0.004, -0.004, s);
    if (in_ > 0.0) { float k = 0.040; vec2 slope = vec2(hand(at + vec2(k, 0.0), 2.0) - hand(at - vec2(k, 0.0), 2.0), hand(at + vec2(0.0, k), 2.0) - hand(at - vec2(0.0, k), 2.0)) / (2.0 * k); slope = spin(slope, 0.13); float round_ = smoothstep(-0.085, 0.004, s); vec3 m = normalize(vec3(slope * (0.25 + round_ * round_ * 1.3), 0.75 * (1.0 - round_ * round_) + 0.05)); m = normalize(m + (vec3(fbm3(vec3(at * 13.0, 1.0)), fbm3(vec3(at * 13.0, 5.0)), 0.45) - 0.45) * 0.30);
      vec3 side = normalize(vec3(lamp.xy - p, 0.16)); float glow = pow(max(0.0, dot(m, side)), 1.25); vec3 skin = vec3(0.235, 0.115, 0.066) * (0.75 + 0.5 * fbm3(vec3(at * 7.0, 3.0))); skin = mix(skin, vec3(0.27, 0.080, 0.034), smoothstep(-0.075, 0.0, s + (noise(vec3(at * 40.0, 2.0)) - 0.5) * 0.04) * smoothstep(0.1, 0.8, blown) * 0.62 * smoothstep(-0.50, -0.20, at.y));
      vec3 body = skin * warm * (glow * 2.7 + 0.08) / (0.55 + far * far * 0.7) * fire * breath * 1.5; color = mix(color, body, in_); }
  }
  // Ochre in the air while it is blown.
  float air = smoothstep(0.02, 0.35, blown) * smoothstep(1.35, 0.7, blown); vec2 c = p - mine - vec2(0.02, 0.06); color += vec3(0.50, 0.150, 0.050) * exp(-dot(c, c) * 3.4) * fbm3(vec3(p * 3.6 - vec2(0.0, time * 0.2), time * 0.5)) * air * 0.24 * fire;
  // The fire.
  vec2 f = p - heart + vec2(0.0, 0.10); float high = max(0.0, f.y); f.x += (fbm3(vec3(p * vec2(2.6, 1.8) - vec2(0.0, time * 1.25), time * 0.3)) - 0.45) * 0.55 * smoothstep(0.0, 0.5, high); float lick = fbm(vec3(f.x * 7.5, f.y * 3.1 - time * 1.75, time * 0.35));
  float flame = (1.0 - high * 1.55 - abs(f.x) * (3.6 + high * 3.4) - max(0.0, -f.y) * 6.0 + (lick - 0.50) * 2.3 * smoothstep(-0.05, 0.30, high)) * smoothstep(0.0, 0.5, fire);
  vec3 burn = vec3(1.0, 0.20, 0.030) * smoothstep(0.02, 0.38, flame) + vec3(0.75, 0.42, 0.090) * smoothstep(0.22, 0.78, flame) + vec3(0.30, 0.36, 0.23) * smoothstep(0.62, 1.15, flame); color = mix(color, burn * 1.15, smoothstep(0.02, 0.40, flame) * 0.88) + vec3(1.0, 0.34, 0.07) * exp(-length(p - heart - vec2(0.0, 0.10)) * 3.0) * 0.16 * fire * breath;
  // Sparks: the first ones struck, then those the fire lets go.
  for (int i = 0; i < 26; i++) { vec3 own = hash33(vec3(float(i), 3.0, 1.0)); float life = fract(time * (0.24 + own.x * 0.26) + own.y); vec2 where = heart + vec2((own.z - 0.5) * 0.30 + sin(life * 6.0 + own.y * 20.0) * 0.07 * life, life * (0.55 + own.x * 0.95)); float size = 0.0035 + own.y * 0.004; float dot_ = length(p - where); color += vec3(1.0, 0.46, 0.13) * (size * size / (dot_ * dot_ + size * size * 0.35)) * sin(life * 3.14159) * 0.55 * smoothstep(0.02, 0.35, fire); }
  gl_FragColor = vec4(color, 1.0);
}`

export class Cave extends Canvas {
  private readonly own: { fire: { value: number }; blown: { value: number }; held: { value: number }; mine: { value: THREE.Vector2 }; heart: { value: THREE.Vector2 } }

  constructor({ detail }: Quality) {
    const own = { fire: { value: 0 }, blown: { value: 0 }, held: { value: 0 }, mine: { value: new THREE.Vector2(0.10, 0.02) }, heart: { value: new THREE.Vector2(-0.78, -0.80) } }
    super(WALL, { ...own, detail: { value: detail < 1 ? 0 : 1 } }, detail < 1 ? 0.75 : 0.85)
    this.own = own
  }

  override update(cue: Cue): void {
    const { u, way, aspect } = cue
    const isTall = aspect < 1
    const x = isTall ? -0.02 : 0
    this.look(cue, path(vec(x - 0.12, -0.06, 2.75), vec(x + 0.07, 0.06, 2.35), way), vec(x + (isTall ? 0 : 0.02), isTall ? -0.10 : 0, 0), 42, 60)
    const { fire, blown, held, mine, heart } = this.own
    mine.value.set(isTall ? 0.08 : 0.14, isTall ? 0.10 : -0.02)
    heart.value.set(isTall ? -0.36 : -0.80, isTall ? -1.12 : -0.93)
    fire.value = lerp(0.0, 1, smoothstep(0.02, 0.30, u) ** 1.6)
    held.value = smoothstep(0.30, 0.44, u) * (1 - smoothstep(0.80, 0.97, u))
    blown.value = smoothstep(0.46, 0.80, u) * 1.4
  }
}
