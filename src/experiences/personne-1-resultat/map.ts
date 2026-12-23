import { formatNumber, t } from "../../shared/i18n.ts"
import { type Name, type PlaceId, TITLES } from "./places.ts"

interface Known {
  ids: readonly PlaceId[]
  namesOf(id: PlaceId): readonly Name[]
  lit: Record<PlaceId, ReadonlySet<string>>
  /** Doors to go through to get there, from the room. */
  wayTo(id: PlaceId): string[] | null
  write(element: HTMLElement, text: string): void
  visit(way: string[]): void
}

/** The places that exist so far, one inside the other. Those that nobody has opened yet are not on it. */
export function showMap({ ids, namesOf, lit, wayTo, write, visit }: Known): void {
  const dialog = document.createElement("dialog")
  dialog.className = "notice map"
  dialog.ariaLabel = t("Plan", "Map")
  const heading = document.createElement("h2")
  write(heading, t("Ce qui existe", "What exists"))
  const list = document.createElement("ul")
  let known = 0
  let closed = 0
  // A place is written right after the one it is in.
  const ways = ids.flatMap((id) => {
    const way = wayTo(id)
    return way ? [{ id, way }] : []
  }).sort((a, b) => a.way.join("/").localeCompare(b.way.join("/")))
  for (const { id, way } of ways) {
    const names = namesOf(id).filter(({ key, isSecret }) => key !== "somebody" && (!isSecret || lit[id].has(key)))
    const found = names.filter(({ key }) => lit[id].has(key))
    const outer = ways.find((other) => other.way.join("/") === way.slice(0, -1).join("/"))
    const isKnown = !way.length || Boolean(outer && lit[outer.id].has(way.at(-1)!))
    known += found.length
    if (!isKnown) {
      closed++
      continue
    }
    const row = document.createElement("li")
    row.style.setProperty("--level", String(way.length))
    const button = document.createElement("button")
    button.type = "button"
    write(button, TITLES[id])
    button.ariaLabel = t(`Aller : ${TITLES[id]}`, `Go: ${TITLES[id]}`)
    button.addEventListener("click", () => {
      dialog.close()
      visit(way)
    })
    const count = document.createElement("span")
    write(count, t(`${found.length} sur ${names.length}`, `${found.length} of ${names.length}`))
    const words = document.createElement("p")
    write(words, found.map(({ guess }) => guess).join(", "))
    row.append(button, count, words)
    list.append(row)
  }
  const line = document.createElement("p")
  write(line, t(`${formatNumber(known)} choses, à partir de rien.`, `${formatNumber(known)} things, out of nothing.`) + (closed ? t("\nIl reste des portes fermées.", "\nSome doors are still closed.") : ""))
  const close = document.createElement("button")
  close.type = "button"
  close.className = "button is-quiet"
  write(close, t("Fermer", "Close"))
  close.addEventListener("click", () => dialog.close())
  dialog.append(heading, line, list, close)
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close())
  dialog.addEventListener("close", () => dialog.remove())
  document.body.append(dialog)
  dialog.showModal()
}
