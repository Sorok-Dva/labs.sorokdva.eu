import * as THREE from "three"
import { smoothstep, TAU } from "../../../shared/math.ts"
import { createRandom } from "../../../shared/random.ts"
import { RAY, shining, Sketch } from "./optics.ts"

/**
 * The first seconds, seen from the only place there is: inside. Nothing bursts from a point somewhere ahead,
 * everything goes off everywhere at once, and rushes past.
 */
const BURST = /* glsl */ `
uniform float since; uniform float flow; uniform float heat; uniform vec4 seeds[7];
float ridge(vec3 p) { return 1.0 - abs(noise(p) * 2.0 - 1.0); }
void main() {
  vec3 d = ray(); vec3 color = vec3(0.0); float clear = 1.0;
  vec3 hot = mix(vec3(1.0, 0.38, 0.30), vec3(1.0, 0.47, 0.09), smoothstep(0.10, 0.34, heat)); hot = mix(hot, vec3(0.62, 0.82, 1.0), smoothstep(0.50, 0.92, heat)); vec3 cold = mix(vec3(0.13, 0.04, 0.46), vec3(0.62, 0.07, 0.16), smoothstep(0.14, 0.55, heat));
  // Layers of fire, drawn out by speed. They change slowly wherever one looks, for nothing to flicker: it is the sparks that tell how fast it goes.
  for (float i = 0.0; i < 13.0; i++) {
    float far = 0.40 * pow(1.40, i); vec3 p = d * far; float near = 1.0 / (1.0 + far * 0.35);
    vec3 q = vec3(p.xy, p.z * mix(0.30, 0.05, heat)) * (0.40 + near * 1.0); q.z -= flow * (0.6 + near * 0.6); q.xy += (vec2(noise(q * 0.7 + 3.0), noise(q * 0.7 + 21.0)) - 0.5) * 1.9;
    float body = fbm3(q); float fine = ridge(q * vec3(4.6, 4.6, 1.2) + 2.0); float vein = pow(ridge(q * vec3(1.9, 1.9, 0.9) + 9.0), 10.0) * (0.15 + fine * fine * 1.2); float gap = smoothstep(0.42, 0.74, body);
    vec3 lit = cold * gap * (0.12 + fine * 0.62) + hot * (vein * 2.7 * (0.12 + gap) + gap * gap * pow(fine, 4.0) * 1.9) * (0.45 + heat * 1.3);
    color += lit * clear * 0.50; clear *= 1.0 - gap * 0.45;
  }
  // Each place has its own wave. They run into each other, and into us.
  for (int i = 0; i < 7; i++) {
    float wide = max(0.0, since - seeds[i].w) * 7.5; float along = dot(d, seeds[i].xyz); float off = length(cross(d, seeds[i].xyz)); float torn = noise(d * 9.0 + float(i) * 5.0);
    float edge = (off - wide * (0.86 + torn * 0.28)) / (0.03 + wide * 0.035); color += hot * exp(-edge * edge) * pow(noise(d * 16.0 + float(i) * 9.0), 2.0) * 1.7 * smoothstep(0.0, 1.2, along) * step(0.001, wide) * exp(-wide * 0.30);
  }
  // Fire, and between two tongues of fire nothing at all.
  float level = dot(color, vec3(0.35, 0.45, 0.20)); color *= mix(0.16, 1.15, smoothstep(0.10, 0.80, level));
  // One blow of light, that comes from every side, and never comes back.
  float blow = smoothstep(0.0, 0.09, since) * exp(-max(0.0, since - 0.10) * 7.5); color = color * smoothstep(0.0, 0.14, since) * (0.80 + heat * 0.45) + mix(vec3(1.0, 0.93, 0.86), vec3(0.86, 0.93, 1.0), heat) * blow * 3.0;
  gl_FragColor = vec4(color, 1.0);
}`

/** Something that goes past, drawn from where it was to where it is. */
const STREAK_VERTEX = /* glsl */ `
uniform float gone; uniform float speed; uniform float level; uniform float heat; uniform float thin; uniform float aspect; attribute vec3 place; attribute vec3 kind; varying vec3 vTint; varying vec2 vAt;
void main() {
  float z = mod(place.z + gone * (0.7 + kind.y * 0.6), 34.0) - 32.0; float long_ = 0.02 + speed * (0.018 + kind.y * 0.030);
  vec4 a = projectionMatrix * modelViewMatrix * vec4(place.xy, min(z, -0.12), 1.0); vec4 b = projectionMatrix * modelViewMatrix * vec4(place.xy, min(z - long_, -0.14), 1.0);
  vec2 way = (a.xy / a.w - b.xy / b.w) * vec2(aspect, 1.0); float length_ = length(way); way = length_ > 1e-5 ? way / length_ : vec2(1.0, 0.0);
  float wide = max(thin, (0.0035 + kind.x * kind.x * 0.030) / max(0.25, a.w)); vec4 at = mix(b, a, position.y + 0.5);
  at.xy += (vec2(-way.y, way.x) * position.x * 2.0 + way * position.y * 2.0) * wide * at.w * vec2(1.0 / aspect, 1.0);
  gl_Position = at; vAt = position.xy * 2.0;
  vec3 warm = kind.z < 0.40 ? vec3(1.0, 0.62, 0.26) : kind.z < 0.62 ? vec3(1.0, 0.36, 0.50) : kind.z < 0.84 ? vec3(0.62, 0.52, 1.0) : vec3(0.42, 0.80, 1.0);
  vTint = mix(warm, vec3(1.0, 0.97, 0.94), smoothstep(0.45, 1.0, heat) * 0.8) * level * (0.5 + kind.x * 1.6) * smoothstep(-32.0, -22.0, z) * smoothstep(-0.1, -0.7, z) * min(1.0, 0.35 + wide / thin * 0.25);
}`
const STREAK_FRAGMENT = "varying vec3 vTint; varying vec2 vAt; void main() { float across = 1.0 - abs(vAt.x); float along = smoothstep(-1.0, 0.7, vAt.y) * smoothstep(1.0, 0.86, vAt.y); gl_FragColor = vec4(vTint * across * across * along, 1.0); }"
const STREAKS = 3400

export class Bang {
  readonly streaks: THREE.Mesh
  readonly texel: THREE.IUniform<THREE.Vector2>
  private readonly sketch: Sketch
  private readonly own = { since: { value: 0 }, gone: { value: 0 }, flow: { value: 0 }, heat: { value: 1 } }
  private readonly run = { speed: { value: 0 }, level: { value: 0 }, thin: { value: 0.002 }, aspect: { value: 1 } }

  constructor(sight: Record<string, THREE.IUniform>) {
    const random = createRandom(1380)
    // Where the first waves come from: anywhere but straight ahead.
    const seeds = Array.from({ length: 7 }, (_, i) => {
      const [turn, off] = [i * 2.4 + 0.7, 0.7 + random() * 2.6]
      return new THREE.Vector4(Math.cos(turn) * off * 1.5, Math.sin(turn) * off, -2.2 - random() * 4, random() * 0.22)
    })
    this.sketch = new Sketch(`${RAY}\n${BURST}`, { ...sight, ...this.own, seeds: { value: seeds } }, 0.5)
    this.texel = this.sketch.texel
    const geometry = new THREE.InstancedBufferGeometry()
    const quad = new THREE.PlaneGeometry(1, 1)
    geometry.index = quad.index
    geometry.setAttribute("position", quad.getAttribute("position"))
    const [places, kinds] = [new Float32Array(STREAKS * 3), new Float32Array(STREAKS * 3)]
    for (let i = 0; i < STREAKS; i++) {
      const [turn, off] = [random() * TAU, 0.10 + random() ** 0.75 * 9]
      places.set([Math.cos(turn) * off, Math.sin(turn) * off, random() * 34], i * 3)
      kinds.set([random() ** 2.2, random(), random()], i * 3)
    }
    geometry.setAttribute("place", new THREE.InstancedBufferAttribute(places, 3))
    geometry.setAttribute("kind", new THREE.InstancedBufferAttribute(kinds, 3))
    geometry.instanceCount = STREAKS
    this.streaks = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ ...shining, side: THREE.DoubleSide, depthTest: false, uniforms: { ...this.run, gone: this.own.gone, heat: this.own.heat }, vertexShader: STREAK_VERTEX, fragmentShader: STREAK_FRAGMENT }))
    this.streaks.frustumCulled = false
  }

  get texture(): THREE.Texture {
    return this.sketch.texture
  }

  setSize(width: number, height: number): void {
    this.sketch.setSize(width, height)
  }

  draw(renderer: THREE.WebGLRenderer): void {
    if (this.streaks.visible) this.sketch.draw(renderer)
  }

  /** `since` is the time since everything began, in seconds of film. */
  update(since: number, aspect: number, pixels: number, isSeen: boolean): void {
    const { own, run, streaks } = this
    own.since.value = since
    // As fast as it will ever be, then slower and slower: it never quite stops.
    own.gone.value = 54 * (1 - Math.exp(-since / 0.95)) + since * 1.6
    own.flow.value = 1.1 * (1 - Math.exp(-since / 0.9)) + since * 0.30
    run.speed.value = (54 / 0.95) * Math.exp(-since / 0.95) + 1.6
    own.heat.value = Math.exp(-since * 0.62)
    run.level.value = smoothstep(0.02, 0.2, since) * smoothstep(5.4, 3, since) * 2.6
    run.thin.value = 1.5 / pixels
    run.aspect.value = aspect
    streaks.visible = isSeen
  }
}
