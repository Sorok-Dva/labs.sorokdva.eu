import * as THREE from "three"
import { createRandom } from "../../../shared/random.ts"
import { paint, type Vec } from "../kit.ts"

/** The two lamps that colour everything. */
export const LAMPS = { amber: [-5.54, 3.32, -9.14], green: [5.97, 3.41, -7.86] } satisfies Record<string, Vec>
/** Where lightning comes from: high, behind the stage. */
const BOLT: Vec = [-1, 7, -9]

const v3 = (values: readonly number[]): string => `vec3(${values.map((value) => value.toFixed(3)).join(", ")})`

export interface Uniforms {
  [name: string]: THREE.IUniform
  uTime: THREE.IUniform<number>
  uShow: THREE.IUniform<number>
  uFlash: THREE.IUniform<number>
  uRed: THREE.IUniform<number>
  /** 1 when the lens is close to his face: the lamp behind takes over. */
  uTight: THREE.IUniform<number>
  /** How much of the crowd can be seen: the crane shows more of it. */
  uCrowd: THREE.IUniform<number>
  /** How much of a storm there is, and how bright the lightning is. */
  uStorm: THREE.IUniform<number>
  uBolt: THREE.IUniform<number>
  /** The lamp that is only for him, and where he stands. */
  uKey: THREE.IUniform<THREE.Vector3>
  uHim: THREE.IUniform<THREE.Vector3>
  /** What this lamp sees of him, and how to find a point in it. */
  uShade: THREE.IUniform<THREE.Texture | null>
  uShadeView: THREE.IUniform<THREE.Matrix4>
  uStrokes: THREE.IUniform<THREE.Texture | null>
}

export const createUniforms = (): Uniforms => ({
  uTime: { value: 0 }, uShow: { value: 0 }, uFlash: { value: 0 }, uRed: { value: 0 }, uTight: { value: 0 }, uCrowd: { value: 1 }, uStorm: { value: 0 }, uBolt: { value: 0 },
  uKey: { value: new THREE.Vector3(-2, 3.6, 1.4) }, uHim: { value: new THREE.Vector3(0, 1.2, -0.7) }, uShade: { value: null }, uShadeView: { value: new THREE.Matrix4() }, uStrokes: { value: null },
})

/** Strokes of a flat brush, that go on from one side of the sheet to the other. */
export function createStrokes(): THREE.CanvasTexture {
  const size = 512
  const texture = paint(size, size, (context) => {
    const random = createRandom(9)
    context.fillStyle = "#808080"
    context.fillRect(0, 0, size, size)
    for (let i = 0; i < 1500; i++) {
      const [x, y, long, wide, turn, tone] = [random() * size, random() * size, 26 + random() * 74, 7 + random() * 16, -0.9 + (random() - 0.5) * 1.3, random() < 0.5 ? 0 : 255]
      const hairs = Math.ceil(wide / 1.7)
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
        if (x + dx < -110 || x + dx > size + 110 || y + dy < -110 || y + dy > size + 110) continue
        context.save()
        context.translate(x + dx, y + dy)
        context.rotate(turn)
        for (let hair = 0; hair < hairs; hair++) {
          const own = Math.sin(i * 12.9 + hair * 78.2) * 43758.5
          const part = own - Math.floor(own)
          context.fillStyle = `rgba(${tone}, ${tone}, ${tone}, ${0.05 + part * 0.11})`
          context.fillRect(-long / 2 + part * 9, (hair - hairs / 2) * 1.7, long - ((part * 7) % 1) * 22, 1.8)
        }
        context.restore()
      }
    }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.NoColorSpace
  texture.anisotropy = 4
  return texture
}

export const NOISE = `
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft21(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y); }
float smoke(vec2 p) { return soft21(p) * 0.55 + soft21(p * 2.1 + 7.0) * 0.3 + soft21(p * 4.3 + 3.0) * 0.15; }`

/** For what is only light: it has no outline, and is nowhere. */
export const WEIGHTLESS = "layout(location = 1) out highp vec4 inkAndDepth;"

/** The air of the room: smoke that glows around the lamps, orange on one side and green on the other. A storm turns it blue. */
export const AIR = `
uniform float uTime, uShow, uFlash, uRed, uTight, uCrowd, uStorm, uBolt;
${WEIGHTLESS}
const vec3 AMBER_AT = ${v3(LAMPS.amber)}, GREEN_AT = ${v3(LAMPS.green)}, BOLT_AT = ${v3(BOLT)}, COLD = vec3(0.62, 0.78, 1.25);
vec3 amber() { return mix(vec3(1.0, 0.36, 0.055), vec3(0.42, 0.3, 0.42), uStorm * 0.62); }
vec3 green() { return mix(vec3(0.02, 0.72, 0.5), vec3(0.04, 0.4, 0.82), uStorm * 0.62); }
/** How much light a ray gathers near a lamp, up to a distance. */
float gathered(vec3 from, vec3 way, float reach, vec3 lamp, float width) {
  vec3 q = from - lamp; float b = dot(way, q), c = dot(q, q) + width, s = 1.0 / sqrt(max(1e-4, c - b * b));
  return s * (atan((reach + b) * s) - atan(b * s));
}
vec3 air(vec3 from, vec3 at) {
  vec3 way = at - from; float reach = length(way); way /= reach; vec3 warm = amber(), cold = green();
  float drift = 0.8 + 0.2 * sin(at.x * 0.7 + uTime * 0.21) * sin(at.y * 1.1 - uTime * 0.13 + at.z * 0.4);
  vec3 glow = warm * gathered(from, way, reach, AMBER_AT, 0.35) * 0.36 + cold * gathered(from, way, reach, GREEN_AT, 0.35) * 0.22;
  glow += warm * gathered(from, way, reach, AMBER_AT, 3.0) * 0.13 + cold * gathered(from, way, reach, GREEN_AT, 3.0) * 0.12;
  glow += vec3(0.9, 0.95, 1.0) * uFlash * 0.05 * reach * smoothstep(2.0, 9.0, reach);
  glow += vec3(1.0, 0.07, 0.02) * uRed * 0.012 * reach * smoothstep(1.5, 5.0, at.y) * smoothstep(3.0, 9.0, reach);
  // Steam rises from the people when they are wet, and lightning fills everything that is behind them.
  float steam = uStorm * smoothstep(3.4, 1.9, at.y) * smoothstep(2.4, 7.0, reach) * (0.6 + 0.4 * sin(at.x * 1.3 + uTime * 0.5) * sin(at.x * 0.6 - uTime * 0.31 + at.y * 2.0));
  glow += vec3(0.1, 0.14, 0.22) * steam * 0.55 + COLD * uBolt * (gathered(from, way, reach, BOLT_AT, 5.0) * 0.9 + 0.05 * smoothstep(3.0, 9.0, reach));
  return glow * drift * 0.3 * (0.12 + 0.88 * smoothstep(6.2, 2.2, at.y));
}
vec3 through(vec3 color, vec3 from, vec3 at) { return color * exp(-0.045 * max(0.0, distance(from, at) - 1.5)) + air(from, at); }
/** Leaves, next to the picture, the colour of the line that goes around things and how far they are. */
void leave(vec3 line, vec3 at) { inkAndDepth = vec4(max(line, 0.0) * uShow, -(viewMatrix * vec4(at, 1.0)).z); }`

/**
 * Light is cut into shapes, as with a brush: lit, turning, in the shade. One hard lamp for him, that throws shadows; the two
 * lamps of the hall, that only catch the edges; and lightning, when there is some.
 */
export const LIGHT = `
uniform vec3 uKey, uHim; uniform sampler2D uShade, uStrokes; uniform mat4 uShadeView;
/** Strokes that stay on what is painted. From -1 to 1. */
float strokesAt(vec3 rest, vec3 n, float scale) {
  #ifdef FAR
  return texture2D(uStrokes, (abs(n.x) > abs(n.z) ? rest.zy : rest.xy) * scale).r * 2.0 - 1.0;
  #else
  vec3 w = abs(n); w *= w * w; w /= w.x + w.y + w.z + 1e-4;
  return (texture2D(uStrokes, rest.xy * scale).r * w.z + texture2D(uStrokes, rest.zy * scale + 0.37).r * w.x + texture2D(uStrokes, rest.xz * scale + 0.71).r * w.y) * 2.0 - 1.0;
  #endif
}
/** Whether something stands between a point and his lamp. */
float freeAt(vec3 at, float wobble) {
  #ifdef FAR
  return 1.0;
  #else
  vec3 p = (uShadeView * vec4(at, 1.0)).xyz * 0.5 + 0.5; if (max(abs(p.x - 0.5), abs(p.y - 0.5)) > 0.495) return 1.0;
  float seen = 0.0; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) seen += step(p.z - 0.0025, texture2D(uShade, p.xy + vec2(x, y) * 0.0021 + wobble * vec2(0.0022, -0.0016)).r);
  return smoothstep(0.28, 0.62, seen / 9.0);
  #endif
}
struct Light { float key, turning, high, pool; vec3 rim, line, fill; };
Light lightAt(vec3 n, vec3 view, vec3 at, float stroke, float shade, float isHero) {
  Light l; vec3 to = normalize(uKey - at), axis = normalize(uHim - uKey), off = at - uKey; off -= axis * dot(off, axis);
  float r = length(off); l.pool = max(smoothstep(1.2, 0.6, r), 0.17 * smoothstep(2.4, 0.9, r)) * mix(1.0, 0.16, uBolt) * mix(1.0, 0.72, uStorm);
  float faces = dot(n, to) + stroke * 0.13, free = freeAt(at + n * 0.006, stroke);
  l.key = smoothstep(0.13, 0.19, faces) * free * shade; l.turning = smoothstep(-0.16, -0.06, faces) * mix(0.55, 1.0, free) * shade; l.high = smoothstep(0.8, 0.86, faces) * free * shade;
  float edge = 1.0 - max(0.0, dot(n, view)); l.rim = l.line = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec3 lamp = (i == 0 ? AMBER_AT : GREEN_AT) - at; float far = dot(lamp, lamp); lamp /= sqrt(far); vec3 tint = i == 0 ? amber() : green();
    float side = dot(n, lamp), power = (i == 0 ? 74.0 : 66.0) / (9.0 + far) * (i == 0 ? 1.0 + uTight * 0.7 : 1.0);
    l.rim += tint * power * smoothstep(0.0, 0.07, side * 0.62 + edge * 0.7 - 0.66 + 0.12 * (1.0 - isHero) + stroke * 0.09) * shade; l.line += tint * power * smoothstep(-0.25, 0.7, side) * (0.25 + 0.75 * shade);
  }
  float back = dot(n, normalize(BOLT_AT - at));
  l.rim += COLD * uBolt * 9.0 * smoothstep(0.0, 0.05, back * 0.5 + edge * 0.8 - 0.72) * (0.3 + 0.7 * shade); l.line += COLD * uBolt * 7.0 * mix(1.0, 0.45, smoothstep(4.0, 9.0, distance(cameraPosition, at)));
  float side = smoothstep(-3.0, 3.2, at.x + at.z * 0.12);
  l.fill = mix(amber() * vec3(0.05, 0.07, 0.2), green() * vec3(0.5, 0.06, 0.1), side) * (0.7 + 0.3 * n.y) + vec3(0.012, 0.014, 0.03) + isHero * vec3(0.022, 0.026, 0.05);
  // Those of the first rows are seen for an instant, as cold as statues.
  l.fill += COLD * uBolt * mix(0.26, 0.1, isHero) * smoothstep(-0.05, 0.05, dot(n, normalize(vec3(0.75, 0.4, 0.45))) - 0.45 + stroke * 0.12) * smoothstep(2.6, 1.2, length(at.xz - uHim.xz));
  l.fill += vec3(0.85, 0.92, 1.0) * uFlash * 0.3 + vec3(1.0, 0.09, 0.03) * uRed * 0.05 * max(0.0, 0.45 + n.y * 0.5 - n.z * 0.25) * uCrowd; l.fill *= shade;
  return l;
}
const vec3 KEY = vec3(1.0, 0.8, 0.57) * 1.5;
/** Three tones and an edge. The colour where the light turns is the one that gives life. */
vec3 paintedWith(Light l, vec3 base, vec3 turned) {
  vec3 color = base * l.fill * 1.6 + turned * l.turning * l.pool * 0.62; color = mix(color, base * KEY, l.key * l.pool); color += base * KEY * 0.34 * l.high * l.pool;
  return color + l.rim * (0.05 + base * 0.75);
}`
