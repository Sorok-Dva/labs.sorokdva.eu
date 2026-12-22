import { type Census, DEEDS, MIN_OTHERS, QUESTIONS } from "../shared/census.ts"
import { formatNumber, t } from "../shared/i18n.ts"
import { DEED_TEXTS, deedShare, DRAWER_NAMES, percent, visitorCount } from "../shared/standings.ts"
import { trail } from "../shared/trail.ts"

/** What the occupant of the drawer "Chut" says when nobody stares at it. Numbers only when they are real. */
export function whispers(census: Census | null): string[] {
  const lines: string[] = []
  if (!trail.noConvinced) lines.push(t("Chut. « Non » finit par céder. Il faut insister plus que la moyenne.", "Shh. “No” gives in eventually. You have to insist more than most."))
  const visitors = visitorCount(census)
  if (census && visitors >= MIN_OTHERS) {
    lines.push(t(`${formatNumber(visitors)} personnes sont passées. Je les ai comptées, je n’ai pas demandé leurs noms.`, `${formatNumber(visitors)} people came by. I counted them. I did not ask for names.`))
    const first = census.tallies["first-drawer"] ?? []
    const total = first.reduce((sum, count) => sum + count, 0)
    if (total >= MIN_OTHERS) {
      const best = first.indexOf(Math.max(...first))
      const name = DRAWER_NAMES[QUESTIONS["first-drawer"].options![best]]
      lines.push(t(`Ils commencent presque tous par « ${name} ». Enfin, ${percent(first[best] / total)}.`, `Nearly all of them start with “${name}”. Well, ${percent(first[best] / total)}.`))
    }
    for (const deed of DEEDS) {
      const share = deedShare(census, deed)
      if (share) lines.push(t(`${percent(share)} ${DEED_TEXTS[deed]}.`, `${percent(share)} ${DEED_TEXTS[deed]}.`))
    }
  } else {
    lines.push(t("J’ouvre à peine le registre. Vous êtes parmi les premiers.", "I have only just opened the register. You are among the first."))
  }
  lines.push(t("Tout est dans mon registre. Rouvrez le tiroir pour le lire.", "It is all in my register. Click the drawer again to read it."))
  return lines
}
