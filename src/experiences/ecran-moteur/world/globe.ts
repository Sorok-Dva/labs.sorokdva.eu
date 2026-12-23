import * as THREE from "three"
import { FRANCE } from "./france.ts"
import { NOISE, STREETS } from "./glsl.ts"
import { readMap } from "./maps.ts"
import { keep } from "./things/thing.ts"

export const EARTH_RADIUS = 6.371e6
const RADIANS = Math.PI / 180

/** Direction of a place on a globe whose maps start at 180° W. */
export function toward(latitude: number, longitude: number, target = new THREE.Vector3()): THREE.Vector3 {
  const [lat, lon] = [latitude * RADIANS, longitude * RADIANS]
  return target.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon))
}

const VERTEX = "varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"

/** The ray from the eye is followed down to the sphere: exact whatever the altitude, when triangles would show. */
const GROUND = /* glsl */ `
uniform sampler2D ground; uniform sampler2D lights; uniform sampler2D clouds; uniform sampler2D europe; uniform sampler2D europeLights;
uniform sampler2D france; uniform sampler2D franceLights; uniform sampler2D franceHeights; uniform sampler2D outline;
uniform vec3 eye; uniform vec3 sun; uniform float time; uniform float height; uniform float country; uniform float lit; varying vec3 vAt;
${NOISE}
${STREETS}
float inside(vec2 at, float soft) { vec2 e = smoothstep(vec2(0.0), vec2(soft), at) * smoothstep(vec2(0.0), vec2(soft), 1.0 - at); return e.x * e.y; }
/** The three sets of pictures do not have the same sea: it is painted again. */
float seaOf(vec3 c) { return smoothstep(0.0, 0.05, c.b - max(c.r, c.g) * 1.02); }
void main() {
  vec3 d = normalize(vAt - eye);
  float b = dot(eye, d); float c = dot(eye, eye) - 1.0;
  float t = -b - sqrt(max(0.0, b * b - c));
  vec3 n = normalize(eye + d * t);
  float lat = asin(clamp(n.y, -1.0, 1.0)); float lon = atan(-n.z, n.x);
  vec2 at = vec2(lon / 6.2831853 + 0.5, lat / 3.1415927 + 0.5);
  float other = fract(at.x + 0.5) - 0.5; vec2 uv = vec2(fwidth(at.x) <= fwidth(other) + 1e-6 ? at.x : other, at.y);
  vec2 deg = vec2(lon, lat) * 57.29578;
  vec3 east = normalize(vec3(n.z, 0.0, -n.x)); vec3 north = cross(n, east);
  vec2 inEurope = (deg - vec2(-25.0, 28.0)) / vec2(70.0, 40.0); float isEurope = inside(inEurope, 0.06);
  vec2 inFrance = (deg - vec2(-5.3, 41.2)) / vec2(15.0, 10.0); float isFrance = inside(inFrance, 0.05);
  vec3 soil = texture2D(ground, uv).rgb; float sea = seaOf(soil);
  float town = max(0.0, texture2D(lights, uv).r - 0.17) / 0.83;
  if (isEurope > 0.0) {
    vec3 finer = texture2D(europe, inEurope).rgb;
    soil = mix(soil, finer, isEurope); sea = mix(sea, seaOf(finer), isEurope);
    town = mix(town, max(0.0, texture2D(europeLights, inEurope).r - 0.06) / 0.94, isEurope);
  }
  vec3 bump = n; vec2 border = vec2(0.0);
  if (isFrance > 0.0) {
    vec3 finest = texture2D(france, inFrance).rgb;
    soil = mix(soil, finest * 1.25, isFrance); sea = mix(sea, seaOf(finest), isFrance);
    town = mix(town, texture2D(franceLights, inFrance).r, isFrance);
    vec2 e = vec2(1.0 / 768.0, 1.0 / 744.0);
    vec2 slope = vec2(texture2D(franceHeights, inFrance + vec2(e.x, 0)).r - texture2D(franceHeights, inFrance - vec2(e.x, 0)).r, texture2D(franceHeights, inFrance + vec2(0, e.y)).r - texture2D(franceHeights, inFrance - vec2(0, e.y)).r);
    bump = normalize(n - (east * slope.x + north * slope.y) * 2.4 * isFrance * (1.0 - sea));
    border = texture2D(outline, inFrance).rg * isFrance;
  }
  soil = mix(vec3(dot(soil, vec3(0.3, 0.6, 0.1))), soil, 0.82);
  soil = mix(soil, vec3(0.010, 0.030, 0.075), sea);
  float day = dot(n, sun); float slant = max(0.0, dot(bump, sun));
  // Low light is warm, and goes a long way over the edge of the night.
  vec3 warmth = mix(vec3(1.0, 0.46, 0.20), vec3(1.0, 0.96, 0.90), smoothstep(-0.02, 0.34, day));
  float dusk = smoothstep(-0.20, 0.10, day);
  vec3 color = soil * (warmth * slant * 3.1 + vec3(0.10, 0.17, 0.34) * dusk * 0.55 + vec3(0.006, 0.009, 0.018));
  float glint = pow(max(0.0, dot(reflect(d, n), sun)), 90.0) * sea;
  color += vec3(1.0, 0.72, 0.45) * glint * 3.0;

  float cloudy = texture2D(clouds, uv + vec2(time * 0.00006, 0.0)).r;
  float wisps = fbm3(n * 260.0); cloudy = smoothstep(0.16, 0.95, cloudy + (wisps - 0.45) * 0.28 * smoothstep(0.05, 0.4, cloudy));
  // Fine weather over the country, for once.
  vec2 off = (deg - vec2(2.4, 46.6)) * vec2(0.69, 1.0); cloudy *= 1.0 - 0.96 * exp(-dot(off, off) / 62.0);
  vec3 lamp = mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.80, 0.52), smoothstep(0.25, 0.9, town));
  float fine = 1.0 - smoothstep(0.00015, 0.0009, fwidth(n.x) + fwidth(n.y) + fwidth(n.z));
  float grain = mix(1.0, 0.30 + 2.6 * pow(noise(n * 5200.0), 3.0), fine);
  float night = 1.0 - smoothstep(0.04, 0.26, day);
  // From low enough, the lights are streets.
  float low = smoothstep(0.036, 0.009, height) * isFrance;
  vec3 glow = lamp * (town * town * mix(1.9, 4.0, smoothstep(0.03, 0.2, height)) + town * 0.35) * grain;
  if (low > 0.0) { vec2 km = (deg - vec2(2.2525, 48.8575)) * vec2(73.2, 111.2); glow = mix(glow, streets(km, smoothstep(0.04, 0.70, town), length(fwidth(km)) * 0.7) * mix(1.7, 0.8, smoothstep(0.02, 0.006, height)), low); }
  // One town after the other, for the film: the largest ones first.
  color += glow * night * (1.0 - cloudy * 0.8) * smoothstep(1.0 - lit, 1.06 - lit * 0.9, town * 0.85 + noise(n * 60.0) * 0.15 + 0.02);
  // The country itself stands out a little from its neighbours, as on a map.
  color *= mix(1.0, mix(mix(0.42, 1.0, sea), 1.22, border.r), country);
  color += vec3(0.62, 0.80, 1.0) * border.g * country * 0.30;
  color = mix(color, vec3(0.92, 0.95, 1.0) * (warmth * max(0.0, day + 0.04) * 1.75 + vec3(0.05, 0.07, 0.13) * dusk * 0.6 + vec3(0.004, 0.006, 0.012)), cloudy * 0.86);
  // The air in between: thicker towards the horizon.
  float facing = max(0.0, dot(-d, n));
  float air = 1.0 - exp(-0.10 / (facing + 0.09) * min(1.0, height * 90.0));
  vec3 blue = mix(vec3(0.03, 0.06, 0.16), vec3(0.20, 0.44, 0.95), smoothstep(-0.10, 0.45, day)) + vec3(1.0, 0.36, 0.10) * exp(-pow(day * 7.0, 2.0)) * 0.28;
  color = mix(color, blue * smoothstep(-0.32, 0.30, day) * 0.95, air * 0.72);
  gl_FragColor = vec4(color, 1.0);
}`

const AIR = /* glsl */ `
uniform vec3 eye; uniform vec3 sun; varying vec3 vAt;
void main() {
  vec3 d = normalize(vAt - eye);
  float ahead = -dot(eye, d); vec3 low = ahead > 0.0 ? eye + d * ahead : eye;
  float over = length(low) - 1.0; vec3 n = normalize(low);
  float day = dot(n, sun);
  float deep = exp(-max(0.0, over) / 0.0032) * (ahead > 0.0 ? 1.0 : 0.5);
  float high = exp(-max(0.0, over) / 0.0085) * (ahead > 0.0 ? 1.0 : 0.5);
  float lit = smoothstep(-0.26, 0.32, day);
  vec3 color = mix(vec3(0.06, 0.13, 0.42), vec3(0.24, 0.54, 1.0), smoothstep(-0.1, 0.5, day)) * high * (0.03 + lit * 1.05);
  color += mix(vec3(1.0, 0.34, 0.08), vec3(0.75, 0.90, 1.0), smoothstep(0.0, 0.40, day)) * deep * (0.015 + lit * 1.0);
  // A thin green light, that the air gives by itself.
  color += vec3(0.10, 0.34, 0.12) * exp(-pow((over - 0.0145) / 0.0016, 2.0)) * 0.10 * (1.0 - lit);
  gl_FragColor = vec4(color, 1.0);
}`

/** The shape of the country, then its borders and its coasts, over the area of its maps. */
function drawOutline(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 1024
  const pen = canvas.getContext("2d")!
  pen.fillStyle = "#000"
  pen.fillRect(0, 0, 1024, 1024)
  pen.globalCompositeOperation = "lighter"
  pen.lineJoin = "round"
  for (const ring of FRANCE) {
    pen.beginPath()
    for (let i = 0; i < ring.length; i += 2) pen.lineTo((ring[i] / 10000) * 1024, (1 - ring[i + 1] / 10000) * 1024)
    pen.closePath()
    pen.fillStyle = "#f00"
    pen.fill()
    for (const [wide, tone] of [[7, "#002800"], [2.2, "#00a000"]] as const) {
      pen.lineWidth = wide
      pen.strokeStyle = tone
      pen.stroke()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 8
  return texture
}

/** The Earth, one unit in radius, with its night, its towns, its clouds and its air. */
export class Globe {
  readonly group = new THREE.Group()
  private readonly uniforms = {
    ground: { value: readMap("earthGround") }, lights: { value: readMap("earthLights") }, clouds: { value: readMap("earthClouds") }, europe: { value: readMap("europeGround") }, europeLights: { value: readMap("europeLights") },
    france: { value: readMap("franceGround") }, franceLights: { value: readMap("franceLights") }, franceHeights: { value: readMap("franceHeights") }, outline: { value: drawOutline() },
    eye: { value: new THREE.Vector3(0, 0, 3) }, sun: { value: new THREE.Vector3(1, 0, 0) }, time: { value: 0 }, height: { value: 1 }, country: { value: 0 }, lit: { value: 1 },
  }

  constructor(detail: number) {
    const columns = detail < 1 ? 160 : 320
    const ground = new THREE.Mesh(new THREE.SphereGeometry(1, columns, columns / 2), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: GROUND }))
    const air = new THREE.Mesh(
      new THREE.SphereGeometry(1.045, columns, columns / 2),
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: AIR, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    )
    keep(this.group, this.uniforms.outline.value)
    this.group.add(ground, air)
  }

  /** `eye` is where the eye is, in the space of the globe, and `sun` where the light comes from. `country` lights up the outline of France, `lit` is the share of the towns that have their lights on. */
  update(eye: THREE.Vector3, sun: THREE.Vector3, time: number, country: number, lit: number): void {
    this.uniforms.lit.value = lit
    this.uniforms.eye.value.copy(eye)
    this.uniforms.sun.value.copy(sun)
    this.uniforms.time.value = time
    this.uniforms.height.value = eye.length() - 1
    this.uniforms.country.value = country
  }
}
