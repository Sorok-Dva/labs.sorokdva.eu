import * as THREE from "three"
import { createRandom } from "../shared/random.ts"

function createValueNoise(seed: number): (x: number, y: number) => number {
  const random = createRandom(seed)
  const size = 256
  const table = Float32Array.from({ length: size * size }, random)
  const at = (x: number, y: number) => table[(y & 255) * size + (x & 255)]
  return (x, y) => {
    const ix = Math.floor(x)
    const iy = Math.floor(y)
    const fx = x - ix
    const fy = y - iy
    const u = fx * fx * (3 - 2 * fx)
    const v = fy * fy * (3 - 2 * fy)
    const top = at(ix, iy) * (1 - u) + at(ix + 1, iy) * u
    const bottom = at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u
    return top * (1 - v) + bottom * v
  }
}

/** Walnut veneer with the grain running along u. Mirrored so that it tiles without a seam. */
export function createWoodTexture(): THREE.CanvasTexture {
  const width = 1024
  const height = 1024
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")!
  const image = context.createImageData(width, height)
  const noise = createValueNoise(42)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width
      const v = y / height
      const warp = noise(u * 2.2, v * 3) * 9 + noise(u * 6 + 40, v * 11) * 2.2
      const phase = v * 46 + warp
      const rings = (phase - Math.floor(phase)) ** 2.6
      const fibre = noise(u * 9, v * 210) * 0.55 + noise(u * 26, v * 500) * 0.45
      const pore = noise(u * 22 + 9, v * 500) > 0.8 ? 0.62 : 1
      const cloud = noise(u * 2 + 17, v * 4 + 5)
      const tone = (0.34 + cloud * 0.3 + fibre * 0.42 - rings * 0.34) * pore
      const index = (y * width + x) * 4
      image.data[index] = 24 + tone * 92
      image.data[index + 1] = 13 + tone * 52
      image.data[index + 2] = 9 + tone * 32
      image.data[index + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Paper label slid into a brass frame. */
export function createLabelTexture(text: string, aspect: number): THREE.CanvasTexture {
  const height = 128
  const width = Math.round(height * aspect)
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")!
  context.fillStyle = "#efe9da"
  context.fillRect(0, 0, width, height)
  let size = 76
  const setFont = () => (context.font = `500 ${size}px "Space Grotesk Variable", sans-serif`)
  setFont()
  while (context.measureText(text).width > width - 36 && size > 20) {
    size -= 2
    setFont()
  }
  context.fillStyle = "#161a26"
  context.textAlign = "center"
  context.textBaseline = "middle"
  context.fillText(text, width / 2, height / 2 + 4)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export function createGlowTexture(stops: [number, string][]): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = size
  const context = canvas.getContext("2d")!
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [offset, color] of stops) gradient.addColorStop(offset, color)
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function createGlyphTexture(glyph: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 128
  const context = canvas.getContext("2d")!
  context.font = '400 104px "Space Grotesk Variable", sans-serif'
  context.textAlign = "center"
  context.textBaseline = "middle"
  context.fillStyle = color
  context.fillText(glyph, 64, 62)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
