import { meansYes } from "../compass.ts"
import { clamp, damping, lerp } from "../../../shared/math.ts"
import { formatNumber } from "../../../shared/i18n.ts"
import { PARTNERS, type Hall } from "../hall.ts"
import { type Meeting, type Outcome, sitCat } from "../meeting.ts"
import type { Show } from "../show.ts"
import { loops, play } from "../sound.ts"
import { ABSURD, type Line, NO, YES } from "../words.ts"
import type { World } from "../world.ts"
import { Banner } from "./banner.ts"
import { askOnPaper, make, settle, SILENCE, stampPaper, writeForm } from "./paper.ts"
import { catchRunaway } from "./runaway.ts"
import { StampTool } from "./stamp.ts"

/** Seconds without a gesture before the lights of the hall go out. */
const DARK_AFTER = 24
const TINTS = ["pink", "yellow", "blue"] as const

const fill = (line: Line, value: number): Line => ({ fr: line.fr.replace("{n}", formatNumber(value)), en: line.en.replace("{n}", formatNumber(value)) })

/**
 * The counter of consent. One must manage to refuse, and nothing that is clicked here has any effect
 * outside of the paper it is printed on. Answers "dark" when the visitor would rather stay in the dark.
 */
export async function playCounter(show: Show, world: World, desk: HTMLElement): Promise<Outcome> {
  const hall = await world.takeHall()
  void world.seatCat(hall)
  const { stage } = world
  desk.hidden = false

  // The shutter is down when they arrive.
  const shutter = make("div", "shutter")
  shutter.append(make("p", "shutter-name", show.text(ABSURD.counter)), make("p", "shutter-hours", show.text(ABSURD.hours)))
  desk.append(shutter)
  settle(shutter)
  document.body.classList.add("is-shut")
  play.shutter()
  await show.wait(show.isStill ? 0.1 : 0.7)
  show.chapter = "absurd"
  stage.show(hall)
  const tend = show.each(() => {
    hall.isStill = show.isStill
    hall.away = show.permits.has("closeness") ? 0 : 1
    hall.pointerX = clamp((show.hand.x / innerWidth) * 2 - 1, -1, 1)
    tool.isStill = show.isStill
  })
  const tool = new StampTool(show.front, show.hand, world.stamp, world.mark)
  tool.isOut = false
  show.hand.listen(true, show.text(ABSURD.counter))
  let canSpoil = true
  show.hand.onPress = () => {
    if (canSpoil && !show.hand.isKeyboard && tool.isOut) tool.spoil(show.hand.x, show.hand.y)
  }
  await show.wait(1.9)

  // Three sheets, one after the other, for a single no.
  tool.isOut = true
  show.whisper(ABSURD.stampHint, 7)
  // A form nobody answers goes away by itself.
  for (const [i, form] of ABSURD.forms.entries()) await stampPaper(show, tool, writeForm(show, form, TINTS[i]), desk, DARK_AFTER)
  await show.say(ABSURD.filed, 0.4)
  await show.hush()

  shutter.classList.remove("is-here")
  document.body.classList.remove("is-shut")
  play.shutter()
  loops.crowd.level = 0.3
  hall.heightGoal = 1
  await show.wait(1.4)
  await show.say(ABSURD.crowd, 1.2)
  await show.hush()
  shutter.remove()
  hall.heightGoal = 0
  play.bell()
  await show.wait(1.3)

  let hasBeenDark = false
  for (let i = 0; i < ABSURD.partners.length; ) {
    const slip = writeForm(show, { code: `${i + 1} / ${formatNumber(PARTNERS)}`, title: ABSURD.partners[i], body: { fr: "", en: "" } }, TINTS[(i + 1) % 3])
    slip.classList.add("is-slip")
    if (!(await stampPaper(show, tool, slip, desk, DARK_AFTER))) {
      if (hasBeenDark) {
        // Not a yes, not a word: this one leaves too.
        hall.advance()
        i++
        continue
      }
      hasBeenDark = true
      if (await sitInTheDark(show, hall)) {
        leave()
        return { way: "dark", cat: null }
      }
      continue
    }
    show.show(ABSURD.thanks[i])
    hall.advance()
    play.shuffle()
    i++
    show.whisper(fill(ABSURD.tally, i), 5)
    await show.wait(show.reading(show.text(ABSURD.thanks[i - 1])) * 0.8)
  }
  await show.say(ABSURD.pace)

  // The button that nobody ever sees.
  tool.isOut = false
  canSpoil = false
  document.body.classList.remove("is-handling")
  await show.say(ABSURD.runaway, -0.6)
  let hasHint = false
  await catchRunaway(show, desk, ABSURD.refuseAll, (seconds) => {
    if (seconds < 7 || hasHint) return
    hasHint = true
    show.whisper(ABSURD.tame, 8)
  })
  await show.say(ABSURD.caught)
  await show.hush()

  let answer = await insist(show, hall, desk, ABSURD.double, meansYes(2) ? "no" : "yes")
  if (answer !== "puzzled") answer = await insist(show, hall, desk, ABSURD.quadruple, meansYes(5) ? "no" : "yes", true)
  await show.say(answer === "puzzled" ? ABSURD.article : ABSURD.right, 0.3)

  await bringDownTheStamp(show, hall)
  await show.say(ABSURD.emptied)
  await show.until(() => hall.isEmpty, 7)
  hall.clear()
  hall.papers.count = 260
  tool.wipe()
  await show.hush()
  hall.heightGoal = 0
  await show.wait(1.3)

  const cat = await faceTheBanner(show, world, hall, desk)
  leave()
  return { way: "cat", cat }

  function leave(): void {
    tend()
    tool.put()
    show.hand.onPress = () => {}
    show.hand.listen(false)
    loops.crowd.level = 0
    desk.replaceChildren()
    desk.hidden = true
  }
}

/** The lights only believe in people who move. */
async function sitInTheDark(show: Show, hall: Hall): Promise<boolean> {
  loops.crowd.level = 0
  for (let i = 11; i >= 0; i--) {
    hall.neon = i / 12
    play.lamp()
    await show.wait(0.11)
  }
  document.body.classList.add("is-lightless")
  await show.say(ABSURD.lights)
  await show.hush()
  show.show(show.isAsking ? ABSURD.lightsAsk : ABSURD.lightsState)
  const { answer } = await show.choose({ ...(show.isAsking ? { yes: YES, no: NO } : { yes: ABSURD.lightsTake, no: ABSURD.lightsLeave }), patience: 15 })
  if (answer === "silence") await show.acceptSilence()
  document.body.classList.remove("is-lightless")
  if (answer === "yes") return true
  hall.neon = 1
  play.lamp()
  loops.crowd.level = 0.3
  await show.say(ABSURD.lightsBack)
  await show.hush()
  return false
}

/** Asks until the answer is the one that refuses, however it has to be said. */
async function insist(show: Show, hall: Hall, desk: HTMLElement, question: Line, right: "yes" | "no", isSwelling = false): Promise<"yes" | "no" | "puzzled"> {
  for (let mistakes = 1; ; mistakes++) {
    const answer = await askOnPaper(show, desk, question, YES, NO, ABSURD.puzzled, isSwelling ? "is-swelling" : "")
    if (answer === right || answer === "puzzled") return answer
    hall.quake(hall.gerard.group.position)
    play.bell()
    await show.say(ABSURD.trapped, 0.3)
    await show.say(ABSURD.untrapped)
    await show.hush()
    // Three times is no longer a mistake: the first article applies.
    if (mistakes === 3) return "puzzled"
  }
}

/** Hold to lift, let go to refuse everything at once. */
async function bringDownTheStamp(show: Show, hall: Hall): Promise<void> {
  const { stamp, verdict } = hall
  const { hand } = show
  hall.heightGoal = 1
  stamp.visible = true
  stamp.position.set(0, 190, -150)
  await show.glide(1.8, (u) => (stamp.position.y = lerp(190, 26, u)))
  show.show(ABSURD.hold)
  hand.listen(true, show.text(ABSURD.hold))
  let [height, speed, best] = [26, 0, 0]
  let isDown = false
  let hasSlammed = false
  const stop = show.each((dt) => {
    if (hasSlammed) return
    // Let go from high enough, nothing can hold it back.
    if (hand.isDown && !(isDown && speed > 0 && best > 0.72)) {
      isDown = true
      best = Math.min(1, best + dt * 0.62)
      speed = 0
      const strain = show.isStill ? 0 : Math.sin(show.now * 38) * best * 0.7
      height += (26 + best * 84 - height) * damping(6, dt)
      stamp.position.set(strain, height, -150)
      stamp.rotation.z = Math.sin(show.now * 3) * best * 0.05 * (show.isStill ? 0 : 1)
    } else if (isDown) {
      speed += 420 * dt
      height = Math.max(0, height - speed * dt)
      stamp.position.set(0, height, -150)
      stamp.rotation.z *= 0.9
      if (height > 0) return
      isDown = false
      if (best > 0.72) {
        hasSlammed = true
        return
      }
      // Not high enough: the first rows are only a little dusty.
      best = 0
      play.stamp()
      hall.quake(stamp.position)
      show.show(ABSURD.higher)
    } else {
      height += (26 - height) * damping(2.5, dt)
      stamp.position.y = height
    }
  })
  // It is heavy: after a while, it comes down by itself.
  await show.until(() => hasSlammed, SILENCE)
  hasSlammed = true
  stamp.position.set(0, 0, -150)
  stop()
  await show.hush()
  play.slam()
  hall.quake(stamp.position)
  loops.crowd.level = 0
  await show.wait(0.9)
  hall.dismiss()
  play.shuffle()
  verdict.visible = true
  await show.wait(0.5)
  await show.glide(1.5, (u) => (stamp.position.y = lerp(0, 200, u)), (u) => u * u)
  stamp.visible = false
}

async function hop(show: Show, hall: Hall, from: [number, number], to: [number, number], count: number): Promise<void> {
  const { gerard } = hall
  const { position } = gerard.group
  gerard.group.rotation.y = Math.atan2(to[0] - from[0], to[1] - from[1])
  for (let i = 0; i < count; i++) {
    const [a, b] = [i / count, (i + 1) / count]
    await show.glide(0.36, (u) => {
      const share = lerp(a, b, u)
      position.set(lerp(from[0], to[0], share), 0, lerp(from[1], to[1], share))
      gerard.hop = show.isStill ? 0 : Math.sin(u * Math.PI)
    }, (u) => u)
    gerard.hop = 0
    play.step()
    if (show.isStill) {
      position.set(to[0], 0, to[1])
      break
    }
    await show.wait(0.05)
  }
}

async function faceTheBanner(show: Show, world: World, hall: Hall, desk: HTMLElement): Promise<Meeting> {
  const { gerard } = hall
  const banner = new Banner(show, desk)
  while ((await banner.boast()) === "yes") await banner.celebrate()
  await banner.bargain()
  await banner.sulk()
  await banner.cry(desk)
  await show.say(ABSURD.banner.gerard, 0.2)

  // Somebody was behind all this, and nobody had asked them.
  gerard.group.visible = true
  await hop(show, hall, [34, -96], [9, -15], show.isStill ? 1 : 8)
  gerard.group.rotation.y = -0.35
  await show.say(ABSURD.gerard[0], 0.5)
  await banner.deflate()
  gerard.gazeX = -0.8
  gerard.gazeY = -0.4
  await show.say(ABSURD.gerard[1], 0.6)
  banner.element.classList.add("is-folded")
  play.paper()
  await show.wait(0.5)
  banner.remove()
  gerard.carry(true)
  gerard.gazeX = gerard.gazeY = 0
  await show.say(ABSURD.gerard[2], 0.3)
  await show.hush()

  // Closing time: the lights go, and the day was already going.
  show.show(ABSURD.closing)
  for (let i = 11; i >= 0; i--) {
    hall.neon = i / 12
    play.lamp()
    if (i === 8) {
      hall.duskGoal = 1
      show.chapter = "evening"
    }
    await show.wait(0.15)
  }
  await show.hush()
  hall.corner.visible = true
  const cat = await sitCat(show, world, hall)
  hall.lowGoal = 0.42
  hall.verdict.visible = false
  gerard.group.rotation.y = 0
  await hop(show, hall, [9, -15], [9.4, -37.5], 3)
  gerard.group.rotation.y = -0.4
  gerard.gazeY = -0.7
  await show.wait(0.5)
  hall.bowl.visible = true
  play.bowl()
  await show.say(ABSURD.bowl, 0.6)
  await show.hush()
  gerard.wave = 0.7
  gerard.gazeY = 0
  await show.wait(1.1)
  gerard.wave = 0
  hall.lowGoal = 1
  await hop(show, hall, [9.4, -37.5], [70, -120], show.isStill ? 1 : 10)
  gerard.group.visible = false
  return cat
}
