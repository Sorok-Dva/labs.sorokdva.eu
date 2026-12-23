import { reducedMotion } from "../../shared/loop.ts"
import { isSoundOn } from "../../shared/sound.ts"
import { openGate, type Way } from "./compass.ts"
import type { Permit } from "./permits.ts"
import type { Room } from "./room.ts"
import { PLAIN, type Show } from "./show.ts"
import { play } from "./sound.ts"
import { DOOR, GATE, LEANING, type Line, QUESTIONS, type QuestionName, REDUCED, SOUND_KEPT } from "./words.ts"

/** Seconds before a silence is taken for what it is. */
const PATIENCE = 17

/** The page asks, and does exactly what it is told. Answers null when this browser has nothing to show it with. */
export async function askEverything(show: Show, arrive: () => Promise<Room | null>): Promise<Way | null> {
  const { compass, permits } = show
  let room: Room | null = null

  /** Answers true only for a yes. */
  const put = async (name: QuestionName, replies: { yes?: Line; no?: Line; ask?: Line } = {}): Promise<boolean> => {
    const question = QUESTIONS[name]
    await show.hush()
    show.show(show.isAsking ? (replies.ask ?? question.ask) : question.state)
    const { answer, after } = await show.choose({ ...(show.isAsking ? PLAIN : { yes: question.take, no: question.leave }), patience: PATIENCE })
    compass.answer(name, answer, after)
    const permit = ({ light: "light", colour: "colour", sound: "sound", movement: "movement", you: "you" } as Partial<Record<QuestionName, Permit>>)[name]
    if (permit) permits.set(permit, answer === "yes")
    if (room) room.leanGoal = compass.lean
    if (answer === "silence") await show.acceptSilence()
    else await show.say(answer === "yes" ? (replies.yes ?? question.yes) : (replies.no ?? question.no), 0.2)
    return answer === "yes"
  }

  const isWelcome = await put("ask")
  show.isAsking = isWelcome
  room = await arrive()
  if (!room) return null
  await put("light")
  await put("colour")
  const wasLoud = isSoundOn()
  if (await put("sound", wasLoud ? { ask: SOUND_KEPT } : {})) play.hello()
  if (reducedMotion) {
    permits.set("movement", false)
    await show.say(REDUCED)
  } else await put("movement")

  // From here on, it leans.
  let mood = LEANING[compass.way]
  const isClose = await put("closeness", { yes: mood.closeness, no: mood.apart })
  permits.set("closeness", isClose)
  if (isClose) {
    if (room) room.steps = 1
    play.step()
    if ((await put("closer", { yes: mood.closer })) && room) {
      room.steps = 2
      play.step()
    }
  }
  mood = LEANING[compass.way]
  if (Math.abs(compass.lean) > 0.12 && room) await show.say(mood.aside)
  await put("you")

  await show.hush()
  show.show(show.isAsking ? QUESTIONS.stay.ask : QUESTIONS.stay.state)
  const stay = await show.choose({ ...(show.isAsking ? PLAIN : { yes: QUESTIONS.stay.take, no: QUESTIONS.stay.leave }), patience: PATIENCE })
  compass.answer("stay", stay.answer, stay.after)
  if (stay.answer === "silence") await show.acceptSilence()
  if (stay.answer !== "yes") {
    await show.hush()
    show.show(stay.answer === "no" ? QUESTIONS.stay.no : QUESTIONS.stay.state)
    // Nobody is held back, and nobody is hurried.
    const door = await show.choose({ yes: DOOR.stay, no: DOOR.leave })
    if (door.answer === "no") {
      location.href = document.querySelector<HTMLAnchorElement>(".bar-back")?.href ?? "/"
      await new Promise(() => {})
    }
    compass.changeMind()
    await show.say(DOOR.back)
  }

  if (compass.way === "absurd") {
    await show.say(LEANING.absurd.stay)
    return "absurd"
  }
  await show.hush()
  show.show(show.isAsking ? (permits.has("light") ? GATE.ask : GATE.askUnlit) : GATE.state)
  const gate = await show.choose({ ...(show.isAsking ? PLAIN : { yes: GATE.take, no: GATE.leave }), patience: PATIENCE })
  if (gate.answer === "silence") await show.acceptSilence()
  const way = openGate("dark", gate.answer)
  if (way === "absurd") {
    if (room) room.leanGoal = 0.6
    await show.say(GATE.no)
  }
  return way
}
