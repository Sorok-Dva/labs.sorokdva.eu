const WIDTH = 260
const HEIGHT = 1700
/** The point that a cat would smell: just before the tip of the longest finger. */
export const TIP = { x: 122, y: 36 }
/** From the tip of the fingers to the wrist, in pixels of the drawing. */
export const LENGTH = 330

/** Finger after finger: where it starts, where it bends, where it ends, how thick it is. */
const FINGERS: [number, number, number, number, number, number, number][] = [
  [80, 180, 74, 112, 86, 58, 36],
  [112, 172, 110, 92, 122, 36, 37],
  [147, 176, 150, 104, 154, 52, 36],
  [177, 192, 186, 142, 184, 94, 31],
]

/**
 * An open hand, held out low, in the colour of the one who was asking all along.
 * Drawn once with the same spray as everything else, then only moved around.
 */
export function drawPalm(): HTMLCanvasElement {
  const shape = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT })
  const context = shape.getContext("2d", { willReadFrequently: true })!
  context.lineCap = context.lineJoin = "round"
  context.fillStyle = context.strokeStyle = "#000"
  for (const [ax, ay, bx, by, cx, cy, width] of FINGERS) {
    context.lineWidth = width
    context.beginPath()
    context.moveTo(ax, ay)
    context.quadraticCurveTo(bx, by, cx, cy)
    context.stroke()
  }
  // Thumb
  context.lineWidth = 40
  context.beginPath()
  context.moveTo(92, 268)
  context.quadraticCurveTo(38, 236, 34, 172)
  context.stroke()
  // Palm, wrist, and the arm that goes out of the picture
  context.beginPath()
  context.moveTo(56, 178)
  context.bezierCurveTo(90, 142, 172, 146, 198, 190)
  context.bezierCurveTo(212, 250, 190, 300, 178, 350)
  context.bezierCurveTo(172, 460, 192, 620, 206, HEIGHT)
  context.lineTo(66, HEIGHT)
  context.bezierCurveTo(70, 620, 92, 450, 88, 352)
  context.bezierCurveTo(70, 310, 52, 240, 56, 178)
  context.fill()

  const { data } = context.getImageData(0, 0, WIDTH, HEIGHT)
  const isIn = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && data[(y * WIDTH + x) * 4 + 3] > 127
  const picture = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT })
  const target = picture.getContext("2d")!
  const image = target.createImageData(WIDTH, HEIGHT)
  const inks = { dark: [122, 46, 74], base: [242, 112, 63], light: [255, 190, 132] }
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!isIn(x, y)) continue
      // How deep inside the shape, seen from the light and from the shade.
      let [lit, shaded] = [0, 0]
      for (let step = 1; step <= 9; step++) {
        if (isIn(x + step * 4, y - step * 3)) lit++
        if (isIn(x - step * 4, y + step * 2)) shaded++
      }
      const grain = Math.random()
      const ink = grain > (shaded + 1.5) / 7 ? inks.dark : grain > (lit + 2) / 7 ? inks.light : inks.base
      const at = (y * WIDTH + x) * 4
      image.data.set([...ink, 255], at)
    }
  }
  target.putImageData(image, 0, 0)
  return picture
}
