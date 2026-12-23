import type * as THREE from "three"
import { t } from "../../shared/i18n.ts"
import type { Deck } from "./deck.ts"
import type { Vec, World } from "./kit.ts"

export type PlaceId = "room" | "bulb" | "sea" | "allods" | "haven" | "sisyphus" | "stage" | "guitar" | "screen" | "roofs" | "cosmos" | "bed" | "white" | "desert" | "head"

/** A way into another place, through a thing. */
export interface Door {
  to: PlaceId
  /**
   * glass: the inside of something transparent, around the thing itself.
   * picture: a flat image of the other place. Nothing is cut: one walks into the image.
   * dark: an opening too dark, or too bright, to see through.
   */
  kind: "glass" | "picture" | "dark"
  /** Width and height of the picture. */
  size?: [number, number]
  /** Where to aim at, in the space of the thing. */
  at?: Vec
  /** Which way it faces, in the space of the thing. */
  away?: Vec
  /** The key of what has to be found first, in the same place. */
  needs?: string
  /** Last distance before going through something dark. */
  near?: number
}

export interface Name {
  key: string
  /** Every name it answers to. */
  words: readonly string[]
  /** The word written on it once it has been named. */
  guess: string
  /** Something the author left there: written in the blue of Vega. */
  isMemory: boolean
  /** Too vague to be felt in the dark: only found by searching for it. */
  isVague: boolean
  /** Never hinted at, neither by the dust nor on the map. */
  isSecret: boolean
  door?: Door
  /** Somewhere else on the web, for whoever finds it. */
  link?: { href: string; label: string }
  /** Already there when one comes in, without being named. */
  isGiven: boolean
  /** Can be unfolded and read. */
  isLetter: boolean
  tell(word: string): string
}

/** What a place may know of the rest of the world. */
export interface Context {
  /** The image of another place, for its door. */
  pictureOf(id: PlaceId): THREE.Texture
  /** The room, all around the bulb. */
  beyond: THREE.CubeTexture
  isLit(id: PlaceId, key: string): boolean
  /** What is being searched for. */
  typed(): string
  /** Where songs are played. */
  deck: Deck
  /** Goes to one of the spots of the place, or back to where one sees all of it. */
  stand(spot: string | null, isCut?: boolean): void
  /** Which spot of this place somebody is standing in. */
  standing(id: PlaceId): string | null
  say(text: string): void
  /** Draws something once where nobody sees it, so that it does not stutter the day it shows up. */
  rehearse(object: THREE.Object3D): void
  /** Takes the whole screen for a show, or gives it back. */
  fillScreen(isFull: boolean): void
}

export interface PlaceModule {
  names: readonly Name[]
  /** Said when one comes in. */
  line: string
  /** Heavy files, only fetched for those who go there. */
  load?(): Promise<unknown>
  build(context: Context): World
}

type Tell = string | ((word: string) => string)
interface Traits {
  door?: Door
  isMemory?: boolean
  isVague?: boolean
  isSecret?: boolean
  link?: Name["link"]
  isLetter?: boolean
  isGiven?: boolean
}

/** Declares something that can be named. Words are separated by commas and the first one is the one to guess. */
export function name(key: string, words: string, tell: Tell, { door, isMemory = false, isVague = false, isSecret = false, isLetter = false, isGiven = false, link }: Traits = {}): Name {
  const list = words.split(",")
  return { key, words: list, guess: list[0], isMemory, isVague, isSecret, isLetter, isGiven, door, link, tell: typeof tell === "string" ? () => tell : tell }
}

export const PLACES: Record<PlaceId, () => Promise<{ place: PlaceModule }>> = {
  room: () => import("./places/room.ts"),
  bulb: () => import("./places/bulb.ts"),
  sea: () => import("./places/sea.ts"),
  allods: () => import("./places/allods.ts"),
  haven: () => import("./places/haven.ts"),
  sisyphus: () => import("./places/sisyphus.ts"),
  stage: () => import("./places/stage.ts"),
  guitar: () => import("./places/guitar.ts"),
  screen: () => import("./places/screen.ts"),
  roofs: () => import("./places/roofs.ts"),
  cosmos: () => import("./places/cosmos.ts"),
  bed: () => import("./places/bed.ts"),
  white: () => import("./places/white.ts"),
  desert: () => import("./places/desert.ts"),
  head: () => import("./places/head.ts"),
}

export const TITLES: Record<PlaceId, string> = {
  room: t("la pièce", "the room"),
  bulb: t("la lampe", "the lamp"),
  sea: t("le tableau", "the painting"),
  allods: t("l’île", "the island"),
  haven: t("l’allod d’Ehdia", "Ehdia’s allod"),
  sisyphus: t("la montagne", "the mountain"),
  stage: t("le casque", "the headphones"),
  guitar: t("la guitare", "the guitar"),
  screen: t("l’écran", "the screen"),
  roofs: t("la fenêtre", "the window"),
  cosmos: t("le télescope", "the telescope"),
  bed: t("sous le lit", "under the bed"),
  white: t("la valise", "the suitcase"),
  desert: t("le désert", "the desert"),
  head: t("le miroir", "the mirror"),
}
