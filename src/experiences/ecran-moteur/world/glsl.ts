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
