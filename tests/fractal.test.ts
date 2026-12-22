import assert from "node:assert/strict"
import { test } from "node:test"
import { apply, compose, invert, similarity } from "../src/experiences/fractales-vivantes/similarity.ts"
import { childCount, childFrame, childScale, createFlower, similarityDimension } from "../src/experiences/fractales-vivantes/flower.ts"
import { Descent } from "../src/experiences/fractales-vivantes/descent.ts"
import { decodeStroke, encodeStroke, normalize, resample } from "../src/experiences/fractales-vivantes/stroke.ts"

const wave = normalize(resample(Array.from({ length: 80 }, (_, i) => ({ x: i * 4, y: Math.sin(i / 9) * 60 }))))

test("computes known similarity dimensions", () => {
  assert.ok(Math.abs(similarityDimension([1 / 3, 1 / 3, 1 / 3, 1 / 3]) - Math.log(4) / Math.log(3)) < 1e-6)
  assert.ok(Math.abs(similarityDimension([0.5, 0.5, 0.5]) - Math.log(3) / Math.log(2)) < 1e-6)
})

test("a stroke survives its trip through the address bar", () => {
  const decoded = decodeStroke(encodeStroke(wave))
  assert.ok(decoded)
  decoded.forEach((point, i) => assert.ok(Math.hypot(point.x - wave[i].x, point.y - wave[i].y) < 0.003))
  for (const text of ["", "abc", "<script>", "0".repeat(112)]) assert.equal(decodeStroke(text), null)
})

const line = normalize(resample([{ x: 0, y: 0 }, { x: 200, y: 0 }]))
const loop = normalize(resample(Array.from({ length: 60 }, (_, i) => ({ x: Math.cos(i / 9.4) * 80, y: Math.sin(i / 9.4) * 80 }))))

test("the copies stay inside their flower and never overlap", () => {
  for (const stroke of [wave, line, loop]) {
    const flower = createFlower(stroke)
    const discs = Array.from({ length: childCount(flower) }, (_, child) => {
      const frame = childFrame(flower, child)
      return { x: frame.tx, y: frame.ty, radius: childScale(flower, child) * flower.radius }
    })
    discs.forEach((disc, i) => {
      assert.ok(disc.radius > 0.01)
      assert.ok(Math.hypot(disc.x, disc.y) + disc.radius <= flower.radius + 1e-6)
      for (const other of discs.slice(i + 1)) assert.ok(Math.hypot(disc.x - other.x, disc.y - other.y) >= disc.radius + other.radius - 1e-6)
    })
  }
})

test("different strokes get different flowers", () => {
  assert.equal(createFlower(line).shape, "line")
  assert.ok(Math.abs(createFlower(line).dimension - createFlower(wave).dimension) > 0.02)
})

test("whatever the scroll does, a flower stays in the middle of the screen", () => {
  const flower = createFlower(wave)
  const descent = new Descent(flower)
  const unit = 800
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 4000; i++) {
    descent.advance((random() - 0.35) * 0.3, () => Math.floor(random() * childCount(flower)))
    const view = descent.view(unit)
    const inCurrent = Math.hypot(view.tx, view.ty) / descent.scale(unit) < flower.radius
    const largest = descent.scale(unit) * flower.radius
    assert.ok(inCurrent, "the centre of the screen left the current flower")
    assert.ok(largest > unit * 0.4, "the current flower became too small to fill the view")
  }
  assert.ok(descent.path.length > 100)
})

test("going down then up leads back to the same place", () => {
  const descent = new Descent(createFlower(wave))
  descent.target = 3
  const spin = descent.spin
  let next = 0
  descent.advance(5.4, () => ++next)
  descent.advance(-5.4, () => 0)
  assert.equal(descent.path.length, 0)
  assert.ok(Math.abs(descent.progress) < 1e-9 && Math.abs(descent.spin - spin) < 1e-9 && Math.abs(descent.logScale) < 1e-9)
})

test("inverting a similarity undoes it", () => {
  const move = similarity(0.4, 1.1, 5, -3)
  const [x, y] = apply(compose(invert(move), move), 2, 7)
  assert.ok(Math.hypot(x - 2, y - 7) < 1e-9)
})
