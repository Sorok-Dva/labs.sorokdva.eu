import * as THREE from "three"
import { createRandom } from "../../../shared/random.ts"
import { NOISE, STREETS } from "./glsl.ts"
import { readMap } from "./maps.ts"
import { createParis, createTower, TOWER_PLACE } from "./things/city.ts"
import { type Quality, type Thing } from "./things/thing.ts"

/** Metres in a unit of this scene. */
export const TOWN_UNIT = 100
const PARIS = 12_000 / TOWN_UNIT
/** The tower is this far from the start, in the direction the eye looks to. */
const GAP = 5.6
const HEADING = 0.72

const SKY = /* glsl */ `
uniform float haze; varying vec3 vWay;
${NOISE}
void main() {
  vec3 way = normalize(vWay); float up = way.y;
  vec3 color = mix(vec3(0.10, 0.075, 0.075), vec3(0.012, 0.022, 0.060), smoothstep(-0.02, 0.30, up));
  color = mix(color, vec3(0.004, 0.007, 0.022), smoothstep(0.25, 0.9, up));
  // The lights of the town on low clouds.
  float folds = fbm(way * vec3(3.0, 9.0, 3.0) + 4.0);
  color += vec3(0.30, 0.15, 0.07) * smoothstep(0.42, 0.8, folds) * exp(-pow((up - 0.13) * 6.0, 2.0)) * haze;
  vec3 at = way * 210.0; vec3 cell = floor(at); vec3 spot = hash33(cell);
  float star = smoothstep(0.42, 0.0, length(fract(at) - 0.25 - spot * 0.5)) * step(0.985, hash3(cell + 3.0));
  color += vec3(0.8, 0.88, 1.0) * star * smoothstep(0.06, 0.5, up) * 0.6;
  gl_FragColor = vec4(color, 1.0);
}`

/** The country around the town, down to the horizon, with the lights it has when seen from space. */
const SUBURB = /* glsl */ `
uniform vec2 start; uniform sampler2D lights; varying vec3 vAt; varying float vFar;
${NOISE}
${STREETS}
void main() {
  vec2 local = vAt.xz + start;
  // Kilometres from the west end of Paris, then degrees.
  vec2 at = vec2(local.x, -local.y) * 0.1; vec2 deg = vec2(2.2525, 48.8575) + at / vec2(73.2, 111.2);
  float built = texture2D(lights, (deg - vec2(-5.3, 41.2)) / vec2(15.0, 10.0)).r;
  float pixel = length(fwidth(at)) * 0.7;
  vec3 color = vec3(0.010, 0.012, 0.018) * (0.6 + fbm3(vec3(at * 0.6, 5.0))) + streets(at, smoothstep(0.04, 0.70, built), pixel) * 0.8;
  color = mix(color, vec3(0.062, 0.050, 0.056), 1.0 - exp(-vFar * 0.0014));
  gl_FragColor = vec4(color, 1.0);
}`

/** The lawns around the tower, for the first metres of the way. */
const LAWN = /* glsl */ `
varying vec3 vAt;
${NOISE}
void main() {
  vec2 p = vAt.xz; float d = length(p);
  float path = smoothstep(0.52, 0.46, abs(p.y)) * (1.0 - smoothstep(0.30, 0.26, abs(p.y)) * step(0.35, fract(p.x * 0.8)));
  float blades = fbm3(vec3(p * 30.0, 1.0));
  vec3 grass = vec3(0.018, 0.034, 0.012) * (0.5 + blades);
  vec3 sand = vec3(0.10, 0.078, 0.055) * (0.7 + blades * 0.5);
  vec2 lamp = vec2((fract(p.x / 0.62) - 0.5) * 0.62, abs(p.y) - 0.5);
  float pool = 1.0 / (1.0 + dot(lamp, lamp) * 60.0);
  vec3 color = mix(grass, sand, path) + mix(grass, sand, path) * vec3(1.0, 0.62, 0.30) * pool * 6.0;
  gl_FragColor = vec4(color, smoothstep(3.6, 2.4, d) );
}`

const PLAIN_VERTEX = "varying vec3 vAt; varying float vFar; void main() { vAt = position; vec4 at = modelViewMatrix * vec4(position, 1.0); vFar = length(at.xyz); gl_Position = projectionMatrix * at; }"

/** Paris at night, the tower at its true place, and the start on the Champ-de-Mars. The start is at the origin. */
export class Town {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(46, 1, 0.12, 2600)
  /** Top of the tower, in this scene. */
  readonly top = new THREE.Vector3(Math.cos(HEADING) * GAP, 3.3, -Math.sin(HEADING) * GAP)
  private readonly sky: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly things: Thing[]

  constructor(quality: Quality) {
    const { scene } = this
    scene.fog = new THREE.FogExp2("#100d0f", 0.0016)
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 20), new THREE.ShaderMaterial({ uniforms: { haze: { value: 1 } }, side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: SKY }))
    this.sky.renderOrder = -10
    const moon = new THREE.DirectionalLight("#9db4ff", 1.1)
    moon.position.set(-4, 6, 5)
    scene.add(this.sky, moon, new THREE.HemisphereLight("#5a6da8", "#2a1a10", 0.9))

    const paris = createParis(quality)
    const tower = createTower(quality)
    this.things = [paris, tower]
    // The start is at one end of the gardens, the tower at the other: the whole town turns around it for that.
    const town = new THREE.Group()
    const [dx, dz] = [0.73, 0.68]
    town.rotation.y = HEADING - Math.atan2(dz, -dx)
    const start = new THREE.Vector3(TOWER_PLACE[0] * PARIS + dx * GAP, 0, TOWER_PLACE[1] * PARIS + dz * GAP)
    const inner = new THREE.Group()
    inner.position.copy(start).negate()
    town.add(inner)
    paris.group.scale.setScalar(PARIS)
    paris.group.position.y = -0.01
    tower.group.scale.setScalar(3.3)
    tower.group.position.set(TOWER_PLACE[0] * PARIS, 0, TOWER_PLACE[1] * PARIS)
    tower.group.rotation.y = -0.75
    inner.add(paris.group, tower.group)
    scene.add(town)

    const plain = new THREE.Mesh(new THREE.CircleGeometry(1900, 96).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { start: { value: new THREE.Vector2(start.x, start.z) }, lights: { value: readMap("franceLights") } }, vertexShader: PLAIN_VERTEX, fragmentShader: SUBURB }))
    plain.position.set(start.x, -0.03, start.z)
    plain.renderOrder = -6
    inner.add(plain)
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(3.7, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: PLAIN_VERTEX, fragmentShader: LAWN }))
    lawn.rotation.y = HEADING
    lawn.position.y = -0.004
    lawn.renderOrder = -3
    scene.add(lawn, this.createTrees(quality))
  }

  /** Two rows of plane trees along the gardens. */
  private createTrees({ detail }: Quality): THREE.Object3D {
    const group = new THREE.Group()
    const random = createRandom(11)
    const count = detail < 1 ? 90 : 180
    const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, detail < 1 ? 1 : 2), new THREE.MeshStandardMaterial({ color: "#1b2b14", roughness: 0.95, emissive: "#3a2408", emissiveIntensity: 0.35 }), count * 3)
    const matrix = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    for (let i = 0; i < count * 3; i++) {
      const tree = Math.floor(i / 3)
      const side = tree % 2 ? 1 : -1
      const along = 0.45 + (Math.floor(tree / 2) / (count / 2)) * (GAP - 1.6)
      const row = side * (0.72 + (tree % 4 > 1 ? 0.16 : 0) + random() * 0.03)
      const size = 0.035 + random() * 0.026
      matrix.compose(new THREE.Vector3(along + (random() - 0.5) * 0.05, 0.085 + random() * 0.05, row + (random() - 0.5) * 0.05), turn, new THREE.Vector3(size, size * 1.05, size))
      leaves.setMatrixAt(i, matrix)
    }
    leaves.frustumCulled = false
    group.add(leaves)
    group.rotation.y = HEADING
    return group
  }

  update(time: number, exponent: number): void {
    this.sky.position.copy(this.camera.position)
    this.sky.material.uniforms.haze.value = Math.max(0, 1 - Math.max(0, exponent - 2.5))
    for (const thing of this.things) thing.update?.({ time, units: 1, light: 1, progress: 1 })
  }
}
