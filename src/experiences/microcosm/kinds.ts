import { t } from "../../shared/i18n.ts"
import { ancestorGenome, type Genome } from "./genome.ts"
import { HUNTER_DIET } from "./world.ts"

/**
 * The bestiary is a table with 42 places: six ways of life, seven shapes.
 * Species are endless and named at random, but each one belongs to exactly one of these kinds.
 */

export interface WayOfLife {
  id: string
  /** Name of the whole row. */
  name: string
  /** What the creature does, once known. */
  habit: string
  /** What to try to meet it, checked by tools/measure_species.ts. */
  clue: string
  hunts: boolean
  /** Hue of the typical specimen. */
  hue: number
}

export interface Shape {
  id: string
  name: string
  /** What the shape gives and what it costs. */
  trade: string
  clue: string
  typical: Partial<Genome>
  /** How far the genome goes in this direction, from 0 to 1. Negative when it does not. */
  measure(genome: Genome): number
}

export interface Kind {
  id: string
  way: WayOfLife
  shape: Shape
  name: string
  /** Share of the simulated drops in which the kind settles. */
  frequency: number
}

const LIGHT_HUE = 0.35
const SHADE_HUE = 0.6

const inLight = t("Gardez la lumière immobile, loin des bords.", "Keep the light still, away from the edges.")
const atDusk = t("Changez souvent la lumière de place.", "Move the light to a new place often.")
const inShade = t("Laissez la lumière dans un coin.", "Leave the light in a corner.")

export const WAYS: readonly WayOfLife[] = [
  {
    id: "light",
    name: t("Brouteuse de lumière", "Grazer of the light"),
    habit: t("Elle broute les algues dorées qui poussent sous votre lumière.", "It grazes on the golden algae that grow under your light."),
    clue: inLight,
    hunts: false,
    hue: 0.2,
  },
  {
    id: "dusk",
    name: t("Brouteuse du crépuscule", "Grazer of the dusk"),
    habit: t("Elle picore l’or et le bleu, sans exceller dans aucun des deux.", "It nibbles at both the gold and the blue, and is good at neither."),
    clue: atDusk,
    hunts: false,
    hue: 0.48,
  },
  {
    id: "shade",
    name: t("Brouteuse d’ombre", "Grazer of the shade"),
    habit: t("Elle broute le plancton bleu, là où votre lumière ne va pas.", "It grazes on the blue plankton, where your light does not go."),
    clue: inShade,
    hunts: false,
    hue: 0.85,
  },
  {
    id: "light-hunter",
    name: t("Chasseuse de lumière", "Hunter of the light"),
    habit: t("Elle grignote des algues dorées en attendant mieux : ses voisines.", "It snacks on golden algae while waiting for something better: its neighbours."),
    clue: inLight,
    hunts: true,
    hue: 0.08,
  },
  {
    id: "dusk-hunter",
    name: t("Chasseuse du crépuscule", "Hunter of the dusk"),
    habit: t("Elle chasse entre l’or et le bleu, et mord des deux côtés.", "It hunts between the gold and the blue, and bites on both sides."),
    clue: atDusk,
    hunts: true,
    hue: 0.48,
  },
  {
    id: "shade-hunter",
    name: t("Chasseuse d’ombre", "Hunter of the shade"),
    habit: t("Elle attend dans le noir que quelqu’un s’éloigne de la lumière.", "It waits in the dark for someone to stray from the light."),
    clue: inShade,
    hunts: true,
    hue: 0.92,
  },
]

/** Distance past a threshold, as a share of the room left after it. */
const beyond = (value: number, threshold: number) => (value - threshold) / (1 - threshold)

const TINY = 0.12

export const SHAPES: readonly Shape[] = [
  {
    id: "plain",
    name: t("Ordinaire", "Plain"),
    trade: t("Rien ne dépasse, et elle ne paie pour aucun excès.", "Nothing stands out, and it pays for no excess."),
    clue: t("Elle ressemble à tout le monde.", "It looks like everybody else."),
    typical: {},
    measure: () => 0,
  },
  {
    id: "tiny",
    name: t("Minuscule", "Tiny"),
    trade: t("Elle vit de presque rien, mais presque n’importe qui peut l’avaler.", "It lives on almost nothing, but almost anyone can swallow it."),
    clue: t("Elle est toute petite.", "It is very small."),
    typical: { size: 0.02 },
    // Being tiny is so common that any other excess is worth more to tell a creature apart.
    measure: ({ size }) => ((TINY - size) / TINY) * 0.35,
  },
  {
    id: "fast",
    name: t("Rapide", "Fast"),
    trade: t("Elle file devant tout le monde et le paie en énergie.", "It darts ahead of everyone and pays for it in energy."),
    clue: t("Elle ne tient pas en place.", "It cannot stay put."),
    typical: { speed: 0.95 },
    measure: ({ speed }) => beyond(speed, 0.62),
  },
  {
    id: "seer",
    name: t("Grands yeux", "Wide-eyed"),
    trade: t("Elle repère de loin les repas et les ennuis.", "It spots meals and trouble from far away."),
    clue: t("Elle voit tout venir.", "It sees everything coming."),
    typical: { sense: 0.97 },
    measure: ({ sense }) => beyond(sense, 0.6),
  },
  {
    id: "tail",
    name: t("Longue queue", "Long-tailed"),
    trade: t("Sa queue la fait tourner plus court que les autres.", "Its tail lets it turn more sharply than the others."),
    clue: t("Elle n’en finit pas.", "It goes on and on."),
    typical: { tail: 0.97 },
    measure: ({ tail }) => beyond(tail, 0.58),
  },
  {
    id: "spiny",
    name: t("Épineuse", "Spiny"),
    trade: t("Ses piquants découragent les bouches, mais la ralentissent.", "Its spikes put mouths off, but slow it down."),
    clue: t("Elle pique.", "It stings."),
    typical: { armor: 0.85 },
    measure: ({ armor }) => beyond(armor, 0.36) * 1.5,
  },
  {
    id: "giant",
    name: t("Géante", "Giant"),
    trade: t("Peu de bouches sont assez grandes pour elle, mais il faut nourrir tout ça.", "Few mouths are big enough for it, but all of that has to be fed."),
    clue: t("Elle prend de la place.", "It takes up room."),
    typical: { size: 0.95 },
    measure: ({ size }) => beyond(size, 0.55) * 1.5,
  },
]

const NAMES: string[][] = [
  [
    t("Lampette", "Glowlet"),
    t("Poussière d’or", "Gold dust"),
    t("Étincelle", "Spark"),
    t("Guette-soleil", "Sun watcher"),
    t("Comète", "Comet"),
    t("Châtaigne", "Chestnut"),
    t("Lanterne", "Lantern"),
  ],
  [
    t("Passe-partout", "Passkey"),
    t("Virgule", "Comma"),
    t("Filante", "Shooting star"),
    t("Curieuse", "Busybody"),
    t("Cerf-volant", "Kite"),
    t("Bogue", "Burr"),
    t("Bonbonne", "Demijohn"),
  ],
  [
    t("Veilleuse", "Night light"),
    t("Grain de nuit", "Speck of night"),
    t("Fuyarde", "Runaway"),
    t("Noctambule", "Night owl"),
    t("Traîne-minuit", "Midnight ribbon"),
    t("Oursin bleu", "Blue urchin"),
    t("Baleine de poche", "Pocket whale"),
  ],
  [
    t("Braise", "Ember"),
    t("Escarbille", "Cinder"),
    t("Flammèche", "Firebrand"),
    t("Œil ardent", "Burning eye"),
    t("Fouet d’or", "Golden whip"),
    t("Ronce rousse", "Red bramble"),
    t("Ogresse solaire", "Sun ogress"),
  ],
  [
    t("Maraudeuse", "Marauder"),
    t("Chipie", "Rascal"),
    t("Flibustière", "Buccaneer"),
    t("Vigie", "Lookout"),
    t("Lasso", "Lasso"),
    t("Herse", "Portcullis"),
    t("Goulue", "Glutton"),
  ],
  [
    t("Rôdeuse", "Prowler"),
    t("Morsure", "Nip"),
    t("Torpille", "Torpedo"),
    t("Chat noir", "Black cat"),
    t("Anguille", "Eel"),
    t("Chardon noir", "Black thistle"),
    t("Abysse", "Abyss"),
  ],
]

/** Percentage of the drops in which each kind settles within six minutes, out of 350 drops watched by tools/measure_species.ts. */
const FREQUENCIES: number[][] = [
  [99.4, 85.1, 51.4, 23.1, 25.1, 16, 22],
  [66.9, 82.6, 21.7, 10.9, 13.7, 5.4, 8.6],
  [93.4, 94, 64, 34.3, 36, 16.6, 13.7],
  [76.6, 20.6, 25.1, 5.1, 8, 11.1, 35.4],
  [53.1, 8.6, 14.9, 1.7, 2.9, 2.6, 12.3],
  [40.9, 26, 18.6, 3.4, 3.7, 2.9, 11.7],
]

/** Row after row, in the order of the table. */
export const KINDS: readonly Kind[] = WAYS.flatMap((way, row) =>
  SHAPES.map((shape, column) => ({ id: `${way.id}/${shape.id}`, way, shape, name: NAMES[row][column], frequency: FREQUENCIES[row][column] / 100 })),
)

export function kindOf(genome: Genome): Kind {
  const realm = genome.hue < LIGHT_HUE ? 0 : genome.hue <= SHADE_HUE ? 1 : 2
  const row = realm + (genome.diet > HUNTER_DIET ? 3 : 0)
  let column = 0
  let furthest = 0
  SHAPES.forEach((shape, i) => {
    const measure = shape.measure(genome)
    if (measure > furthest) {
      furthest = measure
      column = i
    }
  })
  return KINDS[row * SHAPES.length + column]
}

/** What the kind looks like when nobody has met it yet. */
export function typicalGenome({ way, shape }: Kind): Genome {
  return { ...ancestorGenome(), diet: way.hunts ? 0.6 : 0.05, hue: way.hue, ...shape.typical }
}

const ROUND_NUMBERS = [2, 3, 4, 5, 7, 10, 15, 20, 30, 40, 50, 75, 100, 200]

export function describeRarity({ frequency }: Kind): string {
  if (frequency > 0.8) return t("Très commune : elle s’installe dans presque toutes les gouttes.", "Very common: it settles in almost every drop.")
  const drops = 1 / frequency
  const one = ROUND_NUMBERS.reduce((best, number) => (Math.abs(number - drops) < Math.abs(best - drops) ? number : best))
  const word = frequency > 0.4 ? t("Commune", "Common") : frequency > 0.125 ? t("Peu commune", "Uncommon") : frequency > 0.04 ? t("Rare", "Rare") : t("Très rare", "Very rare")
  return t(`${word} : elle s’installe dans une goutte sur ${one} environ.`, `${word}: it settles in about one drop in ${one}.`)
}
