import { mountChrome } from "../../shared/chrome.ts"
import "./style.css"
import { reach } from "../../shared/follow.ts"
import { t } from "../../shared/i18n.ts"
import { startLoop } from "../../shared/loop.ts"
import { byId, setAwayTitle } from "../../shared/page.ts"
import { EXPERIENCE } from "../../shared/refusal.ts"
import { isVisitCounted } from "./choice.ts"
import type { Answer, Way } from "./compass.ts"
import { Front } from "./front.ts"
import { Hand } from "./hand.ts"
import type { Meeting, Outcome } from "./meeting.ts"
import { askEverything } from "./neutral.ts"
import { askForReal } from "./question.ts"
import type { Room } from "./room.ts"
import { Show } from "./show.ts"
import { updateLoops } from "./sound.ts"
import { ABSURD, BLIND, END } from "./words.ts"
import type { World } from "./world.ts"

mountChrome({
  slug: "non",
  title: t("Non", "No"),
  hasSound: true,
  notice: [
    t("Cette page demande avant chaque chose, et fait exactement ce qu’on lui répond. Ne rien répondre est aussi une réponse.", "This page asks before each thing, and does exactly as it is told. Giving no answer is an answer too."),
    t("Les mots en bas de l’écran sont les permissions données. Un clic les retire, un autre les rend.", "The words at the bottom of the screen are the permissions given. One click takes them back, another returns them."),
    t("Il y a deux chemins. Tout ce qui s’y joue reste dans cette page : aucun des boutons qui insistent n’a le moindre effet. Une seule question est vraie, et elle le dit.", "There are two ways through. Whatever happens there stays on this page: none of the buttons that insist has any effect at all. Only one question is real, and it says so."),
  ],
})
setAwayTitle("Rien ne presse", "No hurry")

const front = new Front(byId<HTMLCanvasElement>("front"))
const hand = new Hand(byId("field"))
const show = new Show(front, hand)
const desk = byId("desk")

/** The scenes weigh much more than the first question, which does not wait for them. */
const direct = new URLSearchParams(location.search).get("suivi")
const arriving: Promise<World | null> = direct !== null ? Promise.resolve(null) : import("./world.ts")
  .then(({ World }) => new World(byId<HTMLCanvasElement>("stage"), byId<HTMLCanvasElement>("album")))
  .catch((error) => {
    console.warn(error)
    return null
  })
let world: World | null = null
let room: Room | null = null
void arriving.then((arrived) => (world = arrived))

startLoop((dt) => {
  hand.update(dt)
  show.update(dt)
  if (room) {
    room.isStill = show.isStill
    room.pointerX = (hand.x / innerWidth) * 2 - 1
  }
  world?.stage.update(dt * show.haste)
  front.update(dt * show.haste)
  updateLoops()
})

async function openRoom(): Promise<Room | null> {
  const arrived = await arriving
  if (!arrived) return null
  room = await arrived.takeRoom()
  show.open(arrived.stage)
  arrived.stage.show(room)
  reach("room")
  void arrived.prepareRest()
  return room
}

/** Without the scenes there is no way to walk, and no cat. The honest part is still there. */
async function visitBlind(): Promise<void> {
  await show.say(BLIND, 1)
  const answer = await askForReal(show)
  await show.say(END[answer], 600)
}

/** One visit from beginning to end. The real question is only asked once per page. */
async function visit(chosen: Way | null): Promise<void> {
  show.chapter = "neutral"
  const first = chosen ?? (await askEverything(show, openRoom))
  const world = await arriving
  if (world && !room) show.open(world.stage)
  if (!world || !first || !acts) return visitBlind()
  let way: Way = first
  reach("way")
  const [{ playCounter }, { walkTheNight }, { finish }] = await acts
  if (way === "absurd") {
    if (room) room.isCalled = true
    await show.hush()
    if (!show.isAsking) show.whisper(ABSURD.notMine, 6)
    await show.wait(room && !show.isStill ? 0.9 : 0.3)
  }
  let meeting: Meeting | null = null
  while (!meeting) {
    const outcome: Outcome = await (way === "absurd" ? playCounter(show, world, desk) : walkTheNight(show, world))
    meeting = outcome.cat
    if (outcome.way !== "cat") way = outcome.way
  }
  room = null
  if (import.meta.env.DEV) Object.assign(window, { meeting })
  reach("cat")
  await meeting.meet()
  meeting.withdraw()
  meeting.comeCloser()
  if (!lastAnswer) {
    reach("question")
    const answer = await askForReal(show)
    lastAnswer = answer
    isRepeated = false
  }
  const next = await finish(show, meeting, way, lastAnswer, isRepeated)
  isRepeated = true
  meeting.end()
  front.clear()
  await show.hush()
  if (next === "again") {
    show.forget()
    // The first page is an empty one, every time.
    await world.stage.empty()
  }
  return visit(next === "other" ? (way === "absurd" ? "dark" : "absurd") : null)
}

let lastAnswer: Answer | null = null
let isRepeated = false
/** Loaded while the first questions are being answered. */
const acts = direct !== null ? null : Promise.all([import("./absurd/index.ts"), import("./dark.ts"), import("./ending.ts")])
void acts?.then(([, , { prepareShare }]) => prepareShare(show, () => (import.meta.env.DEV && world ? world.stage.photograph(1200, 630) : null)))

if (import.meta.env.DEV) {
  const lab = { show, hand, desk, get room() { return room }, get world() { return world } }
  Object.assign(window, { lab })
}
/** In development, #absurd and #dark start right after the questions, with everything allowed but sound. */
function shortcut(): Way | null {
  const way = import.meta.env.DEV ? location.hash.slice(1) : ""
  if (way !== "absurd" && way !== "dark") return null
  for (const permit of ["light", "colour", "movement", "closeness", "you"] as const) show.permits.set(permit, true)
  return way
}
// This is the same last question, without waiting for the scenes or claiming to have played them.
if (direct !== null) {
  void askForReal(show, direct).then((answer) => {
    show.show(answer === "no" && !isVisitCounted() ? END.left : END[answer])
    const last = byId("last")
    const register = document.createElement("a")
    register.className = "button"
    register.href = "/registre/#visites"
    register.textContent = t("Voir le registre", "Visit the register")
    const play = document.createElement("a")
    play.className = "text-button"
    play.href = EXPERIENCE
    play.textContent = t("Découvrir « Non » depuis le début", "Play “No” from the start")
    last.replaceChildren(register, play)
    last.hidden = false
    last.classList.add("is-visible")
  })
} else void visit(shortcut())
