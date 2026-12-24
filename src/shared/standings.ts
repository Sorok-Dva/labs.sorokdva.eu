import { type Census, DEEDS, MIN_OTHERS, type Question, type QuestionId, QUESTIONS, type Standing } from "./census.ts"
import { compare } from "./community.ts"
import { formatDuration, formatNumber, t } from "./i18n.ts"

export function percent(share: number): string {
  if (share > 0 && share < 0.01) return t("moins de 1 %", "less than 1%")
  if (share < 1 && share > 0.99) return t("plus de 99 %", "more than 99%")
  const value = formatNumber(Math.round(share * 100))
  return t(`${value} %`, `${value}%`)
}

function capitalize(text: string): string {
  return text[0].toUpperCase() + text.slice(1)
}

type Phrase = (standing: Standing) => string

/** "The same as x%", then on which side the others are. */
function amountPhrase(side: "below" | "above", fr: string, en: string, alone?: string): Phrase {
  return (standing) => {
    const rest = standing[side]
    if (!standing.same) {
      if (!rest && alone) return capitalize(`${alone}.`)
      return rest
        ? t(`Personne n’a fait exactement pareil, et ${percent(rest)} des visiteurs ${fr}.`, `Nobody did quite the same, and ${percent(rest)} of visitors ${en}.`)
        : t("Personne n’a fait pareil.", "Nobody did the same.")
    }
    const same = t(`${percent(standing.same)} des visiteurs ont fait pareil`, `${percent(standing.same)} of visitors did the same`)
    if (!rest) return capitalize(alone ? `${same}, ${alone}.` : `${same}.`)
    return capitalize(t(`${same}, ${percent(rest)} ${fr}.`, `${same}, ${percent(rest)} ${en}.`))
  }
}

function samePhrase(fr: string, en: string): Phrase {
  return ({ same }) => (same ? capitalize(t(`${percent(same)} des visiteurs ${fr}.`, `${percent(same)} of visitors ${en}.`)) : t("Personne n’a fait pareil.", "Nobody did the same."))
}

const worse = amountPhrase("above", "se sont trompés davantage", "were further off", t("personne ne s’est trompé davantage", "nobody was further off"))

const PHRASES: Partial<Record<QuestionId, Phrase>> = {
  "first-drawer": samePhrase("ont commencé par le même tiroir", "started with the same drawer"),
  "extinct-species": amountPhrase("below", "en ont laissé mourir moins", "let fewer die"),
  "fish-convinced": amountPhrase("above", "ont eu besoin de plus de complices", "needed more accomplices"),
  stillness: amountPhrase("below", "sont revenus plus tôt", "came back sooner"),
  "eye-error": worse,
  "fractal-petals": samePhrase("ont eu le même nombre de pétales", "got the same number of petals"),
  "fractal-shape": samePhrase("ont tiré le même genre de trait", "drew the same kind of line"),
  "fractal-depth": amountPhrase("below", "se sont arrêtés plus haut", "stopped higher up"),
  "silent-letters": amountPhrase("below", "en ont fait tomber moins", "dropped fewer"),
  "detour-most": samePhrase("ont laissé le plus de place à la même chose", "left the most room to the same thing"),
  "detour-trampled": amountPhrase("above", "en ont piétiné davantage", "trampled more of them"),
  "dark-first": samePhrase("ont trouvé la même chose en premier", "found the same thing first"),
  "dark-depth": amountPhrase("below", "sont restés plus près de la pièce", "stayed closer to the room"),
  "screen-guess": samePhrase("avaient dit la même chose", "had said the same"),
  "ant-home": worse,
  "ant-overshoot": amountPhrase("below", "sont allés moins loin", "did not go as far"),
  "jam-slowest": amountPhrase("above", "ont moins ralenti", "slowed down less"),
  "no-cat": samePhrase("ont eu la même réponse du chat", "got the same answer from the cat"),
  "time-together": amountPhrase("below", "lui ont tenu compagnie moins longtemps", "kept it company for less time"),
  "turn-fastest": amountPhrase("above", "se sont retournés moins vite", "were slower to turn around"),
}

export function describe(question: QuestionId, standing: Standing | null): string | null {
  if (!standing) return null
  const phrase = PHRASES[question] ?? (question.startsWith("trial-") ? worse : null)
  return phrase ? phrase(standing) : null
}

/** Records an answer, then says how many people gave the same one. Null while the crowd is too small. */
export async function tell(question: QuestionId, value: number | string): Promise<string | null> {
  return describe(question, await compare(question, value))
}

export const DEED_TEXTS: Record<(typeof DEEDS)[number], string> = {
  "broke-knob": t("ont cassé la poignée de « Vrai »", "broke the knob of “Real”"),
  "upset-eyes": t("ont vexé l’occupant de « Chut »", "upset whoever lives in “Shh”"),
  "freed-marbles": t("ont fini par décoincer « Coincé »", "eventually unstuck “Stuck”"),
  "went-inside": t("sont entrés dans le cabinet du cabinet", "went inside the cabinet’s cabinet"),
  "convinced-no": t("ont fait céder « Non »", "made “No” give in"),
  "became-specimen": t("font partie de la collection", "are now part of the collection"),
}

export function visitorCount(census: Census | null): number {
  return census?.tallies.visit?.[0] ?? 0
}

/** Share of all visitors who did something, or null when there are too few of them. */
export function deedShare(census: Census | null, deed: (typeof DEEDS)[number]): number | null {
  const visitors = visitorCount(census)
  if (visitors < MIN_OTHERS) return null
  return Math.min(1, (census?.tallies[deed]?.[0] ?? 0) / visitors)
}

export const DRAWER_NAMES: Record<string, string> = {
  microcosm: "Microcosm",
  "drone-swarm": "Swarm Intel",
  "foret-procedurale": t("Forêt procédurale", "Procedural forest"),
  "illusions-visuelles": t("Illusions visuelles", "Visual illusions"),
  "fractales-vivantes": t("Fractales vivantes", "Living fractals"),
  "lettres-muettes": t("Lettres muettes", "Silent letters"),
  "le-detour": t("Le détour", "The detour"),
  "personne-1-resultat": t("Personne : 1 résultat", "Nobody: 1 result"),
  "ecran-moteur": t("Votre écran est un moteur", "Your screen is an engine"),
  "les-echasses": t("Les échasses", "The stilts"),
  "bouchon-fantome": t("Le bouchon fantôme", "The phantom jam"),
  "un-peu-plus-tot": t("Un peu plus tôt", "A little earlier"),
  "retournez-vous": t("Retournez-vous", "Turn around"),
  fake: t("Vrai", "Real"),
  eyes: t("Chut", "Shh"),
  slam: t("Non", "No"),
  about: "42",
  recursive: "Labs",
  stuck: t("Coincé", "Stuck"),
  random: t("Au hasard", "At random"),
  empty: t("Vide", "Empty"),
}

/** Names of the answers of a choice. */
const OPTIONS: Partial<Record<QuestionId, Record<string, string>>> = {
  "first-drawer": DRAWER_NAMES,
  "fractal-shape": { line: t("Une ligne droite", "A straight line"), loop: t("Une boucle", "A loop"), curve: t("Une courbe", "A curve") },
  "no-cat": { came: t("Il est venu", "It came"), declined: t("Il a dit non", "It said no"), apart: t("Il est resté plus loin", "It kept its distance") },
  "detour-most": {
    none: t("À rien du tout", "Nothing at all"),
    crate: t("À la caisse", "The crate"),
    puddle: t("À la flaque", "The puddle"),
    cards: t("Au château de cartes", "The house of cards"),
    cat: t("Au chat", "The cat"),
    grave: t("À la tombe", "The grave"),
  },
  "dark-first": {
    door: t("La porte", "The door"),
    window: t("La fenêtre", "The window"),
    clock: t("L’horloge", "The clock"),
    desk: t("Le bureau", "The desk"),
    chair: t("La chaise", "The chair"),
    cup: t("La tasse", "The cup"),
    screen: t("L’écran", "The screen"),
    keyboard: t("Le clavier", "The keyboard"),
    mouse: t("La souris", "The mouse"),
    mirror: t("Le miroir", "The mirror"),
    coat: t("Le manteau", "The coat"),
    light: t("La lumière", "The light"),
    bed: t("Le lit", "The bed"),
    cat: t("Le chat", "The cat"),
    key: t("La clé", "The key"),
    wall: t("Le mur", "The wall"),
    picture: t("Le tableau", "The painting"),
    floor: t("Le tapis", "The rug"),
    headphones: t("Le casque", "The headphones"),
    suitcase: t("La valise", "The suitcase"),
    lab: t("La maquette", "The scale model"),
    liightman: "Liightman",
    guitar: t("La guitare", "The guitar"),
  },
  "screen-guess": {
    nothing: t("Nulle part", "Nowhere"),
    guitar: t("De la longueur d’une guitare", "The length of a guitar"),
    town: t("D’une ville à une autre", "From one town to another"),
    moon: t("Jusqu’à la Lune", "All the way to the Moon"),
  },
}

/** What is added after the figures of an amount. */
const UNITS: Partial<Record<QuestionId, string>> = {
  "eye-error": t(" %", "%"),
  "ant-home": t(" pas", " steps"),
  "ant-overshoot": t(" pas", " steps"),
  "jam-slowest": " km/h",
  "time-together": " s",
  "turn-fastest": " ms",
}

/** Amounts that are not whole numbers: columns then share their limits. */
const CONTINUOUS: ReadonlySet<QuestionId> = new Set(["eye-error", "ant-home", "ant-overshoot", "time-together", "turn-fastest"])

/** Names of the columns of a question, in the words of its page. */
export function columnLabels(question: QuestionId): string[] {
  const { options, edges }: Question = QUESTIONS[question]
  if (options) {
    return options.map((option) => (question === "fractal-petals" ? t(`${option} pétales`, `${option} petals`) : (OPTIONS[question]?.[option] ?? option)))
  }
  if (question === "stillness") {
    const limits = edges!.map(formatDuration)
    // "De 10 à 20 secondes": the unit is only repeated when it changes.
    const start = (i: number) => {
      const [value, unit] = limits[i].split(" ")
      return limits[i + 1].endsWith(` ${unit}`) ? value : limits[i]
    }
    return [
      t(`Moins de ${limits[0]}`, `Under ${limits[0]}`),
      ...limits.slice(1).map((limit, i) => t(`De ${start(i)} à ${limit}`, `${start(i)} to ${limit}`)),
      t(`${limits[limits.length - 1]} et plus`, `${limits[limits.length - 1]} or more`),
    ]
  }
  const isContinuous = CONTINUOUS.has(question)
  const unit = UNITS[question] ?? ""
  return Array.from({ length: edges!.length + 1 }, (_, i) => {
    if (i === 0) return t(`Moins de ${formatNumber(edges![0])}${unit}`, `Under ${formatNumber(edges![0])}${unit}`)
    const from = formatNumber(edges![i - 1])
    if (i === edges!.length) return t(`${from}${unit} et plus`, `${from}${unit} or more`)
    const last = isContinuous ? edges![i] : edges![i] - 1
    return last === edges![i - 1] ? `${from}${unit}` : t(`De ${from} à ${formatNumber(last)}${unit}`, `${from} to ${formatNumber(last)}${unit}`)
  })
}
