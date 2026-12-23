import "./style.css"
import * as THREE from "three"
import { mountChrome } from "../../shared/chrome.ts"
import { reach } from "../../shared/follow.ts"
import { formatDuration, formatNumber, t } from "../../shared/i18n.ts"
import { reducedMotion, startLoop } from "../../shared/loop.ts"
import { clamp, damping, smoothstep } from "../../shared/math.ts"
import { byId, setAwayTitle } from "../../shared/page.ts"
import { drawCover } from "../../shared/postcard.ts"
import { offerShare } from "../../shared/share.ts"
import { signal } from "../../shared/signal.ts"
import { isSoundOn, onSoundChange, playNoise, playTone, setSound } from "../../shared/sound.ts"
import { LeftBehind } from "../../shared/stray.ts"
import { tell } from "../../shared/standings.ts"
import { answerTo, type Refusal, refuses } from "../../shared/weeds.ts"
import { Ambience } from "./ambience.ts"
import { purr } from "./purr.ts"
import { isAlmost, normalize, readText } from "./words.ts"
import { Chase, HIDEOUTS } from "./chase.ts"
import { Deck } from "./deck.ts"
import { Karaoke } from "./karaoke.ts"
import { Dust } from "./dust.ts"
import { Eyes } from "./eyes.ts"
import { Journey, type Step } from "./journey.ts"
import type { Action, Thing, World } from "./kit.ts"
import { type Label, Labels, PATIENCE } from "./labels.ts"
import { showMap } from "./map.ts"
import { keep, MOST_SEEDS, recall } from "./memory.ts"
import { type Name, PLACES, type PlaceId, TITLES } from "./places.ts"
import { Stage } from "./stage.ts"
import { Worlds } from "./worlds.ts"

/** Hidden things that can be felt at the same time: there is always something close, never everything at once. */
const FELT = 4
/** Least angle between two of them, seen from where one stands. */
const APART = 0.13
/** Things to name around the runaway dots before they leave by themselves. */
const CORNERED = 3
/** Lit things needed in the room before a signature can be made out on the desk. */
const SIGNED = 4
/** Lit things needed before somebody can be found. */
const ENOUGH = 16
const isTouch = matchMedia("(pointer: coarse)").matches
const IDS = Object.keys(PLACES) as PlaceId[]

/** Writes something the search of the browser cannot find. */
function write(element: HTMLElement, text: string): void {
  element.textContent = ""
  element.dataset.said = text
}

mountChrome({
  slug: "personne-1-resultat",
  title: t("Personne : 1 résultat", "Nobody: 1 result"),
  hasSound: true,
  write,
  notice: [
    t("Au départ, il n’y a rien. Écrivez le nom de ce qu’on trouverait dans une pièce : si c’est là, ça existe. La recherche de votre navigateur marche aussi.", "At first, there is nothing. Type the name of something you would find in a room: if it is there, it exists. The search of your browser works too."),
    t("Par endroits, la poussière flotte autrement : il y a quelque chose. À vous de deviner quoi, d’après le lieu et ce qui l’entoure.", "In some spots, the dust floats differently: there is something there. It is up to you to guess what, from the place and from what is around it."),
    t("Passez sur une chose pour lire son nom. Si une petite porte y est dessinée, elle s’ouvre : on y entre en cliquant dessus ou en zoomant, et on en sort avec la touche Échap ou en dézoomant. Dedans, il y a encore de quoi chercher.", "Point at a thing to read its name. If there is a little door on it, it opens: go in by clicking on it or by zooming, come out with the Escape key or by zooming out. Inside, there is more to search for."),
    t("Ce que vous écrivez reste chez vous. Le registre ne retient que la première chose trouvée dans la pièce et le nombre de portes passées.", "What you type stays with you. The register only keeps the first thing found in the room and the number of doors you went through."),
  ],
})
setAwayTitle("Il fait toujours noir", "It is still dark")

const [voice, trail, hunt, count] = [byId("voice"), byId("trail"), byId("hunt"), byId("count")]
const query = byId<HTMLInputElement>("query")
const [go, map, share, again] = ["go", "map", "share", "again"].map((id) => byId<HTMLButtonElement>(id))
new LeftBehind("personne-1-resultat", 1).listen(byId("finder"), query, () => (count.textContent = t("1 résultat", "1 result")))
const out = byId<HTMLAnchorElement>("out")
const read = byId("read")
const listen = byId("listen")
const requests = byId("requests")
/** Away from what one is looking at from close up. */
const back = Object.assign(document.createElement("button"), { type: "button", className: "button is-quiet" })
write(back, t("Reculer", "Step back"))
back.addEventListener("click", () => journey.stand(null))

const stored = recall()
const lit = Object.fromEntries(IDS.map((id) => [id, new Set(stored.lit[id] ?? [])])) as Record<PlaceId, Set<string>>
/** What is still hidden, but can be felt. */
const felt = Object.fromEntries(IDS.map((id) => [id, new Set<string>()])) as Record<PlaceId, Set<string>>
const chase = new Chase()
if (stored.fled) chase.fled = new Map(Object.entries(stored.fled) as [PlaceId, string][])
let seeds = stored.seeds
let deepest = stored.deepest
let hasNightSight = chase.isOver
let isOver = lit.room.has("somebody")
let foundCount = 0
let searchedFor = 0
let lastWord = ""

function save(): void {
  keep({ lit: Object.fromEntries(IDS.filter((id) => lit[id].size).map((id) => [id, [...lit[id]]])), seeds, fled: chase.fled && Object.fromEntries(chase.fled), deepest })
}

function openStage(): Stage {
  try {
    return new Stage(byId<HTMLCanvasElement>("stage"))
  } catch (error) {
    write(voice, t("Cette pièce a besoin de la 3D (WebGL).\nVotre navigateur ne la propose pas, ou l’a désactivée.", "This room needs 3D graphics (WebGL).\nYour browser does not have it, or has turned it off."))
    throw error
  }
}
const stage = openStage()
const { camera } = stage
await document.fonts.ready
/** What the screens of the scene show: pictures of it are shared. */
let shown = { typed: "", text: "" }
function typed(): string {
  const now = query.value || lastWord
  if (now !== shown.typed) shown = { typed: now, text: [null, "people"].includes(refuses(now)) ? now : "…" }
  return shown.text
}
const deck = new Deck(byId("player"), new Karaoke(byId("karaoke")))
/** Only what was taken is given back: some already were in full screen. */
let isScreenTaken = false
function fillScreen(isFull: boolean): void {
  if (isFull && !document.fullscreenElement) {
    // Some phones only do this for films. The show goes on in the page, then.
    document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).then(() => (isScreenTaken = true), () => {})
  } else if (!isFull && isScreenTaken) {
    isScreenTaken = false
    if (document.fullscreenElement) void document.exitFullscreen()
  }
}
const worlds = new Worlds(stage, lit, {
  typed,
  deck,
  say: (text) => (hush(), say(text, true)),
  stand: (spot, isCut) => journey.stand(spot, isCut),
  standing: (id) => (id === here() ? journey.spotIn(id) : null),
  fillScreen,
  rehearse: (object) => stage.rehearse(object),
})
// What was sown before anybody had been to the desert has been growing there.
worlds.onBuilt = (_, world) => seeds.forEach((word) => world.sow?.(word))
const journey = new Journey(worlds.worldOf, stage.size, reducedMotion)
const eyes = new Eyes()
const dust = new Dust(reducedMotion)
const ambience = new Ambience()
// On a small window the buttons take several lines, and the voice stays above them.
const actions = document.querySelector<HTMLElement>(".room-actions")!
new ResizeObserver(() => actions.parentElement!.style.setProperty("--actions-height", `${actions.offsetHeight}px`)).observe(actions)
stage.above = dust.scene
const labels = new Labels(byId("words"), choose, (name, word) => light(name, word))

const here = (): PlaceId => journey.id
/** What can be named here. The cat of the room is somewhere else for as long as the chase lasts. */
const namesHere = (): readonly Name[] => worlds.namesOf(here()).filter(({ key }) => !(key === "cat" && chase.isOn))
const nameOf = (id: PlaceId, key: string): Name | undefined => worlds.namesOf(id).find((name) => name.key === key)
const isSomebodyHere = (): boolean => chase.isOver || isOver || IDS.reduce((sum, id) => sum + lit[id].size, 0) >= ENOUGH

// What is said

interface Whisper {
  after: number
  text?: string
  act?: () => unknown
  /** Still to come, whatever is found in the meantime. */
  isKept?: boolean
}
let whispers: Whisper[] = []
/** Something has just happened: what was about to be said can wait. */
const hush = (): void => void (whispers = whispers.filter(({ isKept }) => isKept))
let voiceTimer = 0
function say(text: string, isMemory = false): void {
  clearTimeout(voiceTimer)
  voice.style.opacity = "0"
  voiceTimer = window.setTimeout(() => {
    voice.classList.toggle("is-memory", isMemory)
    write(voice, text)
    voice.style.opacity = "1"
  }, 180)
}

// What can be felt

/** What is felt next: the closest things to those that are lit. */
function feelAround(): void {
  const id = here()
  const world = worlds.worldOf(id)!
  const [known, close] = [lit[id], felt[id]]
  for (const key of known) close.delete(key)
  const isSigned = id === "room" && known.size >= SIGNED && !chase.fled
  const dark = namesHere().filter(({ key, isVague, isSecret }) => !known.has(key) && !isVague && !isSecret && (key !== "liightman" || id !== "room" || isSigned || close.has(key)))
  const hideout = hideoutHere()
  if (hideout) close.add(hideout)
  if (isSigned && !known.has("liightman")) close.add("liightman")
  if (hasNightSight) dark.forEach(({ key }) => close.add(key))
  else if (id !== "room" || known.size) {
    const spots = [...known].flatMap((key) => world.things.get(key)?.group.position ?? [])
    const farness = ({ key }: Name): number => Math.min(1e3, ...spots.map((spot) => spot.distanceTo(world.things.get(key)!.group.position)))
    if (spots.length) dark.sort((a, b) => farness(a) - farness(b))
    const [eye, heart] = [world.view.position, new THREE.Vector3()]
    const towards = (key: string): THREE.Vector3 => {
      const thing = world.things.get(key)!
      thing.group.updateWorldMatrix(true, false)
      return heart.copy(thing.heart).applyMatrix4(thing.group.matrixWorld).sub(eye).normalize().clone()
    }
    const taken = [...close].map(towards)
    for (const { key } of dark) {
      if (close.size >= FELT) break
      const way = towards(key)
      // Two clouds in the same spot would only make a bigger one.
      if (taken.some((other) => other.angleTo(way) < APART)) continue
      close.add(key)
      taken.push(way)
    }
  }
}

/** A hand passes over something hidden. */
function feel({ key }: Name): void {
  dust.hover(key)
  playNoise({ frequency: 520, duration: 0.5, gain: 0.22, q: 0.8 })
  hush()
  say(key === hideoutHere() ? t("Ça respire.", "It is breathing.") : dust.feel())
}

const hideoutHere = (): string | null => {
  const module = worlds.modules.get(here())
  return module ? chase.hideoutIn(here(), module, lit[here()]) : null
}

function writeLabels(): void {
  if (worlds.isOff) {
    labels.write([], new Set(), new Set(), null)
    dust.settle(journey.world, [])
    return showAround()
  }
  labels.write(namesHere().filter(({ key, isSecret }) => (key !== "somebody" || isSomebodyHere()) && (!isSecret || lit[here()].has(key)) && !awayFor(key)), lit[here()], felt[here()], chase.fled?.get(here()) ?? null)
  eyes.hide(journey.world, hideoutHere())
  // Behind the eyes, the dust would be in the way.
  dust.settle(journey.world, [...felt[here()]].filter((key) => key !== hideoutHere()))
  showAround()
}

// Light

/** Where a thing just named asks to be looked at. */
let focus: { at: THREE.Vector3; time: number } | null = null

function light(name: Name, word: string): void {
  turnOn()
  const id = here()
  const known = lit[id]
  if (known.has(name.key)) return
  if (name.key === "somebody") return finish()
  const hideout = hideoutHere()
  known.add(name.key)
  foundCount++
  reach("first-thing")
  lastWord = word
  hush()
  offerWay(null)
  document.body.classList.remove("is-dark")
  say(name.tell(word), name.isMemory)
  playNoise({ frequency: 2600, duration: 0.05, gain: 0.6, q: 3 })
  playTone({ frequency: 220 * 2 ** ([0, 3, 5, 7, 10][known.size % 5] / 12), duration: 2.4, gain: 0.16 })
  const thing = journey.world.things.get(name.key)!
  thing.group.updateWorldMatrix(true, false)
  if (!journey.world.view.closer) focus = { at: thing.heart.clone().applyMatrix4(thing.group.matrixWorld), time: 0 }
  if (thing.seenFrom !== null) journey.closenessGoal = thing.seenFrom
  call(name)
  if (id === "room" && known.size === 1) void tell("dark-first", name.key)
  if (name.key === "cat" || name.key === "lyra") purr()
  if (name.key === "liightman" && !chase.fled) whispers.push({ after: 5, act: startChase, isKept: true })
  feelAround()
  if (hideout && (name.key === hideout || ++cornered >= CORNERED)) flush(name)
  else if (!whispers.length) whispers = suggest(name)
  writeLabels()
  save()
  if (name.door) void worlds.open(name.door.to)
  if (name.link) offerExit(name.link)
  read.hidden = !name.isLetter
  if (name.key === "ehdia") signal("ehdia")
  if (namesHere().every(({ key, isVague, isSecret }) => isVague || isSecret || known.has(key))) signal("everything-lit")
}

/** What to try next, for whoever has stopped searching. */
function suggest(name: Name): Whisper[] {
  const id = here()
  if (foundCount === 1 && id === "room") return [{ after: 5, text: t("La lumière s’arrête là.\nPlus loin, la poussière contourne quelque chose.", "The light stops here.\nFurther on, the dust goes around something.") }]
  if (name.door && !deepest) return [{ after: 6, text: t("Ce qui a une petite porte s’ouvre.\nEt il y a de quoi chercher dedans.", "Whatever has a little door opens.\nAnd there is more to search inside.") }]
  if (id === "room" && !chase.fled && lit.room.size >= SIGNED && !lit.room.has("liightman")) return [{ after: 6, text: t("Un papier a bougé, sous le bureau.\nIl n’y a pourtant pas de vent.", "A paper moved, under the desk.\nThere is no wind, though.") }]
  if (namesHere().every(({ key, isVague, isSecret }) => isVague || isSecret || lit[id].has(key)) && id !== "room") return [{ after: 7, text: t("Tout est éclairé, ici.", "Everything is lit in here.") }]
  return [{ after: 22, text: t("Rien ne presse.\nLà où la poussière tourne, il y a quelque chose.", "There is no hurry.\nWhere the dust turns, there is something.") }]
}

function choose({ name, isLit }: Label): void {
  if (journey.isTravelling) return
  if (!isLit) feel(name)
  else if (name.door) enter(name)
  else tellOf(name)
}

/** Says again what there is to say about something. */
function tellOf(name: Name, word = name.guess): void {
  say(name.tell(word), name.isMemory)
  if (name.link) offerExit(name.link)
  read.hidden = !name.isLetter
  const thing = journey.world.things.get(name.key)
  if (thing?.seenFrom != null) journey.closenessGoal = thing.seenFrom
  call(name)
  journey.stand(name.key)
}

/** Whoever only comes when something is asked for. */
const awayFor = (key: string): Action | undefined => journey.world.actions.find(({ brings, isOn }) => brings === key && !isOn())

/** Something answers when it is spoken to. Whoever is away comes first. */
function call({ key }: Name): void {
  const action = awayFor(key)
  if (action) return void ask(action, false)
  journey.world.things.get(key)?.touch?.()
}

let isAsking = false
/** Asks for something, and says what comes of it if it was asked with a button or if it went wrong. */
async function ask(action: Action, isAloud: boolean): Promise<void> {
  if (isAsking) return
  const { world } = journey
  const [id, wasOn] = [here(), action.isOn()]
  isAsking = true
  const text = await action.act(() => stage.prepare(world))
  isAsking = false
  const isDone = action.isOn() !== wasOn
  if (isDone && !wasOn && action.brings) lit[id].add(action.brings)
  save()
  if (journey.world !== world) return
  if (text && (isAloud || !isDone)) say(text, isDone)
  if (journey.isSettled) writeLabels()
  writeRequests()
}

/** Only for whoever is close enough to see it happen. */
/** Where the song was published, for whoever wants to see the original. */
const source = byId("source") as HTMLAnchorElement
write(source, t("Voir sur YouTube", "Watch on YouTube"))
let isAway = false
source.addEventListener("click", () => {
  deck.pause()
  isAway = true
})
addEventListener("focus", () => {
  if (isAway && deck.song) deck.play()
  isAway = false
})
function writeSource(): void {
  source.hidden = !deck.song
  const address = deck.song ? `https://www.youtube.com/watch?v=${deck.song.video}` : ""
  if (address && source.href !== address) source.href = address
}

const isOffered = ({ near }: Action): boolean => (near ? near.includes(journey.spot ?? "") : !journey.world.view.closer || journey.closeness >= 0.4)

function writeRequests(): void {
  const { actions } = journey.world
  for (const [i, action] of actions.entries()) {
    const button = requests.children[i] as HTMLElement
    const text = isOffered(action) ? action.text() : ""
    button.hidden = !text
    if (text && button.dataset.said !== text) write(button, text)
  }
  back.hidden = !journey.spot
  writeSource()
  requests.hidden = !journey.isSettled || [...requests.children].every((button) => (button as HTMLElement).hidden)
}

// The chase

/** Things named around the dots since one came in. */
let cornered = 0
function startChase(): void {
  reach("chase")
  say(chase.start())
  // They went out by the door: it is there, then.
  lit.room.add("door")
  feelAround()
  if (journey.isSettled) writeLabels()
  save()
}

function flush(name: Name): void {
  const clue = chase.flush(here(), name.key, name.guess)
  playNoise({ frequency: 900, duration: 0.22, gain: 0.35, q: 1.2 })
  whispers = [{ after: 4, text: clue, isKept: true }]
  if (!chase.isOver) return
  signal("chase-over")
  reach("chase-over")
  whispers.push(
    { after: 10, text: t("Elle voit dans le noir.\nVous aussi, maintenant.", "She sees in the dark.\nNow you do too."), act: openEyes, isKept: true },
    { after: 20, text: t("Il y a encore quelqu’un ici.\nMais qui ?", "There is still somebody here.\nBut who?"), isKept: true },
  )
}

function openEyes(): void {
  hasNightSight = true
  purr()
  feelAround()
  if (journey.isSettled) writeLabels()
}

// The end, which locks nothing

function finish(): void {
  if (here() !== "room" || journey.level) {
    lastWord = SOMEBODY
    return goTo([], SOMEBODY)
  }
  if (!isOver) playTone({ frequency: 98, duration: 2.5, gain: 0.2 })
  isOver = true
  signal("somebody")
  reach("somebody")
  lit.room.add("somebody")
  save()
  whispers = []
  say(nameOf("room", "somebody")!.tell(SOMEBODY))
  feelAround()
  writeLabels()
}
const SOMEBODY = t("personne", "nobody")

/** Darkness over the room, for the pleasure of it: nothing that was found is ever lost. */
function turnOff(): void {
  worlds.isOff = true
  whispers = []
  focus = null
  query.value = count.textContent = ""
  offerWay(null)
  playNoise({ frequency: 1400, duration: 0.05, gain: 0.5, q: 3 })
  document.body.classList.add("is-dark")
  writeLabels()
  say(t("Il fait noir.\nTout est encore là.", "It is dark.\nEverything is still here."))
}

function turnOn(): void {
  if (!worlds.isOff) return
  worlds.isOff = false
  playNoise({ frequency: 2600, duration: 0.05, gain: 0.6, q: 3 })
  document.body.classList.toggle("is-dark", !lit.room.size)
  writeLabels()
  say("")
}

// Doors

const isLocked = ({ door }: Name): boolean => door?.needs !== undefined && !lit[here()].has(door.needs)
let rattledAt = -Infinity
/** Tried without what opens it. */
function rattle(): void {
  if (performance.now() - rattledAt < 2500) return
  rattledAt = performance.now()
  hush()
  for (const after of [0, 110]) setTimeout(playNoise, after, { frequency: 1100, duration: 0.05, gain: 0.45, q: 4 })
  say(t("Fermée.\nLe trou de la serrure est vide.", "Locked.\nThe keyhole is empty."))
}

function enter(name: Name): void {
  if (!journey.isSettled || !name.door) return
  if (isLocked(name)) return rattle()
  void worlds.open(name.door.to)
  if (name.door.kind === "glass") worlds.lookAround(journey.world, name.key)
  journey.enter(name)
  playNoise({ frequency: 420, duration: 1.6, gain: 0.3, q: 0.6 })
}

function leaveTo(level: number): void {
  if (level >= journey.way.length) return
  journey.leaveTo(level)
  playNoise({ frequency: 300, duration: 1.2, gain: 0.25, q: 0.6 })
}

/** Back from what one was looking at from close up, or out of the place. */
function stepOut(): void {
  if (journey.spot) journey.stand(null)
  else if (journey.level) leaveTo(journey.level - 1)
}

/** Doors still to go through, and the word that waits behind the last one. */
let route: { way: string[]; word: string | null } | null = null
function goTo(way: string[], word: string | null = null): void {
  turnOn()
  route = { way, word }
  offerWay(null)
}

/** The next step of the way, once the previous one is over. */
function follow(): void {
  if (!route || !journey.isSettled) return
  const { way, word } = route
  const keys = journey.way.slice(1, journey.level + 1).map(({ through }) => through!.key)
  let shared = 0
  while (shared < keys.length && keys[shared] === way[shared]) shared++
  if (shared < keys.length) return leaveTo(shared)
  if (shared < way.length) {
    const door = nameOf(here(), way[shared])
    if (!door?.door) return void (route = null)
    if (!lit[here()].has(door.key)) {
      lit[here()].add(door.key)
      writeLabels()
    }
    if (isLocked(door)) route = null
    return enter(door)
  }
  route = null
  if (!word) return
  const [match] = readText(word, worlds.namesOf(here()))
  if (match) setTimeout(() => light(match.thing, match.word), 500)
}

/** The shortest way to somewhere, from the room. */
function wayTo(target: PlaceId): string[] | null {
  const queue: [PlaceId, string[]][] = [["room", []]]
  const seen = new Set<PlaceId>(["room"])
  for (const [id, way] of queue) {
    if (id === target) return way
    for (const { key, door } of worlds.namesOf(id)) if (door && !seen.has(door.to)) (seen.add(door.to), queue.push([door.to, [...way, key]]))
  }
  return null
}

/** Somewhere else a word was found, for whoever wants to go there. */
let offer: { asked: string; word: string; way: string[] } | null = null
function offerWay(next: typeof offer): void {
  offer = next
  go.hidden = !next
  out.hidden = read.hidden = true
  if (next) go.ariaLabel = t(`Aller à « ${next.word} »`, `Go to “${next.word}”`)
}
/** A way out of the dark, to another site. */
function offerExit({ href, label }: NonNullable<Name["link"]>): void {
  out.href = href
  write(out, label)
  out.hidden = false
}
function takeWay(): void {
  if (offer) goTo(offer.way, offer.word)
}

function showAround(): void {
  const { level } = journey
  trail.hidden = !level
  const steps = document.createElement("span")
  steps.className = "trail-steps"
  journey.way.slice(0, level + 1).forEach(({ id }, i) => {
    const step = document.createElement(i === level ? "strong" : "button")
    write(step, TITLES[id])
    if (step instanceof HTMLButtonElement) {
      step.type = "button"
      step.ariaLabel = t(`Revenir : ${TITLES[id]}`, `Go back: ${TITLES[id]}`)
      step.addEventListener("click", () => leaveTo(i))
    }
    steps.append(step)
  })
  const out = document.createElement("button")
  out.type = "button"
  out.className = "trail-out"
  write(out, t("Sortir", "Go out"))
  out.ariaLabel = t("Sortir d’ici", "Go out of here")
  out.addEventListener("click", stepOut)
  trail.replaceChildren(out, steps)
  hunt.hidden = !chase.isOn
  write(hunt, t(`Cachettes trouvées : ${chase.count} sur ${HIDEOUTS}`, `Hiding places found: ${chase.count} of ${HIDEOUTS}`))
  map.hidden = !deepest && lit.room.size < 3
  share.hidden = !isOver && !(level && lit[here()].size)
  again.hidden = level > 0 || lit.room.size < 3
  write(again, worlds.isOff ? t("Rallumer", "Turn back on") : t("Éteindre", "Turn off"))
}

/** Called each time one place has replaced another. */
let current: Step | null = null
let currentLevel = 0
function arrive(): void {
  const isBack = current !== null && journey.level < currentLevel
  const isFirst = current === null
  current = journey.way[journey.level]
  currentLevel = journey.level
  const id = here()
  document.body.classList.toggle("is-dark", id === "room" && !lit.room.size)
  stage.world = journey.world
  Object.assign(journey.look, { x: 0, y: 0, goalX: 0, goalY: 0 })
  journey.stepBack()
  journey.forget()
  for (const other of IDS) if (other !== id) worlds.worldOf(other)?.rest()
  pause = PAUSE
  listen.hidden = !journey.world.music || isSoundOn()
  requests.replaceChildren(...journey.world.actions.map((action) => {
    const button = Object.assign(document.createElement("button"), { type: "button", className: "button" })
    button.addEventListener("click", () => void ask(action, true))
    return button
  }), back)
  writeRequests()
  focus = null
  cornered = 0
  feelAround()
  writeLabels()
  query.value = ""
  count.textContent = ""
  if (!isTouch) query.focus()
  for (const name of worlds.namesOf(id)) if (name.door && lit[id].has(name.key)) void worlds.open(name.door.to)
  if (isFirst) return
  hush()
  if (isBack || id === "room") return say("")
  say(id === "desert" && seeds.length ? t("Il n’y a rien, ici.\nSauf les mots qui n’avaient leur place nulle part.", "There is nothing here.\nExcept the words that belonged nowhere.") : worlds.modules.get(id)!.line)
  if (hideoutHere() && chase.count < 2) whispers.push({ after: 6, text: t("Ça se cache derrière quelque chose.\nDites quoi.", "It is hiding behind something.\nSay what.") })
  else if (!lit[id].size) whispers.push({ after: 9, text: t("Que croyez-vous y voir ?", "What do you think is in here?") })
}

/** The address follows whoever has stopped moving. */
let settled = ""
function settle(): void {
  const way = journey.way.slice(1, journey.level + 1).map(({ through }) => through!.key).join("/")
  if (way === settled) return
  settled = way
  if (journey.level) reach(journey.level < 3 ? "first-door" : "doors-3")
  history.pushState(null, "", way ? `#/${way}` : location.pathname + location.search)
  if (journey.level > deepest) {
    deepest = journey.level
    save()
    void tell("dark-depth", deepest)
  }
}
const readAddress = (): string[] => (location.hash.startsWith("#/") ? decodeURIComponent(location.hash.slice(2)).split("/").filter(Boolean) : [])
addEventListener("popstate", () => {
  settled = readAddress().join("/")
  goTo(readAddress())
})

/** Starts straight from where a link leads. */
async function begin(): Promise<void> {
  await worlds.open("room")
  for (const key of readAddress()) {
    const door = nameOf(here(), key)
    // The end of an address may be something to find there.
    if (door?.key === "ehdia") signal("allodex-passage")
    if (door && !door.door) route = { way: journey.way.slice(1).map(({ through }) => through!.key), word: door.words[0] }
    if (!door?.door) break
    lit[here()].add(key)
    await worlds.open(door.door.to)
    if (door.door.kind === "glass") {
      worlds.advance(here(), 0)
      worlds.lookAround(journey.world, key)
    }
    journey.open(door)
    journey.depth = journey.goal = journey.way.length - 1
  }
  settled = readAddress().join("/")
}

// The finder of the page

write(go, t("Y aller", "Go there"))
write(map, t("Plan", "Map"))
write(share, t("Partager", "Share"))
write(read, t("Lire la lettre", "Read the letter"))
write(listen, t("Écouter la musique", "Listen to the music"))
listen.addEventListener("click", () => setSound(true))
onSoundChange((isOn) => (listen.hidden = !journey.world.music || isOn))
read.addEventListener("click", async () => {
  const { showLetter } = await import("./letter.ts")
  hush()
  signal("letter")
  showLetter(() => say(t("Elle repart.\nElle a encore du chemin.", "Off it goes.\nIt still has a long way to travel."), true))
})
go.addEventListener("click", takeWay)
again.addEventListener("click", () => (worlds.isOff ? turnOn() : turnOff()))
map.addEventListener("click", () => showMap({ ids: IDS, namesOf: worlds.namesOf, lit, wayTo, write, visit: goTo }))

const results = (total: number): string => t(`${total} résultat${total > 1 ? "s" : ""}`, `${total} result${total === 1 ? "" : "s"}`)

function search(isSure: boolean): void {
  const asked = normalize(query.value)
  count.textContent = ""
  if (!asked || journey.isTravelling) return
  if (isSure && offer?.asked === asked) return takeWay()
  if (isSure) offerWay(null)
  if (refuses(asked) === "distress") {
    hush()
    return comfort("distress")
  }
  const goesIn = /^(?:(?:entrer|entre|aller|va) )?(?:dans|in|into|inside|enter|go in) (.+)$/.exec(asked)
  const names = namesHere().filter(({ key }) => key !== "somebody" || isSomebodyHere())
  if (goesIn) {
    const [match] = readText(goesIn[1], names)
    if (match?.thing.door) {
      light(match.thing, match.word)
      return void setTimeout(enter, 500, match.thing)
    }
  }
  let found = readText(asked, names)
  // One letter off is close enough, unless it already means something else.
  if (!found.length && isSure && !refuses(asked)) {
    const bare = asked.replace(/^(?:l'|(?:le|la|les|un|une|des|the|a|an) )/, "")
    found = names.flatMap((thing) => thing.words.map((word) => ({ thing, word, start: 0, end: 0 }))).filter(({ word }) => isAlmost(bare, normalize(word))).slice(0, 1)
  }
  if (found.length) {
    turnOn()
    count.textContent = results(found.length)
    const news = found.filter(({ thing }) => !lit[here()].has(thing.key))
    if (news.length || isSure) query.select()
    if (!news.length && isSure) tellOf(found[0].thing, found[0].word)
    news.forEach(({ thing, word }, i) => (i ? setTimeout(light, i * 700, thing, word) : light(thing, word)))
    return
  }
  if (/^(?:sortir|sors|retour|remonter|dehors|out|go out|go back|back|leave|exit)$/.test(asked) && journey.level) return isSure ? leaveTo(journey.level - 1) : undefined
  if (!isSure) return
  count.textContent = results(0)
  query.select()
  hush()
  if (normalize(SOMEBODY) === asked) return say(t("Personne.\nPour l’instant.", "Nobody.\nFor now."))
  missing(query.value.trim(), asked)
}

/** Says something brighter than the word that was typed. */
function comfort(theme: Refusal): void {
  const { text, link } = answerTo(theme)
  say(text)
  if (link) offerExit(link)
}

/** What to do with a word that names nothing here. */
function missing(word: string, asked: string): void {
  // It may have a place somewhere else.
  for (const id of IDS) {
    const [match] = id === here() ? [] : readText(asked, worlds.namesOf(id).filter(({ key, isSecret }) => key !== "somebody" && (!isSecret || lit[id].has(key))))
    const way = match && wayTo(id)
    if (!way) continue
    const steps = way.length
    say(t(`« ${match.word} » : rien ici.\nMais ce mot existe, ${steps > 1 ? `${steps} portes` : "une porte"} après la pièce.`, `“${match.word}”: nothing here.\nBut that word exists, ${steps > 1 ? `${steps} doors` : "one door"} away from the room.`))
    return offerWay({ asked, word: match.word, way })
  }
  const refusal = refuses(asked)
  if (refusal) return comfort(refusal)
  // Or nowhere: then it makes its own.
  signal("desert-seed")
  if (!seeds.includes(word)) seeds = [...seeds, word].slice(-MOST_SEEDS)
  save()
  const { sow } = journey.world
  if (sow) {
    playTone({ frequency: 330, duration: 1.8, gain: 0.12, type: "triangle" })
    return say(sow(word))
  }
  worlds.worldOf("desert")?.sow?.(word)
  if (!worlds.isReady("desert") || !lit.room.has("key")) return say(t(`« ${word} » : 0 résultat.\nMais quelque chose a poussé, quelque part.`, `“${word}”: 0 results.\nBut something has grown, somewhere.`))
  say(t(`« ${word} » : 0 résultat.\nÇa vient de pousser dans le désert.`, `“${word}”: 0 results.\nIt has just grown in the desert.`))
  offerWay({ asked, word: "", way: wayTo("desert")! })
}

let typing = 0
query.addEventListener("input", () => {
  clearTimeout(typing)
  count.textContent = ""
  typing = window.setTimeout(search, PATIENCE, false)
})
byId("finder").addEventListener("submit", (event) => {
  event.preventDefault()
  clearTimeout(typing)
  search(true)
})

// Pointer, wheel and fingers

const PAUSE = 2.6
/** Time left to look at a whole place before coming closer. */
let pause = 0

const canvas = stage.renderer.domElement
const ray = new THREE.Raycaster()
/** The thing under a point of the window. */
function hitAt(x: number, y: number): { thing: Thing; hit: THREE.Intersection } | null {
  if (journey.isTravelling || worlds.isOff) return null
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera)
  const { things } = journey.world
  const shown = [...things.values()].filter(({ group, key }) => group.visible && !nameOf(here(), key)?.isVague && !awayFor(key)).map(({ group }) => group)
  for (const hit of ray.intersectObjects(shown, true)) {
    let parent: THREE.Object3D | null = hit.object
    while (parent && !parent.userData.key) parent = parent.parent
    const key = parent?.userData.key as string | undefined
    if (key && lit[here()].has(key)) return { thing: things.get(key)!, hit }
  }
  return null
}
function thingAt(x: number, y: number): Name | null {
  const found = hitAt(x, y)
  return found && (nameOf(here(), found.thing.key) ?? null)
}

/** The door nearest to a point of the window. */
/** What says its name when one points there. */
const pointedAt = (x: number, y: number): Name | null => thingAt(x, y) ?? (journey.isTravelling ? null : labels.vagueAt(x, y))

function doorAt(x: number, y: number): Name | null {
  const under = thingAt(x, y)
  if (under?.door) return under
  const near = labels.list.filter(({ name, isLit }) => name.door && isLit).map(({ name, node }) => {
    const { left, top, width } = node.getBoundingClientRect()
    return { name, distance: Math.hypot(left + width / 2 - x, top - 60 - y) }
  })
  return near.sort((a, b) => a.distance - b.distance)[0]?.name ?? null
}

/** Trackpads go on by themselves for a second after the fingers have left. Without this, one movement would cross several places. */
const PAUSE_BETWEEN_MOVEMENTS = 240
let movement = { last: -Infinity, level: 0, spot: null as string | null, isHeld: false }

/** One movement only takes one step back: from close up, from a thing, then from the place. */
function isSpent(amount: number): boolean {
  const now = performance.now()
  if (now - movement.last > PAUSE_BETWEEN_MOVEMENTS) movement = { last: now, level: journey.level, spot: journey.spot, isHeld: journey.isClose }
  movement.last = now
  if (amount > 0) return false
  return (journey.isSettled && journey.level < movement.level) || (movement.spot !== null && journey.spot !== movement.spot) || (movement.isHeld && !journey.spot && !journey.isClose)
}

function zoomBy(amount: number, x: number, y: number): void {
  if (isSpent(amount)) return
  if (journey.isSettled && amount > 0 && !journey.spot && journey.world.view.spots.size) {
    const name = thingAt(x, y)
    if (name && !name.door && journey.world.view.spots.has(name.key)) return journey.stand(name.key)
  }
  if (journey.isSettled && !(amount > 0 && thingAt(x, y)?.door) && journey.come(amount, movement.isHeld)) return
  if (journey.isSettled && amount > 0) {
    const door = doorAt(x, y)
    if (!door) return
    if (isLocked(door)) return rattle()
    if (journey.way[journey.level + 1]?.through !== door) {
      void worlds.open(door.door!.to)
      journey.open(door)
    }
    if (door.door!.kind === "glass") worlds.lookAround(journey.world, door.key)
  }
  route = null
  journey.push(amount)
}
// Over the words and the buttons as well: they are part of the picture.
for (const element of [canvas, byId("room")]) element.addEventListener("wheel", (event) => zoomBy(clamp(-event.deltaY, -60, 60) * 0.0011, event.clientX, event.clientY), { passive: true })

const fingers = new Map<number, [number, number]>()
let grip: { x: number; y: number; lookX: number; lookY: number } | null = null
let spread = 0
let hoveredAt = 0
/** What is being pressed, for the things that can be played. */
let pressed: Thing | null = null
canvas.addEventListener("pointerdown", (event) => {
  const found = fingers.size ? null : hitAt(event.clientX, event.clientY)
  if (found?.thing.press?.(found.hit, false)) {
    pressed = found.thing
    canvas.setPointerCapture(event.pointerId)
    return
  }
  fingers.set(event.pointerId, [event.clientX, event.clientY])
  grip = { x: event.clientX, y: event.clientY, lookX: journey.look.goalX, lookY: journey.look.goalY }
  spread = 0
  focus = null
  canvas.setPointerCapture(event.pointerId)
})
canvas.addEventListener("pointermove", (event) => {
  if (pressed) {
    const found = hitAt(event.clientX, event.clientY)
    if (found?.thing === pressed) pressed.press!(found.hit, true)
    return
  }
  if (event.pointerType === "mouse") Object.assign(journey.pointer, { x: (event.clientX / innerWidth) * 2 - 1, y: (event.clientY / innerHeight) * 2 - 1 })
  if (!fingers.has(event.pointerId)) {
    if (event.timeStamp - hoveredAt < 90) return
    hoveredAt = event.timeStamp
    const pointed = pointedAt(event.clientX, event.clientY)
    const isOnThing = pointed !== null
    labels.point(pointed?.key ?? null)
    const hidden = isOnThing || journey.isTravelling ? null : dust.at(event.clientX, event.clientY)
    dust.hover(hidden)
    canvas.style.cursor = isOnThing || hidden ? "pointer" : ""
    return
  }
  fingers.set(event.pointerId, [event.clientX, event.clientY])
  const [a, b] = [...fingers.values()]
  if (b) {
    const wide = Math.hypot(a[0] - b[0], a[1] - b[1])
    if (spread) zoomBy(Math.log(wide / spread) * 0.5, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    spread = wide
  } else if (grip) {
    const { isInside, closer } = journey.world.view
    const limit = closer ? Infinity : isInside ? 1.3 : 0.5
    journey.look.goalX = clamp(grip.lookX - ((event.clientX - grip.x) / innerWidth) * 1.3, -limit, limit)
    journey.look.goalY = clamp(grip.lookY + ((event.clientY - grip.y) / innerHeight) * 0.6, closer ? -0.3 : -0.12, closer ? 0.7 : 0.4)
  }
})
for (const type of ["pointerup", "pointercancel"] as const) canvas.addEventListener(type, (event) => {
  if (pressed) return void (pressed = null)
  const isTap = type === "pointerup" && fingers.size === 1 && grip && !spread && Math.hypot(event.clientX - grip.x, event.clientY - grip.y) < 6
  fingers.delete(event.pointerId)
  grip = null
  if (!isTap || journey.isTravelling) return
  const name = pointedAt(event.clientX, event.clientY)
  // A finger cannot point at something without touching it: the first time, it only gets the name.
  const isNew = event.pointerType !== "mouse" && name !== null && labels.pointed !== name.key
  if (event.pointerType !== "mouse") labels.point(name?.key ?? null)
  if (name) return isNew && name.door ? tellOf(name) : choose({ name, isLit: true, node: canvas })
  const hidden = dust.at(event.clientX, event.clientY)
  if (hidden) feel(nameOf(here(), hidden)!)
})
addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return
  route = null
  stepOut()
})

offerShare(share, ({ compare }) => {
  const depth = journey.level
  const title = TITLES[here()]
  const still = stage.still()
  return {
    file: "personne-1-resultat",
    text: depth ? t(`J’ai cherché dans le noir, et je suis ${depth > 1 ? `${depth} portes` : "une porte"} plus loin que prévu. Le même endroit vous attend ici.`, `I searched in the dark and ended up ${depth > 1 ? `${depth} doors` : "one door"} further than planned. The same place is waiting for you here.`) : t("J’ai cherché « personne » dans une pièce noire. Il y avait un résultat.", "I searched for “nobody” in a dark room. There was one result."),
    path: depth ? `${location.pathname}${location.hash}` : location.pathname,
    card: {
      title: "",
      headline: depth ? t(`Dans le noir, il y avait ${title}.`, `In the dark, there was ${title}.`) : t("Personne : 1 résultat.", "Nobody: 1 result."),
      facts: [
        { value: formatNumber(Math.max(1, IDS.reduce((sum, id) => sum + lit[id].size, 0) - Number(isOver))), label: t("choses éclairées dans le noir", "things lit in the dark") },
        depth ? { value: formatNumber(depth), label: depth > 1 ? t("portes entre la pièce et ici", "doors between the room and here") : t("porte entre la pièce et ici", "door between the room and here") } : { value: formatDuration(Math.max(1, Math.round(searchedFor))), label: t("à chercher", "of searching") },
      ],
      crowd: depth ? compare("dark-depth") : compare("dark-first"),
      colors: { ground: "#000000", ink: "#fff6d1", soft: "#b9b08c", accent: "#ffe04a" },
      paint: (surface, { width, height }) => drawCover(surface, still, { x: 0, y: 0, width, height }),
    },
  }
})

function welcome(): void {
  say(t("Il n’y a rien.\nQu’est-ce qu’on trouverait dans une pièce ?", "There is nothing.\nWhat would you find in a room?"))
}

// Every frame

let opened: { world: World; key: string } | null = null
/** Doors give way when somebody comes close. */
function openDoors(): void {
  if (opened) opened.world.things.get(opened.key)!.opening = 0
  const { passing } = journey
  opened = passing && { world: worlds.worldOf(journey.way[Math.floor(journey.depth)].id)!, key: passing.step.through!.key }
  if (opened) opened.world.things.get(opened.key)!.opening = Math.min(1, passing!.amount * 2)
}

let paintedAt = 0
let turn = 0
/** What moves behind the doors of this place moves in them too. */
function paintDoors(time: number): void {
  const id = here()
  const { passing } = journey
  const through = passing && passing.amount < 0.5 ? passing.step.through : null
  if (through?.door?.kind === "picture") worlds.paint(journey, id, through, time)
  if (time - paintedAt < 0.07 && !(through && time - paintedAt < 0.5)) return
  paintedAt = time
  const doors = worlds.namesOf(id).filter(({ key, door }) => door?.kind === "picture" && worlds.isReady(door.to) && lit[id].has(key))
  if (doors.length) worlds.paint(journey, id, doors[turn++ % doors.length], time)
  worlds.feed(id, time)
}

/** Going through what cannot be seen through takes the time of a blink. */
function cover(): void {
  const { passing } = journey
  const kind = passing?.step.through!.door!.kind
  const width = kind === "dark" ? 0.14 : kind === "glass" ? 0.035 : 0
  const amount = passing && width ? 1 - smoothstep(width * 0.25, width, Math.abs(passing.amount - 0.5)) : 0
  stage.cover(Math.max(amount, journey.world.veil), passing !== null && (worlds.worldOf(passing.step.id)?.isWhite ?? false))
}

await begin()
arrive()
if (journey.level) say(worlds.modules.get(here())!.line)
else if (lit.room.size) say(t("La pièce. Rien n’a bougé.\nEnfin, presque.", "The room. Nothing has moved.\nWell, almost."))
else welcome()
if (seeds.length || lit.room.has("door")) void worlds.open("desert")
// Every other word of the world, for those who search for something that is not here.
setTimeout(async () => {
  for (const id of IDS) await worlds.read(id)
}, 1200)

let darkFor = 0
let isShowing = false
/** During a show, what is not the show goes away with the hand. */
let stillFor = 0
for (const kind of ["pointermove", "pointerdown", "keydown", "focusin"]) addEventListener(kind, () => (stillFor = 0), { passive: true })
/** How far up the picture goes, as a part of the window. */
let lift = 0
startLoop((dt, time) => {
  if (foundCount && !isOver) searchedFor += dt
  if (!isShowing) for (const whisper of whispers) {
    whisper.after -= dt
    if (whisper.after > 0 || journey.isTravelling) continue
    whispers = whispers.filter((other) => other !== whisper)
    if (whisper.text) say(whisper.text)
    whisper.act?.()
  }
  if (!lit.room.size && here() === "room" && (darkFor += dt) > 18 && !felt.room.size) {
    // For whoever has not found the first word: the door, and what is moving at its foot.
    felt.room.add("door")
    writeLabels()
  }
  follow()
  journey.advance(dt, worlds.isReady)
  openDoors()
  if (journey.way[journey.level] !== current) arrive()
  if (journey.isSettled) settle()
  // The whole of it first. Then, for whoever has not moved, on to where one can talk.
  if (journey.isSettled && journey.world.view.closer && pause > 0 && (pause -= dt) <= 0 && !journey.closenessGoal) journey.closenessGoal = 0.5
  document.body.classList.toggle("is-travelling", journey.isTravelling)
  document.body.classList.toggle("is-white", journey.world.isWhite)
  query.placeholder = query.ariaLabel = journey.world.isWhite ? t("Chercher dans le blanc", "Search in the white") : t("Chercher dans le noir", "Search in the dark")

  if (focus) {
    focus.time += dt
    journey.face(focus.at)
    if (focus.time > 4.5 && stage.size.width > stage.size.height) {
      focus = null
      journey.look.goalX *= journey.world.view.isInside ? 0.4 : 0
    }
  }
  const id = here()
  // At the end, there is hardly anything left to hide.
  if (id === "room") {
    const { uEverywhere } = journey.world.common
    uEverywhere.value += ((isOver && !worlds.isOff ? 0.5 : 0) - uEverywhere.value) * damping(0.8, dt)
  }
  ambience.follow(journey.world.music)
  worlds.advance(id, time)
  paintDoors(time)
  journey.place(camera, time, dt)
  // On a tall window the player stands at the bottom: the picture makes room for it.
  const { width, height } = stage.size
  lift += ((isShowing && !byId("player").hidden && width < height ? 0.17 : 0) - lift) * damping(2.5, dt)
  if (lift > 0.001) camera.setViewOffset(width, height, 0, height * lift, width, height)
  else if (camera.view?.enabled) camera.clearViewOffset()
  if (journey.world.isShowing !== isShowing) {
    isShowing = !isShowing
    document.body.classList.toggle("is-showing", isShowing)
    // Whatever was said before belongs to the silence.
    if (isShowing) say("")
  }
  deck.update()
  stillFor += dt
  document.body.classList.toggle("is-still", isShowing && stillFor > 2.8)
  writeRequests()
  if (journey.world.wish) {
    const action = journey.world.actions.find(({ brings }) => brings === journey.world.wish)
    journey.world.wish = null
    if (action && !requests.hidden && !reducedMotion) void ask(action, true)
  }
  eyes.update(camera, dt, time)
  dust.update(camera, stage.size, stage.renderer.getPixelRatio(), dt, time, !journey.isSettled || isShowing)
  cover()
  stage.render(dt)
  labels.place(journey.world, camera, stage.size, dust)
})

if (import.meta.env.DEV) {
  Object.assign(window, {
    lab: {
      worlds, stage, lit, journey, deck, chase, enter, leaveTo, goTo, search,
      name(text: string) {
        query.value = text
        search(true)
      },
      /** Lights everything here. */
      all() {
        for (const { key } of worlds.namesOf(here())) if (key !== "somebody") lit[here()].add(key)
        document.body.classList.remove("is-dark")
        feelAround()
        writeLabels()
      },
      /** Lets everything be felt here. */
      feelAll() {
        for (const { key, isVague, isSecret } of worlds.namesOf(here())) if (!lit[here()].has(key) && !isVague && !isSecret) felt[here()].add(key)
        writeLabels()
      },
      at(depth: number) {
        journey.depth = journey.goal = depth
        journey.isByHand = false
      },
    },
  })
}
