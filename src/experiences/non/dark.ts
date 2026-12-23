import { clamp, damping, lerp, smoothstep, TAU } from "../../shared/math.ts"
import { Vector3 } from "three"
import type { Reply } from "./compass.ts"
import { FOOT, growTree, type Hill, slope, TOP, type Twig } from "./hill.ts"
import { type Outcome, sitCat } from "./meeting.ts"
import type { Show } from "./show.ts"
import { loops, play } from "./sound.ts"
import { DARK, type Line } from "./words.ts"
import type { World } from "./world.ts"

const PALE = "227, 232, 255"

/**
 * Everything nobody ever asked us, on one hill, in one night. There is no button here:
 * one opens one's eyes, holds back time, pushes, looks up. Answers "absurd" when the stone is a counter after all.
 */
export async function walkTheNight(show: Show, world: World): Promise<Outcome> {
  const { stage } = world
  const { hand } = show
  const lids = closeEyes(show)
  show.chapter = "dark"
  await show.hush()
  const hill = await world.takeHill()
  void world.seatCat(hill)
  await show.wait(0.8)
  hill.turnTo("night", 0)
  hill.roll(6.8)
  hill.eyeX = hill.eyeGoal = hill.rest
  stage.show(hill)
  hand.listen(true, show.text(DARK.eyes))
  loops.wind.level = 0.35
  const tend = show.each(() => {
    hill.isStill = show.isStill
    hill.away = show.permits.has("closeness") ? 0 : 1
    hill.pointerX = clamp((hand.x / innerWidth) * 2 - 1, -1, 1)
  })
  const leave = (): void => {
    tend()
    hand.listen(false)
    loops.wind.level = 0
  }

  // To be born.
  await show.say(DARK.already, 0.6)
  await show.hush()
  show.show(DARK.eyes)
  await lids.open()
  await show.hush()
  await show.wait(0.8)
  await show.say(DARK.born, 1)

  // A name.
  const tag = hangTag(show)
  await show.say(DARK.name, 0.8)
  await show.say(DARK.nameless, 1.8)
  await show.say(DARK.nameKept, 0.6)
  tag.letGo()

  // A language.
  await show.say(DARK.read, 0.1)
  await show.say(DARK.late, 0.6)
  await show.say(DARK.snow, 0.2)
  hill.snowingGoal = 1
  await show.wait(2.4)

  // Time.
  await show.say(DARK.time, 0.4)
  await show.hush()
  await holdTime(show, hill)

  // The stone.
  hill.backGoal = 20
  await show.say(DARK.stone, 1)
  if ((await pushTheStone(show, hill)) === "hatch") {
    leave()
    await show.say(DARK.hatch, 0.2)
    await show.hush()
    return { way: "absurd", cat: null }
  }
  await show.say(DARK.silence, 1.4)
  await show.hush()

  // Everything that was answered, and everything that was not.
  hill.tiltGoal = 1
  hill.snowingGoal = 0.12
  await show.wait(1.6)
  await lookAtBranches(show, hill)

  // The end, and what is left.
  hill.tiltGoal = 0.35
  await show.say(DARK.end, 0.4)
  hill.turnTo("dark", show.isStill ? 0 : 4)
  loops.wind.level = 0.12
  document.body.classList.add("is-lightless")
  await show.wait(2.6)
  hill.snowingGoal = 0
  hill.tiltGoal = 0.03
  hill.eyeGoal = -4
  hill.backGoal = 18.5
  await show.say(DARK.nobody, 1)
  await show.say(show.isAsking ? DARK.left : DARK.leftStated, 0.6)
  await show.hush()
  await findJoys(show, hill)
  await show.say(DARK.free, 1.4)
  await show.hush()

  // Under cover of the dark, the stone has come down by itself.
  hill.roll(-4.4)
  // A little to the side, so that nobody sits in front of the words.
  hill.eyeGoal = lerp(1.3, 0, hill.portrait)
  // And somebody has been sitting on it, for who knows how long.
  const cat = await sitCat(show, world, hill)
  hill.riseGoal = 1
  hill.turnTo("dawn", show.isStill ? 0 : 9)
  await show.wait(show.isStill ? 0.2 : 4.6)
  document.body.classList.remove("is-lightless")
  show.chapter = "dawn"
  await show.say(DARK.dawn, 2.4)
  await show.hush()
  leave()
  return { way: "cat", cat }
}

/** Two eyelids, heavy, that only stay open once they have been opened for good. */
function closeEyes(show: Show): { open(): Promise<void> } {
  let openness = 0
  let isAsked = false
  let isAwake = false
  const leave = show.front.add(({ context, width, height }, dt) => {
    if (!isAwake && isAsked) openness = clamp(openness + (show.hand.isDown ? dt * 0.36 : -dt * 0.5), 0, 1)
    if (isAwake) openness += (1.25 - openness) * damping(3, dt)
    const flutter = show.isStill || isAwake || !show.hand.isDown ? 0 : Math.max(0, Math.sin(show.now * 5.1) * Math.sin(show.now * 1.9)) * 0.12 * openness
    const gap = smoothstep(0, 1, openness - flutter) * height * 0.62
    context.fillStyle = "#04050f"
    for (const side of [-1, 1]) {
      const edge = height / 2 + side * gap
      context.beginPath()
      context.moveTo(-10, side < 0 ? -10 : height + 10)
      context.lineTo(-10, height / 2 + side * gap * 0.25)
      context.quadraticCurveTo(width / 2, edge + side * gap * 0.7, width + 10, height / 2 + side * gap * 0.25)
      context.lineTo(width + 10, side < 0 ? -10 : height + 10)
      context.fill()
    }
  })
  return {
    async open() {
      isAsked = true
      // Those who cannot hold are born all the same.
      await show.until(() => openness >= 1, 24)
      isAwake = true
      void show.wait(1.6).then(leave)
    },
  }
}

/** A blank luggage label, tied to the hand with a piece of string. */
function hangTag(show: Show): { letGo(): void } {
  const { hand } = show
  const links = Array.from({ length: 11 }, (_, i) => ({ x: hand.x, y: hand.y - 200 + i * 9, px: hand.x, py: hand.y - 200 + i * 9 }))
  let isLoose = false
  let age = 0
  show.front.add(({ context, height }, dt) => {
    age += dt
    const step = Math.min(dt, 1 / 40)
    links.forEach((link, i) => {
      if (!i && !isLoose) return
      const [vx, vy] = [(link.x - link.px) * 0.985, (link.y - link.py) * 0.985]
      ;[link.px, link.py] = [link.x, link.y]
      link.x += vx + Math.sin(show.now * 1.3 + i * 0.4) * 9 * step * (show.isStill ? 0 : 1)
      link.y += vy + (isLoose ? 260 : 1500) * step * step
    })
    if (!isLoose) [links[0].x, links[0].y] = [hand.x, hand.y]
    for (let pass = 0; pass < 14; pass++) {
      for (let i = 1; i < links.length; i++) {
        const [a, b] = [links[i - 1], links[i]]
        const [dx, dy] = [b.x - a.x, b.y - a.y]
        const length = Math.hypot(dx, dy) || 1
        const pull = (length - 11) / length / 2
        const isFixed = i === 1 && !isLoose
        if (!isFixed) [a.x, a.y] = [a.x + dx * pull, a.y + dy * pull]
        const share = isFixed ? 2 : 1
        ;[b.x, b.y] = [b.x - dx * pull * share, b.y - dy * pull * share]
      }
    }
    const [end, before] = [links[links.length - 1], links[links.length - 3]]
    context.strokeStyle = `rgba(${PALE}, 0.95)`
    context.lineWidth = 1.6
    context.lineJoin = "round"
    context.beginPath()
    links.forEach(({ x, y }, i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)))
    context.stroke()
    context.translate(end.x, end.y)
    context.rotate(Math.atan2(end.y - before.y, end.x - before.x) - Math.PI / 2)
    context.fillStyle = "#e3c9a1"
    context.beginPath()
    context.moveTo(-15, -6)
    context.lineTo(15, -6)
    context.lineTo(33, 14)
    context.lineTo(33, 122)
    context.lineTo(-33, 122)
    context.lineTo(-33, 14)
    context.fill()
    context.fillStyle = "#1a2050"
    context.beginPath()
    context.arc(0, 8, 5.5, 0, TAU)
    context.fill()
    // Three lines, and nothing on them.
    context.strokeStyle = "rgba(26, 32, 80, 0.55)"
    for (const y of [48, 72, 96]) {
      context.beginPath()
      context.moveTo(-23, y)
      context.lineTo(23, y)
      context.stroke()
    }
    return !(isLoose && (end.y > height + 260 || age > 60))
  })
  return { letGo: () => (isLoose = true) }
}

/** The flakes stop for as long as somebody holds. Then they go on, whatever is held. */
async function holdTime(show: Show, hill: Hill): Promise<void> {
  const { hand } = show
  show.show(DARK.timeHold)
  let held = 0
  const stop = show.each((dt) => {
    if (hand.isDown) held += dt
    const grip = hand.isDown && held < 3.2 ? 0 : 1
    hill.fall += (grip - hill.fall) * damping(grip ? 1.1 : 5, dt)
  })
  await show.until(() => held > 3.2, 13)
  await show.say(DARK.timeSlips, 1.4)
  stop()
  hill.fall = 1
  await show.hush()
}

/** All the tired yeses, rolled into one stone. It goes up. It does not stay up. */
async function pushTheStone(show: Show, hill: Hill): Promise<"done" | "hatch"> {
  const { hand } = show
  let [speed, falls, still, total] = [0, 0, 0, 0]
  let isFalling = false
  let grind = 0
  let knocks = 0
  let lastKnock = -10
  hand.takePokes()
  void show.say(DARK.push).then(() => (falls ? undefined : show.hush()))
  const point = new Vector3()
  const stop = show.each((dt) => {
    total += dt
    const from = hill.stoneX
    const climb = (from - FOOT) / (TOP - FOOT)
    if (isFalling) {
      speed = Math.max(-34, speed - (10 + 26 * Math.max(0, slope(from) - slope(from - 1))) * dt)
      if (from + speed * dt <= FOOT + 2) {
        isFalling = false
        falls++
        play.stone(1)
      }
    } else {
      // Pushing is going right, with something held: the closer to the top, the less it moves.
      point.copy(hill.stone.position).project(hill.camera)
      const stoneAt = ((point.x + 1) / 2) * innerWidth
      const isPushing = hand.isDown && (hand.isKeyboard || hand.x < stoneAt + innerWidth * 0.2)
      const effort = isPushing ? 11 * (1 - climb * 0.62) + clamp(hand.movedX / Math.max(dt, 0.001) / 160, 0, 5) : 0
      const weight = isPushing ? 0 : climb > 0.03 ? -(2 + climb * 16) : 0
      speed += (effort + weight - speed) * damping(isPushing ? 2.4 : 1.1, dt)
      still = isPushing ? 0 : still + dt
      if (climb > 0.86) {
        isFalling = true
        speed = 0
      }
    }
    // Somebody who knocks rather than pushes.
    const pokes = hand.takePokes()
    if (pokes) {
      knocks = show.now - lastKnock < 0.55 ? knocks + pokes : pokes
      lastKnock = show.now
    }
    hill.roll(Math.max(FOOT + 2, from + speed * dt))
    if (Math.abs(speed) > 0.6) {
      grind -= dt * Math.abs(speed)
      if (grind < 0) {
        grind = 3.4
        play.stone(clamp(Math.abs(speed) / 34, 0, 1) * 0.6)
      }
    }
    hill.eyeGoal = Math.max(0, hill.stoneX - hill.side)
  })
  await show.until(() => falls > 0 || knocks >= 6 || (still > 9 && total > 11), 40)
  if (knocks >= 6) {
    stop()
    return "hatch"
  }
  if (falls) await show.say(DARK.slipped, 0.6)
  await show.say(DARK.takeBack, 1.4)
  await show.say(DARK.noPush, 0.8)
  await show.hush()
  // They may push again, or not. Both are fine.
  await show.until(() => knocks >= 6 || (still > 3.5 && total > 6), 16)
  stop()
  if (knocks >= 6) return "hatch"
  const from = hill.stoneX
  if (from > FOOT + 3) await show.glide(1.6, (u) => {
    hill.roll(lerp(from, FOOT + 2, u))
    hill.eyeGoal = Math.max(0, hill.stoneX - hill.side)
  }, (u) => u * u)
  await show.say(DARK.happy, 1.6)
  hill.eyeGoal = hill.rest
  return "done"
}

/** A tree in the sky: at each answer, one branch taken and one that went on without us. */
async function lookAtBranches(show: Show, hill: Hill): Promise<void> {
  const { hand } = show
  const answers = show.compass.replies.map(({ id, answer }: Reply) => ({ id, isYes: answer === "yes" }))
  const isTested = answers.length < 2
  const twigs = growTree(isTested ? [true, false, true, true, false, true, false].map((isYes, i) => ({ id: String(i), isYes })) : answers)
  const sides = twigs.flatMap(({ from, to }) => [from[0], to[0]])
  const [left, right] = [Math.min(...sides), Math.max(...sides)]
  const replies = new Map(show.compass.replies.map(({ id, answer }) => [id, answer]))
  let grown = 0
  let looked = 0
  let near: Twig | null = null
  let shown: Twig | null = null
  let fade = 1
  let isOver = false
  show.front.add(({ context, width, height }, dt) => {
    grown = show.isStill ? 1 : Math.min(1, grown + dt * 0.21)
    if (isOver) fade -= dt * (show.isStill ? 9 : 0.7)
    if (fade <= 0) return false
    // Whoever always gave the same answer has a tree that leans: it is the page that moves over.
    const size = Math.min(height * 0.62, width * 0.8, (width * 0.9) / (right - left) / 1.15)
    const origin = { x: width / 2 - ((left + right) / 2) * size * 1.15, y: height * 0.93 }
    const place = ([x, y]: [number, number]): [number, number] => [origin.x + x * size * 1.15, origin.y - y * size * 0.98]
    near = null
    let best = 34
    context.lineCap = "round"
    for (const twig of twigs) {
      const start = twig.depth / (twigs[twigs.length - 1].depth + 2)
      const share = clamp((grown - start) * 5, 0, 1)
      if (!share) continue
      const [ax, ay] = place(twig.from)
      const [bx, by] = place(twig.to)
      const [x, y] = [lerp(ax, bx, share), lerp(ay, by, share)]
      const isNear = !twig.isTaken && hand.isOut && distanceToSegment(hand.x, hand.y, ax, ay, bx, by) < best
      if (isNear) {
        best = distanceToSegment(hand.x, hand.y, ax, ay, bx, by)
        near = twig
      }
      const isLit = shown?.id === twig.id && !twig.isTaken
      context.strokeStyle = twig.isTaken ? `rgba(255, 208, 128, ${fade})` : `rgba(${PALE}, ${(isLit ? 1 : 0.46) * fade})`
      context.lineWidth = twig.isTaken ? 3.4 : isLit ? 2.2 : 1.2
      context.beginPath()
      context.moveTo(ax, ay)
      context.bezierCurveTo(ax, lerp(ay, y, 0.55), x, lerp(ay, y, 0.4), x, y)
      context.stroke()
      if (share < 1) continue
      context.fillStyle = context.strokeStyle
      context.beginPath()
      context.arc(x, y, twig.isTaken ? 4.2 : isLit ? 3.4 : 1.9, 0, TAU)
      context.fill()
    }
    if (near) looked += dt
  })
  play.star()
  await show.say(DARK.branches, 1.2)
  const stop = show.each(() => {
    if (!near || near.id === shown?.id) return
    shown = near
    play.star()
    const answer = replies.get(near.id)
    show.show(answer === "yes" ? DARK.branchYes : answer === "silence" ? DARK.branchSilence : DARK.branchNo)
  })
  await show.until(() => looked > 5.5, 9.5)
  stop()
  isOver = true
  await show.hush()
  hill.tiltGoal = 0.6
}

function distanceToSegment(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const [dx, dy] = [bx - ax, by - ay]
  const u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return Math.hypot(x - ax - dx * u, y - ay - dy * u)
}

/** In the valley, in the dark: small things, that light up when a hand passes over them. */
async function findJoys(show: Show, hill: Hill): Promise<void> {
  const { hand } = show
  const { lanterns } = hill
  const labels: { line: Line; index: number; age: number }[] = []
  const point = new Vector3()
  const placeOf = (index: number): [number, number] => {
    point.copy(lanterns[index].at).project(hill.camera)
    return [((point.x + 1) / 2) * innerWidth, ((1 - point.y) / 2) * innerHeight]
  }
  let alone = 0
  let isOver = false
  show.whisper(DARK.search, 6)
  const light = (index: number): void => {
    lanterns[index].goal = 1
    labels.push({ line: DARK.joys[index % DARK.joys.length], index, age: 0 })
    play.joy(labels.length - 1)
    alone = 0
    document.getElementById("told")!.textContent = show.text(DARK.joys[index % DARK.joys.length])
    hill.isStill && show.stage?.refresh()
  }
  const size = (): number => clamp(innerWidth * 0.0135, 14.5, 20)
  const leave = show.front.add(({ context, width }, dt) => {
    // The hand carries just enough light to be found.
    if (hand.isOut && !isOver) {
      const glow = context.createRadialGradient(hand.x, hand.y, 0, hand.x, hand.y, 130)
      glow.addColorStop(0, "rgba(255, 196, 110, 0.2)")
      glow.addColorStop(1, "rgba(255, 196, 110, 0)")
      context.fillStyle = glow
      context.fillRect(hand.x - 130, hand.y - 130, 260, 260)
    }
    context.font = `380 ${size()}px Anybody, sans-serif`
    context.fillStyle = "#ffdca0"
    context.textAlign = "center"
    for (const label of labels) {
      label.age += dt
      const alpha = Math.min(1, label.age * 1.6) * clamp(5.4 - label.age, 0, 1)
      if (!alpha) continue
      const [x, y] = placeOf(label.index)
      const text = show.text(label.line)
      const half = context.measureText(text).width / 2 + 12
      context.globalAlpha = alpha
      context.fillText(text, clamp(x, half, width - half), y - 34 - Math.min(1, label.age) * 8 - (label.index % 2) * 26)
    }
  })
  const stop = show.each((dt) => {
    alone += dt
    if (hand.isOut)
      lanterns.forEach((lantern, index) => {
        if (lantern.goal) return
        const [x, y] = placeOf(index)
        if (Math.hypot(hand.x - x, hand.y - y) < Math.max(58, innerWidth * 0.05)) light(index)
      })
    // Nobody has to look for them. Some light up on their own.
    if (alone > 5.5) {
      const next = lanterns.findIndex(({ goal }) => !goal)
      if (next >= 0) light(next)
    }
  })
  await show.until(() => labels.length >= Math.min(7, lanterns.length))
  await show.wait(2.6)
  isOver = true
  stop()
  await show.wait(2.2)
  leave()
}

