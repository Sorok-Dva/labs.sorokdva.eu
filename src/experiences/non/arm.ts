import { clamp, damping, lerp } from "../../shared/math.ts"

/**
 * An arm held out to a cat, in the colour of the one who was asking all along: a loose wrist, fingers that hang,
 * a forearm that comes along a little later. Everything is sprayed once, then only moved around and bent.
 */

/** Room for one hand, in pixels of the drawing. It points to the left. */
const WIDTH = 390
const HEIGHT = 330
/** Open fingers reach further than hanging ones. */
const MARGIN = 60
/** The point that a cat would smell: the front of the fingers. */
const TIP = { x: 58, y: 146 }
/** Where the hand hangs from. */
const WRIST = { x: 268, y: 142 }
/** From the front of the fingers to the wrist. */
const LENGTH = WRIST.x - TIP.x
/** How many drawings there are between an open hand and a loose fist. */
const POSES = 5

const SLEEVE = 1500
const THICKNESS = 190
/** The arm is cut in thin slices, and each one leans a little more than the one before. */
const SLICE = 9

interface Finger {
  /** Where it leaves the hand. */
  at: [number, number]
  bones: [number, number, number]
  /** Radius where it starts and where it ends. */
  thickness: [number, number]
  /** How much more it hangs than the others. */
  droop: number
}

/** From the furthest to the nearest: each one hides a part of the one before. */
const FINGERS: Finger[] = [
  { at: [150, 100], bones: [42, 26, 21], thickness: [15, 10], droop: -0.34 },
  { at: [134, 106], bones: [50, 34, 25], thickness: [17, 12], droop: -0.2 },
  { at: [122, 121], bones: [54, 37, 27], thickness: [18, 12.5], droop: -0.02 },
  { at: [124, 144], bones: [47, 33, 25], thickness: [18, 12.5], droop: 0.2 },
]

type Point = readonly [number, number]
type Stroke = (context: CanvasRenderingContext2D) => void

const INKS = { dark: [122, 46, 74], base: [242, 112, 63], light: [255, 190, 132] }

/** Paints a shape with grains of ink: lighter towards the light, darker away from it. */
function spray(target: CanvasRenderingContext2D, width: number, height: number, depth: number, draw: Stroke): void {
  const shape = Object.assign(document.createElement("canvas"), { width, height })
  const context = shape.getContext("2d", { willReadFrequently: true })!
  draw(context)
  context.setTransform(1, 0, 0, 1, 0, 0)
  const { data } = context.getImageData(0, 0, width, height)
  const isIn = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] > 127
  const image = context.createImageData(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isIn(x, y)) continue
      // How deep inside the shape, seen from the light and from the shade.
      let [lit, shaded] = [0, 0]
      for (let step = 1; step <= 6; step++) {
        if (isIn(x + Math.round(step * depth * 0.45), y - Math.round(step * depth))) lit++
        if (isIn(x - Math.round(step * depth * 0.5), y + Math.round(step * depth))) shaded++
      }
      const grain = Math.random()
      const ink = grain > (shaded + 1.2) / 5 ? INKS.dark : grain > (lit + 1.6) / 5 ? INKS.light : INKS.base
      image.data.set([...ink, 255], (y * width + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  target.drawImage(shape, 0, 0)
}

/** A limb that gets thinner along the way, through a few joints that never make a corner. */
function limb(points: Point[], [from, to]: [number, number]): Stroke {
  return (context) => {
    context.beginPath()
    const steps = 60
    for (let i = 0; i <= steps; i++) {
      const along = (i / steps) * (points.length - 1)
      const k = Math.min(points.length - 2, Math.floor(along))
      const [a, b, c, d] = [points[Math.max(0, k - 1)], points[k], points[k + 1], points[Math.min(points.length - 1, k + 2)]]
      const u = along - k
      const curve = (axis: 0 | 1): number => 0.5 * (2 * b[axis] + (c[axis] - a[axis]) * u + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * u * u + (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * u ** 3)
      const [x, y] = [curve(0), curve(1)]
      const radius = lerp(from, to, i / steps)
      context.moveTo(x + radius, y)
      context.arc(x, y, radius, 0, 7)
    }
    context.fill()
  }
}

/** Joints of a finger. At 0 it is nearly straight, but never stiff. */
function bend({ at, bones, droop }: Finger, curl: number): Point[] {
  const points: Point[] = [at]
  let angle = -0.1 + droop + curl * 0.42
  let [x, y] = at
  bones.forEach((bone, i) => {
    angle += i === 0 ? 0 : 0.16 + curl * (i === 1 ? 0.82 : 0.6)
    x -= Math.cos(angle) * bone
    y += Math.sin(angle) * bone
    points.push([x, y])
  })
  return points
}

function drawHand(curl: number): HTMLCanvasElement {
  const picture = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT })
  const context = picture.getContext("2d")!
  const paint = (depth: number, draw: Stroke): void =>
    spray(context, WIDTH, HEIGHT, depth, (shape) => {
      shape.translate(MARGIN, 0)
      draw(shape)
    })
  for (const finger of FINGERS.slice(0, 3)) paint(3, limb(bend(finger, curl), finger.thickness))
  // The back of the hand, from the wrist to the knuckles.
  paint(7, (shape) => {
    shape.beginPath()
    shape.moveTo(WRIST.x, WRIST.y - 34)
    shape.bezierCurveTo(228, 102, 196, 84, 150, 87)
    shape.bezierCurveTo(118, 90, 100, 112, 104, 140)
    shape.bezierCurveTo(108, 168, 140, 172, 166, 182)
    shape.bezierCurveTo(196, 196, 232, 186, WRIST.x, WRIST.y + 34)
    // Round where it turns, so that no angle ever shows a corner.
    shape.arc(WRIST.x, WRIST.y, 34, Math.PI / 2, -Math.PI / 2, true)
    shape.closePath()
    shape.fill()
  })
  const index = FINGERS[3]
  paint(3, limb(bend(index, curl), index.thickness))
  // The thumb rests against the others.
  paint(3, limb([[216, 176], [184, 192 + curl * 4], [150 + curl * 4, 196 + curl * 10], [122 + curl * 14, 192 + curl * 22]], [23, 12]))
  return picture
}

function drawSleeve(): HTMLCanvasElement {
  const picture = Object.assign(document.createElement("canvas"), { width: SLEEVE, height: THICKNESS })
  const middle = THICKNESS / 2
  spray(picture.getContext("2d")!, SLEEVE, THICKNESS, 8, (shape) => {
    // Thin at the wrist, round where the muscle is, then the elbow.
    shape.beginPath()
    shape.moveTo(0, middle - 33)
    shape.bezierCurveTo(90, middle - 34, 190, middle - 52, 330, middle - 62)
    shape.bezierCurveTo(520, middle - 72, 700, middle - 66, SLEEVE, middle - 78)
    shape.lineTo(SLEEVE, middle + 78)
    shape.bezierCurveTo(700, middle + 74, 500, middle + 76, 330, middle + 60)
    shape.bezierCurveTo(200, middle + 48, 90, middle + 36, 0, middle + 35)
    shape.closePath()
    shape.fill()
  })
  return picture
}

export interface Hold {
  /** Where the front of the fingers is. */
  x: number
  y: number
  /** Size of the hand on the page, from the front of the fingers to the wrist. */
  size: number
  width: number
  height: number
  /** 0 out of the picture, 1 held out. */
  reach: number
  /** 0 open, 1 a loose fist. */
  curl: number
  isStill: boolean
}

export class Arm {
  private readonly hands: HTMLCanvasElement[] = []
  private readonly sleeve = drawSleeve()
  /** 1 when it comes from the right of the page. */
  private side = 1
  private curl = 0.6
  /** The wrist gives way a little when the hand moves. */
  private sway = 0
  private swaySpeed = 0
  private lastX = 0
  private lastY = 0
  private rise = 0
  private time = 0

  private pose(curl: number): HTMLCanvasElement {
    const i = Math.round(clamp(curl, 0, 1) * (POSES - 1))
    return (this.hands[i] ??= drawHand(i / (POSES - 1)))
  }

  draw(context: CanvasRenderingContext2D, { x, y, size, width, height, reach, curl, isStill }: Hold, dt: number): void {
    if (reach < 0.02) {
      // It comes from the emptier side of the page, and stays the same arm.
      this.side = x < width * 0.42 ? -1 : 1
      ;[this.lastX, this.lastY] = [x, y]
    }
    const { side } = this
    this.time += isStill ? 0 : dt
    if (dt > 0) {
      const [vx, vy] = [(x - this.lastX) / dt / size, (y - this.lastY) / dt / size]
      ;[this.lastX, this.lastY] = [x, y]
      const pull = isStill ? 0 : clamp(vx * side * 0.1 - vy * 0.05, -0.5, 0.5)
      this.swaySpeed += ((pull - this.sway) * 90 - this.swaySpeed * 11) * Math.min(dt, 0.03)
      this.sway = isStill ? 0 : this.sway + this.swaySpeed * Math.min(dt, 0.03)
      this.rise += (clamp(-vy * 0.05, -0.2, 0.2) - this.rise) * damping(4, dt)
      this.curl += (curl - this.curl) * (isStill ? 1 : damping(5, dt))
    }
    const scale = size / LENGTH
    const breath = Math.sin(this.time * 1.3)
    const away = (1 - reach) ** 2
    // Everything below is drawn for an arm that comes from the right.
    context.translate(x, y + breath * 1.6)
    context.scale(side, 1)
    context.translate(away * width * 0.4, away * (height - y + size * 2))
    // A hand that offers itself, and asks for nothing: held up a little, with fingers that hang.
    const angle = 0.2 + this.sway * 0.8 + breath * 0.018 + away * 0.5
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const wrist = { x: cos * size, y: sin * size - (WRIST.y - TIP.y) * -cos * scale }
    // The elbow stays low, out of the picture, and does not follow at once.
    const room = side > 0 ? width - x : x
    const elbow = { x: Math.max(size * 4.2, room * 0.72) - this.sway * size * 0.5, y: Math.max(size * 3.4, height - y + size * 1.7) }
    // Nearly flat where it leaves the hand, it soon falls towards the elbow, and stays an arm: the bone in it does not bend.
    const bendAt = { x: wrist.x + size * 0.7, y: wrist.y + size * (0.5 - this.rise) }
    const at = (u: number): Point => [(1 - u) ** 2 * wrist.x + 2 * u * (1 - u) * bendAt.x + u * u * elbow.x, (1 - u) ** 2 * wrist.y + 2 * u * (1 - u) * bendAt.y + u * u * elbow.y]
    const distance = Math.hypot(bendAt.x - wrist.x, bendAt.y - wrist.y) + Math.hypot(elbow.x - bendAt.x, elbow.y - bendAt.y)
    const slices = Math.ceil(distance / (SLICE * scale))
    let along = 0
    let [px, py] = at(0)
    for (let i = 1; i <= slices && along < SLEEVE - SLICE * 2; i++) {
      const [qx, qy] = at(i / slices)
      const piece = Math.hypot(qx - px, qy - py)
      context.save()
      context.translate(px, py)
      context.rotate(Math.atan2(qy - py, qx - px))
      // Each slice covers the next one a little, or the bend would show gaps.
      const cut = Math.min(piece / scale + 7, SLEEVE - along)
      context.drawImage(this.sleeve, along, 0, cut, THICKNESS, 0, (-THICKNESS / 2) * scale, cut * scale, THICKNESS * scale)
      context.restore()
      along += piece / scale
      ;[px, py] = [qx, qy]
    }
    context.rotate(angle)
    context.scale(scale, scale)
    context.drawImage(this.pose(this.curl), -TIP.x - MARGIN, -TIP.y)
  }
}
