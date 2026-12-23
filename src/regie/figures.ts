import type { Grid, Period, PlaceReport, Report } from "../../server/reports.ts"
import { EXPERIENCES } from "../hub/catalog.ts"
import type { Place } from "../shared/census.ts"
import { formatNumber, t } from "../shared/i18n.ts"
import { isExperience, stageCount } from "../shared/stages.ts"
import { button, choices, el, explain } from "./dom.ts"
import { colorOf, count, dayName, share, span, stageName, titleOf } from "./names.ts"

type Measure = keyof Grid
type Axis = "hours" | "days"

export const PERIOD_NAMES: readonly (readonly [Period, string])[] = [["today", t("Aujourd’hui", "Today")], ["week", t("7 jours", "7 days")], ["month", t("30 jours", "30 days")], ["all", t("Tout", "Everything")]]

/** One hue, from dark to light. Checked for contrast and even steps on the ground of the panel. */
const RAMP = ["#63411a", "#8a5a20", "#b57628", "#de9a42", "#ffd590"]

const show = (measure: Measure, value: number) => (measure === "seconds" ? span(value) : count(value, "ouverture", "opening"))

export function createTiles(): { root: HTMLElement; show: (report: Report) => void } {
  const root = el("dl", "tiles")
  return {
    root,
    show: ({ totals }) => {
      const tile = (label: string, value: string, note = "") => el("div", "", el("dt", "", label), el("dd", "", value, note ? el("small", "", note) : null))
      root.replaceChildren(
        tile(t("Pages ouvertes", "Pages opened"), formatNumber(totals.entries), t("par tout le monde", "by everybody")),
        tile(t("Temps passé", "Time spent"), span(totals.seconds), t("par tout le monde", "by everybody")),
        tile(t("Visiteurs reconnus", "Recognised visitors"), formatNumber(totals.known), totals.newcomers ? t(`dont ${count(totals.newcomers, "nouveau", "new").replace("nouveaus", "nouveaux")}`, `${formatNumber(totals.newcomers)} of them new`) : t("ceux qui ont dit oui", "those who said yes")),
        tile(t("Avis", "Opinions"), formatNumber(totals.opinions)),
        tile(t("Mots au livre d’or", "Guestbook messages"), formatNumber(totals.messages)),
      )
    },
  }
}

/** Every place against the hours of the day, or against the days. The cells are a table, so that anybody can read them. */
export function createHeatmap(): { root: HTMLElement; show: (report: Report) => void } {
  let report: Report | null = null
  let measure: Measure = "seconds"
  let axis: Axis = "hours"
  let hasNumbers = false
  const scroller = el("div", "heat-scroll")
  const legend = el("div", "heat-legend")
  const measures = choices<Measure>(t("Ce que dit la couleur", "What the colour says"), [["seconds", t("Temps passé", "Time spent")], ["entries", t("Ouvertures", "Openings")]], measure, (value) => {
    measure = value
    render()
  })
  const axes = choices<Axis>(t("Ce que disent les colonnes", "What the columns say"), [["hours", t("Heures", "Hours")], ["days", t("Jours", "Days")]], axis, (value) => {
    axis = value
    render()
  })
  const numbers = button("text-button", t("Voir les chiffres", "Show the numbers"), () => {
    hasNumbers = !hasNumbers
    numbers.textContent = hasNumbers ? t("Cacher les chiffres", "Hide the numbers") : t("Voir les chiffres", "Show the numbers")
    render()
  })

  const render = () => {
    if (!report) return
    const { unit, columns } = report
    // A single day has nothing to compare with itself.
    const isByHour = axis === "hours" || unit === "hour"
    axes.hidden = unit === "hour"
    const grid = isByHour ? report.byHour : report.byDay
    const size = isByHour ? 24 : columns.length
    const places = [...EXPERIENCES.map(({ id }) => id as Place), "non", "cabinet", "registre", "livre-d-or"] as Place[]
    const most = Math.max(0, ...places.flatMap((place) => grid[place]?.[measure] ?? []))
    // The front of the cabinet would hide everything else: it is only as bright as the busiest experience.
    const scale = Math.max(0, ...places.filter(isExperience).flatMap((place) => grid[place]?.[measure] ?? [])) || most
    const step = (value: number) => (value > 0 ? Math.min(RAMP.length, 1 + Math.floor((Math.min(value, scale) / scale) ** 0.7 * (RAMP.length - 0.001))) : 0)
    const nameOf = (i: number) =>
      isByHour ? t(`${i} h`, `${String(i).padStart(2, "0")}:00`) : dayName(columns[i], unit === "month" ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" })
    const longNameOf = (i: number) =>
      isByHour
        ? t(`de ${i} h à ${i + 1} h`, `from ${i}:00 to ${i + 1}:00`)
        : unit === "month"
          ? dayName(columns[i], { month: "long", year: "numeric" })
          : `${unit === "week" ? t("semaine du ", "week of ") : ""}${dayName(columns[i], { weekday: unit === "day" ? "long" : undefined, day: "numeric", month: "long" })}`
    const every = isByHour ? 3 : Math.max(1, Math.ceil(size / 10))
    const head = el("tr", "", el("td"))
    for (let i = 0; i < size; i++) {
      const cell = el("th", "", i % every === 0 ? el("span", "", nameOf(i)) : null)
      cell.scope = "col"
      cell.ariaLabel = longNameOf(i)
      head.append(cell)
    }
    const body = el("tbody")
    for (const place of places) {
      const values = grid[place]?.[measure] ?? []
      const name = el("th", "", titleOf(place))
      name.scope = "row"
      const row = el("tr", isExperience(place) ? "" : "is-around", name)
      for (let i = 0; i < size; i++) {
        const value = values[i] ?? 0
        const cell = el("td", `heat is-${step(value)}`, hasNumbers && value ? (measure === "seconds" ? span(value) : formatNumber(value)) : null)
        cell.ariaLabel = show(measure, value)
        const both = grid[place]
        explain(cell, () => [show(measure, value), `${titleOf(place)}, ${longNameOf(i)}`, both ? show(measure === "seconds" ? "entries" : "seconds", both[measure === "seconds" ? "entries" : "seconds"][i]) : ""].filter(Boolean))
        row.append(cell)
      }
      body.append(row)
    }
    const table = el("table", `heatmap${hasNumbers ? " has-numbers" : ""}`, el("caption", "visually-hidden", t("Activité par expérience", "Activity by experience")), el("thead", "", head), body)
    table.style.setProperty("--columns", String(size))
    scroller.replaceChildren(table)
    // The latest days are the ones to look at first.
    if (!isByHour) scroller.scrollLeft = scroller.scrollWidth
    legend.replaceChildren(el("span", "", t("moins", "less")), ...[0, 1, 2, 3, 4, 5].map((i) => el("i", `heat is-${i}`)), el("span", "", scale ? t(`plus, jusqu’à ${show(measure, scale)}`, `more, up to ${show(measure, scale)}`) : t("rien encore", "nothing yet")))
  }
  return {
    root: el("div", "", el("div", "controls", measures, axes, numbers), scroller, legend),
    show: (next) => {
      report = next
      render()
    },
  }
}

/** Small columns that all start from the same line. */
function columns(values: number[], className: string, tell: (i: number) => string[]): HTMLElement {
  const most = Math.max(1, ...values)
  const chart = el("span", `columns ${className}`)
  for (const [i, value] of values.entries()) {
    const column = el("i", value ? "" : "is-empty")
    column.style.setProperty("--height", String(value / most))
    explain(column, () => tell(i))
    chart.append(column)
  }
  return chart
}

/** Share of the finished visits that went at least as far as each step. */
export function reachOf({ stops }: PlaceReport): number[] {
  const total = stops.reduce((sum, value) => sum + value, 0)
  let still = total
  return stops.slice(1).map((_, i) => {
    still -= stops[i]
    return total ? still / total : 0
  })
}

/** Where most people stop, when many of them stop at the same place. */
function stopsAt({ place, stops }: PlaceReport): string {
  const total = stops.reduce((sum, value) => sum + value, 0)
  const last = stops.slice(0, -1)
  const most = Math.max(...last)
  if (total < 5 || most / total < 0.15) return ""
  const step = last.indexOf(most)
  return step ? t(`${share(most / total)} s’arrêtent à « ${stageName(place, step)} »`, `${share(most / total)} stop at “${stageName(place, step)}”`) : t(`${share(most / total)} repartent sans commencer`, `${share(most / total)} leave without starting`)
}

type Column = "entries" | "seconds" | "median" | "likes" | "average"

/** One line per experience. A click opens it, step by step. */
export function createExperiences(onComments: (place: Place) => void): { root: HTMLElement; show: (report: Report) => void } {
  let report: Report | null = null
  let order: Column = "seconds"
  const open = new Set<Place>()
  const body = el("tbody")
  const sorts = choices<Column>(
    t("Classer par", "Sort by"),
    [["seconds", t("Temps passé", "Time spent")], ["entries", t("Ouvertures", "Openings")], ["median", t("Durée d’une visite", "Length of a visit")], ["average", t("Note", "Mark")], ["likes", t("J’aime", "Likes")]],
    order,
    (value) => {
      order = value
      render()
    },
  )
  const heads = [t("Expérience", "Experience"), t("Ouvertures", "Openings"), t("Reconnus", "Recognised"), t("Durée médiane", "Median length"), t("Jusqu’où ils vont", "How far they go"), t("J’aime", "Likes"), t("Note", "Mark"), t("De 0 à 10", "From 0 to 10")]
  const table = el("table", "experiences", el("thead", "", el("tr", "", ...heads.map((text) => Object.assign(el("th", "", text), { scope: "col" })))), body)

  const createDetail = (line: PlaceReport): HTMLElement => {
    const reach = reachOf(line)
    const total = line.stops.reduce((sum, value) => sum + value, 0)
    const steps = el("ol", "funnel")
    for (const [i, value] of reach.entries()) {
      const bar = el("i")
      bar.style.setProperty("--share", String(value))
      const step = el("li", "", el("span", "", stageName(line.place, i + 1)), bar, el("b", "", share(value)))
      const lost = line.stops[i + 1]
      explain(step, () => [share(value), t(`${count(Math.round(value * total), "visite", "visit")} sur ${formatNumber(total)}`, `${formatNumber(Math.round(value * total))} of ${count(total, "visite", "visit")}`), t(`${formatNumber(lost)} s’arrêtent là`, `${formatNumber(lost)} stop there`)])
      steps.append(step)
    }
    const words = line.comments ? button("text-button", t(`Lire ${count(line.comments, "commentaire", "comment")}`, `Read ${count(line.comments, "commentaire", "comment")}`), () => onComments(line.place)) : el("p", "quiet", t("Pas encore de commentaire.", "No comment yet."))
    const cell = el("td", "", el("div", "detail", total ? steps : el("p", "quiet", t("Aucune visite terminée sur cette période.", "No finished visit in this period.")), words))
    cell.colSpan = heads.length
    return el("tr", "is-detail", cell)
  }

  const render = () => {
    if (!report) return
    const lines = report.places.filter(({ place }) => stageCount(place)).sort((one, other) => (other[order] ?? -1) - (one[order] ?? -1) || other.seconds - one.seconds)
    body.replaceChildren(
      ...lines.flatMap((line) => {
        const { place, entries, known, median, likes, marks, average } = line
        const isOpen = open.has(place)
        const toggle = button("experience", titleOf(place), () => {
          if (isOpen) open.delete(place)
          else open.add(place)
          render()
          body.querySelector<HTMLElement>(`[data-place="${place}"]`)?.focus()
        })
        toggle.dataset.place = place
        toggle.ariaExpanded = String(isOpen)
        toggle.style.setProperty("--tint", colorOf(place))
        const given = marks.reduce((sum, value) => sum + value, 0)
        const name = el("th", "", toggle)
        name.scope = "row"
        const cell = (label: string, ...children: (Node | string | null)[]) => {
          const created = el("td", "", ...children)
          created.dataset.label = label
          return created
        }
        const reach = reachOf(line)
        const row = el(
          "tr",
          entries ? "" : "is-still",
          name,
          cell(heads[1], formatNumber(entries)),
          cell(heads[2], formatNumber(known)),
          cell(heads[3], median === null ? "–" : span(median)),
          cell(heads[4], line.stops.some(Boolean) ? el("span", "reach", columns(reach, "is-reach", (i) => [share(reach[i]), stageName(place, i + 1)]), el("small", "", stopsAt(line))) : "–"),
          cell(heads[5], formatNumber(likes)),
          cell(heads[6], average === null ? "–" : el("span", "", el("b", "", formatNumber(average, 1)), el("small", "", t(`${given} note${given > 1 ? "s" : ""}`, `${given} mark${given > 1 ? "s" : ""}`)))),
          cell(heads[7], given ? columns(marks, "is-marks", (i) => [t(`${i} sur 10`, `${i} out of 10`), count(marks[i], "avis", "opinion").replace("aviss", "avis")]) : "–"),
        )
        return isOpen ? [row, createDetail(line)] : [row]
      }),
    )
  }
  return {
    root: el("div", "", el("div", "controls", sorts), table),
    show: (next) => {
      report = next
      render()
    },
  }
}
