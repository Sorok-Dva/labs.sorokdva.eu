import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, resolve } from "node:path"
import { type Connect, defineConfig, type Plugin } from "vite"
import { createCensusApi } from "./server/api.ts"
import { openDesk } from "./server/desk.ts"
import { Gatherings } from "./server/gathering.ts"
import { Presence } from "./server/presence.ts"
import { RoadStore } from "./server/road.ts"
import { CensusStore } from "./server/store.ts"
import { addressIn } from "./src/shared/address.ts"
import { previewTags, translatePage } from "./tools/pages.ts"

const root = import.meta.dirname
const pages = readdirSync(resolve(root, "experiences")).filter((file) => file.endsWith(".html"))

/** Experiences of the previous site that no longer exist, and where their visitors should land. */
const RETIRED: Record<string, string> = {
  "living-prism": "/",
  "spiral-of-life": "/",
  "fractal-ocean": "/experiences/fractales-vivantes",
}

/**
 * The static host may resolve /experiences/x to x.html or to x/index.html.
 * Emitting both keeps every existing link working whichever rule is in place.
 */
function cleanUrls(): Plugin {
  let outDir = ""
  return {
    name: "clean-urls",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const emitBoth = (slug: string, write: (path: string) => void) => {
        mkdirSync(resolve(outDir, "experiences", slug), { recursive: true })
        write(resolve(outDir, "experiences", slug, "index.html"))
      }
      for (const page of pages) {
        const slug = basename(page, ".html")
        emitBoth(slug, (path) => copyFileSync(resolve(outDir, "experiences", page), path))
        mkdirSync(resolve(outDir, "en/experiences", slug), { recursive: true })
        copyFileSync(resolve(outDir, "en/experiences", page), resolve(outDir, "en/experiences", slug, "index.html"))
      }
      for (const [slug, target] of Object.entries(RETIRED)) {
        const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Labs</title><link rel="canonical" href="${target}"><meta http-equiv="refresh" content="0;url=${target}"><a href="${target}">Continuer</a></html>`
        writeFileSync(resolve(outDir, "experiences", `${slug}.html`), html)
        emitBoth(slug, (path) => writeFileSync(path, html))
      }
    },
  }
}

/** Writes every page a second time under /en, and gives both versions what social networks and search engines look for. */
function bilingualPages(): Plugin {
  let outDir = ""
  const files = ["index.html", "registre/index.html", "livre-d-or/index.html", ...pages.map((page) => `experiences/${page}`)]
  return {
    name: "bilingual-pages",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    // In development both addresses show the same page: its script picks the language.
    configureServer(server) {
      server.middlewares.use((request, _, next) => {
        const [path, query] = request.url!.split("?")
        if (/^\/en(\/|$)/.test(path)) request.url = addressIn("fr", path) + (query === undefined ? "" : `?${query}`)
        next()
      })
    },
    transformIndexHtml: (_, { path, server }) => (server || path.startsWith("/regie/") ? [] : previewTags(path, resolve(root, "public"))),
    closeBundle() {
      for (const file of files) {
        const target = resolve(outDir, "en", file)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, translatePage(readFileSync(resolve(outDir, file), "utf8")))
      }
    },
  }
}

/** Serves the census next to the pages during development, with its own file so that tests never mix with real visitors. */
function localCensus(): Plugin {
  const mount = (middlewares: Connect.Server) => {
    const file = resolve(root, "data/development.sqlite")
    const store = new CensusStore(file)
    const road = new RoadStore(file)
    const presence = new Presence()
    const answer = createCensusApi(store, presence, road, null, new Gatherings(presence, store, null, { rest: 0, settle: 0 }))
    const desk = openDesk({ file: process.env.LABS_VISITS ?? resolve(root, "data/development-visits.sqlite"), key: process.env.LABS_PANEL })
    middlewares.use((request, response, next) => {
      desk.answer(request, response).then((isHandled) => isHandled || answer(request, response)).then((isHandled) => !isHandled && next(), next)
    })
    return () => {
      desk.close()
      road.close()
      store.close()
    }
  }
  return {
    name: "local-census",
    configureServer(server) {
      const close = mount(server.middlewares)
      server.httpServer?.on("close", close)
    },
    configurePreviewServer(server) {
      mount(server.middlewares)
    },
  }
}

/**
 * Fades from one page to the next. Browsers cancel the transition as soon as one stylesheet arrives without this rule,
 * and pages load several of them in any order, so it has to be in the document itself.
 */
function pageTransitions(): Plugin {
  return {
    name: "page-transitions",
    transformIndexHtml: () => [{ tag: "style", children: "@view-transition{navigation:auto}", injectTo: "head-prepend" }],
  }
}

export default defineConfig({
  appType: "mpa",
  plugins: [bilingualPages(), cleanUrls(), localCensus(), pageTransitions()],
  build: {
    outDir: "build",
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: [...["index.html", "registre/index.html", "livre-d-or/index.html", "regie/index.html"].map((page) => resolve(root, page)), ...pages.map((page) => resolve(root, "experiences", page))],
    },
  },
})
