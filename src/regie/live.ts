import type { PersonHere } from "../../server/panel.ts"
import type { Happening } from "../../server/thread.ts"
import { DRAWERS, GRID } from "../hub/catalog.ts"
import type { Place } from "../shared/census.ts"
import { formatNumber, t } from "../shared/i18n.ts"
import { stageCount } from "../shared/stages.ts"
import type { Picture } from "./api.ts"
import { choices, el, explain } from "./dom.ts"
import { clock, colorOf, count, favorites, findName, light, moment, nameFor, span, stageName, titleOf } from "./names.ts"

const MOST_LIGHTS = 18
const MOST_ROWS = 60

/** The furniture seen from this side of the wall, with a light for each person, where they are. */
export function createPlan(): { root: HTMLElement; show: (picture: Picture) => void } {
  const rooms = new Map<Place, { lights: HTMLElement; root: HTMLElement }>()
  let people: PersonHere[] = []
  const addRoom = (place: Place, root: HTMLElement, label: string) => {
    const lights = el("span", "lights")
    root.append(el("span", "plan-label", label), lights)
    root.tabIndex = 0
    root.style.setProperty("--tint", colorOf(place))
    rooms.set(place, { lights, root })
    explain(root, () => {
      const inside = people.filter((person) => person.place === place)
      const known = inside.filter(({ who }) => who)
      const others = inside.length - known.length
      return [
        titleOf(place),
        ...(inside.length ? [] : [t("Personne.", "Nobody.")]),
        ...known.slice(0, 12).map(({ who, stage }) => `${nameFor(who)}${stage ? `, ${stageName(place, stage)}` : ""}`),
        ...(others ? [count(others, "personne", "person").replace("persons", "people") + t(" de passage", " passing by")] : []),
      ]
    })
    return root
  }
  const cabinet = el("div", "plan-cabinet")
  cabinet.style.setProperty("--columns", String(GRID.columns))
  for (const { x, y, w, h, kind, experience, label } of DRAWERS) {
    const drawer = el("div", `plan-drawer${experience ? "" : " is-mute"}`)
    drawer.style.gridArea = `${y + 1} / ${x + 1} / span ${h} / span ${w}`
    if (experience) addRoom(experience.id as Place, drawer, experience.title)
    else if (kind === "eyes") addRoom("registre", drawer, label)
    // Nobody gets there through this drawer, but it bears its name.
    else if (kind === "slam") addRoom("non", drawer, t("Non", "No"))
    cabinet.append(drawer)
  }
  const root = el(
    "div",
    "plan",
    addRoom("livre-d-or", el("div", "plan-book"), t("Livre d’or", "Guestbook")),
    cabinet,
    addRoom("cabinet", el("div", "plan-floor"), t("Devant le cabinet", "In front of the cabinet")),
  )
  return {
    root,
    show: ({ here }) => {
      people = here
      for (const [place, { lights, root: room }] of rooms) {
        const inside = here.filter((person) => person.place === place)
        // Those with a name first: a glance tells who is followed and who is only passing.
        inside.sort((one, other) => Number(Boolean(other.who)) - Number(Boolean(one.who)))
        const missing = inside.length - MOST_LIGHTS
        lights.replaceChildren(...inside.slice(0, MOST_LIGHTS).map(({ who }) => light(who)), ...(missing > 0 ? [el("span", "more", `+${missing}`)] : []))
        room.classList.toggle("is-lit", inside.length > 0)
      }
    },
  }
}

function progress(place: Place, stage: number): HTMLElement | null {
  const total = stageCount(place)
  if (!total) return null
  const steps = el("span", "steps")
  steps.role = "img"
  steps.ariaLabel = t(`étape ${stage} sur ${total}`, `step ${stage} of ${total}`)
  for (let i = 1; i <= total; i++) steps.append(el("i", i <= stage ? "is-done" : ""))
  return el("span", "progress", steps, el("small", "", stage ? stageName(place, stage) : t("vient d’entrer", "just came in")))
}

/** One line per person. Lines keep their place in the page: only what changes is written again. */
export function createPeople(onChoose: (id: number) => void): { root: HTMLElement; show: (picture: Picture) => void; tick: () => void } {
  const body = el("tbody")
  const summary = el("p", "summary")
  const table = el("table", "people", el("thead", "", el("tr", "", ...[t("Qui", "Who"), t("Où", "Where"), t("Jusqu’où", "How far"), t("Aime le plus", "Likes most")].map((text) => Object.assign(el("th", "", text), { scope: "col" })))), body)
  const rows = new Map<string, { row: HTMLElement; signature: string; person: PersonHere; age: HTMLElement; total: HTMLElement }>()
  let receivedAt = 0
  let at = 0

  const createRow = (person: PersonHere) => {
    const { who, place, stage } = person
    const age = el("small", "age")
    const total = el("small", "total")
    const name = el("th", "who")
    name.scope = "row"
    if (who) {
      const open = el("button", "person", light(who), nameFor(who))
      open.type = "button"
      open.addEventListener("click", () => onChoose(who.id))
      name.append(open, total)
    } else name.append(el("span", "passer", light(null), t("De passage", "Passing by")))
    const cell = (label: string, ...children: (Node | string | null)[]) => {
      const created = el("td", "", ...children)
      created.dataset.label = label
      return created
    }
    const row = el(
      "tr",
      who ? "is-known" : "is-passing",
      name,
      cell(t("Où", "Where"), el("span", "", titleOf(place)), age),
      cell(t("Jusqu’où", "How far"), progress(place, stage)),
      // Two are enough at a glance: the rest is one click away, with the name.
      cell(t("Aime le plus", "Likes most"), person.favorites.length ? favorites(person.favorites.slice(0, 2)) : null),
    )
    return { row, age, total }
  }

  const tick = () => {
    const extra = (Date.now() - receivedAt) / 1000
    for (const { person, age, total } of rows.values()) {
      age.textContent = t(`depuis ${span((at - person.since) / 1000 + extra)}`, `for ${span((at - person.since) / 1000 + extra)}`)
      const visits = count(person.visits, "visite", "visit")
      total.textContent = t(`${visits}, ${span(person.total + extra)} en tout`, `${visits}, ${span(person.total + extra)} in all`)
    }
  }

  return {
    root: el("div", "", summary, el("div", "people-scroll", table)),
    tick,
    show: (picture) => {
      receivedAt = Date.now()
      at = picture.at
      const people = [...picture.here].sort((one, other) => Number(Boolean(other.who)) - Number(Boolean(one.who)) || other.since - one.since)
      const passing = picture.count - picture.followed
      summary.replaceChildren(
        ...(picture.count
          ? [
              el("strong", "", formatNumber(picture.count)),
              el("span", "", t(picture.count > 1 ? "personnes en ce moment" : "personne en ce moment", picture.count > 1 ? "people right now" : "person right now")),
              ...(picture.followed ? [el("span", "key", light({ id: 0, star: 0, color: 0, rank: 1 }), t(`${picture.followed} reconnue${picture.followed > 1 ? "s" : ""}`, `${picture.followed} recognised`))] : []),
              ...(passing ? [el("span", "key", light(null), t(`${passing} de passage`, `${passing} passing by`))] : []),
            ]
          : [el("span", "", t("Personne en ce moment. Le cabinet est tranquille.", "Nobody right now. The cabinet is quiet."))]),
      )
      table.hidden = !people.length
      const seen = new Set<string>()
      let position = 0
      for (const person of people.slice(0, MOST_ROWS)) {
        seen.add(person.key)
        const signature = JSON.stringify([person.place, person.stage, person.visits, person.favorites.map(({ seconds, ...rest }) => (rest.because === "time" ? [rest, Math.round(seconds / 10)] : rest))])
        let known = rows.get(person.key)
        if (!known || known.signature !== signature) {
          const created = createRow(person)
          known?.row.replaceWith(created.row)
          known = { ...created, signature, person }
          rows.set(person.key, known)
        }
        known.person = person
        const expected = body.children[position++]
        if (expected !== known.row) body.insertBefore(known.row, expected ?? null)
      }
      for (const [key, { row }] of rows) {
        if (seen.has(key)) continue
        row.remove()
        rows.delete(key)
      }
      tick()
    },
  }
}

/** A place inside a sentence, where the front of the cabinet is not a title. */
const inside = (place: Place): string => (place === "cabinet" ? t("devant le cabinet", "in front of the cabinet") : titleOf(place))

/** One sentence for one thing that happened. */
function tell(happening: Happening): HTMLElement {
  const { who, at } = happening
  const place = "place" in happening ? el("b", "", inside(happening.place)) : null
  const words = el("p", "")
  const name = el("strong", "", nameFor(who))
  switch (happening.kind) {
    case "enter": {
      const { visits, isBack } = happening
      const colon = happening.place === "cabinet" ? " " : t(" : ", " in ")
      const verb = isBack ? t(" revient", " is back") : t(" arrive", " arrives")
      words.append(name, verb, colon, place!, visits > 1 && !isBack ? t(`, ${visits}e visite`, `, visit number ${visits}`) : "")
      break
    }
    case "move": {
      const { from, seconds } = happening
      const isHome = happening.place === "cabinet"
      const before = from === "cabinet" ? inside(from) : t(`sur ${titleOf(from)}`, `on ${titleOf(from)}`)
      words.append(name, isHome ? t(" revient ", " comes back ") : t(" ouvre ", " opens "), place!, t(`, après ${span(seconds)} ${before}`, `, after ${span(seconds)} ${before}`))
      break
    }
    case "stage":
      words.append(name, ", ", place!, t(` : ${stageName(happening.place, happening.stage)}`, `: ${stageName(happening.place, happening.stage)}`), el("small", "", `${happening.stage}/${stageCount(happening.place)}`))
      break
    case "find":
      words.append(name, ", ", place!, t(" : une trouvaille, ", ": a find, "), el("code", "", findName(happening.moment)))
      break
    case "leave":
      words.append(name, t(" quitte ", " leaves "), happening.place === "cabinet" ? el("b", "", t("le cabinet", "the cabinet")) : place!, t(` après ${span(happening.seconds)}`, ` after ${span(happening.seconds)}`))
      break
    case "opinion": {
      const { liked, mark, comment } = happening
      const verdict = [mark === null ? "" : t(`${mark} sur 10`, `${mark} out of 10`), liked ? t("aime", "likes it") : ""].filter(Boolean).join(", ")
      words.append(name, t(" donne son avis sur ", " has an opinion on "), place!, verdict ? t(` : ${verdict}`, `: ${verdict}`) : "")
      if (comment) words.append(el("q", "", comment))
      break
    }
    case "message":
      words.append(name, t(" a écrit dans le ", " wrote in the "), el("b", "", t("livre d’or", "guestbook")))
      words.append(el("q", "", happening.text))
      if (happening.signature) words.append(el("small", "", happening.signature))
  }
  const time = el("time", "", clock(at))
  time.title = moment(at)
  return el("li", `news is-${happening.kind}`, time, light(who), words)
}

type Sort = "all" | "words"

export function createThread(): { root: HTMLElement; fill: (happenings: Happening[]) => void; add: (happening: Happening) => void } {
  const list = el("ol", "thread")
  let all: Happening[] = []
  let sort: Sort = "all"
  const isShown = ({ kind }: Happening) => sort === "all" || kind === "opinion" || kind === "message" || kind === "find"
  const render = () => {
    list.replaceChildren(...all.filter(isShown).reverse().map(tell))
    if (!list.childElementCount) list.append(el("li", "nothing", t("Rien pour l’instant. Ce qui arrive s’écrira ici.", "Nothing yet. Whatever happens will be written here.")))
  }
  const filter = choices<Sort>(t("Ce que le fil raconte", "What the thread tells"), [["all", t("Tout", "Everything")], ["words", t("Avis, mots, trouvailles", "Opinions, words, finds")]], sort, (value) => {
    sort = value
    render()
  })
  render()
  return {
    root: el("div", "thread-box", filter, list),
    fill: (happenings) => {
      all = happenings
      render()
    },
    add: (happening) => {
      all.push(happening)
      if (all.length > 300) all.shift()
      if (!isShown(happening)) return
      list.querySelector(".nothing")?.remove()
      const line = tell(happening)
      line.classList.add("is-new")
      // Whoever is reading further down must not lose their line.
      const [top, height] = [list.scrollTop, list.scrollHeight]
      list.prepend(line)
      if (list.childElementCount > 300) list.lastElementChild!.remove()
      if (top > 8) list.scrollTop = top + list.scrollHeight - height
    },
  }
}
