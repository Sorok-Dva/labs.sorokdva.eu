import type { Attendance, Place } from "./census.ts"
import { formatDay, formatNumber, t } from "./i18n.ts"

/** Everybody in the cabinet, as one sentence for its front page. */
export function describeCrowd({ here }: Attendance, isPresent: boolean): string {
  const total = Object.values(here).reduce((sum, count) => sum + count, 0)
  const outside = here.cabinet ?? 0
  const inside = total - outside
  if (!total) return ""
  if (total === 1) {
    if (isPresent) return t("Il n’y a que vous en ce moment.", "You are the only one here right now.")
    return inside ? t("1 personne en ce moment, dans un tiroir.", "1 person right now, inside a drawer.") : t("1 personne en ce moment, devant le cabinet.", "1 person right now, in front of the cabinet.")
  }
  const people = t(`${formatNumber(total)} personnes en ce moment`, `${formatNumber(total)} people right now`)
  if (!inside) return t(`${people}, toutes devant le cabinet.`, `${people}, all in front of the cabinet.`)
  if (!outside) return t(`${people}, toutes dans les tiroirs.`, `${people}, all inside the drawers.`)
  return t(
    `${people} : ${formatNumber(outside)} devant le cabinet, ${formatNumber(inside)} dans les tiroirs.`,
    `${people}: ${formatNumber(outside)} in front of the cabinet, ${formatNumber(inside)} inside the drawers.`,
  )
}

export function describeTotal({ visitors, since }: Attendance): string {
  if (!visitors) return ""
  const day = formatDay(since)
  return t(`${formatNumber(visitors)} visiteur${visitors > 1 ? "s" : ""} depuis l’ouverture, le ${day}.`, `${formatNumber(visitors)} visitor${visitors === 1 ? "" : "s"} since the opening, on ${day}.`)
}

/** What is left of the times when enough people were there at once. */
export function describeKeepsake({ gathered }: Attendance, wasThere: boolean): string {
  if (!gathered) return ""
  const day = formatDay(gathered.first)
  return [
    t(`42 étoiles de plus dans ce ciel depuis le ${day}.`, `42 more stars in this sky since ${day}.`),
    gathered.times > 1 ? t(`On les a rallumées ${formatNumber(gathered.times)} fois.`, `They have been relit ${formatNumber(gathered.times)} times.`) : "",
    wasThere ? t("L’une d’elles est la vôtre.", "One of them is yours.") : "",
  ].filter(Boolean).join(" ")
}

/** The other people in the same place. Empty when there is nobody else. */
export function describeCompany({ here }: Attendance, where: Place, isPresent: boolean): string {
  const others = (here[where] ?? 0) - Number(isPresent)
  if (others <= 0) return ""
  return t(`${formatNumber(others)} autre${others > 1 ? "s" : ""} personne${others > 1 ? "s" : ""} ici`, `${formatNumber(others)} other${others > 1 ? "s" : ""} here`)
}
