import { Raycaster, Vector2, Vector3 } from "three"
import { clamp, damping, lerp, smoothstep } from "../../shared/math.ts"
import { byId } from "../../shared/page.ts"
import { createRandom, randomSeed } from "../../shared/random.ts"
import { Arm } from "./arm.ts"
import { DAWN_COAT, EVENING_COAT } from "./cat/coat.ts"
import { CatMind, type Hand as CatHand, type Mood, type Territory, type Verdict } from "./cat/mind.ts"
import { Prints } from "./cat/prints.ts"
import { CatRig } from "./cat/rig.ts"
import type { Way } from "./compass.ts"
import { CORNER, Hall } from "./hall.ts"
import { type Hill, STONE } from "./hill.ts"
import type { Show } from "./show.ts"
import { loops, play } from "./sound.ts"
import { CAT, type Line } from "./words.ts"
import type { World } from "./world.ts"

/** How a way ends: with the cat, or in the other way. */
export type Outcome = { way: "cat"; cat: Meeting } | { way: Way; cat: null }

export interface Meeting {
  /** Holds out the visitor's hand, and waits until the cat has decided. */
  meet(): Promise<Verdict>
  readonly verdict: Verdict
  mind: CatMind
  rig: CatRig
  place: Hall | Hill
  /** Pictures taken while the cat was there, by width and height. */
  photographs: Map<string, HTMLCanvasElement>
  /** Looks at the cat, and only at the cat. */
  comeCloser(): void
  /** The hand goes back, and the cat is left alone. */
  withdraw(): void
  /** Stops everything, before another visit. */
  end(): void
}

/** Length of a hand that hangs, in decimetres. */
const HAND = 1.45
/** How far a hand can go in a second when somebody taps somewhere else, in decimetres. */
const GLIDE = 10
/** Seconds before the visitor may leave the cat alone, and between two sentences. */
const LONG_ENOUGH = 7
const SPOKEN = 1.7
/** How loose the fingers are: they only open for a caress. */
const CURL: Partial<Record<Mood, number>> = { sniffing: 0.55, rubbing: 0.25, settled: 0.25 }
const PICTURES = [[1080, 1350], [1080, 1920]] as const

/** The cat was already there. It looks elsewhere until somebody holds out a hand. */
export async function sitCat(show: Show, world: World, place: Hall | Hill): Promise<Meeting> {
  const { hand } = show
  const isHall = place instanceof Hall
  const body = await world.seatCat(place)
  const random = createRandom(randomSeed())
  const rig = new CatRig(isHall ? place.ground : place.perch)
  const land: Territory = isHall
    ? { perch: { at: new Vector3(-3.3, 0, CORNER + 0.1), heading: 0.5, landing: new Vector3(0.7, 0, CORNER + 2.4) }, depth: CORNER + 2.4, reach: 6.2, block: { x: -3.6, z: CORNER, radius: 2.5 } }
    : { perch: { at: new Vector3(place.stone.position.x + 0.35, 0, place.stone.position.z + 0.5), heading: 0.5, landing: new Vector3(place.stone.position.x + 3.8, 0, place.stone.position.z + 3.4) }, depth: 0.5, reach: 6.6, block: { x: place.stone.position.x, z: place.stone.position.z, radius: STONE + 0.1 } }
  const mind = new CatMind(rig, land, random)
  mind.onSound = (sound) => play[sound]()
  // On snow the steps are hollows. In the hall they are the ink of the great refusal.
  const prints = new Prints(isHall ? "#6b3f7f" : "#8c7cc0", isHall ? 1.15 : 1.25)
  place.scene.add(prints.mesh)
  rig.onStep = (at, heading) => prints.add(at, heading, isHall ? 0.06 : place.ground(at.x, at.z))
  body.dress(isHall ? EVENING_COAT : DAWN_COAT)
  body.group.visible = true

  const told = byId("told")
  let lastTold: Mood | null = null
  mind.onMood = (mood) => {
    if (mood === lastTold) return
    lastTold = mood
    told.textContent = show.text(CAT.moods[mood])
    show.stage?.refresh()
  }

  const felt: CatHand = { isOut: false, at: new Vector3(0, 1.2, land.depth), speed: 0, pokes: 0 }
  const ray = new Raycaster()
  const screen = new Vector2()
  const aim = new Vector3()
  /** Where the hand is on the page. It follows whoever moves it, a little later. */
  const held = { x: hand.x, y: hand.y }
  /** Where it is seen: always within reach of the cat, never lower than its paws. */
  const seen = new Vector3()
  /** A finger does not have to stay down: a hand that was held out once stays there. */
  let isPlaced = false
  const button = byId<HTMLButtonElement>("leave")
  let isOverButton = false
  button.onpointerenter = () => (isOverButton = true)
  button.onpointerleave = () => (isOverButton = false)
  let isOffered = false
  let hasMet = false
  /** Nobody holds out a hand before having seen the cat. */
  let since = 0
  let lastTap = -10
  let pokedAt = -10
  let reach = 0
  let scale = 60

  const tend = show.each((dt) => {
    since += isOffered ? dt : 0
    place.isStill = show.isStill
    if (isOffered) place.pointerX = 0
    const { camera } = place
    const isLight = !hand.isTouch && !hand.isKeyboard
    // Asked as presses: a quick tap can begin and end between two pictures.
    const presses = isOffered ? hand.takePokes() : 0
    if (presses && !isLight && !isPlaced) {
      isPlaced = true
      // It comes out where the finger is, and has not crossed anything.
      ;[held.x, held.y] = [hand.x, hand.y]
    }
    const gap = Math.hypot(hand.x - held.x, hand.y - held.y)
    const follow = Math.min(gap * damping(isLight ? 16 : 7, dt), isLight ? Infinity : GLIDE * scale * dt)
    if (gap > 0.01) [held.x, held.y] = [held.x + ((hand.x - held.x) / gap) * follow, held.y + ((hand.y - held.y) / gap) * follow]
    ray.setFromCamera(screen.set((held.x / innerWidth) * 2 - 1, 1 - (held.y / innerHeight) * 2), camera)
    const { origin, direction } = ray.ray
    aim.copy(direction).multiplyScalar((land.depth - origin.z) / direction.z).add(origin)
    aim.x = clamp(aim.x, -land.reach - 0.6, land.reach + 0.6)
    aim.y = clamp(aim.y, 0.55 + (isHall ? 0 : place.ground(aim.x, land.depth)), 5)
    seen.copy(aim).project(camera)
    const speed = felt.isOut && dt > 0 ? felt.at.distanceTo(aim) / dt : 0
    felt.speed += (Math.min(speed, 90) - felt.speed) * damping(12, dt)
    felt.at.copy(aim)
    felt.isOut = isOffered && since > 0.5 && !isOverButton && (isLight || isPlaced)
    felt.pokes = presses
    // A tap holds out the hand, or moves it. Tapping again and again is something else.
    if (felt.pokes && (hand.isTouch || hand.isKeyboard)) {
      if (show.now - lastTap > 0.9) felt.pokes = 0
      lastTap = show.now
    }
    if (felt.pokes) pokedAt = show.now
    // Before that, it has all its time.
    if (!hasMet) mind.age = Math.min(mind.age, 5)
    rig.update(dt, mind.update(dt, felt))
    body.pose(rig.joints, rig.face)
    const day = isHall ? 1 : 0.12 + place.day * 0.88
    body.shine(place.light.multiplyScalar(day), (isHall ? 0.75 : 0.6) * day)
    loops.purring.level = mind.purr * 0.85
    // Size of a decimetre at the depth of the hand.
    scale = innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.position.z - land.depth))
    document.body.classList.toggle("is-handling", isOffered && isLight && !isOverButton)
  })

  const arm = new Arm()
  const dropHand = show.front.add(({ context, width, height }, dt) => {
    reach += ((felt.isOut ? 1 : 0) - reach) * (show.isStill ? 1 : damping(felt.isOut ? 6 : 4, dt))
    const isStroking = mind.mood === "settled" && felt.speed > 0.6 && felt.at.distanceTo(rig.front) < 4
    const curl = isStroking ? 0 : (CURL[mind.mood] ?? 0.4)
    arm.draw(context, { x: ((seen.x + 1) / 2) * width, y: ((1 - seen.y) / 2) * height, size: HAND * scale, width, height, reach: smoothstep(0, 1, reach), curl, isStill: show.isStill }, dt)
  })

  const photographs = new Map<string, HTMLCanvasElement>()
  const photograph = (): void => {
    for (const [width, height] of PICTURES) photographs.set(`${width}x${height}`, world.stage.photograph(width, height))
  }

  return {
    async meet() {
      await show.say(CAT.turn, 0.5)
      await show.hush()
      hand.listen(true, show.text(CAT.help))
      hand.takePokes()
      isOffered = hasMet = true
      mind.age = 0
      document.body.classList.add("is-meeting")
      const offer = hand.isKeyboard ? CAT.offer.keys : hand.isTouch || matchMedia("(pointer: coarse)").matches ? CAT.offer.touch : CAT.offer.mouse
      show.show(offer)

      // The cat never speaks. What it does is written, one thing at a time, and long enough to be read.
      let spoken: Line = offer
      let spokenAt = show.now
      let speaking = Promise.resolve()
      let isLeft = false
      const sign = (): Line => {
        if (show.now - pokedAt < 2.2) return CAT.poked
        const { mood } = mind
        if (mood === "perched" || mood === "leaving" || !(felt.isOut || mind.verdict)) return offer
        if (mood === "doubting" && mind.isAlarmed) return CAT.tooFast
        if (mood === "watching" && mind.since > 2) return offer
        return CAT.signs[mood]
      }
      const read = show.each(() => {
        const line = sign()
        if (line !== spoken && show.now - spokenAt > SPOKEN) {
          ;[spoken, spokenAt] = [line, show.now]
          speaking = show.hush().then(() => show.show(line))
        }
        const isDecided = mind.verdict !== null && mind.isResting
        if (button.hidden && (isDecided || since > LONG_ENOUGH)) button.hidden = false
        const label = show.text(isDecided ? CAT.goOn : CAT.leave)
        if (button.textContent !== label) button.textContent = label
      })
      button.onclick = () => (isLeft = true)
      await show.until(() => {
        // One look at it while it is there, to be taken away by those who want to.
        if (!photographs.size && mind.isResting && mind.since > 3) photograph()
        return mind.isDone || isLeft
      })
      read()
      await speaking
      await show.hush()
      document.body.classList.remove("is-meeting")
      button.hidden = true
      isOverButton = false
      if (isLeft) mind.leaveAlone()
      if (!photographs.size) photograph()
      return mind.verdict ?? "apart"
    },
    get verdict() {
      return mind.verdict ?? "apart"
    },
    mind,
    rig,
    place,
    photographs,
    comeCloser() {
      // The reasons are above it, both answers on the bare ground below.
      const height = (isHall ? place.ground(rig.front.x, rig.front.z) : place.perch(rig.front.x, rig.front.z) - place.ground(rig.front.x, rig.front.z)) + 1.1
      if (isHall) place.followGoal.set(rig.front.x, height > 2 ? height + 0.8 : height - 1.5, height > 2 ? 9 : -3)
      else {
        // The stone never stands behind the words: either the cat is far from it, or the view goes back until it fits below them.
        const isStoneNear = Math.abs(place.stone.position.x - rig.front.x) < lerp(12, 5, place.portrait)
        place.eyeGoal = rig.front.x
        place.backGoal = height > 2 || isStoneNear ? 25 : 15.5
        place.liftGoal = height > 2 ? height - 0.3 : isStoneNear ? lerp(1.3, 0.4, place.portrait) : 0
        place.tiltGoal = lerp(-0.12, 0.03, place.portrait)
      }
    },
    withdraw() {
      isOffered = false
      hand.listen(false)
      document.body.classList.remove("is-handling")
    },
    end() {
      button.hidden = true
      document.body.classList.remove("is-meeting")
      tend()
      dropHand()
      loops.purring.level = 0
      body.group.removeFromParent()
      document.body.classList.remove("is-handling")
    },
  }
}
