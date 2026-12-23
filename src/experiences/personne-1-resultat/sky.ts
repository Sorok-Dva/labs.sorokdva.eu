import * as THREE from "three"
import type { World } from "./kit.ts"

export const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float sum = 0.0, size = 0.5; for (int i = 0; i < 5; i++) { sum += noise(p) * size; p = p * 2.03 + 7.1; size *= 0.5; } return sum; }
`

/** A starry night that `uDay` turns into a sunrise, around `dawn`. */
export function createSky(world: World, dawn: [number, number, number]): { uTime: { value: number }; uDay: { value: number } } {
  const heaven = { uTime: { value: 0 }, uDay: { value: 0 }, uDawn: { value: new THREE.Vector3(...dawn).normalize() } }
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: heaven,
    vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 vWay; uniform float uTime, uDay; uniform vec3 uDawn; ${NOISE}
void main() {
  vec3 way = normalize(vWay); float up = max(0.0, way.y); float side = atan(way.x, -way.z);
  vec3 night = mix(vec3(0.02, 0.032, 0.07), vec3(0.003, 0.005, 0.016), smoothstep(0.0, 0.55, up));
  float band = up - 0.42 - side * 0.34; float cloud = fbm(vec2(side * 3.0, up * 5.0) + 3.0);
  night += vec3(0.09, 0.09, 0.15) * exp(-band * band * 34.0) * (0.25 + cloud * 1.1);
  vec2 cell = vec2(side * 46.0, up * 52.0); vec2 id = floor(cell); vec2 inside = fract(cell) - 0.5 - (vec2(hash(id), hash(id + 9.0)) - 0.5) * 0.7;
  float has = step(0.76, hash(id + 3.0)); float size = hash(id + 5.0);
  night += mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.66), hash(id + 7.0)) * has * exp(-dot(inside, inside) * (620.0 - 420.0 * size * size)) * (0.25 + size * size * 2.2) * (0.8 + 0.2 * sin(uTime * (1.0 + size * 2.0) + size * 40.0)) * smoothstep(0.01, 0.12, up);
  float near = distance(way, uDawn);
  vec3 dawn = mix(vec3(1.0, 0.42, 0.16), vec3(0.32, 0.3, 0.52), smoothstep(0.0, 0.26, up)); dawn = mix(dawn, vec3(0.07, 0.13, 0.32), smoothstep(0.16, 0.75, up));
  dawn += vec3(1.0, 0.6, 0.25) * exp(-near * 3.4) * 0.7;
  float faint = exp(-up * 9.0) * exp(-near * 1.3) * 0.16;
  gl_FragColor = vec4(mix(night + vec3(0.9, 0.42, 0.2) * faint, dawn * 0.72, uDay), 1.0);
}`,
  })
  world.set(new THREE.SphereGeometry(420, 48, 32), material).receiveShadow = false
  return heaven
}
