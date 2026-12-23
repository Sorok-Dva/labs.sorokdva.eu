import type { Writing } from "../../server/reports.ts"
import type { State } from "../../server/writings.ts"
import type { Place } from "../shared/census.ts"
import { t } from "../shared/i18n.ts"
import { LONGEST } from "../shared/writing.ts"
import { Closed, get, send, type Waiting } from "./api.ts"
import { button, choices, el } from "./dom.ts"
import { light, moment, nameFor, titleOf } from "./names.ts"

type Kind = Writing["kind"]
type Shown = State | "every"
interface Answer {
  writings: Writing[]
  hasMore: boolean
  waiting: Waiting
}

/** Everything visitors wrote, for the author to read, publish, answer or throw away. */
export function createWritings(onClosed: () => void): { root: HTMLElement; count: (waiting: Waiting) => void; refresh: () => void; openComments: (place: Place) => void } {
  let kind: Kind = "message"
  let shown: Shown = "waiting"
  let only: Place | null = null
  let waiting: Waiting = { comments: 0, messages: 0 }
  let calls = 0
  const list = el("div", "writings")
  const status = el("p", "quiet")
  status.role = "status"

  const kindNames = () => ({ message: t(`Livre d’or${waiting.messages ? ` (${waiting.messages})` : ""}`, `Guestbook${waiting.messages ? ` (${waiting.messages})` : ""}`), comment: t(`Commentaires${waiting.comments ? ` (${waiting.comments})` : ""}`, `Comments${waiting.comments ? ` (${waiting.comments})` : ""}`) })
  const kindControl = document.createElement("div")
  const stateControl = document.createElement("div")
  const renderControls = () => {
    kindControl.replaceChildren(
      choices<Kind>(t("Quoi", "What"), [["message", kindNames().message], ["comment", kindNames().comment]], kind, (value) => {
        kind = value
        only = null
        renderControls()
        void load()
      }),
    )
    // Comments are never published: the author has read them, or put them aside.
    const names: readonly (readonly [Shown, string])[] =
      kind === "message"
        ? [["waiting", t("À lire", "To read")], ["approved", t("Publiés", "Published")], ["hidden", t("Cachés", "Hidden")]]
        : [["waiting", t("À lire", "To read")], ["approved", t("Lus", "Read")], ["hidden", t("Mis de côté", "Put aside")], ["every", t("Tous", "All")]]
    if (!names.some(([value]) => value === shown)) shown = "waiting"
    stateControl.replaceChildren(
      choices<Shown>(t("Lesquels", "Which ones"), names, shown, (value) => {
        shown = value
        only = null
        void load()
      }),
    )
  }

  const act = async (writing: Writing, action: string, text?: string): Promise<boolean> => {
    try {
      const { status: code, body } = await send("POST", "writings", { kind: writing.kind, id: writing.id, action, ...(text !== undefined && { text }) })
      if (code === 401) onClosed()
      if (code !== 200) {
        status.textContent = t("Ça n’a pas marché. Réessayez.", "That did not work. Try again.")
        return false
      }
      status.textContent = ""
      if (body.waiting) count(body.waiting as Waiting)
      return true
    } catch {
      status.textContent = t("Le serveur ne répond pas.", "The server is not answering.")
      return false
    }
  }

  const createSlip = (writing: Writing): HTMLElement => {
    const { text, signature, at, place, who, mark, liked, state } = writing
    const isMessage = writing.kind === "message"
    const slip = el("article", `slip is-${state}`)
    const verdict = [mark === null ? "" : t(`${mark} sur 10`, `${mark} out of 10`), liked ? t("aime", "likes it") : ""].filter(Boolean).join(", ")
    const from = isMessage ? el("span", "", signature || t("sans signature", "unsigned")) : el("span", "", light(who), nameFor(who))
    const words = el("p", "slip-text", text)
    words.dir = "auto"
    slip.append(el("p", "slip-head", from, place && el("b", "", titleOf(place)), verdict && el("span", "", verdict), el("time", "", moment(at))), words)
    const actions = el("div", "slip-actions")
    const leave = async (action: string) => {
      actions.inert = true
      if (await act(writing, action)) {
        slip.classList.add("is-leaving")
        setTimeout(() => void load(), 260)
      } else actions.inert = false
    }
    if (state !== "approved") actions.append(button("button", isMessage ? t("Publier", "Publish") : t("Lu", "Read"), () => void leave("approve")))
    if (state !== "hidden") actions.append(button("text-button", isMessage ? t("Cacher", "Hide") : t("Mettre de côté", "Put aside"), () => void leave("hide")))
    // Throwing away cannot be undone: the button asks once more.
    const remove = button("text-button is-grave", t("Supprimer", "Delete"), () => {
      if (remove.dataset.sure) return void leave("delete")
      remove.dataset.sure = "yes"
      remove.textContent = t("Supprimer pour de bon ?", "Delete for good?")
      setTimeout(() => {
        delete remove.dataset.sure
        remove.textContent = t("Supprimer", "Delete")
      }, 4000)
    })
    actions.append(remove)
    if (isMessage) {
      const field = el("textarea")
      field.rows = 2
      field.maxLength = LONGEST.answer
      field.value = writing.answer
      field.ariaLabel = t("Votre réponse, dans la marge", "Your answer, in the margin")
      field.placeholder = t("Répondre dans la marge", "Answer in the margin")
      const keep = button("text-button", t("Garder la réponse", "Keep the answer"), async () => {
        if (await act(writing, "answer", field.value)) {
          writing.answer = field.value
          keep.hidden = true
          status.textContent = field.value.trim() ? (state === "approved" ? t("La réponse est dans le livre.", "The answer is in the book.") : t("La réponse paraîtra avec le message.", "The answer will appear with the message.")) : t("La réponse est retirée.", "The answer is gone.")
        }
      })
      keep.hidden = true
      field.addEventListener("input", () => (keep.hidden = field.value === writing.answer))
      slip.append(el("div", "margin", field, keep))
    }
    slip.append(actions)
    return slip
  }

  const load = async (before?: number): Promise<void> => {
    const call = ++calls
    try {
      const answer = await get<Answer>(`writings?kind=${kind}&state=${shown}${before ? `&before=${before}` : ""}`)
      if (call !== calls) return
      count(answer.waiting)
      const writings = only ? answer.writings.filter(({ place }) => place === only) : answer.writings
      if (!before) list.replaceChildren()
      list.querySelector(".more-writings")?.remove()
      list.append(...writings.map(createSlip))
      if (answer.hasMore) list.append(button("text-button more-writings", t("Plus anciens", "Older ones"), () => void load(answer.writings.at(-1)!.id)))
      if (!list.childElementCount) list.append(el("p", "quiet", only ? t(`Aucun commentaire sur ${titleOf(only)} ici.`, `No comment on ${titleOf(only)} here.`) : shown === "waiting" ? t("Rien à lire. Tout est fait.", "Nothing to read. All done.") : t("Rien ici pour l’instant.", "Nothing here yet.")))
    } catch (error) {
      if (error instanceof Closed) onClosed()
      else status.textContent = t("Le serveur ne répond pas.", "The server is not answering.")
    }
  }

  const count = (next: Waiting) => {
    const hasMore = next[kind === "message" ? "messages" : "comments"] > waiting[kind === "message" ? "messages" : "comments"]
    const isSame = next.comments === waiting.comments && next.messages === waiting.messages
    waiting = next
    if (isSame) return
    renderControls()
    // Somebody has just written. Words being answered are left alone.
    if (hasMore && shown === "waiting" && !list.contains(document.activeElement) && list.childElementCount) void load()
  }

  renderControls()
  return {
    root: el("div", "", el("div", "controls", kindControl, stateControl), status, list),
    count,
    refresh: () => void load(),
    openComments: (place) => {
      kind = "comment"
      shown = "every"
      only = place
      renderControls()
      void load()
    },
  }
}
