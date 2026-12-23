import * as THREE from "three"
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js"
import type { Uniforms } from "./battle-light.ts"

const PLAIN = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }"

/**
 * Eight slices of a disc around each point: the calmest ones give the colour. Edges stay sharp, the rest becomes strokes.
 * What each neighbour counts for in each slice is worked out here, once and for all.
 */
function brush(radius: number): string {
  const [zeta, slices] = [2 / radius, 8]
  const eta = (zeta + 0.8365) / 0.3003
  const lines: string[] = []
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      const [u, v] = [x / radius, y / radius]
      if (u * u + v * v > 1.05) continue
      const weights = Array.from({ length: slices }, (_, k) => {
        const angle = (k * Math.PI * 2) / slices
        const [along, across] = [u * Math.cos(angle) + v * Math.sin(angle), v * Math.cos(angle) - u * Math.sin(angle)]
        return Math.max(0, along + zeta - eta * across * across) ** 2
      })
      const share = Math.exp(-3.125 * (u * u + v * v)) / weights.reduce((sum, weight) => sum + weight, 1e-9)
      lines.push(`c = tap(vec2(${x}.0, ${y}.0) * step_); d = c * c;`)
      weights.forEach((weight, k) => { if (weight * share > 1e-4) lines.push(`m${k} += c * ${(weight * share).toFixed(5)}; s${k} += d * ${(weight * share).toFixed(5)};`) })
    }
  }
  const all = Array.from({ length: slices }, (_, k) => k)
  return `vec4 tap(vec2 shift) { return vec4(min(texture2D(tPicture, vUv + shift).rgb, vec3(6.0)), 1.0); }
void weigh(vec4 m, vec4 s, inout vec4 sum) { vec3 mean = m.rgb / m.a, spread = abs(s.rgb / m.a - mean * mean); float noise = dot(spread, vec3(90.0)) / (0.004 + dot(mean, mean)); noise *= noise; float w = 1.0 / (1.0 + noise * noise) + 1e-6; sum += vec4(mean * w, w); }
vec3 brushed(float size) {
  vec2 step_ = size * uPixel * ${(4 / radius).toFixed(3)}; vec4 c, d, sum = vec4(0.0); vec4 ${all.map((k) => `m${k} = vec4(0.0), s${k} = vec4(0.0)`).join(", ")};
  ${lines.join("\n  ")}
  ${all.map((k) => `weigh(m${k}, s${k}, sum);`).join(" ")}
  return sum.rgb / sum.a;
}`
}

/** The most points that are painted. A brush does not need more, even on the sharpest screens. */
const MOST = 1.75e6
/** How many points his lamp sees across, and how wide it looks. */
const [SHADE, REACH] = [1024, 1.15]

/** What the lamp above him sees: whatever is hidden from it is in the shade. */
export class Shade {
  private readonly target = new THREE.WebGLRenderTarget(SHADE, SHADE, { type: THREE.UnsignedByteType, depthTexture: new THREE.DepthTexture(SHADE, SHADE) })
  private readonly scene = new THREE.Scene()
  private readonly lamp = new THREE.OrthographicCamera(-REACH, REACH, REACH, -REACH, 0, 5)
  private readonly uniforms: Uniforms

  constructor(uniforms: Uniforms, meshes: THREE.Object3D[]) {
    this.uniforms = uniforms
    this.scene.add(...meshes)
    uniforms.uShade.value = this.target.depthTexture
  }

  render(renderer: THREE.WebGLRenderer): void {
    const { lamp, uniforms, target } = this
    const [key, him] = [uniforms.uKey.value, uniforms.uHim.value]
    lamp.position.copy(key).sub(him).normalize().multiplyScalar(2.5).add(him)
    lamp.lookAt(him)
    lamp.updateMatrixWorld()
    uniforms.uShadeView.value.multiplyMatrices(lamp.projectionMatrix, lamp.matrixWorldInverse)
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(this.scene, lamp)
  }
}

/**
 * The hall is not shown as it is rendered: it is painted again, with a brush whose size follows what it paints, and drawn
 * over with thin lines. It is written where it stands, so that whatever comes next, such as rain, falls behind and in front of it.
 */
export class Canvas {
  readonly mesh: THREE.Mesh
  readonly scene = new THREE.Scene()
  /** What is rendered, then what is painted from it. */
  private readonly sheet = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4, count: 2 })
  private readonly painted = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false })
  private readonly size = new THREE.Vector2()
  private isNew = true

  constructor(shade: Shade, isSmall: boolean) {
    const lens = { uPixel: { value: new THREE.Vector2() }, uFocal: { value: 1 }, uUnit: { value: 1 } }
    const painter = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tPicture: { value: this.sheet.textures[0] }, tInk: { value: this.sheet.textures[1] }, ...lens }, depthTest: false, depthWrite: false,
      vertexShader: PLAIN, fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tPicture, tInk; uniform vec2 uPixel; uniform float uFocal, uUnit;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft21(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y); }
vec4 inkAt(vec2 shift) { vec4 i = texture2D(tInk, vUv + shift * uPixel); if (i.a <= 0.01) i.a = 60.0; return i; }
${brush(isSmall ? 2 : 3)}
void main() {
  vec4 here = inkAt(vec2(0.0)); float far = here.a;
  // A wide brush far away, where only masses matter; a fine one for faces.
  float face = uFocal * 0.0021 / far; float size = clamp(max(min(face, 1.7 * uUnit), uUnit * 1.5 * smoothstep(5.0, 8.0, far)), 0.0, 3.0 * uUnit) * min(1.25, texture2D(tPicture, vUv).a);
  vec3 color = size > 0.3 ? brushed(size) : texture2D(tPicture, vUv).rgb;
  // Lines, where something stands in front of something else
  float wide = uUnit * (0.75 + 0.55 * soft21(vUv / uPixel / uUnit / 34.0)); vec4 a = inkAt(vec2(wide, 0.0)), b = inkAt(vec2(-wide, 0.0)), c = inkAt(vec2(0.0, wide)), d = inkAt(vec2(0.0, -wide));
  float h = 1.0 / far; float bend = max(abs(1.0 / a.a + 1.0 / b.a - 2.0 * h), abs(1.0 / c.a + 1.0 / d.a - 2.0 * h)) * far;
  vec4 near = a; if (b.a < near.a) near = b; if (c.a < near.a) near = c; if (d.a < near.a) near = d; if (here.a <= near.a) near = here;
  float edge = smoothstep(0.012, 0.04, bend) * (0.55 + 0.45 * soft21(vUv / uPixel / uUnit / 21.0 + 7.0));
  gl_FragColor = vec4(mix(color, near.rgb, edge), far);
}`,
    }))
    const paper = { tPainted: { value: this.painted.texture }, uNear: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2() } }
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: paper, depthFunc: THREE.AlwaysDepth, vertexShader: PLAIN,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tPainted; uniform vec2 uNear, uSize;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft21(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y); }
void main() {
  vec4 here = texture2D(tPainted, vUv); vec2 grain = vUv * uSize;
  gl_FragColor = vec4(here.rgb * (0.955 + 0.09 * soft21(grain * 0.55) * (0.6 + 0.4 * soft21(grain * vec2(0.09, 0.4)))), 1.0); gl_FragDepth = clamp((uNear.x * -here.a + uNear.y) / here.a * 0.5 + 0.5, 0.0, 1.0);
}`,
    }))
    this.mesh.renderOrder = -20
    this.mesh.onBeforeRender = (renderer, _, camera) => {
      const target = renderer.getRenderTarget()
      const { autoUpdate } = renderer.shadowMap
      renderer.shadowMap.autoUpdate = false
      if (target) this.size.set(target.width, target.height)
      else renderer.getDrawingBufferSize(this.size)
      paper.uSize.value.copy(this.size).multiplyScalar(900 / this.size.y)
      const share = Math.min(1, Math.sqrt(MOST / (this.size.x * this.size.y)))
      const [width, height] = [Math.ceil(this.size.x * share), Math.ceil(this.size.y * share)]
      if (this.sheet.width !== width || this.sheet.height !== height) for (const one of [this.sheet, this.painted]) one.setSize(width, height)
      const { elements } = camera.projectionMatrix
      paper.uNear.value.set(elements[10], elements[14])
      lens.uPixel.value.set(1 / width, 1 / height)
      lens.uFocal.value = (elements[5] * height) / 2
      lens.uUnit.value = Math.max(0.6, height / 900)
      // The first time is slow whatever happens: everything is drawn then, while nobody looks.
      const hidden: THREE.Object3D[] = []
      if (this.isNew) this.scene.traverse((object) => void (object.visible || (hidden.push(object), (object.visible = true))))
      this.isNew = false
      shade.render(renderer)
      renderer.setRenderTarget(this.sheet)
      renderer.clear()
      renderer.render(this.scene, camera)
      for (const object of hidden) object.visible = false
      renderer.setRenderTarget(this.painted)
      painter.render(renderer)
      renderer.setRenderTarget(target)
      renderer.shadowMap.autoUpdate = autoUpdate
    }
  }
}
