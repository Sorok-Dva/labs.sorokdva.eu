import * as THREE from "three"
import { CABINET_SIZE, createCabinet, type Drawer } from "../../../hub/cabinet.ts"
import { EXPERIENCES } from "../../../hub/catalog.ts"
import { createSpace } from "../../../hub/space.ts"
import { formatNumber, lang, t } from "../../../shared/i18n.ts"
import { clamp, smoothstep } from "../../../shared/math.ts"
import type { Quality } from "../world/things/thing.ts"

/** The drawer all of this comes from. */
const OWN = "ecran-moteur"
/** The front page, as its own script lights it and frames it. */
const [FOV, HOME_YAW, EXPOSURE] = [30, -0.36, 1.12]
const [SPACE, STARLIGHT, DUST, SUN] = ["#04060d", "#f3f1e9", "#97a0b5", "#ffc978"]
const [DISPLAY, BODY, MONO] = ["'Space Grotesk Variable', system-ui, sans-serif", "'Inter Tight Variable', system-ui, sans-serif", "'Space Mono', ui-monospace, monospace"]
/** Wider than this, the furniture stands beside the text rather than above it. */
const BESIDE = 960

/** What the page is doing. */
export interface Showing {
  /** From 0 to 1: the page comes on. */
  light: number
  /** From 0 to 1: from the device in the street to the whole of the visitor's own screen. */
  dive: number
  /** Seconds since the film is over: the words of the page give way to the last ones. */
  rested: number
  time: number
  dt: number
  isQuiet: boolean
}

function createEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene()
  const box = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: "#0a0f1d", side: THREE.BackSide }))
  scene.add(box)
  const panels: [color: string, power: number, at: [number, number, number], size: [number, number]][] = [
    ["#ffc37a", 9, [-7, 3, 5], [5, 7]],
    ["#7cc4ff", 3.2, [8, 1, 3], [2, 9]],
    ["#fff0d8", 1.5, [0, 9, 3], [8, 2]],
    ["#ff8a4c", 3, [3, -2, -9], [9, 5]],
  ]
  for (const [color, power, at, size] of panels) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }))
    panel.position.set(...at)
    panel.lookAt(0, 0, 0)
    scene.add(panel)
  }
  const maker = new THREE.PMREMGenerator(renderer)
  const { texture } = maker.fromScene(scene, 0.03)
  maker.dispose()
  return texture
}

const wrap = (surface: CanvasRenderingContext2D, text: string, wide: number): string[] =>
  text.split(" ").reduce<string[]>((lines, word) => {
    const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word
    if (lines.length && surface.measureText(longer).width <= wide) lines[lines.length - 1] = longer
    else lines.push(word)
    return lines
  }, [])

/**
 * The front page on a screen of some shape: its words, drawn once, and a living picture of the cabinet.
 * Sizes are those of the style sheet, in pixels of a page.
 */
class Page {
  /** Size of the page itself. `spare` is what goes over the edges of the visitor's screen, on each side. */
  width = 1
  height = 1
  private spare = { x: 0, y: 0 }
  readonly target: THREE.WebGLRenderTarget
  readonly words: THREE.CanvasTexture
  /** Where the furniture is, in shares of the page, from the bottom left. */
  readonly place = new THREE.Vector4(0, 0, 1, 1)
  /** Under this line the words can be scrolled, and by how much they have to be for the right one to be seen. */
  fold = 0
  scroll = 0
  spill = 0
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 120)

  constructor(samples: number) {
    // Encoded as it would be on a page: nothing has to be done to it afterwards.
    this.target = Object.assign(new THREE.WebGLRenderTarget(1, 1, { samples, colorSpace: THREE.SRGBColorSpace, internalFormat: "RGBA8", generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }), { isXRRenderTarget: true })
    this.words = new THREE.CanvasTexture(document.createElement("canvas"))
    this.words.anisotropy = 8
    this.words.premultiplyAlpha = true
  }

  get isBeside(): boolean {
    return this.width - this.spare.x * 2 > BESIDE
  }

  lay(width: number, height: number, spare: { x: number; y: number }, ratio: number, inside: number, longest: number): void {
    Object.assign(this, { width, height, spare })
    const { camera, place } = this
    const high = this.isBeside ? height : Math.round((height - spare.y * 2) * 0.62) + spare.y
    this.fold = this.isBeside ? height * 2 : high + 8
    place.set(0, 1 - high / height, 1, high / height)
    const scale = Math.min(ratio, longest / Math.max(width, high))
    this.target.setSize(Math.round(width * scale), Math.round(high * scale))
    camera.aspect = width / high
    const visible = 2 * Math.tan((FOV * Math.PI) / 360)
    camera.position.set(0, 1.35, Math.max(CABINET_SIZE.height / (visible * 0.8), (CABINET_SIZE.width + 0.8) / (visible * camera.aspect * (this.isBeside ? 0.5 : 0.86))))
    camera.lookAt(0, 0, 0)
    if (this.isBeside) camera.setViewOffset(width, high, -width * 0.2, 0, width, high)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.write(ratio, inside)
  }

  /** Everything there is to read, for as many people as there are in the drawer. */
  write(ratio: number, inside: number): void {
    const { width, height, spare, words, isBeside } = this
    const image = words.image as HTMLCanvasElement
    const surface = image.getContext("2d")!
    const [w, h] = [width - spare.x * 2, height - spare.y * 2]
    const isLow = isBeside && h <= 704
    const hasLines = !isBeside || h > 992
    const margin = spare.x + clamp(w * 0.05, 20, 72)
    const wide = isBeside ? Math.min(672, w * 0.45) : w - (margin - spare.x) * 2
    const type = {
      title: isLow ? 36.8 : isBeside ? clamp(w * 0.039, 38.4, 59.2) : clamp(w * 0.09, 33.6, 51.2),
      name: isBeside ? (isLow ? 17.92 : w <= 1200 ? 17.28 : 19.52) : 21.12,
      gap: isBeside && w <= 1200 ? 8 : 14.4,
      pad: !isBeside ? 12.8 : isLow ? 4.48 : h <= 992 ? 6.72 : 8.8,
    }
    const measure = (font: string) => (surface.font = font)
    const [titleFont, nameFont, insideFont, lineFont] = [`300 ${type.title}px ${DISPLAY}`, `300 ${type.name}px ${DISPLAY}`, `400 14.08px ${BODY}`, `400 15.2px ${BODY}`]
    measure(titleFont)
    const title = wrap(surface, t("Cabinet de curiosités numériques", "Cabinet of digital curiosities"), isBeside ? Math.min(wide, surface.measureText("0").width * 15) : wide)
    measure(`400 17.28px ${BODY}`)
    const lede = wrap(surface, t("Des expériences à ouvrir dans le navigateur. Tirez un tiroir, certains contiennent quelque chose.", "Things to open right here in the browser. Pull a drawer: some of them contain something."), Math.min(wide, w <= 1200 ? 384 : 480))
    const people = t(`${formatNumber(inside)} à l’intérieur`, `${formatNumber(inside)} inside`)
    const items = EXPERIENCES.map(({ id, title: name, line, color, isNew }) => ({ id, name, line, color, note: id === OWN ? people : isNew ? t("nouveau", "new") : "" }))
    const columns = isBeside ? 2 : 1
    const across = Array.from({ length: columns }, (_, column) => Math.max(...items.filter((_, i) => i % columns === column).map(({ name, note }) => 16 + type.gap + (measure(nameFont), surface.measureText(name).width) + (note ? 11 + (measure(insideFont), surface.measureText(note).width) : 0))))
    const own = items.find(({ id }) => id === OWN)!
    const lineHigh = (text: string, room: number) => (measure(lineFont), wrap(surface, text, room).length * 21.28)
    // Without enough room next to the name, what is said of the drawer goes under it.
    const isTight = ({ name, note }: { name: string; note: string }) => !isBeside && !!note && 27 + type.gap + (measure(nameFont), surface.measureText(name).width) + (measure(insideFont), surface.measureText(note).width) > wide
    const rowHigh = (row: number) => type.pad * 2 + type.name * 1.12 * (isTight(items[row * columns]) ? 2 : 1) + (hasLines ? Math.max(...items.slice(row * columns, (row + 1) * columns).map(({ line }, i) => lineHigh(line, (isBeside ? across[i] : wide) - 16 - type.gap))) : 0)
    const rows = Array.from({ length: Math.ceil(items.length / columns) }, (_, row) => rowHigh(row))
    const list = rows.reduce((sum, high) => sum + high, 0) + (isBeside && !hasLines ? 57.6 : 0) + 56
    const above = type.title * 1.02 * title.length + 17.6 + lede.length * 26.78 + clamp(h * 0.04, 20, 40)
    const top = isBeside ? spare.y + Math.max(76, 76 + (h - 76 - 40 - above - list) / 2) : this.fold - 8 + 24
    this.spill = isBeside ? 0 : Math.max(0, top + above + list + 40 - height)

    image.width = Math.round(width * ratio)
    image.height = Math.round((height + this.spill) * ratio)
    surface.setTransform(ratio, 0, 0, ratio, 0, 0)
    surface.textBaseline = "middle"
    const put = (text: string, font: string, color: string, x: number, y: number, align: CanvasTextAlign = "left") => {
      surface.font = font
      surface.fillStyle = color
      surface.textAlign = align
      surface.fillText(text, x, y)
      return surface.measureText(text).width
    }
    const bar = spare.y + 30
    put("Sorok-Dva", `400 14.72px ${BODY}`, STARLIGHT, margin + put("[42]", `700 12.8px ${MONO}`, SUN, margin, bar) + 11.2, bar)
    const right = width - margin
    const other = lang === "fr" ? ["FR", "EN"] : ["EN", "FR"]
    // The language in use is the one that is lit, whichever side it is on.
    put("EN", `${other[0] === "EN" ? 700 : 400} 12px ${MONO}`, other[0] === "EN" ? SUN : STARLIGHT, right - 5, bar, "right")
    put("FR", `${other[0] === "FR" ? 700 : 400} 12px ${MONO}`, other[0] === "FR" ? SUN : STARLIGHT, right - 37, bar, "right")
    put(t("Activer le son", "Turn sound on"), `400 14.72px ${BODY}`, STARLIGHT, right - 78, bar, "right")

    let y = top
    surface.letterSpacing = `${-0.015 * type.title}px`
    for (const line of title) put(line, titleFont, STARLIGHT, margin, (y += type.title * 1.02) - type.title * 0.51)
    surface.letterSpacing = "0px"
    y += 17.6
    for (const line of lede) put(line, `400 17.28px ${BODY}`, DUST, margin, (y += 26.78) - 13.39)
    y += clamp(h * 0.04, 20, 40)
    rows.forEach((high, row) => {
      items.slice(row * columns, (row + 1) * columns).forEach((item, column) => {
        const { id, name, line, color, note } = item
        const under = isTight(item) ? type.name * 1.12 : 0
        const x = margin + (column ? across[0] + (w <= 1200 ? 16 : 25.6) : 0)
        const middle = y + type.pad + type.name * 0.56
        surface.fillStyle = color
        surface.beginPath()
        surface.arc(x + 4.4, middle + 1, id === OWN ? 6.6 : 3.1, 0, Math.PI * 2)
        surface.fill()
        const long = put(name, nameFont, id === OWN ? color : STARLIGHT, x + 16 + type.gap, middle)
        if (note) put(note, insideFont, color, x + 16 + type.gap + (under ? 0 : long + 11), middle + 1.5 + under)
        if (hasLines) (measure(lineFont), wrap(surface, line, (isBeside ? across[column] : wide) - 16 - type.gap)).forEach((part, i) => put(part, lineFont, DUST, x + 16 + type.gap, y + type.pad + type.name * 1.12 + under + 10.64 + i * 21.28))
        // On a phone the page is scrolled down to it.
        if (id === OWN && !isBeside) this.scroll = clamp(middle - (this.fold + (height - this.fold) * 0.42), 0, this.spill)
      })
      y += high
    })
    if (isBeside && !hasLines) {
      const long = put(`${own.line} `, `400 16.32px ${BODY}`, DUST, margin, y + 40)
      const enter = put(t("Entrer", "Go in"), `400 16.32px ${BODY}`, STARLIGHT, margin + long, y + 40)
      surface.fillRect(margin + long, y + 51, enter, 1)
      y += 57.6
    }
    const others = put(t("Ce que font les autres", "What the others do"), `400 15.2px ${BODY}`, SUN, margin, y + 34)
    surface.fillRect(margin, y + 45, others, 1)
    words.dispose()
    words.needsUpdate = true
  }

  dispose(): void {
    this.target.dispose()
    this.words.dispose()
  }
}

/** Colours are those of a page: they are written as they are, after the film has been developed. */
const PAGE_VERTEX = "uniform float isWhole; uniform vec2 cover; varying vec2 vUv; void main() { vUv = uv; gl_Position = isWhole > 0.5 ? vec4(position.xy * 2.0 * cover, 0.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"
const PAGE_FRAGMENT = /* glsl */ `
uniform sampler2D scene; uniform sampler2D words; uniform vec4 place; uniform vec2 size; uniform float light; uniform float spoken; uniform float fold; uniform float scroll; uniform float spill; uniform float lower; uniform float corner; uniform float share; uniform float notch; uniform float dim; varying vec2 vUv;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec3 color = vec3(${[4, 6, 13].map((level) => (level / 255).toFixed(5)).join(", ")}); vec2 at = (vUv - place.xy + vec2(0.0, lower)) / place.zw;
  // Its lower edge melts into the page when there are words under it.
  if (at.y < 1.0 && at.y > 0.0) color = mix(color, texture2D(scene, at).rgb, (place.w < 0.99 ? smoothstep(0.0, 0.12, at.y) : 1.0) * mix(1.0, smoothstep(1.0, 0.86, at.y), min(1.0, lower * 9.0)));
  float down = (1.0 - vUv.y) * size.y; float isUnder = step(fold, down); float line = (down + scroll * isUnder) / (size.y + spill);
  vec4 word = texture2D(words, vec2(vUv.x, 1.0 - line)) * spoken * mix(1.0, smoothstep(fold, fold + 22.0, down), isUnder); color = (color * (1.0 - word.a) + word.rgb) * dim;
  vec2 p = (vUv - 0.5) * size; float edge = box(p, size * 0.5, corner); float soft = max(fwidth(edge), 1e-4); float alpha = corner > 0.0 ? smoothstep(soft * 0.5, -soft * 0.5, edge) : 1.0;
  if (notch > 0.0) alpha *= mix(1.0, smoothstep(-soft * 0.5, soft * 0.5, box(p - vec2(0.0, size.y * 0.4647), size.x * vec2(0.1266, 0.0352), size.x * 0.0352)), notch);
  gl_FragColor = vec4(color * light, alpha * share * smoothstep(0.0, 0.12, light));
}`

/** The front page of the Labs, alive, on the last screen of the film. */
export class Lab {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly rig = new THREE.Group()
  private readonly space = createSpace()
  private readonly drawer: Drawer
  /** As it is on the device, then as it is on the visitor's screen when that one has another shape. */
  private readonly pages: readonly [Page, Page]
  private hasTwo = false
  private inside = 1
  private readonly longest: number
  private viewport = { width: 1, height: 1, ratio: 1 }
  /** Width over height of the page of the device, then whether it has a notch. */
  private aspect = 1
  private hasNotch = false
  private round = 0
  private turn = 0
  private scroll = 0
  private since = 0
  private readonly stage = new THREE.Scene()
  private readonly sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>

  private constructor(renderer: THREE.WebGLRenderer, { detail }: Quality) {
    this.renderer = renderer
    this.longest = detail < 1 ? 1300 : 2200
    this.pages = [new Page(detail < 1 ? 2 : 4), new Page(detail < 1 ? 2 : 4)]
    const { root, drawers } = createCabinet()
    this.drawer = drawers.find(({ spec }) => spec.experience?.id === OWN)!
    this.rig.add(root)
    this.scene.background = new THREE.Color(SPACE)
    this.scene.environment = createEnvironment(renderer)
    this.scene.environmentIntensity = 0.55
    const key = new THREE.DirectionalLight("#ffdcb0", 3.6)
    key.position.set(-5.5, 5, 8)
    key.castShadow = true
    key.shadow.mapSize.setScalar(detail < 1 ? 1024 : 2048)
    Object.assign(key.shadow.camera, { left: -3.6, bottom: -3.6, right: 3.6, top: 3.6, far: 22 })
    key.shadow.bias = -0.0006
    key.shadow.normalBias = 0.02
    const rim = new THREE.DirectionalLight("#ff9d52", 1.5)
    rim.position.set(5, 2.5, -6)
    const fill = new THREE.DirectionalLight("#7cc4ff", 0.7)
    fill.position.set(7, -1.5, 5)
    this.scene.add(this.space.group, this.rig, key, rim, fill)
    const uniforms = Object.fromEntries(["light", "spoken", "fold", "scroll", "spill", "lower", "corner", "share", "notch", "dim", "isWhole"].map((name) => [name, { value: 0 }]))
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { ...uniforms, scene: { value: null }, words: { value: null }, place: { value: null }, size: { value: new THREE.Vector2(1, 1) }, cover: { value: new THREE.Vector2(1, 1) } }, vertexShader: PAGE_VERTEX, fragmentShader: PAGE_FRAGMENT, transparent: true, depthTest: false, depthWrite: false }))
    this.sheet.frustumCulled = false
    this.sheet.matrixAutoUpdate = this.sheet.matrixWorldAutoUpdate = false
    this.stage.add(this.sheet)
  }

  /** Made, then drawn once out of sight, a little at a time. */
  static async open(renderer: THREE.WebGLRenderer, quality: Quality, viewport: { width: number; height: number; ratio: number }, breathe: () => Promise<void>): Promise<Lab> {
    await Promise.all([`300 40px ${DISPLAY}`, `400 16px ${BODY}`, `400 12px ${MONO}`, `700 12px ${MONO}`].map((font) => document.fonts.load(font).catch(() => [])))
    const lab = new Lab(renderer, quality)
    await breathe()
    lab.setSize(viewport.width, viewport.height, viewport.ratio)
    await breathe()
    const [page] = lab.pages
    lab.drawer.open = lab.drawer.target = 1
    lab.drawer.update(0, 0)
    const ready = lab.asOnPage(page.target, () => renderer.compileAsync(lab.scene, page.camera))
    await ready
    const maps = new Set<THREE.Texture>()
    lab.scene.traverse((part) => {
      if (part instanceof THREE.Mesh) for (const value of Object.values(part.material)) if (value instanceof THREE.Texture) maps.add(value)
    })
    for (const map of maps) {
      renderer.initTexture(map)
      await breathe()
    }
    const parts = [...lab.rig.children[0].children]
    for (const part of parts) part.visible = false
    for (let i = 0; i < parts.length; i += 6) {
      for (const part of parts.slice(i, i + 6)) part.visible = true
      lab.take(page)
      await breathe()
    }
    renderer.initTexture(page.words)
    lab.drawer.open = lab.drawer.target = 0
    return lab
  }

  /** What the page sheds on the street. */
  get glow(): { map: THREE.Texture; place: THREE.Vector4 } {
    const [{ target, place }] = this.pages
    return { map: target.texture, place }
  }

  setSize(width: number, height: number, ratio: number): void {
    this.viewport = { width, height, ratio }
    this.lay()
  }

  /** The device it is shown on: its width over its height, and how round its corners are, in shares of its width. */
  fit(aspect: number, round: number, hasNotch: boolean): void {
    Object.assign(this, { round, hasNotch })
    if (Math.abs(aspect - this.aspect) < 1e-3) return
    this.aspect = aspect
    this.lay()
  }

  /** How many are in the drawer right now. The one who is watching is one of them. */
  count(inside: number): void {
    if (inside === this.inside) return
    this.inside = inside
    this.lay()
  }

  private lay(): void {
    const { aspect, inside, longest, pages: [own, other], viewport: { width, height, ratio } } = this
    const seen = width / height
    this.hasTwo = Math.abs(Math.log(aspect / seen)) > 0.24
    if (this.hasTwo) {
      // The size a page would have on such a device.
      const wide = aspect > 1 ? 1440 : aspect > 0.6 ? 820 : 390
      own.lay(wide, wide / aspect, { x: 0, y: 0 }, Math.min(2, (height * ratio) / (wide / aspect)), inside, longest)
      other.lay(width, height, { x: 0, y: 0 }, ratio, inside, longest)
      return
    }
    // Large enough for its edges to be out of sight at the end.
    const [wide, high] = aspect > seen ? [height * aspect, height] : [width, width / aspect]
    own.lay(wide, high, { x: (wide - width) / 2, y: (high - height) / 2 }, ratio, inside, longest)
  }

  /** Does something as the front page would, into a picture. */
  private asOnPage<T>(target: THREE.WebGLRenderTarget, work: () => T): T {
    const { renderer } = this
    const before = { mapping: renderer.toneMapping, exposure: renderer.toneMappingExposure, hasShadows: renderer.shadowMap.enabled }
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = EXPOSURE
    renderer.shadowMap.enabled = true
    renderer.setRenderTarget(target)
    const result = work()
    renderer.setRenderTarget(null)
    renderer.toneMapping = before.mapping
    renderer.toneMappingExposure = before.exposure
    renderer.shadowMap.enabled = before.hasShadows
    return result
  }

  private take(page: Page): void {
    this.asOnPage(page.target, () => this.renderer.render(this.scene, page.camera))
  }

  update({ light, dive, rested, time: now, dt, isQuiet }: Showing): void {
    // A page starts from the beginning when it is opened.
    const time = now - this.since
    const { drawer, rig, space, pages: [own, other] } = this
    if (light < 0.01) {
      drawer.open = drawer.target = drawer.velocity = this.scroll = 0
      this.since = now
      return
    }
    const still = isQuiet ? 0 : 1
    rig.position.y = Math.sin(time * 0.55) * 0.055 * still
    rig.rotation.set(Math.sin(time * 0.37) * 0.012 * still, HOME_YAW, Math.sin(time * 0.43) * 0.014 * still)
    space.update(time * still)
    // It opens by itself, once somebody is near enough.
    drawer.target = isQuiet || dive > 0.35 ? 1 : 0
    drawer.stiffness = 22
    if (isQuiet) drawer.open = 1
    drawer.update(Math.min(dt, 0.05), time)
    this.scroll = isQuiet ? 1 : smoothstep(0.02, 0.62, dive)
    const uniforms = this.sheet.material.uniforms
    uniforms.light.value = light
    uniforms.spoken.value = 1 - smoothstep(0, 0.9, rested)
    uniforms.dim.value = 1 - 0.12 * smoothstep(0, 0.9, rested)
    uniforms.lower.value = smoothstep(0.1, 2.2, rested)
    // Far away it is a few pixels: every other picture is enough.
    const isDue = dive > 0.25 || this.turn++ % 2 === 0
    if (isDue && (dive < 1 || !this.hasTwo)) this.take(own)
    if (this.hasTwo && dive > 0.7) this.take(other)
  }

  /** On the device, in the street. */
  drawOn(page: THREE.Object3D, width: number, height: number, camera: THREE.Camera, dive: number): void {
    const { sheet, pages: [own, other], hasTwo, round, hasNotch } = this
    const near = smoothstep(0.75, 1, dive)
    sheet.matrixWorld.copy(page.matrixWorld).scale(new THREE.Vector3(width, height, 1))
    this.draw(own, camera, { isWhole: 0, share: 1, corner: own.width * round * (1 - near), notch: hasNotch ? 1 - near : 0 })
    // The page finds its own size again when it gets to a screen of another shape.
    if (hasTwo && dive > 0.72) this.draw(other, camera, { isWhole: 1, share: smoothstep(0.72, 0.98, dive), corner: 0, notch: 0 })
  }

  /** All over the visitor's screen: there is no street any more. */
  drawWhole(camera: THREE.Camera): void {
    const { hasTwo, pages: [own, other], viewport: { width, height } } = this
    // What goes over the edges is the same as on the device.
    if (!hasTwo) this.sheet.material.uniforms.cover.value.set(own.width / width, own.height / height)
    this.draw(hasTwo ? other : own, camera, { isWhole: 1, share: 1, corner: 0, notch: 0 })
    this.sheet.material.uniforms.cover.value.set(1, 1)
  }

  private draw(page: Page, camera: THREE.Camera, look: Record<"isWhole" | "share" | "corner" | "notch", number>): void {
    const { renderer, sheet, stage } = this
    const { uniforms } = sheet.material
    for (const [name, value] of Object.entries(look)) uniforms[name].value = value
    uniforms.scene.value = page.target.texture
    uniforms.words.value = page.words
    uniforms.place.value = page.place
    uniforms.size.value.set(page.width, page.height)
    uniforms.fold.value = page.fold
    uniforms.spill.value = page.spill
    uniforms.scroll.value = page.scroll * this.scroll
    const lowered = uniforms.lower.value
    uniforms.lower.value = page.isBeside ? 0 : lowered * 0.17
    renderer.autoClear = false
    renderer.setRenderTarget(null)
    renderer.render(stage, camera)
    renderer.autoClear = true
    uniforms.lower.value = lowered
  }
}
