import * as THREE from "three"
import { clamp, damping, lerp, smoothstep } from "../../../shared/math.ts"
import type { Box } from "../../../shared/postcard.ts"
import { type DeviceId, type LandmarkId, sizeOf } from "../thrust.ts"
import { Air, WAY } from "./air.ts"
import { Craft, DEVICE_HEIGHT, metresPerUnit, standOf } from "./craft.ts"
import { Darkroom, nextFrame, type Shot } from "./develop.ts"
import { Heaven } from "./heaven.ts"
import type { Cinema, Staged } from "../film/cinema.ts"
import type { Lab } from "../film/lab.ts"
import type { Reel } from "../film/reel.ts"
import { mapsReady } from "./maps.ts"
import { blankMood, readMood, readShine } from "./moods.ts"
import { CLIMB, OVER_TOWN, SHOTS } from "./shots.ts"
import { Street } from "./street.ts"
import { BUILDERS, SMALL } from "./things/index.ts"
import { discard, type Quality, type Thing } from "./things/thing.ts"
import { Town, TOWN_UNIT } from "./town.ts"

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
  /** Moments gone through by the eye on the way back to the beginning. */
  rewind: number
  /** Nothing drifts, nothing shakes. */
  isQuiet: boolean
  /**
   * The end of the film goes the other way: the device stays where the journey left from, and the towns light up.
   * Then the eye goes into its page, `dive`, and stays there, `rested` seconds after the end.
   */
  homecoming?: { lit: number; dive: number; rested: number }
}

/** Where a name has to be written, in pixels of the picture. */
export interface Mark {
  x: number
  y: number
  /** From 0 to 1. */
  presence: number
  /** Height of the point right above the thing, when its name can go there too. */
  above?: number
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
/** Orders of magnitude between which one picture gives way to the next: what is enlarged, then the town, then the sky. */
const [LAND_FROM, LAND_TO] = [-3.2, -2.75]
const [SKY_FROM, SKY_TO] = [4.36, 4.8]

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

/** The lights the device is seen under. There is one set for each scene it goes through. */
class Lights {
  readonly key = new THREE.DirectionalLight()
  readonly rim = new THREE.DirectionalLight()
  readonly fill = new THREE.HemisphereLight()
  readonly lamp = new THREE.PointLight("#ffffff", 0, 0, 1.5)
  readonly haze = new THREE.FogExp2(0, 0.02)

  constructor(scene: THREE.Scene, reflections: THREE.Texture, hasShadows: boolean) {
    const { key, rim, fill, lamp } = this
    key.position.set(-9, 14, 7)
    rim.position.set(9, 7, -13)
    key.castShadow = hasShadows
    key.shadow.mapSize.setScalar(2048)
    key.target.position.set(-2, -3, -1)
    scene.environment = reflections
    scene.fog = this.haze
    this.reach(1)
    scene.add(key, key.target, rim, rim.target, fill, lamp)
  }

  /** How much of the scene its shadows cover: all of it, or the few millimetres around an ant. */
  reach(share: number): void {
    const { shadow } = this.key
    shadow.normalBias = 0.03 * share
    shadow.bias = -0.0004
    Object.assign(shadow.camera, { left: -13 * share, right: 13 * share, top: 13 * share, bottom: -13 * share, near: 1, far: 46 })
    shadow.camera.updateProjectionMatrix()
  }
}

/**
 * What is too small for any eye goes past enlarged, and shrinks towards the start. From the ant on, the world has its true size:
 * the device travels through it, from a street in Paris to the end of what can be reached.
 */
export class World {
  private readonly renderer: THREE.WebGLRenderer
  private readonly darkroom: Darkroom
  /** What is enlarged. */
  private readonly scene = new THREE.Scene()
  /** What can be touched: the device, and the street while it is there. */
  private readonly stage = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 3000)
  private readonly air: Air
  private readonly craft: Craft
  private readonly studio: Lights
  private readonly outside: Lights
  private readonly mood = blankMood()
  private readonly posts = new Map<LandmarkId, Post>()
  private street: Street | null = null
  private town: Town | null = null
  private heaven: Heaven | null = null
  /** Set once the street, the town and the sky can be shown. */
  private isOutsideReady = false
  private isOutsideStarted = false
  private cinema: Cinema | null = null
  /** What the last screen shows. */
  private lab: Lab | null = null
  /** When it became ready: should somebody have been waiting for it, it comes in softly. */
  private openedAt = 0
  private readonly isSmall: boolean
  private readonly quality: Quality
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
  /** How close the eye is: 1 when all of the device is in the picture. */
  private near = 1

  private readonly canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.isSmall = matchMedia("(pointer: coarse)").matches
    this.quality = { detail: this.isSmall ? 0.5 : 1 }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance" })
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.setPixelRatio(1)
    this.renderer.shadowMap.enabled = !this.isSmall
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.darkroom = new Darkroom(this.renderer, this.isSmall ? 2 : 4, this.isSmall ? 5 : 6)
    this.air = new Air(this.isSmall ? 1600 : 3200, this.isSmall ? 260 : 520)
    this.craft = new Craft(this.isSmall ? 150 : 300)
    const reflections = createReflections(this.renderer)
    this.studio = new Lights(this.scene, reflections, !this.isSmall)
    this.outside = new Lights(this.stage, reflections, !this.isSmall)
    this.outside.haze.color.set("#0d0c10")
    this.scene.add(this.air.group, this.air.far, this.craft.group)
    this.craft.group.rotation.y = -Math.PI / 2
  }

  /** In pixels of the page. */
  setSize(width: number, height: number, ratio: number): void {
    this.width = width
    this.height = height
    this.ratio = ratio
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)]
    this.renderer.setSize(w, h, false)
    this.darkroom.setSize(w, h)
    this.heaven?.setSize(w, h)
    this.cinema?.setSize(w, h)
    this.lab?.setSize(width, height, ratio)
  }

  /** The film is only fetched, then made, when somebody gets near the end. */
  async openCinema(): Promise<void> {
    if (this.cinema) return
    const [{ Cinema }, { Lab }] = await Promise.all([import("../film/cinema.ts"), import("../film/lab.ts")])
    const [width, height] = [Math.round(this.width * this.ratio), Math.round(this.height * this.ratio)]
    const cinema = await Cinema.open(this.renderer, this.darkroom, this.quality, { width, height }, new THREE.Vector2(0.5, 0.5), nextFrame)
    // The page may have changed size in the meantime.
    cinema.setSize(Math.round(this.width * this.ratio), Math.round(this.height * this.ratio))
    const { width: wide, height: high, ratio } = this
    this.lab = await Lab.open(this.renderer, this.quality, { width: wide, height: high, ratio }, nextFrame)
    this.lab.setSize(this.width, this.height, this.ratio)
    this.cinema = cinema
  }

  /** Before the film starts: where it will end, and how many are there. */
  expect(device: DeviceId, inside: number): void {
    const { craft, lab } = this
    craft.dress(device)
    lab?.fit(craft.format.x / craft.format.y, craft.round, device === "phone")
    lab?.count(inside)
  }

  /** Whether the film can start. */
  get hasCinema(): boolean {
    return !!this.cinema && this.isOutsideReady
  }

  /** Draws the film: its own pictures, then the way back through the ones of the journey. */
  screen(reel: Reel, seconds: number, state: Scene, box: Box, dt: number): void {
    const [width, height] = [Math.round(this.width * this.ratio), Math.round(this.height * this.ratio)]
    const time = state.isQuiet ? 4 + seconds * 0.25 : seconds
    if (!this.cinema) return
    if (this.cinema.render(reel, time, width, height)) {
      this.relax(dt)
      return
    }
    const { lab } = this
    const { light, homecoming } = state
    if (lab && homecoming) lab.update({ light, dive: homecoming.dive, rested: homecoming.rested, time, dt, isQuiet: state.isQuiet })
    if (lab && homecoming?.dive === 1) {
      this.relax(dt)
      lab.drawWhole(this.camera)
      return
    }
    this.render(state, box, dt, this.cinema.veil(reel, time, width, height))
  }

  /** Whether what is around the goal can already be shown. */
  isSettled(goal: LandmarkId): boolean {
    const at = SMALL.indexOf(goal)
    if (at < 0) return this.isOutsideReady
    return SMALL.slice(Math.max(0, at - 1), at + 2).every((id) => this.posts.get(id)?.isReady) && (at < SMALL.length - 1 || this.isOutsideReady)
  }

  /** What has just been crossed lights up. */
  cross(): void {
    this.flash = 1
  }

  /** Starts over. The world outside stays: it is too long to build twice. */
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
    const isOut = !SMALL.includes(goal) && this.isOutsideReady && performance.now() - this.openedAt > 2000
    const at = SMALL.includes(goal) ? SMALL.indexOf(goal) : SMALL.length
    for (const id of [...this.posts.keys()]) if (isOut ? goal !== "ant" : SMALL.indexOf(id) < at - 2) this.leave(id)
    if (this.isBusy || (isCalm && performance.now() - this.preparedAt < 220)) return
    const missing = SMALL.slice(Math.max(0, at - 2), isCalm ? undefined : at + 3).find((id) => !this.posts.has(id))
    if (!missing || isOut) {
      if (!this.isOutsideStarted) void this.buildOutside()
      return
    }
    const thing = BUILDERS[missing]!(this.quality)
    const post: Post = { thing, size: sizeOf(missing), isReady: false }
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

  /** The street, the town, then the sky: each one is heavy, and has all the time of the first metres to get ready. */
  private async buildOutside(): Promise<void> {
    this.isOutsideStarted = this.isBusy = true
    try {
      const { darkroom, quality, stage, renderer } = this
      const street = new Street(quality)
      stage.add(street.group)
      await darkroom.rehearseAll({ scene: stage, camera: this.camera }, true)
      await nextFrame()
      const town = new Town(quality)
      await darkroom.rehearseAll(town)
      await nextFrame()
      const heaven = await Heaven.open(quality, nextFrame)
      heaven.setSize(Math.round(this.width * this.ratio), Math.round(this.height * this.ratio))
      await mapsReady()
      await darkroom.rehearseAll(heaven)
      heaven.warm(renderer)
      Object.assign(this, { street, town, heaven, isOutsideReady: true, openedAt: performance.now() })
    } finally {
      this.isBusy = false
      this.preparedAt = performance.now()
    }
  }

  /** On a slow machine, a smaller picture is better than a jerky one. */
  private relax(dt: number): void {
    this.pace = lerp(this.pace, dt, 0.03)
    if (this.pace < 0.026 || this.isBusy || this.ratio <= 0.75) return
    this.pace = 1 / 60
    this.setSize(this.width, this.height, Math.max(0.75, this.ratio * 0.8))
  }

  /** `box` is the part of the page left for the picture, `veil` something that can still be seen over it. */
  render(state: Scene, box: Box, dt: number, veil: { shot: Shot; share: number } | null = null): Marks {
    const { craft, camera, darkroom, mood } = this
    const { distance, launch, time, isQuiet, light, device } = state
    this.prepare(state.goal, launch === 0 || state.haste < 0.4)
    this.relax(dt)
    const eased = smoothstep(0, 1, launch)
    this.rush = lerp(this.rush, isQuiet ? 0 : clamp(state.haste / 3, 0, 1), damping(5, dt))
    this.flash = Math.max(0, this.flash - dt * 1.6)
    this.drift += isQuiet ? 0 : dt * 0.004

    const at = Math.log10(Math.max(1e-13, distance))
    // While the world outside is being built, the last of the small ones waits for it.
    const out = this.isOutsideReady ? Math.min(smoothstep(LAND_FROM, LAND_TO, at), (performance.now() - this.openedAt) / 1500) : 0
    const shot = SHOTS.read(at)
    const sway = isQuiet ? 0 : lerp(1, shot.float, out)
    this.frame(box, eased, out, at, device, time, isQuiet ? 0 : lerp(1, shot.float, out))

    craft.dress(device)
    const lab = state.homecoming && light > 0.002 ? this.lab : null
    craft.show(lab?.glow ?? null)
    craft.update(light, lerp(lerp(0.35, 1, eased), 0.5, out), lerp(1, 0.42 * smoothstep(0.02, 0.7, shot.zoom), out), time, (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / (this.height * this.ratio))
    craft.group.scale.setScalar(DEVICE_HEIGHT)
    const lean = lerp((0.16 + Math.sin(time * 0.29) * 0.07 * sway) * lerp(1.2, 1, eased), 0.16 * shot.float + Math.sin(time * 0.29) * 0.07 * sway, out)
    craft.group.rotation.set(Math.sin(time * 0.37) * 0.05 * sway, -Math.PI / 2 + lean, Math.sin(time * 0.23) * 0.05 * sway + 0.04 * lerp(1, shot.float, out), "YXZ")
    craft.group.position.set(0, Math.sin(time * 0.6) * 0.05 * sway, 0)
    if (state.homecoming) {
      const { x, y, z } = CLIMB.read(at)
      craft.group.position.set(-x, -y, -z).divideScalar(metresPerUnit(device))
    }

    if (state.homecoming?.dive) this.dive(state.homecoming.dive)

    const micro = out < 1 ? this.showSmall(state) : null
    const edges = { top: this.locate(0, 1, 1.05).y, bottom: this.locate(0, 1, -1.05).y, left: this.locate(-0.7, 1).x, right: this.locate(0.6, 1).x }
    const look = { halo: 0.85, time: isQuiet ? 0 : time, center: this.center }
    if (out === 0) {
      this.scene.add(craft.group)
      darkroom.render({ scene: this.scene, camera }, { ...look, exposure: mood.exposure })
      return { ...micro!, ...edges }
    }
    if (out < 1) {
      this.scene.add(craft.group)
      darkroom.takeGhost({ scene: this.scene, camera })
    }
    this.stage.add(craft.group)
    const { finish, start, exposure } = this.showOutside(state, at)
    const sky = smoothstep(SKY_FROM, SKY_TO, at)
    const [town, heaven] = [this.town!, this.heaven!]
    darkroom.takeBackdrop(sky < 1 ? town : heaven)
    if (sky > 0 && sky < 1) darkroom.takeGhost(heaven)
    if (veil) darkroom.takeGhost(veil.shot)
    const ghost = veil ? { share: veil.share, isOver: true } : out < 1 ? { share: 1 - out, isOver: true } : sky > 0 && sky < 1 ? { share: sky, isOver: false } : null
    darkroom.render({ scene: this.stage, camera }, { ...look, exposure: lerp(mood.exposure, exposure, out) }, true, ghost)
    if (lab && craft.page) lab.drawOn(craft.page, craft.format.x, craft.format.y, camera, state.homecoming!.dive)
    if (!micro) return { start, finish, ...edges }
    const mix = (from: Mark, to: Mark): Mark => (out < 0.5 ? { ...from, presence: from.presence * (1 - out * 2) } : { ...to, presence: to.presence * (out * 2 - 1) })
    return { start: mix(micro.start, start), finish: mix(micro.finish, finish), ...edges }
  }

  /** Everything starts from the same point, left behind, and gets smaller and smaller. */
  private showSmall({ distance, launch, light, time, haste, isQuiet, goal }: Scene): Pick<Marks, "start" | "finish"> {
    const { mood, studio, scene, air, camera } = this
    const { key, rim, fill, haze, lamp } = studio
    const units = WAY / (distance + FIRST_STEP)
    const covered = distance * units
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
    air.far.position.copy(camera.position)
    air.group.position.x = WAY - covered
    const target = sizeOf(goal) * units
    air.ring.position.x = -WAY + target
    air.gate.presence.value = smoothstep(0.55, 1, launch) * smoothstep(70, 30, target)
    air.gate.flash.value = this.flash
    air.update(mood, {
      time,
      drift: this.drift,
      zoom: Math.log(distance + FIRST_STEP),
      units,
      smear: isQuiet ? 0 : Math.min(0.12, haste / 48),
      presence: smoothstep(0.4, 1, launch),
      density: (this.height * this.ratio) / 900,
      focus: camera.position.length(),
    })
    return { start: this.locate(-covered, launch), finish: this.locate(target - covered, launch, -1.02) }
  }

  /** The street, then the town, then the sky, each at its own size around the device. */
  private showOutside({ device, distance, goal, light, time, rewind, homecoming }: Scene, at: number): { start: Mark; finish: Mark; exposure: number } {
    const { camera, stage, outside, height, ratio, width } = this
    const [street, town, heaven] = [this.street!, this.town!, this.heaven!]
    const { key, rim, fill, lamp, haze } = outside
    const unit = metresPerUnit(device)
    const place = CLIMB.read(at)
    const shine = readShine(at, rewind)
    street.update(device, place.x, place.y, at, time, light)

    // The town is far enough to be seen by an eye of its own, that ends up looking down.
    const pixels = height * ratio
    const density = pixels / 900
    if (at < SKY_TO) {
      const { pitch, own } = OVER_TOWN.read(at)
      const { yaw } = SHOTS.read(at)
      town.camera.position.set(place.x, place.y, place.z).addScaledVector(camera.position, unit).divideScalar(TOWN_UNIT)
      // From the ground up, never under it.
      town.camera.position.y = Math.max(0.004, town.camera.position.y)
      const down = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, yaw - Math.PI / 2, 0, "YXZ"))
      town.camera.quaternion.copy(camera.quaternion).slerp(down, own)
      town.camera.near = clamp(town.camera.position.y * 0.2, 0.02, 20)
      this.borrowLens(town.camera)
      town.update(time, at)
    }
    if (at > SKY_FROM) {
      this.borrowLens(heaven.camera)
      heaven.update({ distance, time, rewind, density, height: pixels, isNarrow: width < 760, lit: homecoming?.lit })
      this.borrowLens(heaven.camera)
      heaven.prepare(this.renderer, density)
    }

    // Lamps, then the Moon over the town, then the Sun: the device is lit by what lights the rest.
    const { near } = this
    outside.reach(clamp(near, 0.05, 1))
    const sun = heaven.light.clone().applyQuaternion(camera.quaternion)
    const high = new THREE.Vector3(-9, 14, 7).normalize()
    key.target.position.copy(this.aim).multiplyScalar(clamp(1.4 - near, 0, 1))
    key.position.copy(high.lerp(sun, smoothstep(SKY_FROM, 5.4, at) * smoothstep(17, 15, at)).normalize()).multiplyScalar(18).add(key.target.position)
    key.color.copy(shine.key)
    key.intensity = shine.keyPower
    rim.color.copy(shine.rim)
    rim.intensity = shine.rimPower
    fill.color.copy(shine.over)
    fill.groundColor.copy(shine.under)
    fill.intensity = shine.ambient * 2.2
    stage.environmentIntensity = shine.gloss * 0.5
    haze.density = 0.0025 * unit * smoothstep(2.4, 1.4, at)
    const { x, y, z } = street.lamp
    lamp.color.set("#ffb566")
    lamp.position.set((x - place.x) / unit, standOf(device).ground + (y - place.y) / unit, z / unit)
    lamp.intensity = smoothstep(2.3, 1.2, at) * 1.5 * (4 / unit) ** lamp.decay

    const found = this.find(goal, device, at, place.x)
    const start = this.project(new THREE.Vector3(-place.x / unit, standOf(device).ground - place.y / unit, 0), camera)
    return { start: { ...start, presence: start.presence * smoothstep(1.7, 1.3, at) * smoothstep(-1.9, -1.4, at) }, finish: found, exposure: shine.exposure }
  }

  /** Where the name of something has to be written: under it, wherever it is. */
  private find(id: LandmarkId, device: DeviceId, at: number, x: number): Mark {
    const unit = metresPerUnit(device)
    const { ground } = standOf(device)
    const onGround = (px: number, py: number, pz: number) => this.project(new THREE.Vector3((px - x) / unit, ground + py / unit, pz / unit), this.camera)
    if (id === "ant") return this.project(this.street!.markOf("ant"), this.camera)
    if (id === "coin") return this.project(this.street!.markOf("coin"), this.camera)
    if (id === "guitar") return onGround(0.35, 0.1, -0.5)
    if (id === "bus") return onGround(Math.min(10, x + 3), 0.4, -3.2)
    if (id === "tower") return this.project(this.town!.top.clone().multiply(new THREE.Vector3(1, 0.62, 1)), this.town!.camera)
    if (at < SKY_TO && id === "paris") return this.project(new THREE.Vector3(), this.town!.camera)
    const place = this.heaven!.markOf(id)
    if (at <= SKY_FROM || !place) return { x: this.width / 2, y: this.height / 2, presence: 0 }
    const top = this.heaven!.topOf(id)
    return { ...this.project(place, this.heaven!.camera), above: top ? this.project(top, this.heaven!.camera).y : undefined }
  }

  private project(place: THREE.Vector3, camera: THREE.PerspectiveCamera): Mark {
    const { width, height } = this
    const isAhead = place.clone().applyMatrix4(camera.matrixWorldInverse).z < 0
    const point = place.clone().project(camera)
    const [x, y] = [(point.x * 0.5 + 0.5) * width, (0.5 - point.y * 0.5) * height]
    // Gone from the picture, it takes its name with it.
    const inside = Math.min(x, width - x, y, height - y)
    return { x, y, presence: isAhead ? smoothstep(-60, 20, inside) : 0 }
  }

  /** The eyes that look at the town and at the sky see through the same lens as the one that looks at the device. */
  private borrowLens(camera: THREE.PerspectiveCamera): void {
    const { fov, aspect, view } = this.camera
    camera.fov = fov
    camera.aspect = aspect
    if (view) camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height)
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
  }

  /** The eye, behind the device and to its side, looking where it goes. */
  private frame(box: Box, eased: number, out: number, at: number, device: DeviceId, time: number, sway: number): void {
    const { camera, eye, aim, width, height, rush } = this
    const isNarrow = width < 760
    const shot = SHOTS.read(at)
    // Units to fit in the box: first the device alone, then the way behind it, then what is around it.
    const mix = (from: number, to: number) => from ** (1 - out) * to ** out
    const across = mix(lerp(3.6, 9.8, eased), 4.4 * shot.zoom)
    const down = mix(lerp(2.9, 7.4, eased), 5.2 * shot.zoom)
    const scale = Math.min(box.width / across, box.height / down)
    const turn = lerp(lerp(0.8, 0.86, eased), shot.yaw, out) + Math.sin(time * 0.11) * 0.05 * sway
    const rise = lerp(lerp(0.2, 0.34, eased), shot.rise, out) + Math.sin(time * 0.083) * 0.025 * sway
    const visible = height / scale
    // On a tall page a wide lens would bend everything: the eye steps back instead.
    const stepped = Math.max(lerp(8, 13.5, eased), visible / (2 * Math.tan(THREE.MathUtils.degToRad(27))))
    const lens = Math.max(shot.lens, isNarrow ? 56 : 0)
    const far = mix(stepped, visible / (2 * Math.tan(THREE.MathUtils.degToRad(lens / 2))))
    eye.set(-Math.cos(turn) * Math.cos(rise), Math.sin(rise), Math.sin(turn) * Math.cos(rise))
    const right = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn))
    const up = new THREE.Vector3().crossVectors(eye, right)
    const { ground, ant } = standOf(device)
    const focus = new THREE.Vector3(ant.x, ant.y + 0.02, 0).multiplyScalar(shot.focus)
    focus.addScaledVector(right, -shot.right * shot.zoom * (isNarrow ? 0.25 : 1)).addScaledVector(up, shot.down * shot.zoom)
    aim.set(lerp(0, box.width > box.height * 1.25 ? -2.5 : -3, eased), lerp(0, -0.75, eased), 0).lerp(focus, out)
    eye.multiplyScalar(far).add(aim)
    // Never under the pavement.
    if (out > 0 && at < 2) eye.y = Math.max(eye.y, lerp(eye.y, ground - CLIMB.read(at).y / metresPerUnit(device) + 0.14 * shot.zoom, out))
    camera.position.copy(eye)
    camera.lookAt(aim)
    const wide = 1 + rush * 0.05
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan((visible * wide) / 2 / far))
    camera.near = lerp(0.1, clamp(far * 0.06, 0.004, 0.4), out)
    camera.aspect = width / height
    this.near = lerp(1, clamp(shot.zoom, 0, 1), out)
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    this.center.set(x / width, 1 - y / height)
    camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height)
    camera.updateMatrixWorld()
  }

  /** From where the eye is, `share` of the way to the place where the page of the device fills the picture. */
  private dive(share: number): void {
    const { camera, craft, aim, width, height, center } = this
    if (!craft.page || share <= 0) return
    craft.group.updateMatrixWorld(true)
    const { matrixWorld } = craft.page
    const [side, up, ahead] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    matrixWorld.extractBasis(side, up, ahead)
    const [wide, high] = [craft.format.x * side.length(), craft.format.y * up.length()]
    const middle = new THREE.Vector3().setFromMatrixPosition(matrixWorld)
    const near = Math.min(wide / camera.aspect, high) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
    const from = camera.position.clone().sub(middle)
    const far = from.length()
    // It turns to face the page first, then goes straight in.
    const turned = smoothstep(0, 0.8, share)
    const way = from.normalize().lerp(ahead.normalize(), turned).normalize()
    camera.position.copy(middle).addScaledVector(way, far ** (1 - share) * near ** share)
    camera.up.set(0, 1, 0).lerp(up.normalize(), turned).normalize()
    camera.lookAt(aim.clone().lerp(middle, smoothstep(0, 0.6, share)))
    camera.up.set(0, 1, 0)
    camera.near = Math.min(camera.near, near * 0.2)
    if (camera.view) camera.setViewOffset(width, height, camera.view.offsetX * (1 - turned), camera.view.offsetY * (1 - turned), width, height)
    center.lerp(new THREE.Vector2(0.5, 0.5), turned)
    camera.updateMatrixWorld()
  }

  private locate(x: number, launch: number, y = 0): Mark {
    const { camera, width, height } = this
    const point = new THREE.Vector3(x, y, 0).project(camera)
    return { x: (point.x * 0.5 + 0.5) * width, y: (0.5 - point.y * 0.5) * height, presence: smoothstep(0.6, 1, launch) }
  }

  /** Moments of the film one above the other, like layers of rock. */
  layers(moments: readonly (readonly [Staged, number])[], width: number, height: number): HTMLCanvasElement {
    const before = [this.width, this.height, this.ratio] as const
    const image = document.createElement("canvas")
    image.width = width
    image.height = height
    const high = Math.ceil(height / moments.length)
    this.setSize(width, high, 1)
    moments.forEach(([id, share], i) => {
      this.cinema?.still(id, share, width, high)
      image.getContext("2d")!.drawImage(this.canvas, 0, i * high)
    })
    this.setSize(...before)
    return image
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
