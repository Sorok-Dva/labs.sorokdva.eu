import * as THREE from "three"
import { lang } from "../../shared/i18n.ts"
import { lerp, smoothstep, TAU } from "../../shared/math.ts"
import { NIGHT, PAPER, SNOWY, TABLE, toRgb, TYPED, YOU } from "./colors.ts"
import { mirrorFrame, yourself } from "./drawings.ts"
import { MARGIN, type Workshop } from "./gaze.ts"
import { type Drawing, INK, Pen, type Point, TIMES } from "./pen.ts"
import { facts } from "./facts.ts"
import { noteOf, PLACES, SQUARE, type Thing, thingAt } from "./square.ts"
import { CELL, type Framing, LENS, type Margins, type Plan, planSquare, SHEET, sheetUnder, SLOPE, widthOf } from "./layout.ts"
import { type Beam, type Box, EYES, GLASS, isClear, Legible, type Mirror, openingOf, RADIANS, type View } from "./view.ts"

const inkMaterial = new THREE.ShaderMaterial({
  uniforms: { uProgress: { value: 1 }, uThick: { value: 1 } },
  side: THREE.DoubleSide,
  vertexShader: `attribute vec2 aside; attribute float when; attribute vec3 tint; uniform float uThick; varying float vWhen; varying vec3 vTint;
void main() { vWhen = when; vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(aside * uThick, 0.0), 1.0); }`,
  fragmentShader: `uniform float uProgress; varying float vWhen; varying vec3 vTint;
void main() { if (vWhen > uProgress) discard; gl_FragColor = vec4(vTint, 1.0); }`,
})

/** Colours are laid over what is already there, like glass: white leaves everything as it was. */
const washMaterial = new THREE.ShaderMaterial({
  uniforms: { uProgress: { value: 1 }, uGrain: { value: 1 } },
  side: THREE.DoubleSide,
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.DstColorFactor,
  blendDst: THREE.ZeroFactor,
  vertexShader: `attribute float when; attribute vec3 tint; attribute float rim; uniform float uGrain; varying float vWhen; varying float vRim; varying vec3 vTint; varying vec2 vSpot;
void main() { vWhen = when; vTint = tint; vRim = rim; vSpot = position.xy * uGrain; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform float uProgress; varying float vWhen; varying float vRim; varying vec3 vTint; varying vec2 vSpot;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  vec2 a = turn * vSpot, b = turn * a, c = turn * b;
  float cloud = noise(a * 3.1) * 0.5 + noise(b * 7.3 + 5.0) * 0.27 + noise(c * 17.0 + 9.0) * 0.15 + noise(turn * c * 41.0) * 0.08;
  float wet = clamp((uProgress - vWhen) / 0.2, 0.0, 1.0);
  float spread = smoothstep(cloud, cloud + 0.25, wet * 1.35);
  float strength = spread * mix(0.55 + 0.6 * cloud, 0.42, vRim);
  gl_FragColor = vec4(mix(vec3(1.0), vTint, clamp(strength, 0.0, 1.0)), 1.0);
}`,
})

const backMaterial = new THREE.ShaderMaterial({
  uniforms: { uFront: { value: new THREE.Vector3(...toRgb(PAPER)) }, uBehind: { value: new THREE.Vector3(...toRgb("#eceae2")) } },
  side: THREE.DoubleSide,
  vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: "uniform vec3 uFront, uBehind; void main() { gl_FragColor = vec4(gl_FrontFacing ? uFront : uBehind, 1.0); }",
})

function withAttributes(attributes: Record<string, [number[], number]>, index: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  for (const [name, [values, size]] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
  geometry.setIndex(index)
  return geometry
}

/** Every stroke becomes a ribbon, which knows when each of its points was drawn. */
function buildInk({ strokes }: Drawing): THREE.BufferGeometry {
  const [position, aside, when, tint, index]: number[][] = [[], [], [], [], []]
  for (const { points, widths, color, from, to } of strokes) {
    const rgb = toRgb(color)
    const first = position.length / 3
    const end = points.length - 1
    points.forEach(([x, y], i) => {
      const [before, after] = [points[Math.max(0, i - 1)], points[Math.min(end, i + 1)]]
      const [dx, dy] = [after[0] - before[0], after[1] - before[1]]
      const length = Math.hypot(dx, dy) || 1
      for (const side of [1, -1]) {
        position.push(x, y, 0)
        aside.push((-dy / length) * widths[i] * side, (dx / length) * widths[i] * side)
        when.push(lerp(from, to, end ? i / end : 0))
        tint.push(...rgb)
      }
      if (i < end) index.push(first + i * 2, first + i * 2 + 1, first + i * 2 + 2, first + i * 2 + 1, first + i * 2 + 3, first + i * 2 + 2)
    })
  }
  return withAttributes({ position: [position, 3], aside: [aside, 2], when: [when, 1], tint: [tint, 3] }, index)
}

function fill(points: readonly Point[], add: (point: Point) => number, index: number[]): void {
  const contour = points.map(([x, y]) => new THREE.Vector2(x, y))
  const first = contour[0]
  if (contour.length > 3 && first.distanceTo(contour[contour.length - 1]) < 1e-9) contour.pop()
  const ids = contour.map(({ x, y }) => add([x, y]))
  for (const face of THREE.ShapeUtils.triangulateShape(contour, [])) index.push(ids[face[0]], ids[face[1]], ids[face[2]])
}

function buildWashes({ washes }: Drawing, unit: number): THREE.BufferGeometry {
  const [position, when, tint, rim, index]: number[][] = [[], [], [], [], []]
  for (const { points, color, from } of washes) {
    const rgb = toRgb(color)
    const add = ([x, y]: Point, edge = 0): number => {
      position.push(x, y, 0)
      when.push(from)
      tint.push(...rgb)
      rim.push(edge)
      return when.length - 1
    }
    fill(points, (point) => add(point), index)
    // Colour gathers along the edge while it dries.
    const middle: Point = [0, 0]
    for (const [x, y] of points) {
      middle[0] += x / points.length
      middle[1] += y / points.length
    }
    const inner = points.map(([x, y]) => {
      const away = Math.hypot(x - middle[0], y - middle[1]) || 1
      const share = Math.min(0.5, (3.2 * unit) / away)
      return [add([x, y], 1), add([lerp(x, middle[0], share), lerp(y, middle[1], share)], 1)]
    })
    inner.forEach(([a, b], i) => {
      const [c, d] = inner[(i + 1) % inner.length]
      index.push(a, b, c, b, d, c)
    })
  }
  return withAttributes({ position: [position, 3], when: [when, 1], tint: [tint, 3], rim: [rim, 1] }, index)
}

function buildBacks({ backs }: Drawing): THREE.BufferGeometry {
  const [position, index]: number[][] = [[], []]
  for (const points of backs) {
    fill(points, ([x, y]) => {
      position.push(x, y, 0)
      return position.length / 3 - 1
    }, index)
  }
  // Whichever way an outline was drawn, its front is the side of the drawing.
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
    const turn = (position[b] - position[a]) * (position[c + 1] - position[a + 1]) - (position[b + 1] - position[a + 1]) * (position[c] - position[a])
    if (turn < 0) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
  }
  return withAttributes({ position: [position, 3] }, index)
}

/** A stick, seen from behind the scenery only. */
function buildProp(height: number, foot: number, width: number, up: number): THREE.BufferGeometry {
  const half = width / 2
  const position = up ? [-half, -up, -0.05, half, -up, -0.05, half, 0, -0.05, -half, 0, -0.05] : [-half, height, -0.03, half, height, -0.03, half, 0, -foot, -half, 0, -foot]
  return withAttributes({ position: [position, 3] }, [0, 1, 2, 0, 2, 3])
}

type Line = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>

interface Flat {
  group: THREE.Group
  ink: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  wash: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  back: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  prop: THREE.Mesh | null
}

const COLUMNS = 3
const [NIGHT_PAPER, NIGHT_TABLE] = [new THREE.Color(NIGHT.paper), new THREE.Color(NIGHT.table)]
const SNOWY_SKY = new THREE.Color(SNOWY.sky)
/** Share of a cell taken by the word. The rest is for what is noted under it. */
const WORD = 0.56

/** All the words of the square, typed on one sheet. */
function typeWords(canvas: HTMLCanvasElement): void {
  canvas.width = COLUMNS * CELL.width
  canvas.height = Math.ceil(SQUARE.length / COLUMNS) * CELL.height
  const context = canvas.getContext("2d")!
  context.textAlign = "center"
  context.textBaseline = "alphabetic"
  SQUARE.forEach((thing, i) => {
    const x = ((i % COLUMNS) + 0.5) * CELL.width
    const y = Math.floor(i / COLUMNS) * CELL.height
    const [name, remark] = [thing.word, noteOf(thing) ?? ["", ""]].map((both) => both[lang === "en" ? 1 : 0])
    context.fillStyle = TYPED
    context.font = `700 ${CELL.word}px "Space Mono", monospace`
    context.fillText(name, x, y + 64)
    context.font = `400 ${CELL.note}px "Space Mono", monospace`
    const width = context.measureText(remark).width
    if (width > CELL.width - 16) context.font = `400 ${(CELL.note * (CELL.width - 16)) / width}px "Space Mono", monospace`
    context.fillText(remark, x, y + 112)
  })
}

function sheetOf(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  return texture
}


/** Height of the mirror, in shares of the height of the window, and where its middle is held. */
const HAND = { size: 0.42, y: 0.1 }

/** What is held up in front of the eyes: a glass, its frame, and whoever is reflected in the middle of it. */
function createHand(): { glass: THREE.Mesh; frame: THREE.Group; self: THREE.Group } {
  const assemble = (pen: Pen): THREE.Group => {
    const drawing = pen.finish()
    const parts = [new THREE.Mesh(buildBacks(drawing), backMaterial), new THREE.Mesh(buildWashes(drawing, pen.unit), washMaterial.clone()), new THREE.Mesh(buildInk({ ...drawing, strokes: drawing.strokes.filter(({ isPencil }) => !isPencil) }), inkMaterial.clone())]
    parts.forEach((part, i) => {
      part.renderOrder = 900 + i
      part.material.depthTest = false
      if (i === 1) (part.material as THREE.ShaderMaterial).uniforms.uGrain.value = 14
    })
    return new THREE.Group().add(...parts)
  }
  const frame = new Pen(77, 1)
  mirrorFrame(frame, HAND.size)
  const somebody = new Pen(78, 1)
  yourself(somebody, HAND.size * 0.62, YOU)
  const self = assemble(somebody)
  // A page has no idea of what its visitors look like.
  const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 120 })
  const context = canvas.getContext("2d")!
  Object.assign(context, { textAlign: "center", fillStyle: TYPED, font: "700 74px 'Space Mono', monospace" })
  context.translate(320, 0)
  context.scale(-1, 1)
  context.fillText(lang === "en" ? "you" : "vous", 160, 82)
  const word = new THREE.Mesh(new THREE.PlaneGeometry(HAND.size * 0.34, HAND.size * 0.1275), new THREE.MeshBasicMaterial({ map: sheetOf(canvas), transparent: true, depthTest: false }))
  word.renderOrder = 910
  self.add(word)
  // Whatever is painted while it is there stays inside of it.
  const glass = new THREE.Mesh(new THREE.CircleGeometry(HAND.size / 2, 72), new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp }))
  return { glass, frame: assemble(frame), self }
}

export class Paper implements View {
  readonly hasDepth = true
  mirror: Mirror | null = null
  beam: Beam | null = null
  night = 0
  isAsleep = false
  /** From the stool, 0, to the ceiling, 1. */
  lift = 0
  /** Which way the ceiling is. */
  azimuth = 0
  margins: Margins = { top: 0.1, bottom: 0.2, left: 0.02, right: 0.02 }
  taken: Box | null = null
  readonly legible = new Legible()
  readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.4, 420)
  private readonly flats: (Flat | null)[] = PLACES.map(() => null)
  private readonly words: { word: Line; note: Line | null; group: THREE.Group; upright: THREE.Quaternion; thing: Thing }[]
  private readonly sheet: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>
  private readonly snow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>
  private readonly glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly somebody = new THREE.Group()
  private readonly guest = new THREE.Group()
  /** What somebody else sees, in another light than what the visitor sees. */
  private readonly other: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  /** The mirror as it looks from above. */
  private readonly plate: THREE.Group
  private readonly typed = document.createElement("canvas")
  private readonly texture: THREE.CanvasTexture
  private readonly hand = createHand()
  private readonly overlay = new THREE.Scene()
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, -1, 1)
  private readonly behind = new THREE.PerspectiveCamera(GLASS.half * 2, 1, 0.4, 420)
  /** Where the eye goes and where words lie, as long as neither the window nor the way up changes. */
  private plan: (Plan & { key: string }) | null = null
  private readonly paperColor = new THREE.Color(PAPER)
  private readonly tableColor = new THREE.Color(TABLE)
  private readonly clear = new THREE.Color()
  /** Postcards have no table: the paper goes on under the words. */
  private isPhotograph = false

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: "high-performance" })
    typeWords(this.typed)
    const texture = (this.texture = sheetOf(this.typed))
    const rows = Math.ceil(SQUARE.length / COLUMNS)
    const cut = (i: number, low: number, high: number): Line => {
      const geometry = new THREE.PlaneGeometry(CELL.width / CELL.height, high - low).translate(0, (low + high) / 2 - 0.5, 0)
      const uv = geometry.getAttribute("uv")
      for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % COLUMNS) + uv.getX(k)) / COLUMNS, 1 - (Math.floor(i / COLUMNS) + 1 - lerp(low, high, uv.getY(k))) / rows)
      const line = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }))
      line.renderOrder = 500
      return line
    }
    this.words = SQUARE.map((thing, i) => {
      const word = cut(i, 1 - WORD, 1)
      const note = thing.note ? cut(i, 0, 1 - WORD) : null
      const group = new THREE.Group().add(word)
      if (note) group.add(note)
      this.scene.add(group)
      return { word, note, group, upright: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -thing.at * RADIANS, 0)), thing }
    })
    this.sheet = new THREE.Mesh(new THREE.CircleGeometry(SHEET, 128), new THREE.MeshBasicMaterial({ color: PAPER, depthWrite: false }))
    this.sheet.rotation.x = -Math.PI / 2
    this.sheet.position.y = -0.02
    this.sheet.renderOrder = -10
    const light = (color: string): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> => {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
      mesh.renderOrder = -9
      return mesh
    }
    this.glow = light("#f6d977")
    this.other = light("#8fb4ea")
    this.plate = new THREE.Group()
    for (const [radius, deep, color] of [[1.12, 0.12, INK], [1.04, 0.14, "#c99d72"], [0.82, 0.2, "#cfe2ea"]] as const) {
      const part = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, deep, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color }))
      part.renderOrder = 610
      this.plate.add(part)
    }
    this.scene.add(this.sheet, this.glow, this.other, this.plate, this.somebody, this.guest)
    this.overlay.add(this.hand.glass, this.hand.frame, this.hand.self)
    this.snow = new THREE.Mesh(new THREE.CircleGeometry(400, 64), new THREE.MeshBasicMaterial({ color: SNOWY.ground, transparent: true, depthWrite: false }))
    this.snow.rotation.x = -Math.PI / 2
    this.snow.position.y = -0.03
    this.snow.renderOrder = -11
    this.scene.add(this.snow)
    this.assemble(this.somebody, YOU, true)
    this.assemble(this.guest, "#7fa8cf", false)
    const { at, far } = thingAt(PLACES.length - 1)!
    this.guest.position.set(Math.sin(at * RADIANS) * far, 0, -Math.cos(at * RADIANS) * far)
    this.guest.rotation.y = Math.PI - at * RADIANS
    this.guest.scale.setScalar(1.9)
  }

  retype(): void {
    typeWords(this.typed)
    this.texture.needsUpdate = true
  }

  /** Seen from above: a coat, a head, and a nose to know which way it points. Whoever looks also has a stool. */
  private assemble(group: THREE.Group, coat: string, isSitting: boolean): void {
    const add = (geometry: THREE.BufferGeometry, color: string, y: number, z = 0, order = 600): void => {
      const solid = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }))
      const outline = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }))
      geometry.computeBoundingSphere()
      outline.scale.setScalar(1 + 0.055 / geometry.boundingSphere!.radius)
      for (const mesh of [outline, solid]) {
        mesh.position.set(0, y, z)
        mesh.renderOrder = order
      }
      group.add(outline, solid)
    }
    if (isSitting) {
      add(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 24), "#c99d72", 0.5)
      for (const angle of [0, 1, 2]) {
        const leg = new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8).translate(Math.sin((angle / 3) * TAU) * 0.3, 0, Math.cos((angle / 3) * TAU) * 0.3)
        add(leg, INK, 0.25)
      }
    }
    add(new THREE.CapsuleGeometry(0.34, isSitting ? 0.5 : 0.8, 8, 20), coat, isSitting ? 1.1 : 0.95)
    add(new THREE.SphereGeometry(0.3, 24, 16), "#fbe3d6", 1.86)
    add(new THREE.ConeGeometry(0.09, 0.26, 12).rotateX(-Math.PI / 2), "#fbe3d6", 1.84, -0.38)
  }

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
  }

  private get opening(): number {
    return openingOf(this.camera.aspect)
  }

  /** Half of what the eye sees from left to right, in degrees. */
  get half(): number {
    return Math.atan(Math.tan((this.opening / 2) * RADIANS) * this.camera.aspect) / RADIANS
  }

  private build(index: number, drawing: Drawing): Flat {
    const place = thingAt(index)
    const far = place?.far ?? 8
    const group = new THREE.Group()
    const unit = far / 1000
    const ink = new THREE.Mesh(buildInk(drawing), inkMaterial.clone())
    const wash = new THREE.Mesh(buildWashes(drawing, unit), washMaterial.clone())
    wash.material.uniforms.uGrain.value = 14 / far
    const back = new THREE.Mesh(buildBacks(drawing), backMaterial)
    ink.position.z = unit * 1.2
    wash.position.z = unit * 0.6
    // From the furthest to the nearest, as one paints.
    const order = place ? 10 + Math.round((60 - far) * 6) : 0
    back.renderOrder = order
    wash.renderOrder = order + 1
    ink.renderOrder = order + 2
    group.add(back, wash, ink)
    let prop: THREE.Mesh | null = null
    const at = PLACES[index].at * RADIANS
    if (place) {
      back.geometry.computeBoundingBox()
      const height = back.geometry.boundingBox!.max.y
      if (height > 1.5 || place.up) {
        prop = new THREE.Mesh(buildProp(height * 0.62, height * 0.4, place.up ? 0.3 : Math.min(0.3, height * 0.05), place.up ?? 0), new THREE.MeshBasicMaterial({ color: "#c9a883", side: THREE.DoubleSide }))
        prop.renderOrder = order
        group.add(prop)
      }
      group.position.set(Math.sin(at) * far, place.up ?? 0, -Math.cos(at) * far)
      group.rotation.y = -at
    } else {
      group.rotation.set(-Math.PI / 2, 0, -at)
      for (const mesh of [ink, back, wash]) mesh.renderOrder = -5
      ink.position.z = 0.004
    }
    this.scene.add(group)
    return { group, ink, wash, back, prop }
  }

  /** Nothing is kept: not the lines, not the colours. */
  drop(index: number): void {
    const flat = this.flats[index]
    if (!flat) return
    this.flats[index] = null
    this.scene.remove(flat.group)
    for (const mesh of [flat.ink, flat.wash]) mesh.material.dispose()
    for (const mesh of [flat.ink, flat.wash, flat.back, flat.prop]) mesh?.geometry.dispose()
    if (flat.prop) (flat.prop.material as THREE.Material).dispose()
  }

  private planAbove(): Plan {
    const { margins, azimuth, isPhotograph } = this
    const { x: width, y: height } = this.renderer.getSize(new THREE.Vector2())
    const key = [width, height, azimuth, Number(isPhotograph), ...Object.values(margins)].map((value) => value.toFixed(3)).join()
    if (this.plan?.key !== key) {
      this.plan = { key, ...planSquare(width, height, margins, azimuth, lang === "en" ? 1 : 0, isPhotograph) }
      const { x, y, radius } = sheetUnder(this.plan.framing)
      const turn = azimuth * RADIANS
      this.sheet.position.set(Math.cos(turn) * x + Math.sin(turn) * y, this.sheet.position.y, Math.sin(turn) * x - Math.cos(turn) * y)
      this.sheet.scale.setScalar(radius / SHEET)
    }
    return this.plan
  }

  private placeCamera(heading: number, pitch: number, framing: Framing): void {
    const { camera, lift, azimuth } = this
    const eased = smoothstep(0, 1, lift)
    const turn = -azimuth * RADIANS
    camera.fov = lerp(this.opening, LENS * 2, eased)
    const slope = SLOPE * RADIANS
    const high = new THREE.Vector3(Math.sin(turn) * Math.cos(slope), Math.sin(slope), Math.cos(turn) * Math.cos(slope)).multiplyScalar(framing.distance)
    // It leaves backwards, then upwards.
    const out = eased ** 1.6
    camera.position.set(high.x * out, lerp(EYES, high.y, eased), high.z * out)
    const sitting = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * RADIANS, -heading * RADIANS, 0, "YXZ"))
    const above = new THREE.Quaternion().setFromEuler(new THREE.Euler(-slope, turn, 0, "YXZ"))
    camera.quaternion.slerpQuaternions(sitting, above, smoothstep(0, 0.8, lift))
    camera.updateProjectionMatrix()
    // The square goes to the middle of the free part of the picture.
    camera.projectionMatrix.elements[8] = -framing.shiftX * eased
    camera.projectionMatrix.elements[9] = -framing.shiftY * eased
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }

  render(shop: Workshop, heading: number, pitch: number): void {
    const { lift } = this
    const eased = smoothstep(0, 1, lift)
    const { framing, words } = this.planAbove()
    this.placeCamera(heading, pitch, framing)
    this.plate.visible = this.other.visible = false
    this.camera.updateMatrixWorld()
    shop.works.forEach(({ drawing, progress }, i) => {
      if (drawing) this.flats[i] ??= this.build(i, drawing)
      const flat = this.flats[i]
      if (!flat) return
      flat.ink.material.uniforms.uProgress.value = progress
      flat.ink.material.uniforms.uThick.value = 1 + eased * 0.9
      flat.wash.material.uniforms.uProgress.value = progress
      flat.back.visible = progress > TIMES.back[0]
      if (flat.prop) flat.prop.visible = lift > 0.04 && progress > TIMES.back[1]
    })
    const turn = this.azimuth * RADIANS
    const lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, -turn, 0, "YXZ"))
    this.legible.begin(this.isPhotograph)
    this.words.forEach(({ word, note, group, upright, thing }, i) => {
      const fresh = 1 - smoothstep(0.02, 0.13, shop.works[i].progress)
      group.visible = fresh > 0.004
      if (!group.visible) return
      const at = thing.at * RADIANS
      // In front of whoever sits, always the same size. On the ground, wherever there is room.
      const near = Math.min(thing.far, 12)
      const { x, y: middle, size, hasNote, isLeftOut, behind } = words[i]
      // A word alone stands in the upper part of its line. With a remark, both share it.
      const y = hasNote ? middle : middle - size * 0.17
      group.position.set(
        lerp(Math.sin(at) * near, Math.cos(turn) * x + Math.sin(turn) * y, eased),
        lerp(EYES + Math.tan(thing.rise * RADIANS) * near, 0.02, eased),
        lerp(-Math.cos(at) * near, Math.sin(turn) * x - Math.cos(turn) * y, eased),
      )
      group.quaternion.slerpQuaternions(upright, lying, eased)
      group.scale.setScalar(lerp(near * (this.camera.aspect < 1 ? 0.112 : 0.094), size, eased))
      const isHidden = eased > 0.3 && (isLeftOut || behind.some((index) => shop.works[index].progress > TIMES.back[0]))
      const opacity = fresh * this.legible.of(i, !isHidden && this.isAway(group, thing))
      group.visible = opacity > 0.004
      word.material.opacity = opacity
      // From above, what is close together has no room for remarks.
      if (note) note.material.opacity = opacity * (hasNote ? 1 : 1 - smoothstep(0.1, 0.5, eased))
    })
    this.somebody.visible = lift > 0.25
    this.somebody.scale.setScalar(1.9)
    this.guest.visible = this.somebody.visible && facts.hasPasser && !this.isPhotograph
    this.somebody.rotation.y = -heading * RADIANS
    this.shine(heading, eased)
    const night = this.isPhotograph ? 0 : this.night
    this.sheet.material.color.copy(this.paperColor).lerp(NIGHT_PAPER, night)
    this.snow.visible = facts.hasSnow && lift < 0.4
    this.snow.material.opacity = 1 - smoothstep(0.02, 0.35, lift)
    this.clear.copy(facts.hasSnow && !this.isPhotograph ? SNOWY_SKY : this.paperColor).lerp(this.tableColor.set(TABLE).lerp(NIGHT_TABLE, night), this.isPhotograph ? 0 : smoothstep(0.35, 1, lift))
    this.renderer.setClearColor(this.clear)
    this.sheet.visible = lift > 0
    this.renderer.render(this.scene, this.camera)
    if (this.mirror && lift < 0.2 && !this.isPhotograph) this.reflect(this.mirror, pitch, 1 - lift * 5)
  }

  /** The same world a second time, behind, and the other way round. */
  private reflect({ at, heading, shown }: Mirror, pitch: number, presence: number): void {
    const { renderer, scene, behind, flat, overlay } = this
    const { glass, frame, self } = this.hand
    const { x: width, y: height } = renderer.getSize(new THREE.Vector2())
    const wide = width / height
    // A narrow window needs a smaller mirror.
    const scale = Math.min(1, (wide * 0.72) / HAND.size)
    const size = HAND.size * scale
    const middle = { x: at * Math.max(0, wide / 2 - size * 0.6), y: lerp(-0.5 - HAND.size * 1.4, HAND.y, smoothstep(0, 1, shown * presence)) }
    const only = (part: THREE.Object3D): void => [glass, frame, self].forEach((other) => (other.visible = other === part))
    const box = [(middle.x + wide / 2 - size / 2) * height, (middle.y + 0.5 - size / 2) * height, size * height, size * height] as const
    renderer.autoClear = false
    renderer.setScissorTest(true)
    renderer.setScissor(...box)
    renderer.setViewport(...box)
    renderer.clear(false, true, true)
    Object.assign(flat, { left: -size / 2, right: size / 2, top: size / 2, bottom: -size / 2 })
    flat.updateProjectionMatrix()
    glass.scale.setScalar(scale)
    ;(glass.material as THREE.MeshBasicMaterial).color.copy(this.clear)
    only(glass)
    renderer.render(overlay, flat)
    // From here on, nothing gets out of the glass.
    const { stencil } = renderer.state.buffers
    stencil.setTest(true)
    stencil.setFunc(THREE.EqualStencilFunc, 1, 0xff)
    stencil.setMask(0)
    stencil.setLocked(true)
    behind.position.set(0, EYES, 0)
    behind.quaternion.setFromEuler(new THREE.Euler((pitch * 0.6 + 2) * RADIANS, heading * RADIANS, 0, "YXZ"))
    // What is on the right goes to the left: the world is turned over, not the picture.
    scene.scale.x = -1
    renderer.render(scene, behind)
    scene.scale.x = 1
    scene.updateMatrixWorld()
    self.scale.setScalar(scale)
    self.position.set(-at * size * 2.6, -size * 0.16, 0)
    only(self)
    renderer.render(overlay, flat)
    stencil.setLocked(false)
    stencil.setMask(0xff)
    stencil.setTest(false)
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, width, height)
    Object.assign(flat, { left: -wide / 2, right: wide / 2, top: 0.5, bottom: -0.5 })
    flat.updateProjectionMatrix()
    frame.scale.setScalar(scale)
    frame.position.set(middle.x, middle.y, 0)
    only(frame)
    renderer.render(overlay, flat)
    renderer.autoClear = true
  }

  /** Whether a word is away from the sentence of the moment. */
  private isAway(group: THREE.Group, thing: Thing): boolean {
    if (!this.taken) return true
    const { x: width, y: height } = this.renderer.getSize(new THREE.Vector2())
    const note = noteOf(thing)
    const [name, remark] = [thing.word, note ?? ["", ""]].map((both) => both[lang === "en" ? 1 : 0])
    const half = Math.max(widthOf(name, CELL.word), widthOf(remark, CELL.note)) / 2
    group.updateMatrixWorld()
    const corners = [-half, half].flatMap((x) => [note ? -0.36 : 0, 0.4].map((y) => new THREE.Vector3(x, y, 0).applyMatrix4(group.matrixWorld).project(this.camera)))
    // Behind the eye, it covers nothing.
    if (corners.some(({ z }) => z > 1)) return true
    const [xs, ys] = [corners.map(({ x }) => ((x + 1) / 2) * width), corners.map(({ y }) => ((1 - y) / 2) * height)]
    return isClear(this.taken, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))
  }

  private readonly shone = new Map<THREE.Mesh, number>()
  /** What is being looked at, as a slice of light. */
  private shine(heading: number, eased: number): void {
    const { glow, other, beam, mirror, plate } = this
    glow.visible = eased > 0.02 && !this.isAsleep
    glow.material.opacity = eased * 0.3
    glow.rotation.y = -heading * RADIANS
    this.cut(glow, this.half + MARGIN * 0.5)
    other.visible = eased > 0.02 && beam !== null && !this.isPhotograph
    if (beam) {
      const at = beam.at * RADIANS
      other.position.set(Math.sin(at) * beam.far, 0, -Math.cos(at) * beam.far)
      other.material.opacity = eased * 0.42
      other.rotation.y = -beam.heading * RADIANS
      this.cut(other, beam.half)
    }
    plate.visible = eased > 0.3 && mirror !== null && !this.isPhotograph
    if (!mirror) return
    const at = (heading + mirror.at * 24) * RADIANS
    plate.position.set(Math.sin(at) * 3.6, 2.6, -Math.cos(at) * 3.6)
    plate.rotation.y = -at - mirror.at * 0.5
  }

  private cut(beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, half: number): void {
    if (this.shone.get(beam) === half) return
    this.shone.set(beam, half)
    // Light, that gets lost on its way to the hills.
    const [position, color, index]: number[][] = [[], [], []]
    for (const [ring, far, strength] of [[0, 0, 1], [1, 27, 1], [2, 46, 0]]) {
      for (let i = 0; i <= 24; i++) {
        const angle = lerp(-half, half, i / 24) * RADIANS
        position.push(Math.sin(angle) * far, -0.01, -Math.cos(angle) * far)
        color.push(1, 1, 1, strength)
        const a = ring * 25 + i
        if (ring && i) index.push(a - 26, a - 1, a - 25, a - 25, a - 1, a)
      }
    }
    beam.geometry.dispose()
    beam.geometry = withAttributes({ position: [position, 3], color: [color, 4] }, index)
  }

  /** The direction of a point of the picture, for whoever is down there. */
  pointedAt(x: number, y: number): number {
    const size = this.renderer.getSize(new THREE.Vector2())
    const { camera } = this
    camera.updateMatrixWorld()
    const ray = new THREE.Vector3((x / size.x) * 2 - 1, 1 - (y / size.y) * 2, 0.5).unproject(camera).sub(camera.position)
    const reach = ray.y < -1e-3 ? -camera.position.y / ray.y : 1000
    return Math.atan2(camera.position.x + ray.x * reach, -(camera.position.z + ray.z * reach)) / RADIANS
  }

  /** The picture as it is now, in another size. */
  photograph(target: CanvasRenderingContext2D, box: Box, free: Margins, shop: Workshop, heading: number): void {
    const { renderer, camera, lift, margins, azimuth, taken } = this
    const size = renderer.getSize(new THREE.Vector2())
    const ratio = renderer.getPixelRatio()
    this.resize(box.width, box.height, 1.5)
    Object.assign(this, { lift: 1, margins: free, azimuth: heading, taken: null, isPhotograph: true })
    this.render(shop, heading, 0)
    target.drawImage(renderer.domElement, box.x, box.y, box.width, box.height)
    Object.assign(this, { lift, margins, azimuth, taken, isPhotograph: false })
    this.resize(size.x, size.y, ratio)
    camera.updateProjectionMatrix()
  }
}
