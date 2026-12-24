import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { compare, recordOnce } from "../../shared/community.ts"
import { reach } from "../../shared/follow.ts"
import { formatNumber, lang, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, reducedMotion, startLoop } from "../../shared/loop.ts"
import { clamp, damping, lerp } from "../../shared/math.ts"
import { byId, setAwayTitle } from "../../shared/page.ts"
import { offerShare } from "../../shared/share.ts"
import { describe } from "../../shared/standings.ts"
import { PAPER } from "./colors.ts"
import { type Choice, createDoubts } from "./doubts.ts"
import { CLOSED, facing, Head, turnBetween, Workshop, zealAfter } from "./gaze.ts"
import { Paper } from "./paper.ts"
import { INK } from "./pen.ts"
import { Plain } from "./plain.ts"
import { playBird, playKey, playPencil, playRise } from "./sounds.ts"
import { draw, PLACES, SQUARE, type Thing } from "./square.ts"
import { GAZE, type View } from "./view.ts"

mountChrome({
  slug: "retournez-vous",
  title: t("Retournez-vous", "Turn around"),
  hasSound: true,
  notice: [
    t(
      "Tirez l’image, gardez une flèche du clavier enfoncée, ou tournez pour de bon avec votre téléphone. La flèche du bas fait demi-tour toute seule.",
      "Pull the picture, hold an arrow key, or turn for real with your phone. The down arrow makes an about-turn by itself.",
    ),
    t(
      "Ce que vous ne regardez pas n’a réellement aucun dessin dans la mémoire de cette page. Il en reste un mot, une place, et de quoi recommencer. Le nombre de traits est compté en direct. Une seule tricherie : un ordinateur aurait tout dessiné bien avant la fin de votre geste. Celui-ci s’oblige à la vitesse de cinq mains, qui se fatiguent à chaque demi-tour. Sinon, personne ne gagnerait jamais.",
      "What you are not looking at really has no drawing in the memory of this page. All that is left is a word, a place, and what it takes to start again. The strokes are counted live. There is one trick: a computer would have drawn everything long before the end of your gesture. This one keeps to the speed of five hands, which get tired at every about-turn. Otherwise nobody would ever win.",
    ),
    t(
      "Les jeux en 3D font pareil : ce qui sort de l’image n’est pas dessiné. En 1976, l’informaticien James Clark proposait déjà de ranger une scène de façon à écarter d’un seul coup tout ce qui est hors du champ.",
      "3D games do the same: whatever leaves the picture is not drawn. Back in 1976, the computer scientist James Clark proposed arranging a scene so that everything out of view could be set aside in one go.",
    ),
    t(
      "En 2003, le philosophe Nick Bostrom écrit qu’une simulation n’aurait à calculer que ce qui empêche ses habitants de remarquer quelque chose. L’intérieur de la Terre peut attendre. Son argument ne dit pas que nous vivons dans une simulation. Il dit qu’au moins une de ces trois choses est vraie : presque aucune civilisation n’arrive au point de pouvoir simuler ses ancêtres, presque aucune de celles qui y arrivent n’en a envie, ou bien nous sommes presque certainement simulés. Il ne dit pas laquelle.",
      "In 2003, the philosopher Nick Bostrom wrote that a simulation would only have to compute whatever keeps its inhabitants from noticing anything. The inside of the Earth can wait. His argument does not say that we live in a simulation. It says that at least one of three things is true: almost no civilisation gets to the point of being able to simulate its ancestors, almost none of those that do cares to, or we are almost certainly simulated. It does not say which.",
    ),
    t(
      "On peut demander à quelqu’un, prendre un miroir, ou dormir et lire le journal. Aucune de ces vérifications ne sort de ce que vous percevez ici et maintenant. En 1912, Bertrand Russell répond avec un chat : s’il n’existe que lorsqu’on le regarde, il est étrange que sa faim grandisse pendant qu’il n’existe pas. Rien n’est démontré, écrit-il, mais un monde qui continue sans nous est l’explication la plus simple. En 1921, le même Russell remarque que rien n’interdit, en logique, que le monde ait commencé il y a cinq minutes, avec nos souvenirs dedans.",
      "You can ask somebody, use a mirror, or sleep and read the paper. None of these checks ever leaves what you perceive here and now. In 1912, Bertrand Russell answered with a cat: if it only exists while being looked at, it is odd that its appetite should grow while it does not exist. Nothing is proved, he wrote, but a world that goes on without us is the simplest explanation. In 1921, the same Russell noted that nothing in logic forbids the world from having begun five minutes ago, with our memories in it.",
    ),
    t(
      "Le gant rouge et la neige du journal sont inventés. Le nombre de personnes passées par le cabinet, quand il est imprimé, est le vrai.",
      "The red glove and the snow in the newspaper are made up. The number of people who have been through the cabinet, whenever it is printed, is the real one.",
    ),
    t(
      "En 1710, George Berkeley allait plus loin : pour les choses, être, c’est être perçu. Personne n’a jamais pu lui donner tort en se retournant. Raison non plus.",
      "In 1710, George Berkeley went further: for things, to be is to be perceived. Nobody has ever been able to prove him wrong by turning around. Nor right.",
    ),
    t(
      "Vos demi-tours ne quittent pas cette page, et les capteurs du téléphone ne servent qu’à tourner l’image. Le registre du cabinet ne retient qu’un nombre : la durée du demi-tour le plus rapide.",
      "Your about-turns never leave this page, and the sensors of the phone only serve to turn the picture. The cabinet’s register keeps a single number: how long the quickest about-turn took.",
    ),
  ],
})
setAwayTitle("Il n’y a plus rien ici", "There is nothing here any more")

const canvas = byId<HTMLCanvasElement>("stage")
const told = byId("told")
const caption = byId("caption")
const headline = byId("headline")
const detail = byId("detail")
const crowd = byId("crowd")
const halfTurnButton = byId<HTMLButtonElement>("half-turn")
const bodyButton = byId<HTMLButtonElement>("body")
const downButton = byId<HTMLButtonElement>("down")
const shareButton = byId<HTMLButtonElement>("share")
const upButton = byId<HTMLButtonElement>("up")
const choicesBox = byId("choices")
canvas.ariaLabel = t(
  "Une place de village, dessinée à l’encre. Les flèches gauche et droite tournent la tête, la flèche du bas fait demi-tour.",
  "A village square, drawn in ink. The left and right arrows turn your head, the down arrow makes an about-turn.",
)

const isFinger = matchMedia("(pointer: coarse)").matches
/** Seconds the eye takes to leave the head, and to come back to it. */
const RISING = reducedMotion ? 0 : 5
const FALLING = reducedMotion ? 0 : 3.6
/** How long the last question is left alone. */
const SILENCE = 7

/** Looking around, high above, coming back down and the question, then whatever one likes, and other ways to check. */
type Phase = "sitting" | "above" | "asking" | "free" | "doubting" | "asleep"
let phase: Phase = "sitting"
let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let since = 0
let attempts = 0
let quickest = Infinity
/** What the last half-turn showed, while it is being looked at. */
let judging: { worst: number; waited: number; read: number; thing: Thing | null } | null = null
/** Sentences that are waiting for their moment. */
let agenda: { at: number; run: () => void }[] = []
let clock = 0
let quality = 1
let slowness = 0
let wasDrawn = ""
let nextBird = 3
let from = 0
let hasSeenAbove = false
let isGrown = false

const head = new Head()
const shop = new Workshop(PLACES, draw)
const view: View = openView()
shop.onDrop = (index) => view.drop(index)

function openView(): View {
  try {
    return new Paper(canvas)
  } catch {
    // No depth here. The square is drawn all the same.
    return new Plain(canvas)
  }
}

/** What is typed about a thing, between the quotation marks of the language. */
function inWords({ word, note }: Thing): string {
  const text = [word, ...(note ? [note] : [])].map((both) => both[lang === "en" ? 1 : 0]).join(", ")
  return t(`« ${text} »`, `“${text}”`)
}

/** Before this moment, nobody has had the time to read what is on the screen. */
let readAt = 0
function say(title: string, text = ""): void {
  readAt = clock + (title || text ? 1 + (title.length + text.length) / 17 : 0)
  if (title) headline.textContent = title
  if (text) detail.textContent = text
  headline.classList.toggle("is-visible", title !== "")
  detail.classList.toggle("is-visible", text !== "")
}

const tell = (text: string): void => void (told.textContent = text)
const later = (seconds: number, run: () => void): void => void agenda.push({ at: clock + seconds, run })

/** Everybody reads at their own pace: the page only goes on once it is told to. */
function goOn(run: () => void, label = t("Continuer", "Continue"), delay = 0.8): void {
  later(delay, () =>
    offer({
      label,
      run: () => {
        offer()
        run()
      },
    }),
  )
}

/** What is in front of somebody who cannot see it. */
function describeView(): string {
  const seen = SQUARE.map((thing, i) => ({ thing, progress: shop.works[i].progress, away: Math.abs(turnBetween(head.heading, thing.at)) }))
    .filter(({ away }) => away < view.half * 0.8)
    .sort((a, b) => a.away - b.away)
  const drawn = seen.filter(({ progress }) => progress > 0.5).map(({ thing }) => thing.word[lang === "en" ? 1 : 0])
  const typed = seen.filter(({ progress }) => progress < 0.06).slice(0, 3).map(({ thing }) => inWords(thing))
  return [
    drawn.length ? t(`Devant vous : ${drawn.join(", ")}.`, `In front of you: ${drawn.join(", ")}.`) : "",
    typed.length ? t(`Pas encore dessiné, seulement écrit : ${typed.join(", ")}.`, `Not drawn yet, only written: ${typed.join(", ")}.`) : "",
  ].join(" ")
}

// The head turns.

let gone = 0
let previous = 0
function lookAround(dt: number): void {
  gone += Math.abs(head.heading - previous)
  previous = head.heading
  if (Math.abs(head.speed) > 170 && headline.classList.contains("is-visible") && phase === "sitting" && !isGrown) say("")
  if (head.halfTurn < quickest && head.isOwn) {
    quickest = head.halfTurn
    if (crowd.classList.contains("is-visible")) crowd.textContent = nameRecord()
  }
  if (judging) return judge(dt)
  if (gone < 150 || !head.isResting) return
  gone = 0
  judging = { worst: shop.worst(head.heading, view.half * 0.7, SQUARE.length), waited: 0, read: 0, thing: null }
  tell(describeView())
}

/** The nearest thing nobody has begun to draw, among those with a remark. */
function wordInView(): Thing | null {
  let best: Thing | null = null
  let closest = view.half * 0.75
  SQUARE.forEach((thing, i) => {
    const away = Math.abs(turnBetween(head.heading, thing.at))
    if (!thing.note || shop.works[i].progress > 0.05 || away >= closest || view.legible.covered.has(i)) return
    closest = away
    best = thing
  })
  return best
}

function judge(dt: number): void {
  const now = judging!
  now.waited += dt
  const thing = wordInView()
  if (thing && Math.abs(head.speed) < 130) {
    now.read += dt
    now.thing ??= thing
  }
  if (!shop.isDone && now.waited < 5) return
  // Still turning: this one does not count, the next one will.
  judging = null
  head.forget()
  gone = 0
  if (phase !== "sitting" || isGrown) return
  attempts++
  reach("turned")
  if (now.read > 0.36 && now.thing) return beCaught(now.thing)
  shop.zeal = zealAfter(attempts)
  const isLate = now.worst < 0.97
  if (isLate) reach("late")
  agenda = []
  if (attempts === 1) {
    const isBakery = Math.abs(turnBetween(head.heading, 184)) < 24
    say(isLate ? t("Vous avez vu ?", "Did you see that?") : isBakery ? t("Une boulangerie.\nRien à signaler.", "A bakery.\nNothing to report.") : t("Rien à signaler.", "Nothing to report."))
    later(2.6, () => say(t("Plus vite.", "Faster.")))
  } else if (isLate) say(now.worst > 0.5 ? t("Il manquait des couleurs.\nEncore plus vite.", "Some colours were missing.\nFaster still.") : t("Ce n’était pas fini.\nEncore plus vite.", "It was not finished.\nFaster still."))
  else say(t("Encore plus vite.", "Faster still."))
  if (attempts >= 3) halfTurnButton.hidden = false
}

/** They were faster than the scenery. */
function beCaught(thing: Thing): void {
  isGrown = true
  agenda = []
  reach("late")
  reach("caught")
  halfTurnButton.hidden = bodyButton.hidden = true
  const name = inWords(thing)
  say(t("Vous étiez en avance.", "You were early."), t(`Il n’y avait encore qu’un mot : ${name}.`, `There was only a word so far: ${name}.`))
  goOn(rise)
}

/** The eye leaves the head. What is said up there is for whoever asked. */
function goUp(azimuth: number): void {
  phase = "above"
  since = 0
  from = view.lift
  agenda = []
  counted = null
  canSteer = false
  view.azimuth = azimuth
  makeRoom()
  shop.zeal = 1.15
  aim = null
  // The last sentence has the time to go before the next one takes another place.
  later(0.55, () => document.body.classList.add("is-above"))
  hideEnd()
  say("")
  playRise()
}

/** And comes back to it. */
function goDown(run: () => void): void {
  phase = "asking"
  since = 0
  from = view.lift
  agenda = []
  counted = north = null
  headline.ariaLive = "polite"
  downButton.hidden = true
  offer()
  later(0.55, () => document.body.classList.remove("is-above"))
  say("")
  canvas.focus({ preventScroll: true })
  later(Math.max(0.6, FALLING), run)
}

function hideEnd(): void {
  for (const button of [shareButton, upButton]) button.hidden = true
  crowd.classList.remove("is-visible")
  offer()
}

/** Buttons for a moment: only one of them will be used. */
function offer(...choices: Choice[]): void {
  const hadFocus = choicesBox.contains(document.activeElement)
  choicesBox.replaceChildren(
    ...choices.map(({ label, run, isQuiet }) => {
      const button = Object.assign(document.createElement("button"), { type: "button", className: `button${isQuiet ? " is-quiet" : ""}`, textContent: label })
      button.addEventListener("click", run)
      return button
    }),
  )
  if (hadFocus) canvas.focus({ preventScroll: true })
}

const doubts = createDoubts({
  head,
  shop,
  view,
  isFinger,
  isStill: reducedMotion,
  rising: RISING,
  say,
  tell,
  isRead: () => clock >= readAt,
  later,
  goOn,
  offer,
  sit() {
    phase = "doubting"
    hideEnd()
  },
  goUp: () => goUp(0),
  goDown,
  sleep(isAsleep) {
    phase = isAsleep ? "asleep" : "doubting"
    view.isAsleep = isAsleep
    view.night = view.lift = Number(isAsleep)
    view.azimuth = 0
    if (isAsleep) makeRoom()
    for (const name of ["is-above", "is-night"]) document.body.classList.toggle(name, isAsleep)
  },
  conclude() {
    phase = "free"
    shareButton.hidden = upButton.hidden = false
  },
})

function rise(): void {
  goUp(head.heading)
  canSteer = true
  later(Math.max(0.6, RISING * 0.8), () => {
    reach("above")
    // A figure that never stops changing is not something to be read aloud.
    headline.ariaLive = "off"
    counted = -1
    countStrokes()
    say(headline.textContent!)
    tell(t("Vous voici au-dessus de la place. Devant la petite personne assise, des maisons dessinées. Partout ailleurs, des mots sur du papier blanc.", "You are now above the square. In front of the little seated person, houses are drawn. Everywhere else, words on white paper."))
  })
  later(RISING + 4.5, () => {
    downButton.hidden = false
    if (!hasSeenAbove) detail.textContent = isFinger ? t("Montrez-lui où regarder.", "Show them where to look.") : t("La petite personne regarde où vous montrez.", "The little person looks where you point.")
    detail.classList.toggle("is-visible", !hasSeenAbove)
  })
}

/** Strokes already announced. Null while nobody is counting. */
let counted: number | null = null
function countStrokes(): void {
  const { strokes } = shop
  if (counted === null || strokes === counted) return
  counted = strokes
  const figure = formatNumber(strokes)
  headline.textContent = t(`Devant vous, ${figure} trait${strokes > 1 ? "s" : ""}.\nDerrière vous, des mots.`, `In front of you, ${figure} strokes.\nBehind you, words.`)
}

function comeDown(): void {
  goDown(() => {
    if (phase !== "asking" || !isReturning) return
    phase = "free"
    showEnd()
    proposeDoubts()
  })
  const isReturning = hasSeenAbove
  if (isReturning) return
  hasSeenAbove = true
  later(FALLING + 0.9, () => say(t("Et derrière vous,\nen ce moment ?", "And behind you,\nright now?")))
  // Nothing is said, nothing sings. The question stays there for as long as they like.
  goOn(
    () => {
      say(t("Vous pouvez vérifier.\nCe sera là.", "You can check.\nIt will be there."), t("C’est toujours là quand on vérifie.", "It is always there when one checks."))
      phase = "free"
      nextBird = 4
      reach("question")
      // The best part of a claim is what people answer.
      goOn(() => {
        showEnd()
        proposeDoubts()
      })
    },
    undefined,
    FALLING + 0.9 + SILENCE,
  )
}

/** A flat square has neither mirrors nor passers-by. */
function proposeDoubts(): void {
  if (view.hasDepth) doubts.propose()
}

const nameRecord = (): string => t(`Votre demi-tour le plus rapide : ${formatNumber(Math.round(quickest))} ms.`, `Your quickest about-turn: ${formatNumber(Math.round(quickest))} ms.`)

function showEnd(): void {
  shareButton.hidden = upButton.hidden = false
  if (!Number.isFinite(quickest)) return
  const milliseconds = Math.round(quickest)
  recordOnce("turn-fastest", milliseconds)
  crowd.textContent = nameRecord()
  crowd.classList.add("is-visible")
  void compare("turn-fastest", milliseconds).then((standing) => {
    const others = describe("turn-fastest", standing)
    if (others && Math.round(quickest) === milliseconds) crowd.textContent = `${nameRecord()} ${others}`
  })
}

downButton.addEventListener("click", comeDown)
upButton.addEventListener("click", rise)
function aboutTurn(): void {
  aim = null
  head.spin(reducedMotion ? 0 : 0.26)
}
halfTurnButton.addEventListener("click", aboutTurn)

// Hands on the picture.

let finger: { id: number; x: number; y: number } | null = null
/** Where the little person was told to look. */
let aim: number | null = null
/** Whether the pointer decides where the little person looks. */
let canSteer = false
const held = new Set<string>()

/** A whole width of the window is a good half-turn, on any screen. */
const degreesPerPixel = (): number => Math.max(0.15, 175 / size.width)

canvas.addEventListener("pointerdown", (event) => {
  if (event.button || finger) return
  canvas.setPointerCapture(event.pointerId)
  finger = { id: event.pointerId, x: event.clientX, y: event.clientY }
  if (phase === "above" && canSteer) aim = view.pointedAt(event.clientX, event.clientY)
  else doubts.point((event.clientX / size.width) * 2 - 1)
})
canvas.addEventListener("pointermove", (event) => {
  // A hand that holds a mirror does not turn the head.
  if ((finger || event.pointerType === "mouse") && doubts.point((event.clientX / size.width) * 2 - 1)) return
  if (phase === "asleep") return
  if (phase === "above") {
    if (canSteer && view.lift > 0.8 && (finger || event.pointerType === "mouse")) aim = view.pointedAt(event.clientX, event.clientY)
    return
  }
  if (finger?.id !== event.pointerId) return
  if (!isWithBody) head.drag((finger.x - event.clientX) * degreesPerPixel(), (event.clientY - finger.y) * 0.06)
  finger.x = event.clientX
  finger.y = event.clientY
})
for (const type of ["pointerup", "pointercancel"] as const) {
  canvas.addEventListener(type, (event) => {
    if (finger?.id === event.pointerId) finger = null
  })
}
canvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault()
    if (phase !== "above" && Math.abs(event.deltaX) > Math.abs(event.deltaY)) rolled += event.deltaX * 0.2
  },
  { passive: false },
)
/** Degrees asked by two fingers on a trackpad, not given yet. */
let rolled = 0

addEventListener("keydown", (event) => {
  if (document.querySelector("dialog[open]") || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
  if (event.key === "ArrowDown") {
    event.preventDefault()
    if (!event.repeat) aboutTurn()
  } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault()
    held.add(event.key)
    aim = null
  }
})
addEventListener("keyup", (event) => held.delete(event.key))
addEventListener("blur", () => held.clear())

// The whole body, with a phone held up like a window.

let isWithBody = false
let sensed: { heading: number; pitch: number } | null = null
let north: number | null = null

type Asking = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<PermissionState> }
bodyButton.addEventListener("click", async () => {
  try {
    const answer = await (DeviceOrientationEvent as Asking).requestPermission?.()
    if (answer && answer !== "granted") throw new Error(answer)
  } catch {
    bodyButton.hidden = true
    return
  }
  addEventListener("deviceorientation", ({ alpha, beta, gamma }) => {
    if (alpha !== null && beta !== null && gamma !== null) sensed = facing(alpha, beta, gamma)
  })
  bodyButton.hidden = true
  setTimeout(() => {
    if (sensed) return say(t("Tenez-le devant vous.\nEt retournez-vous.", "Hold it up in front of you.\nAnd turn around."))
    say(t("Ce téléphone ne sait pas\noù il regarde.", "This phone does not know\nwhere it is looking."))
  }, 700)
})

function followBody(dt: number): void {
  if (!sensed) return
  north ??= head.heading - sensed.heading
  isWithBody = true
  head.face(head.heading + turnBetween(head.heading, sensed.heading + north) * damping(24, dt), clamp(sensed.pitch, -40, 40), dt)
}

// Every image.

const fit = (): void => view.resize(size.width, size.height, Math.max(0.75, size.ratio * quality))

/** Fewer pixels rather than fewer images. */
function watchSpeed(dt: number): void {
  slowness = lerp(slowness, dt > 0.0215 ? 1 : 0, 0.02)
  if (slowness < 0.75 || quality <= 0.5) return
  slowness = 0
  quality -= 0.25
  fit()
  wasDrawn = ""
}

/** Next to the square where the window is wide, under it otherwise. */
const isBeside = (): boolean => size.width / size.height > 1.45
const texts = [headline, detail, crowd, halfTurnButton, bodyButton, downButton, shareButton, upButton, choicesBox, byId("notes")]
let takenUntil = 0

/** Keeps words away from the sentence of the moment. */
function clearSentence(): void {
  const boxes = texts
    .filter((element) => (element instanceof HTMLButtonElement ? !element.hidden : element === choicesBox || element.id === "notes" ? element.offsetHeight > 0 && element.childElementCount > 0 : element.classList.contains("is-visible")))
    .map((element) => element.getBoundingClientRect())
  if (boxes.length) {
    const [left, top] = [Math.min(...boxes.map(({ left }) => left)), Math.min(...boxes.map(({ top }) => top))]
    const [right, bottom] = [Math.max(...boxes.map(({ right }) => right)), Math.max(...boxes.map(({ bottom }) => bottom))]
    view.taken = { x: left, y: top, width: right - left, height: bottom - top }
    takenUntil = clock + 0.5
  } else if (clock > takenUntil) view.taken = null
}

/** What is left to the square, seen from above: the sentences keep their place even while they are silent. */
function makeRoom(): void {
  const { classList } = document.body
  classList.toggle("is-beside", isBeside())
  const wasAbove = classList.contains("is-above")
  classList.add("is-above")
  const { width, height } = caption.getBoundingClientRect()
  classList.toggle("is-above", wasAbove)
  const top = (size.width <= 640 ? 84 : 58) / size.height
  view.margins = isBeside() ? { top, bottom: 0.03, left: width / size.width, right: 0.015 } : { top, bottom: height / size.height, left: 0.015, right: 0.015 }
}

function moveHead(dt: number): void {
  if (phase === "above" && aim !== null) {
    // The little person takes the time to turn, and the hands to draw.
    const left = turnBetween(head.heading, aim)
    const step = clamp(left * damping(6, dt), -300 * dt, 300 * dt)
    head.drag(Math.abs(left) < 0.05 ? 0 : step, 0)
    head.update(dt, true)
    return
  }
  if (sensed && phase !== "above") return followBody(dt)
  if (rolled) {
    const step = rolled * damping(30, dt)
    rolled = Math.abs(rolled) < 0.1 ? 0 : rolled - step
    head.drag(step, 0)
    head.update(dt, true)
    return
  }
  const push = view.mirror ? 0 : Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft"))
  head.update(dt, finger !== null && phase !== "above", push, reducedMotion ? 30 : push || held.size ? 4 : 2.6)
}

offerShare(shareButton, ({ compare: standing }) => {
  const milliseconds = Number.isFinite(quickest) ? Math.round(quickest) : null
  return {
    file: "retournez-vous",
    text: t("Derrière moi, il n’y avait qu’un mot. Et derrière vous ?", "Behind me, there was only a word. What about you?"),
    card: {
      title: t("Retournez-vous", "Turn around"),
      headline: t("Derrière moi, il n’y a que des mots.", "Behind me, there is nothing but words."),
      facts: [
        { value: formatNumber(shop.strokes), label: t("traits devant moi", "strokes in front of me") },
        ...(milliseconds ? [{ value: `${formatNumber(milliseconds)} ms`, label: t("pour me retourner", "to turn around") }] : []),
      ],
      crowd: standing("turn-fastest"),
      colors: { ground: PAPER, ink: INK, soft: "#63656f", accent: "#c23a24" },
      paint(surface, { width, height, stage, format }) {
        surface.fillStyle = PAPER
        surface.fillRect(0, 0, width, height)
        const isWide = format === "link"
        const box = isWide ? { x: stage.x - 80, y: 0, width: width - stage.x + 80, height } : { x: 0, y: stage.y, width, height: stage.height }
        const reach = isWide ? 110 : box.height * 0.16
        const margins = isWide ? { top: 0.02, bottom: 0.04, left: reach / box.width, right: 0.03 } : { top: 0.07, bottom: 0.03, left: 0.03, right: 0.03 }
        view.photograph(surface, box, margins, shop, head.heading)
        // The drawing stops the way a wash does, not the way a photograph does.
        const fade = isWide ? surface.createLinearGradient(box.x, 0, box.x + reach, 0) : surface.createLinearGradient(0, box.y, 0, box.y + reach)
        fade.addColorStop(0, PAPER)
        fade.addColorStop(1, `${PAPER}00`)
        surface.fillStyle = fade
        surface.fillRect(box.x, box.y, isWide ? reach : box.width, isWide ? box.height : reach)
        wasDrawn = ""
      },
    },
  }
})

fitCanvas(canvas, (next) => {
  size = next
  fit()
  makeRoom()
  wasDrawn = ""
})
// The typewriter has to be there before the first word.
void document.fonts.ready.then(() => {
  makeRoom()
  wasDrawn = ""
})

later(1.2, () => say(t("Retournez-vous.", "Turn around.")))
later(6, () => {
  if (gone < 40) detail.textContent = isFinger ? t("Faites glisser l’image.", "Swipe the picture.") : t("Tirez l’image, ou gardez une flèche enfoncée.", "Pull the picture, or hold an arrow key.")
  detail.classList.toggle("is-visible", gone < 40)
})
if (isFinger && "DeviceOrientationEvent" in window) later(9, () => (bodyButton.hidden = isGrown || sensed !== null))

if (import.meta.env.DEV) {
  Object.assign(window, {
    lab: {
      head,
      shop,
      view,
      get phase() { return phase },
      get attempts() { return attempts },
      get quickest() { return quickest },
      get quality() { return quality },
      get clock() { return clock },
      doubts,
      rise,
      comeDown,
      wait(seconds: number) { clock += seconds },
      /** Straight to the other ways to check. */
      doubt() {
        isGrown = hasSeenAbove = true
        agenda = []
        phase = "free"
        showEnd()
        proposeDoubts()
      },
      hush() { agenda = []; say("") },
    },
  })
}

startLoop((dt) => {
  clock += dt
  since += dt
  const due = agenda.filter(({ at }) => at <= clock)
  if (due.length) agenda = agenda.filter(({ at }) => at > clock)
  for (const { run } of due) run()

  moveHead(dt)
  const wasBusy = !shop.isDone
  doubts.update(dt, Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft")))
  playPencil(dt, shop.update(dt, head.heading, view.isAsleep ? CLOSED : view.half, doubts.gazes()))
  if (phase === "sitting" || phase === "free") lookAround(dt)
  if (judging && judging.waited === 0 && judging.worst < 0.05) playKey()
  if (phase === "above") {
    view.lift = RISING ? lerp(from, 1, clamp(since / RISING, 0, 1)) : 1
    countStrokes()
  } else if (view.lift && phase !== "asleep") view.lift = FALLING ? lerp(from, 0, clamp(since / FALLING, 0, 1)) : 0

  // Birds need trees, and the end of the noise.
  if (wasBusy) nextBird = Math.max(nextBird, 1.4)
  else if (phase !== "asking" && phase !== "asleep") nextBird -= dt
  if (nextBird < 0) {
    playBird()
    nextBird = 2 + Math.random() * 5
  }

  watchSpeed(dt)
  clearSentence()
  const { taken, margins } = view
  const drawn = [head.heading.toFixed(3), head.pitch.toFixed(2), view.lift.toFixed(4), ...Object.values(margins).map((value) => value.toFixed(3)), taken ? Object.values(taken).map(Math.round) : "", size.width, size.height, shop.isDone, view.night, view.mirror ? `${view.mirror.at.toFixed(4)} ${view.mirror.shown.toFixed(3)}` : "", view.beam?.heading].join()
  if (shop.isDone && drawn === wasDrawn && !view.legible.isMoving) return
  wasDrawn = drawn
  view.render(shop, head.heading, head.pitch + (sensed ? 0 : GAZE))
})
