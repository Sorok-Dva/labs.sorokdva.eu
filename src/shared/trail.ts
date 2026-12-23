import type { QuestionId } from "./census.ts"
import { record } from "./community.ts"
import { LIGHTS } from "./gathering.ts"
import { t } from "./i18n.ts"
import { keeper } from "./keeper.ts"
import { TAU } from "./math.ts"
import { playTone } from "./sound.ts"

/**
 * The treasure hunt that runs under the whole cabinet.
 * The knob of the fake drawer broke into six shards, one hidden in each experience.
 * The hunt itself is kept in this browser only. The census (community.ts) receives anonymous counts of the traits.
 */
const STORAGE_KEY = "labs:trail"
/** Kept apart: it is written in the middle of another page, by whoever was there. */
const LIGHT_KEY = "labs:light"

export const SHARD_IDS = ["microcosm", "drone-swarm", "foret-procedurale", "illusions-visuelles", "fractales-vivantes", "lettres-muettes"] as const
export type ShardId = (typeof SHARD_IDS)[number]

export interface Traits {
  /** Species the visitor let die in Microcosm. */
  extinctSpecies?: number
  /** Fewest fish the visitor had to convince to turn the whole school. */
  fishConvinced?: number
  /** Longest time the forest was left alone, in seconds, according to the clock of the visitor. */
  stillness?: number
  /** Average error against the illusions, in percent. */
  eyeError?: number
  /** Deepest floor reached inside a fractal. */
  fractalDepth?: number
  /** Silent letters dropped so far. */
  silentLetters?: number
}

interface TrailState {
  found: ShardId[]
  traits: Traits
  knobBroken: boolean
  knobMended: boolean
  /** The drawer that says no eventually gave in. */
  noConvinced: boolean
  finished: boolean
}

const EMPTY: Omit<TrailState, "found" | "traits"> = { knobBroken: false, knobMended: false, noConvinced: false, finished: false }

/** Question of the census answered by each trait. */
const TRAIT_QUESTIONS: Record<keyof Traits, QuestionId> = {
  extinctSpecies: "extinct-species",
  fishConvinced: "fish-convinced",
  stillness: "stillness",
  eyeError: "eye-error",
  fractalDepth: "fractal-depth",
  silentLetters: "silent-letters",
}

function load(): TrailState {
  const empty: TrailState = { found: [], traits: {}, ...EMPTY }
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<TrailState> | null
    if (!stored) return empty
    return {
      found: SHARD_IDS.filter((id) => stored.found?.includes(id)),
      traits: typeof stored.traits === "object" && stored.traits ? stored.traits : {},
      knobBroken: stored.knobBroken === true,
      knobMended: stored.knobMended === true,
      noConvinced: stored.noConvinced === true,
      finished: stored.finished === true,
    }
  } catch {
    return empty
  }
}

const state = load()

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Without storage the hunt still works, one page at a time.
  }
}

export const trail = {
  get found(): readonly ShardId[] {
    return state.found
  },
  get traits(): Readonly<Traits> {
    return state.traits
  },
  get isComplete(): boolean {
    return state.found.length === SHARD_IDS.length
  },
  get knobBroken(): boolean {
    return state.knobBroken
  },
  get knobMended(): boolean {
    return state.knobMended
  },
  get noConvinced(): boolean {
    return state.noConvinced
  },
  get finished(): boolean {
    return state.finished
  },
  breakKnob(): void {
    state.knobBroken = true
    save()
  },
  mendKnob(): void {
    state.knobMended = true
    save()
  },
  convinceNo(): void {
    state.noConvinced = true
    save()
  },
  finish(): void {
    state.finished = true
    save()
  },
  reset(): void {
    Object.assign(state, { found: [], traits: {}, ...EMPTY })
    save()
    keeper.forget()
    try {
      localStorage.removeItem(LIGHT_KEY)
    } catch {
      // Nothing was kept either.
    }
  },
}

/** Which of the lights belongs to this visitor, if they were there. Only this browser knows. */
export function keptLight(): number | null {
  try {
    const light = Number(localStorage.getItem(LIGHT_KEY) ?? -1)
    return Number.isInteger(light) && light >= 0 && light < LIGHTS ? light : null
  } catch {
    return null
  }
}

export function keepLight(light: number): void {
  try {
    localStorage.setItem(LIGHT_KEY, String(light))
  } catch {
    // The visitor will have to remember it alone.
  }
}

export function recordTrait(key: keyof Traits, value: number, keep: "lowest" | "highest" | "latest" | "sum"): void {
  const previous = state.traits[key]
  if (previous === undefined || keep === "latest") state.traits[key] = value
  else if (keep === "sum") state.traits[key] = previous + value
  else state.traits[key] = keep === "lowest" ? Math.min(previous, value) : Math.max(previous, value)
  save()
  record(TRAIT_QUESTIONS[key], state.traits[key]!)
}

/** Letter engraved on each shard. Put in the right order, they name what the locked drawer contains. */
export const ENGRAVINGS: Record<ShardId, string> = {
  microcosm: "R",
  "drone-swarm": "I",
  "foret-procedurale": "O",
  "illusions-visuelles": "M",
  "fractales-vivantes": "R",
  "lettres-muettes": t("I", "R"),
}
export const SECRET = t("MIROIR", "MIRROR")

/** Pages of the keeper's notebook, one per shard. */
export const NOTEBOOK: Record<ShardId, string> = {
  microcosm: t(
    "Je lui ai cherché une mère pendant des semaines. Elle n’en a pas. Quelqu’un l’a posée là, et je suis seul ici.",
    "I spent weeks looking for its mother. It has none. Someone put it there, and I am alone in here.",
  ),
  "drone-swarm": t(
    "Il nage à l’envers des autres et ne percute jamais personne. Je crois que c’est moi qu’il suit.",
    "It swims against all the others and never bumps into anyone. I think I am the one it follows.",
  ),
  "foret-procedurale": t(
    "Les arbres marchent quand je ne bouge plus. Alors j’ai fait semblant de dormir. L’un d’eux a une fenêtre.",
    "The trees walk when I stop moving. So I pretended to be asleep. One of them has a window.",
  ),
  "illusions-visuelles": t(
    "J’ai tout réglé jusqu’à ce que ça paraisse juste. Depuis, je me méfie de ce qui me paraît juste.",
    "I adjusted everything until it looked right. Since then I have been wary of what looks right.",
  ),
  "fractales-vivantes": t(
    "Tout au fond du trait, j’ai retrouvé mon cabinet. Dans son tiroir, il y avait un trait.",
    "At the very bottom of the stroke, I found my cabinet. In its drawer, there was a stroke.",
  ),
  "lettres-muettes": t(
    "Les lettres muettes ne dorment pas. Elles prennent des notes. Elles parlent de vous.",
    "Silent letters are not asleep. They are taking notes. They are writing about you.",
  ),
}

/** Collects a shard and shows the matching page of the notebook. Does nothing when already found. */
export function findShard(id: ShardId): boolean {
  if (state.found.includes(id)) return false
  state.found.push(id)
  save()
  ;[523, 784, 1175, 1568].forEach((frequency, index) => setTimeout(() => playTone({ frequency, duration: 1.6, gain: 0.07, type: "triangle" }), index * 130))

  const dialog = document.createElement("dialog")
  dialog.className = "shard-note"
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 240
  const context = canvas.getContext("2d")!
  const draw = () => {
    if (!dialog.isConnected) return
    context.clearRect(0, 0, 240, 240)
    drawShard(context, 120, 120, 62, performance.now() / 1000)
    requestAnimationFrame(draw)
  }
  const count = state.found.length
  const title = document.createElement("h2")
  title.textContent = trail.isComplete ? t("Le dernier éclat de la poignée", "The last shard of the knob") : t("Un éclat de laiton", "A shard of brass")
  const page = document.createElement("blockquote")
  page.textContent = NOTEBOOK[id]
  const hint = document.createElement("p")
  hint.textContent = trail.isComplete
    ? t("Les six éclats sont réunis. Allez les assembler dans le tiroir vide du cabinet.", "All six shards are together. Go and assemble them in the empty drawer of the cabinet.")
    : count === 1
      ? t("On dirait un morceau de poignée. Il y en a sûrement d’autres.", "It looks like a piece of a drawer knob. There must be more.")
      : t(`${count} éclats sur 6. Ils vous attendent dans le tiroir vide.`, `${count} shards out of 6. They are waiting in the empty drawer.`)
  const engraving = document.createElement("p")
  engraving.textContent = t(`Une lettre est gravée dessus : ${ENGRAVINGS[id]}.`, `A letter is engraved on it: ${ENGRAVINGS[id]}.`)
  const close = document.createElement("button")
  close.type = "button"
  close.className = "button"
  close.textContent = t("Le garder", "Keep it")
  close.addEventListener("click", () => dialog.close())
  dialog.addEventListener("close", () => dialog.remove())
  dialog.append(canvas, title, page, engraving, hint, close)
  document.body.append(dialog)
  dialog.showModal()
  draw()
  return true
}

/** One sixth of a brass knob, slowly turning. The same object in every world, so that it can be recognised. */
export function drawShard(context: CanvasRenderingContext2D, x: number, y: number, radius: number, time: number, alpha = 1): void {
  const glint = 0.5 + 0.5 * Math.sin(time * 2.1)
  context.save()
  context.globalAlpha *= alpha
  context.translate(x, y)
  context.rotate(time * 0.35)
  const wedge = () => {
    context.beginPath()
    context.moveTo(-radius * 0.55, 0)
    context.arc(-radius * 0.55, 0, radius * 1.5, -TAU / 12, TAU / 12)
    context.closePath()
  }
  const brass = context.createLinearGradient(-radius * 0.5, -radius, radius, radius)
  brass.addColorStop(0, "#7a4a16")
  brass.addColorStop(0.35, "#e0ab5c")
  brass.addColorStop(0.48 + glint * 0.12, "#fff4d6")
  brass.addColorStop(0.72, "#c98a35")
  brass.addColorStop(1, "#5e3710")
  wedge()
  context.shadowColor = "rgba(255,201,120,0.9)"
  context.shadowBlur = radius * (0.4 + glint * 0.6)
  context.fillStyle = brass
  context.fill()
  context.restore()
}
