import type { Happening } from "../../server/thread.ts"
import type { PersonHere } from "../../server/panel.ts"

const BASE = "/api/admin"

/** The door has closed: the session is over, or the server was restarted. */
export class Closed extends Error {}

export async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE}/${path}`)
  if (response.status === 401) throw new Closed()
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return (await response.json()) as T
}

export async function send(method: "POST" | "DELETE", path: string, body?: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${BASE}/${path}`, { method, ...(body !== undefined && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) })
  return { status: response.status, body: response.headers.get("content-type")?.includes("json") ? await response.json() : {} }
}

export interface Waiting {
  comments: number
  messages: number
}

export interface Picture {
  at: number
  count: number
  followed: number
  here: PersonHere[]
  waiting: Waiting
}

export interface Listener {
  onHere: (picture: Picture) => void
  onThread: (happenings: Happening[]) => void
  onNews: (happening: Happening) => void
  onState: (isLive: boolean) => void
  onClosed: () => void
}

/** Stays on the line with the server, and calls back when it is cut. */
export function listen({ onHere, onThread, onNews, onState, onClosed }: Listener): void {
  const source = new EventSource(`${BASE}/live`)
  source.addEventListener("open", () => onState(true))
  source.addEventListener("here", (event) => onHere(JSON.parse(event.data) as Picture))
  source.addEventListener("thread", (event) => onThread(JSON.parse(event.data) as Happening[]))
  source.addEventListener("news", (event) => onNews(JSON.parse(event.data) as Happening))
  source.addEventListener("error", async () => {
    onState(false)
    const { status } = await knock()
    if (status === 401 || status === 404) {
      source.close()
      onClosed()
    } else if (source.readyState === EventSource.CLOSED) {
      setTimeout(() => listen({ onHere, onThread, onNews, onState, onClosed }), 4000)
    }
  })
}

/** 200 with an open session, 401 without, 404 when there is no panel, 0 when nobody answers. */
export async function knock(): Promise<{ status: number }> {
  try {
    const response = await fetch(`${BASE}/session`)
    // A static host answers any address with a page.
    return { status: response.ok && !response.headers.get("content-type")?.includes("json") ? 404 : response.status }
  } catch {
    return { status: 0 }
  }
}
