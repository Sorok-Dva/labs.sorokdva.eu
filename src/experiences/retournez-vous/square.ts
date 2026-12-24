import { ball, balloon, bandstand, bicycle, bin, busStop, car, chair, church, cinema, cloud, footprints, fountain, hills, house, lamp, man, moon, passer, pebble, phoneBox, pigeon, pump, signpost, statue, sun, table, TINT, townHall, tree, wall } from "./drawings.ts"
import { TAU } from "../../shared/math.ts"
import { facts } from "./facts.ts"
import type { Place } from "./gaze.ts"
import { arc, type Drawing, Pen } from "./pen.ts"
import { snowOn } from "./snow.ts"

type Both = [fr: string, en: string]

/** All there is of a thing nobody is looking at: a word, a place, and how to draw it again if somebody turns around. */
export interface Thing {
  id: string
  word: Both
  /** What the page wrote down for itself. */
  note?: Both
  /** Clockwise from the fountain, in degrees. */
  at: number
  /** From the stool, in metres. */
  far: number
  /** From its foot to its top, in metres, when it is much more than a house. */
  tall?: number
  /** Height of its origin. The sky hangs on sticks. */
  up?: number
  /** Half of its width, in metres. */
  half: number
  /** Where its word stands for whoever is sitting, in degrees above the horizon. */
  rise: number
  draw(pen: Pen): void
}

/** Forty-two things around a stool. */
export const SQUARE: readonly Thing[] = [
  // In front
  { id: "church", word: ["église", "church"], note: ["l’heure est fausse", "the clock is wrong"], at: 0, far: 30, tall: 17.5, half: 5.2, rise: 13, draw: church },
  { id: "fountain", word: ["fontaine", "fountain"], note: ["toujours la même eau", "always the same water"], at: 1, far: 8.5, half: 2.2, rise: -2, draw: fountain },
  { id: "pigeon", word: ["pigeon", "pigeon"], at: -15, far: 5.6, half: 0.3, rise: -15.5, draw: (pen) => pigeon(pen, false) },
  { id: "pigeon-2", word: ["pigeon", "pigeon"], note: ["le même", "the same one"], at: 14, far: 5.9, half: 0.3, rise: -17, draw: (pen) => pigeon(pen, true) },
  { id: "cloud", word: ["nuage", "cloud"], note: ["n’importe lequel", "any will do"], at: 20, far: 42, up: 15.5, half: 4.5, rise: 21, draw: (pen) => cloud(pen, 8.4) },
  { id: "house", word: ["maison", "house"], note: ["façade seulement", "front only"], at: 27, far: 21, half: 3.8, rise: 7, draw: (pen) => house(pen, { width: 7, height: 5.6, roof: 2.4, wall: TINT.rose, tiles: TINT.brick, floors: 2, bays: 3, shutters: TINT.green }) },
  { id: "tree", word: ["platane", "plane tree"], at: 34, far: 12, half: 2.4, rise: -4, draw: (pen) => tree(pen, 7, 2.3) },
  // On the right
  { id: "town-hall", word: ["mairie", "town hall"], note: ["drapeau : pas de vent prévu", "flag: no wind planned"], at: 55, far: 23, half: 5.6, rise: 11, draw: townHall },
  { id: "statue", word: ["statue", "statue"], note: ["de quelqu’un", "of somebody"], at: 43, far: 10.5, half: 1.3, rise: 1, draw: statue },
  { id: "ball", word: ["ballon", "ball"], note: ["l’enfant : plus tard", "the child: later"], at: 60, far: 5.6, half: 0.25, rise: -14, draw: ball },
  { id: "sun", word: ["soleil", "sun"], note: ["ne pas regarder", "do not look at it"], at: 80, far: 44, up: 13.5, half: 3.6, rise: 18, draw: sun },
  { id: "hills", word: ["collines", "hills"], note: ["loin : ne pas détailler", "far away: skip the details"], at: 84, far: 46, half: 15, rise: 5, draw: (pen) => hills(pen, 30, 5) },
  { id: "car", word: ["voiture", "car"], note: ["pas de moteur", "no engine"], at: 80, far: 11, half: 2, rise: -4, draw: car },
  { id: "lamp", word: ["réverbère", "street lamp"], note: ["allumé en plein jour", "on in broad daylight"], at: 95, far: 9, half: 0.6, rise: 13, draw: lamp },
  { id: "school", word: ["école", "school"], note: ["c’est dimanche", "it is Sunday"], at: 109, far: 22, half: 5, rise: 6, draw: (pen) => house(pen, { width: 9.4, height: 4.6, roof: 2, wall: TINT.cream, tiles: TINT.brick, floors: 1, bays: 5, door: TINT.blue }) },
  { id: "tree-2", word: ["platane", "plane tree"], note: ["copie du premier", "copy of the first"], at: 117, far: 13, half: 2.6, rise: -4, draw: (pen) => tree(pen, 7.6, 2.5) },
  { id: "bin", word: ["poubelle", "litter bin"], note: ["vide, évidemment", "empty, of course"], at: 107, far: 5.4, half: 0.35, rise: -12, draw: bin },
  { id: "cinema", word: ["cinéma", "cinema"], note: ["toujours le même film", "always the same film"], at: 141, far: 22, half: 5.1, rise: 9, draw: cinema },
  { id: "bus-stop", word: ["arrêt de bus", "bus stop"], note: ["aucun bus", "no bus"], at: 131, far: 10.5, half: 2.1, rise: -3, draw: busStop },
  // Behind
  { id: "cloud-2", word: ["nuage", "cloud"], note: ["de réserve", "spare"], at: 153, far: 42, up: 15.5, half: 5, rise: 21, draw: (pen) => cloud(pen, 10) },
  { id: "house-2", word: ["maison", "house"], note: ["personne dedans", "nobody inside"], at: 163, far: 21, half: 3, rise: 5, draw: (pen) => house(pen, { width: 5.4, height: 7.4, roof: 2.6, isGable: true, wall: TINT.stone, tiles: TINT.slate, floors: 3, bays: 3, shutters: TINT.blue }) },
  { id: "bakery", word: ["boulangerie", "bakery"], note: ["fermée le lundi", "closed on Mondays"], at: 184, far: 20, half: 4.4, rise: 10, draw: (pen) => house(pen, { width: 8.2, height: 6.2, roof: 2.2, wall: TINT.cream, tiles: TINT.brick, floors: 2, bays: 4, shutters: TINT.slate, sign: "BOULANGERIE", blind: TINT.red, door: facts.door?.tint }) },
  { id: "bicycle", word: ["vélo", "bicycle"], note: ["roues : rondes", "wheels: round"], at: 171, far: 7, half: 1.1, rise: -7, draw: bicycle },
  { id: "man", word: ["monsieur", "gentleman"], note: ["vous regarde quand vous ne le regardez pas", "looks at you when you are not looking"], at: 194, far: 7.5, half: 0.9, rise: -2, draw: man },
  { id: "pebble", word: ["caillou", "pebble"], note: ["rien dessous", "nothing under it"], at: 182, far: 5.2, half: 0.2, rise: -17, draw: pebble },
  { id: "tree-3", word: ["platane", "plane tree"], note: ["copie de la copie", "copy of the copy"], at: 207, far: 12, half: 2.3, rise: 4, draw: (pen) => tree(pen, 6.8, 2.2) },
  // On the left
  { id: "cafe", word: ["café", "café"], note: ["ouvert, sans personne", "open, without anybody"], at: 217, far: 21, half: 5, rise: -3, draw: (pen) => house(pen, { width: 9, height: 6.4, roof: 2.1, wall: TINT.rose, tiles: TINT.slate, floors: 2, bays: 4, shutters: TINT.cream, sign: "CAFÉ", blind: TINT.green }) },
  { id: "table", word: ["table", "table"], note: ["le café est froid", "the coffee is cold"], at: 219, far: 5, half: 0.5, rise: -10, draw: table },
  { id: "chair", word: ["chaise", "chair"], at: 231, far: 5.2, half: 0.35, rise: -15, draw: chair },
  { id: "moon", word: ["lune", "moon"], note: ["y est aussi quand personne ne regarde", "is also there when nobody looks"], at: 230, far: 44, up: 16.5, half: 1.4, rise: 21, draw: moon },
  { id: "pharmacy", word: ["pharmacie", "pharmacy"], note: ["de garde", "on call"], at: 243, far: 22, half: 3.6, rise: 10, draw: (pen) => house(pen, { width: 6.6, height: 6, roof: 2.4, isGable: true, wall: TINT.stone, tiles: TINT.brick, floors: 2, bays: 3, sign: "PHARMACIE", blind: TINT.green }) },
  { id: "pump", word: ["pompe", "water pump"], note: ["ne pas toucher", "do not touch"], at: 246, far: 6.5, half: 0.6, rise: -6, draw: pump },
  { id: "hills-2", word: ["collines", "hills"], note: ["les mêmes, retournées", "the same, flipped"], at: 264, far: 46, half: 16, rise: 5, draw: (pen) => hills(pen, 32, 4.4) },
  { id: "bandstand", word: ["kiosque", "bandstand"], note: ["musique en option", "music optional"], at: 268, far: 13, half: 3.2, rise: -3, draw: bandstand },
  { id: "balloon", word: ["montgolfière", "hot-air balloon"], note: ["immobile, qui vérifiera ?", "does not move, who will check?"], at: 281, far: 42, up: 14, half: 2, rise: 19, draw: balloon },
  { id: "library", word: ["bibliothèque", "library"], note: ["42 livres, dos seulement", "42 books, spines only"], at: 295, far: 23, half: 5.2, rise: 9, draw: (pen) => house(pen, { width: 9.6, height: 6.8, roof: 1.8, wall: TINT.stone, tiles: TINT.slate, floors: 2, bays: 5, door: TINT.red }) },
  { id: "tree-4", word: ["platane", "plane tree"], note: ["encore un", "one more"], at: 290, far: 12, half: 2.6, rise: -6, draw: (pen) => tree(pen, 7.4, 2.5) },
  { id: "phone", word: ["cabine", "phone box"], note: ["ne mène nulle part", "leads nowhere"], at: 306, far: 8.5, half: 0.7, rise: 0, draw: phoneBox },
  { id: "wall", word: ["mur", "wall"], note: ["à finir", "to be finished"], at: 317, far: 20, half: 4.2, rise: 6, draw: wall },
  { id: "signpost", word: ["panneau", "signpost"], note: ["trouver quelque chose à écrire", "find something to write on it"], at: 325, far: 7, half: 1.1, rise: -5, draw: signpost },
  { id: "house-3", word: ["maison", "house"], note: ["façade seulement, bis", "front only, again"], at: 336, far: 21, half: 3.4, rise: 11, draw: (pen) => house(pen, { width: 6.2, height: 5.2, roof: 2.6, wall: TINT.cream, tiles: TINT.brick, floors: 2, bays: 3, shutters: TINT.red }) },
  { id: "tree-5", word: ["platane", "plane tree"], note: ["le premier, en fait", "the first one, actually"], at: 341, far: 13.5, half: 2.5, rise: -9, draw: (pen) => tree(pen, 7.2, 2.4) },
]

/** Who comes and goes. They are not counted among the things. */
export const GUESTS: readonly Thing[] = [{ id: "passer", word: ["quelqu’un", "somebody"], at: -13, far: 4.3, half: 0.5, rise: 0, draw: passer }]

/** What is noted about a thing right now: whatever has been said about it comes first. */
export const noteOf = ({ id, note }: Thing): Both | undefined => (id === "bakery" && facts.door ? [`porte : ${facts.door.name[0]}`, `door: ${facts.door.name[1]}`] : note)

export const indexOf = (id: string): number => PLACES.findIndex((_, index) => thingAt(index)?.id === id)

/** The ground is cut like a cake. Nobody has written a word on it. */
export const SLICES = 12

/** Everything that can be drawn: first the things, then the ground between them, then those who come and go. */
export const PLACES: readonly Place[] = [
  ...SQUARE.map(({ at, half, far }) => ({ at, spread: (Math.atan(half / far) / TAU) * 360 })),
  ...Array.from({ length: SLICES }, (_, i) => ({ at: (i * 360) / SLICES, spread: 180 / SLICES })),
  ...GUESTS.map(({ at, half, far }) => ({ at, spread: (Math.atan(half / far) / TAU) * 360, isAway: () => !facts.hasPasser })),
]

/** What stands at a given place of the list. The ground has no name. */
export const thingAt = (index: number): Thing | undefined => SQUARE[index] ?? GUESTS[index - SQUARE.length - SLICES]

/** The same hand draws the same thing each time: nobody will notice that it had been thrown away. */
export function draw(index: number): Drawing {
  const thing = thingAt(index)
  if (!thing) return facts.hasSnow ? drawSnow(index) : drawGround(index)
  const pen = new Pen(4200 + index * 97, thing.far)
  thing.draw(pen)
  const drawing = pen.finish()
  if (!facts.hasSnow || thing.up || thing.id === "passer") return drawing
  // Hills and grass: nothing is left of their colour.
  return snowOn(thing.id.startsWith("hills") ? { ...drawing, washes: [] } : drawing, 700 + index, thing.far / 1000)
}

/** The same ground the morning after: no more paving stones, a few hollows, and somebody's footprints. */
function drawSnow(index: number): Drawing {
  const slice = index - SQUARE.length
  const all: Drawing = { strokes: [], washes: [], backs: [] }
  for (const [ring, far] of [2.6, 4.4, 7.4, 12].entries()) {
    const pen = new Pen(9400 + index * 31 + ring, far * 1.6)
    for (let i = 0; i < 2; i++) {
      const from = pen.between(-0.5, 0.2) / SLICES
      const reach = far * pen.between(0.85, 1.2)
      pen.curve(arc(0, 0, reach, reach * pen.between(0.97, 1.03), 0.25 + from, 0.25 + from + pen.between(0.02, 0.045)), { weight: 0.7, color: "#b4bdd2" })
    }
    all.strokes.push(...pen.finish().strokes.filter(({ isPencil }) => !isPencil))
  }
  // From the left to the bakery, round the stool. Each slice only knows its own part.
  const step = TAU / SLICES
  if (slice >= 6 && slice <= 10) {
    const pen = new Pen(9700 + slice, 7)
    const reach = (at: number): number => 3.1 + Math.sin((slice + at) * 1.3) * 0.7
    footprints(pen, [Math.sin(-step / 2) * reach(0), Math.cos(step / 2) * reach(0)], [Math.sin(step / 2) * reach(1), Math.cos(step / 2) * reach(1)])
    all.strokes.push(...pen.finish().strokes.filter(({ isPencil }) => !isPencil))
  }
  return all
}

/** Paving stones, a few of them, seen from above. The slice points upwards. */
function drawGround(index: number): Drawing {
  const all: Drawing = { strokes: [], washes: [], backs: [] }
  for (const [ring, far] of [2.2, 3, 4.1, 5.6, 7.6, 10.4, 14.2].entries()) {
    const pen = new Pen(9000 + index * 31 + ring, far * 1.6)
    for (let i = 0; i < 4; i++) {
      const from = pen.between(-0.5, 0.42) / SLICES
      const reach = far * pen.between(0.92, 1.1)
      const to = from + pen.between(0.012, 0.03)
      pen.curve(arc(0, 0, reach, reach, 0.25 + from, 0.25 + to), { weight: 0.7, color: "#a3a5ae" })
      if (pen.random() < 0.6) {
        const angle = (0.25 + to) * TAU
        pen.line(Math.cos(angle) * reach, Math.sin(angle) * reach, Math.cos(angle) * reach * 1.09, Math.sin(angle) * reach * 1.09, { weight: 0.6, color: "#a3a5ae" })
      }
    }
    all.strokes.push(...pen.finish().strokes.filter(({ isPencil }) => !isPencil))
  }
  return all
}
