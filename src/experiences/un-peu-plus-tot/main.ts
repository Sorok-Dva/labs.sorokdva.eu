import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { compare, recordOnce } from "../../shared/community.ts"
import { reach } from "../../shared/follow.ts"
import { formatNumber, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, reducedMotion, startLoop } from "../../shared/loop.ts"
import { clamp, damping, lerp, smoothstep } from "../../shared/math.ts"
import { byId, setAwayTitle } from "../../shared/page.ts"
import { randomSeed } from "../../shared/random.ts"
import { offerShare } from "../../shared/share.ts"
import { describe } from "../../shared/standings.ts"
import { playBetween, playTurning } from "./box.ts"
import { GROUND } from "./colors.ts"
import { paintPage, paintPile } from "./flat.ts"
import { type Hint, hintFor } from "./guide.ts"
import { Life, type Page, SECONDS } from "./life.ts"
import { Solid } from "./solid.ts"

mountChrome({
  slug: "un-peu-plus-tot",
  title: t("Un peu plus tôt", "A little earlier"),
  hasSound: true,
  notice: [
    t(
      "Bougez la souris, un doigt ou les flèches du clavier : c’est tout. Un clic, ou la barre d’espace, lance un cercle. Au bout de 42 secondes, la page se tourne, puis se relit toute seule, vers le passé ou vers le futur. Vous pouvez marcher autour, et tenir « maintenant » dans la main.",
      "Move the mouse, a finger or the arrow keys: that is all. A click, or the space bar, sends out a ring. After 42 seconds, the page turns, then reads itself again, towards the past or towards the future. You can walk around it, and hold “now” in your hand.",
    ),
    t(
      "Le bloc est l’empilement de ce que vous avez fait, à raison de trente tranches par seconde. Une seule retouche : les gestes brusques y sont arrondis et étirés, sinon le fil casserait. La page du début n’en était que la dernière tranche. En 1908, Hermann Minkowski a donné un nom à la longue forme que chacun laisse ainsi dans l’espace et le temps : une ligne d’univers.",
      "The block is what you did, piled up, thirty slices per second. There is one touch-up: abrupt gestures are rounded off and stretched, or the thread would break. The page you started on was only the latest slice. In 1908, Hermann Minkowski gave a name to the long shape each of us leaves in space and time: a world-line.",
    ),
    t(
      "Ce qui est établi : deux personnes qui se déplacent l’une par rapport à l’autre ne découpent pas ce bloc selon le même « maintenant ». Ce qui est une interprétation, et se discute toujours : que le passé et l’avenir existent autant que le présent. Quant à savoir pourquoi vous sentez le temps passer, la physique ne le dit pas. Einstein avouait que cette question l’inquiétait.",
      "What is established: two people moving relative to each other do not cut this block along the same “now”. What is an interpretation, and still debated: that the past and the future exist as much as the present. As for why you feel time passing, physics does not say. Einstein admitted that the question worried him.",
    ),
    t(
      "En mars 1955, il écrit à la famille de son ami Michele Besso, qui vient de mourir, que la séparation entre passé, présent et futur n’est qu’une illusion, même tenace. Il meurt quatre semaines plus tard.",
      "In March 1955, he wrote to the family of his friend Michele Besso, who had just died, that the separation between past, present and future is only an illusion, however tenacious. He died four weeks later.",
    ),
    t(
      "Le petit bleu n’est qu’un bout de programme : curieux, craintif, joueur, et il tourne autour de ce qui s’arrête. En 1944, Fritz Heider et Marianne Simmel ont montré à 34 personnes un film où bougent deux triangles et un rond. 33 y ont vu des êtres animés.",
      "The little blue one is only a bit of code: curious, easily frightened, playful, and it goes round whatever stops. In 1944, Fritz Heider and Marianne Simmel showed 34 people a film of two triangles and a disc moving about. 33 of them saw living beings.",
    ),
    t("Vos gestes ne quittent pas cette page. Le registre du cabinet n’en retient qu’un nombre : les secondes passées ensemble, la première fois.", "Your gestures never leave this page. The cabinet’s register only keeps one number: the seconds spent together, the first time."),
  ],
})
setAwayTitle("Tout s’est arrêté", "Everything has stopped")

const canvas = byId<HTMLCanvasElement>("stage")
const told = byId("told")
const headline = byId("headline")
const detail = byId("detail")
const crowd = byId("crowd")
const thread = byId("thread")
const actions = byId("actions")
const now = byId<HTMLInputElement>("now")
const page = byId<HTMLCanvasElement>("page")
const left = byId("left")
const reader = byId("reading")
canvas.ariaLabel = t(
  "Une page claire, vue de dessus. Les flèches déplacent votre disque, la barre d’espace lance un cercle.",
  "A pale page, seen from above. The arrow keys move your disc, the space bar sends out a ring.",
)
now.ariaLabel = t("Maintenant", "Now")

/** Seconds the page takes to turn. */
const TURNING = reducedMotion ? 0 : 4.2
/** Once it has turned: when the sheet goes back to them, and when it gets there. */
const BACK_AT = 3.4
const BACK_FOR = reducedMotion ? 0 : 3.6
const HANDLE_AT = BACK_AT + BACK_FOR + 1.4
const QUIET = 13
/** Seconds read in one second. */
const PACE = 3.2
/** Seconds the reading waits at each end before it goes the other way. */
const REST = 3.6
const isFinger = matchMedia("(pointer: coarse)").matches

const HINTS: Record<Hint, string> = {
  arrives: t("Quelqu’un vient vous voir.", "Somebody is coming to see you."),
  still: t("Il n’ose pas. Ne bougez plus.", "It does not dare. Keep still."),
  turning: t("Voilà. Il reste.", "There. It is staying."),
  call: isFinger ? t("Il s’éloigne. Touchez la page, il entend.", "It wanders off. Tap the page, it can hear.") : t("Il s’éloigne. Cliquez, il entend.", "It wanders off. Click, it can hear."),
  answers: t("Il répond.", "It answers."),
  tag: t("Il veut jouer. Attrapez-le !", "It wants to play. Catch it!"),
  one: t("Et de un !", "That’s one!"),
  two: t("Et de deux !", "That’s two!"),
  three: t("Et de trois !", "That’s three!"),
  hide: t("Il se cache. Où ça ?", "It is hiding. Where?"),
  found: t("Trouvé !", "Found!"),
  draw: t("Dessinez quelque chose. Il suit.", "Draw something. It follows."),
  faster: t("Plus vite !", "Faster!"),
  unanswered: t("Personne ne répond.", "Nobody answers."),
  away: t("Il ne reviendra pas sur cette page.", "It will not come back to this page."),
  onward: t("Continuez. Rien ne se perd.", "Go on. Nothing is lost."),
  late: t("Quelqu’un d’autre arrive.", "Somebody else is coming."),
}
const NOT_GONE = t("Le petit bleu n’a pas disparu.\nIl est un peu plus tôt.", "The little blue one is not gone.\nIt is a little earlier.")

type Phase = "waiting" | "living" | "outside"
let phase: Phase = "waiting"
let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let life: Life
/** Seconds since the page began to turn, or since it opened. */
let since = 0
let ahead = 0
let second = 0
let hasHeld = false
let heldFor = 0
let isTold = false
let lives = 0
let firstTogether = 0
let quality = 1
/** More room for words once the last ones have been said. */
let crowding = 0
/** The block sways a little until somebody takes it in hand. */
let sway = 0
let hasTurned = false
let hint: Hint | null = null
/** Which way the block is being read: -1 towards the past, 1 towards the future, 0 when nobody reads it. */
let reading: -1 | 0 | 1 = 0
let lastWay: -1 | 1 = -1
/** The page reads by itself, one way then the other, until somebody takes over. */
let isAutomatic = false
let resting = 0
/** Lets the eye turn a little while it rides along. */
let wave = 0
let slowness = 0
let wasDrawn = ""
const goal = { x: 0, y: 0 }
const held = new Set<string>()

let solid: Solid | null = null
let context: CanvasRenderingContext2D | null = null
try {
  solid = new Solid(canvas)
} catch {
  // No 3D here: the same slices are laid out by hand.
  context = canvas.getContext("2d")
}

/** The page is as large as the window, and stays that way for a whole life. */
function measurePage(): Page {
  const aspect = clamp(size.width / size.height, 0.42, 2.4)
  return aspect >= 1 ? { width: aspect, height: 1 } : { width: 1, height: 1 / aspect }
}

/** Half of what the window shows of the page, from top to bottom. */
const halfHeight = (): number => Math.min(life.page.height, life.page.width / (size.width / size.height))

function toPage(x: number, y: number): { x: number; y: number } {
  const half = halfHeight()
  return { x: ((x / size.width) * 2 - 1) * half * (size.width / size.height), y: (1 - (y / size.height) * 2) * half }
}

function say(title: string, text = ""): void {
  if (title && title !== headline.textContent && !reducedMotion) headline.animate([{ opacity: 0, translate: "0 0.25em" }, { opacity: 1, translate: "0 0" }], { duration: 260, easing: "ease-out" })
  headline.textContent = title
  detail.textContent = text
  headline.classList.toggle("is-visible", title !== "")
  detail.classList.toggle("is-visible", text !== "")
}

const tell = (text: string): void => void (told.textContent = text)

function begin(): void {
  life = new Life(randomSeed(), measurePage(), isFinger ? 0.12 : 0.085)
  phase = "waiting"
  since = ahead = second = heldFor = 0
  hasHeld = isTold = hasTurned = isAutomatic = false
  hint = null
  resting = wave = 0
  read(0)
  if (solid) solid.veil = solid.ride = 0
  circledAt = -Infinity
  life.place(goal.x, goal.y)
  document.body.classList.remove("is-outside", "is-held")
  actions.hidden = page.hidden = reader.hidden = true
  now.disabled = true
  crowd.textContent = ""
  crowd.classList.remove("is-visible")
  thread.style.setProperty("--end", String(life.end / SECONDS))
  thread.style.setProperty("--lived", "0")
  left.textContent = `${SECONDS} s`
  say(lives ? t("Cette fois, vous savez ce que veut dire l’encoche.", "This time, you know what the notch means.") : "")
  solid?.open(life.page)
  solid?.warm(life)
}

function start(): void {
  if (phase !== "waiting") return
  if (!lives) say("")
  phase = "living"
  since = 0
}

/** What is said to those who cannot see it, as it happens. */
function narrate(from: number): void {
  const spoken: Partial<Record<string, string>> = {
    arrival: t("Un petit disque bleu arrive et vous regarde de loin.", "A small blue disc arrives and watches you from afar."),
    fright: t("Un geste brusque : il s’écarte.", "An abrupt gesture: it moves away."),
    reached: t("Votre cercle l’a touché. Il vient voir.", "Your ring has reached it. It comes to see."),
    late: t("Un petit disque rose vient d’apparaître au bord de la page.", "A small pink disc has just appeared at the edge of the page."),
  }
  for (const event of life.events.slice(from)) {
    const text = spoken[event.kind]
    if (text) tell(text)
  }
}

let circledAt = -Infinity
function liveOn(dt: number): void {
  const dx = Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"))
  const dy = Number(held.has("ArrowUp")) - Number(held.has("ArrowDown"))
  const { width, height } = life.page
  goal.x = clamp(goal.x + dx * 1.35 * dt, -width, width)
  goal.y = clamp(goal.y + dy * 1.35 * dt, -height, height)
  ahead += dt
  const known = life.events.length
  const before = life.second
  while (ahead >= 1 / 60) {
    life.live(goal)
    ahead -= 1 / 60
  }
  second = life.second
  playBetween(life.events.slice(known), before, second)
  narrate(known)
  if (!lives) guide()
  if (lives && life.isCircling && second > circledAt + 9) {
    circledAt = second
    tell(t("Il tourne autour de vous.", "It is going round you."))
  }
  if (before < life.end && second >= life.end) {
    reach("alone")
    tell(t("Le petit disque bleu s’est arrêté. Il n’est plus sur la page.", "The small blue disc has stopped. It is no longer on the page."))
  }
  if (before < 12 && second >= 12) reach("company")
  if (lives && second > 5) say("")
  thread.style.setProperty("--lived", String(second / SECONDS))
  left.textContent = `${Math.ceil(SECONDS - second)} s`
  if (life.isOver) stepOut()
}

/** The first time, there always is something to try. The second time, they know. */
function guide(): void {
  const next = hintFor(life)
  if (next === hint) return
  hint = next
  say(next ? HINTS[next] : "")
}

function stepOut(): void {
  phase = "outside"
  since = 0
  second = SECONDS
  held.clear()
  document.body.classList.add("is-outside")
  say("")
  solid?.shape(life)
  if (solid) solid.pose = { ...solid.rest }
  playTurning()
  reach("outside")
  if (lives++) return
  firstTogether = life.together
  recordOnce("time-together", life.together)
}

const seconds = (value: number): string => {
  const whole = Math.round(value)
  return t(`${formatNumber(whole)} seconde${whole > 1 ? "s" : ""}`, `${formatNumber(whole)} second${whole === 1 ? "" : "s"}`)
}

/** The page has turned: a few sentences, one after the other, and only then something to do. */
function tellOutside(before: number): void {
  const passes = (moment: number): boolean => before < moment && since >= moment
  if (passes(TURNING * 0.72 + 0.01)) {
    say(t("Ici, rien ne bouge.\nVous mesurez 42 secondes.", "Nothing moves here.\nYou are 42 seconds long."))
    tell("")
  }
  if (passes(TURNING + BACK_AT)) say("")
  if (passes(TURNING + BACK_AT + BACK_FOR * 0.6 + 0.02)) say(NOT_GONE)
  if (passes(TURNING + HANDLE_AT)) {
    document.body.classList.add("is-held")
    now.disabled = false
    page.hidden = reader.hidden = false
    paintInset()
    // Nobody has to ask: it reads itself again, starting with the past.
    if (!hasHeld && !reducedMotion) {
      isAutomatic = true
      read(-1)
      say("")
    }
  }
  if (!isTold && since > TURNING + HANDLE_AT && (heldFor > 2.5 || (!isAutomatic && since > TURNING + HANDLE_AT + QUIET))) tellEnd()
}

/** Starts reading one way or the other, or stops. */
function read(way: -1 | 0 | 1): void {
  reading = way
  resting = 0
  if (way) lastWay = way
  // From one end, there is only one way to go: start again from the other end.
  if (way < 0 && second <= 0) second = SECONDS
  if (way > 0 && second >= SECONDS) second = 0
  byId("past").ariaPressed = String(way < 0)
  byId("future").ariaPressed = String(way > 0)
}

/** Somebody has a preference: the page stops deciding. */
function takeOver(way: -1 | 0 | 1): void {
  isAutomatic = false
  hasHeld = true
  read(way)
}

/** Slower where something happens: when the blue one stops, and at the very end. */
const paceAt = (at: number): number => Math.min(lerp(0.8, PACE, smoothstep(0.2, 2.4, Math.abs(at - life.end))), lerp(1, PACE, smoothstep(0, 2, SECONDS - at)))

function readOn(dt: number): void {
  if (resting) {
    resting = Math.max(0, resting - dt)
    if (!resting && isAutomatic) read(second <= 0 ? 1 : -1)
  }
  if (!reading) return
  const before = second
  const next = clamp(second + reading * paceAt(second) * dt, 0, SECONDS)
  moveNow(next)
  if (isAutomatic && !isTold && !firstLifeIsOver()) caption(before, next)
  if (next > 0 && next < SECONDS) return
  const wasAutomatic = isAutomatic
  read(0)
  if (!wasAutomatic) return
  resting = REST
  if (!isTold) tellEnd()
}

const firstLifeIsOver = (): boolean => lives > 1

/** A few words as the sheet goes back over what they did. */
function caption(from: number, to: number): void {
  const firstCatch = life.events.find(({ kind }) => kind === "caught")
  for (const event of life.events) {
    if (event.second > from || event.second <= to) continue
    if (event.kind === "found") say(t("Là, il se cachait.", "There, it was hiding."))
    if (event === firstCatch) say(t("Là, vous l’attrapez.", "There, you catch it."))
    if (event.kind === "arrival") say(t("Là, il arrive.", "There, it arrives."))
  }
}

function tellEnd(): void {
  isTold = true
  const { together } = life
  if (lives > 1) {
    const title = t(`La première fois, ${seconds(firstTogether)} ensemble. Cette fois, ${formatNumber(Math.round(together))}.`, `The first time, ${seconds(firstTogether)} together. This time, ${formatNumber(Math.round(together))}.`)
    const change = together - firstTogether
    say(
      title,
      change > 2
        ? t("Rien n’avait changé, sauf ce que vous saviez.", "Nothing had changed, except what you knew.")
        : change < -2
          ? t("Vous saviez. Cela n’oblige à rien.", "You knew. That does not oblige you to anything.")
          : t("Vous saviez, et cela n’a presque rien changé.", "You knew, and it changed almost nothing."),
    )
  } else {
    const share =
      together < 1
        ? t("Vous vous êtes à peine croisés. Vu d’ici, c’était pourtant juste à côté.", "You hardly met. Seen from here, it was right next door, though.")
        : t(`Vous avez passé ${seconds(together)} ensemble. Vues d’ici, elles y sont toujours.`, `You spent ${seconds(together)} together. Seen from here, they are still there.`)
    say(
      NOT_GONE,
      `${share} ${t("La fin aussi y était déjà : tirée au sort avant votre premier geste, c’est l’encoche bleue sur la ligne.", "So was the end, all along: drawn before your first gesture, it is the blue notch on the line.")}`,
    )
    void compare("time-together", together).then((standing) => {
      if (lives > 1 || phase !== "outside") return
      crowd.textContent = describe("time-together", standing) ?? ""
      crowd.classList.add("is-visible")
    })
  }
  actions.hidden = false
  reach("held")
  if (lives > 1) reach("again")
}

function goOutside(dt: number): void {
  const before = since
  since += dt
  if (hasHeld) heldFor += dt
  const from = TURNING + BACK_AT
  if (since >= from && before < from + BACK_FOR + 0.1 && !hasHeld) {
    const share = BACK_FOR ? clamp((since - from) / BACK_FOR, 0, 1) : 1
    moveNow(lerp(SECONDS, life.end - 3, smoothstep(0, 1, share)))
  }
  tellOutside(before)
  readOn(dt)
  if (!solid) return
  const isReading = reading !== 0 || (resting > 0 && isAutomatic)
  const isRiding = isReading && !reducedMotion
  solid.veil = reducedMotion ? Number(isReading) : lerp(solid.veil, Number(isReading), damping(2.6, dt))
  solid.ride = lerp(solid.ride, Number(isRiding), damping(isRiding ? 1.3 : 2, dt))
  if (solid.veil < 0.002) solid.veil = 0
  if (solid.ride < 0.0005) solid.ride = 0
  // Words need room: the eye steps back once there is something to read.
  solid.closeness = lerp(0.6, 0.84, crowding)
  wave = lerp(wave, isRiding && !hasTurned ? Math.sin((second / SECONDS) * Math.PI * 3) * 15 : 0, damping(1.1, dt))
}

function moveNow(next: number): void {
  if (Math.abs(next - second) < 1e-4) return
  playBetween(life.events, second, next)
  second = next
  now.value = String(next)
  const isThere = next >= 2.5 && next < life.end
  now.ariaValueText = `${seconds(next)}, ${isThere ? t("le petit bleu est là", "the little blue one is there") : t("le petit bleu n’est pas là", "the little blue one is not there")}`
  thread.style.setProperty("--lived", String(next / SECONDS))
  if (!page.hidden) paintInset()
}

function paintInset(): void {
  const { width, height } = life.page
  const ratio = Math.min(2, devicePixelRatio || 1)
  const across = Math.round(page.clientWidth * ratio)
  const down = Math.round((across * height) / width)
  if (!across) return
  if (page.width !== across || page.height !== down) Object.assign(page, { width: across, height: down })
  paintPage(page.getContext("2d")!, { x: 0, y: 0, width: across, height: down }, life, second)
}

now.addEventListener("input", () => {
  takeOver(0)
  moveNow(Number(now.value))
})
for (const [id, way] of [["past", -1], ["future", 1]] as const) byId(id).addEventListener("click", () => takeOver(reading === way ? 0 : way))
byId("again").addEventListener("click", () => {
  begin()
  canvas.focus({ preventScroll: true })
})

// One gesture is enough for time to start.

const fingers = new Map<number, { x: number; y: number }>()

function follow(event: PointerEvent): void {
  Object.assign(goal, toPage(event.clientX, event.clientY))
  start()
}

canvas.addEventListener("pointerdown", (event) => {
  if (event.button) return
  canvas.setPointerCapture(event.pointerId)
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (phase === "outside") return
  follow(event)
  life.ring()
})
canvas.addEventListener("pointermove", (event) => {
  if (phase !== "outside") return follow(event)
  const finger = fingers.get(event.pointerId)
  if (!finger || !solid || since < TURNING) return
  const others = [...fingers].filter(([id]) => id !== event.pointerId).map(([, spot]) => spot)
  if (others.length) {
    const gap = (spot: { x: number; y: number }): number => Math.hypot(spot.x - others[0].x, spot.y - others[0].y) || 1
    solid.zoom = clamp((solid.zoom * gap(finger)) / gap({ x: event.clientX, y: event.clientY }), 0.35, 1.25)
  } else {
    solid.pose = { turn: solid.pose.turn - (event.clientX - finger.x) * 0.28, rise: clamp(solid.pose.rise + (event.clientY - finger.y) * 0.22, -4, 86) }
  }
  hasTurned = true
  finger.x = event.clientX
  finger.y = event.clientY
})
for (const type of ["pointerup", "pointercancel"] as const) canvas.addEventListener(type, (event) => fingers.delete(event.pointerId))
canvas.addEventListener(
  "wheel",
  (event) => {
    if (phase !== "outside" || !solid || since < TURNING) return
    event.preventDefault()
    solid.zoom = clamp(solid.zoom * Math.exp(event.deltaY * 0.0012), 0.35, 1.25)
  },
  { passive: false },
)
addEventListener("keydown", (event) => {
  if (document.querySelector("dialog[open]") || event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) return
  if (event.key.startsWith("Arrow")) {
    event.preventDefault()
    held.add(event.key)
    start()
  } else if (event.key === " " && phase === "outside") {
    event.preventDefault()
    if (!reader.hidden && !event.repeat) takeOver(reading ? 0 : lastWay)
  } else if (event.key === " ") {
    event.preventDefault()
    start()
    if (!event.repeat) life.ring()
  }
})
addEventListener("keyup", (event) => held.delete(event.key))
addEventListener("blur", () => held.clear())

/** Thin shapes need more than one point per pixel. */
const fit = (): void => solid?.resize(size.width, size.height, Math.max(0.75, Math.max(1.5, size.ratio) * quality))

/** Fewer pixels rather than fewer images. */
function watchSpeed(dt: number): void {
  slowness = lerp(slowness, dt > 0.0215 ? 1 : 0, 0.02)
  if (slowness < 0.75 || quality <= 0.5 || !solid) return
  slowness = 0
  quality -= 0.25
  fit()
}

function leaveRoom(dt: number): void {
  if (!solid) return
  crowding = isTold ? lerp(crowding, 1, reducedMotion ? 1 : damping(2.5, dt)) : 0
  if (size.height <= 480) {
    // A phone lying down: words on the left, the block on the right.
    solid.margins = { top: 0.15, bottom: 0.3, left: 0.42, right: 0.03 }
    return
  }
  const isNarrow = size.width <= 640
  const top = byId("telling").getBoundingClientRect().bottom / size.height + 0.03
  const bottom = Math.max(0.17, 1.03 - byId("desk").getBoundingClientRect().top / size.height)
  solid.margins = { top: lerp(isNarrow ? 0.25 : 0.24, Math.max(0.24, top), crowding), bottom: lerp(solid.margins.bottom, bottom, reducedMotion ? 1 : damping(2.5, dt)), left: 0.05, right: 0.05 }
}

function render(): void {
  const opened = phase === "outside" ? (TURNING ? clamp(since / TURNING, 0, 1) : 1) : 0
  if (solid) {
    const { pose, zoom } = solid
    // Nothing moves, nothing to draw again.
    const drawn = [second, opened, pose.turn, pose.rise, zoom, sway, wave, solid.veil, solid.ride, size.width, size.height, quality, lives, crowding.toFixed(4), solid.margins.bottom.toFixed(4)].join()
    if (phase !== "living" && drawn === wasDrawn) return
    wasDrawn = drawn
    solid.pose = { turn: pose.turn + sway + wave, rise: pose.rise + Math.abs(wave) * 0.35 }
    solid.render(life, second, opened)
    solid.pose = pose
    return
  }
  if (!context) return
  const { width, height, ratio } = size
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, width, height)
  if (opened) paintPile(context, height <= 480 ? { x: width * 0.42, y: height * 0.16, width: width * 0.55, height: height * 0.52 } : { x: 24, y: height * 0.26, width: width - 48, height: height * 0.52 }, life, second, smoothstep(0, 1, opened))
  else {
    const half = halfHeight()
    const scale = height / 2 / half
    const [across, down] = [life.page.width * scale * 2, life.page.height * scale * 2]
    paintPage(context, { x: (width - across) / 2, y: (height - down) / 2, width: across, height: down }, life, second)
  }
}

offerShare(byId("share"), ({ compare: standing }) => {
  if (phase !== "outside") return null
  const { together } = life
  return {
    file: "un-peu-plus-tot",
    text: t("Je mesure 42 secondes. Et vous ?", "I am 42 seconds long. How about you?"),
    card: {
      title: t("Un peu plus tôt", "A little earlier"),
      headline: t("Je mesure 42 secondes.", "I am 42 seconds long."),
      facts: [
        { value: `${formatNumber(Math.round(together))} s`, label: t("à deux", "together") },
        { value: `${formatNumber(SECONDS - Math.round(together))} s`, label: t("en solitaire", "on my own") },
      ],
      crowd: standing("time-together"),
      colors: { ground: GROUND, ink: "#33191f", soft: "#6b494d", accent: "#b92d10" },
      paint(surface, { width, height, stage, format }) {
        const wash = surface.createLinearGradient(0, 0, 0, height)
        wash.addColorStop(0, "#efe0db")
        wash.addColorStop(1, "#d6bbb4")
        surface.fillStyle = wash
        surface.fillRect(0, 0, width, height)
        if (solid) solid.photograph(surface, life, second, format === "link" ? { x: stage.x - 60, y: 0, width: width - stage.x + 60, height } : { x: 0, y: stage.y, width, height: stage.height })
        else paintPile(surface, stage, life, second, 1)
        wasDrawn = ""
      },
    },
  }
})

fitCanvas(canvas, (next) => {
  size = next
  fit()
  wasDrawn = ""
  // Nobody has moved yet: the page can still change its shape.
  if (life && phase === "waiting") begin()
})
if (!life!) begin()

if (import.meta.env.DEV) {
  Object.assign(window, {
    lab: {
      get life() { return life },
      get phase() { return phase },
      get since() { return since },
      get second() { return second },
      get quality() { return quality },
      solid,
      moveNow,
      /** Lives everything at once, following a path. */
      rush(path: (second: number, page: Page) => { x: number; y: number }, clicks: number[] = []) {
        start()
        while (!life.isOver) {
          if (clicks.some((click) => Math.abs(click - life.second) < 0.5 / 60)) life.ring()
          life.live(path(life.second, life.page))
        }
        stepOut()
      },
      skip(to: number) { since = to },
      read: takeOver,
      get reading() { return reading },
      get hint() { return hint },
    },
  })
}

startLoop((dt) => {
  if (phase === "waiting") {
    since += dt
    // How long, what to do, and why stay: all of it before the first second.
    if (since > 0.7 && !lives && !headline.textContent) {
      say(
        t("Vous avez 42 secondes.", "You have 42 seconds."),
        isFinger
          ? t("Elles commencent quand vous touchez la page. À la dernière, elle se tourne.", "They begin when you touch the page. On the last one, it turns.")
          : t("Elles commencent quand vous bougez. À la dernière, la page se tourne.", "They begin when you move. On the last one, the page turns."),
      )
    }
  }
  if (phase === "living") {
    liveOn(dt)
  } else if (phase === "outside") goOutside(dt)
  if (phase === "outside" && solid && held.size) {
    hasTurned = true
    solid.pose = {
      turn: solid.pose.turn + (Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"))) * 70 * dt,
      rise: clamp(solid.pose.rise + (Number(held.has("ArrowUp")) - Number(held.has("ArrowDown"))) * 50 * dt, -4, 86),
    }
  }
  const isSwaying = phase === "outside" && !hasTurned && !reducedMotion && since > TURNING && !reading && !resting
  sway = lerp(sway, isSwaying ? Math.sin((since - TURNING) * 0.32) * 9 : 0, damping(isSwaying ? 1.5 : 3, dt))
  if (Math.abs(sway) < 0.001) sway = 0
  watchSpeed(dt)
  if (phase === "outside") leaveRoom(dt)
  render()
})
