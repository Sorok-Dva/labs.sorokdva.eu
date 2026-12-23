import * as THREE from "three"

// Inks are chosen by eye, as they are written: nothing converts them on the way.
THREE.ColorManagement.enabled = false

/**
 * Everything is printed the same way: each thing has one flat ink, and light only decides how much
 * of a darker or of a lighter ink is sprayed over it, grain by grain.
 */
export const press = {
  uShade: { value: new THREE.Color("#2b2b2b") },
  uGlow: { value: new THREE.Color("#ffffff") },
  uHaze: { value: new THREE.Color("#757575") },
  /** Distances between which things melt into the haze. */
  uHazeRange: { value: new THREE.Vector2(1e4, 1e5) },
  /** Tones between which the dark ink gives way, then those between which the light one comes. */
  uEdges: { value: new THREE.Vector4(0.12, 0.55, 0.72, 1.15) },
  /** Size of a grain, in pixels of the screen. */
  uGrain: { value: 2 },
  /** Whether the lamp is on, from 0 to 1. */
  uLamp: { value: 1 },
  /** Without the lamp, things are dim (0) or melt into the background (1). */
  uBlank: { value: 0 },
  /** Where colour starts from, how far it has spread, and how soft its edge is, in pixels. */
  uHue: { value: new THREE.Vector4(0, 0, 1e6, 1) },
}

export const INK_GLSL = /* glsl */ `
uniform vec3 uShade, uGlow, uHaze;
uniform vec4 uEdges, uHue;
uniform vec2 uHazeRange;
uniform float uGrain, uLamp, uBlank;
float grainAt(vec2 pixel, float salt) {
  vec3 q = fract(vec3(floor(pixel / uGrain).xyx + salt * 17.0) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
/** Last step of every ink: the lamp, then the colour, for as far as they were allowed. */
vec3 permit(vec3 color, vec3 base) {
  vec3 unlit = mix(mix(color, uShade, 0.5) * 0.86, mix(uHaze, uShade, 0.09 * step(0.02, distance(base, uHaze))), uBlank);
  color = grainAt(gl_FragCoord.xy, 8.0) < uLamp ? color : unlit;
  float far = distance(gl_FragCoord.xy, uHue.xy);
  float share = smoothstep(uHue.z, uHue.z - uHue.w, far);
  float grey = dot(color, vec3(0.3, 0.55, 0.15));
  return grainAt(gl_FragCoord.xy, 5.0) < share ? color : vec3(grey);
}
vec3 inkOf(vec3 base, float tone, float depth) {
  float n = grainAt(gl_FragCoord.xy, 0.0);
  vec3 dark = mix(base * 0.42, uShade, 0.72);
  vec3 light = mix(base, uGlow, 0.62);
  vec3 color = n < smoothstep(uEdges.x, uEdges.y, tone) ? base : dark;
  if (n < smoothstep(uEdges.z, uEdges.w, tone)) color = light;
  float haze = smoothstep(uHazeRange.x, uHazeRange.y, depth);
  color = mix(color, uHaze, haze * 0.75);
  if (grainAt(gl_FragCoord.xy, 2.0) < haze * haze) color = uHaze;
  return permit(color, base);
}
`

export interface InkOptions {
  color?: THREE.ColorRepresentation
  /** Added to the light it receives: 1 makes it glow by itself. */
  own?: number
  vertexColors?: boolean
  map?: THREE.Texture
  side?: THREE.Side
  /** Changes the vertex shader, for things that move on the graphics card. */
  bend?: { uniforms: Record<string, THREE.IUniform>; declare: string; begin: string }
}

export function ink({ color = "#ffffff", own = 0, vertexColors = false, map, side = THREE.FrontSide, bend }: InkOptions = {}): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ color, vertexColors, side, emissive: 0xffffff, emissiveIntensity: own, map: map ?? null })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, press, bend?.uniforms)
    if (bend) shader.vertexShader = shader.vertexShader.replace("void main() {", `${bend.declare}\nvoid main() {`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${bend.begin}`)
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `${INK_GLSL}\nvoid main() {`)
      .replace("#include <lights_lambert_fragment>", "#include <lights_lambert_fragment>\nmaterial.diffuseColor = vec3(1.0);")
      .replace("#include <opaque_fragment>", "gl_FragColor = vec4(inkOf(diffuseColor.rgb, dot(outgoingLight, vec3(0.3333)), length(vViewPosition)), 1.0);")
      .replace("#include <tonemapping_fragment>", "")
      .replace("#include <colorspace_fragment>", "")
  }
  material.customProgramCacheKey = () => `ink${bend ? bend.begin : ""}`
  return material
}

/** The far end of the picture: three inks from the ground up, a sun, and stars when there are any. */
export class Sky {
  readonly mesh: THREE.Mesh
  readonly uniforms = {
    uLow: { value: new THREE.Color("#757575") },
    uMid: { value: new THREE.Color("#757575") },
    uTop: { value: new THREE.Color("#757575") },
    /** Heights, as sines, at which the middle and the top inks are reached. */
    uHeights: { value: new THREE.Vector2(0.18, 0.7) },
    uSun: { value: new THREE.Vector3(0, 0.1, -1) },
    uSunColor: { value: new THREE.Color("#ffffff") },
    /** Half-width of the disc in radians, then reach and strength of its halo. */
    uSunSize: { value: new THREE.Vector3(0, 0.4, 0) },
    uStars: { value: 0 },
    uTime: { value: 0 },
    uUnproject: { value: new THREE.Matrix4() },
    uEye: { value: new THREE.Vector3() },
  }

  constructor() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    const material = new THREE.ShaderMaterial({
      uniforms: { ...press, ...this.uniforms },
      depthWrite: false,
      depthTest: false,
      vertexShader: `uniform mat4 uUnproject; varying vec3 vWay; uniform vec3 uEye;
void main() { vec4 far = uUnproject * vec4(position.xy, 1.0, 1.0); vWay = far.xyz / far.w - uEye; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `${INK_GLSL}
varying vec3 vWay; uniform vec3 uLow, uMid, uTop, uSun, uSunColor, uSunSize; uniform vec2 uHeights; uniform float uStars, uTime;
void main() {
  vec3 way = normalize(vWay);
  float n = grainAt(gl_FragCoord.xy, 1.0);
  vec3 color = n < smoothstep(0.0, uHeights.x, way.y) ? uMid : uLow;
  if (n < smoothstep(uHeights.x * 0.8, uHeights.y, way.y)) color = uTop;
  float away = acos(clamp(dot(way, normalize(uSun)), -1.0, 1.0));
  float halo = uSunSize.z * pow(1.0 - smoothstep(0.0, uSunSize.y, away), 1.7);
  if (grainAt(gl_FragCoord.xy, 3.0) < halo) color = mix(color, uSunColor, 0.8);
  if (away < uSunSize.x) color = uSunColor;
  if (uStars > 0.0 && way.y > 0.0) {
    vec3 cell = way * 58.0; vec3 id = floor(cell);
    vec3 r = fract(sin(vec3(dot(id, vec3(12.9, 78.2, 37.7)), dot(id, vec3(39.3, 11.1, 83.1)), dot(id, vec3(73.1, 52.2, 9.1)))) * 43758.5);
    float near = distance(fract(cell), 0.25 + r * 0.5);
    float size = 0.03 + 0.07 * r.x * r.x;
    float seen = step(0.8, r.y) * step(near, size) * step(1.0 - uStars, fract(r.z * 7.0));
    color = mix(color, uGlow, seen * (0.75 + 0.25 * sin(uTime * (0.6 + r.x) + r.y * 40.0)));
  }
  gl_FragColor = vec4(permit(color, color), 1.0);
}`,
    })
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -100
    this.mesh.onBeforeRender = (_, __, camera) => {
      this.uniforms.uUnproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
      this.uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld)
    }
  }
}
