import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { box, paint, placeAt, rod, type Vec } from "../kit.ts"
import { AIR, LAMPS, LIGHT, NOISE, type Uniforms, WEIGHTLESS } from "./battle-light.ts"
import type { ShotKind } from "./battle-tape.ts"
import { follow } from "./songs.ts"

const WORLD = "varying vec3 vW, vN; varying vec2 vUv; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }"
const RING: Vec = [0.05, 1.3, -0.7]
/** Where the soft boxes hang. They are moved for each kind of shot, as they were on the day. */
const HANGING: [low: Vec, roof: Vec, ...below: Vec[]][] = [
  [[-0.8, 3.2, -1.2], [-2.0, 3.0, -1.5], [-0.16, 2.75, -0.45], [-0.93, 2.14, -1.02], [-0.43, 2.58, -0.84]],
  [[1.15, 3.2, -1.25], [2.7, 3.0, -1.5], [-0.19, 3.47, -3.33], [-1.45, 2.74, -3.32], [-1.24, 3.37, -2.9]],
]
/** The row of small lamps above the stage. */
const [ROW, ROW_AT, ROW_HEIGHT] = [9, -10.2, 5.05]

/** Which picture is on the screen at the back: 0 a river seen from above, 1 the rings, 2 the blue panel. */
const VISUALS: [at: number, visual: number][] = [[0, 0], [10.8, 1], [23.4, 2], [62.6, 0], [72.8, 1], [83.6, 2], [128.2, 0], [138.5, 1], [153.4, 2], [192.6, 0], [203.5, 1]]
export const visualAt = (time: number): number => VISUALS.findLast(([at]) => at <= time)?.[1] ?? 0

/** What stands around the ring: lamps, soft boxes, a stage with its screen, and a lot of darkness. */
export class Hall {
  readonly group = new THREE.Group()
  private readonly screen = { uVisual: { value: 0 }, uWords: { value: null as THREE.Texture | null } }
  private readonly beams: THREE.InstancedMesh
  private readonly lanterns: THREE.Mesh[] = []

  constructor(uniforms: Uniforms) {
    const shell = new THREE.Mesh(new THREE.BoxGeometry(24, 8.4, 30).translate(0, 4.2, -1.5), new THREE.ShaderMaterial({
      uniforms, side: THREE.BackSide, vertexShader: WORLD,
      fragmentShader: `varying vec3 vW, vN; varying vec2 vUv;
${NOISE}
${AIR}
${LIGHT}
void main() { vec3 color = vec3(0.0035, 0.004, 0.005); 
  if (vW.y < 0.02) { float grit = smoke(vW.xz * 7.0), stain = smoke(vW.xz * 1.6 + 4.0); vec3 axis = normalize(uHim - uKey), off = vW - uKey; off -= axis * dot(off, axis); float pool = smoothstep(1.36, 1.28, length(off) + (soft21(vW.xz * 2.2) - 0.5) * 0.22) * freeAt(vW, 0.0) * (1.0 - 0.7 * uBolt);
    color = vec3(0.012, 0.011, 0.012) * (0.4 + grit) + vec3(0.12, 0.078, 0.045) * pool * (0.8 + 0.3 * strokesAt(vW * 0.4, vec3(0.0, 1.0, 0.0), 1.0)) * (1.0 - 0.6 * uStorm);
    // Water: the lamps stand upside down in it, stretched by the ripples.
    float water = uStorm * smoothstep(0.62, 0.4, stain); vec3 way = normalize(vW - cameraPosition); vec2 ripple = (vec2(soft21(vW.xz * 6.0 + uTime * 1.7), soft21(vW.xz * 6.0 + 9.0 - uTime * 1.4)) - 0.5) * 0.22;
    vec3 back = normalize(vec3(way.x + ripple.x * 0.35, -way.y + abs(ripple.y) * 0.5, way.z + ripple.y * 0.35)); float near = 0.25 + 0.75 * pow(1.0 - back.y, 3.0);
    for (int i = 0; i < 2; i++) { vec3 to = normalize((i == 0 ? AMBER_AT : GREEN_AT) - vW); vec2 miss = vec2(length(back.xz / length(back.xz) - to.xz / length(to.xz)), back.y - to.y); color += (i == 0 ? amber() : green()) * exp(-miss.x * miss.x * 90.0 - miss.y * miss.y * 5.0) * near * water * 1.5; }
    for (int i = 0; i < 7; i++) { vec3 to = normalize(vec3(-4.0 + float(i) * 1.35, 5.0, -10.2) - vW); float miss = length(back.xz / length(back.xz) - to.xz / length(to.xz)); color += mix(vec3(0.5, 0.42, 0.4), vec3(1.0, 0.12, 0.05), uRed) * exp(-miss * miss * 420.0) * smoothstep(0.1, 0.35, back.y) * smoothstep(0.8, 0.55, back.y) * near * water * 0.3; }
    color += air(vW, vW + back * 12.0) * water * 0.5 + COLD * uBolt * water * near * 0.8; }
  else { float panel = step(0.985, fract(vW.x * 0.42 + vW.z * 0.42)) + step(0.99, fract(vW.y * 0.62)); color *= 1.0 + panel * 2.0 + smoke(vW.xy * 0.9 + vW.z) * 1.6;
    // Blue tubes run along the walls, far away.
    float line = 0.0; for (int i = 0; i < 3; i++) { float h = 4.15 + float(i) * 0.62 + (vW.z + vW.x * 0.4) * 0.05 * float(i); line += smoothstep(0.035, 0.0, abs(vW.y - h)) * step(0.2, soft21(vec2(vW.x + vW.z, float(i) * 9.0) * 0.7)); }
    color += vec3(0.02, 0.09, 0.5) * line * smoothstep(-13.0, -4.0, vW.z) * 0.8; }
  leave(color, vW); gl_FragColor = vec4(through(color, cameraPosition, vW) * uShow, 1.0); }`,
    }))
    shell.renderOrder = 2
    this.group.add(shell)

    const black = new THREE.ShaderMaterial({
      uniforms, vertexShader: WORLD,
      fragmentShader: `varying vec3 vW, vN; varying vec2 vUv;
${AIR}
void main() { vec3 n = normalize(vN), view = normalize(cameraPosition - vW); vec3 color = vec3(0.012); for (int i = 0; i < 2; i++) { vec3 to = normalize((i == 0 ? AMBER_AT : GREEN_AT) - vW); color += (i == 0 ? amber() : green()) * pow(max(0.0, dot(n, normalize(to + view))), 16.0) * 0.09; }
  color += vec3(0.3) * pow(max(0.0, dot(n, normalize(view + vec3(0.0, 0.7, 0.2)))), 26.0) * smoothstep(5.0, 1.5, length(vW.xz)); leave(color * 1.4 + 0.01, vW); gl_FragColor = vec4(through(color, cameraPosition, vW) * uShow, 1.0); }`,
    })
    const line = (from: Vec, to: Vec, width: number): THREE.BufferGeometry => {
      const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
      const way = b.clone().sub(a)
      return rod(width, width, way.length(), 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())).translate(...a.lerp(b, 0.5).toArray())
    }
    const iron: THREE.BufferGeometry[] = [
      // The stage, a table on it, and what holds the lamps
      box(9, 0.95, 2.4).translate(0.5, 0.475, -11.6), box(2.4, 0.95, 0.7).translate(0.5, 1.4, -11.2),
      ...[ROW_HEIGHT + 0.16, ROW_HEIGHT + 0.5].map((y) => line([-7, y, ROW_AT], [7.5, y, ROW_AT], 0.03)),
      ...Array.from({ length: 28 }, (_, i) => line([-7 + i * 0.52, ROW_HEIGHT + 0.16 + (i % 2) * 0.34, ROW_AT], [-6.48 + i * 0.52, ROW_HEIGHT + 0.5 - (i % 2) * 0.34, ROW_AT], 0.014)),
      ...[[-7.6, 5.7, -3], [-3.4, 5.9, -3], [3.6, 5.9, -3], [7.8, 5.7, -3]].map(([x, y]) => line([x, y, -11], [x, y, 5], 0.035)),
      // The arms of the soft boxes, and two stands
      line([-0.8, 3.45, -1.3], [4.8, 6.2, -5.2], 0.02), line([1.15, 3.45, -1.35], [-3.6, 6.1, -4.8], 0.02),
      line([-3.35, 0, -2.55], [-3.35, 5.6, -2.55], 0.026), line([3.35, 0, -1.55], [3.35, 5.6, -1.55], 0.026), line([-4.9, 3.1, 0.2], [-4.9, 3.1, -7], 0.02),
    ]
    this.group.add(new THREE.Mesh(mergeGeometries(iron.map((part) => (part.index ? part.toNonIndexed() : part)))!, black))

    // Soft boxes: white in front, crumpled silver behind
    const skirt = new THREE.BoxGeometry(1.12, 1.12, 0.6, 1, 1, 1)
    const corners = skirt.getAttribute("position")
    for (let i = 0; i < corners.count; i++) if (corners.getZ(i) < 0) corners.setXY(i, corners.getX(i) * 0.62, corners.getY(i) * 0.62)
    const cloth = new THREE.ShaderMaterial({
      uniforms, side: THREE.DoubleSide,
      vertexShader: "varying vec3 vW, vP, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `varying vec3 vW, vP, vN;
${NOISE}
${AIR}
void main() { vec3 color;
  if (vN.z > 0.5) { vec2 edge = abs(vP.xy) / 0.56; float seam = smoothstep(0.985, 0.95, max(edge.x, edge.y)); float rib = max(smoothstep(0.02, 0.008, abs(vP.x)), smoothstep(0.02, 0.008, abs(vP.y))); color = vec3(1.0, 0.8, 0.56) * (0.5 - 0.27 * dot(edge, edge) + 0.12 * soft21(vP.xy * vec2(5.0, 21.0))) * mix(0.05, 1.0, seam) * (1.0 - 0.25 * rib) * (1.0 - 0.55 * uStorm); }
  else { vec2 q = vec2(vP.x + vP.z * 1.3, vP.y - vP.z) * 5.0; float fold = smoke(q + smoke(q * 0.7) * 2.0); float glint = pow(abs(fract(fold * 3.4) - 0.5) * 2.0, 2.4); color = vec3(0.3, 0.31, 0.34) * (0.06 + glint * 0.8) * (0.45 + 0.55 * smoothstep(-0.32, 0.31, vP.z)); }
  leave(color * 0.5, vW); gl_FragColor = vec4(through(color, cameraPosition, vW) * uShow, 1.0); }`,
    })
    for (let i = 0; i < HANGING.length; i++) this.lanterns.push(new THREE.Mesh(skirt, cloth))
    this.group.add(...this.lanterns)
    this.hang(0)

    // The screen
    const words = paint(1024, 640, (context) => {
      context.clearRect(0, 0, 1024, 640)
      context.fillStyle = "#fff"
      context.textAlign = "center"
      context.font = "900 104px 'Arial Black', Arial, sans-serif"
      context.fillText("РАУНД 3", 512, 142, 760)
      context.font = "700 34px Arial, sans-serif"
      context.fillText("МОСКВА  ·  РЭП  ·  БАТТЛ", 512, 206, 700)
      context.font = "900 150px 'Arial Black', Arial, sans-serif"
      context.fillText("146", 770, 500, 330)
      context.font = "700 40px Arial, sans-serif"
      context.fillText("УДАРОВ В МИНУТУ", 770, 556, 330)
    })
    this.screen.uWords.value = words
    const [width, height] = [3.45, 2.04]
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, ...this.screen }, vertexShader: WORLD,
      fragmentShader: `varying vec3 vW, vN; varying vec2 vUv; uniform float uVisual; uniform sampler2D uWords;
${NOISE}
${AIR}
void main() { vec2 p = (vUv - 0.5) * vec2(${(width / height).toFixed(3)}, 1.0); vec3 color; vec4 ink = texture2D(uWords, vUv);
  if (uVisual < 0.5) { // A river, a bridge, and something red that falls from the sky
    float far = smoothstep(0.02, 0.05, p.y - 0.03 - 0.02 * soft21(vec2(p.x * 7.0, 2.0))); vec3 sky = mix(vec3(0.62, 0.6, 0.86), vec3(0.86, 0.84, 0.95), smoothstep(0.5, 0.05, p.y)); float bank = smoothstep(0.0, 0.02, 0.06 * sin(p.x * 3.0 + 0.6) - 0.09 - p.y);
    color = mix(vec3(0.42, 0.42, 0.66), sky, far); color = mix(color, vec3(0.2, 0.19, 0.33) * (0.7 + 0.7 * soft21(p * 30.0)), bank); float deck = abs(p.y - 0.03 - p.x * 0.09); color = mix(color, vec3(0.24, 0.22, 0.4), smoothstep(0.011, 0.006, deck)); color = mix(color, vec3(0.26, 0.24, 0.42), smoothstep(0.012, 0.007, abs(fract(p.x * 5.0) - 0.5) * 0.2) * step(p.y, 0.03 + p.x * 0.09) * step(-0.12, p.y));
    float drop = fract(uTime * 0.09); vec2 q = p - vec2(0.12 + 0.05 * sin(uTime * 0.7), 0.42 - drop * 0.75); float body = smoothstep(0.012, 0.0, max(abs(q.x) - 0.05, abs(q.y) - 0.085)); color = mix(color, vec3(0.86, 0.05, 0.16) * (0.7 + 0.5 * step(abs(q.y), 0.022)), body); float canopy = smoothstep(0.01, 0.0, length((q - vec2(0.0, 0.2)) * vec2(0.62, 1.0)) - 0.062) * step(0.18, q.y + 0.0); color = mix(color, vec3(0.32, 0.27, 0.5), canopy); color *= 0.95; }
  else if (uVisual < 1.5) { float r = length(p * vec2(1.0, 1.05)); float ring = sin(r * 34.0 - uTime * 3.2); color = mix(vec3(0.1, 0.62, 0.86), vec3(0.93, 0.1, 0.62), smoothstep(-0.15, 0.15, ring)); color = mix(color, vec3(0.05, 0.02, 0.1), ink.a * step(0.66, vUv.y)); }
  else { color = mix(vec3(0.012, 0.03, 0.11), vec3(0.02, 0.07, 0.2), vUv.y); float hand = smoothstep(0.02, 0.0, length((p - vec2(-0.32, -0.12)) * vec2(1.0, 0.75)) - 0.17); for (int i = 0; i < 4; i++) { vec2 q = p - vec2(-0.45 + float(i) * 0.085, 0.08); hand = max(hand, smoothstep(0.012, 0.0, max(abs(q.x + q.y * 0.12 * (1.5 - float(i))) - 0.03, abs(q.y) - 0.15 - 0.03 * sin(uTime * 2.0 + float(i))))); }
    color = mix(color, mix(vec3(0.16, 0.7, 0.62), vec3(0.42, 0.3, 0.85), vUv.y), hand * 0.75); color = mix(color, vec3(0.8, 0.92, 1.0), ink.a * step(vUv.y, 0.4)); float frame = step(0.47, max(abs(p.x) / 1.69, abs(p.y))) * step(0.5, fract((p.x + p.y) * 14.0)); color = mix(color, vec3(0.3, 0.5, 0.75), frame * 0.5); }
  color *= 0.9 + 0.1 * sin(vUv.y * 700.0); color *= smoothstep(0.0, 0.006, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  leave(color * 0.3, vW); gl_FragColor = vec4(through(color * 0.55, cameraPosition, vW) * uShow, 1.0); }`,
    }))
    screen.position.set(0.52, 3.58, -11.14)
    this.group.add(screen)

    // Everything that shines: a hot heart and a halo, always facing whoever looks.
    const shine: { at: Vec; size: number; color: Vec; heart: number; isRow?: boolean }[] = [
      { at: LAMPS.amber, size: 3.6, color: [1, 0.47, 0.09], heart: 0.05 },
      { at: LAMPS.green, size: 2.7, color: [0.12, 1, 0.76], heart: 0.036 },
      { at: [-2.77, 5.86, -11], size: 1.1, color: [1, 0.5, 0.14], heart: 0.09 }, { at: [-0.13, 4.97, -8.1], size: 0.85, color: [1, 0.5, 0.14], heart: 0.1 }, { at: [0.82, 4.91, -7.94], size: 0.8, color: [0.2, 1, 0.82], heart: 0.1 },
      { at: [2.9, 5.6, -9.6], size: 0.8, color: [0.2, 1, 0.82], heart: 0.1 }, { at: [4.4, 5.5, -9], size: 0.9, color: [0.55, 1, 0.92], heart: 0.09 }, { at: [-5.2, 5.6, -9.4], size: 0.8, color: [1, 0.44, 0.12], heart: 0.09 },
      ...Array.from({ length: ROW }, (_, i) => ({ at: [-4 + i, ROW_HEIGHT, ROW_AT] as Vec, size: 0.42, color: [1, 0.2, 0.05] as Vec, heart: 0.12, isRow: true })),
      ...Array.from({ length: 7 }, (_, i) => ({ at: [8.2, 2.7 + (i % 2) * 0.12, -7 + i * 0.62] as Vec, size: 0.2, color: [0.8, 0.95, 1] as Vec, heart: 0.14 })),
      ...Array.from({ length: 5 }, (_, i) => ({ at: [-1 + i * 0.31, 2.02, -10.9] as Vec, size: 0.16, color: [0.9, 0.95, 1] as Vec, heart: 0.16 })),
    ]
    const card = new THREE.PlaneGeometry(1, 1)
    const halo = new THREE.InstancedBufferGeometry()
    halo.setIndex(card.index)
    halo.setAttribute("position", card.getAttribute("position"))
    halo.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(shine.flatMap(({ at, size }) => [...at, size])), 4))
    halo.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(shine.flatMap(({ color, heart, isRow }) => [...color, isRow ? -heart : heart])), 4))
    halo.instanceCount = shine.length
    const lights = new THREE.Mesh(halo, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "attribute vec4 aAt, aTint; varying vec2 vP; varying vec4 vTint; void main() { vP = position.xy * 2.0; vTint = aTint; vec4 v = viewMatrix * vec4(aAt.xyz, 1.0); v.xy += position.xy * aAt.w; v.z += 0.3; gl_Position = projectionMatrix * v; }",
      fragmentShader: `${WEIGHTLESS}
uniform float uShow, uRed; varying vec2 vP; varying vec4 vTint; void main() { float r = length(vP), heart = abs(vTint.w); float core = smoothstep(heart * 2.0, heart * 1.55, r); float g = clamp(1.0 - r, 0.0, 1.0), g2 = g * g, g4 = g2 * g2; float glow = g2 * sqrt(g) * 0.34 + g4 * g4 * g * 0.9; float power = vTint.w < 0.0 ? 0.12 + uRed : 1.0;
  gl_FragColor = vec4((mix(vTint.rgb, vec3(1.0, 0.95, 0.8), 0.62) * core * 5.2 + vTint.rgb * glow) * uShow * power, 1.0); inkAndDepth = vec4(0.0); }`,
    }))
    lights.renderOrder = 6
    this.group.add(lights)

    // Beams: two that never move under the spots, and a fan of red ones when the song asks for it
    const cone = new THREE.CylinderGeometry(0.03, 1, 1, 26, 1, true).translate(0, -0.5, 0)
    const beams: { at: Vec; turn: Vec; size: Vec; color: Vec; isRed: number }[] = [
      { at: [-0.13, 4.95, -8.1], turn: [0.06, 0, -0.04], size: [0.95, 4.6, 0.95], color: [0.5, 0.17, 0.03], isRed: 0 },
      { at: [0.82, 4.9, -7.94], turn: [0.06, 0, 0.05], size: [0.95, 4.6, 0.95], color: [0.02, 0.24, 0.18], isRed: 0 },
      { at: [-2.77, 5.8, -11], turn: [0.1, 0, 0.02], size: [1.1, 5.4, 1.1], color: [0.42, 0.13, 0.02], isRed: 0 },
      ...Array.from({ length: ROW }, (_, i) => ({ at: [-4 + i, ROW_HEIGHT, ROW_AT] as Vec, turn: [0.75, 0, (i - 4) * 0.24] as Vec, size: [0.42, 5.6, 0.42] as Vec, color: [0.95, 0.05, 0.012] as Vec, isRed: 1 })),
    ]
    cone.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(beams.flatMap(({ color, isRed }) => [...color, isRed])), 4))
    this.beams = new THREE.InstancedMesh(cone, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aTint; uniform float uTime; varying float vDown; varying vec3 vN, vV; varying vec4 vTint; void main() { vDown = -position.y; vTint = aTint; vec3 p = position; mat4 place = instanceMatrix;
  float i = float(gl_InstanceID); float a = aTint.w * sin(uTime * 0.9 + i * 1.7) * 0.32, b = aTint.w * sin(uTime * 0.63 + i * 0.9) * 0.22; mat3 swing = mat3(cos(a), sin(a), 0.0, -sin(a), cos(a), 0.0, 0.0, 0.0, 1.0) * mat3(1.0, 0.0, 0.0, 0.0, cos(b), sin(b), 0.0, -sin(b), cos(b));
  vec3 local = swing * (mat3(place) * p); vec4 v = viewMatrix * vec4(place[3].xyz + local, 1.0); vV = -v.xyz; vN = mat3(viewMatrix) * (swing * normalize(mat3(place) * vec3(normal.x, 0.0, normal.z))); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `${WEIGHTLESS}
uniform float uShow, uRed; varying float vDown; varying vec3 vN, vV; varying vec4 vTint; void main() { float body = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float fade = pow(clamp(1.0 - vDown, 0.0, 1.0), 1.5); gl_FragColor = vec4(vTint.rgb * body * fade * mix(0.24, uRed * 0.5, vTint.w) * uShow, 1.0); inkAndDepth = vec4(0.0); }`,
    }), beams.length)
    beams.forEach(({ at, turn, size }, i) => this.beams.setMatrixAt(i, placeAt(at, turn, size)))
    this.beams.renderOrder = 5
    this.group.add(this.beams)
  }

  /** The boxes hang low over the ring. The camera that looks from the roof has them on each side. */
  private hang(way: number): void {
    this.lanterns.forEach((lantern, i) => {
      lantern.position.set(...HANGING[i][way])
      lantern.lookAt(RING[0], RING[1], RING[2] + 0.4)
      lantern.updateMatrix()
    })
  }

  update(time: number, kind: ShotKind): void {
    this.screen.uVisual.value = visualAt(time)
    this.hang(kind === "T" ? 1 : kind === "L" ? (time < 40 ? 2 : time < 80 ? 3 : 4) : 0)
  }

  /** The light goes down once everything has been said. */
  static presence = (time: number): number => 1 - follow(time, [[207.4, 0], [212.6, 1]])
}
