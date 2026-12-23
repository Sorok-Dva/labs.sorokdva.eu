import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { reach } from "../../shared/follow.ts"
import { formatNumber, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, reducedMotion, startLoop } from "../../shared/loop.ts"
import { clamp } from "../../shared/math.ts"
import { byId, setAwayTitle } from "../../shared/page.ts"
import { CAR_LENGTH, type Drive, DRIVE_SECONDS, isPlausible, leadDrive, type Line, LOST_GAP, SAMPLES, SAMPLES_PER_SECOND, SPACING } from "../../shared/road.ts"
import { offerShare } from "../../shared/share.ts"
import { getAudio, playNoise } from "../../shared/sound.ts"
import { LeftBehind } from "../../shared/stray.ts"
import { tell } from "../../shared/standings.ts"
import { paintDiagram, type Track } from "./diagram.ts"
import { Car, lowestSpeed, readDrive, simulateFollowers, wouldPress } from "./follow.ts"
import { fetchLine, handOver, isFollowed } from "./line.ts"
import { paintNight, type Taillights } from "./night.ts"

mountChrome({
  slug: "bouchon-fantome",
  title: t("Le bouchon fantôme", "The phantom jam"),
  hasSound: true,
  notice: [
    t(
      "Une seule pédale : gardez appuyé (n’importe où, ou la barre d’espace) pour accélérer, relâchez pour ralentir. Restez derrière la voiture de devant pendant 45 secondes, sans la toucher et sans la perdre.",
      "A single pedal: hold (anywhere, or the space bar) to speed up, let go to slow down. Stay behind the car in front for 45 seconds, without touching it and without losing it.",
    ),
    t(
      "Tout devant, une machine roule à 50 km/h et ne varie jamais. Derrière elle, chaque voiture est le trajet enregistré d’un visiteur. Quand la file compte 22 conducteurs, une nouvelle commence.",
      "At the very front, a machine drives at 50 km/h and never changes. Behind it, every car is the recorded drive of a visitor. Once there are 22 drivers in the line, a new one begins.",
    ),
    t(
      "De ce trajet, le serveur garde la position de votre voiture toutes les demi-secondes, et rien d’autre : ni nom, ni adresse, ni date. Il l’efface quelques files plus tard. Si vous êtes sorti du registre, votre trajet n’est pas envoyé.",
      "Of this drive, the server keeps the position of your car every half second, and nothing else: no name, no address, no date. It deletes it a few lines later. If you have left the register, your drive is not sent.",
    ),
    t(
      "En 2008, Yuki Sugiyama et son équipe ont demandé à 22 conducteurs de tourner sur une piste ronde de 230 mètres en gardant tous la même vitesse. Des bouchons sont apparus tout seuls (« Traffic jams without bottlenecks », New Journal of Physics).",
      "In 2008, Yuki Sugiyama and his team asked 22 drivers to go around a 230-metre circular track, all at the same speed. Jams appeared by themselves (“Traffic jams without bottlenecks”, New Journal of Physics).",
    ),
  ],
})
setAwayTitle("On klaxonne derrière vous", "They are honking behind you")

/** Simulated cars shown behind the visitor, until real ones come. */
const FOLLOWERS = 16
/** Below this speed, in km/h, a car has stopped. */
const STOPPED = 3

const canvas = byId<HTMLCanvasElement>("stage")
const context = canvas.getContext("2d", { alpha: false })!
const title = byId("line")
const detail = byId("detail")
const crowd = byId("crowd")
const warning = byId("warning")
const dashboard = byId("dashboard")
const action = byId<HTMLButtonElement>("main")
const share = byId<HTMLButtonElement>("share")

let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let phase: "loading" | "ready" | "driving" | "over" = "loading"
let queue: Line = { line: 0, drives: [] }
/** Whether the server can hand this drive to the next visitor. */
let isConnected = false
let isMine = false
/** Drives started since the page opened. */
let drives = 0
let car = new Car(-SPACING)
let samples: Drive = []
let time = 0
let overFor = 0
let isPressed = false
let hasPressed = false
let warnedUntil = 0
let tracks: Track[] = []
let summary = { you: 50, last: 50, stoppedAt: -1 }

const ahead = (): Drive => queue.drives[queue.drives.length - 1] ?? leadDrive()

/** The sound of the engine follows the speed. Silent as long as the visitor keeps the sound off. */
class Engine {
  private oscillator: OscillatorNode | null = null
  private gain: GainNode | null = null

  update(speed: number, effort: number): void {
    const audio = getAudio()
    if (!audio) return
    if (!this.oscillator || !this.gain) {
      const filter = audio.context.createBiquadFilter()
      filter.type = "lowpass"
      filter.frequency.value = 260
      this.gain = audio.context.createGain()
      this.gain.gain.value = 0
      this.oscillator = audio.context.createOscillator()
      this.oscillator.type = "sawtooth"
      this.oscillator.connect(filter).connect(this.gain).connect(audio.output)
      this.oscillator.start()
    }
    const now = audio.context.currentTime
    this.oscillator.frequency.setTargetAtTime(38 + speed * 3.1, now, 0.06)
    this.gain.gain.setTargetAtTime(0.05 + effort * 0.05, now, 0.1)
  }

  stop(): void {
    this.oscillator?.stop()
    this.oscillator = this.gain = null
  }
}
const engine = new Engine()

function ordinal(n: number): string {
  if (n === 1) return t("la voiture suivante", "the next car")
  const ending = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"
  return t(`la ${n}e voiture`, `the ${n}${ending} car`)
}

const kmh = (speed: number): string => `${formatNumber(Math.round(speed))} km/h`

async function prepare(): Promise<void> {
  phase = "loading"
  document.body.classList.remove("is-over")
  share.hidden = true
  crowd.textContent = warning.textContent = title.textContent = detail.textContent = ""
  action.hidden = true
  const line = await fetchLine()
  isConnected = line !== null
  queue = line ?? { line: 0, drives: [] }
  const place = queue.drives.length
  car = new Car(-(place + 1) * SPACING)
  samples = [Math.round(car.position * 10)]
  time = 0
  hasPressed = isPressed = false
  phase = "ready"
  title.textContent = place && isMine ? t("Cette fois, c’est vous que vous suivez.", "This time, you are following yourself.") : t("Suivez cette voiture.", "Follow that car.")
  const who =
    place === 0
      ? t("Une machine la conduit, à 50 km/h, sans jamais varier.", "A machine is driving it, at 50 km/h, and never changes.")
      : isMine
        ? t("C’est votre trajet précédent.", "It is your previous drive.")
        : place === 1
          ? t("C’est un visiteur qui l’a conduite avant vous, derrière une machine qui ne varie jamais.", "A visitor drove it before you, behind a machine that never changes.")
          : t(`C’est un visiteur qui l’a conduite avant vous. Il suivait celui d’avant, et ainsi de suite : ${place} conducteurs, derrière une machine qui ne varie jamais.`, `A visitor drove it before you, following the one before, and so on: ${place} drivers, behind a machine that never changes.`)
  const promise = isConnected && isFollowed() ? t(" Le prochain visiteur suivra la vôtre.", " The next visitor will follow yours.") : ""
  detail.textContent = `${who} ${t("Gardez appuyé pour accélérer, relâchez pour ralentir.", "Hold to speed up, let go to slow down.")}${promise}`
  action.hidden = false
  action.textContent = t("Démarrer", "Start")
}

function start(): void {
  if (phase !== "ready") return
  phase = "driving"
  reach(drives++ ? "again" : "driving")
  title.textContent = detail.textContent = ""
  action.hidden = true
  dashboard.hidden = false
  warning.textContent = ""
}

function warn(text: string, seconds = 2): void {
  warning.textContent = text
  warnedUntil = time + seconds
}

function drive(dt: number): void {
  const steps = Math.max(1, Math.round(dt * 60))
  const lead = ahead()
  for (let i = 0; i < steps && samples.length < SAMPLES; i++) {
    time += dt / steps
    const bumps = car.bumps
    car.update(dt / steps, isPressed, readDrive(lead, time))
    if (car.bumps > bumps) {
      playNoise({ frequency: 140, duration: 0.25, gain: 1, q: 1 })
      warn(t("Vous l’avez touchée.", "You touched it."))
    }
    if (time * SAMPLES_PER_SECOND >= samples.length) samples.push(Math.round(car.position * 10))
  }
  const gap = Math.max(0, readDrive(lead, time).position - car.position - CAR_LENGTH)
  byId("speed").textContent = formatNumber(Math.round(car.speed * 3.6))
  byId("gap").textContent = t(`à ${formatNumber(gap)} m derrière`, `${formatNumber(gap)} m behind`)
  if (time > warnedUntil) {
    if (gap > LOST_GAP) warn(t("Vous l’avez perdue.", "You have lost it."), 1)
    else if (gap > 48) warn(t("Vous la laissez filer.", "It is getting away."), 0.4)
    else if (!hasPressed && time > 1.2) warn(t("Gardez appuyé pour accélérer.", "Hold to speed up."), 0.4)
    else warning.textContent = ""
  }
  engine.update(car.speed, isPressed ? 1 : 0)
  if (samples.length >= SAMPLES) arrive()
}

function arrive(): void {
  phase = "over"
  reach("arrived")
  overFor = 0
  engine.stop()
  document.body.classList.add("is-over")
  dashboard.hidden = true
  warning.textContent = ""
  const lead = ahead()
  const place = queue.drives.length
  const followers = simulateFollowers(samples, FOLLOWERS)
  tracks = [
    { drive: leadDrive(), kind: "machine" },
    ...queue.drives.map((drive): Track => ({ drive, kind: "visitor" })),
    { drive: samples, kind: "you" },
    ...followers.map((drive): Track => ({ drive, kind: "simulated" })),
  ]
  const lowest = followers.map((drive) => lowestSpeed(drive))
  const you = lowestSpeed(samples)
  const front = lowestSpeed(lead)
  summary = { you, last: lowest[lowest.length - 1], stoppedAt: lowest.findIndex((speed) => speed < STOPPED) + 1 || -1 }
  const isLost = !isPlausible(samples, place, lead)

  const isCalm = you > 42 && summary.last > 38
  title.textContent = isLost ? t("Vous l’avez laissée partir.", "You let it go.") : isCalm ? t("Pas de bouchon derrière vous.", "No jam behind you.") : summary.stoppedAt > 0 ? t("Personne n’a freiné exprès.", "Nobody braked on purpose.") : t("Un ralentissement est né.", "A slowdown is born.")
  const sentences: string[] = []
  if (place === 0) sentences.push(t(`Devant vous, une voiture parfaitement régulière. La vôtre est tombée à ${kmh(you)}.`, `In front of you, a perfectly steady car. Yours dropped to ${kmh(you)}.`))
  else if (Math.round(you) === Math.round(front)) sentences.push(t(`La voiture de devant est tombée à ${kmh(front)}, la vôtre aussi.`, `The car in front dropped to ${kmh(front)}, and so did yours.`))
  else sentences.push(t(`La voiture de devant est tombée à ${kmh(front)}, la vôtre à ${kmh(you)}${you > front + 3 ? " : vous avez amorti la vague" : ""}.`, `The car in front dropped to ${kmh(front)}, yours to ${kmh(you)}${you > front + 3 ? ": you softened the wave" : ""}.`))
  if (summary.stoppedAt > 0) sentences.push(t(`Derrière vous, ${ordinal(summary.stoppedAt)} s’est arrêtée.`, `Behind you, ${ordinal(summary.stoppedAt)} came to a stop.`))
  else sentences.push(t(`Derrière vous, la dernière est tombée à ${kmh(summary.last)}.`, `Behind you, the last one dropped to ${kmh(summary.last)}.`))
  sentences.push(t("Chaque trait est une voiture, et plonge quand elle ralentit. En pointillés, des voitures simulées qui vous suivent.", "Each line is a car, and sinks when it slows down. The dotted ones are simulated cars following you."))
  detail.textContent = sentences.join(" ")
  if (!isLost) void tell("jam-slowest", you).then((sentence) => phase === "over" && sentence && (crowd.textContent = sentence))
  if (isConnected && !isLost) {
    void handOver(queue.line, place, samples).then((isKept) => {
      isMine = isKept
      if (isKept && phase === "over") detail.textContent += t(" Le prochain visiteur roulera derrière vous.", " The next visitor will drive behind you.")
    })
  } else isMine = false
  share.hidden = false
  action.hidden = false
  action.textContent = t("Reprendre le volant", "Take the wheel again")
}

action.addEventListener("click", () => {
  if (phase === "ready") start()
  else if (phase === "over") void prepare()
})

function press(): void {
  if (phase !== "driving") return
  isPressed = hasPressed = true
}
canvas.addEventListener("pointerdown", (event) => {
  if (phase === "ready") start()
  canvas.setPointerCapture(event.pointerId)
  press()
})
for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => (isPressed = false))
addEventListener("blur", () => (isPressed = false))
addEventListener("keydown", (event) => {
  if (phase !== "driving" || (event.key !== " " && event.key !== "ArrowUp")) return
  event.preventDefault()
  press()
})
addEventListener("keyup", (event) => {
  if (event.key === " " || event.key === "ArrowUp") isPressed = false
})

function carsAhead(): Taillights[] {
  const drives = [...queue.drives].reverse()
  return [...drives, leadDrive()].map((entry, i) => {
    const now = readDrive(entry, time)
    const before = readDrive(entry, Math.max(0, time - 0.35))
    return { distance: now.position - CAR_LENGTH - car.position + 1.9, isBraking: now.speed < before.speed - 0.4 || now.speed < 0.3, isMachine: i === drives.length }
  })
}

function paintOver(surface: CanvasRenderingContext2D, width: number, height: number): void {
  const sky = surface.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, "#1d1440")
  sky.addColorStop(1, "#130c2c")
  surface.fillStyle = sky
  surface.fillRect(0, 0, width, height)
}

const names = { you: t("vous", "you"), machine: t("la machine", "the machine") }

function render(clock: number): void {
  const { width, height, ratio } = size
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  if (phase === "over") {
    paintOver(context, width, height)
    const top = byId("telling").getBoundingClientRect().bottom + 16
    const bottom = action.getBoundingClientRect().top - 20
    const side = Math.max(20, (width - 1100) / 2)
    paintDiagram(context, { x: side, y: top, width: width - side * 2, height: Math.max(120, bottom - top) }, tracks, reducedMotion ? 1 : clamp(overFor / 2.4, 0, 1), 14, names)
    return
  }
  paintNight(context, width, height, car.position, phase === "loading" ? [] : carsAhead(), reducedMotion ? 0 : clock)
  if (phase === "driving") {
    context.fillStyle = "#ffb3a1"
    context.fillRect(0, height - 4, width * (time / DRIVE_SECONDS), 4)
  } else {
    // The question is easier to read on a darker sky.
    const shade = context.createLinearGradient(0, 0, 0, height * 0.6)
    shade.addColorStop(0, "rgba(29,20,64,0.92)")
    shade.addColorStop(0.6, "rgba(29,20,64,0.6)")
    shade.addColorStop(1, "rgba(29,20,64,0)")
    context.fillStyle = shade
    context.fillRect(0, 0, width, height * 0.6)
  }
}

offerShare(share, ({ compare }) => {
  if (phase !== "over") return null
  const { you, last, stoppedAt } = summary
  const headline =
    stoppedAt > 0 ? t(`Derrière moi, ${ordinal(stoppedAt)} s’est arrêtée.`, `Behind me, ${ordinal(stoppedAt)} came to a stop.`) : t(`Derrière moi, personne ne s’est arrêté.`, "Behind me, nobody had to stop.")
  return {
    file: "bouchon-fantome",
    text: t(`${headline} Je n’ai pourtant rien fait. Prenez le volant.`, `${headline} And I did nothing. Take the wheel.`),
    card: {
      title: t("Le bouchon fantôme", "The phantom jam"),
      headline,
      facts: [
        { value: kmh(you), label: t("au plus lent, pour moi", "at my slowest") },
        { value: kmh(last), label: t("pour la dernière voiture simulée", "for the last simulated car") },
      ],
      crowd: compare("jam-slowest"),
      colors: { ground: "#1d1440", ink: "#f4eefe", soft: "#bfb2dd", accent: "#ffb3a1" },
      paint(surface, { width, height, stage, format }) {
        paintOver(surface, width, height)
        paintDiagram(surface, stage, tracks, 1, format === "link" ? 20 : 28, { ...names, you: t("moi", "me") })
      },
    },
  }
})

fitCanvas(canvas, (next) => (size = next))
void prepare()

/** Development only: drives like somebody who keeps an eye on the gap, more or less late, all at once. */
function autopilot(wanted: number, seconds = DRIVE_SECONDS, late = 0): void {
  start()
  const intents: boolean[] = []
  for (let i = 0; i < seconds * 60 && phase === "driving"; i++) {
    intents.push(wouldPress(car, readDrive(ahead(), time), wanted))
    isPressed = hasPressed = intents[Math.max(0, i - Math.round(late * 60))]
    drive(1 / 60)
  }
}
if (import.meta.env.DEV) Object.assign(window, { lab: { start, prepare, autopilot, get phase() { return phase }, get place() { return queue.drives.length }, get samples() { return samples }, get summary() { return summary } } })

const left = new LeftBehind("bouchon-fantome", 2.4)

startLoop((dt, clock) => {
  if (phase === "driving") drive(dt)
  if (phase === "over") overFor += dt
  render(clock)
  const isAlone = phase === "driving" && readDrive(ahead(), time).position - car.position > LOST_GAP
  left.update(dt, isAlone && car.speed < 0.3, size.width / 2, size.height * 0.62)
})
