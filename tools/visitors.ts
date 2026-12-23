/**
 * Pretend visitors for a server that runs on this computer: they walk around, touch things now and then, and leave politely.
 *
 *   node tools/visitors.ts 12 http://localhost:5173
 *
 * Options: --together lets them all come from the same network, --still keeps their hands off everything.
 */
import { randomBytes } from "node:crypto"
import { type Attendance, type Place, PLACES } from "../src/shared/census.ts"

const [count = "12", address = "http://localhost:5173"] = process.argv.slice(2).filter((argument) => !argument.startsWith("--"))
const server = new URL(address)
if (!["localhost", "127.0.0.1", "[::1]"].includes(server.hostname)) {
  console.error("Ce script ne parle qu’à un serveur de cet ordinateur.")
  process.exit(1)
}
const areTogether = process.argv.includes("--together")
const areStill = process.argv.includes("--still")
const BEAT = 20_000

interface Visitor {
  page: string
  place: Place
  network: string
  /** How fond of touching things, from 0 to 1. */
  liveliness: number
}

const visitors = Array.from({ length: Number(count) }, (_, i): Visitor => ({
  page: randomBytes(16).toString("hex"),
  place: PLACES[Math.floor(Math.random() ** 1.6 * PLACES.length)],
  network: areTogether ? "203.0.113.1" : `198.51.100.${(i % 250) + 1}`,
  liveliness: Math.random() ** 1.5,
}))

async function call({ page, place, network }: Visitor, isLeaving = false, touched?: number): Promise<Attendance | null> {
  try {
    const response = await fetch(new URL("/api/presence", server), {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": network },
      body: JSON.stringify({ page, place: isLeaving ? null : place, touched }),
    })
    return response.ok ? ((await response.json()) as Attendance) : null
  } catch {
    return null
  }
}

async function visit(visitor: Visitor): Promise<void> {
  let pace = BEAT
  for (;;) {
    const isTouching = !areStill && Math.random() < visitor.liveliness * 0.55
    const attendance = await call(visitor, false, isTouching ? Math.floor(Math.random() * Math.min(pace, 1500)) : undefined)
    pace = Math.max(300, attendance?.gathering?.pace ?? BEAT)
    await new Promise((resolve) => setTimeout(resolve, pace * (0.9 + Math.random() * 0.2)))
  }
}

for (const visitor of visitors) {
  void visit(visitor)
  await new Promise((resolve) => setTimeout(resolve, 60))
}
console.log(`${visitors.length} visiteurs sur ${server.origin}. Ctrl+C pour les faire partir.`)

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void Promise.all(visitors.map((visitor) => call(visitor, true))).then(() => process.exit(0)))
}
