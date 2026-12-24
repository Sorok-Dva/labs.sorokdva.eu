import assert from "node:assert/strict"
import { test } from "node:test"
import { Vector3 } from "three"
import { CatMind, type Hand, type Mood } from "../src/experiences/non/cat/mind.ts"
import { CatRig, idleWill } from "../src/experiences/non/cat/rig.ts"
import { createRandom } from "../src/shared/random.ts"

const BLOCK = { x: -4.4, z: -3.2, radius: 2.5 }
const REACH = 6.6
const LAND = { perch: { at: new Vector3(-4.05, 0, -2.7), heading: 0.5, landing: new Vector3(-0.6, 0, 0.2) }, depth: 0.5, reach: REACH, block: BLOCK }
const STEP = 1 / 60
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1)

const ground = (x: number, z: number) => (Math.hypot(x - BLOCK.x, z - BLOCK.z) < 2.2 ? 4 : 0)

type Gesture = (hand: Hand, seconds: number, rig: CatRig) => void

/** Lets a cat live in front of a hand, until it has decided. */
function meet(seed: number, gesture: Gesture) {
  const rig = new CatRig(ground)
  const mind = new CatMind(rig, LAND, createRandom(seed))
  const moods: Mood[] = []
  mind.onMood = (mood) => moods.push(mood)
  const hand: Hand = { isOut: true, at: new Vector3(1, 1.4, LAND.depth), speed: 0, pokes: 0 }
  const before = hand.at.clone()
  let seconds = 0
  while (!mind.isDone && seconds < 120) {
    gesture(hand, seconds, rig)
    hand.speed = hand.at.distanceTo(before) / STEP
    before.copy(hand.at)
    rig.update(STEP, mind.update(STEP, hand))
    seconds += STEP
    for (const value of [rig.front.x, rig.front.z, rig.joints.head.y]) assert.ok(Number.isFinite(value))
    assert.ok(Math.abs(rig.front.x) < REACH + 2.4, "never out of sight")
    if (!rig.isLeaping && rig.speed > 0.5) assert.ok(Math.hypot(rig.front.x - BLOCK.x, rig.front.z - BLOCK.z) > 1.6, "never through its perch")
  }
  return { verdict: mind.verdict, moods, seconds }
}

const follow: Gesture = (hand, _, rig) => {
  hand.at.x += Math.max(-0.4, Math.min(0.4, rig.front.x - hand.at.x))
}

test("a still hand is met, and the cat remains free to say no", () => {
  const verdicts = SEEDS.map((seed) => meet(seed, () => {}).verdict)
  const came = verdicts.filter((verdict) => verdict === "came").length
  assert.ok(came > SEEDS.length / 2, `${came} came`)
  assert.ok(verdicts.includes("declined"), "it can refuse")
  assert.ok(!verdicts.includes("apart"), "nothing drove it away")
})

test("before it comes, it looks, gets down, and smells the hand", () => {
  const { moods } = meet(SEEDS[0], () => {})
  const order = ["watching", "descending", "coming", "sniffing"].map((mood) => moods.indexOf(mood as Mood))
  assert.ok(order.every((place) => place >= 0))
  assert.deepEqual(order, [...order].sort((a, b) => a - b))
})

test("clicking, following and shaking never bring it closer", () => {
  const gestures: Record<string, Gesture> = {
    clicking: (hand, seconds) => {
      if (Math.round(seconds * 60) % 90 === 0) hand.pokes = 1
    },
    following: follow,
    shaking: (hand, seconds) => {
      hand.at.x = Math.sin(seconds * 6) * 4
    },
  }
  for (const [name, gesture] of Object.entries(gestures)) for (const seed of SEEDS) assert.notEqual(meet(seed, gesture).verdict, "came", name)
})

test("without a hand it lives its life, a little further away", () => {
  for (const seed of SEEDS) {
    const { verdict, moods } = meet(seed, (hand) => {
      hand.isOut = false
    })
    assert.equal(verdict, "apart")
    assert.ok(!moods.includes("sniffing"))
  }
})

test("a hand that comes late is not too late", () => {
  const came = SEEDS.filter((seed) => meet(seed, (hand, seconds) => {
    hand.isOut = seconds > 8
  }).verdict === "came")
  assert.ok(came.length > SEEDS.length / 2)
})

test("on its perch it never lets a paw hang down to the ground, whichever way it turns", () => {
  const { perch } = LAND
  for (const target of [0, 1.2, 2.4, 3.6, 4.8, 6]) {
    const rig = new CatRig(ground)
    rig.place(perch.at.x, perch.at.z, perch.heading, "sit")
    for (let i = 0; i < 240; i++) {
      rig.update(STEP, { ...idleWill(), posture: "stand", facing: target })
      assert.ok(Math.abs(rig.joints.chest.y - rig.joints.pelvis.y) < 1.4, `facing ${target}`)
    }
  }
})

test("whatever happens, it decides: nobody waits for ever", () => {
  const wild: Gesture = (hand, seconds, rig) => {
    follow(hand, seconds, rig)
    if (Math.round(seconds * 60) % 37 === 0) hand.pokes = 1
    hand.isOut = seconds % 11 < 7
  }
  // Somebody curious: the hand moves, then waits, then moves again. This one used to wait for ever.
  const curious: Gesture = (hand, seconds) => {
    hand.at.x = 1 + Math.sin(Math.floor(seconds / 2) * 2.1) * 1.4 * Math.min(1, (seconds % 2) / 0.35)
  }
  const poke: Gesture = (hand, seconds) => {
    if (Math.round(seconds * 60) % 180 === 0) hand.pokes = 1
  }
  for (const gesture of [() => {}, follow, wild, curious, poke]) {
    for (const seed of SEEDS) {
      const { verdict, seconds } = meet(seed, gesture)
      assert.ok(verdict !== null, "a decision")
      assert.ok(seconds < 45, `${seconds} s`)
    }
  }
})
