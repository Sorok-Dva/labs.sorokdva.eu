import "../shared/base.css"
import "./style.css"
import type { Period, Report } from "../../server/reports.ts"
import { createLangSwitch } from "../shared/chrome.ts"
import { lang, t } from "../shared/i18n.ts"
import { reducedMotion } from "../shared/loop.ts"
import { byId } from "../shared/page.ts"
import { Closed, get, knock, listen, send } from "./api.ts"
import { button, choices, el } from "./dom.ts"
import { createExperiences, createHeatmap, createTiles, PERIOD_NAMES } from "./figures.ts"
import { createPeople, createPlan, createThread } from "./live.ts"
import { createVisitors } from "./visitors.ts"
import { createWritings } from "./writings.ts"

/** Figures are read again this often while somebody looks at them. */
const REFRESH = 30_000

document.documentElement.lang = lang
const room = byId("room")

/** What is shown to anybody who has no business here. */
function showNothing(): void {
  document.title = "Labs"
  const home = el("a", "text-button", t("Retourner au cabinet", "Back to the cabinet"))
  home.href = "/"
  room.className = "door"
  room.replaceChildren(el("p", "", t("Il n’y a rien ici.", "There is nothing here.")), home)
}

function showDoor(message = ""): void {
  room.className = "door"
  const form = el("form")
  const field = el("input")
  field.type = "password"
  field.id = "passphrase"
  field.autocomplete = "current-password"
  field.required = true
  const label = el("label", "", t("Phrase secrète", "Passphrase"))
  label.htmlFor = field.id
  const submit = el("button", "button", t("Ouvrir", "Open"))
  const status = el("p", "door-status", message)
  status.role = "status"
  form.append(label, field, submit, status)
  form.addEventListener("submit", async (event) => {
    event.preventDefault()
    submit.disabled = true
    status.textContent = ""
    try {
      const { status: code } = await send("POST", "session", { passphrase: field.value })
      if (code === 200) return showRoom()
      status.textContent = code === 429 ? t("Trop d’essais. Revenez dans un quart d’heure.", "Too many tries. Come back in a quarter of an hour.") : t("Ce n’est pas ça.", "That is not it.")
    } catch {
      status.textContent = t("Le serveur ne répond pas.", "The server is not answering.")
    }
    submit.disabled = false
    field.select()
  })
  room.replaceChildren(form)
  field.focus()
}

function showRoom(): void {
  document.title = t("La régie, Labs", "The control room, Labs")
  room.className = "room"
  let period: Period = "today"
  let isOver = false
  const leave = () => {
    if (isOver) return
    isOver = true
    // A new page: nothing of what was read stays in this one.
    location.reload()
  }

  const visitors = createVisitors(leave)
  const writings = createWritings(leave)
  const plan = createPlan()
  const people = createPeople(visitors.open)
  const thread = createThread()
  const tiles = createTiles()
  const heatmap = createHeatmap()
  const experiences = createExperiences((place) => {
    writings.openComments(place)
    byId("words").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" })
  })

  const pulse = el("span", "pulse is-lost", el("span", "", t("connexion…", "connecting…")))
  pulse.role = "status"
  const inbox = el("a", "inbox")
  inbox.href = "#words"
  inbox.hidden = true
  const back = el("a", "bar-back", el("b", "", "[42]"), el("span", "", t("La régie", "The control room")))
  back.href = "/"
  const quit = button("bar-button", t("Fermer la porte", "Close the door"), async () => {
    await send("DELETE", "session").catch(() => {})
    leave()
  })
  const head = el("header", "room-bar", back, pulse, inbox, el("div", "bar-tools", quit, createLangSwitch()))

  const figures = el("div", "figures")
  const load = async () => {
    const wanted = period
    figures.classList.add("is-loading")
    try {
      const report = await get<Report>(`report?period=${wanted}&zone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`)
      if (wanted !== period) return
      tiles.show(report)
      heatmap.show(report)
      experiences.show(report)
    } catch (error) {
      if (error instanceof Closed) return leave()
    }
    figures.classList.remove("is-loading")
  }
  const periods = choices<Period>(t("Période", "Period"), PERIOD_NAMES, period, (value) => {
    period = value
    void load()
  })

  const section = (id: string, title: string, ...children: Node[]) => {
    const created = el("section", "", el("h2", "", title), ...children)
    created.id = id
    return created
  }
  const file = (label: string, query: string) => {
    const link = el("a", "text-button", label)
    link.href = `/api/admin/export?${query}`
    link.download = ""
    return link
  }
  figures.append(tiles.root, section("heat", t("Quand, et où", "When, and where"), heatmap.root), section("experiences", t("Expérience par expérience", "Experience by experience"), experiences.root))
  const past = el("div", "past-head", el("h2", "", t("Ce qui s’est passé", "What happened")), periods)
  past.id = "past"
  room.replaceChildren(
    head,
    el("div", "now", section("here", t("Qui est là", "Who is here"), el("div", "here", plan.root, people.root)), section("thread", t("Le fil", "The thread"), thread.root)),
    el("div", "", past, figures),
    section("words", t("Ce qu’ils écrivent", "What they write"), writings.root),
    section("known", t("Ceux qu’on reconnaît", "Those we recognise"), visitors.root),
    section(
      "files",
      t("Emporter les données", "Take the data away"),
      el("p", "quiet", t("Tout, dans un seul fichier, ou une table à la fois pour un tableur.", "Everything in one file, or one table at a time for a spreadsheet.")),
      el(
        "div",
        "files",
        file(t("Tout (JSON)", "Everything (JSON)"), "format=json"),
        file(t("Heures (CSV)", "Hours (CSV)"), "format=csv&table=hours"),
        file(t("Étapes (CSV)", "Steps (CSV)"), "format=csv&table=endings"),
        file(t("Visiteurs (CSV)", "Visitors (CSV)"), "format=csv&table=visitors"),
        file(t("Passages (CSV)", "Stays (CSV)"), "format=csv&table=stays"),
        file(t("Avis (CSV)", "Opinions (CSV)"), "format=csv&table=opinions"),
        file(t("Livre d’or (CSV)", "Guestbook (CSV)"), "format=csv&table=messages"),
      ),
    ),
  )

  listen({
    onHere: (picture) => {
      plan.show(picture)
      people.show(picture)
      writings.count(picture.waiting)
      const total = picture.waiting.comments + picture.waiting.messages
      inbox.hidden = !total
      inbox.textContent = t(`${total} à lire`, `${total} to read`)
      document.title = `${picture.count ? `(${picture.count}) ` : ""}${t("La régie, Labs", "The control room, Labs")}`
    },
    onThread: thread.fill,
    onNews: thread.add,
    onState: (isLive) => {
      pulse.replaceChildren(el("span", "", isLive ? t("en direct", "live") : t("reconnexion…", "reconnecting…")))
      pulse.classList.toggle("is-lost", !isLive)
    },
    onClosed: leave,
  })
  void load()
  writings.refresh()
  visitors.refresh()
  setInterval(people.tick, 1000)
  setInterval(() => {
    if (document.hidden) return
    void load()
    visitors.refresh()
  }, REFRESH)
  document.addEventListener("visibilitychange", () => !document.hidden && void load())
}

const { status } = await knock()
if (status === 200) showRoom()
else if (status === 401) showDoor()
else if (status === 404) showNothing()
else showDoor(t("Le serveur ne répond pas.", "The server is not answering."))
