import * as THREE from "three"
import { smoothstep } from "../shared/math.ts"
import { createRandom } from "../shared/random.ts"
import { type Outside, weatherOf } from "./outside.ts"

/** Bare trees, black on nothing, with a thicker one in the middle. */
function createTrees(): THREE.CanvasTexture {
  const surface = document.createElement("canvas")
  surface.width = 2048
  surface.height = 512
  const context = surface.getContext("2d")!
  const random = createRandom(1842)
  context.strokeStyle = "#ffffff"
  context.lineCap = "round"
  const branch = (x: number, y: number, angle: number, length: number, width: number): void => {
    const [tx, ty] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length]
    context.lineWidth = width
    context.beginPath()
    context.moveTo(x, y)
    context.quadraticCurveTo(x + Math.cos(angle + 0.2) * length * 0.5, y + Math.sin(angle + 0.2) * length * 0.5, tx, ty)
    context.stroke()
    if (width < 0.9 || length < 5) return
    const forks = random() < 0.35 ? 3 : 2
    for (let i = 0; i < forks; i++) branch(tx, ty, angle + (i - (forks - 1) / 2) * (0.55 + random() * 0.35) + (random() - 0.5) * 0.3, length * (0.66 + random() * 0.2), width * 0.66)
  }
  for (let i = 0; i < 17; i++) {
    const x = 60 + i * 120 + (random() - 0.5) * 70
    // The path goes through here, and the thick tree stands beside it.
    if (Math.abs(x - 1024) < 150) continue
    branch(x, 512, -Math.PI / 2 + (random() - 0.5) * 0.12, 58 + random() * 48, 8 + random() * 6)
  }
  // Older than the others, and cut short: somebody lives in it.
  context.lineWidth = 46
  context.lineCap = "butt"
  context.beginPath()
  context.moveTo(1106, 512)
  context.lineTo(1106, 356)
  context.stroke()
  context.lineCap = "round"
  for (const [x, y, angle, length, width] of [[1090, 372, -0.62, 46, 10], [1106, 366, -0.05, 58, 11], [1122, 376, 0.6, 48, 9], [1086, 410, -1.05, 34, 5], [1128, 420, 1, 32, 5]]) branch(x, y, -Math.PI / 2 + angle, length, width)
  const texture = new THREE.CanvasTexture(surface)
  // Its edges are cut in the shader: smaller copies would leak there.
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  return texture
}

const VERTEX = /* glsl */ `
varying vec3 vAt;
varying vec3 vEye;
void main() {
  vAt = position;
  vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

/** Looks through the opening: every point is where the line of sight ends up, far behind the furniture. */
const FRAGMENT = /* glsl */ `
uniform vec3 high, low, ground, moonlight;
uniform vec4 moon; // direction x and y, phase, presence
uniform float night, snow, time, floorY;
uniform sampler2D trees;
varying vec3 vAt;
varying vec3 vEye;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float bend(float s) { return 0.95 * sin(s * 0.3) * smoothstep(0.4, 7.0, s) + 0.1 * smoothstep(8.0, 16.0, s); }

/** A row of trees at some distance, one of which is lived in. */
vec4 row(vec3 d, float far, float wide, float shift, float isHome, vec3 sky) {
  vec3 p = vAt + d * ((far + vAt.z) / -d.z);
  vec2 uv = vec2((p.x + shift) / wide + 0.5, (p.y - floorY) / (wide * 0.25));
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  float ink = texture2D(trees, uv).a;
  vec3 color = mix(low * 0.1, sky, 0.12 + far * 0.012);
  // A window, in the trunk of the thick one.
  vec2 w = (uv - vec2(1105.0 / 2048.0, 0.135)) * vec2(wide, wide * 0.25);
  vec2 q = abs(w) - vec2(0.075, 0.1);
  float pane = smoothstep(0.02, 0.0, max(q.x, q.y)) * smoothstep(0.006, 0.016, abs(w.x)) * smoothstep(0.006, 0.016, abs(w.y));
  float glow = exp(-dot(w, w) * 5.0) * (0.35 + 0.65 * night);
  float flicker = 0.93 + 0.07 * sin(time * 2.3) * sin(time * 3.7);
  vec3 lit = vec3(1.0, 0.62, 0.22) * flicker;
  color = mix(color, lit * 2.4, pane * isHome) + lit * glow * 0.75 * isHome;
  return vec4(color, max(ink, max(pane, glow * 0.5) * isHome));
}

void main() {
  vec3 d = normalize(vAt - vEye);
  if (d.z > -0.02) d.z = -0.02;
  vec2 view = d.xy / -d.z;
  float up = d.y / length(d.xz);
  vec3 sky = mix(low, high, pow(clamp(up * 2.1 + 0.02, 0.0, 1.0), 0.62));

  // Stars, only when it is dark enough.
  vec2 grid = view * 78.0;
  float star = step(0.93, hash(floor(grid))) * smoothstep(0.24, 0.0, length(fract(grid) - 0.5 - 0.25 * (vec2(hash(floor(grid) + 3.1), hash(floor(grid) + 7.7)) - 0.5)));
  sky += star * night * (0.5 + 0.5 * sin(time * (1.0 + hash(floor(grid) + 1.0) * 2.0) + hash(floor(grid)) * 40.0)) * vec3(0.8, 0.88, 1.0) * smoothstep(0.02, 0.07, up);

  // The moon, as it is today.
  vec2 m = (view - moon.xy) / 0.0145;
  float r = dot(m, m);
  float edge = cos(moon.z * 6.2831853) * sqrt(max(0.0, 1.0 - m.y * m.y));
  float isLit = moon.z < 0.5 ? smoothstep(edge - 0.06, edge + 0.06, m.x) : smoothstep(-edge + 0.06, -edge - 0.06, m.x);
  float disc = smoothstep(1.02, 0.94, r) * moon.w;
  float seas = 0.62 + 0.38 * smoothstep(0.25, 0.7, noise(m * 1.9 + 4.0) * 0.7 + noise(m * 5.0) * 0.3);
  sky = mix(sky, mix(sky, moonlight * 1.15 * seas, isLit), disc);
  float full = 0.5 - 0.5 * cos(moon.z * 6.2831853);
  sky += (exp(-r * 0.09) * 0.13 * vec3(1.0, 0.95, 0.9) + exp(-r * 0.008) * 0.028 * vec3(0.7, 0.85, 1.2)) * moon.w * full * (0.25 + 0.75 * night);

  vec3 color = sky;
  // Hills, one behind the other.
  float far1 = 0.03 + 0.012 * sin(view.x * 9.1 + 1.0) + 0.004 * sin(view.x * 41.0);
  color = mix(color, mix(ground * 0.7, low, 0.62), smoothstep(0.0012, -0.0012, view.y - far1));
  float far2 = 0.012 + 0.009 * sin(view.x * 13.0 + 3.4) + 0.003 * sin(view.x * 57.0);
  color = mix(color, mix(ground * 0.8, low, 0.3), smoothstep(0.0012, -0.0012, view.y - far2));

  vec4 woods = row(d, 15.0, 19.0, 0.0, 1.0, color);
  if (d.y < 0.0) {
    float t = (floorY - vAt.y) / d.y;
    vec3 p = vAt + d * t;
    float s = -p.z;
    float side = p.x - bend(s);
    float grain = noise(p.xz * vec2(9.0, 5.0)) * 0.6 + noise(p.xz * 27.0) * 0.4;
    vec3 field = ground * (0.72 + 0.5 * grain * (1.0 - 0.55 * snow));
    float path = smoothstep(0.46, 0.3, abs(side) + (grain - 0.5) * 0.12);
    field = mix(field, mix(vec3(0.42, 0.31, 0.2) * (ground.g + 0.25) * 1.3, ground * 0.83, snow), path);
    // Somebody walked away from here.
    float stride = s / 0.62;
    float foot = floor(stride);
    float left = mod(foot, 2.0) * 2.0 - 1.0;
    vec2 print = vec2(side - left * 0.105, (fract(stride) - 0.5) * 0.62);
    float sole = smoothstep(1.0, 0.72, length(print / vec2(0.058, 0.13)));
    float heel = smoothstep(1.0, 0.7, length((print + vec2(0.0, 0.17)) / vec2(0.045, 0.06)));
    field *= 1.0 - 0.62 * max(sole, heel) * smoothstep(17.0, 9.0, s) * step(0.35, s);
    // The light of the window lies on the ground around it.
    field += vec3(1.0, 0.56, 0.2) * 0.3 * exp(-pow(length(vec2(p.x - 0.75, s - 14.2)), 2.0) * 0.35) * (0.3 + 0.7 * night);
    vec3 far = mix(field, mix(ground, low, 0.4), 1.0 - exp(-s * 0.032));
    if (s < 26.0) color = far;
    if (s < 15.0) woods.a = 0.0;
  }
  color = mix(color, woods.rgb, clamp(woods.a, 0.0, 1.0));
  vec4 near = row(d, 7.0, 15.0, 3.45, 0.0, color * 0.5);
  float isNear = d.y < 0.0 ? step(7.0, -(vAt.z + d.z * (floorY - vAt.y) / d.y)) : 1.0;
  color = mix(color, near.rgb * 0.5, near.a * isNear);
  // Snow is falling, or something like it.
  for (int i = 0; i < 3; i++) {
    float depth = 9.0 + float(i) * 7.0;
    vec2 cell = view * depth + vec2(sin(time * 0.3 + float(i)) * 0.3, time * (0.5 + float(i) * 0.16));
    vec2 id = floor(cell);
    float flake = smoothstep(0.055 - float(i) * 0.008, 0.015, length(fract(cell) - 0.5 - 0.34 * (vec2(hash(id), hash(id + 9.0)) * 2.0 - 1.0))) * step(0.45, hash(id + 5.0));
    color += flake * snow * (ground + low) * 0.62;
  }
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** What is behind the door: not the inside of the furniture. */
export function createDoorway(width: number, height: number): { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; show(outside: Outside, isWide: boolean): THREE.Color; update(time: number): void } {
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      high: { value: new THREE.Color() },
      low: { value: new THREE.Color() },
      ground: { value: new THREE.Color() },
      moonlight: { value: new THREE.Color(1, 0.97, 0.88) },
      moon: { value: new THREE.Vector4(0, 0.3, 0.5, 1) },
      night: { value: 0 },
      snow: { value: 0 },
      time: { value: 0 },
      floorY: { value: -height / 2 - 0.02 },
      trees: { value: createTrees() },
    },
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
  return {
    mesh,
    show(outside, isWide) {
      const { high, low, ground, light, night, snow } = weatherOf(outside)
      const { uniforms } = material
      uniforms.high.value.setRGB(...high)
      uniforms.low.value.setRGB(...low)
      uniforms.ground.value.setRGB(...ground)
      uniforms.night.value = night
      uniforms.snow.value = snow
      // An opening is narrow: the moon is as high as it can be there, between the branches, when it is up.
      const side = Math.sin((outside.moonAzimuth * Math.PI) / 180) * 0.018
      uniforms.moon.value.set((isWide ? 0.052 : -0.03) + side, 0.042 + 0.036 * smoothstep(0, 45, outside.moon), outside.phase, smoothstep(-1, 3, outside.moon) * (0.35 + 0.65 * night))
      return new THREE.Color().setRGB(...light)
    },
    update: (time) => void (material.uniforms.time.value = time),
  }
}
