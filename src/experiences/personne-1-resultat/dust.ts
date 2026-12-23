import * as THREE from "three"
import { t } from "../../shared/i18n.ts"
import type { World } from "./kit.ts"

const [SPOTS, MOTES] = [32, 34]
/** How close a pointer has to be, in pixels. */
const REACH = 58

/** What a hand feels there. Never what it is, how big it is or how it is written. */
const FEELINGS = [
  t("Votre main s’arrête un peu trop tôt.\nIl y a quelque chose, ici.", "Your hand stops a little too soon.\nThere is something here."),
  t("La poussière fait un détour, à cet endroit.", "The dust takes a detour, right here."),
  t("Ça prend de la place.\nÇa n’a pas encore de nom.", "It takes up room.\nIt has no name yet."),
  t("Ici, le silence est un peu plus épais.", "The silence is a little thicker here."),
  t("Quelque chose attend qu’on l’appelle.", "Something is waiting to be called."),
]

/** Dust that floats differently where there is something. It says where, never what: it is the same cloud for everything. */
export class Dust {
  /** The hidden things of this place that can be felt, and where they are on screen. */
  private spots: { key: string; x: number; y: number; isOut: boolean }[] = []
  readonly scene = new THREE.Scene()
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly shown = new Float32Array(SPOTS)
  private readonly stir = new Float32Array(SPOTS)
  private readonly places = Array.from({ length: SPOTS }, () => new THREE.Vector3())
  private readonly spot = new THREE.Vector3()
  private world: World | null = null
  private near: string | null = null
  private felt = 0

  constructor(isStill: boolean) {
    const geometry = new THREE.BufferGeometry()
    const seeds = new Float32Array(SPOTS * MOTES * 4).map(() => Math.random())
    const owners = new Float32Array(SPOTS * MOTES).map((_, i) => Math.floor(i / MOTES))
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPOTS * MOTES * 3), 3))
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4))
    geometry.setAttribute("aOwner", new THREE.BufferAttribute(owners, 1))
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPlaces: { value: this.places }, uShown: { value: this.shown }, uStir: { value: this.stir }, uGrain: { value: 1 }, uColor: { value: new THREE.Color() }, uStrength: { value: 1 }, uStill: { value: isStill ? 1 : 0 } },
      vertexShader: `attribute vec4 aSeed; attribute float aOwner; varying float vLight;
uniform float uTime, uGrain, uStill, uShown[${SPOTS}], uStir[${SPOTS}]; uniform vec3 uPlaces[${SPOTS}];
void main() {
  int owner = int(aOwner + 0.5); float shown = uShown[owner], stir = uStir[owner];
  float time = uTime * (1.0 - uStill);
  float turn = aSeed.x * 6.2832 + time * (0.1 + aSeed.y * 0.16) + stir * 0.7;
  float far = 0.016 + 0.05 * sqrt(aSeed.z) + stir * 0.012;
  float rise = (aSeed.w - 0.5) * 0.085 + sin(time * (0.2 + aSeed.y * 0.3) + aSeed.x * 40.0) * 0.012;
  vec4 view = viewMatrix * vec4(uPlaces[owner], 1.0);
  // As wide for something near as for something far away.
  view.xyz += vec3(cos(turn) * far, rise + sin(turn) * far * 0.35, 0.0) * -view.z;
  // Each cloud breathes in its own time, and each speck catches the light when it can.
  float breath = mix(0.32 + 0.68 * pow(0.5 + 0.5 * sin(time * 0.55 + aOwner * 2.4), 2.0), 0.7, uStill);
  float glint = mix(pow(0.5 + 0.5 * sin(time * (0.7 + aSeed.y * 1.4) + aSeed.z * 50.0), 3.0), 0.4, uStill);
  vLight = shown * (0.16 + 0.84 * glint) * mix(breath, 1.35, stir);
  gl_Position = projectionMatrix * view;
  gl_PointSize = uGrain * (1.5 + 2.3 * aSeed.w * aSeed.w) * (1.0 + stir * 0.35);
}`,
      fragmentShader: `varying float vLight; uniform vec3 uColor; uniform float uStrength;
void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uColor, smoothstep(1.0, 0.15, d) * min(1.0, vLight * uStrength)); }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
    this.points = new THREE.Points(geometry, material)
    this.points.frustumCulled = false
    this.scene.add(this.points)
  }

  /** Where there is something to feel in this place. */
  settle(world: World, keys: Iterable<string>): void {
    if (world !== this.world) {
      this.world = world
      this.spots = []
      this.shown.fill(0)
      this.near = null
    }
    const wanted = [...keys].slice(0, SPOTS)
    // Whatever stays keeps its place in the list, and its light.
    const kept = this.spots.map(({ key }) => key)
    for (const [i, key] of kept.entries()) if (!wanted.includes(key)) kept[i] = ""
    for (const key of wanted) {
      if (kept.includes(key)) continue
      const free = kept.indexOf("")
      const i = free < 0 ? kept.length : free
      kept[i] = key
      this.shown[i] = 0
    }
    this.spots = kept.map((key) => ({ key, x: 0, y: 0, isOut: true }))
    if (this.near && !wanted.includes(this.near)) this.near = null
    const { uniforms } = this.points.material
    uniforms.uColor.value.set(world.isWhite ? 0x4a4a52 : 0xffedc8)
    uniforms.uStrength.value = world.isWhite ? 3 : 0.8
  }

  /** What is under a point of the window, or null. */
  at(x: number, y: number): string | null {
    let [best, closest] = [null as string | null, REACH]
    for (const spot of this.spots) {
      const distance = Math.hypot(spot.x - x, spot.y - y)
      if (spot.key && !spot.isOut && distance < closest) [best, closest] = [spot.key, distance]
    }
    return best
  }

  /** Somebody is passing a hand over it. */
  hover(key: string | null): void {
    this.near = key
  }

  feel(): string {
    return FEELINGS[this.felt++ % FEELINGS.length]
  }

  /** On screen, for whoever goes from one to the next with the keyboard. */
  where(key: string): { x: number; y: number; isOut: boolean } | undefined {
    return this.spots.find((spot) => spot.key === key)
  }

  update(camera: THREE.PerspectiveCamera, { width, height }: { width: number; height: number }, grain: number, dt: number, time: number, isAway: boolean): void {
    if (!this.world) return
    const { uniforms } = this.points.material
    uniforms.uTime.value = time
    uniforms.uGrain.value = grain * (this.world.isWhite ? 1.5 : 1)
    for (let i = 0; i < SPOTS; i++) {
      const spot = this.spots[i]
      const isHere = Boolean(spot?.key) && !isAway
      this.shown[i] += (Number(isHere) - this.shown[i]) * (1 - Math.exp(-dt * (isHere ? 0.9 : 7)))
      this.stir[i] += (Number(isHere && spot.key === this.near) - this.stir[i]) * (1 - Math.exp(-dt * 4))
      const thing = spot && this.world.things.get(spot.key)
      if (!thing) continue
      thing.group.updateWorldMatrix(true, false)
      this.places[i].copy(thing.heart).applyMatrix4(thing.group.matrixWorld)
      this.spot.copy(this.places[i]).project(camera)
      Object.assign(spot, { x: ((this.spot.x + 1) / 2) * width, y: ((1 - this.spot.y) / 2) * height, isOut: this.spot.z > 1 || Math.abs(this.spot.x) > 1 || Math.abs(this.spot.y) > 1 })
    }
  }
}
