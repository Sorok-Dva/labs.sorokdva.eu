import { Vector3 } from "three"
import { reach } from "../../shared/follow.ts"
import { t } from "../../shared/i18n.ts"
import { byId } from "../../shared/page.ts"
import { drawCover } from "../../shared/postcard.ts"
import { offerShare } from "../../shared/share.ts"
import { tell } from "../../shared/standings.ts"
import type { Answer, Way } from "./compass.ts"
import { Hall } from "./hall.ts"
import type { Meeting } from "./meeting.ts"
import type { Show } from "./show.ts"
import { END } from "./words.ts"

interface CardColors {
  ground: string
  ink: string
  soft: string
  accent: string
}

const white = (ground: string): CardColors => ({ ground, ink: "#ffffff", soft: "#ffffff", accent: "#ffffff" })

/** The card keeps what was refused: no colour, or no light, is what the visitor saw. */
function colorsOf(show: Show, isHall: boolean): CardColors {
  if (!show.permits.has("colour")) return white("#757575")
  if (!show.permits.has("light")) return white(isHall ? "#80504f" : "#6d5a80")
  return isHall ? { ground: "#eba377", ink: "#41235f", soft: "#5a3470", accent: "#41235f" } : { ground: "#f3a39c", ink: "#33235c", soft: "#4b3872", accent: "#33235c" }
}

export type Next = "other" | "again"

let current: Meeting | null = null

/** The card tells about the cat, and only about the cat: what was answered to the real question stays here. */
export function prepareShare(show: Show, poster: () => HTMLCanvasElement | null): void {
  offerShare(byId<HTMLButtonElement>("share"), ({ compare }) => {
    const picture = current?.photographs.get("1080x1350") ?? poster()
    if (!picture) return null
    const headline = show.text(END.headline[current?.verdict ?? "came"])
    return {
      file: t("non", "no"),
      text: `${headline} ${show.text(END.invite)}`,
      card: {
        title: t("Non", "No"),
        headline,
        facts: [],
        crowd: compare("no-cat") ?? show.text(END.invite),
        colors: current ? colorsOf(show, current.place instanceof Hall) : { ...white("#686db0"), accent: "#ffe9a8" },
        veil: current ? 0.75 : 0,
        paint(context, { width, height }) {
          const taken = current?.photographs.get(`${width}x${height}`) ?? picture
          drawCover(context, taken, { x: 0, y: 0, width, height })
        },
      },
    }
  })
}

/** After a no the cat goes its way, and nobody looks where. After a yes, somebody walks along. Without an answer it stays. */
export async function finish(show: Show, meeting: Meeting, way: Way, answer: Answer, isRepeated: boolean): Promise<Next> {
  const { mind, rig, place } = meeting
  current = meeting
  const isHall = place instanceof Hall
  if (!isRepeated) await show.say(END[answer], 0.8)
  if (answer !== "silence") {
    const { x, z } = rig.front
    const route = isHall
      ? [new Vector3(x + 2.5, 0, z - 5), new Vector3(7, 0, z - 26), new Vector3(9, 0, z - 150)]
      : [new Vector3(x + 3, 0, 0.6), new Vector3(16, 0, 0.2), new Vector3(34, 0, 0.2), new Vector3(70, 0, 0.4), new Vector3(96, 0, 0)]
    mind.depart(route, isHall ? 5 : 3.4)
  }
  let isOver = false
  const walk = show.each(() => {
    if (answer !== "yes") return
    // A few steps behind, never in front.
    if (isHall) place.followGoal.set(rig.front.x * 0.6, 0, Math.min(0, rig.front.z + 34))
    else place.eyeGoal = Math.min(44, Math.max(0, rig.front.x - 1.6))
  })
  if (!isHall) [place.liftGoal, place.tiltGoal] = [0, 0]
  if (answer === "no") {
    // Looking elsewhere is a way of being polite.
    void show.wait(3.2).then(() => {
      if (isHall) place.followGoal.y = 9
      else [place.eyeGoal, place.tiltGoal, place.backGoal] = [-14, 0.16, 23]
    })
  } else if (!isHall) place.backGoal = answer === "yes" ? 19 : 26
  void show.say(answer === "yes" ? END.yesLast : answer === "no" ? END.noLast : END.silenceLast, 60)
  await show.wait(answer === "silence" ? 3.5 : 6.5)

  const last = byId("last")
  const crowd = byId("crowd")
  const [other, again] = [byId<HTMLButtonElement>("other"), byId<HTMLButtonElement>("again")]
  byId("share").textContent = show.text(END.share)
  other.textContent = show.text(END.other[way])
  again.textContent = show.text(END.again)
  crowd.textContent = ""
  last.hidden = false
  last.getBoundingClientRect()
  last.classList.add("is-visible")
  // Not a moment before: nobody has to have an opinion while the cat is leaving.
  reach("end")
  if (show.hand.isKeyboard) byId("share").focus({ preventScroll: true })
  void tell("no-cat", meeting.verdict).then((sentence) => {
    if (sentence && !isOver) crowd.textContent = sentence
  })
  const next = await new Promise<Next>((resolve) => {
    other.onclick = () => resolve("other")
    again.onclick = () => resolve("again")
  })
  isOver = true
  walk()
  last.classList.remove("is-visible")
  last.hidden = true
  current = null
  return next
}
