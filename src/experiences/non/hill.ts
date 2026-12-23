import * as THREE from "three"
import { clamp, damping, lerp, smoothstep } from "../../shared/math.ts"
import { createRandom } from "../../shared/random.ts"
import { INK_GLSL, ink, press, Sky } from "./ink.ts"
import type { Place } from "./stage.ts"

/** Radius of the stone, in decimetres. */
export const STONE = 2.4
/** Where the slope begins, where it ends, and how high that is. */
export const FOOT = 5
export const TOP = 62
const HEIGHT = 27

interface Hour {
  low: string
  mid: string
  top: string
  shade: string
  glow: string
  haze: string
  snow: string
  stone: string
  sun: number
  sky: number
  stars: number
  halo: number
}

const HOURS = {
  night: { low: "#3b4a94", mid: "#232c6b", top: "#0f1440", shade: "#0c0f33", glow: "#dfe6ff", haze: "#2d3878", snow: "#7f8bd0", stone: "#59609f", sun: 1.7, sky: 0.75, stars: 1, halo: 0 },
  dark: { low: "#0a0c26", mid: "#080a20", top: "#060718", shade: "#05061a", glow: "#8c95d6", haze: "#090b22", snow: "#12163c", stone: "#0e1130", sun: 0.25, sky: 0.3, stars: 0.12, halo: 0 },
  dawn: { low: "#ffc48f", mid: "#f39aa0", top: "#7c86cf", shade: "#5a4a9a", glow: "#fff3dc", haze: "#f2b2a0", snow: "#e9dcec", stone: "#a58fb8", sun: 2.9, sky: 0.95, stars: 0, halo: 0.55 },
} satisfies Record<string, Hour>
export type HourName = keyof typeof HOURS
const INKS = ["low", "mid", "top", "shade", "glow", "haze", "snow", "stone"] as const
const LIGHTS = ["sun", "sky", "stars", "halo"] as const

/** Height of the ridge along the way. */
export function slope(x: number): number {
  const u = clamp((x - FOOT) / (TOP - FOOT), 0, 1)
  // Gentle at first, steep in the middle, and steeper just before the end.
  return HEIGHT * (u * u * (3 - 2 * u) * 0.72 + u ** 3 * 0.28) - Math.max(0, x - TOP) ** 2 * 0.045
}

function rough(x: number, z: number): number {
  return Math.sin(x * 0.21 + z * 0.13) * 0.35 + Math.sin(x * 0.09 - z * 0.27 + 2) * 0.4 + Math.sin(x * 0.53 + z * 0.44) * 0.09
}

export function snowAt(x: number, z: number): number {
  const isFar = smoothstep(9, 34, -z)
  // The way itself is trodden flat; behind the ridge, everything goes down to the valley.
  const away = smoothstep(3.5, 12, Math.abs(z + 1))
  return slope(x) * (1 - isFar * 0.75) + rough(x, z) * away - isFar * 14 - Math.max(0, z - 4) * 0.12
}

/** Wraps small words around the stone, line after line. */
function engrave(words: readonly string[]): THREE.CanvasTexture {
  const canvas = Object.assign(document.createElement("canvas"), { width: 2048, height: 1024 })
  const context = canvas.getContext("2d")!
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = "#3a3f7c"
  const random = createRandom(1942)
  let next = 0
  for (let line = 0; line < 13; line++) {
    const y = 90 + line * 71
    // Letters shrink with the circles near the poles: they are written wider there.
    const spread = 1 / Math.max(0.3, Math.sin((y / canvas.height) * Math.PI))
    context.save()
    context.scale(spread, 1)
    context.font = `500 ${44 + (line % 3) * 9}px Anybody, sans-serif`
    let x = -random() * 200
    while (x < canvas.width / spread) {
      const word = words[next++ % words.length]
      context.globalAlpha = 0.5 + random() * 0.5
      context.fillText(word, x, y)
      x += context.measureText(word).width + 46 + random() * 34
    }
    context.restore()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 8
  texture.wrapS = THREE.RepeatWrapping
  return texture
}

/** A small thing worth a yes, down in the valley. */
export interface Lantern {
  at: THREE.Vector3
  /** 0 out, 1 lit. */
  light: number
  goal: number
}

export class Hill implements Place {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.5, 1200)
  readonly stone: THREE.Mesh
  readonly lanterns: Lantern[] = []
  /** Where the stone is along the way. */
  stoneX = FOOT
  /** What the eye follows: a point of the way, and how far from it it stands. */
  eyeX = 0
  eyeGoal = 0
  back = 18.5
  backGoal = 18.5
  /** Looks up at the sky (1), or down at the valley (-1). */
  tilt = 0
  tiltGoal = 0
  /** Raises the eye without changing what it looks at. */
  lift = 0
  liftGoal = 0
  /** Flakes per second gone by: 1 falls, 0 hangs in the air. */
  fall = 1
  snowing = 0
  snowingGoal = 0
  isStill = false
  pointerX = 0
  /** Nobody comes closer than they were allowed to: 0 near, 1 a few steps back. */
  away = 0
  private fallen = 0
  private hour: HourName = "night"
  private from: Hour = HOURS.night
  private blend = 1
  private blendTime = 1
  /** How narrow the page is, from 0 to 1. */
  portrait = 0
  private readonly now = Object.fromEntries(INKS.map((name) => [name, new THREE.Color(HOURS.night[name])])) as Record<(typeof INKS)[number], THREE.Color>
  private readonly levels: Record<(typeof LIGHTS)[number], number> = { sun: 1, sky: 1, stars: 1, halo: 0 }
  private readonly sky = new Sky()
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1)
  private readonly ambient = new THREE.AmbientLight(0xffffff, 1)
  private readonly snowInk = ink()
  private readonly stoneInk: THREE.MeshLambertMaterial
  private readonly ridges: THREE.MeshLambertMaterial[] = []
  private readonly flakes: THREE.Points
  private readonly flakeUniforms = { uFall: { value: 0 }, uAmount: { value: 0 }, uEye: { value: new THREE.Vector3() }, uSize: { value: 4 }, uMelt: { value: new THREE.Vector4(0, 0, 0, 0) } }
  private readonly windows: THREE.InstancedMesh
  private readonly haloLights: THREE.BufferAttribute
  /** The sun comes up at the end. */
  rise = 0
  riseGoal = 0

  constructor(words: readonly string[]) {
    const { scene } = this
    const random = createRandom(1913)
    scene.add(this.sky.mesh, this.sun, this.sun.target, this.ambient)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0012
    this.sun.shadow.normalBias = 0.02

    const ground = new THREE.PlaneGeometry(260, 110, 420, 180).rotateX(-Math.PI / 2).translate(40, 0, -32)
    const points = ground.getAttribute("position")
    for (let i = 0; i < points.count; i++) points.setY(i, snowAt(points.getX(i), points.getZ(i)))
    ground.computeVertexNormals()
    const snow = new THREE.Mesh(ground, this.snowInk)
    snow.receiveShadow = true
    scene.add(snow)

    // Ranges of hills, one behind the other, down to the horizon.
    for (let r = 0; r < 4; r++) {
      const [z, height] = [-110 - r * 95, 13 + r * 13]
      const shape: number[] = []
      const index: number[] = []
      const [seed, columns] = [r * 7.3, 160]
      for (let i = 0; i <= columns; i++) {
        const x = (i / columns - 0.5) * (420 + r * 260) + 40
        const y = height * (0.45 + 0.3 * Math.sin(x * 0.021 / (1 + r * 0.35) + seed) + 0.2 * Math.sin(x * 0.053 / (1 + r * 0.3) + seed * 2) + 0.05 * Math.sin(x * 0.19 + seed))
        shape.push(x, y - 22 + r * 3, z, x, -90, z + 46)
        if (i < columns) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(shape, 3))
      geometry.setIndex(index)
      geometry.computeVertexNormals()
      const material = ink({ own: 0.22 })
      this.ridges.push(material)
      scene.add(new THREE.Mesh(geometry, material))
    }

    const ball = new THREE.SphereGeometry(STONE, 96, 64)
    const skin = ball.getAttribute("position")
    const point = new THREE.Vector3()
    for (let i = 0; i < skin.count; i++) {
      point.fromBufferAttribute(skin, i)
      const { x, y, z } = point
      point.multiplyScalar(1 + (Math.sin(x * 1.3 + 1) * Math.sin(y * 1.1 + 2) * Math.sin(z * 1.2) + Math.sin(x * 2.7 + y * 2.1) * 0.25) * 0.045)
      skin.setXYZ(i, point.x, point.y, point.z)
    }
    ball.computeVertexNormals()
    this.stoneInk = ink({ map: engrave(words) })
    // Otherwise a thread of light would slip under it.
    this.stoneInk.shadowSide = THREE.FrontSide
    this.stone = new THREE.Mesh(ball, this.stoneInk)
    this.stone.castShadow = this.stone.receiveShadow = true
    scene.add(this.stone)

    const flakes = new THREE.BufferGeometry()
    flakes.setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: 9000 * 3 }, () => random()), 3))
    const flakeInk = new THREE.ShaderMaterial({
      uniforms: { ...press, ...this.flakeUniforms },
      transparent: false,
      vertexShader: `uniform float uFall, uAmount, uSize; uniform vec3 uEye; varying float vSeen;
void main() {
  vec3 box = vec3(56.0, 34.0, 44.0);
  float who = fract(position.x * 91.7 + position.y * 13.1);
  vec3 p = position * box;
  p.y -= uFall * (2.6 + who * 1.8);
  p.x += sin(uFall * 0.7 + who * 40.0) * 0.9 + uFall * 0.5;
  p.z += cos(uFall * 0.5 + who * 31.0) * 0.7;
  vec3 corner = uEye - box * vec3(0.5, 0.45, 0.98);
  p = corner + mod(p - corner, box);
  vSeen = step(who, uAmount);
  vec4 seen = viewMatrix * vec4(p, 1.0);
  gl_PointSize = vSeen * clamp(uSize * (0.5 + who) / max(1.0, -seen.z), 1.5, uSize * 0.16);
  gl_Position = vSeen > 0.5 ? projectionMatrix * seen : vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: `uniform vec3 uGlow; varying float vSeen;
void main() { if (vSeen < 0.5 || distance(gl_PointCoord, vec2(0.5)) > 0.5) discard; float g = dot(uGlow, vec3(0.3, 0.55, 0.15)); gl_FragColor = vec4(mix(uGlow, vec3(g), 0.15), 1.0); }`,
    })
    this.flakes = new THREE.Points(flakes, flakeInk)
    this.flakes.frustumCulled = false
    scene.add(this.flakes)

    // Houses of the valley, dark until somebody thinks of them.
    const spots: [number, number, number][] = [[-31, -11.5, -92], [-17, -14, -84], [-24, -6, -112], [-5, -12.4, -96], [6, -8, -118], [14, -14.5, -88], [24, -10, -106], [33, -13, -90], [41, -6.5, -122]]
    this.windows = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 1.5, 0.4), ink({ own: 0.8 }), spots.length)
    this.windows.frustumCulled = false
    spots.forEach(([x, y, z]) => this.lanterns.push({ at: new THREE.Vector3(x, y, z), light: 0, goal: 0 }))
    const halos = new THREE.BufferGeometry()
    halos.setAttribute("position", new THREE.Float32BufferAttribute(spots.flat(), 3))
    this.haloLights = new THREE.BufferAttribute(new Float32Array(spots.length), 1)
    halos.setAttribute("light", this.haloLights)
    const halo = new THREE.Points(halos, new THREE.ShaderMaterial({
      uniforms: { ...press, uReach: { value: 1 } },
      depthWrite: false,
      vertexShader: "attribute float light; varying float vLight; uniform float uGrain; void main() { vLight = light; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); gl_PointSize = uGrain * 95.0 * light + 1.0; }",
      fragmentShader: `${INK_GLSL} varying float vLight;
void main() { float far = distance(gl_PointCoord, vec2(0.5)) * 2.0; if (vLight < 0.02 || grainAt(gl_FragCoord.xy, 9.0) > pow(max(0.0, 1.0 - far), 2.2) * vLight) discard; gl_FragColor = vec4(permit(vec3(1.0, 0.66, 0.24), vec3(1.0)), 1.0); }`,
    }))
    halo.frustumCulled = false
    scene.add(this.windows, halo)
    this.lightWindows(0)
    this.update(0)
  }

  /** From one hour to another, as slowly as asked. */
  turnTo(hour: HourName, seconds: number): void {
    this.from = { ...Object.fromEntries(INKS.map((name) => [name, `#${this.now[name].getHexString()}`])), ...this.levels } as unknown as Hour
    this.hour = hour
    this.blend = seconds ? 0 : 1
    this.blendTime = seconds || 1
  }

  readonly ground = snowAt

  /** Top of the stone, for whoever wants to sit on it. */
  readonly perch = (x: number, z: number): number => {
    const { x: sx, z: sz } = this.stone.position
    const away = Math.hypot(x - sx, z - sz)
    return away < STONE * 0.92 ? this.stone.position.y + Math.sqrt(STONE * STONE - away * away) - 0.1 : snowAt(x, z)
  }

  private lightWindows(dt: number): void {
    const [matrix, color] = [new THREE.Matrix4(), new THREE.Color()]
    this.lanterns.forEach((lantern, i) => {
      lantern.light += (lantern.goal - lantern.light) * damping(3, dt)
      const size = lantern.light > 0.01 ? 0.7 + lantern.light * 0.5 : 0
      this.windows.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(lantern.at))
      this.windows.setColorAt(i, color.set("#ffb84d"))
      this.haloLights.setX(i, lantern.light)
    })
    this.windows.instanceMatrix.needsUpdate = this.haloLights.needsUpdate = true
    if (this.windows.instanceColor) this.windows.instanceColor.needsUpdate = true
  }

  /** Rolls the stone to a point of the way. */
  roll(x: number): void {
    this.stone.rotation.z -= (x - this.stoneX) / STONE
    this.stoneX = x
    this.stone.position.set(x, slope(x) + STONE - 0.3, -3.2)
  }

  private paint(dt: number): void {
    this.blend = Math.min(1, this.blend + dt / this.blendTime)
    const to: Hour = HOURS[this.hour]
    const u = this.blend * this.blend * (3 - 2 * this.blend)
    const target = new THREE.Color()
    for (const name of INKS) this.now[name].set(this.from[name]).lerp(target.set(to[name]), u)
    for (const name of LIGHTS) this.levels[name] = lerp(this.from[name], to[name], u)
    const { uniforms } = this.sky
    uniforms.uLow.value.copy(this.now.low)
    uniforms.uMid.value.copy(this.now.mid)
    uniforms.uTop.value.copy(this.now.top)
    uniforms.uHeights.value.set(0.16, 0.42)
    uniforms.uStars.value = this.levels.stars
    uniforms.uSun.value.set(0.12, lerp(-0.09, 0.075, this.rise), -1)
    uniforms.uSunColor.value.set("#fff0c9")
    uniforms.uSunSize.value.set(this.rise > 0.001 ? 0.055 : 0, 0.6, this.levels.halo * (0.3 + this.rise * 0.7))
    press.uShade.value.copy(this.now.shade)
    press.uGlow.value.copy(this.now.glow)
    press.uHaze.value.copy(this.now.haze)
    press.uHazeRange.value.set(60, 460)
    press.uEdges.value.set(0.14, 0.62, 0.8, 1.35)
    press.uBlank.value = 0
    this.snowInk.color.copy(this.now.snow)
    this.stoneInk.color.copy(this.now.stone)
    this.ridges.forEach((ridge, i) => ridge.color.copy(this.now.snow).lerp(this.now.haze, 0.35 + i * 0.16))
    this.sun.intensity = this.levels.sun
    this.ambient.intensity = this.levels.sky
  }

  /** Where the eye rests at night: a narrow page has to lean towards the stone to see it. */
  get rest(): number {
    return this.portrait * 2.8
  }

  /** How far from the middle the stone can stand and still be in the picture. */
  get side(): number {
    return lerp(5.4, 1.6, this.portrait)
  }

  frame(aspect: number): void {
    this.portrait = smoothstep(1.2, 0.5, aspect)
    this.camera.fov = lerp(34, 46, this.portrait)
  }

  update(dt: number, time = 0): void {
    const ease = (rate: number): number => (this.isStill ? 1 : damping(rate, dt))
    this.paint(dt)
    this.rise += (this.riseGoal - this.rise) * ease(0.35)
    this.eyeX += (this.eyeGoal - this.eyeX) * ease(2.2)
    this.back += (this.backGoal - this.back) * ease(1.1)
    this.lift += (this.liftGoal - this.lift) * ease(1.1)
    this.tilt += (this.tiltGoal - this.tilt) * ease(1.1)
    this.snowing += (this.snowingGoal - this.snowing) * ease(0.5)
    // By night the light is the moon's, from the left; at dawn it comes from behind the hills.
    const { day } = this
    this.sun.target.position.set(this.eyeX, slope(this.eyeX), -2)
    this.sun.position.set(this.eyeX + lerp(-26, 13, day), slope(this.eyeX) + lerp(30, 17, day), lerp(16, -26, day))
    const { camera: shadow } = this.sun.shadow
    if (shadow.right !== 24) {
      Object.assign(shadow, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 90 })
      shadow.updateProjectionMatrix()
    }
    const { camera } = this
    const breath = this.isStill ? 0 : Math.sin(time * 0.35) * 0.12
    const distance = (this.back + this.away * 4) * (1 + this.portrait * 0.55)
    camera.position.set(this.eyeX + this.pointerX * 0.5, slope(this.eyeX) + 4.4 + this.lift + breath + Math.max(0, distance - 20) * 0.22, distance - 1.5)
    camera.lookAt(this.eyeX, slope(this.eyeX) + 3 + this.lift + this.tilt * 13 - this.portrait * 0.2, -4 - Math.abs(this.tilt) * 10)
    camera.updateMatrixWorld()
    if (!this.isStill) this.fallen += dt * this.fall
    const { flakeUniforms } = this
    flakeUniforms.uFall.value = this.fallen
    flakeUniforms.uAmount.value = this.snowing
    flakeUniforms.uEye.value.copy(camera.position)
    flakeUniforms.uSize.value = press.uGrain.value * 58
    this.flakes.visible = this.snowing > 0.01
    this.lightWindows(dt)
  }

  /** How much of the day there is, from 0 to 1. */
  get day(): number {
    return this.hour === "dawn" ? this.blend : 0
  }

  /** Direction of the light, for the coat of whoever sits there. */
  get light(): THREE.Vector3 {
    return this.sun.position.clone().sub(this.sun.target.position)
  }
}

/** A tree of answers, growing in the sky: at each question, the world went both ways. */
export interface Twig {
  from: [number, number]
  to: [number, number]
  /** The way that was taken. */
  isTaken: boolean
  depth: number
  id: string
}

export function growTree(answers: readonly { id: string; isYes: boolean }[]): Twig[] {
  const twigs: Twig[] = []
  let [x, y] = [0, 0]
  answers.forEach(({ id, isYes }, depth) => {
    const step = 1 / answers.length
    const spread = 0.24 * 0.86 ** depth
    const side = isYes ? -1 : 1
    const taken: [number, number] = [x + side * spread, y + step]
    const other: [number, number] = [x - side * spread, y + step]
    twigs.push({ from: [x, y], to: taken, isTaken: true, depth, id })
    // The other branch goes on without us, for a while, splitting in its turn.
    const grow = (from: [number, number], to: [number, number], level: number): void => {
      twigs.push({ from, to, isTaken: false, depth: level, id })
      if (level >= answers.length - 1 || level > depth + 2) return
      const width = 0.24 * 0.86 ** (level + 1) * 0.6
      for (const way of [-1, 1]) grow(to, [to[0] + way * width, to[1] + step], level + 1)
    }
    grow([x, y], other, depth)
    ;[x, y] = taken
  })
  return twigs
}

