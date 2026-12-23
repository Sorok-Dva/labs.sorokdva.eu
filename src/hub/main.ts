import "../shared/base.css"
import "./hub.css"
import * as THREE from "three"
import { describeCrowd, describeKeepsake, describeTotal } from "../shared/attendance.ts"
import type { Place } from "../shared/census.ts"
import { countVisitor, readCensus, record, recordOnce } from "../shared/community.ts"
import { createLangSwitch, createSoundToggle } from "../shared/chrome.ts"
import { visit } from "../shared/follow.ts"
import { formatNumber, localizeDocument, t } from "../shared/i18n.ts"
import { fitCanvas, reducedMotion, startLoop } from "../shared/loop.ts"
import { damping, lerp } from "../shared/math.ts"
import { occasionOn } from "../shared/occasions.ts"
import { openOpinion, pendingOpinion } from "../shared/opinion.ts"
import { setAwayTitle } from "../shared/page.ts"
import { attend } from "../shared/presence.ts"
import { askOnce } from "../shared/privacy.ts"
import { playNoise, playTone } from "../shared/sound.ts"
import type { Experience as StagedExperience } from "../shared/stages.ts"
import { keeper } from "../shared/keeper.ts"
import { keptLight, SHARD_IDS, trail } from "../shared/trail.ts"
import type { Act } from "../keeper/act.ts"
import type { FurnitureView } from "../keeper/view.ts"
import { Board, keyOf } from "./board.ts"
import { CABINET_SIZE, createCabinet, type Drawer, drawerOf } from "./cabinet.ts"
import { type Experience, EXPERIENCES } from "./catalog.ts"
import { BOOK, isBookOut } from "../livre-d-or/letters.ts"
import { ClosedBook } from "./guestbook.ts"
import { createSpace } from "./space.ts"
import type { FlatFurniture } from "./flat.ts"
import type { Keepsake } from "./keepsake.ts"
import { openCard, openTornPage, openWheel } from "./riddle.ts"
import { Drifters, PinnedPointer, ShardSphere, ShyEyes, TornPage } from "./tricks.ts"
import { whispers } from "./whispers.ts"

const FOV = 30
const HOME_YAW = -0.36
const STUCK_PULLS = 5
const NO_PULLS = 7
/** Seconds the eyes put up with being stared at, and seconds they need before they dare to speak. */
const PATIENCE = 1.9
const TRUST = 2.2
const WHISPER_SECONDS = 6.4

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Élément introuvable : ${id}`)
  return element as T
}

const canvas = byId<HTMLCanvasElement>("scene")
const captionElement = byId("caption")
const veil = byId("veil")
const indexElement = byId("index")

localizeDocument()
countVisitor()
visit("cabinet")
askOnce()
byId("tools").append(createSoundToggle(), createLangSwitch())

let captionTimer = 0
function say(text: string): void {
  clearTimeout(captionTimer)
  captionElement.textContent = text
  captionElement.classList.add("is-visible")
  captionTimer = window.setTimeout(() => captionElement.classList.remove("is-visible"), 6000)
}

/** Said next to the name of a drawer: who is in there, or that nobody has seen it yet. */
function describeInside({ isNew }: Experience, count: number): string {
  if (count) return t(`${formatNumber(count)} à l’intérieur`, `${formatNumber(count)} inside`)
  return isNew ? t("nouveau", "new") : ""
}

function buildIndex(): Map<string, HTMLLIElement> {
  const items = new Map<string, HTMLLIElement>()
  for (const experience of EXPERIENCES) {
    const item = document.createElement("li")
    item.style.setProperty("--tint", experience.color)
    const link = document.createElement("a")
    link.href = experience.path
    const title = document.createElement("h2")
    const inside = document.createElement("small")
    inside.className = "inside"
    inside.textContent = describeInside(experience, 0)
    title.append(experience.title, " ", inside)
    const line = document.createElement("p")
    const enter = document.createElement("span")
    enter.className = "enter"
    enter.textContent = t("Entrer", "Go in")
    line.append(`${experience.line} `, enter)
    link.append(title, line)
    item.append(link)
    indexElement.append(item)
    items.set(experience.id, item)
  }
  return items
}

const indexItems = buildIndex()

let currentHub: Hub | null = null
/** Told how many others are here, once the lamp can show them. */
let onAttendance: (others: number) => void = () => {}
let others = 0
let openHub: ((hub: Hub) => void) | null = null
/** Never kept without WebGL: there is no sky then. */
const readyHub = new Promise<Hub>((resolve) => (openHub = resolve))
let isHung = false

function hangKeepsake(): void {
  if (isHung) return
  isHung = true
  void Promise.all([readyHub, import("./keepsake.ts")]).then(([hub, { Keepsake }]) => hub.hang(new Keepsake(keptLight()))).catch(() => (isHung = false))
}

attend("cabinet", (attendance, isPresent) => {
  const crowd = byId("crowd")
  if (attendance.gathered) hangKeepsake()
  others = Object.values(attendance.here).reduce((sum, count) => sum + count, 0) - Number(isPresent)
  onAttendance(others)
  const lines = [describeKeepsake(attendance, keptLight() !== null), describeCrowd(attendance, isPresent), describeTotal(attendance)].filter(Boolean)
  crowd.replaceChildren(
    ...lines.map((text) => {
      const line = document.createElement("span")
      line.textContent = `${text} `
      return line
    }),
  )
  crowd.hidden = !lines.length
  for (const experience of EXPERIENCES) {
    const item = indexItems.get(experience.id)!
    const count = attendance.here[experience.id as Place] ?? 0
    item.classList.toggle("is-inhabited", count > 0)
    item.querySelector(".inside")!.textContent = describeInside(experience, count)
  }
})

function createEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene()
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: "#0a0f1d", side: THREE.BackSide })))
  const panels: [string, number, [number, number, number], [number, number]][] = [
    ["#ffc37a", 9, [-7, 3, 5], [5, 7]],
    ["#7cc4ff", 3.2, [8, 1, 3], [2, 9]],
    ["#fff0d8", 1.5, [0, 9, 3], [8, 2]],
    ["#ff8a4c", 3, [3, -2, -9], [9, 5]],
  ]
  for (const [color, power, position, size] of panels) {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(...size), material)
    panel.position.set(...position)
    panel.lookAt(0, 0, 0)
    scene.add(panel)
  }
  const generator = new THREE.PMREMGenerator(renderer)
  const texture = generator.fromScene(scene, 0.03).texture
  generator.dispose()
  return texture
}

class Hub {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 120)
  private readonly space = createSpace()
  private readonly cabinet = createCabinet()
  private readonly rig = new THREE.Group()
  private readonly drifters = new Drifters()
  private readonly eyes = new ShyEyes()
  private readonly shards = new ShardSphere()
  private readonly page = new TornPage()
  private readonly captive = new PinnedPointer()
  private readonly book = new ClosedBook(CABINET_SIZE.top, isBookOut())
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2(0, 0)
  private readonly parallax = new THREE.Vector2()
  private readonly lamp = new THREE.PointLight("#ffffff", 0, 3.2, 1.7)
  private readonly homePosition = new THREE.Vector3()
  private readonly cameraPosition = new THREE.Vector3()
  private readonly cameraTarget = new THREE.Vector3()
  private readonly focus = new THREE.Vector3()
  private readonly scratch = new THREE.Vector3()
  private readonly mini: THREE.Object3D
  private readonly targets: THREE.Object3D[] = []

  private active: Drawer | null = null
  private hovered: Drawer | null = null
  private kick = 0
  private yawKick = 0
  private pulls = 0
  private depth = 0
  private dive = 0
  private diving = false
  private stared = 0
  private trusted = 0
  private secrets: string[] = []
  private secretIndex = 0
  private isTouch = false
  private refusals = 0
  private leaving = false
  private realDrawer: Drawer | null = null
  private knob: THREE.Group | null = null
  private typed = ""
  private keepsake: Keepsake | null = null
  readonly board = new Board((key) => this.pullByName(key))
  /** The second half of the hunt, once it has begun. */
  private act: Act | null = null
  private view: FurnitureView | null = null
  private readonly lights: THREE.Light[] = []
  private isFollowing = false
  private pixelRatio = 1

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.scene.background = new THREE.Color("#04060d")
    this.scene.environment = createEnvironment(this.renderer)
    this.scene.environmentIntensity = 0.55

    // The recursive drawer holds a copy taken before anything else is added to the cabinet.
    this.mini = this.cabinet.root.clone(true)
    this.mini.scale.setScalar(0.13)

    this.rig.add(this.cabinet.root, this.book.group)
    this.scene.add(this.space.group, this.rig, this.drifters.group)
    this.addLights()
    this.furnishTricks()
    for (const drawer of this.cabinet.drawers) {
      drawer.group.traverse((object) => {
        if (drawerOf.has(object)) this.targets.push(object)
      })
    }

    fitCanvas(canvas, ({ width, height, ratio }) => {
      this.renderer.setPixelRatio(ratio)
      this.renderer.setSize(width, height, false)
      const aspect = width / height
      const beside = innerWidth > 960
      this.camera.aspect = aspect
      const visible = 2 * Math.tan((FOV * Math.PI) / 360)
      const share = beside ? 0.5 : 0.86
      const distance = Math.max(CABINET_SIZE.height / (visible * 0.8), (CABINET_SIZE.width + 0.8) / (visible * aspect * share))
      this.homePosition.set(0, 1.35, distance)
      if (beside) this.camera.setViewOffset(width, height, -width * 0.2, 0, width, height)
      else this.camera.clearViewOffset()
      this.camera.updateProjectionMatrix()
      this.pixelRatio = ratio
      this.alignKeepsake()
    })
    this.cameraPosition.copy(this.homePosition).multiplyScalar(1.35)
    this.bindPointer()
    startLoop((dt, time) => this.frame(dt, time))
  }

  hang(keepsake: Keepsake): void {
    this.keepsake = keepsake
    this.scene.add(keepsake.group)
    this.alignKeepsake()
  }

  /** Seen from where the visitor stands when nothing is open. */
  private alignKeepsake(): void {
    if (!this.keepsake) return
    const eye = this.camera.clone()
    eye.position.copy(this.homePosition)
    eye.lookAt(0, -0.05, 0)
    eye.updateMatrixWorld()
    this.keepsake.align(eye, innerWidth > 960, canvas.clientHeight, this.pixelRatio)
  }

  private addLights(): void {
    const key = new THREE.DirectionalLight("#ffdcb0", 3.6)
    key.position.set(-5.5, 5, 8)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.camera.left = key.shadow.camera.bottom = -3.6
    key.shadow.camera.right = key.shadow.camera.top = 3.6
    key.shadow.camera.far = 22
    key.shadow.bias = -0.0006
    key.shadow.normalBias = 0.02
    const rim = new THREE.DirectionalLight("#ff9d52", 1.5)
    rim.position.set(5, 2.5, -6)
    const fill = new THREE.DirectionalLight("#7cc4ff", 0.7)
    fill.position.set(7, -1.5, 5)
    this.scene.add(key, rim, fill, this.lamp)
    this.lights.push(key, rim, fill)
  }

  /** The furniture is lent to the second half of the hunt. */
  lend(act: Act, View: typeof FurnitureView): FurnitureView {
    this.act = act
    this.view = new View(
      {
        scene: this.scene,
        camera: this.camera,
        canvas,
        rig: this.rig,
        body: this.cabinet.root,
        small: this.mini,
        drawers: this.cabinet.drawers,
        lights: this.lights,
        homeYaw: HOME_YAW,
        home: () => ({ position: this.homePosition.clone(), target: new THREE.Vector3(0, -0.05, 0), shift: innerWidth > 960 ? new THREE.Vector2(-0.2, 0) : new THREE.Vector2(0, 0.19) }),
        isOpen: (kind) => this.active?.spec.kind === kind,
        close: () => this.close(),
      },
      act,
    )
    return this.view
  }

  private pullByName(key: string): void {
    const drawer = this.cabinet.drawers.find(({ spec }) => keyOf(spec) === key)
    if (!drawer) return
    this.activate(drawer)
    this.board.refresh()
    this.board.announce(this.act?.shapeOf(key) ?? "")
  }

  /** Follows the focus of the keyboard on the furniture. */
  private outlineDrawer(): void {
    const drawer = this.board.focused && this.cabinet.drawers.find(({ spec }) => keyOf(spec) === this.board.focused)
    if (!drawer) return
    const box = canvas.getBoundingClientRect()
    const corners = [-1, 1].flatMap((x) => [-1, 1].map((y) => drawer.group.localToWorld(new THREE.Vector3((x * drawer.width) / 2, (y * drawer.height) / 2, 0.08)).project(this.camera)))
    const [xs, ys] = [corners.map(({ x }) => box.left + ((x + 1) / 2) * box.width), corners.map(({ y }) => box.top + ((1 - y) / 2) * box.height)]
    const [left, top] = [Math.min(...xs), Math.min(...ys)]
    this.board.frame({ left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top })
  }

  private furnishTricks(): void {
    for (const drawer of this.cabinet.drawers) {
      if (drawer.spec.kind === "eyes") drawer.content.add(this.eyes.group)
      if (drawer.spec.kind === "recursive") drawer.content.add(this.mini)
      if (drawer.spec.kind === "slam") {
        drawer.content.add(this.page.group)
        if (trail.noConvinced) drawer.relabel(t("Bon", "Fine"))
      }
      if (drawer.spec.kind === "empty") drawer.content.add(this.shards.group)
      if (drawer.spec.kind === "fake") {
        drawer.content.add(this.captive.group)
        this.realDrawer = drawer
        if (trail.finished) drawer.relabel(t("Vous", "You"))
        if (trail.knobBroken && !trail.knobMended) this.knob = drawer.dropKnob()
      }
      if (drawer.spec.kind === "about") {
        const answer = new THREE.Group()
        for (const [glyph, x] of [["4", -0.13], ["2", 0.13]] as const) {
          const material = new THREE.MeshBasicMaterial({ map: glyphTexture(glyph), transparent: true, side: THREE.DoubleSide, depthWrite: false })
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), material)
          mesh.position.x = x
          answer.add(mesh)
        }
        drawer.content.add(answer)
      }
    }
  }

  private bindPointer(): void {
    let pressX = 0
    let pressY = 0
    const locate = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect()
      this.pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2)
    }
    addEventListener("pointermove", (event) => {
      locate(event)
      if (event.pointerType !== "mouse") return
      const inScene = event.target === canvas && !this.view?.isTelling
      this.book.isHovered = inScene && this.isOnBook()
      this.setHovered(inScene ? this.pickDrawer() : null)
    })
    canvas.addEventListener("pointerdown", (event) => {
      pressX = event.clientX
      pressY = event.clientY
      locate(event)
      this.raycaster.setFromCamera(this.pointer, this.camera)
      if (!this.view?.press(this.raycaster, event.clientX)) return
      canvas.setPointerCapture(event.pointerId)
      canvas.classList.add("is-holding")
    })
    canvas.addEventListener("pointermove", (event) => this.view?.drag(event.clientX))
    for (const kind of ["pointerup", "pointercancel"] as const) canvas.addEventListener(kind, () => {
      this.view?.release()
      canvas.classList.remove("is-holding")
    })
    canvas.addEventListener("click", (event) => {
      this.isTouch = (event as PointerEvent).pointerType === "touch"
      if (Math.hypot(event.clientX - pressX, event.clientY - pressY) > 12) return
      locate(event as PointerEvent)
      const drawer = this.pickDrawer()
      if (this.view?.touch(this.raycaster)) return
      if (this.isOnBook()) this.openBook()
      else if (drawer) this.activate(drawer)
      else this.close()
    })
    addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.close()
      this.typed = (this.typed + event.key.toLowerCase()).slice(-9)
      if (this.typed.endsWith("42") || this.typed.endsWith("sorokdva") || this.typed.endsWith("sorok-dva")) this.salute()
    })
  }

  private pickDrawer(): Drawer | null {
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hit = this.raycaster.intersectObjects(this.targets, false)[0]
    return (hit && drawerOf.get(hit.object)) ?? null
  }

  readCard(): void {
    openCard(
      () => this.realDrawer?.relabel(t("Vous", "You")),
      () => this.putBook(),
      (card) => this.act?.furnishCard(card),
    )
  }

  /** Somebody new is in the collection: the book they can sign is put on the furniture. */
  private putBook(): void {
    this.close()
    window.setTimeout(() => this.book.arrive(() => {
      this.yawKick += 0.02
      playNoise({ frequency: 190, duration: 0.18, gain: 0.7 })
      playTone({ frequency: 392, duration: 1.4, gain: 0.06, type: "triangle" })
      showBookLink()
      void beginSecondAct()
      say(t("Quelqu’un a posé un livre sur le meuble.", "Somebody has put a book on the furniture."))
    }), 900)
  }

  private isOnBook(): boolean {
    if (!this.book.isThere) return false
    this.raycaster.setFromCamera(this.pointer, this.camera)
    return this.raycaster.intersectObject(this.book.group, true).length > 0
  }

  private openBook(): void {
    if (this.leaving) return
    this.leaving = true
    this.close()
    this.book.open()
    playNoise({ frequency: 900, duration: 0.3, gain: 0.2, q: 0.6 })
    this.leave(BOOK)
  }

  private setHovered(drawer: Drawer | null): void {
    this.hovered = drawer
    canvas.style.cursor = this.view?.isUnder(this.raycaster) ? "grab" : drawer || this.book.isHovered ? "pointer" : ""
  }

  private slide(): void {
    playNoise({ frequency: 520, duration: 0.42, gain: 0.35, q: 0.7 })
  }

  open(drawer: Drawer): void {
    if (this.active === drawer) return
    if (this.active) this.active.target = 0
    this.active = drawer
    drawer.stiffness = 48
    drawer.target = 1
    this.slide()
    for (const [id, item] of indexItems) item.classList.toggle("is-open", id === drawer.spec.experience?.id)
    this.lamp.color.set(drawer.spec.experience?.color ?? "#ffc978")
  }

  openExperience(id: string): void {
    const drawer = this.cabinet.drawers.find((entry) => entry.spec.experience?.id === id)
    if (drawer) this.open(drawer)
  }

  close(): void {
    if (this.active) this.active.target = 0
    this.active = null
    for (const item of indexItems.values()) item.classList.remove("is-open")
  }

  private activate(drawer: Drawer): void {
    const wasOpen = this.active === drawer
    recordOnce("first-drawer", drawer.spec.experience?.id ?? drawer.spec.kind)
    // Opened twice, most drawers lead somewhere: they only sound when they are pulled.
    if (!wasOpen || drawer.spec.kind === "stuck") this.act?.pulled(keyOf(drawer.spec))
    switch (drawer.spec.kind) {
      case "experience":
        if (wasOpen) this.enter(drawer.spec.experience!)
        else this.open(drawer)
        return
      case "random": {
        const choices = this.cabinet.drawers.filter((entry) => entry.spec.experience && entry !== this.active)
        this.open(choices[Math.floor(Math.random() * choices.length)])
        drawer.velocity += 2.5
        return
      }
      case "fake":
        this.pullFake(drawer)
        return
      case "stuck":
        this.pullStuck(drawer)
        return
      case "slam":
        this.slam(drawer)
        return
      case "eyes":
        if (wasOpen) {
          location.href = "/registre/"
          return
        }
        this.open(drawer)
        this.stared = this.trusted = 0
        void readCensus().then((census) => (this.secrets = [...(this.act?.whispers() ?? []), ...whispers(census)]))
        return
      case "recursive":
        if (wasOpen) this.startDive()
        else {
          this.open(drawer)
          say(this.act?.describeSmall() ?? t("Un cabinet. Rouvrez-le pour entrer dedans.", "A cabinet. Click again to go inside."))
        }
        return
      case "empty":
        if (wasOpen && this.act) return this.act.examineMarks()
        if (wasOpen && trail.found.length) return this.examineShards()
        if (wasOpen) return this.close()
        this.open(drawer)
        this.describeEmptyDrawer()
        return
      case "about":
        if (wasOpen) {
          location.href = "https://sorokdva.eu"
          return
        }
        this.open(drawer)
        say(t("Sorok-Dva, quarante-deux en russe. C’est lui qui range. Rouvrez pour aller le voir.", "Sorok-Dva, Russian for forty-two. He keeps the place tidy. Click again to visit him."))
    }
  }

  private describeEmptyDrawer(): void {
    const count = trail.found.length
    if (this.act) say(this.act.describeEmptyDrawer())
    else if (trail.knobMended) say(t("Vide, pour de bon cette fois.", "Empty, for good this time."))
    else if (!count) say(t("Vide. Quelque chose de rond y a laissé une trace.", "Empty. Something round left a mark in it."))
    else if (!trail.knobBroken) say(t("Les éclats d’une poignée que vous n’avez pas encore cassée. Rouvrez pour les examiner.", "Shards of a knob you have not broken yet. Click again to examine them."))
    else say(t(`${count} éclat${count > 1 ? "s" : ""} sur 6. Rouvrez pour les examiner.`, `${count} shard${count > 1 ? "s" : ""} out of 6. Click again to examine them.`))
  }

  examineShards(): void {
    openWheel(() => {
      this.mendKnob()
      say(t("La poignée est revenue sur « Vrai ».", "The knob is back on “Real”."))
    })
  }

  private mendKnob(): void {
    trail.mendKnob()
    const drawer = this.realDrawer
    if (!drawer) return
    // The shards may have been gathered without ever breaking the knob: it then simply starts to turn.
    if (!drawer.knobs.length && this.knob) {
      drawer.restoreKnob(this.knob)
      this.targets.push(...this.knob.children)
    }
    this.close()
    drawer.velocity += 3
    playTone({ frequency: 1240, duration: 0.8, gain: 0.1, type: "triangle" })
  }

  private pullFake(drawer: Drawer): void {
    if (trail.knobMended) {
      if (this.active === drawer) {
        this.close()
        return
      }
      this.open(drawer)
      drawer.stiffness = 16
      say(t("Il n’a jamais été faux. Il attendait d’avoir quelqu’un à mettre dedans.", "It was never fake. It was waiting to have someone to put inside."))
      window.setTimeout(() => this.active === drawer && this.readCard(), 3600)
      return
    }
    const placement = drawer.knobs[0]?.matrixWorld.clone()
    const knob = drawer.dropKnob()
    this.close()
    if (!knob || !placement) {
      say(t("Sans poignée, ça n’ouvre plus.", "Without a knob, it will not open."))
      return
    }
    trail.breakKnob()
    record("broke-knob")
    this.knob = knob.clone(true)
    placement.decompose(knob.position, knob.quaternion, knob.scale)
    const direction = new THREE.Vector3(-0.25, 0.22, 1.1).applyQuaternion(this.rig.getWorldQuaternion(new THREE.Quaternion()))
    this.drifters.release(knob, direction)
    playTone({ frequency: 1240, duration: 0.5, gain: 0.12, type: "triangle" })
    playTone({ frequency: 1860, duration: 0.35, gain: 0.06 })
    say(
      trail.found.length
        ? t("C’était un faux tiroir. Et voilà d’où viennent vos éclats.", "That was a fake drawer. And that is where your shards come from.")
        : t("C’était un faux tiroir. Vous avez cassé la poignée.", "That was a fake drawer. You broke the knob."),
    )
  }

  /** On the days that deserve it, the cabinet does not wait to be asked. */
  celebrate(): void {
    if (!this.active && !document.querySelector("dialog[open]")) this.salute()
  }

  /** Every drawer opens in turn, for whoever types the right number. */
  private salute(): void {
    this.typed = ""
    this.close()
    this.cabinet.drawers.forEach((drawer, i) => window.setTimeout(() => {
      drawer.velocity += 6.5
      playTone({ frequency: 220 * 2 ** (i / 7), duration: 0.5, gain: 0.05, type: "triangle" })
    }, i * 70))
    say(t("Quarante-deux tiroirs, si l’on compte ceux des tiroirs.", "Forty-two drawers, if you count the drawers’ drawers."))
  }

  private pullStuck(drawer: Drawer): void {
    if (this.pulls >= STUCK_PULLS) {
      if (this.active === drawer) this.close()
      else this.open(drawer)
      return
    }
    this.pulls++
    this.close()
    this.yawKick += 0.09 + this.pulls * 0.035
    drawer.velocity += 1.6 + this.pulls * 0.25
    playNoise({ frequency: 160 + this.pulls * 40, duration: 0.16, gain: 0.8 })
    if (this.pulls < STUCK_PULLS) {
      const complaints = [
        t("Il résiste.", "It resists."),
        t("Encore. Il a bougé.", "Again. It moved."),
        t("C’est le meuble qui vient, pas le tiroir.", "The furniture is coming, not the drawer."),
        t("Presque.", "Almost."),
      ]
      say(complaints[this.pulls - 1])
      return
    }
    record("freed-marbles")
    this.open(drawer)
    drawer.stiffness = 190
    this.kick = 0.5
    const origin = drawer.group.getWorldPosition(new THREE.Vector3())
    this.drifters.burstMarbles(origin.add(new THREE.Vector3(0, 0.15, 0.3)), 42)
    for (let i = 0; i < 9; i++) window.setTimeout(() => playTone({ frequency: 900 + Math.random() * 1700, duration: 0.25, gain: 0.05 }), i * 60)
    say(t("42 billes. Elles étaient triées.", "42 marbles. They used to be sorted."))
  }

  /** It refuses less and less firmly, then gives in for good. */
  private slam(drawer: Drawer): void {
    if (trail.noConvinced) {
      if (this.active === drawer) return openTornPage()
      this.open(drawer)
      say(t("Une page arrachée. Rouvrez pour la lire.", "A torn page. Click again to read it."))
      return
    }
    this.refusals++
    if (this.refusals >= NO_PULLS) {
      trail.convinceNo()
      record("convinced-no")
      this.open(drawer)
      drawer.stiffness = 14
      drawer.relabel(t("Bon", "Fine"))
      playTone({ frequency: 294, duration: 1.4, gain: 0.08, type: "triangle" })
      playTone({ frequency: 440, duration: 1.8, gain: 0.05, type: "triangle" })
      say(t("Bon. D’accord. Il cachait une page arrachée, rouvrez pour la lire.", "Fine. All right. It was hiding a torn page, click again to read it."))
      return
    }
    const force = 1 - (this.refusals - 1) / NO_PULLS
    const refusal = [
      t("Il a dit non.", "It said no."),
      t("Toujours non.", "Still no."),
      t("C’est écrit dessus, pourtant.", "It is written on it, you know."),
      t("Non, mais moins fort.", "No, but less loudly."),
      t("Il hésite.", "It hesitates."),
      t("Non ? Il n’en est plus sûr.", "No? It is not so sure any more."),
    ][this.refusals - 1]
    this.open(drawer)
    drawer.stiffness = 130
    window.setTimeout(() => {
      if (this.active !== drawer) return
      this.close()
      drawer.stiffness = 420
      window.setTimeout(() => {
        this.kick = force
        playNoise({ frequency: 90, duration: 0.5, gain: 1.2 * force, q: 0.6 })
        for (const other of this.cabinet.drawers) if (other !== drawer && other.spec.kind !== "fake") other.velocity += Math.random() * 2.6 * force
      }, 130)
      say(refusal)
    }, 620 + this.refusals * 100)
  }

  private startDive(): void {
    if (this.diving) return
    this.diving = true
    document.body.classList.add("is-diving")
    this.dive = 0
    playTone({ frequency: 180, duration: 1.4, gain: 0.12 })
  }

  private finishDive(): void {
    this.diving = false
    document.body.classList.remove("is-diving")
    this.dive = 0
    record("went-inside")
    this.depth++
    for (const drawer of this.cabinet.drawers) {
      drawer.open = drawer.target = drawer.velocity = 0
    }
    this.active = null
    this.cameraPosition.copy(this.homePosition)
    this.cameraTarget.set(0, 0, 0)
    veil.classList.add("is-flash")
    requestAnimationFrame(() => requestAnimationFrame(() => veil.classList.remove("is-flash")))
    say(
      this.depth === 1
        ? t("Vous êtes dans le tiroir du cabinet. C’est le même cabinet.", "You are inside the cabinet’s drawer. It is the same cabinet.")
        : t(`Profondeur : ${this.depth} cabinets.`, `Depth: ${this.depth} cabinets.`),
    )
  }

  enter(experience: Experience): void {
    if (this.leaving) return
    this.leaving = true
    recordOnce("first-drawer", experience.id)
    this.openExperience(experience.id)
    this.slide()
    this.leave(experience.path)
  }

  private leave(path: string): void {
    veil.style.setProperty("--veil", "var(--space)")
    veil.classList.add("is-closing")
    window.setTimeout(() => (location.href = path), reducedMotion ? 60 : 640)
  }

  /** The page can come back from the browser cache exactly as it was left. */
  reset(): void {
    this.leaving = false
    this.book.close()
    veil.classList.remove("is-closing")
  }

  private frame(dt: number, time: number): void {
    const still = reducedMotion ? 0 : 1
    this.space.update(time * still)
    this.keepsake?.update(dt, time * still)
    this.parallax.lerp(this.pointer, damping(2.4, dt))

    for (const drawer of this.cabinet.drawers) {
      if (drawer !== this.active) drawer.target = drawer === this.hovered && drawer.spec.kind !== "fake" && drawer.spec.kind !== "stuck" ? 0.085 : (this.view?.restOf(drawer) ?? 0)
      drawer.update(dt, time)
    }
    this.view?.update(dt, time)
    this.book.update(dt)
    this.updateEyes(dt, time)
    this.shards.update(time, trail.found.length, trail.knobMended)
    this.page.group.visible = trail.noConvinced
    this.page.update(time * still)
    this.captive.group.visible = trail.knobMended
    this.captive.update(time * still, this.parallax)
    // The visitor's pointer cannot be both in the drawer and on the screen.
    if (trail.knobMended) canvas.style.cursor = this.active === this.realDrawer ? "none" : this.hovered ? "pointer" : ""
    if (this.diving || !this.view) this.mini.rotation.y = this.diving ? lerp(this.mini.rotation.y, 0, damping(6, dt)) : Math.sin(time * 0.5) * 0.35
    this.drifters.update(dt)

    this.kick *= 1 - damping(7, dt)
    this.yawKick *= 1 - damping(1.6, dt)
    const shake = this.kick * Math.sin(time * 62) * 0.05
    this.rig.position.set(shake, Math.sin(time * 0.55) * 0.055 * still - this.kick * 0.03, 0)
    this.rig.rotation.set(Math.sin(time * 0.37) * 0.012 * still, HOME_YAW + this.parallax.x * 0.1 * still + this.yawKick + (this.view?.yaw ?? 0), Math.sin(time * 0.43) * 0.014 * still + shake * 0.3)
    this.rig.updateMatrixWorld()

    if (!this.followStory()) this.moveCamera(dt)
    this.outlineDrawer()
    this.renderer.render(this.scene, this.camera)
    canvas.classList.add("is-ready")
  }

  /** While the furniture turns round, the camera is not the visitor's. */
  private followStory(): boolean {
    const shot = this.view?.shot()
    const { clientWidth: width, clientHeight: height } = canvas
    if (!shot) {
      if (this.isFollowing && innerWidth > 960) this.camera.setViewOffset(width, height, -width * 0.2, 0, width, height)
      this.isFollowing = false
      return false
    }
    this.isFollowing = true
    this.cameraPosition.copy(shot.position)
    this.cameraTarget.copy(shot.target)
    this.camera.position.copy(shot.position)
    this.camera.lookAt(shot.target)
    this.camera.setViewOffset(width, height, width * shot.shift.x, height * shot.shift.y, width, height)
    this.lamp.intensity = 0
    return true
  }

  private updateEyes(dt: number, time: number): void {
    const drawer = this.active
    if (drawer?.spec.kind !== "eyes") return
    this.eyes.group.getWorldPosition(this.scratch).project(this.camera)
    const look = new THREE.Vector2(this.pointer.x - this.scratch.x, this.pointer.y - this.scratch.y)
    const distance = look.length()
    this.eyes.update(time, dt, look.normalize().multiplyScalar(Math.min(1, distance * 3)))
    // A finger does not hover: on a touch screen the eyes are never stared at.
    const isStaring = !this.isTouch && distance < 0.16
    this.stared = isStaring ? this.stared + dt : 0
    this.trusted = isStaring ? Math.min(this.trusted, TRUST - 1) : this.trusted + dt
    if (this.stared > PATIENCE) {
      drawer.stiffness = 360
      this.close()
      record("upset-eyes")
      say(t("Vous l’avez vexé. Il ne parle que si on regarde ailleurs.", "You upset it. It only talks when you look away."))
    } else if (this.trusted > TRUST && this.secrets.length) {
      this.trusted = TRUST - WHISPER_SECONDS
      say(this.secrets[this.secretIndex % this.secrets.length])
      this.secretIndex++
      playNoise({ frequency: 3400, duration: 0.35, gain: 0.12, q: 0.7 })
    }
  }

  private moveCamera(dt: number): void {
    const position = this.scratch.copy(this.homePosition)
    position.x += this.parallax.x * 0.35
    position.y += this.parallax.y * 0.25
    this.focus.set(0, -0.05, 0)

    if (this.active) {
      const point = this.active.focusPoint(new THREE.Vector3()).applyMatrix4(this.cabinet.root.matrixWorld)
      // The furniture must not slide under the list on its left.
      if (!this.leaving && innerWidth > 960) point.x = Math.min(point.x, -0.55)
      const closeness = this.leaving ? 0.8 : 0.17
      this.focus.lerp(point, this.leaving ? 1 : 0.3)
      position.lerp(point, closeness)
      position.y += this.leaving ? 0.1 : 0.35
      if (this.active.spec.kind === "recursive" && !this.diving) this.view?.approach(position, this.focus)
    }
    if (this.diving) {
      this.dive += dt / 1.5
      const goal = this.mini.getWorldPosition(new THREE.Vector3())
      const eased = this.dive * this.dive * (3 - 2 * this.dive)
      position.lerp(goal.clone().add(new THREE.Vector3(0, 1.35, this.homePosition.z).multiplyScalar(0.13)), eased)
      this.focus.lerp(goal, eased)
      if (this.dive >= 1) return this.finishDive()
    }

    const rate = this.diving ? 14 : this.leaving ? 4 : 2.8
    this.cameraPosition.lerp(position, damping(rate, dt))
    this.cameraTarget.lerp(this.focus, damping(rate, dt))
    this.camera.position.copy(this.cameraPosition)
    this.camera.lookAt(this.cameraTarget)

    const isClose = this.view !== null && this.active?.spec.kind === "recursive"
    document.body.classList.toggle("is-close", isClose && !this.diving)
    const power = this.active ? (isClose ? 0.5 : 2.6) * Math.min(1, this.active.open) : 0
    this.lamp.intensity = lerp(this.lamp.intensity, power, damping(6, dt))
    if (this.active) this.active.content.getWorldPosition(this.lamp.position).add(new THREE.Vector3(0, 0.35, 0.25))
  }
}

function glyphTexture(glyph: string): THREE.CanvasTexture {
  const surface = document.createElement("canvas")
  surface.width = surface.height = 256
  const context = surface.getContext("2d")!
  context.font = '300 230px "Space Grotesk Variable", sans-serif'
  context.textAlign = "center"
  context.textBaseline = "middle"
  context.fillStyle = "#ffc978"
  context.fillText(glyph, 128, 136)
  const texture = new THREE.CanvasTexture(surface)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const hubLinks = document.createElement("div")
hubLinks.className = "hub-links"
const registerLink = document.createElement("a")
registerLink.className = "text-button"
registerLink.href = "/registre/"
registerLink.textContent = t("Ce que font les autres", "What the others do")
hubLinks.append(registerLink)
if (isBookOut()) showBookLink()
indexElement.parentElement!.after(hubLinks)

function showBookLink(): void {
  const link = document.createElement("a")
  link.className = "text-button"
  link.href = BOOK
  link.textContent = t("Livre d’or", "Guestbook")
  hubLinks.append(link)
}

/** Whoever comes back from an experience can still say what they thought of it. */
function offerOpinion(): void {
  const experience = EXPERIENCES.find(({ id }) => id === pendingOpinion())
  if (!experience) return
  const button = document.createElement("button")
  button.type = "button"
  button.className = "text-button"
  button.textContent = t(`Votre avis sur « ${experience.title} »`, `Your opinion on “${experience.title}”`)
  button.addEventListener("click", () => openOpinion(experience.id as StagedExperience, experience.title, () => button.remove()))
  hubLinks.append(button)
}
offerOpinion()

/** A way to the shards that needs neither the 3D scene nor a mouse. */
function addShardLink(examine: () => void, readCard: () => void): void {
  if (!trail.found.length && !trail.knobMended) return
  const button = document.createElement("button")
  button.type = "button"
  button.className = "text-button shard-link"
  button.textContent = trail.finished
    ? t("Relire votre étiquette", "Read your label again")
    : trail.knobMended
      ? t("La poignée est revenue sur « Vrai »", "The knob is back on “Real”")
      : t(`Éclats trouvés : ${trail.found.length} sur ${SHARD_IDS.length}`, `Shards found: ${trail.found.length} of ${SHARD_IDS.length}`)
  button.addEventListener("click", () => (trail.knobMended ? readCard() : examine()))
  hubLinks.append(button)
}

/** Whoever has finished the first half of the hunt can start the second one. Nothing of it is downloaded before. */
let act: Promise<Act> | null = null
let flat: FlatFurniture | null = null
function beginSecondAct(hub: Hub | null = currentHub): Promise<Act> {
  return (act ??= (async () => {
    const { Act } = await import("../keeper/act.ts")
    const begun = new Act({ say, links: hubLinks, places: EXPERIENCES, onKeeper: describePlace })
    if (hub) {
      const { FurnitureView } = await import("../keeper/view.ts")
      const view = hub.lend(begun, FurnitureView)
      onAttendance = (others) => view.gather(others)
      onAttendance(others)
      hub.board.element.after(begun.controls)
    } else if (flat) {
      const { FlatView } = await import("../keeper/flat_view.ts")
      flat.act = begun
      begun.view = new FlatView(flat, () => begun.refresh())
      flat.board.element.after(begun.controls)
    }
    return begun
  })())
}

function describePlace(): void {
  if (keeper.read().since) byId("lede").textContent = t("Des expériences à ouvrir dans le navigateur. C’est vous qui regardez, maintenant.", "Things to open right here in the browser. You are the one looking after them now.")
  else if (trail.finished) byId("lede").textContent = t("Des expériences à ouvrir dans le navigateur. Vous faites maintenant partie de la collection.", "Things to open right here in the browser. You are now part of the collection.")
}

function greet(): void {
  describePlace()
  const occasion = occasionOn(new Date())
  const hour = new Date().getHours()
  if (occasion === "birthday") say(t("Aujourd’hui, Sorok-Dva a quarante-deux ans. Il y a des bougies dans la forêt.", "Today, Sorok-Dva turns forty-two. There are candles in the forest."))
  else if (occasion) say(t("2042. L’année porte enfin le bon numéro.", "2042. The year finally has the right number."))
  else if (hour < 5) say(t(`Il est ${hour === 0 ? "minuit passé" : `${hour} heure${hour > 1 ? "s" : ""} du matin`}. Le cabinet ne dort pas non plus.`, "It is the middle of the night. The cabinet is not asleep either."))
  console.log(
    `%c${t("Vous regardez derrière le meuble.", "You are looking behind the furniture.")}%c\n${t(
      "La poignée du tiroir « Vrai » est en six morceaux, un par monde. Chacun porte une lettre. Le gardien, lui, est introuvable.",
      "The knob of the drawer marked “Real” is in six pieces, one per world. Each carries a letter. The keeper is nowhere to be found.",
    )}`,
    "font: 300 22px sans-serif; color: #ffc978",
    "font: 14px sans-serif",
  )
}

async function start(): Promise<void> {
  greet()
  setAwayTitle("Un tiroir s’est rouvert", "A drawer has opened again")
  // The labels are painted on canvases, so the typeface has to be there first.
  await Promise.all([document.fonts.load('500 40px "Space Grotesk Variable"'), document.fonts.load('300 40px "Space Grotesk Variable"')]).catch(() => [])
  let hub: Hub
  try {
    hub = new Hub()
  } catch (error) {
    // Without WebGL the list of experiences is still a complete home page.
    console.warn(error)
    const { FlatFurniture } = await import("./flat.ts")
    const furniture = (flat = new FlatFurniture({
      say,
      onFinished() {
        showBookLink()
        void beginSecondAct()
      },
    }))
    canvas.replaceWith(furniture.board.element)
    addShardLink(
      () => furniture.examineShards(),
      () => furniture.readCard(),
    )
    await resumeHunt()
    return
  }
  currentHub = hub
  hubLinks.after(hub.board.element)
  openHub?.(hub)
  addShardLink(
    () => hub.examineShards(),
    () => hub.readCard(),
  )
  if (occasionOn(new Date())) setTimeout(() => hub.celebrate(), 7000)
  if (import.meta.env.DEV) Object.assign(window, { hub })

  for (const experience of EXPERIENCES) {
    const link = indexItems.get(experience.id)!.querySelector("a")!
    link.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && hub.openExperience(experience.id))
    link.addEventListener("focus", () => hub.openExperience(experience.id))
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
      event.preventDefault()
      hub.enter(experience)
    })
  }
  addEventListener("pageshow", () => hub.reset())
  const requested = location.hash.slice(1)
  if (requested) hub.openExperience(requested)
  await resumeHunt()
}

/** Picks the second half of the hunt up where it was left, and whatever somebody has lent. */
async function resumeHunt(): Promise<void> {
  const isLent = location.hash.startsWith("#plate=")
  if (trail.finished) {
    const begun = await beginSecondAct()
    if (isLent) begun.showPlates((await import("../keeper/plates.ts")).plateInAddress())
  } else if (isLent) {
    const { openPlates, plateInAddress } = await import("../keeper/plates.ts")
    openPlates(plateInAddress())
  }
}

// A lent plate can be opened from a page that is already there.
addEventListener("hashchange", () => void resumeHunt())
void start()
