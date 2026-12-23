import { createTicket } from "../shared/community.ts"
import { trail } from "../shared/trail.ts"
import { LONGEST } from "../shared/writing.ts"

/** What this browser wrote in the guestbook, so that whoever holds the pen can take their words back. */
const STORAGE_KEY = "labs:letters"
const ENDPOINT = "/api/guestbook"
/** A message that nobody published by then never will be. */
const WAITS_FOR = 45 * 86_400_000
const MOST_KEPT = 10

export interface Letter {
  id: number
  ticket: string
  text: string
  signature: string
  at: number
}

export interface PublicMessage {
  id: number
  text: string
  signature: string
  answer: string
  day: string
}

export interface Pages {
  messages: PublicMessage[]
  total: number
  hasMore: boolean
  pen: string
}

let fallback: Letter[] = []

export function myLetters(): Letter[] {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as unknown
    if (Array.isArray(stored)) {
      return (stored as Partial<Letter>[])
        .filter((one) => /^[0-9a-f]{32}$/.test(String(one?.ticket)))
        .map((one) => ({ id: Number(one.id) || 0, ticket: one.ticket!, text: String(one.text).slice(0, LONGEST.message), signature: String(one.signature ?? "").slice(0, LONGEST.signature), at: Number(one.at) || 0 }))
    }
  } catch {
    // Storage can be blocked: the letters are then remembered as long as the page.
  }
  return fallback
}

export const BOOK = "/livre-d-or/"

/** The book is only given to those who have earned it. Whoever wrote in it can always come back for their words. */
export function isBookOut(): boolean {
  return trail.finished || myLetters().length > 0
}

function keep(letters: Letter[]): void {
  fallback = letters.slice(-MOST_KEPT)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
  } catch {
    // Same as above.
  }
}

/** Letters the author has not published, or not yet. */
export function waitingLetters(published: ReadonlySet<number>): Letter[] {
  return myLetters().filter(({ id, at }) => !published.has(id) && Date.now() - at < WAITS_FOR)
}

export async function readPages(before?: number): Promise<Pages | null> {
  try {
    const response = await fetch(before ? `${ENDPOINT}?before=${before}` : ENDPOINT)
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null
    return (await response.json()) as Pages
  } catch {
    return null
  }
}

async function post(body: object): Promise<{ id?: number; refusal?: string } | null> {
  try {
    const response = await fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    if (!response.headers.get("content-type")?.includes("json")) return null
    return (await response.json()) as { id?: number; refusal?: string }
  } catch {
    return null
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Sends a message to the author. Returns why it was refused, or null when it was not. */
export async function sendLetter(text: string, signature: string, website: string, pen: string): Promise<string | null> {
  const ticket = createTicket()
  for (let tries = 0; tries < 3; tries++) {
    const reply = await post({ text, signature, website, ticket, pen })
    if (!reply) return "lost"
    if (reply.id !== undefined) {
      keep([...myLetters(), { id: reply.id, ticket, text, signature, at: Date.now() }])
      return null
    }
    // The pen was too fresh, or the server was restarted since: neither is the fault of whoever is writing.
    if (reply.refusal !== "early" && reply.refusal !== "stale") return reply.refusal ?? "lost"
    if (reply.refusal === "stale") pen = (await readPages())?.pen ?? pen
    await pause(4300)
  }
  return "lost"
}

/** Takes a message back, published or not. */
export async function takeBack(ticket: string): Promise<boolean> {
  const reply = await post({ takeBack: ticket })
  if (!reply || reply.refusal) return false
  keep(myLetters().filter((letter) => letter.ticket !== ticket))
  return true
}
