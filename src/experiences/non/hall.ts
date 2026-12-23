import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { clamp, damping, lerp, smoothstep, TAU } from "../../shared/math.ts"
import { createRandom, pick } from "../../shared/random.ts"
import { ink, press, Sky } from "./ink.ts"
import type { Place } from "./stage.ts"

/** They all came. */
export const PARTNERS = 1342
/** Those close enough to be drawn with care. */
const CLOSE = 90
const PER_ROW = 24
/** Where the cat lives, on the floor of the hall. */
export const CORNER = -34
/** Decimetres between two people, then between two rows. */
const STEP = 6.2
const ROW = 10.5
/** Where the first one stands: right in front of the counter. */
const DESK = -9
/** Seconds between the hop of one person and the hop of the next. */
const RIPPLE = 0.011

/** The paper of forms filled in triplicate, and the ink of the stamps. */
const SUITS = ["#4a3a9c", "#2f6f8f", "#c8546f", "#e0a02e", "#3d7f63", "#6d5bb8", "#b5563a"]
export const HALL_DAY = { wall: "#a8cfe0", floor: "#f0cf62", counter: "#ee9fb2", shade: "#38288a", glow: "#fffbe0", haze: "#bfdce6", sun: 2.9, sky: 1.0 }
export const HALL_EVENING = { wall: "#e58f63", floor: "#de945f", counter: "#b8637f", shade: "#41235f", glow: "#ffedb4", haze: "#e9a372", sun: 3.4, sky: 1.1 }

/** What an instance changes in its own colours. */
const [PLAIN, SUIT, SKIN, HAIR, BUN] = [0, 1, 2, 3, 4]

function tint(geometry: THREE.BufferGeometry, color: string, part = PLAIN): THREE.BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry
  const count = plain.getAttribute("position").count
  const { r, g, b } = new THREE.Color(color)
  plain.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3))
  plain.setAttribute("part", new THREE.Float32BufferAttribute(new Array<number>(count).fill(part), 1))
  plain.deleteAttribute("uv")
  return plain
}

const turned = (points: number[][], smoothness: number): THREE.Vector2[] => {
  const profile = points.map(([x, y]) => new THREE.Vector2(x, y))
  return smoothness ? new THREE.SplineCurve(profile).getPoints(smoothness).map((point) => point.setX(Math.max(0, point.x))) : profile
}

/** Somebody from a partner company, turned in wood: a suit, a tie, a round head, good intentions. */
function createPartner(isClose: boolean): THREE.BufferGeometry {
  const ball = new THREE.SphereGeometry(1, isClose ? 20 : 8, isClose ? 14 : 6)
  const suit = isClose ? turned([[0, 0], [2.3, 0.1], [2.9, 0.8], [3, 3], [2.75, 6.4], [2.3, 8.4], [1.3, 9.3], [0, 9.5]], 24) : turned([[0, 0], [2.9, 0.4], [2.9, 5], [2.2, 8.6], [0, 9.5]], 0)
  const parts = [tint(new THREE.LatheGeometry(suit, isClose ? 22 : 8), "#ffffff", SUIT), tint(ball.clone().scale(2.35, 2.5, 2.3).translate(0, 11.6, 0), "#f7d9c4", SKIN)]
  // Hair stops well above the eyebrows.
  parts.push(tint(new THREE.SphereGeometry(1, isClose ? 20 : 8, isClose ? 10 : 4, 0, TAU, 0, 1.72).scale(2.52, 2.5, 2.5).rotateX(-0.86).translate(0, 11.72, -0.1), "#3a2530", HAIR))
  parts.push(tint(ball.clone().scale(1.15, 1.05, 1.15).translate(0, 14.5, -0.9), "#3a2530", BUN))
  for (const side of [-1, 1]) {
    parts.push(tint(ball.clone().scale(0.21, 0.32, 0.2).translate(side * 0.82, 11.7, 2.12), "#2a1f4a"))
    if (!isClose) continue
    parts.push(tint(new THREE.BoxGeometry(0.78, 0.15, 0.12).rotateZ(side * -0.2).translate(side * 0.84, 12.42, 2.12), "#2a1f4a"))
    parts.push(tint(ball.clone().scale(0.28, 0.55, 0.42).translate(side * 2.4, 11.4, 0), "#f7d9c4", SKIN))
    parts.push(tint(new THREE.CircleGeometry(0.8, 3).scale(1, 0.75, 1).rotateZ(side * 0.5).rotateX(-0.35).translate(side * 0.75, 8.85, 1.95), "#ffffff"))
  }
  const tie = new THREE.BufferGeometry()
  tie.setAttribute("position", new THREE.Float32BufferAttribute([-0.42, 8.5, 2.36, 0.42, 8.5, 2.36, 0, 7.8, 2.6, -0.55, 5.4, 2.98, 0.55, 5.4, 2.98, 0, 4.6, 3.06], 3))
  tie.setIndex([0, 2, 1, 2, 3, 4, 3, 5, 4])
  tie.computeVertexNormals()
  parts.push(tint(tie, "#f4e9c8"))
  if (isClose) {
    parts.push(tint(ball.clone().scale(0.36, 0.3, 0.36).translate(0, 11.15, 2.4), "#ef9f86", SKIN))
    parts.push(tint(new THREE.BoxGeometry(2.6, 1.9, 0.7).rotateY(1.4).translate(3.3, 2.9, 0.6), "#5c3a2a"))
    parts.push(tint(new THREE.TorusGeometry(0.42, 0.1, 6, 12, Math.PI).rotateY(1.4).translate(3.3, 3.85, 0.6), "#5c3a2a"))
  }
  return mergeGeometries(parts)
}

const wearSuit = {
  uniforms: {},
  declare: "attribute float part;",
  begin: `float who = fract(sin(float(gl_InstanceID) * 78.233) * 43758.5453);
vColor.rgb = part < 0.5 ? color.rgb : part < 1.5 ? instanceColor.rgb : part < 2.5 ? color.rgb * mix(vec3(1.0), vec3(0.5, 0.4, 0.36), who * who) : mix(vec3(0.2, 0.13, 0.17), who > 0.8 ? vec3(0.93, 0.88, 0.85) : vec3(0.72, 0.42, 0.2), who > 0.55 ? 0.9 : 0.1);
if (part > 3.5 && fract(who * 13.0) > 0.38) transformed = vec3(0.0, 11.0, 0.0);`,
}

interface Person {
  /** Distance to walk along the ropes to the counter, in people. */
  rank: number
  size: number
  width: number
  phase: number
  /** When it takes off for good, and which way. */
  leavesAt: number
  way: number
}

/** The stamp that says no: a ball on a foot. */
export function createStamp(): THREE.Group {
  const stamp = new THREE.Group()
  const profile = [[0, 0.34], [0.62, 0.34], [0.66, 0.46], [0.6, 0.6], [0.3, 0.78], [0.2, 1.05], [0.19, 1.5], [0.26, 1.75], [0, 1.8]].map(([x, y]) => new THREE.Vector2(x, y))
  const wood = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(40).map((point) => point.setX(Math.max(0, point.x))), 36), ink({ color: "#8d4a3a" }))
  const rubber = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.34, 40).translate(0, 0.17, 0), ink({ color: "#3b2a86" }))
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.52, 36, 24).translate(0, 2.12, 0), ink({ color: "#f0763c" }))
  stamp.add(wood, rubber, ball)
  stamp.traverse((part) => (part.castShadow = true))
  return stamp
}

/** Gérard. He works here. */
export class Gerard {
  readonly group = new THREE.Group()
  private readonly body = new THREE.Group()
  private readonly pupils: THREE.Mesh[] = []
  private readonly lids: THREE.Mesh[] = []
  private readonly hand: THREE.Mesh
  /** 0 on the ground, 1 at the top of a hop. */
  hop = 0
  wave = 0
  gazeX = 0
  gazeY = 0
  lidsShut = 0
  private readonly parcel: THREE.Mesh
  private time = 0

  constructor() {
    const cardigan = ink({ color: "#d99a2b" })
    const skin = ink({ color: "#f7d9c4" })
    const dark = ink({ color: "#2a1f4a" })
    const hair = ink({ color: "#d9d3dc" })
    const suit = new THREE.Mesh(new THREE.LatheGeometry(turned([[0, 0], [2.7, 0.1], [3.4, 0.9], [3.6, 2.8], [3.2, 5.2], [2.5, 6.8], [1.4, 7.6], [0, 7.8]], 40), 40), cardigan)
    const face = new THREE.Mesh(new THREE.SphereGeometry(2.4, 36, 24).translate(0, 9.7, 0), skin)
    this.body.add(suit, face)
    // What is left of his hair.
    for (const side of [-1, 1]) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12).scale(0.75, 0.95, 1.25), hair)
      tuft.position.set(side * 2.2, 9.9, -0.35)
      const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10).scale(0.3, 0.6, 0.45), skin)
      ear.position.set(side * 2.55, 9.5, 0.5)
      this.body.add(tuft, ear)
    }
    for (const y of [1.8, 3.4, 5]) {
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), dark)
      button.position.set(0, y, 3.52 - (y - 1.8) * 0.12)
      this.body.add(button)
    }
    for (const side of [-1, 1]) {
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 12), ink({ color: "#ffffff", own: 0.4 }))
      white.position.set(side * 0.78, 10.05, 2.1)
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), dark)
      pupil.position.set(0, 0, 0.34)
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 10, 0, TAU, 0, Math.PI / 2), skin)
      lid.rotation.x = -0.5
      white.add(pupil, lid)
      this.pupils.push(pupil)
      this.lids.push(lid)
      const lens = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 8, 24), dark)
      lens.position.set(side * 0.78, 10.05, 2.42)
      const moustache = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10).scale(1.5, 0.55, 0.6), ink({ color: "#7a4a35" }))
      moustache.position.set(side * 0.55, 8.85, 2.3)
      moustache.rotation.z = side * -0.32
      this.body.add(white, lens, moustache)
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), ink({ color: "#ec9f86" }))
    nose.position.set(0, 9.4, 2.5)
    this.hand = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12), skin)
    // The banner, folded in eight.
    this.parcel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.4, 0.9), ink({ color: "#fbfbff" }))
    this.parcel.position.set(-3.7, 3.7, 0.6)
    this.parcel.rotation.set(0, 0.5, 0.12)
    this.parcel.visible = false
    this.body.add(nose, this.hand, this.parcel)
    this.group.add(this.body)
    this.group.traverse((part) => (part.castShadow = true))
    this.update(0)
  }

  carry(isCarrying: boolean): void {
    this.parcel.visible = isCarrying
  }

  update(dt: number): void {
    this.time += dt
    const { body, hop } = this
    body.position.y = hop * 2.4
    const squash = 1 - Math.max(0, 0.12 - hop) * 0.6 + hop * 0.08
    body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash))
    const blink = this.time % 3.7 < 0.14 ? 1 : 0
    for (const pupil of this.pupils) pupil.position.set(this.gazeX * 0.2, this.gazeY * 0.2, 0.32)
    for (const lid of this.lids) lid.rotation.x = lerp(-0.75, 0.55, Math.max(blink, this.lidsShut))
    this.hand.position.set(3.55 + this.wave * 0.5, 3.4 + this.wave * 4.6, 0.8 + this.wave * 0.8)
    if (this.wave) this.hand.position.x += Math.sin(this.time * 9) * 0.5 * this.wave
  }
}

const [matrix, turn, spot, scale] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()]
const UP = new THREE.Vector3(0, 1, 0)

export class Hall implements Place {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 900)
  readonly gerard = new Gerard()
  readonly stamp = createStamp()
  /** Papers left on the floor, once everybody has gone. */
  readonly papers: THREE.InstancedMesh
  /** The bowl, and what the cat sits on. */
  readonly corner = new THREE.Group()
  readonly bowl: THREE.Mesh
  private readonly sky = new Sky()
  private readonly close: THREE.InstancedMesh
  private readonly far: THREE.InstancedMesh
  private readonly people: Person[] = []
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.9)
  private readonly ambient = new THREE.AmbientLight(0xffffff, 1)
  private readonly inks = { wall: ink({ color: HALL_DAY.wall }), floor: ink({ color: HALL_DAY.floor }), counter: ink({ color: HALL_DAY.counter }) }
  private readonly panes = ink({ color: "#eaf7ff", own: 0.9 })
  private readonly lamps: THREE.MeshLambertMaterial[] = []
  private readonly ceiling = new THREE.Group()
  private advances: number[] = []
  private gone = 0
  private time = 0
  /** Everybody jumps at the same time when something heavy falls. */
  private quakeAt = -Infinity
  private quakeFrom = new THREE.Vector3()
  /** Where the eye is, from the counter (0) to the ceiling (1). */
  height = 0
  heightGoal = 0
  /** 0 by day, 1 when it is time to go home. */
  dusk = 0
  duskGoal = 0
  /** Ceiling lights still on, from 0 to 1. */
  neon = 1
  shake = 0
  isEmpty = false
  /** Nobody comes closer than they were allowed to: 0 near, 1 a few steps back. */
  away = 0
  /** The great refusal, printed on the floor. */
  readonly verdict: THREE.Mesh
  /** Closer to the floor, for the cat. */
  low = 0
  lowGoal = 0
  isStill = false
  pointerX = 0
  private portrait = 0

  constructor(mark: HTMLCanvasElement) {
    const { scene, inks } = this
    const random = createRandom(42)
    scene.add(this.sky.mesh, this.ambient, this.sun, this.sun.target)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.003
    this.sun.shadow.normalBias = 0.12

    const plane = (width: number, height: number, material: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
      mesh.receiveShadow = true
      scene.add(mesh)
      return mesh
    }
    const floor = plane(700, 900, inks.floor)
    floor.rotation.x = -Math.PI / 2
    floor.position.z = -380
    for (const side of [-1, 1]) {
      const wall = plane(900, 130, inks.wall)
      wall.rotation.y = -side * Math.PI / 2
      wall.position.set(side * 118, 65, -380)
    }
    for (let i = 0; i < 16; i++) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(22, 46), this.panes)
      const side = i % 2 ? 1 : -1
      pane.rotation.y = -side * Math.PI / 2
      pane.position.set(side * 117.6, 44, -30 - (i >> 1) * 52)
      const sill = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 25), inks.counter)
      sill.position.set(side * 116.6, 20, pane.position.z)
      scene.add(pane, sill)
    }
    // Tiles, drawn by their joints.
    const joints = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ink({ color: "#d9ae47" }), 64)
    for (let i = 0; i < 64; i++) {
      if (i < 24) matrix.makeScale(0.16, 1, 700).setPosition((i - 11.5) * 10, 0.02, -300)
      else matrix.makeScale(240, 1, 0.16).setPosition(0, 0.02, 20 - (i - 24) * 10)
      joints.setMatrixAt(i, matrix)
    }
    joints.receiveShadow = true
    scene.add(joints)

    // Ceiling lights, down to the end of the hall.
    for (let i = 0; i < 12; i++) {
      const glow = ink({ color: "#ffffff", own: 1.6 })
      this.lamps.push(glow)
      for (const side of [-1, 0, 1]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(26, 1.2, 15), glow)
        lamp.position.set(side * 62, 82, -30 - i * 44)
        this.ceiling.add(lamp)
      }
    }

    scene.add(this.ceiling)

    // Our side of the counter.
    const counter = new THREE.Mesh(new THREE.BoxGeometry(260, 1.1, 9), inks.counter)
    counter.position.set(0, 9.4, 8.5)
    const front = new THREE.Mesh(new THREE.BoxGeometry(260, 9, 0.8), inks.counter)
    front.position.set(0, 4.5, 4.8)
    for (const part of [counter, front]) {
      part.castShadow = part.receiveShadow = true
      scene.add(part)
    }

    // Ropes between the rows.
    const rows = Math.ceil(PARTNERS / PER_ROW)
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.4, 8, 8).translate(0, 4, 0), ink({ color: "#8f79c9" }), rows * 6)
    const ropes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.35, 0.35), ink({ color: "#c8546f" }), rows)
    for (let row = 0; row < rows; row++) {
      const z = DESK - ROW * (row + 0.5)
      const open = row % 2 ? -1 : 1
      const width = PER_ROW * STEP * 0.92
      ropes.setMatrixAt(row, matrix.makeScale(width, 1, 1).setPosition(-open * STEP * 0.9, 7.2, z))
      for (let i = 0; i < 6; i++) posts.setMatrixAt(row * 6 + i, matrix.makeTranslation(-open * STEP * 0.9 + (i / 5 - 0.5) * width, 0, z))
    }
    this.furniture.push(posts, ropes)
    scene.add(posts, ropes)

    // People
    const colors = new THREE.Color()
    const material = ink({ vertexColors: true, bend: wearSuit })
    this.close = new THREE.InstancedMesh(createPartner(true), material, CLOSE)
    this.far = new THREE.InstancedMesh(createPartner(false), material, PARTNERS - CLOSE)
    this.close.castShadow = true
    for (const crowd of [this.close, this.far]) {
      crowd.frustumCulled = false
      crowd.receiveShadow = true
      scene.add(crowd)
    }
    for (let i = 0; i < PARTNERS; i++) {
      this.people.push({ rank: i, size: 0.8 + random() * 0.36, width: 0.82 + random() * 0.4, phase: random() * TAU, leavesAt: Infinity, way: 0 })
      const [crowd, at] = i < CLOSE ? [this.close, i] : [this.far, i - CLOSE]
      crowd.setColorAt(at, colors.set(pick(random, SUITS)))
    }

    const sheet = new THREE.PlaneGeometry(2.1, 2.97).rotateX(-Math.PI / 2)
    this.papers = new THREE.InstancedMesh(sheet, ink({ side: THREE.DoubleSide }), 260)
    this.papers.receiveShadow = true
    this.papers.count = 0
    for (let i = 0; i < 260; i++) {
      const [x, z] = [(random() - 0.5) * 110, 1 - random() ** 1.6 * 150]
      turn.setFromAxisAngle(UP, random() * TAU)
      this.papers.setMatrixAt(i, matrix.compose(spot.set(x, 0.05 + i * 0.0006, z), turn, scale.setScalar(1)))
      this.papers.setColorAt(i, colors.set(pick(random, ["#fdf7ea", "#f6b9c6", "#fbe27a", "#b5dcef"])))
    }
    scene.add(this.papers)

    const print = new THREE.CanvasTexture(mark)
    print.anisotropy = 8
    const verdictInk = ink({ map: print })
    verdictInk.alphaTest = 0.5
    this.verdict = new THREE.Mesh(new THREE.PlaneGeometry(76, 44).rotateX(-Math.PI / 2), verdictInk)
    this.verdict.position.set(0, 0.06, -150)
    this.verdict.rotation.y = 0.12
    this.verdict.visible = false
    scene.add(this.verdict)

    this.gerard.group.position.set(0, 0, -400)
    this.gerard.group.visible = false
    this.stamp.visible = false
    this.stamp.scale.setScalar(27)
    scene.add(this.gerard.group, this.stamp)
    this.bowl = this.furnishCorner()
    this.hangFrames()
    this.corner.visible = false
    scene.add(this.corner)
    this.moveCrowd(0)
    this.paint()
  }

  private readonly furniture: THREE.Object3D[] = []
  private readonly frames = new THREE.Group()

  /** In the evening, light only comes in through the windows: their frames, which are never seen, cut it into panes. */
  private hangFrames(): void {
    const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    const bar = (width: number, height: number, x: number, y: number): void => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.4), unseen)
      mesh.position.set(x, y, 0)
      mesh.castShadow = true
      this.frames.add(mesh)
    }
    bar(80, 30, 0, 18.4)
    bar(80, 20, 0, -14.6)
    for (let i = -4; i <= 4; i++) bar(i % 2 ? 2.6 : 0.34, 9, i * 4.6, -0.6)
    bar(80, 0.34, 0, 0.2)
    this.frames.position.set(24, 13, CORNER - 15.6)
    this.frames.lookAt(0, 0, CORNER)
    this.frames.visible = false
    this.scene.add(this.frames)
  }

  /** The quiet corner at the foot of the counter: a box of archives, a bowl, an ink pad. */
  private furnishCorner(): THREE.Mesh {
    const { corner } = this
    const add = (mesh: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => {
      mesh.position.set(x, y, z)
      mesh.castShadow = mesh.receiveShadow = true
      corner.add(mesh)
      return mesh
    }
    const card = ink({ color: "#c98a55" })
    add(new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.9, 3.2), card), 0, 1.45, 0)
    add(new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.5, 3.5), ink({ color: "#dca06a" })), 0, 2.95, 0)
    const label = add(new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.9), ink({ color: "#fdf7ea" })), 0, 1.5, 1.62)
    label.castShadow = false
    const bowl = [[0, 0.06], [0.75, 0.06], [0.95, 0.1], [0.86, 0.42], [0.76, 0.42], [0.62, 0.16], [0, 0.14]].map(([x, y]) => new THREE.Vector2(x, y))
    const dish = add(new THREE.Mesh(new THREE.LatheGeometry(bowl, 28), ink({ color: "#3a86a8", side: THREE.DoubleSide })), 9.4, 0, 1.6)
    dish.visible = false
    corner.position.set(-3.6, 0, CORNER)
    return dish
  }

  /** Top of the box, for whoever wants to sit on it. */
  readonly ground = (x: number, z: number): number => (Math.abs(x - this.corner.position.x) < 2.25 && Math.abs(z - this.corner.position.z) < 1.75 ? 3.2 : 0)

  private slot(rank: number, target: THREE.Vector3): THREE.Vector3 {
    const place = Math.max(0, rank)
    const row = Math.floor(place / PER_ROW)
    const along = place - row * PER_ROW
    const way = row % 2 ? -1 : 1
    // The end of a row bends into the next one.
    const bend = smoothstep(PER_ROW - 1, PER_ROW, along)
    const x = way * (Math.min(along, PER_ROW - 1) - 0)
    const start = row ? way * -(PER_ROW / 2 - 0.5) : 0
    const rowX = row ? start + x : x > PER_ROW / 2 - 0.5 ? PER_ROW / 2 - 0.5 : x
    return target.set(rowX * STEP, 0, DESK - row * ROW - bend * ROW - (row ? 0 : Math.max(0, x - (PER_ROW / 2 - 0.5)) * 0.4))
  }

  /** The first one goes away, and the news travels down the line, hop by hop. */
  advance(): void {
    this.advances.push(this.time)
  }

  quake(from: THREE.Vector3): void {
    this.quakeAt = this.time
    this.quakeFrom.copy(from)
    this.shake = 1
  }

  /** They all remember something they had to do elsewhere. */
  dismiss(): void {
    const random = createRandom(7)
    for (const person of this.people) {
      const row = Math.floor(person.rank / PER_ROW)
      person.leavesAt = this.time + 0.4 + random() * 1.3 + row * 0.012
      person.way = random() < 0.5 ? -1 : 1
    }
  }

  private moveCrowd(dt: number): void {
    this.time += dt
    const { time } = this
    this.advances = this.advances.filter((at) => {
      if (time - at < PARTNERS * RIPPLE + 1) return true
      this.gone++
      return false
    })
    if (this.isEmpty) return
    let isAnybodyLeft = false
    this.people.forEach((person, i) => {
      let rank = person.rank - this.gone
      let hop = 0
      for (const at of this.advances) {
        const u = clamp((time - at - rank * RIPPLE) / 0.34, 0, 1)
        rank -= u * u * (3 - 2 * u)
        hop = Math.max(hop, Math.sin(u * Math.PI))
      }
      const [crowd, at] = i < CLOSE ? [this.close, i] : [this.far, i - CLOSE]
      if (rank < -0.98) {
        crowd.setMatrixAt(at, matrix.makeScale(0, 0, 0))
        return
      }
      this.slot(rank, spot)
      const isFirst = rank < 0.5
      // The one at the counter comes closer to be heard.
      if (rank < 1) spot.z += (1 - Math.max(0, rank)) * 3.2
      let heading = isFirst ? 0 : Math.sin(time * 0.6 + person.phase) * 0.25
      if (!this.isStill) hop += Math.max(0, Math.sin(time * 2.1 + person.phase * 3) - 0.93) * 1.5
      const wave = time - this.quakeAt - spot.distanceTo(this.quakeFrom) * 0.0032
      if (wave > 0 && wave < 0.7) hop += Math.sin((wave / 0.7) * Math.PI) * 2.6
      if (time > person.leavesAt) {
        const away = time - person.leavesAt
        const stride = 34 * (0.8 + person.width * 0.3)
        spot.x += person.way * Math.max(0, away - 0.4) * stride
        spot.z -= Math.max(0, away - 0.4) * 9
        heading = person.way * Math.min(1, away * 3) * (Math.PI / 2)
        hop += Math.abs(Math.sin(away * 8 + person.phase))
        if (Math.abs(spot.x) > 135) {
          crowd.setMatrixAt(at, matrix.makeScale(0, 0, 0))
          return
        }
      }
      isAnybodyLeft = true
      const squash = 1 + Math.min(1, hop) * 0.09 - (hop < 0.12 && hop > 0.01 ? 0.05 : 0)
      spot.y = hop * 1.7
      turn.setFromAxisAngle(UP, heading)
      crowd.setMatrixAt(at, matrix.compose(spot, turn, scale.set(person.width / Math.sqrt(squash), person.size * squash, person.width / Math.sqrt(squash))))
    })
    if (!isAnybodyLeft) this.isEmpty = true
    this.close.instanceMatrix.needsUpdate = this.far.instanceMatrix.needsUpdate = true
    this.close.visible = this.far.visible = !this.isEmpty
  }

  clear(): void {
    this.isEmpty = true
    this.close.visible = this.far.visible = false
    for (const thing of this.furniture) thing.visible = false
  }

  /** Direction of the light, for the coat of whoever sits there. */
  get light(): THREE.Vector3 {
    return this.sun.position.clone().sub(this.sun.target.position)
  }

  /** Where the eye goes when it follows somebody. */
  readonly follow = new THREE.Vector3()
  readonly followGoal = new THREE.Vector3()

  private paint(): void {
    const { inks, dusk, sky } = this
    const mix = (key: "wall" | "floor" | "counter" | "shade" | "glow" | "haze", target: THREE.Color): THREE.Color => target.set(HALL_DAY[key]).lerp(evening.set(HALL_EVENING[key]), dusk)
    const evening = new THREE.Color()
    mix("wall", inks.wall.color)
    mix("floor", inks.floor.color)
    mix("counter", inks.counter.color)
    mix("shade", press.uShade.value)
    mix("glow", press.uGlow.value)
    mix("haze", press.uHaze.value)
    this.panes.color.set("#eaf7ff").lerp(evening.set("#ffe08a"), dusk)
    press.uHazeRange.value.set(160, 620)
    press.uEdges.value.set(lerp(0.12, 0.05, dusk), lerp(0.6, 0.31, dusk), lerp(1.05, 0.5, dusk), lerp(1.7, 0.76, dusk))
    press.uBlank.value = 0
    for (const ink of [sky.uniforms.uLow, sky.uniforms.uMid, sky.uniforms.uTop]) ink.value.copy(press.uHaze.value)
    this.ceiling.visible = this.low < 0.3
    this.lamps.forEach((lamp, i) => {
      const isOn = i / this.lamps.length < this.neon - 0.001
      lamp.emissiveIntensity = isOn ? 1.6 : 0.05
      lamp.color.set(isOn ? "#ffffff" : "#8d86b8")
    })
    const day = lerp(HALL_DAY.sun, HALL_EVENING.sun, dusk)
    this.sun.intensity = day * lerp(0.16, 1, Math.max(this.neon, dusk))
    this.ambient.intensity = lerp(HALL_DAY.sky, HALL_EVENING.sky, dusk) * lerp(0.35, 1, Math.max(this.neon, dusk))
    this.frames.visible = dusk > 0.6
    const reach = lerp(70, 18, this.low)
    // By day the light falls from the ceiling, in the evening it comes in sideways.
    const target = this.sun.target.position.set(0, 0, lerp(-50, CORNER, this.low))
    this.sun.position.set(lerp(-34, 46, dusk), lerp(95, 25, dusk), target.z + lerp(38, -30, dusk))
    const { camera } = this.sun.shadow
    if (camera.right !== reach) {
      Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 220 })
      camera.updateProjectionMatrix()
    }
  }

  frame(aspect: number): void {
    this.portrait = smoothstep(1.2, 0.5, aspect)
    this.camera.fov = lerp(40, 54, this.portrait)
  }

  update(dt: number, time: number): void {
    const ease = this.isStill ? 1 : 1 - Math.exp(-dt * 1.7)
    this.height += (this.heightGoal - this.height) * ease
    this.dusk += (this.duskGoal - this.dusk) * (this.isStill ? 1 : 1 - Math.exp(-dt * 0.8))
    this.low += (this.lowGoal - this.low) * (this.isStill ? 1 : 1 - Math.exp(-dt * 1.1))
    this.shake = Math.max(0, this.shake - dt * 1.6)
    this.moveCrowd(dt)
    this.gerard.update(dt)
    this.paint()
    const { camera, low, height, follow } = this
    follow.lerp(this.followGoal, this.isStill ? 1 : damping(0.8, dt))
    const back = this.portrait * 9 + this.away * 5
    const jolt = this.isStill ? 0 : Math.sin(time * 71) * this.shake * this.shake * 1.1
    camera.position.set(this.pointerX * lerp(1.2, 0.5, low), lerp(lerp(17.5, 74, height), 4.6, low) + jolt, lerp(lerp(19 + back, 46, height), CORNER + 17.5 + this.portrait * 9 + this.away * 4, low))
    const [y, z] = [lerp(lerp(11.6, 4, height), 2 - this.portrait * 0.4, low), lerp(lerp(-12, -128, height), CORNER, low)]
    camera.position.add(follow)
    camera.lookAt(spot.set(0, y, z).add(follow))
    camera.updateMatrixWorld()
  }
}
