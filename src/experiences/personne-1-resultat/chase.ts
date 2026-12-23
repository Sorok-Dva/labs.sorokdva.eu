import { t } from "../../shared/i18n.ts"
import type { PlaceId, PlaceModule } from "./places.ts"

/** Places where they hide before they stop running. */
export const HIDEOUTS = 7

/** What is known about it, one hiding place after the other. `name` is what it has just gone behind. */
const CLUES: ((name: string) => string)[] = [
  () => t("Deux points viennent de filer sous la porte.\nIls sont quelque part, dans une des choses qui s’ouvrent.", "Two dots have just slipped away under the door.\nThey are somewhere, inside one of the things that open."),
  (name) => t(`Ce n’étaient pas des points.\nÇa vient de passer derrière « ${name} ».`, `Those were not dots.\nIt has just gone behind “${name}”.`),
  (name) => t(`Ça voit très bien dans le noir.\n« ${name} », et ça a déjà filé.`, `It sees very well in the dark.\n“${name}”, and it is already gone.`),
  (name) => t(`Ça laisse des poils partout.\nIl y en a jusque sur « ${name} ».`, `It leaves hair everywhere.\nEven on “${name}”.`),
  (name) => t(`Ça connaît déjà le chemin.\n« ${name} », sans hésiter.`, `It already knows the way.\n“${name}”, without a second thought.`),
  (name) => t(`Ça s’est retourné pour voir si vous suiviez.\nPuis « ${name} ».`, `It looked back to see if you were following.\nThen “${name}”.`),
  (name) => t(`Ça ne court presque plus.\n« ${name} », en marchant.`, `It is hardly running any more.\n“${name}”, at a walk.`),
]

/** Two dots run from place to place. In each one they hide behind something: naming it makes them leave. */
export class Chase {
  /** Behind what they were found, place by place. Null before they run away. */
  fled: Map<PlaceId, string> | null = null

  get count(): number {
    return this.fled?.size ?? 0
  }
  get isOver(): boolean {
    return this.count >= HIDEOUTS
  }
  get isOn(): boolean {
    return this.fled !== null && !this.isOver
  }

  start(): string {
    this.fled ??= new Map()
    return CLUES[0]("")
  }

  /** What they are hiding behind, or null when they are not here. Never something already lit. */
  hideoutIn(id: PlaceId, { names }: PlaceModule, lit: ReadonlySet<string>): string | null {
    if (!this.isOn || id === "room" || this.fled!.has(id)) return null
    // They stay where they are, whatever is named around them.
    const all = names.filter(({ isVague, isSecret }) => !isVague && !isSecret)
    const first = (id.length * 7) % Math.max(1, all.length)
    return [...all.slice(first), ...all.slice(0, first)].find(({ key }) => !lit.has(key))?.key ?? null
  }

  /** Their hiding place has been named. Returns what can be told about it. */
  flush(id: PlaceId, key: string, name: string): string {
    this.fled!.set(id, key)
    return this.isOver ? t("Ça ne court plus.\nÇa rentre à la maison.", "It is not running any more.\nIt is going home.") : CLUES[this.count](name)
  }
}
