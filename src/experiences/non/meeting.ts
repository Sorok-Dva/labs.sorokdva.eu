import { Raycaster, Vector2, Vector3 } from "three"
import { clamp, damping, lerp } from "../../shared/math.ts"
import { byId } from "../../shared/page.ts"
import { createRandom, randomSeed } from "../../shared/random.ts"
import { DAWN_COAT, EVENING_COAT } from "./cat/coat.ts"
import { CatMind, type Hand as CatHand, type Mood, type Territory, type Verdict } from "./cat/mind.ts"
import { Prints } from "./cat/prints.ts"
import { CatRig } from "./cat/rig.ts"
import type { Way } from "./compass.ts"
import { CORNER, Hall } from "./hall.ts"
import { type Hill, STONE } from "./hill.ts"
import { drawPalm, LENGTH, TIP } from "./palm.ts"
import type { Show } from "./show.ts"
import { loops, play } from "./sound.ts"
import { CAT } from "./words.ts"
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

/** Length of a hand, in decimetres. */
const HAND = 1.9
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
  let isOffered = false
  let hasMet = false
  /** Nobody holds out a hand before having seen the cat. */
  let since = 0
  let lastTap = -10
  /** Where the hand comes from: the side the cat is not on. */
  let reach = 0
  let scale = 60
  let side = 1
  let lean = 0.62

  const tend = show.each((dt) => {
    since += isOffered ? dt : 0
    place.isStill = show.isStill
    if (isOffered) place.pointerX = 0
    const { camera } = place
    ray.setFromCamera(screen.set((hand.x / innerWidth) * 2 - 1, 1 - (hand.y / innerHeight) * 2), camera)
    const { origin, direction } = ray.ray
    aim.copy(direction).multiplyScalar((land.depth - origin.z) / direction.z).add(origin)
    aim.x = clamp(aim.x, -land.reach - 0.6, land.reach + 0.6)
    aim.y = clamp(aim.y, 0.55 + (isHall ? 0 : place.ground(aim.x, land.depth)), 5)
    const speed = felt.isOut && dt > 0 ? felt.at.distanceTo(aim) / dt : 0
    felt.speed += (Math.min(speed, 90) - felt.speed) * damping(12, dt)
    felt.at.copy(aim)
    felt.isOut = isOffered && since > 1.2 && hand.isOut
    felt.pokes = isOffered ? hand.takePokes() : 0
    // Holding out a finger or a key is how the hand comes. Tapping again and again is something else.
    if (felt.pokes && (hand.isTouch || hand.isKeyboard)) {
      if (show.now - lastTap > 0.9) felt.pokes = 0
      lastTap = show.now
    }
    // Before that, it has all its time.
    if (!hasMet) mind.age = Math.min(mind.age, 20)
    rig.update(dt, mind.update(dt, felt))
    body.pose(rig.joints, rig.face)
    const day = isHall ? 1 : 0.12 + place.day * 0.88
    body.shine(place.light.multiplyScalar(day), (isHall ? 0.75 : 0.6) * day)
    loops.purring.level = mind.purr * 0.85
    // Size of a decimetre at the depth of the hand.
    scale = innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.position.z - land.depth))
    document.body.classList.toggle("is-handling", isOffered && !hand.isTouch)
  })

  const palm = drawPalm()
  const dropHand = show.front.add(({ context, width, height }, dt) => {
    reach += ((felt.isOut ? 1 : 0) - reach) * (show.isStill ? 1 : damping(felt.isOut ? 6 : 4, dt))
    if (reach < 0.01) return
    const size = (HAND * scale) / LENGTH
    // The arm comes from the bottom of the page, and leans like an arm does.
    // It comes from one side of the page, and stays the same hand.
    if (reach < 0.06) side = hand.x < width / 2 ? -1 : 1
    lean += (side * 0.62 - lean) * (show.isStill ? 1 : damping(5, dt))
    const breath = show.isStill ? 0 : Math.sin(show.now * 1.4) * 1.5
    context.translate(hand.x, hand.y + breath + (1 - reach) * (height - hand.y + LENGTH * size))
    context.rotate(-lean)
    context.scale(-side * size, size)
    context.drawImage(palm, -TIP.x, -TIP.y)
  })

  const photographs = new Map<string, HTMLCanvasElement>()
  const photograph = (): void => {
    for (const [width, height] of PICTURES) photographs.set(`${width}x${height}`, world.stage.photograph(width, height))
  }

  return {
    async meet() {
      await show.say(CAT.noButtons, 0.4)
      await show.hush()
      hand.listen(true, show.text(CAT.help))
      hand.takePokes()
      isOffered = hasMet = true
      mind.age = 0
      if (hand.isKeyboard) show.whisper(CAT.keys, 7)
      else if (hand.isTouch || matchMedia("(pointer: coarse)").matches) show.whisper(CAT.finger, 6)
      let hasSaid = false
      await show.until(() => {
        if (mind.mood === "refusing" && mind.isResting && mind.since > 3 && !hasSaid) {
          hasSaid = true
          show.whisper(CAT.declined, 5)
        }
        // One look at it while it is there, to be taken away by those who want to.
        if (!photographs.size && mind.isResting && mind.since > 7) photograph()
        return mind.isDone
      })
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
      tend()
      dropHand()
      loops.purring.level = 0
      body.group.removeFromParent()
      document.body.classList.remove("is-handling")
    },
  }
}
