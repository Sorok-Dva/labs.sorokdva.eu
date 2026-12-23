import { createServer } from "node:http"
import { createCensusApi } from "./api.ts"
import { openDesk, visitsFileFor } from "./desk.ts"
import { Feed } from "./feed.ts"
import { Presence } from "./presence.ts"
import { RoadStore } from "./road.ts"
import { CensusStore } from "./store.ts"

const port = Number(process.env.PORT ?? 4242)
const host = process.env.HOST ?? "127.0.0.1"
const file = process.env.LABS_CENSUS ?? "data/census.sqlite"
const store = new CensusStore(file)
const road = new RoadStore(file)
// The address of the channel is a secret. Without it, the cabinet keeps quiet.
const channel = process.env.LABS_FEED
const feed = channel ? new Feed(channel) : null
const answer = createCensusApi(store, new Presence(), road, feed)
// Without the key of the author, the panel does not exist.
const desk = openDesk({ file: visitsFileFor(file), key: process.env.LABS_PANEL })

const server = createServer((request, response) => {
  desk
    .answer(request, response)
    .then((isHandled) => isHandled || answer(request, response))
    .then((isHandled) => {
      if (!isHandled) response.writeHead(404).end()
    })
    .catch((error: unknown) => {
      console.error(error)
      if (!response.headersSent) response.writeHead(500)
      response.end()
    })
})
server.requestTimeout = 10_000
server.listen(port, host, () => {
  console.log(`Census listening on http://${host}:${port}`)
  feed?.opened()
})

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => {
      desk.close()
      road.close()
      store.close()
      process.exit(0)
    })
    server.closeAllConnections()
  })
}
