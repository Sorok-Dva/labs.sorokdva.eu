import assert from "node:assert/strict"
import { test } from "node:test"
import { type Hint, hintFor } from "../src/experiences/un-peu-plus-tot/guide.ts"
import { type Act, CATCHES, EVERYBODY, LAST, LATE_COMES, Life, type Page, RING_LIFE, RING_SPEED, ringsAt, SECONDS, SLICES, TOGETHER } from "../src/experiences/un-peu-plus-tot/life.ts"

const WIDE: Page = { width: 1.6, height: 1 }
const TALL: Page = { width: 1, height: 2.16 }
type Path = (second: number) => { x: number; y: number }

function lead(seed: number, page: Page, path: Path, clicks: number[] = []): Life {
  const life = new Life(seed, page)
  while (!life.isOver) {
    if (clicks.some((click) => Math.abs(click - life.second) < 1e-6)) life.ring()
    life.live(path(life.second))
  }
  return life
}
const stay: Path = () => ({ x: 0, y: 0 })
const wander: Path = (second) => ({ x: Math.sin(second * 0.9) * 0.9, y: Math.sin(second * 1.3) * 0.6 })

test("a life lasts 42 seconds, and every slice of it is kept", () => {
  const life = lead(1, WIDE, wander)
  assert.equal(life.second, SECONDS)
  assert.equal(life.written, LAST + 1)
  life.live({ x: 1, y: 1 })
  assert.equal(life.second, SECONDS, "nothing happens after the end")
  for (const second of [0, 11.1, 30, 41.9]) assert.ok(life.tracks.you.at(second).r > 0)
})

test("nobody ever leaves the page, and nobody jumps", () => {
  for (const page of [WIDE, TALL]) {
    const life = lead(7, page, (second) => ({ x: Math.sin(second * 3) * 5, y: Math.cos(second * 2) * 5 }), [5, 9, 20])
    for (const who of EVERYBODY) {
      const { slices } = life.tracks[who]
      for (let slice = 0; slice <= LAST; slice++) {
        const [x, y, r] = slices.subarray(slice * 3, slice * 3 + 3)
        assert.ok(Math.abs(x) + r <= page.width + 0.06 && Math.abs(y) + r <= page.height + 0.06, `${who} at ${slice / SLICES} s: ${x}, ${y}`)
        if (!slice || !r || !slices[slice * 3 - 1]) continue
        const gap = Math.hypot(x - slices[slice * 3 - 3], y - slices[slice * 3 - 2])
        assert.ok(gap <= 0.301, `${who} jumps by ${gap}`)
      }
    }
  }
})

test("the end of the blue one is known before anything begins, and kept to the tenth of a second", () => {
  for (let seed = 0; seed < 40; seed++) {
    const { end } = new Life(seed, WIDE)
    assert.ok(end >= 27 && end <= 32)
  }
  const planned = new Life(3, WIDE).end
  const life = lead(3, WIDE, wander)
  assert.equal(life.end, planned)
  assert.ok(life.tracks.blue.at(planned - 0.2).r > 0)
  assert.equal(life.tracks.blue.at(planned + 1 / SLICES).r, 0)
  assert.equal(life.tracks.blue.at(SECONDS).r, 0)
})

test("it goes round whoever stops, and stays with them", () => {
  const life = lead(5, WIDE, stay)
  assert.ok(life.together > 12, `${life.together} s together`)
  let turned = 0
  for (let second = 5; second < life.end - 2.4; second += 1 / SLICES) {
    const [a, b] = [life.tracks.blue.at(second), life.tracks.blue.at(second + 1 / SLICES)]
    const you = life.tracks.you.at(second)
    turned += Math.atan2((a.x - you.x) * (b.y - you.y) - (a.y - you.y) * (b.x - you.x), (a.x - you.x) * (b.x - you.x) + (a.y - you.y) * (b.y - you.y))
  }
  assert.ok(Math.abs(turned) / (Math.PI * 2) > 3, `${turned / (Math.PI * 2)} turns`)
})

test("abrupt gestures frighten it, calm ones do not", () => {
  const isFright = ({ kind }: { kind: string }): boolean => kind === "fright"
  const abrupt = lead(9, WIDE, (second) => ({ x: Math.floor(second * 2.5) % 2 ? 0.8 : -0.8, y: 0 }))
  assert.ok(abrupt.events.some(isFright))
  const calm = lead(9, WIDE, (second) => ({ x: Math.sin(second * 0.4) * 0.5, y: 0 }))
  assert.ok(!calm.events.some(isFright))
  assert.ok(calm.together > abrupt.together + 4, `${calm.together} against ${abrupt.together}`)
})

test("a ring is only known once it has arrived", () => {
  const life = lead(11, WIDE, stay, [6, 14])
  assert.equal(life.rings.filter(({ by }) => by === "you").length, 2)
  const reached = life.events.filter(({ kind }) => kind === "reached")
  assert.ok(reached.length > 0)
  for (const { second } of reached) {
    const ring = life.rings.findLast(({ by, born }) => by === "you" && born <= second)!
    const { x, y } = life.tracks.blue.at(second - 1 / SLICES)
    assert.ok(Math.hypot(x - ring.x, y - ring.y) <= (second - ring.born) * RING_SPEED + 0.08)
  }
  assert.equal(ringsAt(life.rings, 5.9).length, 0, "nothing before the click")
  assert.ok(Math.abs(ringsAt(life.rings, 7)[0].r - RING_SPEED) < 0.01)
  assert.equal(ringsAt(life.rings, 6.1 + RING_LIFE).filter(({ by }) => by === "you").length, 0)
})

test("it answers every ring that reaches it, and none once it has stopped", () => {
  const life = lead(11, WIDE, stay, [6, 14, 36])
  const answers = life.rings.filter(({ by }) => by === "blue")
  assert.ok(answers.length >= 2)
  assert.ok(answers.every(({ born }) => born < life.end))
})

/** Somebody who joins in, going from one place to the next at the speed of a calm hand. */
function play(seed: number, page: Page): { life: Life; acts: { act: Act; second: number }[]; hints: { hint: Hint | null; second: number }[] } {
  const life = new Life(seed, page)
  const at = { x: 0, y: 0 }
  const acts: { act: Act; second: number }[] = []
  const hints: { hint: Hint | null; second: number }[] = []
  while (!life.isOver) {
    const { act, second } = life
    const goal = act === "tag" ? life.at("blue", second) : act === "hide" && second > life.actBegan + 1 ? life.at("still", second) : act === "dance" ? wander(second) : at
    const gap = Math.hypot(goal.x - at.x, goal.y - at.y) || 1
    const step = Math.min(gap, 1.6 / 60)
    at.x += ((goal.x - at.x) / gap) * step
    at.y += ((goal.y - at.y) / gap) * step
    if (act === "call" && !life.isWon && second > life.actBegan + 0.8 && !life.rings.length) life.ring()
    life.live(at)
    if (acts.at(-1)?.act !== life.act) acts.push({ act: life.act, second: life.second })
    const hint = hintFor(life)
    if (hints.at(-1)?.hint !== hint) hints.push({ hint, second: life.second })
  }
  return { life, acts, hints }
}

test("it proposes its games in order, and whoever joins in wins them all", () => {
  for (let seed = 0; seed < 25; seed++) {
    const { life, acts } = play(seed, seed % 2 ? WIDE : TALL)
    assert.deepEqual(acts.map(({ act }) => act), ["shy", "still", "call", "tag", "hide", "dance", "gone"])
    assert.equal(life.catches, CATCHES)
    assert.ok(life.events.some(({ kind }) => kind === "found"), `never found with seed ${seed}`)
  }
})

test("whoever does nothing at all still sees every game go by", () => {
  const life = new Life(2, WIDE)
  const seen = new Set<Act>()
  while (!life.isOver) {
    life.live({ x: 0, y: 0 })
    seen.add(life.act)
  }
  assert.equal(seen.size, 7)
  assert.equal(life.catches, 0)
})

test("the first time, something new is said every few seconds, except when it stops", () => {
  const { life, hints } = play(8, WIDE)
  for (let i = 1; i < hints.length; i++) assert.ok(hints[i].second - hints[i - 1].second < 6.5, `${hints[i - 1].hint} lasts ${(hints[i].second - hints[i - 1].second).toFixed(1)} s`)
  const silence = hints.find(({ hint, second }) => hint === null && second > 20)!
  assert.ok(silence.second < life.end, "nothing is said while it stops")
  assert.equal(hints.at(-1)!.hint, "late")
})

test("the last to come arrives a hair too late", () => {
  const { tracks } = lead(5, WIDE, stay)
  const [late, you] = [tracks.late.at(SECONDS), tracks.you.at(SECONDS)]
  const gap = Math.hypot(late.x - you.x, late.y - you.y) - late.r - you.r
  assert.ok(gap > 0 && gap < 0.05, `${gap}`)
  assert.equal(tracks.late.at(LATE_COMES - 0.2).r, 0)
})

test("between two slices, everybody is still where they are", () => {
  const life = new Life(4, WIDE)
  let before = life.at("you", 0)
  for (let step = 0; step < 600; step++) {
    life.live({ x: 0.9, y: 0.4 })
    for (const who of EVERYBODY) assert.deepEqual(life.at(who, life.second), life.at(who, life.second + 1))
    const you = life.at("you", life.second)
    assert.ok(you.r > 0.08 && you.x >= before.x, `${you.x} after ${before.x}`)
    before = you
  }
})

test("the seconds together are those that can be read in the block", () => {
  const life = lead(21, TALL, wander)
  let together = 0
  for (let slice = 1; slice <= LAST; slice++) {
    const [you, blue] = [life.tracks.you.at(slice / SLICES), life.tracks.blue.at(slice / SLICES)]
    if (blue.r > 0 && Math.hypot(you.x - blue.x, you.y - blue.y) < TOGETHER) together += 1 / SLICES
  }
  assert.ok(Math.abs(together - life.together) < 0.35, `${together} against ${life.together}`)
})
