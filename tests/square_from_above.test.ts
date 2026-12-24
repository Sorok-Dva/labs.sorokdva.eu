import assert from "node:assert/strict"
import { test } from "node:test"
import { frameSquare, type Label, type Margins, planSquare, roomOf, sheetUnder } from "../src/experiences/retournez-vous/layout.ts"
import { SQUARE } from "../src/experiences/retournez-vous/square.ts"

/** Windows as they are, with the room their sentences take. */
const WINDOWS: { name: string; width: number; height: number; margins: Margins }[] = [
  { name: "desk", width: 1440, height: 900, margins: { top: 0.064, bottom: 0.03, left: 0.33, right: 0.015 } },
  { name: "wide desk", width: 2560, height: 1080, margins: { top: 0.054, bottom: 0.03, left: 0.2, right: 0.015 } },
  { name: "phone", width: 390, height: 844, margins: { top: 0.1, bottom: 0.25, left: 0.015, right: 0.015 } },
  { name: "small phone", width: 360, height: 640, margins: { top: 0.13, bottom: 0.32, left: 0.015, right: 0.015 } },
  { name: "phone lying down", width: 844, height: 390, margins: { top: 0.15, bottom: 0.03, left: 0.33, right: 0.015 } },
  { name: "tablet", width: 820, height: 1180, margins: { top: 0.05, bottom: 0.2, left: 0.015, right: 0.015 } },
]
const AZIMUTHS = Array.from({ length: 36 }, (_, i) => i * 10 + 3)

const overlap = (a: Label, b: Label): number => Math.min(a.halfWidth + b.halfWidth - Math.abs(a.x - b.x), a.halfHeight + b.halfHeight - Math.abs(a.y - b.y))

for (const { name, width, height, margins } of WINDOWS) {
  test(`from above, no word touches another: ${name}`, () => {
    for (const language of [0, 1] as const) {
      for (const azimuth of AZIMUTHS) {
        const { words, framing } = planSquare(width, height, margins, azimuth, language)
        const room = roomOf(framing)
        assert.ok(words.filter(({ isLeftOut }) => isLeftOut).length <= 2, `too many words left out at ${azimuth}`)
        words.forEach((word, i) => {
          if (word.isLeftOut) return
          for (let j = i + 1; j < words.length; j++) {
            if (words[j].isLeftOut) continue
            const share = overlap(word, words[j]) / Math.min(word.halfHeight, words[j].halfHeight)
            assert.ok(share < 0.12, `${SQUARE[i].id} and ${SQUARE[j].id} at ${azimuth}: ${share.toFixed(2)}`)
          }
          assert.ok(word.x - word.halfWidth > room.left(word.y) - 0.2 && word.x + word.halfWidth < room.right(word.y) + 0.2, `${SQUARE[i].id} is cut at ${azimuth}`)
          assert.ok(word.y - word.halfHeight > room.bottom - 0.2 && word.y + word.halfHeight < room.top + 0.2, `${SQUARE[i].id} is cut at ${azimuth}`)
        })
      }
    }
  })
}

test("no word touches another on a postcard either", () => {
  for (const [width, height] of [[680, 630], [1080, 760], [1080, 1100]]) {
    for (const azimuth of AZIMUTHS) {
      const { words } = planSquare(width, height, { top: 0.07, bottom: 0.04, left: 0.1, right: 0.03 }, azimuth, 0, true)
      assert.ok(words.every(({ isLeftOut }) => !isLeftOut), `${width} by ${height} at ${azimuth}`)
    }
  }
})

test("whatever the way up, every corner of every house is in the free part of the picture", () => {
  const margins = { top: 0.06, bottom: 0.03, left: 0.33, right: 0.02 }
  const posts = [{ x: -26, y: 3, tall: 9 }, { x: 24, y: -20, tall: 0 }, { x: 2, y: 30, tall: 17.5 }, { x: 0, y: -26, tall: 9 }]
  const framing = frameSquare([...posts, ...posts.map((post) => ({ ...post, tall: 0 }))], 1.6, margins)
  const room = roomOf(framing)
  for (const { x, y } of posts) {
    assert.ok(x >= room.left(y) - 0.01 && x <= room.right(y) + 0.01)
    assert.ok(y >= room.bottom - 0.01 && y <= room.top + 0.01)
  }
})

test("the paper goes on under the sentences", () => {
  for (const { width, height, margins } of WINDOWS) {
    const { framing } = planSquare(width, height, margins, 0, 0)
    const { x, y, radius } = sheetUnder(framing)
    const room = roomOf({ ...framing, margins: { top: 0, bottom: 0, left: 0, right: 0 } })
    assert.ok(Math.hypot(room.left(room.bottom) - x, room.bottom - y) < radius)
  }
})
