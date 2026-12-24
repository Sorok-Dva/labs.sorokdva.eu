/**
 * Pretend visitors, to see the panel, the opinions and the guestbook full of people. This computer only.
 *
 *   node --no-warnings tools/crowd.ts history 45          45 days of the past, written in the development file (server stopped)
 *   node --no-warnings tools/crowd.ts live 40             40 people wandering for real on http://localhost:5370, until Ctrl+C
 *   node --no-warnings tools/crowd.ts live 40 5374        the same on another port
 *
 * To start again from nothing, stop the server and delete data/development-visits.sqlite*.
 */
import { resolve } from "node:path"
import { openArchive } from "../server/archive.ts"
import { Thread } from "../server/thread.ts"
import { Visits } from "../server/visits.ts"
import { PEN_WARMS_UP, Writings } from "../server/writings.ts"
import type { Place } from "../src/shared/census.ts"
import { MOMENTS } from "../src/shared/moments.ts"
import { type Experience, EXPERIENCE_IDS, isExperience, STAGES } from "../src/shared/stages.ts"

const FILE = process.env.LABS_VISITS ?? resolve(import.meta.dirname, "../data/development-visits.sqlite")
const DAY = 86_400_000

/** How much people want to go there, how far they usually get (0 to 1), and how much they like it (out of 10). */
const TASTES: Record<Experience, { draw: number; grit: number; joy: number; minutes: number }> = {
  microcosm: { draw: 9, grit: 0.45, joy: 8.4, minutes: 5 },
  "drone-swarm": { draw: 7, grit: 0.7, joy: 8, minutes: 3 },
  "foret-procedurale": { draw: 5, grit: 0.3, joy: 7, minutes: 2.5 },
  "illusions-visuelles": { draw: 8, grit: 0.85, joy: 8.8, minutes: 4 },
  "fractales-vivantes": { draw: 6, grit: 0.5, joy: 7.8, minutes: 3 },
  "lettres-muettes": { draw: 4, grit: 0.5, joy: 7.2, minutes: 2 },
  "personne-1-resultat": { draw: 10, grit: 0.4, joy: 9, minutes: 7 },
  "le-detour": { draw: 6, grit: 0.9, joy: 7.6, minutes: 2 },
  "ecran-moteur": { draw: 6, grit: 0.5, joy: 7.9, minutes: 3 },
  "les-echasses": { draw: 4, grit: 0.75, joy: 6.5, minutes: 3 },
  "bouchon-fantome": { draw: 5, grit: 0.8, joy: 7.4, minutes: 2 },
  "un-peu-plus-tot": { draw: 6, grit: 0.8, joy: 8, minutes: 3.5 },
  "retournez-vous": { draw: 6, grit: 0.7, joy: 7.8, minutes: 2 },
  non: { draw: 2, grit: 0.6, joy: 8.6, minutes: 5 },
}

const COMMENTS = [
  "Je suis resté dix minutes sans m’en rendre compte.",
  "Le son change tout. J’aurais aimé qu’on me dise de le mettre.",
  "Sur mon téléphone, les boutons du bas sont un peu petits.",
  "I showed this to my whole class.",
  "Pas compris ce qu’il fallait faire au début, puis j’ai adoré.",
  "Un peu lent à la fin.",
  "Encore !",
  "Magnifique. Et drôle, ce qui est plus rare.",
  "My daughter named one of them Gérard.",
  "Est-ce qu’il y a une suite prévue ?\nJe repasserai.",
  "<b>Très</b> joli & très malin.",
]
const LETTERS: [string, string][] = [
  ["Je cherchais une recette de crêpes et me voilà devant une armoire dans l’espace. Aucun regret.", "Odile"],
  ["Le tiroir qui claque m’a fait sursauter au bureau. Merci pour ça.", ""],
  ["It feels like the old web, when people made strange things for no reason at all. Please keep going.", "Tom, from Leeds"],
  ["On a passé la soirée dessus à trois sur le même écran.\nLa forêt a gagné : personne n’a réussi à ne plus bouger.", "les colocs du 4e"],
  ["Bravo.", "M."],
  ["J’ai mis un temps fou à comprendre que c’était à moi de m’arrêter. C’est peut-être le plus beau message d’un site que j’aie lu.", "Lise"],
  ["Mon fils de six ans demande si les poissons ont mangé.", "un papa"],
  ["Je reviens tous les soirs voir si le meuble a bougé.", "Insomnia 42"],
  ["Lovely. The ants made me strangely sad.", ""],
  ["Petit mot pour dire que quelqu’un, quelque part, a souri. Voilà, c’est tout, bonne continuation et surtout ne rangez rien.", "Basile"],
  ["Я ничего не понял, но очень красиво.", "Саша"],
  ["Livre d’or testé et approuvé. Il manque juste l’odeur du papier.", "Vieille habituée des forums"],
]

const number = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("")
const chance = (share: number) => Math.random() < share
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]
const around = (mean: number, spread: number) => mean + (Math.random() + Math.random() + Math.random() - 1.5) * spread

function pickPlace(favorite: Experience): Experience {
  if (chance(0.3)) return favorite
  let ticket = Math.random() * EXPERIENCE_IDS.reduce((sum, id) => sum + TASTES[id].draw, 0)
  return EXPERIENCE_IDS.find((id) => (ticket -= TASTES[id].draw) < 0) ?? "microcosm"
}

/** Somebody who may come back, and may have agreed to be recognised. */
interface Person {
  number: string | null
  favorite: Experience
  given: Map<Experience, string>
}
const createPerson = (): Person => ({ number: chance(0.55) ? number() : null, favorite: pick(EXPERIENCE_IDS), given: new Map() })

interface Step {
  /** Seconds since the page opened. */
  at: number
  stage: number
}

/** One page: how long, and when each step is reached. */
function planPage(place: Place): { seconds: number; steps: Step[] } {
  if (!isExperience(place)) return { seconds: around(35, 50) + 6, steps: [] }
  const { grit, minutes } = TASTES[place]
  const stages = STAGES[place].length
  const reached = chance(0.12) ? 0 : Math.min(stages, Math.round(stages * grit * around(1, 1.1)))
  const seconds = Math.max(5, around(minutes * 60, minutes * 80) * (0.3 + (0.7 * reached) / stages))
  return { seconds, steps: Array.from({ length: Math.max(0, reached) }, (_, i) => ({ at: (seconds * (i + 1)) / (reached + 1), stage: i + 1 })) }
}

function planVisit(person: Person): Place[] {
  const places: Place[] = ["cabinet"]
  while (places.length < 9 && chance(places.length === 1 ? 0.85 : 0.6)) {
    places.push(pickPlace(person.favorite))
    if (chance(0.5)) places.push(chance(0.12) ? "registre" : chance(0.12) ? "livre-d-or" : "cabinet")
  }
  return places
}

function planOpinion(place: Experience): { liked: boolean; mark: number | null; comment: string } {
  const joy = around(TASTES[place].joy, 4.5)
  return { liked: chance(joy / 14), mark: chance(0.85) ? Math.max(0, Math.min(10, Math.round(joy))) : null, comment: chance(0.3) ? pick(COMMENTS) : "" }
}

function writeHistory(days: number): void {
  const database = openArchive(FILE)
  const visits = new Visits(database, new Thread(), { visitorsPerDay: Infinity, staysPerDay: Infinity })
  const writings = new Writings(database, { messagesPerDay: Infinity, opinionsPerDay: Infinity, waiting: Infinity })
  const now = Date.now()
  const people = Array.from({ length: Math.round(days * 14) }, createPerson)
  const events: { at: number; run: (at: number) => void }[] = []
  for (let day = days; day >= 0; day--) {
    // Growing slowly, busier at the weekend, with one evening when somebody shared the address.
    const start = new Date(now - day * DAY)
    const crowd = (18 + (days - day) * 0.7) * ([0, 6].includes(start.getDay()) ? 1.5 : 1) * (day === Math.round(days / 3) ? 4 : 1) * around(1, 0.5)
    for (let i = 0; i < crowd; i++) {
      const person = pick(people)
      const hour = chance(0.65) ? around(21, 5) : around(14, 13)
      let at = new Date(start).setHours(0, 0, 0, 0) + Math.min(23.9, Math.max(0, hour)) * 3_600_000
      for (const place of planVisit(person)) {
        const { seconds, steps } = planPage(place)
        const page = number()
        let stage = 0
        for (let second = 0; second < seconds; second += 20) {
          for (const step of steps) if (step.at <= second) stage = step.stage
          const reached = stage
          events.push({ at: at + second * 1000, run: (moment) => visits.enter(page, place, reached, person.number, moment) })
        }
        const end = at + seconds * 1000
        const last = steps.at(-1)?.stage ?? 0
        events.push({ at: end - 1, run: (moment) => visits.enter(page, place, last, person.number, moment) })
        if (person.number && chance(0.02)) events.push({ at: end - 1, run: (moment) => visits.found(page, pick(MOMENTS), moment) })
        events.push({ at: end, run: (moment) => visits.leave(page, moment) })
        if (isExperience(place) && !person.given.has(place) && chance(0.22)) {
          const ticket = number()
          person.given.set(place, ticket)
          events.push({ at: end - 1, run: (moment) => writings.give({ place, ticket, number: null, ...planOpinion(place) }, person.number ? (visits.idOf(person.number)?.id ?? null) : null, moment) })
        }
        at = end + 2000
      }
    }
  }
  for (const [i, [text, signature]] of LETTERS.entries()) {
    const at = now - ((LETTERS.length - i) / (LETTERS.length + 1)) * days * DAY
    events.push({ at, run: (moment) => writings.write({ text, signature, ticket: number(), pen: writings.createPen(moment - PEN_WARMS_UP) }, moment) })
  }
  events.sort((one, other) => one.at - other.at)
  for (const [i, { at, run }] of events.entries()) {
    if (at > now) break
    run(at)
    if (i % 2000 === 0) visits.flush()
  }
  visits.close(now)
  // The author has read most of it.
  for (const { id } of database.prepare("SELECT id FROM opinion WHERE state = 'waiting' ORDER BY id DESC LIMIT -1 OFFSET 4").all()) writings.judge("comment", Number(id), chance(0.9) ? "approved" : "hidden")
  for (const { id } of database.prepare("SELECT id FROM message WHERE state = 'waiting' ORDER BY id DESC LIMIT -1 OFFSET 2").all()) {
    writings.judge("message", Number(id), "approved")
    if (Number(id) % 4 === 3) writings.answer(Number(id), pick(["Merci. Le meuble a bougé, oui.", "Les poissons ont mangé, promis.", "C’est noté, je ne range rien."]))
  }
  visits.tidy(now)
  database.close()
  console.log(`${days} jours écrits dans ${FILE}`)
}

async function wander(origin: string, index: number): Promise<never> {
  const pause = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000))
  // Each one comes from its own network, as real people would.
  const headers = { "content-type": "application/json", "x-real-ip": `198.51.${100 + (index >> 8)}.${index & 255}` }
  const send = (path: string, body?: object) => fetch(`${origin}${path}`, body ? { method: "POST", headers, body: JSON.stringify(body) } : { headers }).then((response) => response.json() as Promise<Record<string, unknown>>).catch(() => ({}) as Record<string, unknown>)
  await pause(Math.random() * 30)
  for (;;) {
    const person = createPerson()
    for (const place of planVisit(person)) {
      const { seconds, steps } = planPage(place)
      const page = number()
      const presence = number()
      let stage = 0
      for (let second = 0, beat = 20; second < seconds; second++, beat++) {
        const next = steps.findLast((step) => step.at <= second)?.stage ?? 0
        if (beat >= 20 || next > stage) {
          stage = Math.max(stage, next)
          await send("/api/visit", { page, place, stage, visitor: person.number })
          if (beat >= 20) await send("/api/presence", { page: presence, place })
          beat = 0
        }
        if (chance(0.0006)) await send("/api/visit", { page, found: pick(MOMENTS) })
        await pause(1)
      }
      if (isExperience(place) && chance(0.4)) await send("/api/opinion", { place, ticket: number(), visitor: person.number, ...planOpinion(place) })
      if (place === "livre-d-or" && chance(0.6)) {
        const { pen } = await send("/api/guestbook")
        await pause(5)
        const [text, signature] = pick(LETTERS)
        await send("/api/guestbook", { text, signature, ticket: number(), pen })
      }
      await Promise.all([send("/api/visit", { page }), send("/api/presence", { page: presence })])
      await pause(1 + Math.random() * 3)
    }
    await pause(5 + Math.random() * 60)
  }
}

const [mode, amount, port = "5370"] = process.argv.slice(2)
if (mode === "history") writeHistory(Math.min(400, Number(amount) || 45))
else if (mode === "live" && /^\d+$/.test(port)) {
  const count = Math.min(250, Number(amount) || 40)
  console.log(`${count} visiteurs se promènent sur http://localhost:${port}. Ctrl+C pour les renvoyer chez eux.`)
  await Promise.all(Array.from({ length: count }, (_, i) => wander(`http://localhost:${port}`, i)))
} else {
  console.log("node --no-warnings tools/crowd.ts history 45\nnode --no-warnings tools/crowd.ts live 40 [port]")
  process.exitCode = 1
}
