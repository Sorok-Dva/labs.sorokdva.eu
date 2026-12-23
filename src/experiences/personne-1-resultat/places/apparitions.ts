import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { placeAt, rod, tube, type Vec } from "../kit.ts"

/** What the voice of "В унисон" says it is, one thing after another: a giant radio, a wing, a parachute. */
type Uniforms = Record<string, THREE.IUniform>
const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)))!
/** It comes out of the ground like the buildings do: what is not out yet is flat on it. */
const RISING = "uniform float uSink; varying vec3 vP, vN, vV; void main() { vP = position; vN = normalMatrix * normal; vec4 v = modelViewMatrix * vec4(position.x, max(0.0, position.y - uSink), position.z, 1.0); vV = -v.xyz; gl_Position = projectionMatrix * v; }"
const GRAIN = "float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }"

/** A radio as tall as a building, at the end of the street. The wet ground shows it upside down. */
export function createBoombox(uniforms: Uniforms): { group: THREE.Group; waves: THREE.InstancedMesh; sink: { value: number } } {
  const [width, height, depth] = [13.6, 7.2, 3]
  const sink = { value: 0 }
  const shell = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uSink: sink },
    vertexShader: RISING,
    fragmentShader: `varying vec3 vP, vN, vV; uniform float uTime, uBass, uPower, uShow, uSky;
${GRAIN}
float ring(float d, float r, float w) { return smoothstep(w, w * 0.35, abs(d - r)); }
float box(vec2 p, vec2 size, float round) { vec2 q = abs(p) - size + round; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - round; }
void main() { vec3 pink = vec3(1.0, 0.2, 0.5), green = vec3(0.3, 1.0, 0.55), amber = vec3(1.0, 0.66, 0.27);
  vec3 color = vec3(0.021, 0.014, 0.031) + vec3(0.05, 0.012, 0.055) * uSky * smoothstep(0.0, 7.0, vP.y); float isFront = step(1.49, vP.z);
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0); color += pink * rim * 0.12;
  if (isFront > 0.5) { vec2 p = vP.xy; vec2 s = vec2(abs(p.x) - 4.35, p.y - 3.05); float d = length(s); float push = uBass * uPower;
    color += pink * ring(abs(box(p - vec2(0.0, 3.6), vec2(6.6, 3.4), 0.4)), 0.0, 0.05) * (0.35 + 0.5 * uPower);
    // The big loudspeakers: their cones come forward with the low end.
    float cone = 1.0 - smoothstep(2.28, 2.3, d); float at = d * (1.0 - push * 0.13); color = mix(color, vec3(0.012, 0.009, 0.018) * (1.0 + 1.6 * smoothstep(0.7, 2.2, at)), cone);
    color += (pink * ring(d, 2.34, 0.075) * (0.7 + push) + green * ring(at, 1.62, 0.05) * (0.25 + push * 1.5) + pink * ring(at, 1.05, 0.04) * (0.18 + push * 1.3) + green * ring(at, 0.62, 0.035) * (0.2 + push)) * (0.18 + 0.82 * uPower);
    color += mix(pink, green, 0.35) * smoothstep(0.6, 0.0, at) * push * 0.55 * cone;
    float t = length(vec2(abs(p.x) - 4.35, p.y - 6.15)); color += pink * ring(t, 0.42, 0.045) * (0.2 + 0.6 * uPower) + pink * smoothstep(0.16, 0.05, t) * (0.2 + push) * uPower;
    // The tape keeps turning.
    vec2 w = p - vec2(0.0, 2.25); float window = box(w, vec2(1.62, 1.05), 0.16); color = mix(color, vec3(0.03, 0.016, 0.02), smoothstep(0.02, 0.0, window)); color += amber * ring(abs(window), 0.0, 0.035) * (0.25 + 0.45 * uPower);
    vec2 r = vec2(abs(w.x) - 0.78, w.y - 0.05); float a = atan(r.y, r.x * sign(w.x)) - uTime * 1.8 * uPower; float rd = length(r);
    color += amber * (ring(rd, 0.46, 0.03) + step(rd, 0.4) * step(0.14, rd) * step(0.72, cos(a * 3.0)) * 0.6) * (0.2 + 0.6 * uPower);
    // What it hears.
    vec2 e = (p - vec2(-1.62, 4.15)) / vec2(3.24, 1.75); if (e.x > 0.0 && e.x < 1.0 && e.y > 0.0 && e.y < 1.0) { float i = floor(e.x * 13.0); float beat = floor(uTime * 4.333);
      float high = mix(hash21(vec2(i, beat)), hash21(vec2(i, beat + 1.0)), fract(uTime * 4.333)); high = (0.12 + high * 0.6 + uBass * 0.4 * (1.0 - i / 15.0)) * uPower + 0.03;
      float lamp = step(0.14, fract(e.x * 13.0)) * step(0.2, fract(e.y * 12.0)) * step(floor(e.y * 12.0) / 12.0, high); color += mix(green, pink, smoothstep(0.4, 0.95, e.y)) * lamp * 0.95; }
    float keys = box(vec2(mod(p.x + 0.25, 0.5) - 0.25, p.y - 0.75), vec2(0.18, 0.13), 0.05); if (abs(p.x) < 1.6) color += vec3(0.5, 0.45, 0.6) * smoothstep(0.03, 0.0, keys) * 0.16; }
  gl_FragColor = vec4(color * uShow, 1.0); }`,
  })
  const body = merge([
    new THREE.BoxGeometry(width, height, depth).translate(0, height / 2, 0),
    tube([[-4.9, height, 0], [-4.7, height + 1.35, 0], [0, height + 1.5, 0], [4.7, height + 1.35, 0], [4.9, height, 0]], 0.24, 8, 40),
    rod(0.05, 0.07, 6.4, 8).applyMatrix4(placeAt([5.4, height + 2.9, -0.9], [0, 0, -0.42])),
  ])
  const group = new THREE.Group()
  const above = new THREE.Mesh(body, shell)
  const below = new THREE.Mesh(body, shell)
  below.scale.y = -1
  below.renderOrder = -9
  group.add(above, below)
  // Circles of sound that come down the street.
  const waves = new THREE.InstancedMesh(new THREE.RingGeometry(0.965, 1, 72), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime; varying float vAge; void main() { float i = float(gl_InstanceID); float side = mod(i, 2.0) * 2.0 - 1.0; vAge = fract(uTime * 0.5417 + floor(i / 2.0) / 5.0);
  vec3 p = position * (2.2 + vAge * 5.5); p.x += side * mix(4.35, 1.2, vAge); p.y += 3.05; p.z += 1.6 + vAge * 21.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: "uniform float uBlast, uShow; varying float vAge; void main() { gl_FragColor = vec4(vec3(1.0, 0.22, 0.42) * uBlast * uShow * smoothstep(0.0, 0.08, vAge) * (1.0 - vAge) * 0.75, 1.0); }",
  }), 10)
  waves.frustumCulled = false
  group.add(waves)
  return { group, waves, sink }
}

/** Two wings like those of a bat, folded behind a back. */
export function createWings(uniforms: Uniforms): THREE.Group {
  const wrist: Vec = [0.95, 0.98, 0]
  const tips: [number, number][] = [[2.95, 1.75], [3.25, 0.35], [2.45, -0.72], [1.35, -1.1]]
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.quadraticCurveTo(0.35, 0.72, wrist[0], wrist[1])
  shape.quadraticCurveTo(2, 1.7, ...tips[0])
  // Between two fingers, the skin hangs like a sheet.
  shape.quadraticCurveTo(2.45, 0.9, ...tips[1])
  shape.quadraticCurveTo(2.35, 0.05, ...tips[2])
  shape.quadraticCurveTo(1.7, -0.45, ...tips[3])
  shape.quadraticCurveTo(0.7, -0.6, 0.02, -0.75)
  shape.lineTo(0, 0)
  const skin = new THREE.ShapeGeometry(shape, 14)
  const bones = merge([
    tube([[0, 0, 0], [0.42, 0.62, 0], wrist], 0.05, 8, 16),
    ...tips.map(([x, y]) => tube([wrist, [(wrist[0] + x) / 2 + 0.06, (wrist[1] + y) / 2 + 0.1, 0.03], [x, y, 0]], 0.026, 6, 18)),
  ])
  const vertexShader = `uniform float uWing, uTime, uSide; varying vec3 vP, vN, vV;
void main() { vP = position; vec3 p = position; p.z -= p.x * p.x * 0.07; float turn = (1.0 - uWing) * 1.42 + sin(uTime * 1.7) * 0.1 * uWing + p.x * 0.05 * sin(uTime * 1.7 - 0.9) * uWing; p.xy *= 0.35 + 0.65 * uWing;
  p.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p.xz; p.x *= uSide; vN = normalize(normalMatrix * vec3(sin(turn) * uSide, 0.0, cos(turn))); vec4 v = modelViewMatrix * vec4(p, 1.0); vV = -v.xyz; gl_Position = projectionMatrix * v; }`
  const group = new THREE.Group()
  for (const side of [-1, 1]) {
    const own = { ...uniforms, uSide: { value: side } }
    group.add(new THREE.Mesh(skin, new THREE.ShaderMaterial({
      uniforms: own, vertexShader, transparent: true, side: THREE.DoubleSide,
      fragmentShader: `varying vec3 vP, vN, vV; uniform float uTime, uWing, uShow, uBass;
${GRAIN}
float noise2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
void main() { vec2 q = vP.xy - vec2(${wrist[0]}, ${wrist[1]}); float a = atan(q.y, q.x), d = length(q); float vein = smoothstep(0.045, 0.0, abs(noise2(vec2(a * 5.0, d * 2.4)) - 0.5)) + 0.6 * smoothstep(0.05, 0.0, abs(noise2(vec2(a * 11.0, d * 6.0) + 9.0) - 0.5));
  // The light of the sky goes through the thin parts.
  vec3 color = vec3(0.012, 0.004, 0.014) + vec3(0.2, 0.014, 0.085) * (0.1 + 0.5 * noise2(vP.xy * 1.7)) * smoothstep(0.5, 2.6, d) + vec3(0.75, 0.08, 0.28) * vein * 0.11 * (1.0 + uBass) * smoothstep(0.0, 1.4, d);
  gl_FragColor = vec4(color * uShow, 0.94 * smoothstep(0.02, 0.2, uWing)); }`,
    })), new THREE.Mesh(bones, new THREE.ShaderMaterial({
      uniforms: own, vertexShader, transparent: true, side: THREE.DoubleSide,
      fragmentShader: "varying vec3 vP, vN, vV; uniform float uShow, uWing; void main() { gl_FragColor = vec4((vec3(0.02, 0.008, 0.022) + vec3(0.95, 0.2, 0.5) * 0.3 * smoothstep(0.2, 3.0, vP.x)) * uShow, smoothstep(0.02, 0.2, uWing)); }",
    })))
  }
  return group
}

/** Nobody hangs from it. Closed, it falls like a ribbon. Open, it takes its time. */
export function createParachute(uniforms: Uniforms): THREE.Group {
  const COLUMNS = 48
  const canopy = new THREE.PlaneGeometry(1, 1, COLUMNS, 14)
  const place = `uniform float uChute, uTime; varying vec2 vUv; varying float vRim;
vec3 fold(float turn, float down) { float a = turn * 6.28318; float gore = abs(sin(turn * 6.28318 * 6.0)); float o = uChute; float dome = sin(down * 1.45);
  float r = mix(0.1 + 0.2 * down + 0.09 * gore * down, (2.7 + 0.16 * gore) * dome, o); float y = mix(3.4 - down * 4.6, 2.15 * cos(down * 1.45), o);
  vec3 p = vec3(cos(a) * r, y, sin(a) * r); float loose = (1.0 - o) * down; p.x += sin(uTime * 9.0 + down * 5.0) * 0.16 * loose; p.z += cos(uTime * 7.0 + down * 6.0) * 0.14 * loose; p.xz *= 1.0 + sin(uTime * 1.7) * 0.025 * o * down; return p; }`
  const lines = new THREE.BufferGeometry()
  const ends: number[] = []
  for (let i = 0; i < 12; i++) ends.push((i + 0.5) / 12, 1, 0, (i + 0.5) / 12, 0, 1)
  lines.setAttribute("position", new THREE.Float32BufferAttribute(ends, 3))
  const group = new THREE.Group()
  group.add(new THREE.Mesh(canopy, new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: `${place} void main() { vUv = vec2(uv.x, 1.0 - uv.y); vRim = vUv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(fold(vUv.x, vUv.y), 1.0); }`,
    fragmentShader: `uniform float uChute, uShow, uTime; varying vec2 vUv; varying float vRim; void main() { float part = floor(vUv.x * 12.0); vec3 tint = mod(part, 2.0) < 0.5 ? vec3(1.0, 0.34, 0.56) : vec3(1.0, 0.86, 0.72);
  float seam = smoothstep(0.0, 0.05, abs(fract(vUv.x * 12.0) - 0.5) - 0.42); float lit = mix(0.16, 0.5 + 0.4 * (1.0 - vRim), uChute); if (!gl_FrontFacing) lit *= 1.35; gl_FragColor = vec4(tint * lit * (1.0 - seam * 0.5) * uShow, 1.0); }`,
  })), new THREE.LineSegments(lines, new THREE.ShaderMaterial({
    uniforms, transparent: true,
    vertexShader: `${place} void main() { vec3 p = position.z > 0.5 ? vec3(0.0, mix(-3.1, -3.6, uChute), 0.0) : fold(position.x, 1.0); vUv = vec2(0.0); vRim = 0.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: "uniform float uShow; void main() { gl_FragColor = vec4(vec3(0.75, 0.6, 0.7) * uShow, 0.55); }",
  })))
  return group
}
