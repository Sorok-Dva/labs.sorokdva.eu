import * as THREE from "three"
import { INK_GLSL, ink, press } from "../ink.ts"
import { type Bone, BONES, createBones, type Joints, MELT, placeBones, standingJoints, TAIL } from "./anatomy.ts"
import { type Breathe, growSkin } from "./skin.ts"

/** What the face does, apart from pointing somewhere. */
export interface Face {
  /** 0 closed, 1 wide open. */
  lids: number
  /** 0 a slit, 1 all black. */
  pupils: number
  /** Where the eyes look, away from the direction of the head, in radians. */
  glance: THREE.Vector2
  /** Left then right: 0 forward, 1 turned all the way back. */
  ears: [number, number]
  /** 0 upright, 1 pressed against the head. */
  flat: number
  /** A quick quiver of the nose and whiskers. */
  sniff: number
}

const WEAR_GLSL = /* glsl */ `
attribute vec4 holds, grips;
uniform vec4 uA[${BONES}], uB[${BONES}], uFrames[${BONES * 3}], uHair[${Math.ceil(BONES / 4)}];
/** Follows the bones, then settles on the flesh around them. */
vec3 wear(out vec3 n, out vec3 comb, out float hair) {
  vec3 p = vec3(0.0);
  vec4 rest = vec4(position, 1.0);
  for (int h = 0; h < 4; h++) {
    int f = int(holds[h] + 0.5) * 3;
    p += grips[h] * vec3(dot(uFrames[f], rest), dot(uFrames[f + 1], rest), dot(uFrames[f + 2], rest));
  }
  for (int step = 0; step < 4; step++) {
    float sum = 1e-20; n = vec3(0.0); comb = vec3(0.0); hair = 0.0;
    for (int i = 0; i < ${BONES}; i++) {
      vec3 along = uB[i].xyz - uA[i].xyz, to = p - uA[i].xyz;
      float size = max(dot(along, along), 1e-6);
      float h = clamp(dot(to, along) / size, 0.0, 1.0);
      vec3 away = to - along * h;
      float far = length(away);
      float weight = exp(-(far - mix(uA[i].w, uB[i].w, h)) / ${MELT.toFixed(4)});
      sum += weight; n += weight * away / max(far, 1e-4); comb += weight * along / sqrt(size); hair += weight * uHair[i / 4][i % 4];
    }
    hair /= sum; comb /= sum; n = normalize(n);
    if (step < 3) p += n * clamp(${MELT.toFixed(4)} * log(sum), -0.25, 0.25);
  }
  // Where a limb begins, hair still follows the back.
  comb += normalize(uB[1].xyz - uA[0].xyz) * 0.55 - vec3(0.0, 0.2, 0.0);
  comb -= n * dot(comb, n);
  return p;
}
`

const [toRest, toPose, zAxis, xAxis, yAxis, reference] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]

function frameOf(bone: Bone, side: THREE.Vector3, target: THREE.Matrix4, stretch: number): THREE.Matrix4 {
  zAxis.copy(bone.b).sub(bone.a).normalize()
  xAxis.copy(side).addScaledVector(zAxis, -side.dot(zAxis)).normalize()
  yAxis.crossVectors(zAxis, xAxis)
  return target.makeBasis(xAxis, yAxis, zAxis.multiplyScalar(stretch)).setPosition(bone.a)
}

/** Which way is right, for the twist of each bone. */
function sideOf(joints: Joints, i: number): THREE.Vector3 {
  if (i === 0 || i === 2) return joints.chestSide
  if (i === 1 || i >= BONES - TAIL) return joints.hipSide
  if (i < 9) return reference.set(1, 0, 0).applyQuaternion(joints.gaze)
  return (i - 9) % 7 < 3 ? joints.chestSide : joints.hipSide
}

/** One ear, curved like a leaf: its tip up, its hollow forward. */
function createEar(): THREE.BufferGeometry {
  const [rows, columns] = [14, 12]
  const positions: number[] = []
  const shades: number[] = []
  const index: number[] = []
  for (let r = 0; r <= rows; r++) {
    const v = r / rows
    const width = 0.225 * Math.sqrt(1 - v) * (1 - v * 0.25) * (v > 0.96 ? 0.6 : 1) + 0.004
    for (let c = 0; c <= columns; c++) {
      const u = (c / columns) * 2 - 1
      positions.push(u * width, v * 0.44 - 0.1, -Math.sqrt(1 - u * u * 0.98) * width * 0.75 - v * v * 0.05)
      // Darker inside, near the skull, and along the edges.
      const shade = 0.42 + 0.58 * Math.min(1, v * 1.5) * (1 - u ** 4 * 0.35)
      shades.push(shade, shade, shade)
      if (r < rows && c < columns) {
        const at = r * (columns + 1) + c
        index.push(at, at + 1, at + columns + 1, at + 1, at + columns + 2, at + columns + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(shades, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

const EYE_FRAGMENT = `${INK_GLSL}
varying vec3 vAt, vWay; uniform float uLids, uPupil, uSide, uSkyLight; uniform vec2 uGlance; uniform vec3 uIris, uRing, uDark, uBase, uLight, uSunWay;
void main() {
  vec3 d = normalize(vAt), n = normalize(vWay);
  float slant = 0.26 * uSide;
  vec2 q = mat2(cos(slant), sin(slant), -sin(slant), cos(slant)) * d.xy / 0.93;
  float bow = max(0.0, 1.0 - q.x * q.x);
  float top = mix(-0.46, 0.86, uLids) * sqrt(bow), bottom = mix(-0.5, -0.8, min(1.0, uLids * 1.6)) * bow;
  float grain = grainAt(gl_FragCoord.xy, 4.0);
  // The lids are made of the same fur as the rest.
  float tone = 0.08 + max(0.0, (dot(n, uSunWay) + 0.25) / 1.25) * 0.42 + uSkyLight * (0.5 + 0.5 * n.y) * 0.5;
  vec3 color = grain < smoothstep(0.08, 0.42, tone) ? uBase : uDark;
  if (d.z > 0.0) {
    float line = min(abs(q.y - top), abs(q.y - bottom));
    if (q.y <= top && q.y >= bottom && bow > 0.0) {
      vec2 look = d.xy - uGlance * 0.55;
      float far = length(look);
      color = grain < smoothstep(0.42, 0.95, far + (q.y > 0.2 ? 0.12 : 0.0)) ? uRing : uIris;
      vec2 slit = look / vec2(mix(0.1, 0.62, uPupil), mix(0.74, 0.68, uPupil));
      if (dot(slit, slit) < 1.0) color = uDark;
      if (distance(d.xy, vec2(-0.26, 0.36)) < 0.13) color = vec3(1.0);
      if (top - q.y < 0.1) color = uDark;
    } else if (line < 0.13 && bow > 0.02) color = uDark;
    // Closed, only a soft curve is left.
    else if (uLids < 0.5 && q.y > top && q.y - top < 0.26 && bow > 0.1 && grain < (0.5 - uLids) * 2.0) color = mix(uBase, uLight, 0.55);
  }
  gl_FragColor = vec4(permit(color, color), 1.0);
}`

/** The colours of the coat change with the light around it. */
export interface Coat {
  dark: string
  base: string
  light: string
}

export const DAWN_COAT: Coat = { dark: "#16111f", base: "#3a3150", light: "#eab29b" }
export const EVENING_COAT: Coat = { dark: "#190f1e", base: "#41304b", light: "#f4b878" }

export class CatBody {
  readonly group = new THREE.Group()
  readonly bones = createBones()
  private readonly restFrames: THREE.Matrix4[]
  private readonly restLengths: number[]
  private readonly uniforms = {
    uA: { value: Array.from({ length: BONES }, () => new THREE.Vector4()) },
    uB: { value: Array.from({ length: BONES }, () => new THREE.Vector4()) },
    uFrames: { value: Array.from({ length: BONES * 3 }, () => new THREE.Vector4()) },
    uHair: { value: Array.from({ length: Math.ceil(BONES / 4) }, () => new THREE.Vector4()) },
    uSunWay: { value: new THREE.Vector3(0.5, 0.6, 0.4).normalize() },
    uSkyLight: { value: 0.35 },
    uDark: { value: new THREE.Color() },
    uBase: { value: new THREE.Color() },
    uLight: { value: new THREE.Color() },
  }
  private readonly face = new THREE.Group()
  private readonly ears: THREE.Group[] = []
  private readonly eyes: THREE.ShaderMaterial[] = []
  private readonly whiskers: THREE.Object3D[] = []
  private readonly nose: THREE.Mesh
  private readonly skinInks: THREE.MeshLambertMaterial[] = []

  private constructor(skin: THREE.BufferGeometry, shells: number) {
    const rest = standingJoints()
    placeBones(rest, this.bones)
    this.restFrames = this.bones.map((bone, i) => frameOf(bone, sideOf(rest, i), new THREE.Matrix4(), 1).clone().invert())
    this.restLengths = this.bones.map(({ a, b }) => a.distanceTo(b))

    const coat = new THREE.InstancedBufferGeometry()
    coat.index = skin.index
    for (const name of ["position", "holds", "grips"]) coat.setAttribute(name, skin.getAttribute(name))
    coat.setAttribute("layer", new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: shells }, (_, i) => i / (shells - 1))), 1))
    coat.instanceCount = shells
    const fur = new THREE.ShaderMaterial({
      uniforms: { ...press, ...this.uniforms },
      side: THREE.DoubleSide,
      vertexShader: `${WEAR_GLSL}
attribute float layer; varying vec3 vRest, vNormalWay, vComb, vEye; varying float vLayer, vDepth, vHair;
void main() {
  vec3 n, comb; float hair;
  vec3 p = wear(n, comb, hair);
  p += n * hair * layer + (comb * 0.85 - vec3(0.0, 0.12, 0.0)) * hair * layer * layer;
  vRest = position; vNormalWay = n; vComb = comb; vLayer = layer; vHair = hair; vEye = cameraPosition - p;
  vec4 seen = viewMatrix * vec4(p, 1.0); vDepth = length(seen.xyz);
  gl_Position = projectionMatrix * seen;
}`,
      fragmentShader: `${INK_GLSL}
varying vec3 vRest, vNormalWay, vComb, vEye; varying float vLayer, vDepth, vHair;
uniform vec3 uSunWay, uDark, uBase, uLight; uniform float uSkyLight;
void main() {
  vec3 cell = vRest / 0.031; vec3 id = floor(cell);
  vec3 r = fract(sin(vec3(dot(id, vec3(127.1, 311.7, 74.7)), dot(id, vec3(269.5, 183.3, 246.1)), dot(id, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
  if (vLayer > 0.0) {
    float far = distance(fract(cell), 0.3 + r * 0.4);
    if (far > 0.62 * (1.0 - vLayer * (0.55 + 0.45 * r.x))) discard;
  }
  vec3 n = normalize(vNormalWay), eye = normalize(vEye);
  vec3 strand = normalize(vComb + n * 0.45);
  vec3 half_ = normalize(uSunWay + eye);
  float wrap = max(0.0, (dot(n, uSunWay) + 0.25) / 1.25);
  float across = dot(strand, half_);
  float gloss = pow(max(0.0, 1.0 - across * across), 26.0) * smoothstep(-0.2, 0.5, dot(n, uSunWay)) * smoothstep(0.02, 0.09, vHair) * smoothstep(0.1, 0.5, length(vComb));
  float rim = pow(1.0 - max(0.0, dot(n, eye)), 3.0);
  float tone = 0.05 + 0.13 * max(0.0, dot(n, eye)) + wrap * 0.42 + uSkyLight * (0.5 + 0.5 * n.y) * 0.5 + gloss * 0.62 + rim * (0.25 + 0.75 * wrap + uSkyLight * 0.5);
  tone *= mix(0.62, 1.08, vLayer) * (0.86 + 0.28 * r.y);
  float g = grainAt(gl_FragCoord.xy, 6.0);
  vec3 color = g < smoothstep(0.1, 0.5, tone) ? uBase : uDark;
  if (grainAt(gl_FragCoord.xy, 7.0) < smoothstep(0.5, 1.15, tone)) color = uLight;
  color = mix(color, uHaze, smoothstep(uHazeRange.x, uHazeRange.y, vDepth) * 0.6);
  gl_FragColor = vec4(permit(color, color), 1.0);
}`,
    })
    const body = new THREE.Mesh(coat, fur)
    body.frustumCulled = false
    const cast = new THREE.Mesh(skin, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
    cast.frustumCulled = false
    cast.castShadow = true
    const shadow = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
    shadow.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader.replace("void main() {", `${WEAR_GLSL}\nvoid main() {`).replace("#include <begin_vertex>", "vec3 bodyN, bodyComb; float bodyHair; vec3 transformed = wear(bodyN, bodyComb, bodyHair);")
    }
    cast.customDepthMaterial = shadow
    this.group.add(body, cast, this.face)

    const earShape = createEar()
    const [outside, hollow] = [ink({ side: THREE.BackSide, vertexColors: true }), ink({ side: THREE.FrontSide, own: 0.1, vertexColors: true })]
    this.skinInks.push(outside, hollow)
    for (const side of [-1, 1]) {
      const ear = new THREE.Group()
      for (const material of [outside, hollow]) {
        const half = new THREE.Mesh(earShape, material)
        half.castShadow = true
        ear.add(half)
      }
      ear.position.set(side * 0.24, 0.325, -0.06)
      this.ears.push(ear)
      this.face.add(ear)

      const eye = new THREE.ShaderMaterial({
        uniforms: { ...press, uLids: { value: 1 }, uPupil: { value: 0.4 }, uSide: { value: side }, uGlance: { value: new THREE.Vector2() }, uIris: { value: new THREE.Color("#f2c62e") }, uRing: { value: new THREE.Color("#8f9a2a") }, uDark: this.uniforms.uDark, uBase: this.uniforms.uBase, uLight: this.uniforms.uLight, uSunWay: this.uniforms.uSunWay, uSkyLight: this.uniforms.uSkyLight },
        vertexShader: "varying vec3 vAt, vWay; void main() { vAt = position; vWay = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: EYE_FRAGMENT,
      })
      this.eyes.push(eye)
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 28, 20), eye)
      ball.position.set(side * 0.178, 0.045, 0.302)
      ball.rotation.set(-0.06, side * 0.4, 0)
      this.face.add(ball)
    }

    const noseInk = ink({ color: "#7a5560", own: 0.15 })
    this.nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), noseInk)
    this.nose.scale.set(1, 0.68, 0.6)
    this.nose.position.set(0, -0.062, 0.575)
    this.face.add(this.nose)

    const whiskerInk = new THREE.LineBasicMaterial({ color: "#d9d2e4", transparent: true, opacity: 0.75 })
    for (const side of [-1, 1]) {
      const points: number[] = []
      for (let w = 0; w < 7; w++) {
        const lift = (w - 2.6) * 0.09
        const from = new THREE.Vector3(side * 0.12, -0.13 - (w % 3) * 0.035, 0.5 - (w % 2) * 0.03)
        const reach = 0.62 + ((w * 37) % 10) * 0.018
        let previous = from
        for (let s = 1; s <= 7; s++) {
          const u = s / 7
          const next = new THREE.Vector3(from.x + side * reach * u * 0.95, from.y + reach * (lift * u * 1.3 - u * u * 0.28), from.z - reach * u * u * 0.4 + 0.04 * u)
          points.push(...previous.toArray(), ...next.toArray())
          previous = next
        }
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3))
      const whiskers = new THREE.LineSegments(geometry, whiskerInk)
      this.whiskers.push(whiskers)
      this.face.add(whiskers)
    }
    this.dress(DAWN_COAT)
  }

  static async grow(breathe: Breathe, isLight: boolean): Promise<CatBody> {
    const bones = createBones()
    placeBones(standingJoints(), bones)
    return new CatBody(await growSkin(bones, isLight ? 0.088 : 0.074, breathe), isLight ? 9 : 15)
  }

  dress({ dark, base, light }: Coat): void {
    this.uniforms.uDark.value.set(dark)
    this.uniforms.uBase.value.set(base)
    this.uniforms.uLight.value.set(light)
    const [outside, hollow] = this.skinInks
    outside.color.set(base)
    hollow.color.set(base).lerp(new THREE.Color("#8a5f72"), 0.45)
  }

  /** Direction of the light, and how bright the sky is. */
  shine(way: THREE.Vector3, sky: number): void {
    this.uniforms.uSunWay.value.copy(way).normalize()
    this.uniforms.uSkyLight.value = sky
  }

  pose(joints: Joints, face: Face): void {
    placeBones(joints, this.bones)
    const { uA, uB, uFrames, uHair } = this.uniforms
    this.bones.forEach((bone, i) => {
      uA.value[i].set(bone.a.x, bone.a.y, bone.a.z, bone.ra)
      uB.value[i].set(bone.b.x, bone.b.y, bone.b.z, bone.rb)
      uHair.value[i >> 2].setComponent(i & 3, bone.fur)
      const stretch = bone.a.distanceTo(bone.b) / this.restLengths[i]
      const { elements: m } = toPose.multiplyMatrices(frameOf(bone, sideOf(joints, i), toRest, stretch), this.restFrames[i])
      for (let row = 0; row < 3; row++) uFrames.value[i * 3 + row].set(m[row], m[row + 4], m[row + 8], m[row + 12])
    })
    this.face.position.copy(joints.head)
    this.face.quaternion.copy(joints.gaze)
    this.ears.forEach((ear, i) => {
      const side = i ? 1 : -1
      const turn = face.ears[i]
      ear.rotation.set(-0.12 - face.flat * 0.75 - turn * 0.12, side * (0.38 + turn * 1.5 + face.flat * 0.7), side * (-0.38 - face.flat * 0.75 - turn * 0.1), "YXZ")
      ear.position.y = 0.325 - face.flat * 0.06
    })
    for (const eye of this.eyes) {
      eye.uniforms.uLids.value = face.lids
      eye.uniforms.uPupil.value = face.pupils
      eye.uniforms.uGlance.value.copy(face.glance)
    }
    this.nose.position.y = -0.062 + face.sniff * 0.012
    this.whiskers.forEach((whiskers, i) => whiskers.rotation.set(0, (i ? 1 : -1) * -face.sniff * 0.12, 0))
  }
}
