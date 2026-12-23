import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { reach } from "../../shared/follow.ts"
import { formatNumber, lang, t } from "../../shared/i18n.ts"
import { type CanvasSize, fitCanvas, startLoop } from "../../shared/loop.ts"
import { clamp, TAU } from "../../shared/math.ts"
import { byId, Narrator, setAwayTitle } from "../../shared/page.ts"
import { NIGHT } from "../../shared/postcard.ts"
import { offerShare } from "../../shared/share.ts"
import { playNoise, playTone } from "../../shared/sound.ts"
import { tell } from "../../shared/standings.ts"
import { drawShard, findShard, recordTrait, trail } from "../../shared/trail.ts"
import { paintSentence } from "./card.ts"
import { type Body, Pile } from "./pile.ts"
import { findLiaison, silentLetters } from "./silence.ts"

mountChrome({
  slug: "lettres-muettes",
  title: t("Lettres muettes", "Silent letters"),
  hasSound: true,
  notice: [
    t(
      "Écrivez en français. Toute lettre qui n’aide pas à prononcer le mot tombe. Si le mot suivant fait une liaison, elle remonte : on l’entend de nouveau.",
      "This one only speaks French. Any letter that does not help to pronounce the word falls. If the next word triggers a liaison, it climbs back: it is heard again.",
    ),
    t(
      "Les lettres qui travaillent à plusieurs restent en place : « eau » s’écrit avec trois lettres et fait un seul son, mais aucune n’est de trop. Les accents régionaux, eux, ont toujours raison contre la machine.",
      "Letters that work together stay in place: “eau” uses three letters for one sound, but none is idle. Regional accents are always right against the machine.",
    ),
    t(
      "Il existe un mot de six lettres dont aucune ne se prononce comme dans l’alphabet. Il ne tient pas en place.",
      "There is a six-letter French word in which no letter sounds as it does in the alphabet. It cannot sit still.",
    ),
    t("Prononciations vérifiées avec Lexique 3.83 (New et Pallier, lexique.org), CC BY-SA 4.0.", "Pronunciations checked against Lexique 3.83 (New and Pallier, lexique.org), CC BY-SA 4.0."),
  ],
})
setAwayTitle("Chut, elles parlent", "Hush, they are talking")

interface Glyph {
  char: string
  x: number
  y: number
  bornAt: number
  isSilent: boolean
  isLinked: boolean
  hasFlown: boolean
  body: Body | null
}

const EXAMPLES = [
  "Les poules du couvent couvent.",
  "Les héros sont fatigués, les amis aussi.",
  "Prend-elle le temps de compter ses doigts ?",
  "Vingt-sept champs et pas un chat.",
  "Ils ont eu chaud, très étonnés d’être vivants.",
  "Deux hommes et trois haricots.",
  "Mes aïeux, quel froid dans les longs corridors.",
  "C’est un petit accident, monsieur.",
]
/** What the fallen letters manage to spell, using only themselves. */
const MESSAGES = ["psst", "hep", "reste", "entends", "tendresse"]
const OPENING = "Longtemps, je me suis couché de bonne heure."

const canvas = byId<HTMLCanvasElement>("stage")
const context = canvas.getContext("2d", { alpha: false })!
const field = byId<HTMLTextAreaElement>("field")
const count = byId("count")
const narrator = new Narrator(byId("narration"))
const pile = new Pile()

let size: CanvasSize = { width: 1, height: 1, ratio: 1 }
let glyphs: Glyph[] = []
let ties: { from: number; to: number }[] = []
let fontSize = 80
let now = 0
let lastInput = 0
let isDemo = true
let demoText = OPENING
let demoTimer = 1.2
let isSettled = true
let messageIndex = 0
let speaking: { bodies: Body[]; until: number } | null = null
let nextMessageAt = 0
let nextExample = 0
const flock: { char: string; x: number; y: number; vx: number; vy: number; phase: number; fontSize: number }[] = []

if (lang === "en") field.setAttribute("aria-label", field.dataset.enLabel ?? "")

function font(pixels: number): string {
  return `400 ${pixels}px "Space Grotesk Variable", "Space Grotesk", sans-serif`
}

function layout(): void {
  const text = glyphs.map((glyph) => glyph.char).join("")
  const boxWidth = Math.min(size.width - 40, 1180)
  const boxTop = size.height * 0.16
  const boxHeight = size.height * 0.42
  let lines: [number, number][] = []
  for (fontSize = clamp(size.width * 0.085, 40, 104); fontSize > 20; fontSize *= 0.92) {
    context.font = font(fontSize)
    lines = []
    let start = 0
    let lastSpace = -1
    for (let i = 0; i < text.length; i++) {
      if (text[i] === " ") lastSpace = i
      if (text[i] === "\n" || context.measureText(text.slice(start, i + 1)).width > boxWidth) {
        const end = text[i] === "\n" ? i : lastSpace > start ? lastSpace : i
        lines.push([start, end])
        start = text[end] === " " || text[end] === "\n" ? end + 1 : end
      }
    }
    lines.push([start, text.length])
    if (lines.length * fontSize * 1.28 < boxHeight) break
  }
  const top = boxTop + (boxHeight - lines.length * fontSize * 1.28) / 2 + fontSize * 0.7
  lines.forEach(([start, end], row) => {
    const line = text.slice(start, end)
    const left = (size.width - context.measureText(line).width) / 2
    for (let i = start; i < end; i++) {
      const before = context.measureText(text.slice(start, i)).width
      const own = context.measureText(text.slice(start, i + 1)).width - before
      glyphs[i].x = left + before + own / 2
      glyphs[i].y = top + row * fontSize * 1.28
    }
  })
  for (const glyph of glyphs) if (glyph.body?.goal && glyph.isLinked) Object.assign(glyph.body.goal, { x: glyph.x, y: glyph.y, fontSize })
}

/** Brings the drawn letters in line with the text field, keeping those that did not change. */
function sync(text: string): void {
  let prefix = 0
  while (prefix < glyphs.length && prefix < text.length && glyphs[prefix].char === text[prefix]) prefix++
  let suffix = 0
  while (suffix < glyphs.length - prefix && suffix < text.length - prefix && glyphs[glyphs.length - 1 - suffix].char === text[text.length - 1 - suffix]) suffix++
  for (const glyph of glyphs.slice(prefix, glyphs.length - suffix)) if (glyph.body?.goal) glyph.body.goal = null
  const inserted = [...text.slice(prefix, text.length - suffix)].map((char): Glyph => ({ char, x: 0, y: 0, bornAt: now, isSilent: false, isLinked: false, hasFlown: false, body: null }))
  // Characters outside the basic plane would break the one-to-one match with the text field.
  if (inserted.length !== text.length - suffix - prefix) return
  glyphs = [...glyphs.slice(0, prefix), ...inserted, ...glyphs.slice(glyphs.length - suffix)]
  layout()
  isSettled = false
  lastInput = now
  hushMessage()
  judge(false)
}

/** Totals worth a comparison with the other visitors. */
const LETTER_MILESTONES = [25, 100, 250, 1000]

/** Decides which letters fall and which come back. The last word is spared while it is being typed. */
function judge(isPausing: boolean): void {
  const text = glyphs.map((glyph) => glyph.char).join("")
  const words = [...text.matchAll(/\p{L}+/gu)].map((match) => ({ text: match[0], start: match.index, end: match.index + match[0].length }))
  ties = []
  let fallen = 0
  words.forEach((word, w) => {
    const isComplete = word.end < text.length || isPausing
    if (!isComplete) {
      for (let i = word.start; i < word.end; i++) release(glyphs[i], false)
      return
    }
    if (/^oiseaux?$/i.test(word.text) && !glyphs[word.start].hasFlown) return flyAway(word.start, word.end)
    const next = words[w + 1]
    const between = next ? text.slice(word.end, next.start) : ""
    const silent = silentLetters(word.text, words[w - 1]?.text)
    // Punctuation breaks the liaison, a space or a hyphen does not. The next word must have started for real.
    const isNextKnown = next && (next.text.length > 1 || next.end < text.length || isPausing)
    const liaison = next && isNextKnown && /^[ -]$/.test(between) ? findLiaison(word.text, next.text, between === "-") : null
    silent.forEach((isSilent, k) => {
      const glyph = glyphs[word.start + k]
      if (!glyph || glyph.hasFlown) return
      const isLinked = liaison?.index === k
      if (isLinked && !glyph.isLinked) {
        if (liaison?.sound === "z") playNoise({ frequency: 5200, duration: 0.22, gain: 0.5, q: 3 })
        else playNoise({ frequency: 2600, duration: 0.05, gain: 0.8 })
      }
      if (isSilent && !isLinked && !glyph.body) fallen++
      glyph.isLinked = isLinked
      if (isLinked) ties.push({ from: word.start + k, to: next.start })
      release(glyph, isSilent && !isLinked)
    })
  })
  if (fallen && !isDemo) {
    const before = trail.traits.silentLetters ?? 0
    recordTrait("silentLetters", fallen, "sum")
    const total = before + fallen
    reach("sentence")
    for (const step of [25, 100, 250, 1000] as const) if (before < step && total >= step) reach(`letters-${step}`)
    if (LETTER_MILESTONES.some((milestone) => before < milestone && total >= milestone)) {
      void tell("silent-letters", total).then((sentence) => sentence && narrator.say(t(`${total} lettres par terre depuis votre arrivée. ${sentence}`, `${total} letters on the floor since you arrived. ${sentence}`), 7))
    }
  }
  const letters = words.reduce((sum, word) => sum + word.text.length, 0)
  const silentCount = glyphs.filter((glyph) => glyph.isSilent).length
  const saved = ties.length
  if (letters && !silentCount) count.textContent = t("Tout s’entend. C’est rare.", "Everything can be heard. That is rare.")
  else count.textContent = letters
    ? t(
        `${silentCount} lettre${silentCount > 1 ? "s" : ""} sur ${letters} ${silentCount > 1 ? "ne s’entendent" : "ne s’entend"} pas${saved ? `, ${saved} repêchée${saved > 1 ? "s" : ""} par une liaison` : ""}.`,
        `${silentCount} letter${silentCount === 1 ? "" : "s"} out of ${letters} cannot be heard${saved ? `, ${saved} saved by a liaison` : ""}.`,
      )
    : t("Écrivez une phrase.", "Write a sentence in French.")
}

function release(glyph: Glyph, isSilent: boolean): void {
  glyph.isSilent = isSilent
  if (isSilent) {
    if (glyph.body) glyph.body.goal = null
    else glyph.body = pile.add({ char: glyph.char, x: glyph.x, y: glyph.y, fontSize })
  } else if (glyph.body) {
    if (!pile.bodies.includes(glyph.body)) glyph.body = null
    else glyph.body.goal = { x: glyph.x, y: glyph.y, angle: 0, fontSize }
  }
}

function flyAway(start: number, end: number): void {
  for (let i = start; i < end; i++) {
    const glyph = glyphs[i]
    glyph.hasFlown = true
    if (glyph.body) pile.remove(glyph.body)
    glyph.body = null
    flock.push({ char: glyph.char, x: glyph.x, y: glyph.y, vx: 40 + Math.random() * 50, vy: -20 - Math.random() * 50, phase: Math.random() * TAU, fontSize })
  }
  narrator.interrupt(t("Aucune de ses lettres ne se prononce comme elle s’écrit. Il préfère partir.", "None of its letters sounds the way it is written. It would rather leave."), 5)
  ;[1568, 1760, 2093, 1760, 2349].forEach((frequency, i) => setTimeout(() => playTone({ frequency, duration: 0.12, gain: 0.05 }), i * 110))
  if (!trail.found.includes("lettres-muettes") && !pile.bodies.some((body) => body.isShard)) {
    pile.add({ char: "", x: glyphs[start].x, y: glyphs[start].y, fontSize: 76, radius: 24, isShard: true })
  }
}

/** When nobody writes, the fallen letters borrow one another to say something. */
function speak(): void {
  const free = pile.bodies.filter((body) => !body.goal && !body.isShard && !glyphs.some((glyph) => glyph.body === body && !glyph.isSilent))
  for (let attempt = 0; attempt < MESSAGES.length; attempt++) {
    const message = MESSAGES[(messageIndex + attempt) % MESSAGES.length]
    const chosen: Body[] = []
    for (const letter of message) {
      const body = free.find((candidate) => candidate.char.toLowerCase() === letter && !chosen.includes(candidate))
      if (!body) break
      chosen.push(body)
    }
    if (chosen.length < message.length) continue
    const pixels = clamp(size.width * 0.08, 36, 84)
    context.font = font(pixels)
    const width = context.measureText(message).width
    chosen.forEach((body, i) => {
      const before = context.measureText(message.slice(0, i)).width
      const own = context.measureText(message.slice(0, i + 1)).width - before
      body.goal = { x: (size.width - width) / 2 + before + own / 2, y: pile.floor - Math.min(size.height * 0.2, 170), angle: 0, fontSize: pixels }
    })
    speaking = { bodies: chosen, until: now + 4.5 }
    messageIndex = (messageIndex + attempt + 1) % MESSAGES.length
    ;[523, 587, 659, 587].forEach((frequency, i) => setTimeout(() => playTone({ frequency, duration: 0.9, gain: 0.025 }), i * 160))
    return
  }
  nextMessageAt = now + 4
}

function hushMessage(): void {
  if (!speaking) return
  for (const body of speaking.bodies) if (!glyphs.some((glyph) => glyph.body === body && !glyph.isSilent)) body.goal = null
  speaking = null
  nextMessageAt = now + 9
}

function write(text: string): void {
  isDemo = false
  field.value = text
  sync(text)
}

function drawLetter(char: string, x: number, y: number, pixels: number, color: string, angle = 0, stretch = 1): void {
  context.save()
  context.translate(x, y)
  context.rotate(angle)
  context.scale(1, stretch)
  context.font = font(pixels)
  context.fillStyle = color
  context.fillText(char, 0, 0)
  context.restore()
}

function render(time: number): void {
  context.setTransform(size.ratio, 0, 0, size.ratio, 0, 0)
  context.fillStyle = "#04060d"
  context.fillRect(0, 0, size.width, size.height)
  const glow = context.createRadialGradient(size.width / 2, pile.floor + 60, 0, size.width / 2, pile.floor + 60, size.width * 0.6)
  glow.addColorStop(0, "rgba(255,201,120,0.13)")
  glow.addColorStop(1, "rgba(255,201,120,0)")
  context.fillStyle = glow
  context.fillRect(0, 0, size.width, size.height)
  context.textAlign = "center"
  context.textBaseline = "middle"

  // The curved tie is the sign used by French teachers to mark a liaison.
  for (const { from, to } of ties) {
    const start = glyphs[from]
    const end = glyphs[to]
    if (!start || !end || Math.abs(start.y - end.y) > 4) continue
    const y = start.y + fontSize * 0.52
    context.strokeStyle = "#ffc978"
    context.lineWidth = Math.max(2, fontSize * 0.035)
    context.lineCap = "round"
    context.beginPath()
    context.moveTo(start.x, y)
    context.quadraticCurveTo((start.x + end.x) / 2, y + fontSize * 0.28, end.x, y)
    context.stroke()
  }
  const attached = new Set<Body>()
  for (const glyph of glyphs) {
    if (glyph.hasFlown || glyph.char === " " || glyph.char === "\n") continue
    if (glyph.body && !glyph.isSilent) {
      attached.add(glyph.body)
      const { body } = glyph
      if (body.goal && Math.hypot(body.x - glyph.x, body.y - glyph.y) < 1.2) {
        pile.remove(body)
        glyph.body = null
      } else {
        drawLetter(glyph.char, body.x, body.y, body.fontSize, "#ffc978", body.angle)
        continue
      }
    }
    if (glyph.isSilent) continue
    const arrival = clamp((time - glyph.bornAt) / 0.14, 0, 1)
    drawLetter(glyph.char, glyph.x, glyph.y + (1 - arrival) * 9, fontSize, glyph.isLinked ? "#ffc978" : "#f3f1e9")
  }
  for (const body of pile.bodies) {
    if (attached.has(body)) continue
    if (body.isShard) drawShard(context, body.x, body.y, 24, time)
    else drawLetter(body.char, body.x, body.y, body.fontSize, body.goal ? "#f3f1e9" : "#7d879b", body.angle)
  }
  for (const bird of flock) drawLetter(bird.char, bird.x, bird.y, bird.fontSize, "#ffc978", Math.atan2(bird.vy, bird.vx) * 0.6, Math.cos(time * 17 + bird.phase) * 0.5 + 0.62)

  if (!isDemo && document.activeElement === field && time % 1.1 < 0.6) {
    const at = field.selectionEnd
    const previous = glyphs[at - 1]
    context.font = font(fontSize)
    const isNewLine = previous?.char === "\n"
    const x = previous && !isNewLine ? previous.x + context.measureText(previous.char).width / 2 + 3 : glyphs[at] ? glyphs[at].x - context.measureText(glyphs[at].char).width / 2 - 3 : size.width / 2
    const y = previous ? previous.y + (isNewLine ? fontSize * 1.28 : 0) : (glyphs[at]?.y ?? size.height * 0.37)
    context.fillStyle = "#ffc978"
    context.fillRect(x, y - fontSize * 0.46, 3, fontSize * 0.86)
  }
}

function frame(dt: number, time: number): void {
  now = time
  if (isDemo) {
    demoTimer -= dt
    if (demoTimer <= 0 && glyphs.length < demoText.length) {
      sync(demoText.slice(0, glyphs.length + 1))
      demoTimer = 0.05 + Math.random() * 0.07
      if (glyphs.length === demoText.length) narrator.say(t("À vous. Écrivez une phrase, tout ce qui ne s’entend pas tombera.", "Your turn. Write in French: whatever cannot be heard will fall."), 9)
    }
  }
  const idle = now - lastInput
  if (!isSettled && idle > 1) {
    isSettled = true
    judge(true)
  }
  if (speaking && now > speaking.until) hushMessage()
  else if (!speaking && isSettled && idle > 6 && now > nextMessageAt && glyphs.length > 0 && !(isDemo && glyphs.length < demoText.length)) speak()

  const steps = Math.max(1, Math.round(dt / (1 / 120)))
  let impact = 0
  for (let i = 0; i < steps; i++) impact = Math.max(impact, pile.step(dt / steps))
  if (impact > 420) playTone({ frequency: 170 + Math.random() * 130, duration: 0.09, gain: clamp(impact / 16000, 0.01, 0.07), type: "triangle" })
  for (let i = flock.length - 1; i >= 0; i--) {
    const bird = flock[i]
    bird.vx += (260 - bird.vx) * dt * 0.8
    bird.vy += (-190 + Math.sin(time * 3 + bird.phase) * 120 - bird.vy) * dt * 1.6
    bird.x += bird.vx * dt
    bird.y += bird.vy * dt
    if (bird.y < -90 || bird.x > size.width + 90) flock.splice(i, 1)
  }
  narrator.update(dt)
  render(time)
}

field.addEventListener("input", () => {
  const { value } = field
  if (isDemo) {
    isDemo = false
    narrator.silence()
  }
  sync(value)
})
canvas.addEventListener("pointerdown", (event) => {
  const body = pile.at(event.clientX, event.clientY)
  if (body?.isShard) {
    pile.remove(body)
    findShard("lettres-muettes")
    return
  }
  if (body && !body.goal) {
    event.preventDefault()
    body.vy = -620 - Math.random() * 260
    body.vx = (Math.random() - 0.5) * 260
    playTone({ frequency: 220 * 2 ** (((body.char.toLowerCase().charCodeAt(0) - 97) % 15) / 7), duration: 0.6, gain: 0.07, type: "triangle" })
  }
})
byId("example").addEventListener("click", () => {
  write(EXAMPLES[nextExample % EXAMPLES.length])
  nextExample++
})
byId("clear").addEventListener("click", () => {
  write("")
  field.focus()
})
offerShare(byId("share"), ({ compare }) => {
  const letters = glyphs.map(({ char, isSilent, isLinked }) => ({ char, isSilent, isLinked }))
  const text = letters.map(({ char }) => char).join("")
  const total = text.match(/\p{L}/gu)?.length ?? 0
  if (!total) {
    count.textContent = t("Écrivez d’abord une phrase.", "Write a sentence in French first.")
    return null
  }
  const silent = letters.filter(({ isSilent }) => isSilent).length
  const facts = [{ value: formatNumber(total - silent), label: t("lettres suffisent pour la dire", "letters are enough to say it") }]
  if (ties.length) facts.push({ value: formatNumber(ties.length), label: t(ties.length > 1 ? "repêchées par une liaison" : "repêchée par une liaison", "saved by a liaison") })
  const dropped = trail.traits.silentLetters ?? 0
  if (dropped > silent) facts.push({ value: formatNumber(dropped), label: t("lettres tombées depuis mon arrivée", "letters dropped since I arrived") })
  const bonds = [...ties]
  return {
    file: "lettres-muettes",
    text: t("Regardez tomber ce qui ne s’entend pas.", "Watch what cannot be heard fall."),
    path: `${location.pathname}#${encodeURIComponent(text)}`,
    card: {
      title: t("Lettres muettes", "Silent letters"),
      headline: silent
        ? t(`${silent} lettre${silent > 1 ? "s" : ""} sur ${total} ${silent > 1 ? "ne servent" : "ne sert"} à rien dans ma phrase.`, `${silent} letter${silent > 1 ? "s" : ""} out of ${total} do${silent > 1 ? "" : "es"} nothing in my French sentence.`)
        : t("Dans ma phrase, tout s’entend. C’est rare.", "Everything can be heard in my French sentence. That is rare."),
      facts,
      crowd: compare("silent-letters"),
      colors: NIGHT,
      paint: (surface, view) => paintSentence(surface, view, letters, bonds),
    },
  }
})

function readAddress(): string {
  try {
    return decodeURIComponent(location.hash.slice(1)).slice(0, 130)
  } catch {
    return ""
  }
}

let isReady = false
fitCanvas(canvas, (next) => {
  size = next
  pile.width = next.width
  pile.floor = next.height - byId("ledger-anchor").offsetHeight - 16
  if (isReady) layout()
})
void document.fonts.load(font(80)).then(() => {
  isReady = true
  const received = readAddress()
  if (received) demoText = received
  layout()
  startLoop(frame)
  if (matchMedia("(hover: hover)").matches) field.focus()
})
if (import.meta.env.DEV) Object.assign(window, { lab: { write, pile, speak, get glyphs() { return glyphs } } })
