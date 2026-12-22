import { createServer } from "node:http"
import { createCensusApi } from "./api.ts"
import { CensusStore } from "./store.ts"

const port = Number(process.env.PORT ?? 4242)
const host = process.env.HOST ?? "127.0.0.1"
const store = new CensusStore(process.env.LABS_CENSUS ?? "data/census.sqlite")
const answer = createCensusApi(store)

const server = createServer((request, response) => {
  answer(request, response)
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
server.listen(port, host, () => console.log(`Census listening on http://${host}:${port}`))

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => {
      store.close()
      process.exit(0)
    })
    server.closeAllConnections()
  })
}
