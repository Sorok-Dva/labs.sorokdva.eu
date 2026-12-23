import * as THREE from "three"
import { mould, turned } from "../kit.ts"

/** Flames that share the same time and the same breath. */
export class Fire {
  readonly common = { uTime: { value: 0 }, uLit: { value: 0 }, uPuff: { value: 0 } }

  /** What burns, for a flame of that height. */
  matter(seed: number, tall: number, own: Record<string, THREE.IUniform> = {}): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { ...this.common, ...own, uSeed: { value: seed }, uTall: { value: tall } },
      vertexShader: `uniform float uTime, uSeed, uTall; varying float vUp; varying vec3 vN, vV, vP;
void main() { vec3 p = position; float up = p.y / uTall; vUp = up; float t = uTime * 5.0 + uSeed * 9.0;
  float k = up * up * uTall * 0.09; p.x += (sin(p.y * 3.1 - t) + 0.6 * sin(p.y * 7.3 - t * 1.9)) * k; p.z += cos(p.y * 3.7 - t * 1.2) * k; p.y *= 0.9 + 0.12 * sin(t * 1.7);
  vP = p; vec4 v = modelViewMatrix * vec4(p, 1.0); vV = v.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform float uTime, uSeed, uLit, uPuff; varying float vUp; varying vec3 vN, vV, vP;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() { float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.7);
  vec2 q = vec2(vP.x * 4.0 + vP.z * 3.0 + uSeed * 31.0, vP.y * 1.9 - uTime * 4.6); float lick = noise(q) * 0.62 + noise(q * 2.3) * 0.38;
  float body = core * smoothstep(1.12, 0.6, vUp + (lick - 0.5) * 0.5); float heat = body * (1.15 - vUp * 0.45) * (0.55 + lick * 0.9);
  vec3 color = mix(vec3(0.42, 0.035, 0.004), vec3(0.95, 0.24, 0.025), smoothstep(0.1, 0.5, heat)); color = mix(color, vec3(1.5, 0.72, 0.2), smoothstep(0.55, 1.0, heat));
  gl_FragColor = vec4(color * smoothstep(0.02, 0.32, heat) * uLit * (0.8 + uPuff * 0.5), 1.0); }`,
    })
  }
}

/** The shape of a flame. */
export const tongue = (tall: number, wide: number, bend: number): THREE.BufferGeometry => mould(turned(Array.from({ length: 30 }, (_, i): [number, number] => {
  const u = i / 29
  return [wide * (0.42 + 0.58 * Math.sin(Math.min(1, u * 2.6) * Math.PI * 0.5)) * (1 - u) ** 0.8 * (1 + Math.sin(u * 13) * 0.07) + 0.001, u * tall]
}), 28), (p) => {
  const u = p.y / tall
  p.x += Math.sin(u * 4.4 + bend) * u * wide * 0.75
})
