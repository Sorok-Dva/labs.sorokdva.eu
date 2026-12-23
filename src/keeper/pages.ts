import { lang, t } from "../shared/i18n.ts"
import { type Stop, STOPS } from "../shared/keeper.ts"
import { SEALED, SEALED_END } from "./sealed.ts"
import { fingerprint, unseal } from "./seal.ts"
import type { Thing } from "./things.ts"

/** What was asked in each place, in the order of the list. */
export const ORDERS: Record<Stop, string> = {
  "personne-1-resultat": t("On m’a dit de chercher quelque chose.", "I was told to look for something."),
  "le-detour": t("On m’a dit d’aller en face.", "I was told to go across."),
  "ecran-moteur": t("On m’a dit de laisser allumé.", "I was told to leave it on."),
  "les-echasses": t("On m’a dit de rentrer à la maison.", "I was told to go home."),
  "bouchon-fantome": t("On m’a dit de suivre.", "I was told to follow."),
}

export interface Belonging {
  thing: Thing
  /** The drawer that sounds the same. */
  drawer: string
  name: string
  page: string
}

type InBothLanguages = Record<"fr" | "en", string>

/** Only opened for whoever has picked it up. */
export function belongingOf(stop: Stop): Belonging {
  const { thing, drawer, name, page } = JSON.parse(unseal(SEALED[stop], stop)) as { thing: Thing; drawer: string; name: InBothLanguages; page: InBothLanguages }
  return { thing, drawer, name: t(name.fr, name.en), page: t(page.fr, page.en) }
}

export const BOLTS = STOPS.length
const RIGHT = 698332075

/** Whether these drawers, in this order, are what the bolts are waiting for. */
export function opensBolts(drawers: readonly string[]): boolean {
  return drawers.length === BOLTS && fingerprint(drawers.join("/")) === RIGHT
}

export interface LastPage {
  page: string[]
  /** Said once the lamp has been taken. */
  taken: string
}

/** The last page of the notebook. The tune is what opens it, so nobody can read it before having played. */
export function readLastPage(tune: readonly string[]): LastPage {
  const { page, taken } = JSON.parse(unseal(SEALED_END, tune.join("/")))[lang] as LastPage
  return { page: page.map((line) => t(line, line)), taken: t(taken, taken) }
}
