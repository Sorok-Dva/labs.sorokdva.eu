import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { columnOf, type QuestionId } from "../../shared/census.ts"
import { answerTo, readCensus, recordOnce, standing } from "../../shared/community.ts"
import { formatNumber, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, reducedMotion, startLoop } from "../../shared/loop.ts"
import { clamp, damping, lerp } from "../../shared/math.ts"
import { byId, setAwayTitle } from "../../shared/page.ts"
import { BODY, type Box } from "../../shared/postcard.ts"
import { offerShare } from "../../shared/share.ts"
import { playNoise, playTone } from "../../shared/sound.ts"
import { describe } from "../../shared/standings.ts"
import { type Captions, paintSky, paintVoyage, scaleFor, type View } from "./scene.ts"
import type { Mark, Marks, Scene, World } from "./world/world.ts"
import { type DeviceId, DEVICES, fullAcceleration, type Landmark, LANDMARKS, lastCrossed, lightPower, luminance, nextToCross, screenArea, sizeOf, SUN_PRESSURE, thrustOf, timeToCover } from "./thrust.ts"
import { type Stop, Voyage, YEAR } from "./voyage.ts"
import { CROSSED, describeTrip, DEVICE_WORDS, formatClock, formatDistance, formatSpan, formatSpeed, NAMES } from "./words.ts"

const { diagonal, ratio: phoneRatio, nits, mass: phoneMass } = DEVICES.phone
const phoneArea = screenArea(diagonal, phoneRatio)
const sunFactor = Math.round((SUN_PRESSURE * phoneArea) / thrustOf(lightPower(nits, phoneArea)) / 50) * 50

mountChrome({
  slug: "ecran-moteur",
  title: t("Votre écran est un moteur", "Your screen is an engine"),
  hasSound: true,
  notice: [
    t(
      "La lumière n’a pas de masse, mais elle pousse : tout ce qui éclaire recule un peu. Ici, vous ne le sentez pas, parce que l’air, la table et votre main retiennent l’appareil. Dans le vide, rien ne le retient : la poussée est minuscule, mais elle s’ajoute à chaque seconde.",
      "Light has no mass, but it pushes: whatever shines moves back a little. You cannot feel it here, because the air, the table and your hand hold the device still. In empty space nothing does: the push is tiny, but it adds up every second.",
    ),
    t(
      `Les distances et les durées sont calculées, pas inventées. Ce sont des ordres de grandeur : la page ne mesure pas votre appareil, elle prend un modèle ordinaire (${formatNumber(phoneMass * 1000)} grammes pour un téléphone), écran poussé à fond, avec une batterie qui ne se vide jamais.`,
      `Distances and times are calculated, not made up. They are orders of magnitude: the page does not measure your device, it takes an ordinary one (${formatNumber(phoneMass * 1000)} grams for a phone) with its screen turned right up, and a battery that never runs out.`,
    ),
    t(
      `Il est loin de tout, sans rien qui l’attire. En vrai, le Soleil gagnerait : à la distance où nous sommes, sa lumière pousse un téléphone environ ${formatNumber(sunFactor)} fois plus fort que l’écran.`,
      `It is far from everything, with nothing pulling on it. In real life the Sun would win: from where we are, its light pushes a phone about ${formatNumber(sunFactor)} times harder than the screen does.`,
    ),
    t(
      "Tout ce que vous croisez est à la même échelle, sauf l’appareil, la Lune et le Soleil : à leur vraie taille, on ne les verrait pas. Quant à cette page, elle est presque noire. L’écran que vous regardez pousse donc à peine : pour partir, il faudra l’allumer davantage.",
      "Everything you pass is to the same scale, except the device, the Moon and the Sun: at their real size you would not see them. As for this page, it is nearly black. The screen you are looking at is therefore hardly pushing at all: to take off, you will have to light it up more than that.",
    ),
  ],
})
setAwayTitle("Le moteur est coupé", "The engine is off")

type GuessId = "nothing" | "guitar" | "town" | "moon"
const QUESTION: QuestionId = "screen-guess"
const GUESSES: Record<GuessId, string> = {
  nothing: t("Nulle part", "Nowhere"),
  guitar: t("De la longueur d’une guitare", "The length of a guitar"),
  town: t("D’une ville à une autre", "From one town to another"),
  moon: t("Jusqu’à la Lune", "All the way to the Moon"),
}

const CAPTIONS: Captions = {
  start: t("départ", "start"),
  ...(Object.fromEntries(LANDMARKS.map(({ id, size }) => [id, [NAMES[id], formatDistance(size, size < 1 && size !== 2.325e-2 ? 1 : 0).replace(/[,.]0(?=\s)/, "")]])) as Record<(typeof LANDMARKS)[number]["id"], [string, string]>),
}

const INK = "#ffffff"
const GROUND = "#000000"

/** Only pressed for a moment: the button then stays down by itself. */
const TAP = 260
/** A stop is noticed before the visitor lets go: the same press must not start again. */
const GUARD = 500

const canvas = byId<HTMLCanvasElement>("stage")
const engine = byId("engine")
const headline = byId("headline")
const first = byId("first")
const second = byId("second")
const crowd = byId("crowd")
const guesses = byId("guesses")
const controls = byId("controls")
const deviceSelect = byId<HTMLSelectElement>("device")
const hurry = byId<HTMLButtonElement>("hurry")
const clock = byId("clock")
const rate = byId("rate")
const engineSwitch = byId<HTMLButtonElement>("switch")
const share = byId<HTMLButtonElement>("share")
const again = byId<HTMLButtonElement>("again")

/** Names written next to the start and to the finish line. */
const startMark = createMark()
const finishMark = createMark()

let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let box: Box | null = null
let device = guessDevice()
let guess: GuessId | null = null
let voyage = new Voyage()
/** Where time has stopped by itself, until somebody starts it again. */
let stop: Stop | null = null
let stoppedAt = -Infinity
/** The world in three dimensions, once it is there. */
let world: World | null = null
/** Without it, everything is drawn flat. */
let context: CanvasRenderingContext2D | null = null
/** Brightness of the page shown by the device. */
let grey = 0
let isOn = false
let wasCut = false
let launch = 0
let goal: Landmark = LANDMARKS[0]
let scale: number | null = null
let drift = 0
let isPressed = false
let pressedAt = 0
/** Stays down without being held. */
let isLatched = false
let hasHurried = false
let lastWritten = -Infinity
let toastUntil = 0
let wakeLock: WakeLockSentinel | null = null

function guessDevice(): DeviceId {
  if (matchMedia("(pointer: coarse)").matches) return Math.min(screen.width, screen.height) < 600 ? "phone" : "tablet"
  return screen.width >= 1900 && devicePixelRatio < 1.5 ? "monitor" : "laptop"
}

const capitalize = (text: string): string => text[0].toUpperCase() + text.slice(1)
const it = (): string => (DEVICE_WORDS[device].isShe ? "elle" : "il")
const It = (): string => capitalize(it())
const acceleration = (): number => fullAcceleration(device) * luminance(grey)

/** The screen has to stay on for the engine to run. */
async function keepAwake(): Promise<void> {
  const isWanted = isOn && !document.hidden
  if (!isWanted) {
    void wakeLock?.release().catch(() => {})
    wakeLock = null
  } else if (!wakeLock && "wakeLock" in navigator) {
    try {
      wakeLock = await navigator.wakeLock.request("screen")
      wakeLock.addEventListener("release", () => (wakeLock = null))
    } catch {
      // Low battery, or a browser that refuses: the engine simply stops when the screen does.
    }
  }
}
document.addEventListener("visibilitychange", () => void keepAwake())

// Time can be hurried, as long as the button is down

const isHurrying = (): boolean => isPressed || isLatched

function press(): void {
  if (isPressed || guess === null || performance.now() - stoppedAt < GUARD) return
  if (isLatched) {
    isLatched = false
    return
  }
  isPressed = hasHurried = true
  pressedAt = performance.now()
  leaveStop()
}

function letGo(canStay = true): void {
  if (!isPressed) return
  isPressed = false
  isLatched = canStay && performance.now() - pressedAt < TAP
}

hurry.addEventListener("pointerdown", (event) => {
  if (event.button) return
  hurry.setPointerCapture(event.pointerId)
  press()
})
hurry.addEventListener("pointerup", () => letGo())
hurry.addEventListener("pointercancel", () => letGo(false))
hurry.addEventListener("contextmenu", (event) => event.preventDefault())
// Only what is neither a pointer nor a key gets here: assistive tools, that cannot hold anything.
hurry.addEventListener("click", (event) => {
  if (event.detail) return
  press()
  letGo()
})
function isHurryKey(event: KeyboardEvent): boolean {
  if (document.querySelector("dialog[open]") || guess === null || hurry.hidden) return false
  return event.target === hurry ? event.key === " " || event.key === "Enter" : event.key === " " && (event.target === document.body || event.target === canvas)
}
addEventListener("keydown", (event) => {
  if (!isHurryKey(event)) return
  event.preventDefault()
  if (!event.repeat) press()
})
addEventListener("keyup", (event) => {
  if (!isHurryKey(event)) return
  event.preventDefault()
  letGo()
})
addEventListener("blur", () => letGo(false))

// The story

function open(): void {
  voyage = new Voyage()
  guess = stop = null
  isOn = wasCut = isPressed = isLatched = false
  launch = drift = toastUntil = 0
  scale = null
  world?.clear()
  goal = LANDMARKS[0]
  crowd.textContent = ""
  byId("milestone").textContent = ""
  engine.dataset.phase = "opening"
  guesses.hidden = false
  byId("device-line").hidden = false
  byId("time").hidden = byId("actions").hidden = true
  introduce()
  void keepAwake()
}

function introduce(): void {
  const { yours, isShe } = DEVICE_WORDS[device]
  headline.textContent = t(`Lâchez ${yours} dans l’espace.`, `Let go of ${yours} in space.`)
  first.textContent = t(
    `${It()} est allumé${isShe ? "e" : ""}, sur une page toute blanche. La lumière part par l’avant et ${isShe ? "la" : "le"} pousse en arrière : très peu, mais sans jamais s’arrêter. Comme un ballon qui se dégonfle.`,
    "It is on, showing a blank white page. The light leaves by the front and pushes it backwards: very little, but without ever stopping. Like a balloon letting its air out.",
  )
  second.textContent = ""
  byId("question").textContent = t(`En un an, jusqu’où ira-t-${it()} ?`, "How far will it get in a year?")
}

function answer(id: GuessId): void {
  guess = id
  recordOnce(QUESTION, id)
  void readCensus()
  isOn = true
  engine.dataset.phase = "travel"
  guesses.hidden = true
  byId("device-line").hidden = true
  byId("time").hidden = byId("actions").hidden = false
  share.hidden = again.hidden = true
  hurry.hidden = false
  hurry.focus({ preventScroll: true })
  lastWritten = -Infinity
  playNoise({ frequency: 700, duration: 0.5, gain: 0.35, q: 0.7 })
  void keepAwake()
}

function leaveStop(): void {
  if (!stop) return
  stop = null
  crowd.textContent = ""
  engine.dataset.phase = "travel"
  lastWritten = -Infinity
}

function halt(reached: Stop): void {
  stop = reached
  stoppedAt = performance.now()
  isPressed = isLatched = false
  toastUntil = 0
  engine.dataset.phase = "stop"
  engine.classList.remove("is-toasting")
  share.hidden = false
  again.hidden = reached === "year"
  hurry.hidden = reached === "sun"
  if (reached === "sun") again.focus({ preventScroll: true })
  const chord = { year: [262, 330, 392], moon: [262, 392, 523, 659], sun: [131, 262, 392, 523, 784] }[reached]
  chord.forEach((frequency, i) => setTimeout(playTone, i * 130, { frequency, duration: 1.8, gain: 0.14 }))
  tellStop(reached)
}

/** What the visitor had said, against what happened. */
function judge(): string {
  const whole = fullAcceleration(device)
  if (guess === "town") return wasCut ? t("Vous aviez dit : d’une ville à une autre.", "You had said: from one town to another.") : t("Vous aviez dit : d’une ville à une autre. Bien vu.", "You had said: from one town to another. Well spotted.")
  if (guess === "nothing") return t(`Vous aviez dit : nulle part. ${It()} bougeait déjà avant que la page soit toute blanche.`, "You had said: nowhere. It was already moving before the page had turned all white.")
  if (guess === "guitar") {
    const after = formatSpan(timeToCover(sizeOf("guitar"), whole))
    return t(`Vous aviez dit : une guitare. Ça, c’était fait au bout de ${after}.`, `You had said: a guitar. That took ${after}.`)
  }
  return t(`Vous aviez dit : jusqu’à la Lune. Il faut encore ${formatSpan(voyage.timeTo(sizeOf("moon"), whole))}.`, `You had said: all the way to the Moon. That will take another ${formatSpan(voyage.timeTo(sizeOf("moon"), whole))}.`)
}

function tellStop(reached: Stop): void {
  const { distance, speed, elapsed } = voyage
  if (reached === "year") {
    headline.textContent = t(`En un an, ${formatDistance(distance)}.`, `In one year, ${formatDistance(distance)}.`)
    const trip = describeTrip(distance)
    const whole = (fullAcceleration(device) * YEAR ** 2) / 2
    const place = wasCut
      ? t(`Sans couper le moteur, ${it()} serait à ${formatDistance(whole)}.`, `With the engine always on, it would be ${formatDistance(whole)} away.`)
      : trip
        ? t(`Plus loin que ${trip}.`, `Further than ${trip}.`)
        : ""
    first.textContent = `${place} ${t(`Et ${it()} n’avance encore qu’à ${formatSpeed(speed)}.`, `And it is still only moving at ${formatSpeed(speed)}.`)}`.trim()
    second.textContent = judge()
    void tellCrowd()
  } else if (reached === "moon") {
    headline.textContent = t(`La Lune, en ${formatClock(elapsed)}.`, `The Moon, in ${formatClock(elapsed)}.`)
    const isSlow = speed * 3.6 < 4.5
    first.textContent = t(
      `${formatDistance(distance)}, avec la seule lumière d’une page blanche. ${It()} y arrive à ${formatSpeed(speed)}${isSlow ? ", moins vite que vous à pied" : ""}.`,
      `${formatDistance(distance)}, on nothing but the light of a blank page. It gets there at ${formatSpeed(speed)}${isSlow ? ", slower than you on foot" : ""}.`,
    )
    second.textContent = t("Après, il y a le Soleil. C’est un peu plus long.", "Next comes the Sun. That takes a little longer.")
  } else {
    headline.textContent = t(`Aussi loin que le Soleil, en ${formatClock(elapsed)}.`, `As far as the Sun, in ${formatClock(elapsed)}.`)
    first.textContent = t(`${formatDistance(distance, 1)}, et ${it()} roule à ${formatSpeed(speed)}.`, `${formatDistance(distance, 1)}, and it is doing ${formatSpeed(speed)}.`)
    // Proxima Centauri, 4.25 light years away.
    second.textContent = t(`L’étoile d’après est à ${formatSpan(voyage.timeTo(4.02e16, fullAcceleration(device)))} d’ici. Vous avez sûrement autre chose à faire.`, `The next star is another ${formatSpan(voyage.timeTo(4.02e16, fullAcceleration(device)))} away. You must have other things to do.`)
  }
  byId("milestone").textContent = `${headline.textContent} ${first.textContent} ${second.textContent}`
  writeClock()
}

async function tellCrowd(): Promise<void> {
  // Only the first answer ever given is counted: the others already knew.
  const isFirst = guess !== null && answerTo(QUESTION) === columnOf(QUESTION, guess)
  const sentence = isFirst ? describe(QUESTION, standing(QUESTION, await readCensus())) : null
  if (stop === "year" && sentence) crowd.textContent = sentence
}

function cross(landmark: Landmark): void {
  byId("milestone").textContent = CROSSED[landmark.id]
  world?.cross()
  playTone({ frequency: 196 * 2 ** ((LANDMARKS.indexOf(landmark) * 2) / 12), duration: 0.7, gain: 0.1, type: "triangle" })
}

engineSwitch.addEventListener("click", () => {
  isOn = !isOn
  if (!isOn) wasCut = true
  lastWritten = -Infinity
  void keepAwake()
})
again.addEventListener("click", () => {
  open()
  guesses.querySelector("button")?.focus({ preventScroll: true })
})

for (const [id, text] of Object.entries(GUESSES) as [GuessId, string][]) {
  const button = document.createElement("button")
  button.type = "button"
  button.className = "button is-quiet"
  button.textContent = text
  button.addEventListener("click", () => answer(id))
  guesses.append(button)
}
for (const id of Object.keys(DEVICES) as DeviceId[]) deviceSelect.append(new Option(DEVICE_WORDS[id].one, id, false, id === device))
deviceSelect.addEventListener("change", () => {
  device = deviceSelect.value as DeviceId
  introduce()
})

// Writing

function describeRate(): string {
  if (stop) return t("Le temps s’est arrêté.", "Time has stopped.")
  if (voyage.rate >= 60) return t(`1 seconde en vaut ${formatSpan(voyage.rate)}.`, `1 second is worth ${formatSpan(voyage.rate)}.`)
  if (voyage.rate >= 2) return t(`${formatNumber(Math.floor(voyage.rate))} fois plus vite.`, `${formatNumber(Math.floor(voyage.rate))} times faster.`)
  return hasHurried ? t("En temps réel.", "In real time.") : t("En temps réel. Gardez le bouton enfoncé.", "In real time. Hold the button down.")
}

function writeClock(): void {
  const { elapsed } = voyage
  const what = wasCut ? t("de voyage", "of travel") : t("de page blanche", "of blank page")
  clock.textContent = `${formatClock(elapsed)} ${what}`
  rate.textContent = describeRate()
  hurry.textContent = stop === "year" ? t("Continuer jusqu’à la Lune", "Go on to the Moon") : stop === "moon" ? t("Continuer jusqu’au Soleil", "Go on to the Sun") : isLatched ? t("Revenir au temps réel", "Back to real time") : t("Accélérer le temps", "Speed up time")
  engineSwitch.textContent = isOn ? t("Éteindre", "Turn off") : t("Rallumer", "Turn back on")
}

function write(time: number): void {
  if (guess === null || stop || time - lastWritten < 0.08) return
  lastWritten = time
  const { distance, speed, elapsed } = voyage
  writeClock()
  headline.textContent = t(`${capitalize(DEVICE_WORDS[device].yours)} a avancé de ${formatDistance(distance)}.`, `${capitalize(DEVICE_WORDS[device].yours)} has moved ${formatDistance(distance)}.`)
  const crossed = lastCrossed(distance)
  const next = nextToCross(distance)
  if (elapsed >= 42 * YEAR && elapsed < 60 * YEAR && toastUntil === 0) toastUntil = time + 3.5
  const isToasting = time < toastUntil
  first.textContent = isToasting ? t("Quarante-deux ans. Pas de panique.", "Forty-two years. Don’t panic.") : crossed ? CROSSED[crossed.id] : t("La page s’allume.", "The page is lighting up.")
  engine.classList.toggle("is-toasting", isToasting)
  if (!next) return
  const left = formatSpan(voyage.timeTo(next.size, isOn ? fullAcceleration(device) : 0))
  second.textContent = isOn
    ? t(`Ensuite : ${NAMES[next.id]}, dans ${left}.`, `Next: ${NAMES[next.id]}, in ${left}.`)
    : t(`Plus rien ne pousse, mais rien ne freine : ${it()} continue à ${formatSpeed(speed)}. Ensuite : ${NAMES[next.id]}, dans ${left}.`, `Nothing pushes any more, but nothing brakes either: it goes on at ${formatSpeed(speed)}. Next: ${NAMES[next.id]}, in ${left}.`)
}

// The picture

function advance(dt: number): void {
  // Bright, but never all at once.
  grey += clamp(Number(isOn) - grey, -dt / 1.2, dt / 1.6)
  if (guess === null) return
  launch = Math.min(1, launch + dt / (reducedMotion ? 0.01 : 2))
  if (stop) return
  const { crossed, stop: reached } = voyage.advance(dt, acceleration(), isHurrying())
  if (crossed) cross(crossed)
  if (reached) halt(reached)
}

/** Room left for the picture, that follows the text without jumping. */
function measureBox(dt: number): Box {
  const { width } = size
  const isNarrow = width < 760
  const text = byId("reading").getBoundingClientRect()
  const under = (guess === null && isNarrow ? guesses : controls).getBoundingClientRect()
  const wanted: Box = isNarrow
    ? { x: 0, y: text.bottom + 6, width, height: Math.max(150, under.top - 14 - text.bottom) }
    : { x: width * 0.38, y: 68, width: width * 0.62, height: Math.max(180, under.top - 80) }
  if (!box || Math.abs(box.width - wanted.width) > 1) return wanted
  const amount = reducedMotion ? 1 : damping(6, dt)
  return { ...wanted, y: lerp(box.y, wanted.y, amount), height: lerp(box.height, wanted.height, amount) }
}

/** Before the engine starts, the page is already lit: it is the one of the story. */
const pageLight = (): number => (guess === null ? 1 : Math.max(luminance(grey), isOn ? 1 - launch : 0))

function currentView(time: number): View {
  return { device, distance: voyage.distance, goal, scale: scale ?? 1, light: pageLight(), isDark: true, time: reducedMotion ? 0.4 : time, launch, ink: INK, ground: GROUND }
}

function currentScene(time: number): Scene {
  const { distance, speed, rate: pace } = voyage
  return { device, distance, goal: goal.id, light: pageLight(), launch, time: reducedMotion ? 4 : time, haste: stop || !distance ? 0 : (speed * pace) / distance, isQuiet: reducedMotion }
}

/** The end of the thing being crossed. At a stop, what was reached stays in sight. */
function currentGoal(): Landmark {
  if (stop === "moon" || stop === "sun") return LANDMARKS.find(({ id }) => id === stop)!
  return nextToCross(voyage.distance) ?? LANDMARKS[LANDMARKS.length - 1]
}

function createMark(): HTMLElement {
  const mark = document.createElement("p")
  mark.className = "mark"
  mark.setAttribute("aria-hidden", "true")
  document.body.append(mark)
  return mark
}

/** Height of the name of the finish line, that goes from one side of the device to the other without jumping. */
let nameHeight: number | null = null

function placeMark(mark: HTMLElement, { x, y, presence }: Mark, lines: readonly string[]): void {
  const text = lines.join("")
  if (mark.textContent !== text) mark.replaceChildren(...lines.map((line, i) => Object.assign(document.createElement(i ? "span" : "strong"), { textContent: line })))
  const { offsetWidth: wide, offsetHeight: high } = mark
  // Never over the text, that stands above the picture on a phone.
  const ceiling = Math.max(70, box?.y ?? 0)
  mark.style.opacity = presence.toFixed(2)
  mark.style.transform = `translate(${clamp(x - wide / 2, 12, size.width - wide - 16).toFixed(1)}px, ${clamp(y, ceiling, size.height - high).toFixed(1)}px)`
}

/** Far ahead, the name of the finish line waits at the edge of the page: above the device if there is no room beside it. */
function keepClear({ finish, top, bottom, left, right }: Pick<Marks, "finish" | "top" | "bottom" | "left" | "right">, x: number, wide: number, high: number): number {
  const isOver = x < right + 8 && x + wide > left && finish.y < bottom && finish.y + high > top - 8
  return isOver ? top - high - 10 : finish.y
}

function placeMarks({ start, finish, top, bottom, left, right }: Marks, dt: number): void {
  const isSeen = start.x > 0 && start.x < size.width
  placeMark(startMark, { ...start, presence: isSeen ? start.presence : 0 }, [CAPTIONS.start])
  const { offsetWidth: wide, offsetHeight: high } = finishMark
  const at = clamp(finish.x - wide / 2, 12, size.width - wide - 16)
  const wanted = keepClear({ finish, top, bottom, left, right }, at, wide, high)
  nameHeight = nameHeight === null || reducedMotion || finish.presence === 0 ? wanted : lerp(nameHeight, wanted, damping(9, dt))
  placeMark(finishMark, { ...finish, y: nameHeight }, CAPTIONS[goal.id])
}

function render(dt: number, time: number): void {
  box = measureBox(dt)
  goal = currentGoal()
  hurry.style.setProperty("--push", clamp(voyage.hurriedFor / 9, isHurrying() ? 0.25 : 0, 1).toFixed(2))
  if (world) {
    placeMarks(world.render(currentScene(time), box, dt), dt)
  } else if (context) renderFlat(context, box, dt, time)
}

/** The same journey for browsers without 3D. */
function renderFlat(context: CanvasRenderingContext2D, box: Box, dt: number, time: number): void {
  const { width, height, ratio: density } = size
  context.setTransform(density, 0, 0, density, 0, 0)
  context.fillStyle = GROUND
  context.fillRect(0, 0, width, height)
  const wanted = scaleFor(goal, box)
  // The eye follows sizes, not metres.
  scale = scale === null ? wanted : Math.exp(lerp(Math.log(scale), Math.log(wanted), reducedMotion ? 1 : damping(5.5, dt)))
  const haste = reducedMotion ? 0 : clamp(voyage.pace, 0, 1.2) / 1.2
  drift = (drift + dt * (reducedMotion ? 0 : 0.002 * launch + haste * 0.16)) % 1000
  paintSky(context, width, height, INK, drift, haste, [{ x: 0, y: 0, width, height: width < 760 ? 84 : 60 }, ...[byId("reading"), controls].map((part) => part.getBoundingClientRect())])
  paintVoyage(context, box, currentView(time), CAPTIONS, 15)
}

offerShare(share, ({ compare }) => {
  if (guess === null) return null
  const { mine } = DEVICE_WORDS[device]
  const { distance, elapsed } = voyage
  const whole = fullAcceleration(device)
  const reached = lastCrossed(distance)?.id
  const place = reached === "sun" ? t("aussi loin que le Soleil", "as far as the Sun") : reached === "moon" ? t("jusqu’à la Lune", "all the way to the Moon") : t(`à ${formatDistance(distance)}`, `${formatDistance(distance)} away`)
  const title = t(`En ${formatClock(elapsed)}, la lumière de ${mine.replace(/^mon grand écran/, "mon écran")} l’emmène ${place}.`, `In ${formatClock(elapsed)}, the light of ${mine} takes it ${place}.`)
  return {
    file: "ecran-moteur",
    text: t(`${title} Et le vôtre ?`, `${title} What about yours?`),
    card: {
      title: t("Votre écran est un moteur", "Your screen is an engine"),
      headline: title,
      facts: [
        { value: formatDistance((whole * YEAR ** 2) / 2, 0), label: wasCut ? t("en un an, sans couper", "in a year, never turned off") : t("au bout d’un an", "after one year") },
        { value: formatSpan(timeToCover(sizeOf("moon"), whole)), label: t("pour arriver à la Lune", "to get to the Moon") },
      ],
      crowd: compare(QUESTION),
      colors: { ground: GROUND, ink: INK, soft: "#c9c9c9", accent: INK },
      paint: (surface, { stage, format, width, height }) => {
        const fontSize = format === "link" ? 22 : 30
        if (world) {
          const { image, ...marks } = world.photograph({ ...currentScene(4), light: 1, launch: 1, haste: 0 }, stage, width, height)
          surface.drawImage(image, 0, 0)
          shade(surface, format === "link" ? [0, 0, stage.x + stage.width * 0.35, 0] : [0, height, 0, height * 0.62], width, height)
          signMark(surface, marks, CAPTIONS[goal.id], stage, fontSize)
          return
        }
        // As wide as what it shows, and in the middle of the picture.
        const across = Math.min(width, (scaleFor(goal, { ...stage, x: 0, width }) * goal.size) / 0.72)
        const wide = format === "link" ? stage : { ...stage, x: (width - across) / 2, width: across }
        paintSky(surface, width, height, INK, 0.31, 0)
        paintVoyage(surface, wide, { ...currentView(0.4), scale: scaleFor(goal, wide), light: 1, launch: 1 }, CAPTIONS, fontSize)
      },
    },
  }
})

/** Night under the text of a card, thinning out along a line. */
function shade(surface: CanvasRenderingContext2D, line: [x0: number, y0: number, x1: number, y1: number], width: number, height: number): void {
  const night = surface.createLinearGradient(...line)
  night.addColorStop(0, "rgba(0,0,0,0.75)")
  night.addColorStop(0.5, "rgba(0,0,0,0.45)")
  night.addColorStop(1, "rgba(0,0,0,0)")
  surface.fillStyle = night
  surface.fillRect(0, 0, width, height)
}

function signMark(surface: CanvasRenderingContext2D, marks: Marks, [name, reach]: readonly [string, string], stage: Box, fontSize: number): void {
  surface.save()
  surface.textBaseline = "alphabetic"
  surface.shadowColor = "#000000"
  surface.shadowBlur = fontSize * 0.6
  surface.fillStyle = INK
  surface.font = `400 ${fontSize}px ${BODY}`
  const second = surface.measureText(reach).width
  surface.font = `600 ${fontSize}px ${BODY}`
  const wide = Math.max(second, surface.measureText(name).width)
  const left = clamp(marks.finish.x - wide / 2, stage.x + 12, stage.x + stage.width - wide - 28)
  const top = clamp(keepClear(marks, left, wide, fontSize * 2.6), stage.y, stage.y + stage.height - fontSize * 2.6) + fontSize
  surface.fillText(name, left, top)
  surface.font = `400 ${fontSize}px ${BODY}`
  surface.fillText(reach, left, top + fontSize * 1.3)
  surface.restore()
}

/** The world is heavy: the page can be read, and answered, before it is there. */
async function openWorld(): Promise<void> {
  try {
    const { World } = await import("./world/world.ts")
    world = new World(canvas)
    world.setSize(size.width, size.height, size.ratio)
  } catch (error) {
    if (import.meta.env.DEV) console.warn(error)
    world = null
    context = canvas.getContext("2d", { alpha: false })
  }
}

fitCanvas(canvas, (next) => {
  size = next
  scale = null
  box = null
  world?.setSize(size.width, size.height, size.ratio)
}, matchMedia("(pointer: coarse)").matches ? 1.5 : 1.75)
open()
void openWorld()

if (import.meta.env.DEV) {
  /** Skips ahead without a picture, as if the button were held. */
  const skipTo = (wanted: Stop): void => {
    if (guess === null) answer("town")
    grey = 1
    launch = 1
    for (let i = 0; i < 60 * 120 && stop !== wanted; i++) {
      stop = null
      const { stop: reached } = voyage.advance(1 / 60, acceleration(), true)
      if (reached) halt(reached)
    }
    scale = null
  }
  /** Straight to a distance, in metres. */
  const jump = (distance: number): void => {
    if (guess === null) answer("town")
    grey = launch = 1
    voyage.elapsed = timeToCover(distance, acceleration())
    voyage.speed = acceleration() * voyage.elapsed
    voyage.distance = distance
    scale = null
  }
  Object.assign(window, { lab: { skipTo, jump, get isReady() { return !!world }, get isSettled() { return !!world?.isSettled(goal.id) }, answer, press, letGo, get voyage() { return voyage }, get stop() { return stop }, get goal() { return goal.id } } })
}

startLoop((dt, time) => {
  advance(dt)
  write(time)
  render(dt, time)
})
