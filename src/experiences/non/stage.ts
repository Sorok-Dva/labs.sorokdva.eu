import * as THREE from "three"
import { damping } from "../../shared/math.ts"
import { press } from "./ink.ts"

/** Somewhere to be: a scene, an eye, and what happens there as time goes by. */
export interface Place {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  update(dt: number, time: number): void
  /** Moves back or closer so that everything fits, whatever the shape of the screen. */
  frame?(aspect: number): void
}

/** Without movement, the picture is a series of photographs. */
const EXPOSURE = 1.5
const FADE = 0.7

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly canvas: HTMLCanvasElement
  /** Holds the previous photograph while it fades. */
  private readonly album: HTMLCanvasElement
  private readonly plate = document.createElement("canvas")
  place: Place | null = null
  /** Nothing moves by itself: the picture only changes from one photograph to the next. */
  isStill = false
  private sinceShot = Infinity
  private time = 0
  /** How far colour has spread, from 0 to 1. */
  hue = 0
  hueGoal = 0
  lamp = 0
  lampGoal = 0

  constructor(canvas: HTMLCanvasElement, album: HTMLCanvasElement) {
    this.canvas = canvas
    this.album = album
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.autoClear = false
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas
    if (!width || !height) return
    const ratio = Math.min(2, devicePixelRatio || 1)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    press.uGrain.value = Math.max(1, ratio * 0.9)
    for (const canvas of [this.album, this.plate]) Object.assign(canvas, { width: this.canvas.width, height: this.canvas.height })
    this.fit()
    this.sinceShot = Infinity
  }

  private fit(): void {
    if (!this.place) return
    const aspect = this.canvas.clientWidth / this.canvas.clientHeight
    this.place.camera.aspect = aspect
    this.place.frame?.(aspect)
    this.place.camera.updateProjectionMatrix()
  }

  /** Every shader is ready before the place is shown. */
  async prepare(place: Place): Promise<void> {
    place.camera.updateMatrixWorld()
    await this.renderer.compileAsync(place.scene, place.camera)
  }

  /** Draws everything once where nobody looks, so that nothing is discovered in the middle of a gesture. */
  warm(place: Place): void {
    const target = new THREE.WebGLRenderTarget(8, 8)
    this.renderer.setRenderTarget(target)
    this.renderer.render(place.scene, place.camera)
    this.renderer.setRenderTarget(null)
    target.dispose()
  }

  show(place: Place | null): void {
    this.place = place
    this.fit()
    this.refresh()
  }

  /** Everything fades, until there is only the page left. */
  async empty(): Promise<void> {
    const canvases = [this.canvas, this.album]
    const fades = canvases.map((canvas) => canvas.animate({ opacity: 0 }, { duration: 900, fill: "forwards" }))
    await Promise.all(fades.map((fade) => fade.finished))
    this.place = null
    this.renderer.clear()
    for (const picture of [this.album, this.plate]) picture.getContext("2d")!.clearRect(0, 0, picture.width, picture.height)
    for (const fade of fades) fade.cancel()
  }

  /** Takes a new photograph right away. */
  refresh(): void {
    this.sinceShot = Infinity
  }

  update(dt: number): void {
    this.time += dt
    const rate = this.isStill ? 60 : 1.6
    this.lamp += (this.lampGoal - this.lamp) * damping(rate * 1.6, dt)
    this.hue += (this.hueGoal - this.hue) * damping(rate * 0.8, dt)
    const { width, height } = this.canvas
    press.uLamp.value = this.lamp
    const reach = Math.hypot(width, height) * 0.75
    press.uHue.value.set(width / 2, height / 2, this.hue * reach * 1.35, reach * 0.3)
    if (!this.place) return
    this.place.update(dt, this.time)
    if (!this.isStill) {
      this.draw(this.place)
      if (this.album.style.opacity !== "0") this.album.style.opacity = "0"
      return
    }
    this.sinceShot += dt
    if (this.sinceShot > EXPOSURE) {
      this.album.getContext("2d")!.drawImage(this.plate, 0, 0)
      this.draw(this.place)
      this.plate.getContext("2d")!.drawImage(this.canvas, 0, 0)
      this.sinceShot = 0
    }
    this.album.style.opacity = String(Math.max(0, 1 - this.sinceShot / FADE))
  }

  /** One object alone, cut out, to be carried around in front of everything. */
  cutOut(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number): HTMLCanvasElement {
    const target = new THREE.WebGLRenderTarget(width, height, { samples: 4 })
    const { renderer } = this
    const before = { hue: press.uHue.value.clone(), lamp: press.uLamp.value }
    press.uHue.value.set(0, 0, 1e6, 1)
    press.uLamp.value = 1
    renderer.setRenderTarget(target)
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    renderer.render(scene, camera)
    const pixels = new Uint8ClampedArray(width * height * 4)
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
    renderer.setRenderTarget(null)
    target.dispose()
    press.uHue.value.copy(before.hue)
    press.uLamp.value = before.lamp
    const canvas = Object.assign(document.createElement("canvas"), { width, height })
    const upright = new ImageData(width, height)
    for (let row = 0; row < height; row++) upright.data.set(pixels.subarray(row * width * 4, (row + 1) * width * 4), (height - 1 - row) * width * 4)
    canvas.getContext("2d")!.putImageData(upright, 0, 0)
    return canvas
  }

  private draw(place: Place): void {
    this.renderer.clear()
    this.renderer.render(place.scene, place.camera)
  }

  /** The same instant at another size, for pictures that leave. */
  photograph(width: number, height: number): HTMLCanvasElement {
    const picture = Object.assign(document.createElement("canvas"), { width, height })
    if (!this.place) return picture
    const { camera } = this.place
    const before = { aspect: camera.aspect, hue: press.uHue.value.clone(), grain: press.uGrain.value, ratio: this.renderer.getPixelRatio(), width: this.canvas.clientWidth, height: this.canvas.clientHeight }
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(width, height, false)
    camera.aspect = width / height
    this.place.frame?.(camera.aspect)
    camera.updateProjectionMatrix()
    press.uHue.value.set(width / 2, height / 2, this.hue > 0.5 ? 1e6 : 0, 1)
    press.uGrain.value = Math.max(1, width / 700)
    this.draw(this.place)
    picture.getContext("2d")!.drawImage(this.canvas, 0, 0)
    this.renderer.setPixelRatio(before.ratio)
    this.renderer.setSize(before.width, before.height, false)
    press.uGrain.value = before.grain
    press.uHue.value.copy(before.hue)
    this.fit()
    this.draw(this.place)
    this.sinceShot = Infinity
    return picture
  }
}
