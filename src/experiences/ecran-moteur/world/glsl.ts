import * as THREE from "three"

/** Noises shared by every material of the world. */
export const NOISE = /* glsl */ `
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
float fbm3(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
/** Distances to the nearest point of a scattered lattice, and to the second one. */
vec2 cells(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); float a = 8.0; float b = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int w = -1; w <= 1; w++) {
    vec3 g = vec3(float(w), float(y), float(z));
    vec3 r = g + hash33(i + g) - f; float d = dot(r, r);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return sqrt(vec2(a, b));
}
`

export interface Patch {
  uniforms?: Record<string, THREE.IUniform>
  /** Functions and declarations, in both shaders. */
  common?: string
  /** Moves `transformed`, with `objectNormal` at hand. */
  vertex?: string
  /** Changes `diffuseColor`, `roughnessFactor`, `metalnessFactor`, `normal` or `totalEmissiveRadiance`, from the place `vPlace` in the thing. */
  fragment?: string
}

const TILT = /* glsl */ `
uniform mat3 normalMatrix;
/** Leans a normal seen from the eye along a slope given in the space of the thing. */
vec3 lean(vec3 n, vec3 slope) {
  vec3 seen = (normalMatrix * slope) / max(1e-9, length(normalMatrix[0]));
  return normalize(n - (seen - dot(seen, n) * n));
}
`

/** Adds a procedural matter to a standard material. */
export function enrich<T extends THREE.MeshStandardMaterial>(material: T, { uniforms = {}, common = "", vertex = "", fragment = "" }: Patch): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    const shared = `varying vec3 vPlace;\nvarying float vWhich;\n${NOISE}\n${common}\n`
    shader.vertexShader = `${shared}${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vPlace = position;
      #ifdef USE_INSTANCING
        vWhich = float(gl_InstanceID);
      #else
        vWhich = 0.0;
      #endif
      ${vertex}`,
    )
    shader.fragmentShader = `${shared}${TILT}${shader.fragmentShader}`.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n{\n${fragment}\n}`)
  }
  const key = `${common}|${vertex}|${fragment}`
  material.customProgramCacheKey = () => key
  return material
}

/** Uniforms of a hand written shader that has to fade in the haze like everything else. */
export const hazy = (uniforms: Record<string, THREE.IUniform>): Record<string, THREE.IUniform> => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms })

/** Streets at night seen from above, in kilometres. `built` goes from the open country to the middle of a town, `pixel` is how much of the ground a point of the picture covers. */
export const STREETS = /* glsl */ `
float seam(vec2 at, float gap, float wide, float pixel, float seed) {
  vec2 near = cells(vec3(at / gap, seed)); float w = max(wide, pixel * 1.3) / gap;
  return smoothstep(w, 0.0, near.y - near.x) * min(1.0, wide / max(pixel, 1e-4) + 0.06);
}
vec3 streets(vec2 at, float built, float pixel) {
  vec2 bent = at + (vec2(noise(vec3(at * 0.6, 1.0)), noise(vec3(at * 0.6, 7.0))) - 0.5) * 0.9;
  float busy = noise(vec3(at * 0.8, 4.0));
  float roads = seam(bent, 5.2, 0.05, pixel, 0.5) * (0.25 + busy * 1.3);
  // Each neighbourhood has its own grid, turned its own way.
  vec2 area = floor(bent / 1.3); float own = hash3(vec3(area, 5.0)); float turn = own * 1.57;
  vec2 grid = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * bent / vec2(0.15, 0.10 + own * 0.06);
  vec2 edge = (0.5 - abs(fract(grid) - 0.5)) * vec2(0.15, 0.12); float w = max(0.012, pixel);
  float fine = 1.0 - smoothstep(0.03, 0.10, pixel);
  float small = mix(0.20, smoothstep(w, 0.0, min(edge.x, edge.y)) * min(1.0, 0.012 / w + 0.25), fine);
  // Factories, stations, squares: some places are much brighter than others.
  float clumps = 0.18 + 1.5 * pow(fbm3(vec3(at * 1.5, 3.0)), 2.0) + 2.2 * pow(noise(vec3(at * 3.3, 9.0)), 7.0);
  float level = built * built * clumps;
  float sparks = pow(noise(vec3(at * 24.0, 2.0)), 7.0) * 2.2 * (1.0 - smoothstep(0.02, 0.07, pixel)) + 0.06;
  return vec3(1.0, 0.44, 0.13) * (roads * (0.05 + built * 0.55) + small * level * 0.95) + vec3(1.0, 0.72, 0.42) * (sparks * level * 1.4 + level * level * 0.10);
}`
