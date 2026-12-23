import assert from "node:assert/strict"
import { createServer, request as call, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { after, before, test } from "node:test"
import { createDesk, type Desk } from "../server/desk.ts"
import { isFromHome, MOST_TRIES } from "../server/panel.ts"
import { hashPassphrase, opens, readLock } from "../server/passphrase.ts"

const PASSPHRASE = "une phrase pour les essais"
const number = (n: number) => n.toString(16).padStart(32, "0")
let desk: Desk
let closed: Desk
let server: Server
let port = 0
let key = ""

interface Reply {
  status: number
  headers: Record<string, string | string[] | undefined>
  text: string
}

/** Browsers do not let a page choose its origin, so tests talk to the server directly. */
function send(method: string, path: string, { body, headers = {}, network = "203.0.113.1" }: { body?: unknown; headers?: Record<string, string>; network?: string } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const text = body === undefined ? undefined : JSON.stringify(body)
    const sent = call({ port, path, method, headers: { ...(text !== undefined && { "content-type": "application/json", "content-length": String(Buffer.byteLength(text)) }), origin: `http://localhost:${port}`, host: `localhost:${port}`, "x-real-ip": network, ...headers } }, (response) => {
      const chunks: Buffer[] = []
      response.on("data", (chunk: Buffer) => chunks.push(chunk)).on("end", () => resolve({ status: response.statusCode!, headers: response.headers, text: Buffer.concat(chunks).toString() }))
    })
    sent.on("error", reject).end(text)
  })
}

async function enter(network: string): Promise<string> {
  const { headers } = await send("POST", "/api/admin/session", { body: { passphrase: PASSPHRASE }, network })
  return headers["set-cookie"]![0].split(";")[0]
}

before(async () => {
  key = await hashPassphrase(PASSPHRASE)
  desk = createDesk({ file: ":memory:", key })
  closed = createDesk({ file: ":memory:" })
  server = createServer((request, response) => {
    const chosen = request.headers["x-closed"] ? closed : desk
    void chosen.answer(request, response).then((isHandled) => isHandled || response.writeHead(404).end())
  })
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve))
  port = (server.address() as AddressInfo).port
})

after(() => {
  desk.close()
  closed.close()
  server.closeAllConnections()
  server.close()
})

test("without a key, there is no panel at all", async () => {
  for (const [method, path] of [["GET", "session"], ["POST", "session"], ["GET", "report"], ["GET", "live"]]) assert.equal((await send(method, `/api/admin/${path}`, { headers: { "x-closed": "1" } })).status, 404)
  for (const wrong of [undefined, "", "scrypt", "scrypt:1:8:1:aaaa:bbbb", PASSPHRASE, key.slice(0, -4), key.replace("32768", "999999999")]) assert.equal(readLock(wrong), null)
})

test("the key says nothing about the passphrase, and is never twice the same", async () => {
  assert.ok(!key.includes(PASSPHRASE) && !key.includes("$"))
  assert.notEqual(key, await hashPassphrase(PASSPHRASE))
  assert.ok(await opens(readLock(key)!, PASSPHRASE))
  assert.ok(!(await opens(readLock(key)!, `${PASSPHRASE} `)))
})

test("nothing can be read or changed without a cookie", async () => {
  for (const path of ["session", "report", "visitors", "visitor?id=1", "writings", "thread", "export", "live"]) {
    const { status, text } = await send("GET", `/api/admin/${path}`)
    assert.equal(status, 401, path)
    assert.ok(text.length < 40, "and the refusal explains nothing")
  }
  assert.equal((await send("POST", "/api/admin/writings", { body: { kind: "message", id: 1, action: "approve" } })).status, 401)
  assert.equal((await send("GET", "/api/admin/report", { headers: { cookie: "__Secure-labs-panel=AAAA" } })).status, 401)
})

test("the right passphrase opens the door, and leaving closes it", async () => {
  const { status, headers, text } = await send("POST", "/api/admin/session", { body: { passphrase: PASSPHRASE } })
  assert.equal(status, 200)
  const cookie = headers["set-cookie"]![0]
  for (const part of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/api/admin", "Max-Age="]) assert.ok(cookie.includes(part), part)
  assert.ok(!text.includes(cookie.split(";")[0].split("=")[1]), "the page never sees the session")
  const mine = { cookie: cookie.split(";")[0] }
  assert.equal((await send("GET", "/api/admin/report?period=all", { headers: mine })).status, 200)
  assert.equal((await send("DELETE", "/api/admin/session", { headers: mine })).status, 200)
  assert.equal((await send("GET", "/api/admin/report", { headers: mine })).status, 401)
})

test("a few wrong tries and the door stays shut, for that network only", async () => {
  const network = "198.51.100.7"
  for (let i = 0; i < MOST_TRIES; i++) assert.equal((await send("POST", "/api/admin/session", { body: { passphrase: `raté ${i}` }, network })).status, 401)
  assert.equal((await send("POST", "/api/admin/session", { body: { passphrase: PASSPHRASE }, network })).status, 429)
  assert.ok(await enter("198.51.100.8"))
  for (const wrong of [undefined, 42, null, { a: 1 }, "x".repeat(5000)]) assert.ok((await send("POST", "/api/admin/session", { body: { passphrase: wrong }, network: "198.51.100.9" })).status >= 400)
})

test("no other site can write here, even with the cookie", async () => {
  const cookie = await enter("203.0.113.20")
  const body = { kind: "message", id: 1, action: "approve" }
  for (const origin of ["https://ailleurs.example", "null", "https://labs.sorokdva.eu.example", "http://localhost:1"]) assert.equal((await send("POST", "/api/admin/writings", { body, headers: { cookie, origin } })).status, 403, origin)
  assert.equal((await send("POST", "/api/admin/writings", { body, headers: { cookie, "sec-fetch-site": "cross-site" } })).status, 403)
  assert.equal((await send("POST", "/api/admin/session", { body: { passphrase: PASSPHRASE }, headers: { origin: "https://ailleurs.example" } })).status, 403)
  assert.equal((await send("DELETE", "/api/admin/session", { headers: { cookie, origin: "https://ailleurs.example" } })).status, 403)
  assert.equal((await send("POST", "/api/admin/writings", { body, headers: { cookie } })).status, 404, "from home, there is just no such message")
  assert.ok(!isFromHome({ headers: { host: "labs.sorokdva.eu" } }))
  assert.ok(isFromHome({ headers: { host: "127.0.0.1:4242", origin: "https://labs.sorokdva.eu" } }))
})

test("the desk only listens to its own pages, and not without end", async () => {
  const body = { page: number(1), place: "microcosm" }
  assert.equal((await send("POST", "/api/visit", { body, headers: { "sec-fetch-site": "cross-site" } })).status, 403)
  assert.equal((await send("POST", "/api/visit", { body, headers: { "content-type": "text/plain" } })).status, 415)
  assert.equal((await send("GET", "/api/visit")).status, 405)
  assert.equal((await send("POST", "/api/visit", { body: { page: "x" } })).status, 400)
  assert.equal((await send("POST", "/api/visit", { body: { page: "x".repeat(5000) } })).status, 413)
  assert.equal((await send("GET", "/api/elsewhere")).status, 404)
  const statuses = []
  for (let i = 0; i < 6; i++) statuses.push((await send("POST", "/api/guestbook", { body: {}, network: "192.0.2.9" })).status)
  assert.deepEqual(statuses, [400, 400, 400, 400, 429, 429])
})

test("the panel sees everything arrive, live, and reads it as it was written", async () => {
  const cookie = await enter("203.0.113.30")
  let heard = ""
  const line = call({ port, path: "/api/admin/live", headers: { cookie, host: `localhost:${port}` } }, (response) => {
    assert.equal(response.headers["x-accel-buffering"], "no")
    response.setEncoding("utf8").on("data", (chunk: string) => (heard += chunk))
  })
  line.on("error", () => {}).end()
  const hears = async (what: string) => {
    for (let i = 0; i < 60 && !heard.includes(what); i++) await new Promise((resolve) => setTimeout(resolve, 50))
    assert.ok(heard.includes(what), what)
  }
  await hears("event: here")
  const me = number(0xbeef)
  await send("POST", "/api/visit", { body: { page: number(21), place: "le-detour", visitor: me } })
  await send("POST", "/api/visit", { body: { page: number(22), place: "microcosm" } })
  await send("POST", "/api/visit", { body: { page: number(21), place: "le-detour", stage: 3, visitor: me } })
  await send("POST", "/api/visit", { body: { page: number(21), found: "letter" } })
  await hears('"kind":"stage"')
  await hears('"moment":"letter"')
  await hears('"followed":1')
  const nasty = '<img src=x onerror="alert(1)"> & moi'
  await send("POST", "/api/opinion", { body: { place: "le-detour", ticket: number(31), mark: 9, liked: true, comment: nasty, visitor: me } })
  await hears(JSON.stringify(nasty))
  const { text } = await send("GET", "/api/admin/writings?kind=comment", { headers: { cookie } })
  const { writings, waiting } = JSON.parse(text)
  assert.equal(writings[0].text, nasty)
  assert.equal(waiting.comments, 1)
  const { visitors } = JSON.parse((await send("GET", "/api/admin/visitors", { headers: { cookie } })).text)
  assert.equal(visitors.length, 1)
  assert.deepEqual({ ...visitors[0].favorites[0], seconds: 0 }, { place: "le-detour", because: "mark", mark: 9, seconds: 0 })
  assert.ok(!text.includes(me) && !heard.includes(me) && !heard.includes(number(21)), "no number ever reaches the panel")
  assert.deepEqual(JSON.parse((await send("POST", "/api/visit", { body: { about: me } })).text).known.visits, 1)
  heard = ""
  await send("POST", "/api/visit", { body: { forget: me } })
  await hears("event: thread")
  assert.equal(JSON.parse((await send("GET", "/api/admin/visitors", { headers: { cookie } })).text).total, 0)
  assert.equal(JSON.parse((await send("POST", "/api/visit", { body: { about: me } })).text).known, null)
  line.destroy()
})

test("everything can be taken away in a file, without any number", async () => {
  const cookie = await enter("203.0.113.40")
  await send("POST", "/api/visit", { body: { page: number(41), place: "microcosm", visitor: number(42) } })
  const json = await send("GET", "/api/admin/export", { headers: { cookie } })
  assert.match(String(json.headers["content-disposition"]), /^attachment; filename="labs-\d{4}-\d\d-\d\d\.json"$/)
  const tables = JSON.parse(json.text)
  assert.deepEqual(Object.keys(tables), ["hours", "endings", "visitors", "stays", "opinions", "messages"])
  assert.ok(tables.visitors[0].name)
  assert.ok(!json.text.includes(number(42)) && !/print|receipt/.test(json.text))
  const csv = await send("GET", "/api/admin/export?format=csv&table=visitors", { headers: { cookie } })
  assert.match(csv.text, /^\ufeffname;id;first;last;visits;seconds\r\n/)
})
