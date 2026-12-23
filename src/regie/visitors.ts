import type { KnownVisitor, Stay } from "../../server/reports.ts"
import { formatNumber, t } from "../shared/i18n.ts"
import { stageCount } from "../shared/stages.ts"
import { Closed, get } from "./api.ts"
import { button, choices, el } from "./dom.ts"
import { count, favorites, findName, light, moment, nameFor, span, stageName, titleOf } from "./names.ts"

type Order = "last" | "seconds" | "visits"
/** A pause this long starts another visit, as on the server. */
const NEW_VISIT = 30 * 60_000
const FIRST_ROWS = 15

/** Those who agreed to be recognised, and what they did here. */
export function createVisitors(onClosed: () => void): { root: HTMLElement; refresh: () => void; open: (id: number) => void } {
  let order: Order = "last"
  let isWhole = false
  const body = el("tbody")
  const heads = [t("Visiteur", "Visitor"), t("Visites", "Visits"), t("Temps", "Time"), t("Dernière fois", "Last seen"), t("Aime le plus", "Likes most")]
  const table = el("table", "visitors", el("thead", "", el("tr", "", ...heads.map((text) => Object.assign(el("th", "", text), { scope: "col" })))), body)
  const more = el("div")
  const dialog = el("dialog", "visitor")
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close())
  const sorts = choices<Order>(t("Classer par", "Sort by"), [["last", t("Derniers venus", "Last seen")], ["seconds", t("Temps passé", "Time spent")], ["visits", t("Visites", "Visits")]], order, (value) => {
    order = value
    void load()
  })

  const load = async () => {
    try {
      const { visitors, total } = await get<{ visitors: KnownVisitor[]; total: number }>(`visitors?order=${order}`)
      const rows = isWhole ? visitors : visitors.slice(0, FIRST_ROWS)
      body.replaceChildren(
        ...rows.map((visitor) => {
          const name = el("th", "")
          name.scope = "row"
          const opener = button("person", "", () => void open(visitor.id))
          opener.append(light(visitor), nameFor(visitor))
          name.append(opener)
          const cells = [formatNumber(visitor.visits), span(visitor.seconds), moment(visitor.last), favorites(visitor.favorites)].map((content, i) => {
            const cell = el("td", "", content)
            cell.dataset.label = heads[i + 1]
            return cell
          })
          return el("tr", "", name, ...cells)
        }),
      )
      table.hidden = !visitors.length
      more.replaceChildren(
        ...(!visitors.length
          ? [el("p", "quiet", t("Personne n’a encore accepté d’être reconnu. Les autres comptent quand même dans tous les totaux.", "Nobody has agreed to be recognised yet. Everybody else still counts in all the totals."))]
          : visitors.length > FIRST_ROWS && !isWhole
            ? [
                button("text-button", total > visitors.length ? t(`Voir les ${visitors.length} premiers sur ${formatNumber(total)}`, `Show the first ${visitors.length} of ${formatNumber(total)}`) : t(`Voir les ${visitors.length}`, `Show all ${visitors.length}`), () => {
                  isWhole = true
                  void load()
                }),
              ]
            : []),
      )
    } catch (error) {
      if (error instanceof Closed) onClosed()
    }
  }

  const open = async (id: number) => {
    try {
      const visitor = await get<KnownVisitor & { stays: Stay[] }>(`visitor?id=${id}`)
      const visits: Stay[][] = []
      for (const stay of [...visitor.stays].reverse()) {
        const last = visits.at(-1)?.at(-1)
        if (last && stay.started - (last.started + last.seconds * 1000) < NEW_VISIT) visits.at(-1)!.push(stay)
        else visits.push([stay])
      }
      const heading = el("h2", "", light(visitor), nameFor(visitor), button("text-button", t("Fermer", "Close"), () => dialog.close()))
      const facts = el("p", "quiet", t(`${count(visitor.visits, "visite", "visit")}, ${span(visitor.seconds)} en tout, depuis le ${moment(visitor.first)}.`, `${count(visitor.visits, "visite", "visit")}, ${span(visitor.seconds)} in all, since ${moment(visitor.first)}.`))
      const past = el("div", "past")
      for (const stays of visits.reverse()) {
        const route = el("ol", "route")
        for (const { place, seconds, stage, finds } of stays) {
          const total = stageCount(place)
          route.append(el("li", "", el("b", "", titleOf(place)), el("span", "", span(seconds)), total && stage ? el("small", "", `${stageName(place, stage)} (${stage}/${total})`) : null, ...finds.map((find) => el("code", "", findName(find)))))
        }
        past.append(el("section", "", el("h3", "", moment(stays[0].started)), route))
      }
      dialog.replaceChildren(heading, facts, visitor.favorites.length ? el("p", "", favorites(visitor.favorites)) : "", past)
      if (!dialog.isConnected) document.body.append(dialog)
      if (!dialog.open) dialog.showModal()
    } catch (error) {
      if (error instanceof Closed) onClosed()
    }
  }
  return { root: el("div", "", el("div", "controls", sorts), table, more), refresh: () => void load(), open: (id) => void open(id) }
}
