import * as THREE from "three"
import { clamp, damping, lerp, smoothstep } from "../../../shared/math.ts"
import type { Box } from "../../../shared/postcard.ts"
import { type DeviceId, LANDMARKS, type LandmarkId } from "../thrust.ts"
import { Air, WAY } from "./air.ts"
import { Craft } from "./craft.ts"
import { Darkroom } from "./develop.ts"
import { blankMood, readMood } from "./moods.ts"
import { BUILDERS } from "./things/index.ts"
import { discard, type Thing } from "./things/thing.ts"

export interface Scene {
  device: DeviceId
  /** Metres covered since the device was let go. */
  distance: number
  /** What is ahead, or what has just been reached. */
  goal: LandmarkId
  /** Light given by the page, from 0 to 1. */
  light: number
  /** 0 while the device has not been let go, 1 once it is on its way. */
  launch: number
  time: number
  /** Logarithm of the distance gained every second. */
  haste: number
  /** Nothing drifts, nothing shakes. */
  isQuiet: boolean
}

/** Where a name has to be written, in pixels of the picture. */
export interface Mark {
  x: number
  y: number
  /** From 0 to 1. */
  presence: number
}

export interface Marks {
  start: Mark
  finish: Mark
  /** Edges of the device, where nothing should be written. */
  top: number
  bottom: number
  left: number
  right: number
}

interface Post {
  thing: Thing
  size: number
  /** Its materials are compiled: it can be shown without a hiccup. */
  isReady: boolean
}

/** Metres under which the device has not really left yet. */
const FIRST_STEP = 4e-11
const DEVICE_HEIGHT = 1.75
const ORDER = LANDMARKS.map(({ id }) => id)

/** Reflections of a dark studio: two large windows, a strip above, and the glow of the page. */
function createReflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene()
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: "#06080d", side: THREE.BackSide })))
  const panels: [color: string, power: number, at: [number, number, number], size: [number, number]][] = [
    ["#ffffff", 6, [2, 12, -6], [14, 3]],
    ["#cfe0ff", 4.5, [14, 3, -8], [4, 10]],
    ["#ffe6c8", 2.6, [-10, 5, 9], [6, 5]],
    ["#ffffff", 1.4, [0, -12, 4], [16, 2]],
  ]
  for (const [color, power, at, size] of panels) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }))
    panel.position.set(...at)
    panel.lookAt(0, 0, 0)
    scene.add(panel)
  }
  const maker = new THREE.PMREMGenerator(renderer)
  const { texture } = maker.fromScene(scene, 0.02)
  maker.dispose()
  discard(scene)
  return texture
}

/** The device holds still in the middle of the picture. What moves is everything else, which shrinks towards the start. */
export class World {
  private readonly renderer: THREE.WebGLRenderer
  private readonly darkroom: Darkroom
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 3000)
  private readonly air: Air
  private readonly craft: Craft
  private readonly key = new THREE.DirectionalLight()
  private readonly rim = new THREE.DirectionalLight()
  private readonly lamp = new THREE.PointLight("#ffffff", 0, 0, 1.5)
  private readonly fill = new THREE.HemisphereLight()
  private readonly mood = blankMood()
  private readonly haze = new THREE.FogExp2(0, 0.02)
  private readonly posts = new Map<LandmarkId, Post>()
  private readonly isSmall: boolean
  private readonly eye = new THREE.Vector3()
  private readonly aim = new THREE.Vector3()
  private readonly center = new THREE.Vector2(0.5, 0.5)
  private width = 1
  private height = 1
  private ratio = 1
  private drift = 0
  private flash = 0
  private rush = 0
  private isBusy = false
  private preparedAt = 0
  /** Seconds between two pictures, on average. */
  private pace = 1 / 60

  private readonly canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.isSmall = matchMedia("(pointer: coarse)").matches
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance" })
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.setPixelRatio(1)
    this.renderer.shadowMap.enabled = !this.isSmall
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.darkroom = new Darkroom(this.renderer, this.isSmall ? 2 : 4, this.isSmall ? 5 : 6)
    this.air = new Air(this.isSmall ? 1600 : 3200, this.isSmall ? 260 : 520)
    this.craft = new Craft(this.isSmall ? 150 : 300)
    const { scene, key, rim, fill, air, craft } = this
    scene.environment = createReflections(this.renderer)
    scene.fog = this.haze
    key.position.set(-9, 14, 7)
    rim.position.set(9, 7, -13)
    key.castShadow = !this.isSmall
    key.shadow.mapSize.setScalar(2048)
    key.shadow.normalBias = 0.03
    key.shadow.bias = -0.0004
    Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 46 })
    key.target.position.set(-2, -3, -1)
    scene.add(key, key.target, rim, fill, this.lamp, air.group, air.far, craft.group)
    craft.group.rotation.y = -Math.PI / 2
  }

  /** In pixels of the page. */
  setSize(width: number, height: number, ratio: number): void {
    this.width = width
    this.height = height
    this.ratio = ratio
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)]
    this.renderer.setSize(w, h, false)
    this.darkroom.setSize(w, h)
  }

  /** Whether what is around the goal can already be shown. */
  isSettled(goal: LandmarkId): boolean {
    const at = ORDER.indexOf(goal)
    return ORDER.slice(Math.max(0, at - 1), at + 2).every((id) => this.posts.get(id)?.isReady)
  }

  /** What has just been crossed lights up. */
  cross(): void {
    this.flash = 1
  }

  /** Starts over. */
  clear(): void {
    for (const id of [...this.posts.keys()]) this.leave(id)
    this.flash = 0
  }

  private leave(id: LandmarkId): void {
    const post = this.posts.get(id)
    if (!post) return
    this.scene.remove(post.thing.group)
    this.posts.delete(id)
    // Its materials may still be on their way: they are only thrown away once they are there.
    if (post.isReady) discard(post.thing.group)
  }

  /**
   * Things are made one at a time, ahead of the journey: at leisure while nothing much moves,
   * otherwise only those about to be seen. They go away once they are far behind.
   */
  private prepare(goal: LandmarkId, isCalm: boolean): void {
    const at = ORDER.indexOf(goal)
    for (const id of [...this.posts.keys()]) if (ORDER.indexOf(id) < at - 2) this.leave(id)
    if (this.isBusy || (isCalm && performance.now() - this.preparedAt < 220)) return
    const missing = ORDER.slice(Math.max(0, at - 2), isCalm ? undefined : at + 3).find((id) => !this.posts.has(id))
    if (!missing) return
    const thing = BUILDERS[missing]({ detail: this.isSmall ? 0.5 : 1 })
    const post: Post = { thing, size: LANDMARKS[ORDER.indexOf(missing)].size, isReady: false }
    this.posts.set(missing, post)
    this.isBusy = true
    thing.group.visible = false
    this.scene.add(thing.group)
    void this.darkroom.rehearse(thing.group, this.scene).then(() => {
      post.isReady = true
      this.isBusy = false
      if (this.posts.get(missing) !== post) discard(thing.group)
      this.preparedAt = performance.now()
    })
  }

  /** On a slow machine, a smaller picture is better than a jerky one. */
  private relax(dt: number): void {
    this.pace = lerp(this.pace, dt, 0.03)
    if (this.pace < 0.026 || this.isBusy || this.ratio <= 0.75) return
    this.pace = 1 / 60
    this.setSize(this.width, this.height, Math.max(0.75, this.ratio * 0.8))
  }

  /** `box` is the part of the page left for the picture. */
  render(state: Scene, box: Box, dt: number): Marks {
    const { mood, craft, air, camera, scene, key, rim, fill, haze, lamp } = this
    const { distance, launch, time, isQuiet, light } = state
    this.prepare(state.goal, launch === 0 || state.haste < 0.4)
    this.relax(dt)
    const eased = smoothstep(0, 1, launch)
    const units = WAY / (distance + FIRST_STEP)
    const covered = distance * units
    this.rush = lerp(this.rush, isQuiet ? 0 : clamp(state.haste / 3, 0, 1), damping(5, dt))
    this.flash = Math.max(0, this.flash - dt * 1.6)
    this.drift += isQuiet ? 0 : dt * 0.004

    readMood(mood, distance, smoothstep(0.25, 1, launch))
    haze.color.copy(mood.haze)
    haze.density = mood.density
    key.color.copy(mood.key)
    key.intensity = mood.keyPower
    rim.color.copy(mood.rim)
    rim.intensity = mood.rimPower
    fill.color.copy(mood.haze).lerp(mood.key, 0.4)
    fill.groundColor.copy(mood.haze)
    fill.intensity = mood.ambient * 2.2
    scene.environmentIntensity = mood.gloss * 0.5

    // Everything starts from the same point, left behind.
    lamp.intensity = 0
    for (const { thing, size, isReady } of this.posts.values()) {
      const length = size * units
      const { group } = thing
      group.visible = isReady && launch > 0.02 && length > 0.03 && length < 900
      if (!group.visible) continue
      group.position.x = -covered
      group.scale.setScalar(length)
      if (thing.lamp && length < 400) {
        lamp.color.set(thing.lamp.color)
        lamp.position.copy(thing.lamp.at).multiplyScalar(length).add(group.position)
        // The further the light has to go, the stronger it is.
        lamp.intensity = thing.lamp.power * (length / WAY) ** lamp.decay
      }
      thing.update?.({ time, units: length, light, progress: distance / size })
    }

    craft.dress(state.device)
    craft.update(light, lerp(0.35, 1, eased), time, (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / (this.height * this.ratio))
    const sway = isQuiet ? 0 : 1
    craft.group.scale.setScalar(DEVICE_HEIGHT)
    craft.group.rotation.set(Math.sin(time * 0.37) * 0.05 * sway, -Math.PI / 2 + (0.16 + Math.sin(time * 0.29) * 0.07 * sway) * lerp(1.2, 1, eased), Math.sin(time * 0.23) * 0.05 * sway + 0.04, "YXZ")
    craft.group.position.y = Math.sin(time * 0.6) * 0.05 * sway

    this.frame(box, eased, time, sway)
    air.far.position.copy(camera.position)
    air.group.position.x = WAY - covered
    const target = LANDMARKS[ORDER.indexOf(state.goal)].size * units
    air.ring.position.x = -WAY + target
    air.gate.presence.value = smoothstep(0.55, 1, launch) * smoothstep(70, 30, target)
    air.gate.flash.value = this.flash
    air.update(mood, {
      time,
      drift: this.drift,
      zoom: Math.log(distance + FIRST_STEP),
      units,
      smear: isQuiet ? 0 : Math.min(0.12, state.haste / 48),
      presence: smoothstep(0.4, 1, launch),
      density: (this.height * this.ratio) / 900,
      focus: camera.position.length(),
    })
    this.darkroom.render(scene, camera, { exposure: mood.exposure, halo: 0.85, time: isQuiet ? 0 : time, center: this.center })
    return { start: this.locate(-covered, launch), finish: this.locate(target - covered, launch, -1.02), top: this.locate(0, 1, 1.05).y, bottom: this.locate(0, 1, -1.05).y, left: this.locate(-0.7, 1).x, right: this.locate(0.6, 1).x }
  }

  /** The eye, behind the device and to its side, looking where it goes. */
  private frame(box: Box, eased: number, time: number, sway: number): void {
    const { camera, eye, aim, width, height, rush } = this
    // Units to fit in the box: first the device alone, then the way behind it.
    const across = lerp(3.6, 9.8, eased)
    const down = lerp(2.9, 7.4, eased)
    const scale = Math.min(box.width / across, box.height / down)
    const turn = lerp(0.8, 0.86, eased) + Math.sin(time * 0.11) * 0.05 * sway
    const rise = lerp(0.2, 0.34, eased) + Math.sin(time * 0.083) * 0.025 * sway
    const visible = height / scale
    // On a tall page a wide lens would bend everything: the eye steps back instead.
    const far = Math.max(lerp(8, 13.5, eased), visible / (2 * Math.tan(THREE.MathUtils.degToRad(27))))
    aim.set(lerp(0, box.width > box.height * 1.25 ? -2.5 : -3, eased), lerp(0, -0.75, eased), 0)
    eye.set(-Math.cos(turn) * Math.cos(rise), Math.sin(rise), Math.sin(turn) * Math.cos(rise)).multiplyScalar(far).add(aim)
    camera.position.copy(eye)
    camera.lookAt(aim)
    const wide = 1 + rush * 0.05
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan((visible * wide) / 2 / far))
    camera.aspect = width / height
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    this.center.set(x / width, 1 - y / height)
    camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height)
    camera.updateMatrixWorld()
  }

  private locate(x: number, launch: number, y = 0): Mark {
    const { camera, width, height } = this
    const point = new THREE.Vector3(x, y, 0).project(camera)
    return { x: (point.x * 0.5 + 0.5) * width, y: (0.5 - point.y * 0.5) * height, presence: smoothstep(0.6, 1, launch) }
  }

  /** A picture of its own size, for a card. */
  photograph(state: Scene, box: Box, width: number, height: number): Marks & { image: HTMLCanvasElement } {
    const before = [this.width, this.height, this.ratio] as const
    this.setSize(width, height, 1)
    const marks = this.render(state, box, 0)
    const image = document.createElement("canvas")
    image.width = width
    image.height = height
    image.getContext("2d")!.drawImage(this.canvas, 0, 0)
    this.setSize(...before)
    return { image, ...marks }
  }
}
