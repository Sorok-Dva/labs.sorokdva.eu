import { type Place, type Question, type QuestionId, QUESTIONS } from "../src/shared/census.ts"
import type { Moment } from "../src/shared/moments.ts"

/** Lines wait for each other a little, so that a busy evening does not become a flood of messages. */
export const PAUSE = 5000
/** A page that hides often comes back: within this time, it never left. */
export const AWAY = 60_000
const MAX_PAGES = 5000
const MAX_LINES = 12
/** Beyond this, lines are only counted. */
const MAX_WAITING = 60
const COLOR = 0xffe04a

const PLACE_NAMES: Record<Place, string> = {
  cabinet: "le cabinet",
  registre: "le registre",
  microcosm: "Microcosme",
  "drone-swarm": "le banc de poissons",
  "foret-procedurale": "la forêt",
  "illusions-visuelles": "les illusions",
  "fractales-vivantes": "les fractales",
  "lettres-muettes": "les lettres muettes",
  "le-detour": "le détour",
  "personne-1-resultat": "Personne : 1 résultat",
  "ecran-moteur": "l’écran-moteur",
  "les-echasses": "les échasses",
  "bouchon-fantome": "le bouchon fantôme",
  "livre-d-or": "le livre d’or",
  non: "Non",
  "un-peu-plus-tot": "Un peu plus tôt",
  "retournez-vous": "Retournez-vous",
}

const DRAWER_NAMES: Record<string, string> = { fake: "un faux tiroir", eyes: "le tiroir aux yeux", slam: "le tiroir qui claque", about: "le tiroir « à propos »", recursive: "le tiroir dans le tiroir", stuck: "le tiroir coincé", random: "le tiroir au hasard", empty: "le tiroir vide" }
const SHAPES: Record<string, string> = { line: "une ligne", loop: "une boucle", curve: "une courbe" }
const OBSTACLES: Record<string, string> = { none: "rien", crate: "la caisse", puddle: "la flaque", cards: "le château de cartes", cat: "le chat", grave: "la tombe" }
const CAT_ANSWERS: Record<string, string> = { came: "il est venu", declined: "c’est non", apart: "il reste plus loin" }
const GUESSES: Record<string, string> = { nothing: "nulle part", guitar: "la longueur d’une guitare", town: "la ville d’à côté", moon: "la Lune" }
const FINDS: Record<string, string> = { door: "la porte", window: "la fenêtre", clock: "l’horloge", desk: "le bureau", chair: "la chaise", cup: "la tasse", screen: "l’écran", keyboard: "le clavier", mouse: "la souris", mirror: "le miroir", coat: "le manteau", light: "la lampe", bed: "le lit", cat: "le chat", key: "la clé", wall: "le mur", picture: "le tableau", floor: "le tapis", headphones: "le casque", suitcase: "la valise", lab: "la maquette", liightman: "la signature", guitar: "la guitare" }

/** The answers that fall into a column, in words. */
export function rangeOf(question: QuestionId, column: number, unit = ""): string {
  const { edges = [] }: Question = QUESTIONS[question]
  const [from, to] = [edges[column - 1], edges[column]]
  const write = (value: number): string => `${value.toLocaleString("fr-FR")}${unit}`
  if (from === undefined) return `moins de ${write(to)}`
  if (to === undefined) return `au moins ${write(from)}`
  // Whole numbers: the upper limit belongs to the next column.
  if (!unit && Number.isInteger(from) && Number.isInteger(to)) return to - from === 1 ? write(from) : `${write(from)} à ${write(to - 1)}`
  return `entre ${write(from)} et ${write(to)}`
}

const STAYS = ["moins de 10 secondes", "10 secondes", "20 secondes", "30 secondes", "**42 secondes**", "2 minutes", "10 minutes", "**42 minutes**", "**42 heures**", "**42 ans**"]
const trial = (what: string) => (column: number, question: QuestionId): string => `👁️ Test des illusions, ${what} : erreur de ${rangeOf(question, column)}.`

const ANSWERS: Record<QuestionId, (column: number, question: QuestionId, option: string) => string> = {
  visit: () => "✨ Quelqu’un de nouveau vient de toucher à quelque chose.",
  "broke-knob": () => "🔩 Quelqu’un a arraché une poignée du cabinet.",
  "upset-eyes": () => "👀 Quelqu’un a contrarié les yeux dans leur tiroir.",
  "freed-marbles": () => "🔮 Quelqu’un a libéré les billes.",
  "went-inside": () => "🚪 Quelqu’un est entré dans le cabinet.",
  "convinced-no": () => "🙃 Quelqu’un a fait changer d’avis le « Non ».",
  "became-specimen": () => "🏷️ Quelqu’un est devenu un spécimen de la collection.",
  "first-drawer": (_, __, option) => `🗄️ Premier tiroir ouvert : ${DRAWER_NAMES[option] ?? PLACE_NAMES[option as Place] ?? option}.`,
  "extinct-species": (column, question) => `🦠 Microcosme : ${rangeOf(question, column)} espèces éteintes.`,
  "fish-convinced": (column, question) => `🐟 Banc de poissons retourné avec ${rangeOf(question, column)} complices.`,
  stillness: (column) => `🌲 Quelqu’un a laissé la forêt tranquille : ${STAYS[column]}.`,
  "eye-error": (column, question) => `👁️ Illusions : erreur moyenne de ${rangeOf(question, column)}.`,
  "fractal-petals": (_, __, option) => `🌸 Une fleur à ${option} pétales vient de pousser.`,
  "fractal-shape": (_, __, option) => `✏️ Trait de départ d’une fractale : ${SHAPES[option] ?? option}.`,
  "fractal-depth": (column, question) => `🌀 Descente dans une fleur : ${rangeOf(question, column)} étages.`,
  "silent-letters": (column, question) => `🔇 Lettres muettes tombées : ${rangeOf(question, column)}.`,
  "trial-control": trial("la mesure témoin"),
  "trial-muller-lyer": trial("les flèches"),
  "trial-ebbinghaus": trial("les disques"),
  "trial-vertical": trial("la verticale"),
  "trial-contrast": trial("les gris"),
  "trial-poggendorff": trial("la ligne coupée"),
  "trial-zollner": trial("les parallèles"),
  "trial-flash-lag": trial("l’éclair"),
  "detour-most": (_, __, option) => `🚶 Le détour : le plus de place laissé à ${OBSTACLES[option] ?? option}.`,
  "detour-trampled": (column) => `👣 Le détour : ${column} chose${column > 1 ? "s" : ""} piétinée${column > 1 ? "s" : ""}.`,
  "dark-first": (_, __, option) => `🔦 Première chose trouvée dans le noir : ${FINDS[option] ?? option}.`,
  "dark-depth": (column, question) => `🚪 Personne : ${rangeOf(question, column)} portes de profondeur.`,
  "screen-guess": (_, __, option) => `🛰️ L’écran-moteur irait jusqu’à : ${GUESSES[option] ?? option}.`,
  "ant-home": (column, question) => `🐜 Retour au nid, à ${rangeOf(question, column)} pas près.`,
  "ant-overshoot": (column, question) => `🐜 Sur échasses, nid dépassé de ${rangeOf(question, column)} pas.`,
  "jam-slowest": (column, question) => `🚗 Bouchon fantôme : ralenti à ${rangeOf(question, column, " km/h")}.`,
  "no-cat": (_, __, option) => `🐈‍⬛ Un chat a décidé : ${CAT_ANSWERS[option] ?? option}.`,
  "time-together": (column, question) => `🔵 Un peu plus tôt : ${rangeOf(question, column, " s")} passées avec le petit bleu.`,
  "turn-fastest": (column, question) => `↩️ Retournez-vous : demi-tour en ${rangeOf(question, column, " ms")}.`,
}

const MOMENTS: Record<Moment, string> = {
  "allodex-passage": "🌀 **Quelqu’un vient d’arriver par le passage secret d’Allodex.**",
  ehdia: "🌿 **Quelqu’un a trouvé Ehdia.**",
  letter: "💌 **Quelqu’un a déplié ta lettre d’août 2018, au fond du cosmos.**",
  somebody: "🫥 **Quelqu’un a cherché « personne ». Il y avait un résultat.**",
  "chase-over": "🐈‍⬛ **Lyra est rentrée à la maison.**",
  "desert-seed": "🌱 Un mot qui n’existait pas a poussé dans le désert.",
  "everything-lit": "💡 Quelqu’un a tout éclairé dans un des lieux de Personne.",
  "five-bolts": "🎶 **Cinq verrous ont glissé, derrière le meuble.**",
  "two-plates": "🗝️ **Deux plaques de verre se sont rencontrées. Il y avait une clé.**",
  "new-keeper": "🏮 **La place de gardien est prise : quelqu’un est passé derrière le meuble.**",
}

export function describeAnswer(question: QuestionId, column: number): string {
  return ANSWERS[question](column, question, (QUESTIONS[question] as Question).options?.[column] ?? "")
}

type Post = (url: string, body: string) => Promise<{ status: number; retryAfter: number }>

const post: Post = async (url, body) => {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.timeout(8000) })
  await response.body?.cancel()
  return { status: response.status, retryAfter: Number(response.headers.get("retry-after")) || 0 }
}

/**
 * Tells what happens in the cabinet, as it happens, in a Discord channel. It says "somebody", never who:
 * neither the address, nor the number of a page, nor anything typed by a visitor goes through here.
 */
export class Feed {
  private readonly url: string
  private readonly post: Post
  private lines: string[] = []
  private missed = 0
  private timer: NodeJS.Timeout | null = null
  /** Open pages, forgotten when they stop calling. */
  private readonly pages = new Map<string, { place: Place; timer: NodeJS.Timeout }>()

  constructor(url: string, send: Post = post) {
    this.url = url
    this.post = send
  }

  answered(question: QuestionId, column: number): void {
    this.say(describeAnswer(question, column))
  }

  happened(moment: Moment): void {
    this.say(MOMENTS[moment])
  }

  drove(): void {
    this.say("🚙 Une voiture de plus dans le bouchon fantôme.")
  }

  /** A page calls three times a minute: only the first call and the changes of place are told. */
  entered(page: string, place: Place, here: number): void {
    const known = this.pages.get(page)
    clearTimeout(known?.timer)
    if (!known && this.pages.size >= MAX_PAGES) return
    const timer = setTimeout(() => this.pages.delete(page), AWAY)
    timer.unref()
    this.pages.set(page, { place, timer })
    if (known?.place !== place) this.say(`➡️ Quelqu’un entre dans ${PLACE_NAMES[place]} (${here} ${here > 1 ? "personnes" : "personne"} sur le site).`)
  }

  opened(): void {
    this.say("🕯️ Le cabinet vient d’ouvrir.")
  }

  gathered(times: number): void {
    this.say(`🌟 **Quarante-deux personnes sont là en même temps.** Les étoiles se rallument${times > 1 ? `, pour la ${times}e fois` : ", pour la première fois"}.`, true)
  }

  parted(hands: number, touches: number, hasChorus: boolean): void {
    const shone = hands > 1 ? `${hands} personnes ont fait briller la leur, ${touches.toLocaleString("fr-FR")} fois en tout.` : hands ? "Une seule personne a fait briller la sienne." : "Personne n’a osé toucher la sienne."
    this.say(`🌌 Les quarante-deux lumières sont reparties. ${shone}${hasChorus ? " **Elles ont même brillé toutes ensemble.**" : ""}`, true)
  }

  /** What is rare is told even in the middle of a flood. */
  private say(line: string, isRare = false): void {
    if (this.lines.length >= MAX_WAITING && !isRare) this.missed++
    else this.lines.push(`<t:${Math.floor(Date.now() / 1000)}:T> ${line}`)
    this.plan(PAUSE)
  }

  private plan(delay: number): void {
    if (this.timer) return
    this.timer = setTimeout(() => void this.flush(), delay)
    this.timer.unref()
  }

  /** Sends what is waiting. Whatever Discord answers, the cabinet goes on. */
  async flush(): Promise<void> {
    const lines = this.lines.splice(0, MAX_LINES)
    if (!lines.length) return void (this.timer = null)
    const [missed, isLast] = [this.missed, !this.lines.length]
    if (missed && isLast) lines.push(`… et ${missed} autre${missed > 1 ? "s" : ""}.`)
    const body = JSON.stringify({ username: "Le cabinet", allowed_mentions: { parse: [] }, embeds: [{ color: COLOR, description: lines.join("\n") }] })
    let delay = PAUSE
    try {
      const { status, retryAfter } = await this.post(this.url, body)
      if (status === 429) {
        this.lines.unshift(...lines.slice(0, MAX_LINES))
        delay = Math.max(PAUSE, retryAfter * 1000)
      } else if (missed && isLast) this.missed -= missed
      // The address of the channel is a secret: it never goes to the log.
      if (status >= 400 && status !== 429) console.error(`Discord feed refused: ${status}`)
    } catch {
      console.error("Discord feed unreachable")
    }
    this.timer = null
    if (this.lines.length) this.plan(delay)
  }
}
