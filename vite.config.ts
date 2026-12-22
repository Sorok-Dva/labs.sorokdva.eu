import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { basename, resolve } from "node:path"
import { type Connect, defineConfig, type Plugin } from "vite"
import { createCensusApi } from "./server/api.ts"
import { CensusStore } from "./server/store.ts"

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
      }
      for (const [slug, target] of Object.entries(RETIRED)) {
        const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Labs</title><link rel="canonical" href="${target}"><meta http-equiv="refresh" content="0;url=${target}"><a href="${target}">Continuer</a></html>`
        writeFileSync(resolve(outDir, "experiences", `${slug}.html`), html)
        emitBoth(slug, (path) => writeFileSync(path, html))
      }
    },
  }
}

/** Serves the census next to the pages during development, with its own file so that tests never mix with real visitors. */
function localCensus(): Plugin {
  const mount = (middlewares: Connect.Server) => {
    const store = new CensusStore(resolve(root, "data/development.sqlite"))
    const answer = createCensusApi(store)
    middlewares.use((request, response, next) => {
      answer(request, response).then((isHandled) => !isHandled && next(), next)
    })
    return store
  }
  return {
    name: "local-census",
    configureServer(server) {
      const store = mount(server.middlewares)
      server.httpServer?.on("close", () => store.close())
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
  plugins: [cleanUrls(), localCensus(), pageTransitions()],
  build: {
    outDir: "build",
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: [resolve(root, "index.html"), resolve(root, "registre/index.html"), ...pages.map((page) => resolve(root, "experiences", page))],
    },
  },
})
