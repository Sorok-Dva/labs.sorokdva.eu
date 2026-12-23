import { smoothstep } from "../../../shared/math.ts"
import { Track } from "../world/track.ts"
import { CHAPTERS, type Reel, startOf } from "./reel.ts"

/** The way back: from the whole Earth to the street the journey left from. Seconds, then the order of magnitude of the height, in metres. */
const DESCENT = new Track(["at"], [[0, 7.22], [4.6, 6.98], [6.2, 6.2], [7.6, 5.2], [8.7, 4.2], [9.6, 3.1], [10.5, 2.1], [11.3, 1.1], [12.3, -0.4], [13.2, -1.35], [15.6, -1.62]])
/** The same without falling, for those who asked for less motion: still pictures, with a little night in between. The last one is the page itself. */
const STILLS = [[0, 7.05], [4.9, 2.6], [10.1, -1.62], [15.4, -1.62]] as const

export interface Homecoming {
  /** Metres between the eye and home, as in the journey. */
  distance: number
  /** Share of the towns that have their lights on. */
  lit: number
  /** Light of the page. */
  light: number
  /** From the device in the street, 0, to its page all over the screen of whoever is watching, 1. */
  dive: number
  /** Less than one between two still pictures. */
  sight: number
}

const CITIES = CHAPTERS.find(({ id }) => id === "cities")!.seconds
/** Where the device already lies. */
const HOME = 10 ** -1.62

/** The last two chapters go through the scenery of the journey, the other way. */
export function homecoming(reel: Reel, isQuiet: boolean): Homecoming {
  const seconds = Math.max(0, reel.at - startOf("cities"))
  const at = isQuiet ? STILLS.findLast(([from]) => seconds >= from)![1] : DESCENT.read(seconds).at
  return {
    distance: reel.isOver ? HOME : 10 ** at,
    lit: smoothstep(0.4, CITIES - 0.5, seconds),
    light: smoothstep(12.7, 13.9, seconds),
    dive: isQuiet ? Number(seconds >= STILLS[3][0]) : smoothstep(14.1, 17.3, seconds),
    sight: isQuiet ? Math.min(...STILLS.slice(1).map(([cut]) => smoothstep(0, 0.5, Math.abs(seconds - cut)))) : 1,
  }
}
