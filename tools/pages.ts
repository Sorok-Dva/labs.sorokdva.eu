/** Everything a page needs to be shared and found in both languages. Used by vite.config.ts. */
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { HtmlTagDescriptor } from "vite"
import { addressIn, type Lang } from "../src/shared/address.ts"

export const ORIGIN = "https://labs.sorokdva.eu"
const LOCALES: Record<Lang, string> = { fr: "fr_FR", en: "en_GB" }

/** `/experiences/microcosm.html` → `/experiences/microcosm`, `/registre/index.html` → `/registre/`. */
export function addressOf(file: string): string {
  return file.replace(/index\.html$/, "").replace(/\.html$/, "")
}

/** Name of the preview of a page: the last part of its address, or `labs` for the cabinet itself. */
export function previewName(address: string): string {
  return address.split("/").filter(Boolean).at(-1) ?? "labs"
}

/** Social networks keep pictures for weeks: the address changes whenever the picture does. */
function previewAddress(publicDir: string, name: string, lang: Lang): string {
  const path = `og/${name}-${lang}.jpg`
  const file = resolve(publicDir, path)
  if (!existsSync(file)) throw new Error(`Image d’aperçu manquante : public/${path} (voir tools/draw_previews.mjs)`)
  const version = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8)
  return `${ORIGIN}/${path}?v=${version}`
}

/** Tags of the French page. Those that change with the language carry their English value in `data-en`. */
export function previewTags(file: string, publicDir: string): HtmlTagDescriptor[] {
  const address = addressOf(file)
  const name = previewName(address)
  const url = (lang: Lang) => ORIGIN + addressIn(lang, address)
  const property = (key: string, fr: string, en?: string): HtmlTagDescriptor => ({
    tag: "meta",
    attrs: { [key.startsWith("twitter:") ? "name" : "property"]: key, content: fr, ...(en && { "data-en": en }) },
    injectTo: "head",
  })
  const link = (attrs: Record<string, string>): HtmlTagDescriptor => ({ tag: "link", attrs, injectTo: "head" })
  return [
    link({ rel: "alternate", hreflang: "fr", href: url("fr") }),
    link({ rel: "alternate", hreflang: "en", href: url("en") }),
    link({ rel: "alternate", hreflang: "x-default", href: url("en") }),
    property("og:type", "website"),
    property("og:site_name", "Labs"),
    property("og:url", url("fr"), url("en")),
    property("og:locale", LOCALES.fr, LOCALES.en),
    property("og:locale:alternate", LOCALES.en, LOCALES.fr),
    property("og:image", previewAddress(publicDir, name, "fr"), previewAddress(publicDir, name, "en")),
    property("og:image:type", "image/jpeg"),
    property("og:image:width", "1200"),
    property("og:image:height", "630"),
    property("twitter:card", "summary_large_image"),
  ]
}

/**
 * The same page written in English, for whoever does not run scripts: robots that draw previews, search engines.
 * French moves to `data-fr`, so that a French visitor who follows an English link still reads the page in French.
 */
export function translatePage(html: string): string {
  return html
    .replace(/<html lang="fr"/, '<html lang="en"')
    .replace(/<meta([^>]*?) content="([^"]*)"([^>]*?) data-en="([^"]*)"/g, '<meta$1 content="$4"$3 data-fr="$2"')
    .replace(/<(\w+)([^>]*?) data-en="([^"]*)"([^>]*)>([^<]*)<\/\1>/g, (_, tag, before, english, after, french) => `<${tag}${before} data-fr="${french.replaceAll('"', "&quot;")}"${after}>${english}</${tag}>`)
}
