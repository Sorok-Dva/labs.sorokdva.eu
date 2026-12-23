import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { createInvitation } from "../shared/invitation.ts"
import { t } from "../shared/i18n.ts"
import { keeper } from "../shared/keeper.ts"
import { reducedMotion } from "../shared/loop.ts"
import { clamp, lerp, smoothstep, TAU } from "../shared/math.ts"
import { signal } from "../shared/signal.ts"
import { playNoise, playTone } from "../shared/sound.ts"
import { type Back, DOOR, type DoorParts } from "./back.ts"
import { createButton, element } from "./dom.ts"
import { NOTES, strike } from "./notes.ts"
import { outsideAt } from "./outside.ts"
import { readLastPage } from "./pages.ts"
import type { Small } from "./small.ts"
import type { Instrument } from "./view.ts"

export interface Shot {
  position: THREE.Vector3
  target: THREE.Vector3
  /** Part of the window by which the picture is moved. */
  shift: THREE.Vector2
}

/** In seconds: when things begin and end, the first time and the next ones. */
const FIRST = { small: [0.2, 1.8], away: [1.5, 6], turn: [3.4, 14.2], notes: [4.4, 1.5], near: [13.4, 18.6], door: [17.4, 21], end: 20.4 }
const AGAIN = { small: [0, 0.1], away: [0, 2.6], turn: [0.3, 6.2], notes: [Infinity, 0], near: [4.8, 8.4], door: [7.4, 10], end: 9 }
const LAMP = { lit: 1.1, carried: [1.7, 6.6], engraved: 7, end: 8.2 }
const RETURN = { door: [0, 1.6], away: [0.6, 4], turn: [1.2, 8.6], home: [6.4, 10], end: 10 }

/** The sun, seen from where it goes behind the furniture. Same place as in hub/space.ts. */
const SUN = new THREE.Vector3(2.6, 1.15, -13)
/** Where the lamp stays for good, on the side of the furniture, and the nail it comes from. Measured in the body. */
const HOOK = new THREE.Vector3(-2.62, 1.5, 0.58)
const NAIL = new THREE.Vector3(-1.06, 0.62, -0.904)
/** On the way it is held out, to see where one is. */
const HAND = new THREE.Vector3(2.5, 0.5, -3.4)
const GRAINS = 1100

const between = ([from, to]: readonly number[], time: number): number => smoothstep(from, to, time)
/** Slower at both ends: heavy things do not start at once. */
const heavy = (range: readonly number[], time: number): number => {
  const x = clamp((time - range[0]) / (range[1] - range[0]), 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

type Phase = "off" | "going" | "reading" | "lighting" | "staying" | "returning"

/** The furniture turns round. */
export class Finale {
  readonly hook = new THREE.Group()
  yaw = 0
  private phase: Phase = "off"
  private time = 0
  private script = FIRST
  private startYaw = 0
  private door = 0
  private readonly furniture: Instrument
  private readonly back: Back
  private readonly parts: DoorParts
  private readonly small: Small
  private readonly onChange: () => void
  private readonly startShot: Shot = { position: new THREE.Vector3(), target: new THREE.Vector3(), shift: new THREE.Vector2() }
  private readonly lampLight = new THREE.PointLight("#ffab57", 0, 8, 1.6)
  private readonly doorLight = new THREE.PointLight("#ffffff", 0, 7, 1.5)
  /** What the sun throws back from everything that turns around it. The boards would be green without it. */
  private readonly glimmer = new THREE.DirectionalLight("#ffb27a", 0)
  private readonly intensities: number[]
  private readonly fall: Fall
  private readonly panel = element("section", "keeper-page")
  private readonly veil = element("div", "keeper-veil")
  private knocked = 0
  private creaked = 0
  /** Steps of a phase that have already made their noise. */
  private readonly done = new Set<string>()

  constructor(furniture: Instrument, back: Back, parts: DoorParts, small: Small, onChange: () => void) {
    this.furniture = furniture
    this.back = back
    this.parts = parts
    this.small = small
    this.onChange = onChange
    this.intensities = furniture.lights.map(({ intensity }) => intensity)
    this.fall = new Fall()
    furniture.scene.add(this.fall.points)
    this.addHook()
    back.lantern.group.add(this.lampLight)
    this.lampLight.position.y = -0.34
    this.doorLight.position.set(0, DOOR.y, 0.7)
    back.group.add(this.doorLight)
    this.glimmer.position.copy(SUN).negate().add(new THREE.Vector3(2.5, 3, 0))
    furniture.scene.add(this.glimmer)
    this.panel.tabIndex = -1
    this.panel.hidden = true
    this.veil.ariaHidden = "true"
    document.body.append(this.veil, this.panel)
    if (this.isKeeper) this.settleLamp(1)
    addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.isOn && this.phase !== "lighting" && this.phase !== "returning") this.leave()
    })
  }

  get isOn(): boolean {
    return this.phase !== "off"
  }

  get isLit(): boolean {
    return this.back.lantern.power > 0.5 && this.phase === "off"
  }

  private get isKeeper(): boolean {
    return keeper.read().since !== null
  }

  /** An iron arm on the side, that was there all along and that nobody had any reason to notice. */
  private addHook(): void {
    const iron = new THREE.MeshStandardMaterial({ color: "#3a2f27", metalness: 0.7, roughness: 0.5 })
    const add = (geometry: THREE.BufferGeometry, x: number, y: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, iron)
      mesh.position.set(x, y, 0)
      mesh.castShadow = true
      this.hook.add(mesh)
      return mesh
    }
    add(new RoundedBoxGeometry(0.03, 0.34, 0.07, 2, 0.008), -0.33, -0.06)
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 10).rotateZ(Math.PI / 2), -0.16, 0.05)
    add(new THREE.CylinderGeometry(0.01, 0.01, 0.31, 10), -0.21, -0.07).rotation.z = -0.95
    add(new THREE.TorusGeometry(0.032, 0.009, 8, 20, Math.PI * 1.3), 0.01, 0.02).rotation.z = Math.PI * 0.9
    this.hook.position.copy(HOOK)
    this.hook.rotation.y = Math.PI
    this.hook.scale.x = 1.38
    this.hook.visible = this.isKeeper
    this.furniture.body.add(this.hook)
  }

  start(): void {
    if (this.isOn) return
    this.script = this.isKeeper ? AGAIN : FIRST
    this.begin("going")
    this.startYaw = this.small.pull
    const { camera } = this.furniture
    this.startShot.position.copy(camera.position)
    camera.getWorldDirection(this.startShot.target).multiplyScalar(6).add(camera.position)
    this.startShot.shift.set(innerWidth > 960 ? -0.2 : 0, 0)
    this.knocked = this.creaked = 0
    this.fall.begin()
    const light = this.back.doorway.show(outsideAt(new Date()), camera.aspect > 1)
    this.doorLight.color.copy(light)
    document.body.classList.add("is-finale")
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    playNoise({ frequency: 480, duration: 1.4, gain: 0.3, q: 0.6 })
    if (reducedMotion) this.cut(() => {
      this.furniture.close()
      this.time = this.script.end
    })
  }

  /** Without movement, a story goes from one picture to the next. */
  private cut(change: () => void): void {
    this.veil.classList.add("is-drawn")
    setTimeout(() => {
      change()
      setTimeout(() => this.veil.classList.remove("is-drawn"), 80)
    }, 420)
  }

  private begin(phase: Phase): void {
    this.phase = phase
    this.time = 0
    this.done.clear()
  }

  private once(name: string, isTime: boolean, act: () => void): void {
    if (!isTime || this.done.has(name)) return
    this.done.add(name)
    act()
  }

  // What is written there

  private showPage(): void {
    const { tune } = keeper.read()
    const { page, taken } = readLastPage(tune)
    const isKeeper = this.isKeeper
    const text = element("blockquote")
    text.append(...page.map((line) => element("p", "", line)))
    const actions = element("div", "keeper-actions")
    if (isKeeper) actions.append(this.createReturn(), this.createWayOut())
    else {
      const take = createButton(t("Prendre la lampe", "Take the lamp"))
      take.addEventListener("click", () => {
        take.disabled = true
        this.panel.classList.add("is-leaving")
        this.begin("lighting")
        this.panel.dataset.taken = taken
        if (reducedMotion) this.cut(() => (this.time = LAMP.end - 0.2))
      })
      actions.append(take)
    }
    this.fillPanel([text, actions])
  }

  private createReturn(): HTMLButtonElement {
    const button = createButton(t("Revenir devant", "Go back to the front"))
    button.addEventListener("click", () => this.leave())
    return button
  }

  private createWayOut(): HTMLAnchorElement {
    const text = t("Dehors, il y a du monde", "There are people outside")
    const link = createInvitation("text-button", text)
    link.textContent = text
    return link
  }

  private fillPanel(children: Node[]): void {
    this.panel.replaceChildren(...children)
    this.panel.classList.remove("is-leaving")
    this.panel.hidden = false
    this.panel.focus({ preventScroll: true })
  }

  private takePosition(): void {
    const today = new Date()
    const since = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-")
    keeper.write({ since })
    signal("new-keeper")
    this.back.engrave(since)
    ;[0, 1, 2].forEach((i) => playNoise({ frequency: 3100 + i * 240, duration: 0.06, gain: 0.5, q: 5, delay: i * 0.13 }))
    playTone({ frequency: 660, duration: 2.4, gain: 0.07, type: "triangle", delay: 0.4 })
  }

  private leave(): void {
    if (this.phase === "returning" || !this.isOn) return
    this.panel.classList.add("is-leaving")
    // Leaving before the end is allowed at any moment: the furniture turns back from where it is.
    if (this.phase === "going" && this.time < this.script.away[0]) return this.stop()
    this.startYaw = this.yaw
    this.startShot.position.copy(this.furniture.camera.position)
    this.furniture.camera.getWorldDirection(this.startShot.target).multiplyScalar(6).add(this.furniture.camera.position)
    this.startShot.shift.copy(this.shift)
    this.begin("returning")
    this.furniture.close()
    if (reducedMotion) this.cut(() => (this.time = RETURN.end))
  }

  private stop(): void {
    this.phase = "off"
    this.yaw = this.door = this.small.door = 0
    this.panel.hidden = true
    this.panel.replaceChildren()
    document.body.classList.remove("is-finale")
    scrollTo(0, 0)
    this.furniture.lights.forEach((light, i) => (light.intensity = this.intensities[i]))
    this.parts.pose({ bolts: [1, 1, 1, 1, 1], lock: 1, door: 0 })
    this.fall.points.visible = false
    this.onChange()
  }

  // Where everything is

  private readonly shift = new THREE.Vector2()

  private settleLamp(amount: number): void {
    const { group } = this.back.lantern
    if (group.parent !== this.furniture.body) this.furniture.body.add(group)
    const [away, held, back] = [(1 - amount) ** 2, 2 * amount * (1 - amount), amount ** 2]
    group.position.set(0, 0, 0).addScaledVector(NAIL, away).addScaledVector(HAND, held).addScaledVector(HOOK, back)
    group.rotation.z = reducedMotion ? 0 : Math.sin(amount * 21) * 0.2 * held
    this.hook.visible = amount > 0
  }

  update(dt: number, time: number): void {
    const { lantern } = this.back
    if (this.isKeeper) lantern.power = 1
    if (this.phase === "off") {
      const light = lantern.update(time, reducedMotion)
      this.lampLight.intensity = 5.5 * light
      return
    }
    this.time += dt
    if (this.phase === "going") this.go()
    else if (this.phase === "lighting") this.light()
    else if (this.phase === "returning") this.comeBack()
    if (!this.isOn) return
    const light = lantern.update(time, reducedMotion)
    this.lampLight.intensity = 9 * light
    this.back.doorway.update(reducedMotion ? 0 : time)
    this.parts.pose({ bolts: [1, 1, 1, 1, 1], lock: 1, door: this.door })
    this.glimmer.intensity = 1.25 * smoothstep(0.9, 2.4, -this.yaw) * (1 - smoothstep(-Math.PI - 0.3, -Math.PI - 1.4, this.yaw)) * lerp(1, 0.22, this.door)
    const { night } = this.back.doorway.mesh.material.uniforms
    this.doorLight.intensity = this.door * lerp(9, 5.5, night.value)
    this.fall.update(this.time, this.yaw + this.furniture.homeYaw, this.phase === "going")
  }

  private dim(amount: number): void {
    this.furniture.lights.forEach((light, i) => (light.intensity = this.intensities[i] * lerp(1, i ? 0.4 : 0.3, amount)))
  }

  private go(): void {
    const { script, time } = this
    this.small.door = Math.max(this.small.door, between(script.small, time))
    this.once("close", time > script.small[1], () => this.furniture.close())
    this.dim(between([script.away[0], script.turn[0] + 3], time))
    this.yaw = lerp(this.startYaw, -Math.PI - this.furniture.homeYaw, heavy(script.turn, time))
    const { tune } = keeper.read()
    const [first, gap] = script.notes
    if (this.knocked < tune.length && time > first + this.knocked * gap) {
      const key = tune[this.knocked++]
      strike(NOTES[key].step, { gain: 1.1, length: 1.7 })
      strike(NOTES[key].step - 5, { gain: 0.35, length: 2, delay: 0.02 })
      this.furniture.knock(key)
    }
    // Old wood, that had got used to standing still.
    if (time > script.turn[0] + this.creaked * 1.7 && time < script.turn[1]) {
      this.creaked++
      playNoise({ frequency: 82 + (this.creaked % 3) * 21, duration: 1.7, gain: 0.55, q: 4 })
    }
    this.door = heavy(script.door, time)
    this.once("open", time > script.door[0], () => {
      playNoise({ frequency: 190, duration: 0.2, gain: 1, q: 3 })
      playNoise({ frequency: 520, duration: 4.5, gain: 0.22, q: 0.5, delay: 0.5 })
      ;[220, 330, 440, 554].forEach((frequency, i) => playTone({ frequency, duration: 6, gain: 0.035, type: "triangle", delay: 1 + i * 0.35 }))
    })
    this.once("page", time >= script.end, () => {
      this.showPage()
      this.phase = "reading"
      // The door may still have a little way to go.
      this.time = Math.min(this.time, script.door[1])
      this.door = 1
    })
  }

  private light(): void {
    const { lantern } = this.back
    const { time } = this
    this.once("spark", time > LAMP.lit - 0.5, () => {
      playNoise({ frequency: 5200, duration: 0.5, gain: 0.3, q: 0.8 })
      ;[523, 784, 1047].forEach((frequency, i) => playTone({ frequency, duration: 3, gain: 0.05, delay: 0.5 + i * 0.16 }))
    })
    lantern.power = Math.max(lantern.power, between([LAMP.lit - 0.35, LAMP.lit + 0.5], time))
    this.settleLamp(heavy(LAMP.carried, time))
    this.once("engraved", time > LAMP.engraved, () => this.takePosition())
    this.once("said", time >= LAMP.end, () => {
      this.phase = "staying"
      const actions = element("div", "keeper-actions")
      actions.append(this.createReturn(), this.createWayOut())
      this.fillPanel([element("h2", "", this.panel.dataset.taken), actions])
    })
  }

  private comeBack(): void {
    const { time } = this
    this.door = Math.min(this.door, 1 - heavy(RETURN.door, time))
    this.once("shut", time > RETURN.door[1], () => playNoise({ frequency: 150, duration: 0.24, gain: 1, q: 1.4 }))
    // Always onwards: nobody turns a piece of furniture twice the same way.
    const isPast = this.startYaw < -Math.PI / 2
    this.yaw = lerp(this.startYaw, isPast ? -TAU : 0, heavy(RETURN.turn, time))
    this.dim(1 - between(RETURN.home, time))
    this.small.door = 0
    this.once("creak", time > RETURN.turn[0], () => {
      for (let i = 0; i < 4; i++) playNoise({ frequency: 90 + i * 14, duration: 1.6, gain: 0.4, q: 4, delay: i * 1.7 })
    })
    this.once("home", time > RETURN.home[0], () => document.body.classList.add("is-back"))
    if (time < RETURN.end) return
    document.body.classList.remove("is-back")
    this.stop()
  }

  /** Far away, with the sun exactly behind. */
  private farShot(): Shot {
    const { camera } = this.furniture
    const visible = 2 * Math.tan((camera.fov * Math.PI) / 360)
    const distance = Math.max(5.41 / (visible * 0.73), 4.66 / (visible * camera.aspect * 0.88))
    return { position: SUN.clone().normalize().multiplyScalar(-distance), target: new THREE.Vector3(0, -0.05, 0), shift: new THREE.Vector2(0, 0) }
  }

  /** In front of the door, with room for a page. */
  private nearShot(): Shot {
    const { camera } = this.furniture
    const visible = 2 * Math.tan((camera.fov * Math.PI) / 360)
    const isWide = camera.aspect > 1
    const distance = Math.max(3.75 / visible, 1.34 / (visible * camera.aspect * (isWide ? 0.4 : 0.6)))
    const height = DOOR.y + (isWide ? 0.52 : 0.35)
    // On a narrow window, the lamp has to be in the picture.
    const side = isWide ? 0 : 0.2
    return { position: new THREE.Vector3(isWide ? -0.5 : side, height + 0.12, 0.745 + distance), target: new THREE.Vector3(side, height, 0.745), shift: new THREE.Vector2(isWide ? -0.17 : 0, isWide ? 0 : 0.19) }
  }

  private mix(a: Shot, b: Shot, amount: number): Shot {
    return { position: a.position.clone().lerp(b.position, amount), target: a.target.clone().lerp(b.target, amount), shift: a.shift.clone().lerp(b.shift, amount) }
  }

  shot(): Shot {
    const { script, time } = this
    let shot: Shot
    if (this.phase === "going") shot = this.mix(this.mix(this.startShot, this.farShot(), heavy(script.away, time)), this.nearShot(), heavy(script.near, time))
    else if (this.phase === "returning") shot = this.mix(this.mix(this.startShot, this.farShot(), heavy(RETURN.away, time)), this.furniture.home(), heavy(RETURN.home, time))
    else {
      shot = this.nearShot()
      // A step back, to follow the lamp to where it belongs.
      const step = this.phase === "lighting" ? heavy([1.4, 6], time) : this.phase === "staying" || this.isKeeper ? 1 : 0
      const { aspect, fov } = this.furniture.camera
      const whole = 5.6 / (2 * Math.tan((fov * Math.PI) / 360) * aspect * (aspect > 1 ? 0.66 : 1))
      shot.position.z = lerp(shot.position.z, Math.max(whole, shot.position.z * 1.25), step)
      shot.target.y += 0.55 * step
      shot.position.y += 0.55 * step
      shot.shift.y *= lerp(1, 0.72, step)
      shot.shift.x *= lerp(1, 0.68, step)
    }
    this.shift.copy(shot.shift)
    return shot
  }
}

/** Years of dust, that come off as soon as it moves. */
class Fall {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private readonly starts: { at: THREE.Vector3; time: number; drift: THREE.Vector3; isFree: boolean; from: THREE.Vector3; angle: number }[]

  constructor() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(GRAINS * 3), 3).setUsage(THREE.DynamicDrawUsage))
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(GRAINS * 3), 3).setUsage(THREE.DynamicDrawUsage))
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.028, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
    this.points.frustumCulled = false
    this.points.visible = false
    this.starts = Array.from({ length: GRAINS }, () => {
      const side = Math.random()
      const [x, y] = [(Math.random() - 0.5) * 4.5, (Math.random() - 0.5) * 4.6]
      const at = side < 0.4 ? new THREE.Vector3(x, 2.42, (Math.random() - 0.5) * 1.7) : side < 0.75 ? new THREE.Vector3(x, y, -0.86) : new THREE.Vector3(side < 0.875 ? -2.3 : 2.3, y, (Math.random() - 0.5) * 1.5)
      return { at, time: 0, drift: new THREE.Vector3(), isFree: false, from: new THREE.Vector3(), angle: 0 }
    })
  }

  begin(): void {
    this.points.visible = !reducedMotion
    for (const grain of this.starts) {
      grain.time = 4.2 + Math.random() ** 1.3 * 10.5
      grain.isFree = false
      grain.drift.set((Math.random() - 0.5) * 0.3, -0.05 - Math.random() * 0.22, (Math.random() - 0.5) * 0.3)
    }
  }

  update(time: number, yaw: number, isGoing: boolean): void {
    if (!this.points.visible) return
    if (!isGoing) {
      this.points.visible = false
      return
    }
    const position = this.points.geometry.getAttribute("position") as THREE.BufferAttribute
    const color = this.points.geometry.getAttribute("color") as THREE.BufferAttribute
    const up = new THREE.Vector3(0, 1, 0)
    this.starts.forEach((grain, i) => {
      const age = time - grain.time
      if (age < 0 || age > 5.5) return color.setXYZ(i, 0, 0, 0)
      if (!grain.isFree) {
        grain.isFree = true
        grain.from.copy(grain.at).applyAxisAngle(up, yaw)
        // It leaves the way the furniture was going.
        grain.drift.x += -grain.from.z * 0.22
        grain.drift.z += grain.from.x * 0.22
      }
      const slowed = 1.6 * (1 - Math.exp(-age / 1.6))
      position.setXYZ(i, grain.from.x + grain.drift.x * slowed * 2, grain.from.y + grain.drift.y * age, grain.from.z + grain.drift.z * slowed * 2)
      const light = smoothstep(0, 0.4, age) * (1 - smoothstep(2.6, 5.5, age)) * 0.8
      color.setXYZ(i, light, light * 0.72, light * 0.4)
    })
    position.needsUpdate = color.needsUpdate = true
  }
}
