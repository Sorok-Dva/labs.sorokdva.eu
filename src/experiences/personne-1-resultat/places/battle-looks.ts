import * as THREE from "three"
import { createRandom } from "../../../shared/random.ts"
import { paint, type Vec } from "../kit.ts"
import { CLOTH } from "./battle-cloth.ts"
import { AIR, LIGHT, NOISE, type Uniforms } from "./battle-light.ts"

export { LAMPS } from "./battle-light.ts"

/** What is printed on the clothes, one square each. All of it invented: scribbles, never a brand. */
export const PRINTS = ["plain", "scrawl", "lines", "word", "crest", "stripes", "open", "chain"] as const
export type Print = (typeof PRINTS)[number]

function createPrints(): THREE.CanvasTexture {
  const [size, count] = [512, PRINTS.length]
  const texture = paint(size * count, size, (context) => {
    context.clearRect(0, 0, size * count, size)
    const draw = (print: Print, make: (random: () => number) => void): void => {
      context.save()
      context.translate(PRINTS.indexOf(print) * size, 0)
      context.beginPath()
      context.rect(0, 0, size, size)
      context.clip()
      make(createRandom(PRINTS.indexOf(print) + 77))
      context.restore()
    }
    const ink = "#08080a"
    draw("scrawl", (random) => {
      // "Freedom", which is also the name of the cup, painted in haste above a dark silhouette
      context.strokeStyle = context.fillStyle = ink
      context.lineCap = context.lineJoin = "round"
      context.lineWidth = 12
      const o: [number, number][] = [[27, 96], [8, 122], [9, 166], [27, 188], [44, 160], [42, 116], [24, 97]]
      const word: [number, number][][][] = [
        [[[44, 110], [26, 94], [8, 120], [7, 162], [24, 188], [47, 172]]],
        [[[10, 190], [13, 92], [39, 104], [32, 134], [14, 139], [44, 158], [36, 186], [10, 189]]],
        [o],
        [[[45, 92], [13, 96], [10, 188], [38, 185], [45, 158], [31, 139], [12, 143]]],
        [o],
        [[[1, 206], [4, 182], [47, 180], [49, 206]], [[11, 180], [25, 92], [38, 180]]],
        [[[3, 190], [25, 90], [46, 192]], [[11, 160], [40, 154]]],
      ]
      const letters = word.flatMap((strokes, i) => strokes.map((stroke) => stroke.map(([x, y]): [number, number] => [62 + i * 57 + x, y])))
      letters.push([[60, 218], [250, 206], [456, 214]])
      for (const stroke of letters) {
        context.beginPath()
        stroke.forEach(([x, y], i) => context[i ? "lineTo" : "moveTo"](x + (random() - 0.5) * 5, y + (random() - 0.5) * 5))
        context.stroke()
      }
      // Somebody, in ink: hair, shoulders, and the half of a face that catches the light
      context.beginPath()
      context.ellipse(260, 306, 50, 62, 0, 0, Math.PI * 2)
      context.fill()
      context.beginPath()
      context.moveTo(150, 480)
      context.bezierCurveTo(156, 400, 196, 384, 236, 372)
      context.lineTo(288, 372)
      context.bezierCurveTo(330, 384, 366, 402, 372, 480)
      context.fill()
      context.globalCompositeOperation = "destination-out"
      context.beginPath()
      context.moveTo(262, 276)
      context.bezierCurveTo(296, 268, 304, 300, 296, 334)
      context.bezierCurveTo(286, 362, 262, 366, 256, 356)
      context.lineTo(268, 330)
      context.lineTo(256, 318)
      context.fill()
      for (let i = 0; i < 60; i++) context.fillRect(150 + random() * 220, 250 + random() * 230, 2 + random() * 16, 1 + random() * 3)
      context.globalCompositeOperation = "source-over"
      context.fillRect(270, 298, 22, 6)
      context.fillRect(266, 340, 20, 4)
    })
    draw("lines", (random) => {
      context.fillStyle = ink
      context.lineWidth = 7
      context.strokeStyle = ink
      context.beginPath()
      context.ellipse(256, 98, 66, 32, 0, 0, Math.PI * 2)
      context.stroke()
      context.fillRect(212, 84, 88, 26)
      const block = (y: number, height: number, width: number, words: number): void => {
        for (let i = 0; i < words; i++) context.fillRect(256 - width / 2 + (i * width) / words, y, (width / words) * (0.66 + random() * 0.22), height)
      }
      block(162, 22, 186, 5)
      block(190, 22, 170, 4)
      block(246, 9, 150, 11)
      block(284, 32, 150, 5)
      block(350, 26, 210, 7)
      for (let i = 0; i < 5; i++) block(392 + i * 13, 6, 120 - i * 8, 9)
    })
    draw("word", (random) => {
      context.fillStyle = "#b9bfc6"
      context.font = "900 118px 'Arial Black', Arial, sans-serif"
      context.textAlign = "center"
      context.fillText("РАУНД", 256, 214, 380)
      context.font = "700 26px Arial, sans-serif"
      context.fillText("третий  ·  146", 256, 258, 300)
      context.globalCompositeOperation = "destination-out"
      for (let i = 0; i < 420; i++) context.fillRect(60 + random() * 400, 110 + random() * 160, 1 + random() * 9, 1 + random() * 3)
    })
    draw("crest", () => {
      context.strokeStyle = "#b3352f"
      context.lineWidth = 7
      for (let i = 0; i < 3; i++) {
        context.beginPath()
        context.arc(338, 150, 9 + i * 10, -2.2, 0.9)
        context.stroke()
      }
    })
    draw("chain", () => {
      context.strokeStyle = "#c9ced6"
      context.lineWidth = 4
      for (const deep of [150, 214]) {
        context.beginPath()
        context.moveTo(186, 0)
        context.quadraticCurveTo(256, deep * 1.75, 326, 0)
        context.stroke()
      }
    })
  })
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping
  texture.anisotropy = 8
  return texture
}

export interface PeopleOptions {
  uniforms: Uniforms
  poses: THREE.DataTexture
  prints: THREE.Texture
  /** Where the eyes are at rest, and how tall the model is. */
  eye: Vec
  top: number
  /** Half the width of the mouth, and how high it is. */
  mouth: [wide: number, height: number]
  /** The faces he makes: two texels of a texture for each point and each of them. */
  morphs?: { texture: THREE.DataTexture; count: number }
  /** Where his arms and his chest are, for the shirt to follow them, and how much he shouts and breathes. */
  limbs?: { uVoice: { value: number }; uBreath: { value: number }; uLimbs: { value: THREE.Vector3[] }; uTrunk: { value: THREE.Vector3[] } }
}

/** Texels a pose takes in the texture: the bones, then what the face does. */
export const FACE_TEXELS = 3

/** Creases of the clothes: they start from the armpits, hang from the chest, and pile up at the waist. */
const FOLDS = `
float ridge(float t) { float r = 1.0 - abs(2.0 * fract(t) - 1.0); return r * r * (3.0 - 2.0 * r); }
float foldsAt(vec3 rest, float seed) {
  vec2 p = vec2(abs(rest.x), rest.y) / uTop, q = p - vec2(0.105, 0.752); float side = rest.x > 0.0 ? 3.1 : 0.0, front = rest.z > 0.0 ? 7.3 : 0.0, far = length(q);
  float both = seed * 9.0 + front, own = both + side, middle = smoothstep(0.0, 0.03, p.x);
  // Four or five long ones go down and across from the armpit, never all around it.
  float angle = atan(q.y, q.x), spread = smoothstep(0.35, -0.5, angle) * smoothstep(-2.9, -2.1, angle) + 0.45 * smoothstep(0.9, 1.5, angle) * smoothstep(3.1, 2.3, angle);
  float pit = ridge(angle * 1.35 + 0.9 * soft21(q * 19.0 + own) + own) * smoothstep(0.34, 0.02, far * (0.8 + 0.7 * soft21(vec2(angle * 2.6, own)))) * smoothstep(0.0, 0.05, far) * middle * spread * 1.35;
  float hang = ridge(rest.x / uTop * 13.0 + 1.9 * soft21(vec2(rest.x / uTop * 8.0, p.y * 6.0) + both)) * smoothstep(0.69, 0.54, p.y) * smoothstep(0.35, 0.65, soft21(vec2(rest.x / uTop * 11.0, p.y * 4.0) + both + 5.0));
  float pile = ridge(p.y * 17.0 + 2.6 * soft21(vec2(rest.x / uTop * 11.0, p.y * 7.0) + seed * 5.0 + front) + rest.x / uTop * 6.0) * smoothstep(0.7, 0.62, p.y) * smoothstep(0.46, 0.55, p.y) * smoothstep(0.4, 0.7, soft21(vec2(rest.x / uTop * 9.0, p.y * 8.0) + both));
  return pit + hang * 0.8 + pile * 0.7;
}
vec3 pressed(vec3 n, vec3 at, float h) {
  vec3 dx = dFdx(at), dy = dFdy(at), a = cross(dy, n), b = cross(n, dx); float det = dot(dx, a);
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * a + dFdy(h) * b));
}`

const vertexShader = (bones: number): string => `precision highp sampler2D;
attribute vec4 aPaint, aBone, aWeight, aPlace, aWho; attribute vec3 aOpen, aSkin, aHair, aTop, aLegs;
uniform sampler2D uPoses;
varying vec3 vRest, vRestN, vN, vW, vSkin, vHair, vTop, vLegs; varying vec4 vPaint; varying vec4 vFace; flat varying float vPart; flat varying vec4 vWho; varying float vShade; flat varying vec3 vMood;
uniform vec3 uEye; uniform vec2 uMouth;
#ifdef MORPHS
attribute float aMorph; uniform sampler2D uMorphs;
#endif
#ifdef SLEEVES
attribute float aHeld; uniform float uBreath;
${CLOTH}
#endif
#ifdef SHADE
uniform mat4 uShadeView;
#endif
void main() {
  int slot = int(aWho.x + 0.5); vec4 face = texelFetch(uPoses, ivec2(${bones * 3}, slot), 0);
  vec3 rest = position, n = normal;
  #ifdef MORPHS
  vec4 more = texelFetch(uPoses, ivec2(${bones * 3 + 1}, slot), 0), rest_ = texelFetch(uPoses, ivec2(${bones * 3 + 2}, slot), 0);
  if (aMorph >= 0.0) { float amounts[MORPHS] = float[MORPHS](face.z, more.x, more.y, more.z, more.w, rest_.x, rest_.y, rest_.z); int line = int(aMorph + 0.5);
    for (int i = 0; i < MORPHS; i++) if (abs(amounts[i]) > 0.002) { ivec2 at = ivec2((line % 64) * MORPHS + i, (line / 64) * 2); rest += texelFetch(uMorphs, at, 0).xyz * amounts[i]; n += texelFetch(uMorphs, at + ivec2(0, 1), 0).xyz * amounts[i]; } }
  vMood = vec3(0.0);
  #else
  rest += aOpen * face.z; vMood = texelFetch(uPoses, ivec2(${bones * 3 + 1}, slot), 0).xyz;
  if (abs(vMood.x) > 0.01 && aPaint.w < 0.002 && position.z > 0.04) { // The corners of the mouth, and the cheeks that follow them
    float side = sign(position.x); vec2 corner = vec2(abs(position.x) - uMouth.x, position.y - uMouth.y) / vec2(0.017, 0.014), cheek = vec2(abs(position.x) - uMouth.x - 0.01, position.y - uMouth.y - 0.03) / 0.017;
    rest += vMood.x * (exp(-dot(corner, corner)) * vec3(side * 0.0065, vMood.x > 0.0 ? 0.0085 : 0.006, -0.003) + max(0.0, vMood.x) * exp(-dot(cheek, cheek)) * vec3(side * 0.002, 0.004, 0.0045)); }
  #endif
  #ifdef SLEEVES
  // His chest fills up.
  float chest = smoothstep(1.02, 1.25, position.y) * smoothstep(1.5, 1.4, position.y) * smoothstep(0.24, 0.12, abs(position.x)); rest += vec3(position.x * 0.03, 0.006, sign(position.z) * 0.012) * chest * uBreath;
  #endif
  // Teeth stay behind the lips.
  if (abs(aPaint.w * 255.0 - 6.0) < 0.5) { rest.x *= 0.86; rest.z -= 0.005; }
  // An eye goes back a little under a closed eyelid.
  if (abs(aPaint.w * 255.0 - 5.0) < 0.5) rest.z -= 0.0022 * smoothstep(0.5, 0.85, face.w);
  vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0); vec4 weight = aWeight / dot(aWeight, vec4(1.0));
  for (int i = 0; i < 4; i++) { if (weight[i] <= 0.0) continue; int x = int(aBone[i] + 0.5) * 3; a += weight[i] * texelFetch(uPoses, ivec2(x, slot), 0); b += weight[i] * texelFetch(uPoses, ivec2(x + 1, slot), 0); c += weight[i] * texelFetch(uPoses, ivec2(x + 2, slot), 0); }
  vec4 q = vec4(rest, 1.0); vec3 p = vec3(dot(a, q), dot(b, q), dot(c, q)); vec3 m = vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n));
  #ifdef SLEEVES
  if (abs(aPaint.w * 255.0 - 1.0) < 0.5) { int arm = position.x > 0.0 ? 0 : 3; vec3 t = normalize(cross(m, abs(m.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), u = cross(normalize(m), t);
    vec3 moved = dress(p, aHeld, arm); m = cross(dress(p + t * 0.004, aHeld, arm) - moved, dress(p + u * 0.004, aHeld, arm) - moved); p = moved; }
  #endif
  float s = sin(aPlace.z), k = cos(aPlace.z); p *= aPlace.w; p = vec3(k * p.x + s * p.z, p.y, k * p.z - s * p.x); m = vec3(k * m.x + s * m.z, m.y, k * m.z - s * m.x);
  p.xz += aPlace.xy; vW = p; vN = m; vRest = position; vRestN = normal; vPaint = aPaint; vPart = floor(aPaint.w * 255.0 + 0.5); vFace = face; vWho = aWho;
  vSkin = aSkin; vHair = aHair; vTop = aTop; vLegs = aLegs;
  // Bodies stand close together: little light gets down there.
  vShade = mix(0.035, 1.0, pow(smoothstep(0.62, 1.52, p.y), 1.25));
  #ifdef SHADE
  gl_Position = uShadeView * vec4(p, 1.0);
  #else
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  #endif
}`

const FRAGMENT = `precision highp float;
uniform sampler2D uPrints; uniform vec3 uEye; uniform float uTop; uniform vec2 uMouth; flat varying vec3 vMood;
#ifdef SLEEVES
uniform float uVoice;
#endif
varying vec3 vRest, vRestN, vN, vW, vSkin, vHair, vTop, vLegs; varying vec4 vPaint; varying vec4 vFace; flat varying float vPart; flat varying vec4 vWho; varying float vShade;
${NOISE}
${AIR}
${LIGHT}
${FOLDS}
void main() {
  vec3 view = normalize(cameraPosition - vW), n = normalize(vN); int part = int(vPart + 0.5);
  #ifdef SLEEVES
  if (!gl_FrontFacing) { if (part != 1) discard; n = -n; }
  #endif
  vec3 r = normalize(vRestN); float isHero = vWho.w, seed = vWho.y, hollow = vPaint.z;
  vec2 face = vec2(abs(vRest.x), vRest.y) - uEye.xy; face *= 1.0 - 0.083 * isHero;
  float stroke = strokesAt(vRest, r, 2.6), fine = stroke;
  #ifndef FAR
  fine = strokesAt(vRest + 0.31, r, 6.5);
  #endif
  vec3 base = vSkin, turned, glow = vec3(0.0); float ink = 0.0, wet = 0.0, soft = 0.0;
  if (part == 0) {
    // Blood is closer to the surface on the nose, the cheeks and the ears.
    float front = smoothstep(0.02, 0.09, vRest.z); vec2 c = (face - vec2(0.026, -0.04)) * vec2(30.0, 38.0); float cheek = exp(-dot(c, c)) * front; float ear = smoothstep(0.066, 0.082, abs(vRest.x)) * step(uTop * 0.86, vRest.y); vec2 t = vec2(vRest.x, face.y + 0.042) * 62.0; float nose = exp(-dot(t, t)) * front;
    base = mix(base, base * vec3(1.0, 0.56, 0.48), clamp(cheek * 0.5 + ear * 0.5 + nose * 0.45 + 0.1 * stroke, 0.0, 0.7));
    base = mix(base, mix(vHair, base * 0.45, 0.5), vPaint.y * (0.5 + 0.2 * fine));
    base = mix(base, mix(vec3(0.4, 0.1, 0.09), base, 0.35), vPaint.x * 0.85);
    // The others have nothing behind their lips: what opens is dark.
    // A mouth that opens is an almond, thin first
    float gap = smoothstep(0.12, 0.75, vFace.z); base = mix(base, vec3(0.05, 0.012, 0.012), (1.0 - isHero) * smoothstep(0.1, 0.22, vFace.z) * smoothstep(1.1, 0.8, length(vec2(vRest.x / (uMouth.x * (0.6 + 0.24 * gap)), (vRest.y - uMouth.y) / (0.0011 + 0.0026 * gap)))) * step(0.05, vRest.z));
    // Eyebrows: a single stroke, thick on the side of the nose
    float along = face.x / 0.027, arch = face.y - 0.0205 - 0.004 * cos((face.x - 0.004) * 70.0) - (1.0 - isHero) * 0.002 * (0.6 - along) - 0.008 * vMood.y + 0.007 * vMood.z * (1.0 - along); float thick = mix(0.72 + 0.4 * fract(seed * 5.7), 0.95, isHero) - 0.5 * along; float brow = smoothstep(1.02, 0.86, abs(along)) * smoothstep(0.0052 * thick, 0.0026 * thick, abs(arch) + fine * 0.0012) * step(0.05, vRest.z);
    base = mix(base, vHair * 0.35, brow * 0.92);
    // Two creases between the eyebrows, and one on each side of the mouth
    float frown = smoothstep(0.0022, 0.0008, abs(face.x + uEye.x - 0.007)) * smoothstep(0.011, 0.004, abs(face.y - 0.022)) * step(0.05, vRest.z);
    vec2 m = vec2(abs(vRest.x) - uMouth.x, vRest.y - uMouth.y); float smile = smoothstep(0.0022, 0.0006, abs(m.x - 0.0075 + 0.32 * m.y)) * smoothstep(-0.008, 0.004, m.y) * smoothstep(0.036, 0.024, m.y) * step(0.05, vRest.z);
    ink = max(vMood.z * frown, max(0.0, vMood.x) * smile) * 0.9;
    float shut = isHero * smoothstep(0.5, 0.85, vFace.w); float socket = (1.0 - 0.8 * shut) * smoothstep(0.027, 0.014, abs(face.x)) * smoothstep(0.016, 0.005, abs(face.y - 0.004)) * step(0.04, vRest.z); base = mix(base, base * vec3(0.4, 0.22, 0.24), socket * 0.85);
    // The upper lashes, drawn with ink so that a look can be seen from afar. They come down with the eyelid.
    float lash = smoothstep(0.0215, 0.018, abs(face.x)) * smoothstep(mix(0.0036, 0.0013, shut), mix(0.0018, 0.0007, shut), abs(face.y - mix(0.0085, 0.0011, shut) + mix(16.0, 5.0, shut) * face.x * face.x)) * step(0.04, vRest.z); base = mix(base, vec3(0.012, 0.006, 0.006), lash);
    #ifdef SLEEVES
    // The tendons of the neck, a vein on the temple, and the forehead: they come out when he shouts.
    vec2 k = vec2(abs(vRest.x), vRest.y); float cord = smoothstep(0.0034, 0.0012, abs(k.x - mix(0.016, 0.058, (k.y - 1.44) / 0.12) - 0.002 * stroke)) * smoothstep(1.44, 1.46, k.y) * smoothstep(1.555, 1.53, k.y) * step(0.02, vRest.z);
    float brows = smoothstep(0.0021, 0.0008, abs(face.x + uEye.x - 0.0075)) * smoothstep(0.012, 0.004, abs(face.y - 0.022)) * step(0.05, vRest.z); float fold = smoothstep(0.002, 0.0008, abs(m.x - 0.009 + 0.34 * m.y)) * smoothstep(-0.006, 0.004, m.y) * smoothstep(0.04, 0.026, m.y) * step(0.05, vRest.z);
    ink = max(cord * 0.75, max(brows, fold) * 0.9) * uVoice; base = mix(base, base * vec3(1.0, 0.62, 0.56), 0.35 * uVoice * smoothstep(1.4, 1.5, vRest.y));
    #endif
    turned = base * vec3(0.72, 0.3, 0.2); soft = 1.0; wet = 1.0;
  } else if (part == 1 || part == 2) {
    vec2 cloth = vRest.xy / uTop; bool isTop = part == 1 || cloth.y > 0.475; base = isTop ? vTop : vLegs; float print = vWho.z; float isFront = smoothstep(0.1, 0.35, r.z);
    if (part == 1 && print > 0.5) {
      if (abs(print - 5.0) < 0.5) base = mix(vec3(0.02), vec3(0.72), smoothstep(-0.12, 0.12, sin(atan(vRest.x, vRest.z + 0.02) * 21.0 + cloth.y * 2.0)));
      else if (abs(print - 6.0) < 0.5) base = mix(base, vec3(0.62), smoothstep(0.03, 0.027, abs(cloth.x + 0.004)) * isFront * step(0.5, cloth.y));
      else { vec2 uv = vec2(cloth.x / 0.27 + 0.5, (cloth.y - 0.535) / 0.27); if (uv.x > 0.01 && uv.x < 0.99 && uv.y > 0.01 && uv.y < 0.99) { vec4 mark = texture2D(uPrints, vec2((uv.x + print) / ${PRINTS.length}.0, uv.y)); base = mix(base, mark.rgb / max(mark.a, 0.01), mark.a * isFront * 0.94); } }
    }
    
    #ifndef FAR
    float fold = foldsAt(vRest, seed); n = pressed(n, vW, fold * (0.016 + 0.008 * uStorm)); ink = smoothstep(0.78, 1.0, fold) * 0.5;
    #endif
   
    base *= mix(vec3(1.0), vec3(0.33, 0.4, 0.52), uStorm); turned = base * vec3(0.4, 0.34, 0.42);
  } else if (part == 3) {
    float turn = atan(vRest.x, vRest.z); float strand = soft21(vec2(turn * 22.0, vRest.y * 7.0)) * 0.6 + soft21(vec2(turn * 61.0, vRest.y * 11.0)) * 0.4;
    #ifdef HAIR
    // An uneven outline
    if (dot(n, view) < 0.42 * smoothstep(0.45, 0.72, strand)) discard;
    #endif
    vec3 across = normalize(cross(n, vec3(0.0, 1.0, 0.0)) + 1e-4); n = normalize(n + across * (strand - 0.5) * 1.5); base = vHair * (0.55 + 0.9 * strand); ink = smoothstep(0.36, 0.26, strand) * 0.7; turned = base * vec3(0.5, 0.36, 0.42); wet = 0.6;
  } else if (part == 4) { base = vec3(0.03); turned = base; }
  else if (part == 5) {
    vec3 gaze = normalize(vec3(vFace.x, vFace.y, 1.0)); float off = acos(clamp(dot(r, gaze), -1.0, 1.0)); vec3 iris = mix(vec3(0.02, 0.075, 0.12), vec3(0.07, 0.025, 0.01), step(0.45, fract(seed * 7.3)) * (1.0 - isHero));
    base = mix(vec3(0.46, 0.39, 0.34), iris * (0.3 + 1.7 * smoothstep(0.25, 0.6, off) * step(r.y, gaze.y)), smoothstep(0.7, 0.66, off)); base = mix(base, vec3(0.004), max(smoothstep(0.38, 0.34, off), smoothstep(0.09, 0.045, abs(off - 0.68)) * 0.9));
    // Eyelids: skin, and the thick line of the lashes
    float lid = max(-0.3, 0.42 + 0.22 * isHero - vFace.w * 1.12); float closed = smoothstep(lid - 0.02, lid + 0.02, r.y); base *= 1.0 - 0.7 * smoothstep(lid - 0.4, lid, r.y);
    float spark = smoothstep(0.15, 0.11, length(r.xy - gaze.xy - vec2(-0.17, 0.2))); glow += vec3(0.9, 0.85, 0.75) * spark * (1.0 - closed) * smoothstep(2.6, 0.9, length(vW.xz - uHim.xz)) * (1.0 - uBolt);
    base = mix(base, vSkin * vec3(1.3, 1.16, 1.08), closed); base = mix(base, vec3(0.006, 0.004, 0.004), smoothstep(0.2, 0.1, abs(r.y - lid - 0.04))); base = mix(base, vec3(0.02, 0.01, 0.01), smoothstep(-0.42, -0.56, r.y)); turned = base * 0.7; soft = 1.0;
  } else if (part == 6) { base = vPaint.x > 0.5 ? vec3(0.4, 0.06, 0.05) : vec3(0.5, 0.44, 0.35); hollow = max(hollow, 0.75); turned = base * 0.5; }
  else { base = vec3(0.012); turned = base; wet = 1.0; }
  float shade = vShade * mix(0.2, 1.0, smoothstep(0.25, 0.85, hollow + stroke * 0.12));
  Light l = lightAt(n, view, vW, stroke, shade, isHero); if (part == 5) l.key = max(l.key, l.turning * 0.5); if (part == 5 || part == 6) l.rim *= 0.15;
  base *= 1.0 + 0.16 * stroke + 0.07 * fine; vec3 color = paintedWith(l, base, turned) + glow * shade;
  color *= 1.0 - ink * (0.35 + 0.45 * l.key);
  // Drops, and wet skin
  float drops = uStorm * wet; if (drops > 0.0) { vec3 halfway = normalize(normalize(uKey - vW) + view); float glint = pow(max(0.0, dot(n, halfway)), 24.0) * l.pool; float bead = smoothstep(0.8, 0.95, soft21(vRest.xy * 210.0 + vec2(vRest.z * 160.0, uTime * 0.6))); color += drops * vec3(0.7, 0.85, 1.1) * (glint * 0.5 + bead * (0.25 * l.key * l.pool + 0.08) + bead * dot(l.rim, vec3(0.1))) * shade; }
  float bright = clamp(l.key * l.pool * dot(base, vec3(0.5)) * 2.4, 0.0, 1.0);
  leave(mix(l.line * 0.22 + 0.012 * shade, base * 0.06, bright), vW);
  // The brush is thin around the eyes and the mouth, wide on the clothes.
  float brush = part == 5 || part == 6 ? 0.12 : part == 0 ? mix(0.14, 0.8, smoothstep(0.022, 0.06, min(length(face * vec2(0.8, 1.25)), length((vec2(vRest.x, vRest.y - uMouth.y)) * vec2(0.8, 1.2))))) : part == 7 ? 0.2 : part == 3 ? 0.8 : 1.25;
  gl_FragColor = vec4(through(color, cameraPosition, vW) * uShow, brush);
}`

/** The people. Their hair is drawn apart: it has holes, and the graphics card is much quicker with what has none. */
export function peopleMaterial({ uniforms, poses, prints, eye, top, mouth, morphs, limbs }: PeopleOptions, bones: number, use: "all" | "hair" | "shade" = "all", isFar = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: morphs ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: { ...uniforms, uPoses: { value: poses }, uPrints: { value: prints }, uEye: { value: new THREE.Vector3(...eye) }, uTop: { value: top }, uMouth: { value: new THREE.Vector2(...mouth) }, uMorphs: { value: morphs?.texture ?? null }, ...limbs },
    defines: { ...(morphs && { MORPHS: morphs.count }), ...(limbs && { SLEEVES: 1 }), ...(use === "shade" && { SHADE: 1 }), ...(use === "hair" && { HAIR: 1 }), ...(isFar && { FAR: 1 }) },
    vertexShader: vertexShader(bones),
    fragmentShader: use === "shade" ? "void main() { gl_FragColor = vec4(1.0); }" : FRAGMENT,
  })
}

export const createPrintSheet = createPrints
